import { Autopilot, LADDER, Rung } from './autopilot';
import { OPTIONS, OPTION_KEYS, QUALITIES, applies, graphicsOf, optionsOf } from './graphics';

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
    while (pilot.raise(always));
    expect(pilot.rung).toMatchObject({ quality: 'medium' });
    expect(pilot.rung.effects).toBeUndefined();
    const free = Autopilot.startingAt('low');
    while (free.leap(always));
    expect(free.rung.quality).toBe('ultra');
  });

  it('acima de 28 quadros por segundo, fica no 3D mais simples em vez de virar 2D', () => {
    const pilot = Autopilot.startingAt('ultra');
    for (let milliseconds = 33; pilot.lower(milliseconds, always); milliseconds *= 0.999);
    expect(pilot.rung).toMatchObject({ quality: 'light', effects: { detail: 'low' } });
    expect(pilot.lower(60, always)).toBe(true);
    expect(pilot.rung.quality).toBe('minimal');
  });

  it('o desenho em 2D não perde nitidez enquanto passar de 28 quadros por segundo', () => {
    const pilot = Autopilot.startingAt('minimal');
    while (pilot.lower(33, always));
    expect(pilot.rung).toMatchObject({ quality: 'minimal', density: 0.3, scale: 1 });
    expect(pilot.lower(60, always)).toBe(true);
    expect(pilot.rung.scale).toBeLessThan(1);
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
    for (const quality of ['medium', 'minimal'] as const) {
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

    const useful = Autopilot.startingAt('minimal');
    while (useful.rung.scale === 1) useful.lower(60, always);
    expect(useful.lower(42, always)).toBe(true);
    expect(useful.rung.scale).toBe(0.65);
    useful.settle();
    expect(useful.raise(always)).toBe(true);
    expect(useful.rung.scale).toBe(0.8);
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

  it('devolve a nitidez do 2D se a perda ajudou pouco e o show parou de descer', () => {
    const pilot = Autopilot.startingAt('minimal');
    while (pilot.rung.scale === 1) pilot.lower(40, always);
    expect(pilot.rung.scale).toBe(0.8);
    // Passou de 28 quadros por segundo, mas ganhou menos de 15%: não valeu o borrão.
    expect(pilot.lower(35, always)).toBe(true);
    expect(pilot.rung.scale).toBe(1);
    expect(pilot.lower(35, always)).toBe(false);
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
    expect(simplest).toMatchObject({ quality: 'light', scale: 0.5 });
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

  it('durante o show, tenta cada degrau acima uma vez, mesmo além do teste da abertura', () => {
    const pilot = Autopilot.startingAt('medium');
    pilot.settle();
    const start = LADDER.indexOf(pilot.rung);
    expect(pilot.raise(always)).toBe(true);
    const above = pilot.rung;
    expect(LADDER.indexOf(above)).toBe(start - 1);
    // Não deu: volta, e não insiste no mesmo degrau.
    pilot.lower(30, always);
    expect(pilot.raise(always)).toBe(false);
    expect(LADDER.indexOf(pilot.rung)).toBe(start);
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
    expect(pilot.raise(always)).toBe(true);
    expect(pilot.retreat()).toBe(false);
  });
});
