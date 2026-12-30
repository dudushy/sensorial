import { Random } from '../show/random';
import { Timeline } from '../show/timeline';
import { Choreographer, Performer } from './choreographer';
import { FORMATIONS, FORMATION_KINDS, MAX_ACTORS } from './formations';
import { MOVE_KINDS, poseOf } from './moves';

const SCREENS = [
  [1920, 1080],
  [390, 844],
  [844, 390],
  [768, 1024],
  [3440, 1440],
] as const;

describe('passos de dança', () => {
  const room = { x: 50, up: 300 };

  it.each(MOVE_KINDS)('%s começa e termina em pé e parado', (kind) => {
    for (const progress of [0, 1]) {
      const pose = poseOf({ kind, direction: 1, axis: 'z', amount: 1 }, progress, room, 200);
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
    // Passo mais curto possível: 8 batidas no andamento mais rápido (84 BPM).
    const seconds = (8 * 60) / 84;
    const steps = 500;
    let previous = poseOf({ kind, direction: 1, axis: 'z', amount: 1 }, 0, room, 200);
    for (let step = 1; step <= steps; step++) {
      const pose = poseOf({ kind, direction: 1, axis: 'z', amount: 1 }, step / steps, room, 200);
      expect(Math.abs(pose.dx)).toBeLessThanOrEqual(room.x + 1e-6);
      expect(-pose.dy).toBeLessThanOrEqual(room.up + 1e-6);
      expect(pose.dy).toBeLessThanOrEqual(1e-6);
      const degrees =
        (Math.abs(pose.angle + pose.turn - previous.angle - previous.turn) * 180) / Math.PI;
      expect(degrees / (seconds / steps)).toBeLessThan(125);
      for (const tilt of ['tiltX', 'tiltY'] as const) {
        const tilted = (Math.abs(pose[tilt] - previous[tilt]) * 180) / Math.PI;
        expect(tilted / (seconds / steps)).toBeLessThan(125);
      }
      previous = pose;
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

describe('coreografia', () => {
  it.each(SCREENS)('em %ix%i roda 40 minutos sem salto e sem tela vazia', (width, height) => {
    const random = Random.seeded(width);
    const show = new Choreographer(random, new Timeline(random), width, height);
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
      if (jump >= limit || !stage.length) {
        throw new Error(`batida ${beat}: salto de ${jump}, ${stage.length} personagens`);
      }
      formations.add(show.formationKind);
      previous = current;
    }

    expect(formations.size).toBe(FORMATION_KINDS.length);
    expect(looks.size).toBeGreaterThan(100);
  });

  it('continua sem salto quando a tela gira no meio da dança', () => {
    const random = Random.seeded(7);
    const show = new Choreographer(random, new Timeline(random), 390, 844);
    for (let beat = 0; beat < 50; beat += 0.1) show.stageAt(beat);
    show.resize(844, 390, 50);
    const before = new Map(show.stageAt(50).map((performer) => [performer.look, performer]));
    for (const performer of show.stageAt(50.05)) {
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

describe('linha do tempo', () => {
  it('encadeia cenas de 5 a 10 minutos sem buraco', () => {
    const timeline = new Timeline(Random.seeded(3));
    let scene = timeline.sceneAt(0);
    for (let index = 0; index < 50; index++) {
      const minutes = (scene.beats * scene.secondsPerBeat) / 60;
      expect(minutes).toBeGreaterThanOrEqual(5);
      expect(minutes).toBeLessThanOrEqual(10);
      const next = timeline.sceneAt(scene.startBeat + scene.beats);
      expect(next.index).toBe(scene.index + 1);
      expect(next.startSeconds).toBeCloseTo(
        scene.startSeconds + scene.beats * scene.secondsPerBeat,
      );
      expect(timeline.beatAt(next.startSeconds + 1)).toBeCloseTo(
        next.startBeat + 1 / next.secondsPerBeat,
      );
      scene = next;
    }
  });
});
