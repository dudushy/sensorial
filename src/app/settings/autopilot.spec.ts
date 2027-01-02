import { Autopilot, LADDER, Rung } from './autopilot';
import {
  OPTIONS,
  OPTION_KEYS,
  QUALITIES,
  applies,
  graphicsOf,
  optionsOf,
  pixelBlocks,
  renderingOf,
} from './graphics';

const PIXELATED_RUNG = LADDER.find(({ effects }) => effects?.pixels === 'on')!;

const always = () => true;

describe('piloto automático', () => {
  it('começa com poucos objetos, cede um efeito por vez e o Alto nunca perde nitidez', () => {
    expect(LADDER[0].quality).toBe('ultra');
    LADDER.forEach(({ quality, density, scale }, index) => {
      const before = LADDER[index - 1];
      if (!before) return;
      expect(density).toBeLessThanOrEqual(before.density);
      expect(density).toBeLessThan(1);
      expect(QUALITIES.indexOf(quality)).toBeLessThanOrEqual(QUALITIES.indexOf(before.quality));
      if (scale < 1) expect(['ultra', 'medium', 'low', 'light', 'minimal']).toContain(quality);
      // Dentro do Ultra, do Alto ao Baixo, dentro do 3D leve e dentro do 2D, a nitidez nunca volta
      // a subir no caminho para baixo. Só o Alto, que inteiro pesa menos que o fim do Ultra, o 3D
      // leve, em que o pixel quase não custa, e o 2D recomeçam na resolução cheia.
      const restarts =
        (quality === 'high' && before.quality === 'ultra') ||
        (quality === 'light' && before.quality !== 'light') ||
        (quality === 'minimal' && before.quality !== 'minimal');
      if (!restarts) expect(scale).toBeLessThanOrEqual(before.scale);
      if (quality === 'minimal' && scale < 1) expect(density).toBe(0.3);
    });
    // Na placa de vídeo boa, os objetos cedem antes de qualquer efeito.
    expect(LADDER[1]).toEqual({ ...LADDER[0], density: LADDER[1].density });
    // Dentro de um nível, cada degrau só alivia.
    LADDER.forEach(({ quality, effects }, index) => {
      const before = LADDER[index - 1];
      if (before?.quality !== quality) return;
      const [now, then] = [optionsOf(quality, effects), optionsOf(quality, before.effects)];
      for (const key of OPTION_KEYS) {
        const weight = (value: string) => (OPTIONS[key] as readonly string[]).indexOf(value);
        expect(weight(now[key])).toBeLessThanOrEqual(weight(then[key]));
      }
    });
    // Se 3D não couber, o 2D começa caprichado.
    expect(Autopilot.startingAt('minimal').rung.effects).toBeUndefined();
  });

  it('o Ultra cede bordas, resolução interna e malhas antes de qualquer efeito que se nota', () => {
    const ultra = LADDER.filter(({ quality }) => quality === 'ultra');
    const full = optionsOf('ultra');
    const path = ultra.map(({ scale, effects }) => ({ scale, ...optionsOf('ultra', effects) }));
    // Primeiro metade das amostras das bordas, depois a resolução interna, até 67%.
    expect(path.map(({ smoothing }) => smoothing).slice(2, 4)).toEqual(['medium', 'medium']);
    expect(ultra.map(({ scale }) => scale)).toEqual([1, 1, 1, 0.8, 0.67, 0.67, 0.67, 0.67]);
    expect(path[5].detail).toBe('high');
    // Texturas, verniz, holofotes e brilho ficam em todos os degraus; sombras e reflexo nunca
    // desligam; neblina e raios só saem no último.
    for (const [index, options] of path.entries()) {
      expect(options).toMatchObject({
        textures: full.textures,
        clearcoat: full.clearcoat,
        lights: full.lights,
        bloom: full.bloom,
        lens: full.lens,
        grain: full.grain,
      });
      expect(options.shadows).not.toBe('off');
      expect(options.reflections).not.toBe('off');
      const last = index === path.length - 1;
      expect([options.fog, options.rays]).toEqual(last ? ['off', 'off'] : ['on', 'on']);
    }
  });

  it('nitidez que não adiantou no Ultra não tira a nitidez dos níveis de baixo', () => {
    const pilot = Autopilot.startingAt('ultra');
    // A tela anda de quadro em quadro: o Ultra inteiro marca os mesmos 33 ms.
    while (pilot.rung.quality === 'ultra') expect(pilot.lower(33, always)).toBe(true);
    expect(pilot.rung).toMatchObject({ quality: 'high', scale: 1 });
    while (pilot.rung.quality === 'high') pilot.lower(33, always);
    expect(pilot.rung).toMatchObject({ quality: 'medium', scale: 1 });
    expect(pilot.lower(33, always)).toBe(true);
    expect(pilot.rung.scale).toBe(0.8);
    expect(pilot.softestSolid).toBe(0.5);
  });

  it('muito longe de caber, desce dois degraus por vez', () => {
    const [near, far] = [Autopilot.startingAt('high'), Autopilot.startingAt('high')];
    near.lower(20, always);
    far.lower(80, always);
    expect(LADDER.indexOf(far.rung) - LADDER.indexOf(near.rung)).toBe(1);
  });

  it('com teto, o automático não sobe além dele', () => {
    const pilot = Autopilot.startingAt('low', 'medium');
    while (pilot.leap(always));
    expect(pilot.rung.quality).toBe('medium');
    expect(pilot.rung.effects).toBeUndefined();
    const free = Autopilot.startingAt('low');
    while (free.leap(always));
    expect(free.rung.quality).toBe('ultra');
  });

  it('poupando memória, abre no pixelado e não sobe dele', () => {
    const pilot = Autopilot.sparing();
    expect(pilot.rung.quality).toBe('light');
    expect(pilot.rung.effects?.pixels).toBe('on');
    expect(pilot.leap(() => true)).toBe(false);
  });

  it('tirar o teto de um fechamento não tira o do aparelho', () => {
    const pilot = Autopilot.startingAt('light', 'light');
    expect(pilot.leap(() => true)).toBe(false);
    pilot.unbind('low');
    expect(pilot.leap(() => true)).toBe(true);
    expect(pilot.rung.quality).toBe('low');
    expect(pilot.leap(() => true)).toBe(false);
  });

  it('acima de 28 quadros por segundo, fica no 3D mais simples em vez de virar 2D', () => {
    const pilot = Autopilot.startingAt('ultra');
    for (let milliseconds = 33; pilot.lower(milliseconds, always); milliseconds *= 0.999);
    expect(pilot.rung).toMatchObject({ quality: 'light', effects: { detail: 'low' } });
    expect(pilot.lower(60, always)).toBe(true);
    expect(pilot.rung.quality).toBe('minimal');
  });

  it('com pouca memória, o 3D não vira 2D nem quando quase para', () => {
    const pilot = Autopilot.startingAt('low');
    while (pilot.lower(80, always, true));
    expect(pilot.rung).toMatchObject({ quality: 'light', effects: { pixels: 'rough' } });
    // Quem já começa no 2D, por não ter placa de vídeo, continua descendo nele.
    const flat = Autopilot.startingAt('minimal');
    expect(flat.lower(80, always, true)).toBe(true);
    expect(flat.rung.quality).toBe('minimal');
  });

  it('com pouca memória, quem começou no 2D e não coube no 3D volta ao 2D aprovado', () => {
    const pilot = Autopilot.startingAt('minimal');
    // O teste da abertura aprova o 2D, depois o 2D com todas as poses, e só então tenta o 3D.
    pilot.approve();
    expect(pilot.leap(always)).toBe(true);
    const best = pilot.rung;
    expect(best.quality).toBe('minimal');
    pilot.approve();
    expect(pilot.leap(always)).toBe(true);
    expect(pilot.rung.quality).toBe('light');
    while (!pilot.approved && pilot.lower(80, always, true));
    expect(pilot.rung).toBe(best);
    expect(pilot.approved).toBe(true);
  });

  it('com pouca memória, o 2D escolhido à mão ainda fica mais leve', () => {
    // Todos os degraus em 3D dão a mesma imagem para quem escolheu o 2D: só os de 2D mudam algo.
    const pilot = Autopilot.startingAt('light');
    const flat = LADDER.findIndex(({ quality }) => quality === 'minimal');
    const matters = (rung: Rung) => LADDER.indexOf(rung) > flat;
    expect(pilot.lower(30, matters)).toBe(true);
    expect(pilot.rung.quality).toBe('minimal');
  });

  it('o 3D leve cede as malhas finas antes das bordas lisas e do holofote', () => {
    const light = LADDER.filter(({ quality }) => quality === 'light');
    expect(light.slice(0, 4).map(({ effects }) => effects)).toEqual([
      undefined,
      { detail: 'low' },
      { detail: 'low', smoothing: 'off' },
      { detail: 'low', smoothing: 'off', lights: 'off' },
    ]);
    expect(light.slice(0, 4).every(({ scale }) => scale === 1)).toBe(true);
  });

  it('o desenho em 2D nunca perde nitidez', () => {
    const pilot = Autopilot.startingAt('minimal');
    while (pilot.lower(33, always));
    expect(pilot.rung).toMatchObject({ quality: 'minimal', density: 0.3, scale: 1 });
    // Nem quando quase para: quem precisava de menos pontos já passou pelo pixelado.
    expect(pilot.lower(60, always)).toBe(false);
    expect(LADDER.every(({ quality, scale }) => quality !== 'minimal' || scale === 1)).toBe(true);
  });

  it('o último 3D é o pixelado, e o 2D só vem se nem ele passar de 28 quadros por segundo', () => {
    const pilot = Autopilot.startingAt('light');
    while (pilot.lower(30, always));
    // Primeiro com as bordas lisas, depois sem: é o 3D mais barato que existe.
    expect(pilot.rung).toMatchObject({ quality: 'light', effects: { pixels: 'rough' } });
    const rough = LADDER.findIndex(({ effects }) => effects?.pixels === 'rough');
    expect(LADDER[rough - 1]).toBe(PIXELATED_RUNG);
    expect(LADDER[rough + 1].quality).toBe('minimal');
    expect(renderingOf('light', 'auto', 0.5, pilot.rung.effects)).toMatchObject({
      pixelated: true,
      smooth: false,
      antialias: false,
      scale: 1,
    });
    // Em blocos, as bordas são sempre lisas, a cena não é em HDR e a fração da resolução não vale.
    expect(renderingOf('light', 'auto', 0.5, PIXELATED_RUNG.effects)).toMatchObject({
      pixelated: true,
      smooth: true,
      antialias: true,
      hdr: false,
      scale: 1,
    });
    expect(renderingOf('light', 'auto', 1, { pixels: 'on', bloom: 'high', grain: 'on' }).hdr).toBe(
      false,
    );
    // Só o 3D leve tem blocos.
    expect(applies('pixels', 'light')).toBe(true);
    for (const quality of ['minimal', 'low', 'ultra'] as const) {
      expect(applies('pixels', quality)).toBe(false);
      expect(graphicsOf(quality, { pixels: 'on' }).pixelated).toBe(false);
    }
    expect(graphicsOf('light').pixelated).toBe(false);
    expect(pilot.lower(40, always)).toBe(true);
    expect(pilot.rung.quality).toBe('minimal');
  });

  it('cada bloco do pixelado é um quadrado inteiro de pontos, perto de 256 linhas na tela', () => {
    expect(pixelBlocks(720)).toBe(3);
    expect(pixelBlocks(1080)).toBe(4);
    expect(pixelBlocks(2160)).toBe(8);
    // Tela pequena ainda fica em blocos, e não na resolução cheia.
    expect(pixelBlocks(360)).toBe(2);
  });

  it('do médio para baixo, cede nitidez antes de detalhe', () => {
    const pilot = Autopilot.startingAt('medium');
    expect(pilot.lower(30, always)).toBe(true);
    expect(pilot.rung).toMatchObject({ quality: 'medium', scale: 0.8 });
    expect(pilot.rung.effects).toBeUndefined();
    expect(pilot.lower(24, always)).toBe(true);
    expect(pilot.rung).toMatchObject({ quality: 'medium', scale: 0.65 });
    expect(pilot.lower(20, always)).toBe(true);
    expect(pilot.rung).toMatchObject({ quality: 'medium', effects: { smoothing: 'low' } });
    expect(pilot.lower(20, always)).toBe(true);
    expect(pilot.rung).toMatchObject({ quality: 'medium', effects: { bloom: 'low' } });
  });

  it('devolve a nitidez se perdê-la não deixou o show mais rápido', () => {
    for (const quality of ['medium', 'light'] as const) {
      const useless = Autopilot.startingAt(quality);
      while (useless.rung.scale === 1) useless.lower(50, always);
      const { scale: _, ...softer } = useless.rung;
      // Só julga no fim da sequência: um passo pequeno pode não aparecer na medição.
      let steps = 0;
      while (useless.rung.scale < 1) {
        expect(useless.lower(48, always)).toBe(true);
        expect(++steps).toBeLessThanOrEqual(3);
      }
      expect(useless.rung).toEqual({ ...softer, scale: 1 });
      // Daí em diante só cede o que não é nitidez.
      while (useless.lower(50, always)) expect(useless.rung.scale).toBe(1);
      expect(useless.rung).toMatchObject({ quality: 'minimal', density: 0.3 });
    }

    const useful = Autopilot.startingAt('light');
    while (useful.rung.scale === 1) useful.lower(60, always);
    expect(useful.lower(30, always)).toBe(true);
    expect(useful.rung.scale).toBe(0.65);
    useful.settle();
    expect(useful.rung.scale).toBe(0.65);
  });

  it('um passo de nitidez que não aparece na medição não condena os seguintes', () => {
    // A tela anda de quadro em quadro: 80% da resolução ainda marca 33 ms, 65% já marca 17.
    const pilot = Autopilot.startingAt('medium');
    expect(pilot.lower(33, always)).toBe(true);
    expect(pilot.rung.scale).toBe(0.8);
    expect(pilot.lower(33, always)).toBe(true);
    expect(pilot.rung.scale).toBe(0.65);
    pilot.approve();
    pilot.settle();
    // Mais tarde o show pesa de novo: a nitidez continua valendo como recurso.
    expect(pilot.lower(30, always)).toBe(true);
    expect(pilot.rung).toMatchObject({ scale: 0.65, effects: { smoothing: 'low' } });
  });

  it('nitidez que ajudou não é devolvida por uma lentidão que veio muito depois', () => {
    const pilot = Autopilot.startingAt('medium');
    pilot.lower(30, always);
    pilot.lower(30, always);
    expect(pilot.rung.scale).toBe(0.65);
    // O show andou bem por um tempo com menos pixels; depois, outra cena pesou.
    pilot.steady();
    expect(pilot.lower(30, always)).toBe(true);
    expect(pilot.rung).toMatchObject({ scale: 0.65, effects: { smoothing: 'low' } });
    while (pilot.rung.quality !== 'light') expect(pilot.lower(30, always)).toBe(true);
    // O Baixo inteiro ficou com os 65%; o 3D leve recomeça na resolução cheia.
    expect(LADDER[LADDER.indexOf(pilot.rung) - 1]).toMatchObject({ quality: 'low' });
    expect(pilot.rung).toMatchObject({ quality: 'light', scale: 1 });
    // E o 3D leve também não passa do piso de nitidez que já ajudou.
    // A 30 ms por quadro ainda dá para assistir: ele para no 3D leve, sem virar desenho.
    while (pilot.lower(30, always)) expect(pilot.rung.scale).toBeGreaterThanOrEqual(0.65);
    expect(pilot.rung.quality).toBe('light');
  });

  it('julga a nitidez também quando outra coisa muda junto, como ao pular um degrau', () => {
    const pilot = Autopilot.startingAt('high');
    // Muito longe de caber, desce pulando degraus: o nível e a nitidez mudam no mesmo passo.
    const path: Rung[] = [];
    while (pilot.rung.scale === 1) {
      pilot.lower(50, always);
      path.push(pilot.rung);
    }
    expect(path[path.length - 1].quality).toBe('medium');
    // Nada adiantou: a nitidez volta inteira, e não só o último passo.
    let steps = 0;
    while (pilot.rung.scale < 1) {
      expect(pilot.lower(50, always)).toBe(true);
      expect(++steps).toBeLessThanOrEqual(3);
    }
    while (pilot.lower(50, always)) expect(pilot.rung.scale).toBe(1);
    expect(pilot.softestSolid).toBe(1);
  });

  it('devolve a nitidez do 3D leve se a perda ajudou pouco, e segue para o pixelado', () => {
    const pilot = Autopilot.startingAt('light');
    while (pilot.rung.scale === 1) pilot.lower(34, always);
    expect(pilot.rung.scale).toBe(0.8);
    // Ganhou menos de 15% com menos pontos: não valeu o borrão.
    while (pilot.rung.scale < 1) expect(pilot.lower(33, always)).toBe(true);
    expect(pilot.rung.effects?.pixels).toBeUndefined();
    expect(pilot.lower(33, always)).toBe(true);
    expect(pilot.rung).toMatchObject({ scale: 1, effects: { pixels: 'on' } });
    expect(pilot.lower(33, always)).toBe(true);
    expect(pilot.rung).toMatchObject({ scale: 1, effects: { pixels: 'rough' } });
    expect(pilot.lower(33, always)).toBe(false);
  });

  it('o que coube com menos pixels é testado de novo se a nitidez for devolvida', () => {
    const pilot = Autopilot.startingAt('low');
    expect(pilot.rung.scale).toBe(0.65);
    pilot.approve();
    expect(pilot.leap(always)).toBe(true);
    // O médio não coube, e menos pixels não mudaram nada.
    expect(pilot.lower(30, always)).toBe(true);
    expect(pilot.lower(30, always)).toBe(true);
    expect(pilot.lower(30, always)).toBe(true);
    expect(pilot.rung).toMatchObject({ quality: 'medium', scale: 1 });
    while (pilot.rung.quality === 'medium') expect(pilot.lower(30, always)).toBe(true);
    // O baixo agora é na resolução cheia, que ninguém mediu: não vale como aprovado.
    expect(pilot.rung).toMatchObject({ quality: 'low', scale: 1 });
    expect(pilot.approved).toBe(false);
  });

  it('pula os degraus que não mudariam nada para quem escolheu os gráficos', () => {
    const pilot = Autopilot.startingAt('high');
    const { density } = pilot.rung;
    const matters = (rung: Rung) => rung.density !== density;
    expect(pilot.lower(30, matters)).toBe(true);
    expect(pilot.rung).toMatchObject({ quality: 'minimal', density: 0.3, scale: 1 });
  });

  it('os personagens em 3D ficam até o fim: o 2D só vem depois do 3D mais simples', () => {
    const flat = LADDER.findIndex(({ quality }) => quality === 'minimal');
    const simplest = LADDER[flat - 1];
    expect(simplest).toMatchObject({
      quality: 'light',
      scale: 0.5,
      effects: { pixels: 'rough' },
    });
    expect(optionsOf('light', simplest.effects)).toMatchObject({ lights: 'off', detail: 'low' });
    // Antes dele, o 3D leve inteiro: resolução cheia, bordas lisas e holofote.
    const first = LADDER.findIndex(({ quality }) => quality === 'light');
    expect(LADDER[first]).toEqual({ quality: 'light', density: 0.4, scale: 1 });
    expect(LADDER[first - 1].quality).toBe('low');
    expect(graphicsOf('light')).toMatchObject({ simple: true, hdr: false, shadowSize: 0 });
    // O piso dele não reflete: o reflexo pedido em outro nível não liga a cena em HDR nele.
    expect(graphicsOf('light', { reflections: 'high' })).toMatchObject({
      reflections: 0,
      hdr: false,
    });
    expect(applies('reflections', 'light')).toBe(false);
    expect(LADDER.slice(flat).every(({ quality }) => quality === 'minimal')).toBe(true);
  });

  it('no teste da abertura, sobe um nível inteiro por vez e volta ao que já coube', () => {
    const pilot = Autopilot.startingAt('low');
    pilot.approve();
    const low = pilot.rung;
    expect(pilot.leap(always)).toBe(true);
    expect(pilot.rung).toMatchObject({ quality: 'medium' });
    expect(pilot.rung.effects).toBeUndefined();
    pilot.approve();
    const medium = pilot.rung;
    expect(pilot.leap(always)).toBe(true);
    expect(pilot.rung.quality).toBe('high');
    // O alto não coube: cede um efeito por vez e para no médio, que já tinha cabido.
    const tried: Rung[] = [];
    while (!pilot.approved && pilot.lower(20, always)) tried.push(pilot.rung);
    expect(pilot.rung).toBe(medium);
    expect(tried.length).toBeGreaterThan(1);
    expect(tried.slice(0, -1).every(({ quality }) => quality === 'high')).toBe(true);
    expect(LADDER.indexOf(low)).toBeGreaterThan(LADDER.indexOf(medium));
    // No topo, não há para onde subir.
    const top = Autopilot.startingAt('ultra');
    expect(top.leap(always)).toBe(false);
  });

  it('depois do teste da abertura, o degrau só desce: nada o faz subir de novo', () => {
    const pilot = Autopilot.startingAt('light');
    pilot.approve();
    pilot.settle();
    let lowest = LADDER.indexOf(pilot.rung);
    // O show ficou lento várias vezes, com folga entre elas.
    for (let round = 0; round < LADDER.length; round++) {
      pilot.steady();
      pilot.lower(30, always);
      const now = LADDER.indexOf(pilot.rung);
      expect(now).toBeGreaterThanOrEqual(lowest);
      lowest = now;
    }
  });

  it('durante o show, nitidez que não ajudou não é devolvida: só para de ser cedida', () => {
    for (const quality of ['medium', 'low', 'light'] as const) {
      const pilot = Autopilot.startingAt(quality);
      pilot.approve();
      pilot.settle();
      // Lento sem parar, e menos pixels não mudam nada.
      let last = pilot.rung;
      while (pilot.lower(30, always)) {
        const now = pilot.rung;
        if (now.quality === last.quality) expect(now.scale).toBeLessThanOrEqual(last.scale);
        expect(LADDER.findIndex((rung) => rung.quality === now.quality)).toBeGreaterThanOrEqual(
          LADDER.findIndex((rung) => rung.quality === last.quality),
        );
        last = now;
      }
    }
  });

  it('o médio fica sem o brilho, e com ele sem a cena em HDR, antes de perder as sombras', () => {
    const medium = LADDER.filter(({ quality }) => quality === 'medium');
    const [glowless, last] = medium.slice(-2);
    expect(glowless.effects).toEqual({ smoothing: 'low', bloom: 'off', lights: 'low' });
    expect(graphicsOf('medium', glowless.effects).hdr).toBe(false);
    expect(graphicsOf('medium', medium[medium.length - 3].effects).hdr).toBe(true);
    expect(last.effects).toEqual({ ...glowless.effects, shadows: 'off' });
    expect(LADDER[LADDER.indexOf(last) + 1].quality).toBe('low');
  });

  it('um teste que não mediu nada volta ao último degrau aprovado', () => {
    const pilot = Autopilot.startingAt('high');
    // Sem nada aprovado, não há para onde voltar.
    expect(pilot.retreat()).toBe(false);
    pilot.approve();
    const high = pilot.rung;
    expect(pilot.retreat()).toBe(false);
    expect(pilot.leap(always)).toBe(true);
    expect(pilot.lower(30, always)).toBe(true);
    expect(pilot.rung.quality).toBe('ultra');
    expect(pilot.retreat()).toBe(true);
    expect(pilot.rung).toBe(high);
    expect(pilot.approved).toBe(true);
  });

  it('volta ao degrau aprovado mesmo depois de a nitidez ser devolvida, como no celular de 90 Hz', () => {
    // Baixo aprovado, Médio não coube, perder nitidez não ajudou (14,8, 12,6 e 22,2 ms), o
    // degrau seguinte não pôde ser medido: o show não pode ficar no Médio que ninguém viu caber.
    const pilot = Autopilot.startingAt('low');
    pilot.approve();
    expect(pilot.leap(always)).toBe(true);
    expect(pilot.rung).toMatchObject({ quality: 'medium', scale: 1 });
    expect(pilot.lower(14.8, always)).toBe(true);
    expect(pilot.lower(12.6, always)).toBe(true);
    expect(pilot.rung.scale).toBe(0.65);
    expect(pilot.lower(22.2, always)).toBe(true);
    expect(pilot.rung).toMatchObject({ quality: 'medium', scale: 1 });
    expect(pilot.approved).toBe(false);
    expect(pilot.lower(14.8, always)).toBe(true);
    expect(pilot.rung.quality).toBe('medium');
    expect(pilot.retreat()).toBe(true);
    expect(pilot.rung).toMatchObject({ quality: 'low', scale: 1 });
    // Fim do teste: daí em diante não há mais para onde recuar.
    pilot.settle();
    expect(pilot.retreat()).toBe(false);
  });
});
