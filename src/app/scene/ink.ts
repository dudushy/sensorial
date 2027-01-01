import {
  Color,
  CustomBlending,
  DoubleSide,
  LinearFilter,
  LinearMipmapLinearFilter,
  Mesh,
  OneFactor,
  OneMinusSrcAlphaFactor,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  Texture,
  RenderTarget,
  Renderer,
} from '../engine';

/** Grossuras em fração do lado do desenho: contorno, linhas de dentro e fio claro por fora. */
const OUTLINE = 0.015;
const INNER_LINE = 0.005;
/** Sem ele, o contorno preto sumiria no fundo preto. */
const RIM = 0.0078;

const createTarget = (size: number, draft: boolean, mipmaps = false): RenderTarget => {
  // O rascunho sai com a borda lisa: ele é feito poucas vezes, então o capricho custa pouco.
  const options = { depthBuffer: draft, samples: draft ? 4 : 0, generateMipmaps: mipmaps };
  const target = new RenderTarget(size, size, options);
  target.texture.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
  return target;
};

/**
 * Mesa de desenho: copia uma malha para uma folha plana, com contorno preto grosso, uma vez só.
 * Daí em diante o show usa a folha, e a placa de vídeo não vê mais a malha.
 */
export class Ink {
  /** Folha de rascunho de cada tamanho: o contorno é passado a limpo a partir dela. */
  private readonly drafts = new Map<number, RenderTarget>();
  private readonly camera = new OrthographicCamera();
  private readonly desk = new Scene();
  private readonly page: Mesh<PlaneGeometry, ShaderMaterial>;
  private readonly clear = new Color();

  private readonly outline: number;
  /** Aparelho de pouca memória: quem desenha usa folhas menores. */
  frugal = false;

  constructor(
    private readonly renderer: Renderer,
    /** Grossura do contorno; 1 é a normal. */
    thickness = 1,
  ) {
    this.outline = OUTLINE * thickness;
    this.page = new Mesh(new PlaneGeometry(2, 2), penMaterial(this.outline));
    this.page.frustumCulled = false;
    this.desk.add(this.page);
  }

  /**
   * Desenha o quadrado de lado `2 * reach` em volta de (0, middle). `sheet` é a folha a
   * reaproveitar. Sem `outlined`, copia como está: é o caso da bolha, que é transparente.
   */
  draw(
    subject: Scene,
    reach: number,
    size: number,
    {
      middle = 0,
      outlined = true,
      mipmaps = false,
      sheet = createTarget(size, false, mipmaps),
    } = {},
  ): RenderTarget {
    const { renderer, camera, page } = this;
    Object.assign(camera, { left: -reach, right: reach, top: reach, bottom: -reach });
    Object.assign(camera, { near: 0, far: reach * 2 });
    camera.position.set(0, middle, reach);
    camera.updateProjectionMatrix();

    renderer.getClearColor(this.clear);
    const opacity = renderer.getClearAlpha();
    renderer.setClearColor(0, 0);
    renderer.getContext().depthRange(0, 1);
    if (outlined) {
      let draft = this.drafts.get(size);
      if (!draft) this.drafts.set(size, (draft = createTarget(size, true, true)));
      renderer.setRenderTarget(draft);
      renderer.render(subject, camera);
      page.material.uniforms['uDraft'].value = draft.texture;
      // Cada busca lê a versão reduzida em que um pixel cobre o vão até a busca vizinha.
      page.material.uniforms['uBlur'].value = Math.max(
        0,
        Math.log2(SEEK_GAP * (this.outline + RIM) * size) + 0.5,
      );
      // Nível inteiro em que um pixel tem pelo menos 1,78 vez o alcance do contorno: lido a
      // essa distância, em oito direções e no meio, cobre o alcance e a folga das buscas.
      page.material.uniforms['uFar'].value = Math.ceil(
        (page.material.uniforms['uBlur'].value as number) + 2,
      );
      renderer.setRenderTarget(sheet);
      renderer.render(this.desk, camera);
    } else {
      renderer.setRenderTarget(sheet);
      renderer.render(subject, camera);
    }
    renderer.setRenderTarget(null);
    renderer.setClearColor(this.clear, opacity);
    return sheet;
  }

  dispose(): void {
    for (const draft of this.drafts.values()) draft.dispose();
    this.drafts.clear();
    this.page.geometry.dispose();
    this.page.material.dispose();
  }
}

/** Direções em que o contorno procura o corpo. */
const SEEKS = 20;
/**
 * Vão entre duas buscas vizinhas, em fração da distância delas. Uma ponta mais fina que ele
 * escaparia de algumas buscas e o contorno sairia em dentes: por isso elas leem o rascunho já
 * borrado nessa medida.
 */
const SEEK_GAP = (Math.PI * 2) / SEEKS;
const ways = (turn: number) =>
  Array.from({ length: SEEKS }, (_, index) => {
    const angle = ((index + turn) / SEEKS) * Math.PI * 2;
    return `vec2(${Math.cos(angle).toFixed(4)}, ${Math.sin(angle).toFixed(4)})`;
  });
const AROUND = ways(0);
/** O fio claro é o que se vê contra o fundo: procura também no meio de cada vão. */
const BETWEEN = ways(0.5);
/**
 * Oito direções para saber se há corpo por perto. Lidas numa versão do rascunho em que um pixel
 * cobre mais que o alcance do contorno, elas e a leitura do meio não deixam vão.
 */
const NEARBY = [0, 2.5, 5, 7.5, 10, 12.5, 15, 17.5].map((turn) => ways(turn)[0]);
const seek = (way: string, distance: number, blur = 'uBlur') =>
  `textureLod(uDraft, vAt + ${way} * ${distance.toFixed(5)}, ${blur}).a`;

/** Passa o rascunho a limpo: contorno grosso por fora e linhas finas onde uma parte cobre outra. */
const penMaterial = (outline: number) =>
  new ShaderMaterial({
    depthTest: false,
    depthWrite: false,
    uniforms: { uDraft: { value: null }, uBlur: { value: 0 }, uFar: { value: 0 } },
    vertexShader: `
      varying vec2 vAt;
      void main() {
        vAt = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D uDraft;
      uniform float uBlur;
      uniform float uFar;
      varying vec2 vAt;
      // No rascunho, a transparência guarda a profundidade: zero é papel em branco.
      // O corpo começa em 0.6; abaixo disso é a beirada, que entra aos poucos para sair lisa.
      float solid(float depth) { return min(depth / 0.6, 1.0); }
      void main() {
        vec4 paint = textureLod(uDraft, vAt, 0.0);
        float body = solid(paint.a);
        float nearer = 0.0;
        ${[0, 5, 10, 15]
          .map((way) => `nearer = max(nearer, ${seek(AROUND[way], INNER_LINE, '0.0')});`)
          .join('\n        ')}
        float inner = smoothstep(0.018, 0.036, nearer - paint.a) * body;
        vec3 color = paint.rgb * (1.0 - inner * 0.88) * body;
        // A folha é quase toda papel em branco ou corpo cheio, e as buscas do contorno são a
        // parte cara do desenho de uma pose. Dentro do corpo elas não mudam nada.
        if (body >= 1.0) {
          gl_FragColor = vec4(color, 1.0);
          return;
        }
        // Longe do corpo também não: nove leituras bem reduzidas cobrem tudo o que as buscas
        // alcançam, e só a faixa em volta do corpo segue adiante.
        // O próprio ponto conta: um pontinho solto pode sumir na versão reduzida.
        float close = max(body, textureLod(uDraft, vAt, uFar).a);
        ${NEARBY.map((way) => `close = max(close, ${seek(way, outline + RIM, 'uFar')});`).join('\n        ')}
        if (close <= 0.0) {
          gl_FragColor = vec4(0.0);
          return;
        }
        float line = body;
        float rim = body;
        // Quantas buscas acham o corpo: quase todas, é um vão pequeno cercado por ele.
        float around = 0.0;
        float found;
        ${AROUND.map((way) => `line = max(line, solid(${seek(way, outline)}));`).join('\n        ')}
        ${[...AROUND, ...BETWEEN]
          .map(
            (way) => `found = solid(${seek(way, outline + RIM)});
        rim = max(rim, found);
        around += found;`,
          )
          .join('\n        ')}
        // A leitura borrada deixa a beirada mole: aqui ela volta a ser um traço firme.
        line = smoothstep(0.3, 0.7, line);
        rim = smoothstep(0.3, 0.7, rim);
        // No vão pequeno, o fio claro viraria um borrão solto: ele fecha de preto.
        float closed = smoothstep(0.8, 0.86, around / ${SEEKS * 2}.0) * rim;
        // No buraco maior, como o da rosquinha, o fio viraria um anel solto lá dentro. Buraco é
        // onde quase toda direção acha o corpo mais adiante; só olha quem está no fio.
        if (rim > line + 0.01) {
          float walls = 0.0;
          ${AROUND.map(
            (way) =>
              `walls += smoothstep(0.06, 0.3, max(max(${seek(way, outline * 3, 'uBlur + 1.5')}, ${seek(way, outline * 6, 'uBlur + 2.5')}), ${seek(way, outline * 10, 'uBlur + 3.0')}));`,
          ).join('\n          ')}
          // Corte seco: a passagem aos poucos deixava a ponta do fio cinza, como um fiapo.
          closed = max(closed, smoothstep(0.86, 0.9, walls / ${SEEKS}.0) * rim);
        }
        line = max(line, closed);
        // O fio cobre o fundo por inteiro: meio transparente, a luz de trás o tingia.
        float cover = max(0.0, rim - line);
        gl_FragColor = vec4(color + cover * 0.75 * vec3(1.0, 0.97, 0.9), max(line, cover));
      }`,
  });

/**
 * Recorte de uma folha pronta. Em lote (`tinted`), cada cópia tem a própria cor. O reflexo no
 * chão (`mirrored`) some dos pés para a cabeça.
 */
export const cutoutMaterial = (
  sheet: Texture | null,
  { tinted = false, mirrored = false } = {},
): ShaderMaterial =>
  new ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    // A folha virada mostra o mesmo desenho, espelhado.
    side: DoubleSide,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    uniforms: { uSheet: { value: sheet }, uOpacity: { value: 1 }, uSoft: { value: 0 } },
    vertexShader: `
      varying vec2 vAt;
      varying mediump vec3 vTint;
      void main() {
        vAt = uv;
        vec4 at = vec4(position, 1.0);
        vTint = vec3(1.0);
        ${
          tinted
            ? `vTint = pow(instanceColor, vec3(0.4545));
        at = instanceMatrix * at;`
            : ''
        }
        gl_Position = projectionMatrix * modelViewMatrix * at;
      }`,
    fragmentShader: `
      uniform sampler2D uSheet;
      uniform float uOpacity;
      uniform float uSoft;
      varying vec2 vAt;
      varying mediump vec3 vTint;
      void main() {
        // Os enfeites passam pequenos: lidos um pouco mais borrados, o contorno não cintila.
        gl_FragColor = texture2D(uSheet, vAt, ${tinted ? '0.75' : 'uSoft'});
        gl_FragColor.rgb *= vTint;
        ${mirrored ? 'gl_FragColor *= uOpacity * smoothstep(0.75, 0.12, vAt.y);' : ''}
      }`,
  });
