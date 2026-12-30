import {
  NeutralToneMapping,
  DirectionalLight,
  HemisphereLight,
  PMREMGenerator,
  PerspectiveCamera,
  Scene,
  Vector2,
  WebGLRenderer,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { Report } from '../../boot';
import { Preset, Quality, Rendering, renderingOf } from '../settings/graphics';
import { Direction, directionOf } from '../show/direction';
import { Random } from '../show/random';
import { accentAt } from '../show/pulse';
import { ShowClock, Timeline } from '../show/timeline';
import { Ambience } from './ambience';
import { Cartoon } from './cartoon';
import { Choreographer, Performer } from './choreographer';
import { Expression } from './faces';
import { clearAccessories } from './accessories';
import { nearestFirst } from './depth';
import { CHARACTERS } from './cast';
import {
  CharacterModel,
  clearSpecies,
  isBuilt,
  isReady,
  prepareSpecies,
  restartSpecies,
  trimSpecies,
} from './character-model';
import { FlatLights } from './flat-lights';
import { StageFloor } from './floor';
import { setDetail } from './geometry';
import { setOcclusion } from './occlusion';
import { Look } from './looks';
import { Pace } from './pace';
import { Pipeline } from './pipeline';
import { clearSurfaces, loadSurfaces, surfaceUniforms } from './surfaces';
import { floorAt } from './stage';
import { StageLights } from './stage-lights';

const FIELD_OF_VIEW = 24;

/** Mais que isto, só em tela 8K: não há olho que veja. */
const MAX_PIXELS = 3840 * 2160;
const MAX_PIXEL_RATIO = 2;

/**
 * Teste da abertura, em milissegundos por quadro. Abaixo de `easy`, tenta gráficos melhores;
 * acima de `fits`, cede. O alvo é 60 quadros por segundo, e quase todo o show é mais leve que o teste.
 */
const REHEARSAL = { easy: 7, fits: 15.5, milliseconds: 360, burst: 30, climbFor: 5000, frames: 4 };
/** Tempo de montagem entre um quadro e outro da tela de carregamento. */
const ASSEMBLY_MILLISECONDS = 12;
/** Depois disto, o resto do elenco é montado com o show no ar. */
const PATIENCE_MILLISECONDS = 7000;

/** Luz geral, antes de os holofotes a baixarem. */
const HOUSE = { key: 1.9, rim: 1.6, sky: 0.7, environment: 0.4 };
/** No nível de cinema, mais reflexos do estúdio na casca. */
const CINEMATIC_ENVIRONMENT = 0.6;

/** De quantos em quantos quadros refazer malhas: a maioria sem trabalho extra, para medir o ritmo. */
const REFRESH_EVERY_FRAMES = 3;

/** Com mais que isto por montar, é o começo do show, e os quadros ainda não contam. */
const CROWDED = 4;

/** Fundo do palco: a que passo os objetos andam, da música mais calma à festa. */
const BACKDROP = { pace: [0.55, 1.2], seconds: 5 } as const;
/** Em quanto tempo o foco passa dos objetos para as luzes, e de volta. */
const REFOCUS_SECONDS = 2.2;
/** Buraco maior que isto entre dois quadros é pausa, e não movimento. */
const LONGEST_FRAME_SECONDS = 0.25;

const EXPOSURE = 0.95;

const BLINK_EVERY_SECONDS = 5;
const BLINK_SECONDS = 0.35;

/** Filmagem fora da tela, com tamanho fixo. */
export interface Film {
  width: number;
  height: number;
  pixelRatio: number;
  /** O mesmo que "reduzir movimento" no aparelho. */
  calm: boolean;
}

/** Quem decide o que ceder ou recuperar conforme o aparelho dá conta. */
export interface Tuner {
  current(): Preset;
  lower(milliseconds: number): boolean;
  raise(): boolean;
  settle(milliseconds: number): void;
}

const QUALITY_NAMES: Record<Quality, string> = {
  minimal: 'em 2D',
  low: 'simples',
  medium: 'médios',
  high: 'altos',
  ultra: 'ultra',
};

/** Deixa a tela de carregamento andar. Janela coberta quase não tem quadros: não espera por eles. */
const breathe = () =>
  new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 100);
    requestAnimationFrame(() => {
      clearTimeout(timer);
      // Só depois de o quadro ir para a tela.
      setTimeout(resolve);
    });
  });

/** Desenha o show em 3D, quadro a quadro. Uma unidade da cena vale um pixel da tela. */
export class SceneRenderer {
  private renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW);
  private resizeObserver?: ResizeObserver;
  private readonly reducedMotion: { readonly matches: boolean };
  private readonly ambience: Ambience;
  private readonly choreographer: Choreographer;
  private readonly models = new Map<Look, CharacterModel>();
  private width: number;
  private height: number;
  private frame = 0;
  private readonly key = new DirectionalLight('#fff4e0');
  private readonly rim = new DirectionalLight('#9db8ff');
  private readonly sky = new HemisphereLight('#ffffff', '#6a5a80');
  private stage!: StageLights;
  private floor!: StageFloor;
  private pipeline!: Pipeline;
  /** Só no desenho em 2D. */
  private cartoon?: Cartoon;
  private flatLights?: FlatLights;
  private readonly squash = new Vector2();
  private graphics: Rendering;
  /** Se a tela atual tem antisserrilhado; só dá para escolher ao criá-la. */
  private antialias: boolean;
  /** Aumento da imagem durante o teste, que vale para a tela cheia mesmo com a janela menor. */
  private enlargement = 1;
  private readonly pace = new Pace();
  /** Mapas de textura a caminho. */
  private surfaces?: Promise<void>;
  private sharing = false;
  private drawn = 0;
  /** Quanto o chão do palco aparece, de 0 a 1. */
  private ground = 0;
  /** Animação do fundo, que segue a música com calma, e o relógio próprio dele. */
  private backdrop = { level: NaN, seconds: 0, at: 0, objects: 0, lights: 0, glow: 0, pools: 0 };
  private direction!: Direction;
  /** Quem espera para entrar e ainda não tem malha. */
  private pending: number[] = [];

  constructor(
    private canvas: HTMLCanvasElement | OffscreenCanvas,
    private readonly clock: Pick<ShowClock, 'seconds'>,
    private readonly timeline: Timeline,
    private readonly random: Random,
    private readonly tuner: Tuner,
    /** Defeito que deixaria a tela preta: quem chama mostra o motivo. */
    private readonly onFailure: (reason: string) => void,
    private readonly film?: Film,
  ) {
    this.reducedMotion = film
      ? { matches: film.calm }
      : matchMedia('(prefers-reduced-motion: reduce)');
    const preset = tuner.current();
    this.graphics = renderingOf(preset.quality, preset.definition, preset.scale, preset.effects);
    this.antialias = this.graphics.antialias;
    this.renderer = this.createRenderer();
    this.addLights();

    const { width, height } = film ?? this.screenSize ?? { width: innerWidth, height: innerHeight };
    this.width = width;
    this.height = height;
    this.ambience = new Ambience(random);
    this.scene.add(this.ambience.root);
    this.choreographer = new Choreographer(random, timeline, this.width, this.height);
    this.build();
    this.configure(preset);
  }

  private createRenderer(): WebGLRenderer {
    const { antialias } = this;
    // Os dois tipos de tela avisam das mesmas falhas.
    const canvas = this.canvas as HTMLCanvasElement;
    const renderer = new WebGLRenderer({
      canvas,
      antialias,
      powerPreference: 'high-performance',
    });
    renderer.setClearColor('#000000');
    renderer.setOpaqueSort(nearestFirst);
    renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
      const logs = [vertex, fragment].map((shader) => gl.getShaderInfoLog(shader));
      const reason = [...logs, gl.getProgramInfoLog(program)].filter(Boolean).join(' ');
      this.fail(`Shader: ${reason || `erro ${gl.getError()}`}`);
    };
    canvas.addEventListener('webglcontextlost', () => {
      // Uma tela que já foi trocada pode parar em paz.
      if (canvas === this.canvas) this.fail('A placa de vídeo parou.');
    });
    canvas.addEventListener('webglcontextrestored', () => this.onFailure(''));
    renderer.toneMapping = NeutralToneMapping;
    renderer.toneMappingExposure = EXPOSURE;
    return renderer;
  }

  /** Troca a tela por outra, com ou sem antisserrilhado. A dança continua de onde estava. */
  private replaceCanvas(): void {
    const { renderer } = this;
    // Só acontece na página: o filme é sempre em HDR.
    const canvas = this.canvas as HTMLCanvasElement;
    const fresh = canvas.cloneNode() as HTMLCanvasElement;
    this.antialias = this.graphics.antialias;
    this.canvas = fresh;
    this.scene.environment?.dispose();
    this.scene.environment = null;
    renderer.dispose();
    renderer.forceContextLoss();
    this.renderer = this.createRenderer();
    canvas.replaceWith(fresh);
    this.resizeObserver?.disconnect();
    this.resizeObserver?.observe(fresh);
  }

  /** Quadros desenhados até agora e tamanho real da imagem, para os ajustes. */
  get reading(): { frames: number; width: number; height: number } {
    const { width, height } = this.canvas;
    return { frames: this.drawn, width, height };
  }

  private fail(reason: string): void {
    console.error('Falha ao desenhar a cena.', reason);
    this.onFailure(reason.slice(0, 300));
  }

  /** Quanto o palco se mexe agora, de 0 a 1. A música acompanha. */
  get movement(): number {
    return this.choreographer.movement;
  }

  /** Aplica os ajustes sem interromper a dança. */
  configure({ quality, definition, density, objects, scale, effects }: Preset): void {
    this.ambience.density = objects;
    this.choreographer.density = density;
    this.choreographer.gapless = !objects;
    const graphics = renderingOf(quality, definition, scale, effects);
    this.choreographer.contrast = !graphics.spotlights;
    this.choreographer.allowFloor(graphics.floor, this.timeline.beatAt(this.clock.seconds));
    const looks = (rendering: Rendering) => JSON.stringify({ ...rendering, scale: 0 });
    const sameLevel = looks(graphics) === looks(this.graphics);
    if (sameLevel && graphics.scale === this.graphics.scale) return;
    this.graphics = graphics;
    this.pace.reset();
    if (!sameLevel) this.build();
    this.applySize();
  }

  /**
   * Monta a abertura e testa o aparelho com o show de verdade, no momento mais pesado e do
   * tamanho da tela cheia. Termina com os ajustes automáticos escolhidos.
   */
  async load(report: Report): Promise<void> {
    const start = performance.now();
    const screenPixels = screen.width * screen.height;
    this.enlargement = Math.max(1, Math.sqrt(screenPixels / (this.width * this.height)));
    this.configure(this.tuner.current());
    this.applySize();
    this.choreographer.restart(true);
    await this.assemble(this.choreographer.opening, (done, name) =>
      report(0.35 + 0.35 * done, `Montando os personagens: ${name}`),
    );

    const test = (step: number) => {
      const { quality } = this.tuner.current();
      report(
        0.7 + 0.2 * (1 - 0.7 ** step),
        `Testando o aparelho: gráficos ${QUALITY_NAMES[quality]}`,
      );
      return this.rehearse();
    };
    let step = 1;
    let cost = await test(step);
    while (
      cost < REHEARSAL.easy &&
      performance.now() - start < REHEARSAL.climbFor &&
      this.tuner.raise()
    ) {
      cost = await test(++step);
    }
    while (cost > REHEARSAL.fits && this.tuner.lower(cost)) cost = await test(++step);
    this.tuner.settle(cost);

    this.enlargement = 1;
    this.stage.rehearsing = false;
    this.choreographer.restart();
    this.applySize();
    await this.assemble(
      [...this.choreographer.opening, ...this.choreographer.waiting],
      (done, name) => report(0.9 + 0.1 * done, `Chamando o resto do elenco: ${name}`),
      start + PATIENCE_MILLISECONDS,
    );
    // O primeiro quadro já sai pronto, atrás da tela de carregamento.
    this.draw();
    this.pace.reset();
  }

  /** Monta as malhas que faltam, sem travar a página. Para no meio se passar do prazo. */
  private async assemble(
    cast: number[],
    onProgress: (done: number, name: string) => void,
    deadline = Infinity,
  ): Promise<void> {
    const missing = [...new Set(cast)].filter((species) => !isReady(species));
    for (const [index, species] of missing.entries()) {
      if (performance.now() > deadline) return;
      onProgress(index / missing.length, CHARACTERS[species].name);
      await breathe();
      let since = performance.now();
      while (!prepareSpecies(species)) {
        if (performance.now() - since < ASSEMBLY_MILLISECONDS) continue;
        await breathe();
        since = performance.now();
      }
      this.recast(species);
    }
  }

  /** Tempo de um quadro com os ajustes atuais, em milissegundos. */
  private async rehearse(): Promise<number> {
    await breathe();
    const { density } = this.choreographer;
    this.configure(this.tuner.current());
    // A mesma dança em todos os testes, para o sorteio não parecer ganho ou perda.
    if (this.choreographer.density !== density) this.choreographer.restart(true);
    await this.assemble(this.choreographer.opening, () => undefined);
    this.stage.rehearsing = true;
    const gl = this.renderer.getContext();
    const pixel = new Uint8Array(4);
    const draw = (frames: number) => {
      for (let frame = 0; frame < frames; frame++) {
        this.draw();
        // Sem mandar cada um para a placa, ela poderia descartar os que ninguém vai ver.
        gl.flush();
      }
      // Ler um pixel obriga a placa a terminar. Uma vez por grupo: no show, ela não espera.
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
    };
    // Os primeiros compilam os materiais e não contam.
    draw(2);
    const costs: number[] = [];
    const start = performance.now();
    do {
      await breathe();
      const burst = performance.now();
      // Rajadas, porque placa parada demora a acelerar.
      do {
        const before = performance.now();
        draw(REHEARSAL.frames);
        costs.push((performance.now() - before) / REHEARSAL.frames);
      } while (performance.now() - burst < REHEARSAL.burst);
    } while (performance.now() - start < REHEARSAL.milliseconds);
    const settled = costs.slice(costs.length >> 1).sort((a, b) => a - b);
    return settled[settled.length >> 1];
  }

  /**
   * Com um vídeo sendo gravado, a placa trabalha para dois: um atraso não diz nada sobre o
   * aparelho, e o automático não deve ceder por causa dele.
   */
  set shared(sharing: boolean) {
    if (sharing === this.sharing) return;
    this.sharing = sharing;
    this.pace.reset();
  }

  /** Abre a filmagem, com o elenco e as texturas já prontos. */
  async openFilm(): Promise<void> {
    await this.surfaces;
    surfaceUniforms.uSurfaceFade.value = 1;
    this.choreographer.restart();
    this.applySize();
    this.finishCast(this.choreographer.opening);
  }

  /** Um quadro do filme, no instante do relógio. Demora o que for preciso. */
  shoot(brightness: number): void {
    const cast = [
      ...this.choreographer.waiting,
      ...[...this.models.keys()].map((look) => look.species),
    ];
    this.finishCast(cast);
    trimSpecies(new Set(cast));
    this.renderer.toneMappingExposure = EXPOSURE * brightness;
    this.draw();
  }

  private finishCast(cast: number[]): void {
    for (const species of new Set(cast)) {
      if (isReady(species)) continue;
      while (!prepareSpecies(species));
      this.recast(species);
    }
  }

  start(): void {
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(this.canvas as HTMLCanvasElement);
    this.resize();
    this.frame = requestAnimationFrame(this.tick);
  }

  stop(): void {
    this.resizeObserver?.disconnect();
    cancelAnimationFrame(this.frame);
    this.clearModels();
    clearSpecies();
    clearSurfaces();
    this.pipeline.dispose();
    this.stage.dispose();
    this.floor.dispose();
    this.flatLights?.dispose();
    this.renderer.dispose();
  }

  private readonly tick = (now: number): void => {
    // Com uma malha montada a cada quadro, o tempo não diz nada.
    const verdict = this.sharing ? undefined : this.pace.record(now, this.pending.length > CROWDED);
    if (this.pace.probing) {
      this.frame = requestAnimationFrame(this.tick);
      return;
    }
    if (
      (verdict === 'slow' && this.tuner.lower(this.pace.typical)) ||
      (verdict === 'smooth' && this.tuner.raise())
    ) {
      this.configure(this.tuner.current());
    }
    try {
      this.draw();
    } catch (error) {
      // Sem isto, o show pararia em uma tela preta sem explicação.
      this.fail(error instanceof Error ? error.message : String(error));
      return;
    }
    // Monta aos poucos quem vai entrar, para nenhuma estreia travar o show, e depois refaz
    // quem está em cena com o detalhe de antes.
    const { waiting } = this.choreographer;
    const cast = [...waiting, ...[...this.models.keys()].map((look) => look.species)];
    this.pending = waiting.filter((species) => !isBuilt(species));
    const stale = cast.filter((species) => !isReady(species));
    const [next] = this.pending.length ? this.pending : stale;
    if (next === undefined) trimSpecies(new Set(cast));
    else if (this.pending.length || this.drawn % REFRESH_EVERY_FRAMES === 0) {
      if (prepareSpecies(next)) this.recast(next);
    }
    this.frame = requestAnimationFrame(this.tick);
  };

  /** Luz de estúdio: principal quente, contraluz fria e reflexos suaves do ambiente. */
  private addLights(): void {
    this.rim.position.set(1, 0.3, -0.8);
    this.key.shadow.radius = 4;
    this.key.shadow.bias = -0.0008;
    this.key.shadow.normalBias = 2;
    this.scene.add(this.key, this.key.target, this.rim, this.sky);
  }

  private addEnvironment(): void {
    const generator = new PMREMGenerator(this.renderer);
    this.scene.environment = generator.fromScene(new RoomEnvironment(), 0.04).texture;
    generator.dispose();
  }

  /** Monta o que depende do nível dos gráficos. Quem está em cena é refeito na hora. */
  private build(): void {
    const { graphics } = this;
    this.clearModels();
    restartSpecies();
    clearAccessories();
    setDetail(graphics.detail);
    setOcclusion(graphics.occlusion);
    this.pipeline?.dispose();
    this.stage?.dispose();
    this.floor?.dispose();
    this.floor = new StageFloor(this.scene, graphics.economy, graphics.contact);
    // Em HDR, quem suaviza as bordas é a própria cena, e a tela não importa.
    if (!graphics.hdr && graphics.antialias !== this.antialias) this.replaceCanvas();
    this.flatLights?.dispose();
    this.flatLights = graphics.economy
      ? new FlatLights(this.scene, graphics.spotlights, graphics.bloom)
      : undefined;
    this.cartoon = graphics.economy ? new Cartoon(this.renderer, this.scene, graphics) : undefined;
    this.ambience.build(graphics, this.cartoon?.ink);
    if (graphics.textures) {
      // Sem os mapas o show continua, só com menos detalhe.
      this.surfaces = loadSurfaces(this.renderer).catch((error) =>
        console.warn('Sem mapas de textura.', error),
      );
    } else clearSurfaces();
    if (!graphics.economy && !this.scene.environment) this.addEnvironment();

    this.renderer.shadowMap.enabled = graphics.shadowSize > 0;
    this.key.castShadow = graphics.shadowSize > 0;
    this.key.shadow.mapSize.setScalar(graphics.shadowSize || 1);
    this.key.shadow.map?.dispose();
    this.key.shadow.map = null;
    this.stage = new StageLights(
      this.scene,
      this.random,
      // No desenho em 2D, os holofotes são fachos chapados.
      graphics.economy ? 0 : graphics.spotlights,
      graphics.shadowSize,
      graphics,
    );
    this.pipeline = new Pipeline(
      this.renderer,
      this.scene,
      this.camera,
      this.stage,
      [this.stage.back, this.stage.lens, this.ambience.front, this.floor.root],
      graphics,
      { pixelRatio: this.pixelRatio, thorough: !!this.film },
    );
  }

  /** As malhas da espécie foram trocadas: quem a usa é refeito no próximo quadro. */
  private recast(species: number): void {
    for (const [look, model] of this.models) {
      if (look.species === species) this.dismiss(look, model);
    }
  }

  private clearModels(): void {
    for (const [look, model] of this.models) this.dismiss(look, model);
    this.cartoon?.dispose();
    this.cartoon = undefined;
  }

  private dismiss(look: Look, model: CharacterModel): void {
    this.cartoon?.remove(model);
    model.dispose();
    this.models.delete(look);
  }

  private get pixelRatio(): number {
    return this.film ? this.film.pixelRatio : devicePixelRatio || 1;
  }

  /** Tamanho na página; ausente enquanto ela não aparece. */
  private get screenSize(): { width: number; height: number } | undefined {
    const { clientWidth: width, clientHeight: height } = this.canvas as HTMLCanvasElement;
    return width && height ? { width, height } : undefined;
  }

  private resize(): void {
    const { screenSize } = this;
    if (!screenSize) return;
    const { width, height } = screenSize;
    this.width = width;
    this.height = height;
    this.applySize();
    this.choreographer.resize(width, height, this.timeline.beatAt(this.clock.seconds));
    this.draw();
  }

  private applySize(): void {
    const { width, height, camera, renderer, key } = this;
    const ratio = Math.min(
      Math.min(this.pixelRatio, MAX_PIXEL_RATIO) * this.enlargement,
      Math.sqrt(MAX_PIXELS / (width * height)),
    );
    renderer.setPixelRatio(ratio * this.graphics.scale);
    renderer.setSize(width, height, false);

    const distance = height / 2 / Math.tan((FIELD_OF_VIEW * Math.PI) / 360);
    camera.aspect = width / height;
    camera.position.z = distance;
    camera.near = distance * 0.3;
    camera.far = distance * 2;
    camera.updateProjectionMatrix();

    const unit = Math.min(width, height);
    key.position.set(-0.36, 0.6, 0.72).multiplyScalar(unit * 2.5);
    Object.assign(key.shadow.camera, {
      left: -width * 0.58,
      right: width * 0.58,
      top: height * 0.75,
      bottom: -height * 0.75,
      near: unit * 0.2,
      far: unit * 2.5 + Math.max(width, height) * 1.2,
    });
    key.shadow.camera.updateProjectionMatrix();
    this.pipeline.resize(width, height);
    this.floor.resize(width, height);
    this.stage.floorHeight = height / 2 - floorAt(width, height, 0.3);
    this.stage.resize(width, height, distance, renderer.getDrawingBufferSize(new Vector2()));
  }

  /** Luz geral mais baixa com holofote aceso, e reflexos que passeiam devagar. */
  private updateLights(seconds: number, beat: number): void {
    const { stage, scene } = this;
    const { uSurfaces, uSurfaceFade } = surfaceUniforms;
    // Aparecem aos poucos, sem troca visível.
    if (uSurfaces.value) uSurfaceFade.value = Math.min(1, uSurfaceFade.value + 0.01);
    const calm = this.reducedMotion.matches;
    const cue = {
      share: stage.rehearsing ? 1 : this.backdrop.lights,
      plan: this.direction.plan,
      beat: calm ? 0 : beat,
      accent: calm ? 0 : this.accentAt(beat),
    };
    stage.update(seconds, this.width, this.height, calm, cue);
    const bottom = stage.floorHeight * this.ground - this.height * 0.54 * (1 - this.ground);
    this.flatLights?.update(seconds, this.width, this.height, bottom, cue);
    this.key.intensity = HOUSE.key * stage.houseLight;
    this.rim.intensity = HOUSE.rim * stage.houseLight;
    this.sky.intensity = HOUSE.sky * stage.houseLight;
    const studio = this.graphics.textures ? CINEMATIC_ENVIRONMENT : HOUSE.environment;
    scene.environmentIntensity = studio * stage.houseLight;
    scene.environmentRotation.y = seconds * 0.06;
  }

  private draw(): void {
    const seconds = this.clock.seconds;
    const beat = this.timeline.beatAt(seconds);
    this.updateBackdrop(seconds, beat);

    const gone = new Set(this.models.keys());
    this.ground = this.choreographer.groundAt(beat);
    // Quem está mais perto da beira do palco passa na frente.
    const performers = this.choreographer.stageAt(beat).sort((a, b) => b.depth - a.depth);
    performers.forEach((performer, order) => {
      gone.delete(performer.look);
      this.place(performer, order, seconds, beat);
    });
    for (const look of gone) {
      const model = this.models.get(look);
      if (model) this.dismiss(look, model);
    }
    this.stage.ground = this.ground;
    this.updateLights(seconds, beat);
    this.updateFloor(seconds, beat, performers);
    this.cartoon?.draw();
    this.pipeline.render(seconds);
    this.drawn++;
  }

  /** O tempo forte que se ouve, de 0 a 1: é o do bumbo e da caixa desta música. */
  private accentAt(beat: number): number {
    return accentAt(this.timeline.sceneAt(beat), this.timeline.actAt(beat), beat);
  }

  /** Piso, com a luz um pouco mais forte no tempo forte: nunca pisca. */
  private updateFloor(seconds: number, beat: number, performers: Performer[]): void {
    const { width, height, floor, stage } = this;
    const accent = this.accentAt(beat);
    const feet = performers.map(({ x, y, size, pose }) => ({
      x: x + pose.dx - width / 2,
      y: height / 2 - (y + size / 2),
      size,
      lift: Math.max(0, -pose.dy),
    }));
    const { glow, pools } = this.backdrop;
    // Com os holofotes desligados nos ajustes, só a luz do próprio piso mostra onde se dança.
    const least = this.graphics.spotlights ? 0 : 0.35;
    const light = stage.rehearsing ? { glow: 1, pools: 1 } : { glow: Math.max(least, glow), pools };
    floor.update(seconds, this.ground, accent, stage.pools, feet, light);
  }

  /** Um foco de cada vez: na dança, o fundo se esvazia; na parte calma, os objetos passeiam. */
  private updateBackdrop(seconds: number, beat: number): void {
    const { backdrop, ambience, stage } = this;
    const act = this.timeline.actAt(beat);
    const { level: target } = act;
    this.direction = directionOf(this.timeline.sceneAt(beat), act);
    const elapsed = Math.min(LONGEST_FRAME_SECONDS, Math.max(0, seconds - backdrop.at));
    backdrop.at = seconds;
    if (Number.isNaN(backdrop.level)) {
      const { objects, lights, floor } = this.direction;
      Object.assign(backdrop, { level: target, objects, lights, ...floor });
    }
    const refocus = 1 - Math.exp(-elapsed / REFOCUS_SECONDS);
    backdrop.objects += (this.direction.objects - backdrop.objects) * refocus;
    backdrop.lights += (this.direction.lights - backdrop.lights) * refocus;
    backdrop.glow += (this.direction.floor.glow - backdrop.glow) * refocus;
    backdrop.pools += (this.direction.floor.pools - backdrop.pools) * refocus;
    backdrop.level += (target - backdrop.level) * (1 - Math.exp(-elapsed / BACKDROP.seconds));
    const between = ([low, high]: readonly [number, number]) => low + (high - low) * backdrop.level;
    backdrop.seconds += elapsed * between(BACKDROP.pace);
    ambience.flow = stage.rehearsing ? 1 : backdrop.objects;
    ambience.update(backdrop.seconds, this.width, this.height, this.reducedMotion.matches, {
      beat,
      accent: this.accentAt(beat),
      part: act.startBeat,
    });
  }

  private place(performer: Performer, order: number, seconds: number, beat: number): void {
    const { look, pose, size } = performer;
    let model = this.models.get(look);
    if (!model) {
      model = new CharacterModel(look, this.graphics);
      this.models.set(look, model);
      // No desenho em 2D, quem entra em cena é o recorte dele.
      if (!this.cartoon) this.scene.add(model.root);
    }
    // Com "reduzir movimento" ligado no aparelho: sem girar e quase sem sair do lugar.
    const calm = this.reducedMotion.matches;
    const reach = calm ? 0.12 : 1;
    const unit = size / 200;
    const time = seconds + look.timeOffset;

    const { root, pivot } = model;
    root.renderOrder = order;
    // Balanço leve o tempo todo, para o volume aparecer mesmo com o personagem parado.
    const rotation = {
      x: 0.09 * Math.sin(time * 0.6),
      y: performer.yaw + 0.24 * Math.sin(time * 0.45) * (1 - 0.6 * this.ground),
      z: 0,
    };
    if (!calm) {
      rotation.x += pose.tiltX;
      rotation.y += pose.tiltY;
      rotation.z -= pose.angle;
      rotation[performer.axis] += performer.axis === 'z' ? -pose.turn : pose.turn;
    }
    pivot.rotation.set(rotation.x, rotation.y, rotation.z);
    model.perform(beat, calm);
    root.position.set(
      performer.x + pose.dx * reach - this.width / 2,
      this.height / 2 - (performer.y + pose.dy * reach + size / 2) - model.gap * unit * this.ground,
      0,
    );
    // Metal não amassa; gelatina amassa mais que a coreografia pede.
    const squash = (scale: number) => 1 + (scale - 1) * model.squash;
    this.squash.set(squash(pose.scaleX), squash(pose.scaleY));
    const expression = this.expressionOf(performer, time);
    if (this.cartoon) {
      const { arms } = performer;
      const floor = this.height / 2 - (performer.y + size / 2);
      this.cartoon.place(model, order, unit, this.squash, {
        floor,
        ground: this.ground,
        beat: calm ? 0 : beat,
        trick: model.performed,
        arms,
        expression,
      });
      return;
    }
    root.scale.set(this.squash.x, this.squash.y, this.squash.x).multiplyScalar(unit);
    model.move(seconds, beat, this.choreographer.movement, unit, calm, performer.arms);
    model.express(expression);
  }

  private expressionOf(performer: Performer, time: number): Expression {
    // Olhos sorrindo no fim de cada passo, como quem gostou.
    if (performer.progress > 0.86) return 'joy';
    const blink = time % BLINK_EVERY_SECONDS;
    if (blink >= BLINK_SECONDS) return 'open';
    return Math.abs(blink / BLINK_SECONDS - 0.5) < 0.25 ? 'closed' : 'half';
  }
}
