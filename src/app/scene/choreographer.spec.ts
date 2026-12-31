import { Random } from '../show/random';
import { TRANSITION_BEATS } from '../show/score';
import { Timeline } from '../show/timeline';
import { Choreographer, Performer } from './choreographer';
import { FORMATIONS, FORMATION_KINDS, MAX_ACTORS } from './formations';
import { GESTURES } from './gestures';
import { MOVE_KINDS, Move, MoveKind, poseOf } from './moves';
import { STAGES, STAGE_KINDS, floorAt } from './stage';

const SCREENS = [
  [1920, 1080],
  [390, 844],
  [844, 390],
  [768, 1024],
  [3440, 1440],
] as const;

describe('passos de dança', () => {
  const room = { x: 50, up: 300 };
  const moveOf = (kind: MoveKind): Move => ({
    kind,
    direction: 1,
    axis: 'z',
    amount: 1,
    gesture: 'loose',
  });

  it.each(MOVE_KINDS)('%s começa e termina em pé e parado', (kind) => {
    for (const progress of [0, 1]) {
      const pose = poseOf(moveOf(kind), progress, room, 200);
      expect(pose.dx).toBeCloseTo(0);
      expect(pose.dy).toBeCloseTo(0);
      expect(Math.sin(pose.angle + pose.turn)).toBeCloseTo(0);
      expect(Math.cos(pose.angle + pose.turn)).toBeCloseTo(1);
      expect(pose.tiltX).toBeCloseTo(0);
      expect(pose.tiltY).toBeCloseTo(0);
      expect(pose.scaleX).toBeCloseTo(1);
      expect(pose.scaleY).toBeCloseTo(1);
    }
  });

  it.each(MOVE_KINDS)('%s fica no espaço do personagem e gira devagar', (kind) => {
    // Passo mais curto possível: 8 batidas no andamento mais rápido.
    const seconds = (8 * 60) / 132;
    const steps = 500;
    let previous = poseOf(moveOf(kind), 0, room, 200);
    for (let step = 1; step <= steps; step++) {
      const pose = poseOf(moveOf(kind), step / steps, room, 200);
      expect(Math.abs(pose.dx)).toBeLessThanOrEqual(room.x + 1e-6);
      expect(-pose.dy).toBeLessThanOrEqual(room.up + 1e-6);
      expect(pose.dy).toBeLessThanOrEqual(1e-6);
      const degrees =
        (Math.abs(pose.angle + pose.turn - previous.angle - previous.turn) * 180) / Math.PI;
      // Uma volta por segundo é o limite: mais que isso vira borrão.
      expect(degrees / (seconds / steps)).toBeLessThan(400);
      for (const tilt of ['tiltX', 'tiltY'] as const) {
        const tilted = (Math.abs(pose[tilt] - previous[tilt]) * 180) / Math.PI;
        expect(tilted / (seconds / steps)).toBeLessThan(400);
      }
      // Sem estalo: nada muda de tamanho de um quadro para o outro.
      expect(Math.abs(pose.scaleY - previous.scaleY)).toBeLessThan(0.02);
      expect(Math.hypot(pose.dx - previous.dx, pose.dy - previous.dy)).toBeLessThan(12);
      previous = pose;
    }
  });

  it.each(Object.entries(GESTURES))('braços em %s ficam ao alcance do corpo', (_, gesture) => {
    for (let count = 0; count <= 16; count += 0.05) {
      for (const { raise, reach, bend, curl } of gesture(count)) {
        expect(raise).toBeGreaterThanOrEqual(-0.2);
        expect(raise).toBeLessThanOrEqual(1.75);
        for (const angle of [reach, bend, curl]) expect(Math.abs(angle)).toBeLessThanOrEqual(1.5);
      }
    }
  });
});

describe('palco', () => {
  const cases = SCREENS.flatMap(([width, height]) =>
    STAGE_KINDS.map((kind) => [kind, width, height] as const),
  );

  it.each(cases)('%s em %ix%i fica de pé no chão, e todos aparecem', (kind, width, height) => {
    for (let seed = 0; seed < 30; seed++) {
      const wanted = 2 + (seed % 13);
      const stage = STAGES[kind](width, height, Random.seeded(seed), wanted);
      // Só o solo deixa o palco para um.
      expect(stage.count).toBeGreaterThanOrEqual(kind === 'spotlight' ? 1 : 2);
      expect(stage.count).toBeLessThanOrEqual(MAX_ACTORS);
      for (let beat = 0; beat < 130; beat += 3.5) {
        const spots = Array.from({ length: stage.count }, (_, slot) =>
          stage.spotAt(slot, beat, beat),
        );
        spots.forEach((spot, index) => {
          const { x, y, size, depth = -1, room } = spot;
          expect(y + size / 2).toBeCloseTo(floorAt(width, height, depth), 3);
          expect(depth).toBeGreaterThanOrEqual(0);
          expect(depth).toBeLessThanOrEqual(1);
          expect(x - size / 2).toBeGreaterThanOrEqual(-1);
          expect(x + size / 2).toBeLessThanOrEqual(width + 1);
          expect(y - size * 0.62).toBeGreaterThanOrEqual(0);
          expect(room.x).toBeGreaterThanOrEqual(0);
          // Um pode passar na frente do outro, mas nunca no mesmo lugar do chão.
          for (const other of spots.slice(index + 1)) {
            const gap = Math.hypot(
              (x - other.x) / size,
              ((depth - (other.depth ?? 0)) * height * 0.5) / size,
            );
            if (gap < 0.27) throw new Error(`batida ${beat}, ${stage.count}: ${gap}`);
          }
        });
      }
    }
  });
});

describe('formações', () => {
  const cases = SCREENS.flatMap(([width, height]) =>
    FORMATION_KINDS.map((kind) => [kind, width, height] as const),
  );

  it.each(cases)('%s em %ix%i cabe no elenco e não sobrepõe personagens', (kind, width, height) => {
    for (let seed = 0; seed < 40; seed++) {
      const formation = FORMATIONS[kind](width, height, Random.seeded(seed));
      expect(formation.count).toBeGreaterThanOrEqual(2);
      expect(formation.count).toBeLessThanOrEqual(MAX_ACTORS);

      for (let beat = 0; beat < 120; beat += 7) {
        const spots = Array.from({ length: formation.count }, (_, slot) =>
          formation.spotAt(slot, beat, beat),
        );
        spots.forEach((a, index) => {
          expect(a.room.x).toBeGreaterThanOrEqual(0);
          expect(a.room.up).toBeGreaterThanOrEqual(0);
          for (const b of spots.slice(index + 1)) {
            const distance = Math.hypot(a.x - b.x, a.y - b.y);
            expect(distance).toBeGreaterThanOrEqual((a.size + b.size) / 2);
          }
        });
      }
    }
  });
});

describe('modo bebê', () => {
  it.each(SCREENS)('em %ix%i ninguém pisa no chão, e sempre há alguém em cena', (width, height) => {
    const random = Random.seeded(width);
    const timeline = new Timeline(random, { styles: ['calm'] });
    const show = new Choreographer(random, timeline, width, height);
    Object.assign(show, { density: 0.5, gapless: true });
    show.allowFloor(false, 0);
    show.restart();
    const looks = new Set<object>();
    let most = 0;
    for (let beat = 0; beat < 3000; beat += 0.25) {
      const stage = show.stageAt(beat);
      stage.forEach(({ look }) => looks.add(look));
      most = Math.max(most, stage.length);
      expect(show.groundAt(beat)).toBe(0);
      if (beat > 12 && !stage.length) throw new Error(`vazio na batida ${beat}`);
    }
    expect(most).toBeLessThanOrEqual(8);
    expect(looks.size).toBeGreaterThan(20);
  });

  it('desligar o chão no meio de uma dança tira todos dele', () => {
    const random = Random.seeded(4);
    const timeline = new Timeline(random);
    const show = new Choreographer(random, timeline, 1920, 1080);
    let beat = 0;
    while (show.groundAt(beat) < 1) show.stageAt((beat += 0.25));
    show.allowFloor(false, beat);
    for (const end = beat + 16; beat < end; beat += 0.25) show.stageAt(beat);
    expect(show.groundAt(beat)).toBe(0);
  });
});

describe('coreografia', () => {
  it.each(SCREENS)(
    'em %ix%i roda 40 minutos sem salto, e só esvazia na troca de música',
    (width, height) => {
      const random = Random.seeded(width);
      const timeline = new Timeline(random);
      const show = new Choreographer(random, timeline, width, height);
      const limit = Math.max(width, height) * 0.06;
      const looks = new Set<object>();
      const formations = new Set<string>();
      let previous = new Map<object, Performer>();

      for (let beat = 0; beat < 3000; beat += 0.1) {
        const stage = show.stageAt(beat);
        const current = new Map(stage.map((performer) => [performer.look as object, performer]));
        let jump = 0;
        for (const [look, performer] of current) {
          looks.add(look);
          const before = previous.get(look);
          if (!before) continue;
          const dx = performer.x + performer.pose.dx - before.x - before.pose.dx;
          const dy = performer.y + performer.pose.dy - before.y - before.pose.dy;
          jump = Math.max(jump, Math.hypot(dx, dy));
        }
        const { startBeat, beats } = timeline.sceneAt(beat);
        const changing = beat < startBeat + 10 || beat > startBeat + beats - 13;
        if (jump >= limit || (!stage.length && !changing)) {
          throw new Error(`batida ${beat}: salto de ${jump}, ${stage.length} personagens`);
        }
        formations.add(show.formationKind);
        previous = current;
      }

      // Em algumas telas, há formação que nunca tem o tamanho que a música pede.
      expect(formations.size).toBeGreaterThanOrEqual(13);
      expect(looks.size).toBeGreaterThan(100);
    },
  );

  it('continua sem salto quando a tela gira no meio da dança', () => {
    const random = Random.seeded(7);
    const show = new Choreographer(random, new Timeline(random), 390, 844);
    for (let beat = 0; beat < 45; beat += 0.1) show.stageAt(beat);
    show.resize(844, 390, 45);
    const before = new Map(show.stageAt(45).map((performer) => [performer.look, { ...performer }]));
    for (const performer of show.stageAt(45.05)) {
      const old = before.get(performer.look);
      if (old) expect(Math.hypot(performer.x - old.x, performer.y - old.y)).toBeLessThan(10);
    }
  });
});

describe('sincronia', () => {
  it('na maior parte do show, vários personagens fazem o mesmo passo', () => {
    const random = Random.seeded(11);
    const show = new Choreographer(random, new Timeline(random), 1920, 1080);
    let [together, samples] = [0, 0];
    for (let beat = 0; beat < 3000; beat += 0.5) {
      const stage = show.stageAt(beat);
      const groups = new Map<string, number>();
      for (const { axis, pose, progress } of stage) {
        const turn = Math.abs(pose.turn).toFixed(2);
        const key = `${axis}:${progress.toFixed(2)}:${turn}:${Math.abs(pose.angle).toFixed(2)}`;
        groups.set(key, (groups.get(key) ?? 0) + 1);
      }
      if (Math.max(...groups.values()) >= stage.length * 0.4) together++;
      samples++;
    }
    expect(together / samples).toBeGreaterThan(0.45);
  });
});

describe('direção de palco', () => {
  const show = (seed: number) => {
    const random = Random.seeded(seed);
    const timeline = new Timeline(random);
    return { timeline, show: new Choreographer(random, timeline, 1920, 1080) };
  };

  it('o coro sai e deixa o palco para um solo, que tem o destaque', () => {
    let [solos, alone] = [0, 0];
    for (const seed of [5, 6, 7]) {
      const { show: stage, timeline } = show(seed);
      for (let beat = 0; beat < 6000; beat += 2) {
        const performers = stage.stageAt(beat);
        if (stage.formationKind !== 'spotlight') continue;
        // Depois de todos chegarem e saírem, só resta um.
        if (beat < timeline.cueAt(beat).beat + TRANSITION_BEATS) continue;
        solos++;
        if (performers.length === 1 && performers[0].featured) alone++;
      }
    }
    expect(solos).toBeGreaterThan(40);
    expect(alone).toBe(solos);
  });

  it('nunca há mais de um destaque, e só no chão', () => {
    const { show: stage } = show(8);
    let featured = 0;
    for (let beat = 0; beat < 6000; beat += 1) {
      const stars = stage.stageAt(beat).filter((performer) => performer.featured);
      expect(stars.length).toBeLessThanOrEqual(1);
      if (stars.length) expect(stage.groundAt(beat)).toBe(1);
      featured += stars.length;
    }
    expect(featured).toBeGreaterThan(300);
  });

  it('quem entra vem um de cada vez, e o último chega com a parte nova da música', () => {
    const { show: stage, timeline } = show(10);
    let [lines, late] = [0, 0];
    for (let beat = 0; beat < 6000;) {
      const { beat: start, until } = timeline.cueAt(beat);
      const counts: number[] = [];
      for (let at = start; at <= start + TRANSITION_BEATS; at += 0.5) {
        const performers = stage.stageAt(Math.max(beat, at));
        // Quem flutua também entra por cima e por baixo.
        const inside = ({ x, y }: Performer) => x > 0 && x < 1920 && y > 0 && y < 1080;
        counts.push(performers.filter(inside).length);
      }
      const arrived = stage.stageAt(start + TRANSITION_BEATS + 0.01);
      const steps = new Set(counts).size;
      // Três ou mais entrando: a tela enche em vários degraus, e não de uma vez.
      if (counts[counts.length - 1] - Math.min(...counts) >= 3) {
        lines++;
        if (steps < 4) late++;
      }
      // As filas que flutuam atravessam a borda da tela; no chão, todos já estão no lugar.
      if (stage.groundAt(start + TRANSITION_BEATS + 0.01) === 1) {
        for (const { x } of arrived) {
          expect(x).toBeGreaterThan(0);
          expect(x).toBeLessThan(1920);
        }
      }
      beat = until;
    }
    expect(lines).toBeGreaterThan(10);
    expect(late).toBe(0);
  });
});

describe('densidade', () => {
  it.each(SCREENS)('em %i×%i, densidade baixa limita quem dança', (width, height) => {
    const random = Random.seeded(11);
    for (const [density, most] of [
      [0.3, 5],
      [0.7, 10],
    ]) {
      const show = new Choreographer(random, new Timeline(random), width, height);
      show.density = density;
      for (let dance = 0; dance < 40; dance++) {
        show.restart();
        expect(show.opening.length).toBeGreaterThan(0);
        expect(show.opening.length).toBeLessThanOrEqual(most);
      }
    }
  });
});

describe('música e dança', () => {
  /** Quantos dançam, quanto se mexem e quem são, em cada parte de várias músicas. */
  const play = (seed: number, mood?: number, beats = 3000) => {
    const random = Random.seeded(seed);
    const timeline = new Timeline(random, { mood });
    const show = new Choreographer(random, timeline, 1920, 1080);
    const casts = new Map<number, Set<object>>();
    let [people, samples] = [0, 0];
    const pairs: [level: number, count: number][] = [];
    for (let beat = 0; beat < beats; beat += 0.5) {
      const stage = show.stageAt(beat);
      const { index } = timeline.sceneAt(beat);
      const cast = casts.get(index) ?? new Set();
      for (const { look } of stage) cast.add(look);
      casts.set(index, cast);
      people += stage.length;
      samples++;
      const act = timeline.actAt(beat);
      if (beat === act.startBeat + 24 && act.role !== 'outro' && act.role !== 'intro')
        pairs.push([act.level, stage.length]);
    }
    return { casts, average: people / samples, pairs };
  };

  it('quando a música acaba, o elenco inteiro se renova', () => {
    const { casts } = play(3);
    expect(casts.size).toBeGreaterThan(8);
    for (let index = 1; index < casts.size; index++) {
      const before = casts.get(index - 1)!;
      expect([...casts.get(index)!].filter((look) => before.has(look))).toEqual([]);
    }
  });

  it('dança no chão em 50% a 60% do tempo do show, sem ficar presa nele nem no ar', () => {
    const shares: number[] = [];
    /** A maior sequência de batidas no ar e no chão. */
    const longest = [0, 0];
    let flips = 0;
    for (const seed of [3, 5, 7, 12, 21, 77]) {
      const random = Random.seeded(seed);
      const show = new Choreographer(random, new Timeline(random), 1920, 1080);
      let [ground, samples] = [0, 0];
      let since = 0;
      let last = -1;
      for (let beat = 0; beat < 12_000; beat += 4) {
        const stage = show.stageAt(beat);
        if (!stage.length) continue;
        const presence = show.groundAt(beat);
        const side = presence > 0.5 ? 1 : 0;
        if (side !== last) [since, last] = [beat, side];
        longest[side] = Math.max(longest[side], beat - since);
        ground += presence;
        samples++;
        if (!presence && stage.some(({ axis, pose }) => axis !== 'y' && pose.turn > 1)) flips++;
      }
      shares.push(ground / samples);
    }
    const average = shares.reduce((sum, share) => sum + share, 0) / shares.length;
    expect(average).toBeGreaterThan(0.5);
    expect(average).toBeLessThan(0.6);
    // Nenhum show sozinho foge muito disso.
    expect(Math.min(...shares)).toBeGreaterThan(0.45);
    expect(Math.max(...shares)).toBeLessThan(0.65);
    expect(flips).toBeGreaterThan(100);
    // Depois de três danças seguidas no chão, a próxima é no ar; e o ar puxa de volta.
    expect(Math.max(...longest)).toBeLessThan(320);
  });

  it('música lenta tem pouca gente, e a de festa enche o palco', () => {
    const [lullaby, party] = [play(4, 0.08), play(4, 1, 15_000)];
    expect(lullaby.average).toBeLessThan(6);
    expect(party.average).toBeGreaterThan(lullaby.average * 1.5);
    const crowd = (low: number, high: number) => {
      const counts = party.pairs.filter(([level]) => level >= low && level < high);
      return counts.reduce((sum, [, count]) => sum + count, 0) / counts.length;
    };
    expect(crowd(0.8, 1.01)).toBeGreaterThan(crowd(0, 0.65) + 1);
  });

  it('quem entra chega ao lugar junto com a parte nova da música', () => {
    const timeline = new Timeline(Random.seeded(9));
    for (let beat = 0; beat < 3000;) {
      const { act, beat: start, until } = timeline.cueAt(beat);
      const { startBeat, beats } = timeline.sceneAt(beat);
      if (act) expect(act.startBeat).toBe(start + TRANSITION_BEATS);
      else expect(until).toBe(startBeat + beats);
      expect((until - start) % 8).toBe(0);
      expect(until - start).toBeGreaterThanOrEqual(TRANSITION_BEATS);
      beat = until;
    }
  });
});

describe('linha do tempo', () => {
  it('encadeia músicas de 2 a 6 minutos sem buraco', () => {
    const timeline = new Timeline(Random.seeded(3));
    let scene = timeline.sceneAt(0);
    for (let index = 0; index < 50; index++) {
      const end = scene.startBeat + scene.beats;
      let [beat, seconds] = [scene.startBeat, scene.startSeconds];
      for (const act of scene.acts) {
        expect(act.startBeat).toBe(beat);
        expect(act.startSeconds).toBeCloseTo(seconds);
        expect(timeline.beatAt(seconds + 1)).toBeCloseTo(beat + 1 / act.secondsPerBeat);
        expect(timeline.secondsAt(beat + 1)).toBeCloseTo(seconds + act.secondsPerBeat);
        const tempo = 60 / act.secondsPerBeat;
        // Rápido para dançar, sem as cambalhotas virarem borrão.
        expect(tempo).toBeGreaterThan(48);
        expect(tempo).toBeLessThanOrEqual(134);
        beat += act.beats;
        seconds += act.beats * act.secondsPerBeat;
      }
      expect(beat).toBe(end);
      const minutes = (seconds - scene.startSeconds) / 60;
      expect(minutes).toBeGreaterThanOrEqual(2);
      expect(minutes).toBeLessThanOrEqual(6);
      const next = timeline.sceneAt(end);
      expect(next.index).toBe(scene.index + 1);
      expect(next.startSeconds).toBeCloseTo(seconds);
      scene = next;
    }
  });

  it('acelera conforme a música cresce', () => {
    const { acts } = new Timeline(Random.seeded(5)).sceneAt(0);
    const peak = acts.reduce((one, other) => (other.level > one.level ? other : one));
    expect(peak.secondsPerBeat).toBeLessThan(acts[0].secondsPerBeat);
    expect(acts[acts.length - 1].secondsPerBeat).toBeGreaterThan(acts[0].secondsPerBeat);
  });
});
