import { describe, expect, it } from 'vitest';
import { SessionEngine, TIMED_SESSION_MS } from '../src/drill/engine';
import { RandomSelector } from '../src/drill/selector';
import { MODES, buildReadPool, type ModeSettings, type PoolItem } from '../src/drill/modes';
import { summarize } from '../src/drill/results';
import { TUNINGS } from '../src/music/bass';
import { sounding, noteName } from '../src/music/note';
import { rng } from './synth';
import { FakeClock, ev } from './drill-helpers';

const settings = (o: Partial<ModeSettings> = {}): ModeSettings => ({
  ...MODES.read.defaults,
  ...o,
});

describe('read pool', () => {
  it('default: naturals on all strings, frets 0-4', () => {
    const pool = buildReadPool(TUNINGS.standard4, settings());
    expect(pool.map((p) => noteName(p.midi))).toEqual([
      'E1',
      'F1',
      'G1',
      'A1',
      'B1',
      'C2',
      'D2',
      'E2',
      'F2',
      'G2',
      'A2',
      'B2',
    ]);
    expect(pool[0]!.key).toBe('E2'); // keyed by written pitch
  });

  it('sharps vs flats spell the same pitches differently', () => {
    const sharps = buildReadPool(
      TUNINGS.standard4,
      settings({ accidentals: 'sharps', strings: [0] }),
    );
    const flats = buildReadPool(
      TUNINGS.standard4,
      settings({ accidentals: 'flats', strings: [0] }),
    );
    expect(sharps.map((p) => p.midi)).toEqual(flats.map((p) => p.midi));
    expect(sharps.map((p) => p.key)).toEqual(['E2', 'F2', 'F#2', 'G2', 'G#2']);
    expect(flats.map((p) => p.key)).toEqual(['E2', 'F2', 'Gb2', 'G2', 'Ab2']);
  });

  it('ledger-line limit drops notes far from the staff', () => {
    // Written E2 (open E) needs one ledger line below.
    const none = buildReadPool(TUNINGS.standard4, settings({ ledgerLimit: 0, strings: [0] }));
    expect(none.map((p) => p.key)).toEqual(['F2', 'G2']); // E2 dropped; frets 0-4 never reach A
  });

  it('strings beyond the tuning are ignored', () => {
    const pool = buildReadPool(TUNINGS.standard4, settings({ strings: [3, 4, 5] }));
    expect(pool.map((p) => noteName(p.midi))).toEqual(['G2', 'A2', 'B2']);
  });
});

describe('random selector', () => {
  const pool = 'ABCDEFGH'.split('').map((key) => ({ key }));
  it('no immediate repeats; skips the last three with 6+ items; roughly uniform', () => {
    const sel = new RandomSelector(rng(42));
    const recent: string[] = [];
    const counts: Record<string, number> = {};
    for (let i = 0; i < 10000; i++) {
      const it = sel.next(pool, recent);
      expect(recent.slice(-3)).not.toContain(it.key);
      recent.push(it.key);
      if (recent.length > 3) recent.shift();
      counts[it.key] = (counts[it.key] ?? 0) + 1;
    }
    for (const k of Object.keys(counts))
      expect(Math.abs(counts[k]! / 10000 - 1 / 8) / (1 / 8)).toBeLessThan(0.05);
  });
  it('two items alternate', () => {
    const sel = new RandomSelector(rng(1));
    const two = [{ key: 'a' }, { key: 'b' }];
    expect(sel.next(two, ['a']).key).toBe('b');
  });
});

function makeEngine(o: Partial<ModeSettings> = {}, extra = {}) {
  const clock = new FakeClock();
  const s = settings(o);
  const pool = buildReadPool(TUNINGS.standard4, s);
  const engine = new SessionEngine(
    {
      pool,
      selector: new RandomSelector<PoolItem>(rng(7)),
      length: s.length,
      timeLimitMs: s.timeLimit * 1000,
      octaveLenient: s.octaveLenient,
      ...extra,
    },
    clock,
  );
  return { engine, clock };
}

describe('session engine', () => {
  it('correct answer: response time to onset, next prompt after 400 ms', () => {
    const { engine, clock } = makeEngine();
    engine.start();
    const first = engine.state.current!;
    clock.advance(900);
    engine.input(ev(first.midi, clock.t - 100)); // plucked 100 ms ago, detected now
    expect(engine.state.phase).toBe('correct');
    expect(engine.state.attempts[0]!.responseMs).toBe(800);
    clock.advance(399);
    expect(engine.state.phase).toBe('correct');
    clock.advance(1);
    expect(engine.state.phase).toBe('prompt');
    expect(engine.state.current!.key).not.toBe(first.key);
  });

  it('wrong note shows a ghost and keeps the prompt; two misses reveal and move on', () => {
    const { engine, clock } = makeEngine();
    engine.start();
    const target = engine.state.current!.midi;
    engine.input(ev(target + 1, clock.t + 10));
    expect(engine.state.phase).toBe('prompt');
    expect(engine.state.ghost).toBe(target + 1);
    engine.input(ev(target + 2, clock.t + 20));
    expect(engine.state.phase).toBe('revealed');
    expect(engine.state.attempts[0]).toMatchObject({
      result: 'missed',
      wrong: [target + 1, target + 2],
    });
    clock.advance(2000);
    expect(engine.state.phase).toBe('prompt');
    expect(engine.state.ghost).toBeNull();
  });

  it('ignores notes plucked before the prompt appeared', () => {
    const { engine, clock } = makeEngine();
    engine.start();
    const shown = engine.state.shownAt;
    engine.input(ev(engine.state.current!.midi, shown - 50));
    expect(engine.state.phase).toBe('prompt');
    expect(engine.state.attempts).toHaveLength(0);
    void clock;
  });

  it('ignores input while showing feedback', () => {
    const { engine, clock } = makeEngine();
    engine.start();
    engine.input(ev(engine.state.current!.midi, clock.t));
    engine.input(ev(0, clock.t));
    expect(engine.state.attempts).toHaveLength(1);
  });

  it('time limit reveals the answer', () => {
    const { engine, clock } = makeEngine({ timeLimit: 3 });
    engine.start();
    expect(engine.state.deadline).toBe(clock.t + 3000);
    clock.advance(3000);
    expect(engine.state.phase).toBe('revealed');
    expect(engine.state.attempts[0]).toMatchObject({ result: 'missed', timedOut: true });
  });

  it('octave: wrong by default, accepted as a slip when lenient', () => {
    const strict = makeEngine();
    strict.engine.start();
    const t = strict.engine.state.current!.midi;
    strict.engine.input(ev(t + 12, strict.clock.t));
    expect(strict.engine.state.phase).toBe('prompt');

    const lenient = makeEngine({ octaveLenient: true });
    lenient.engine.start();
    const t2 = lenient.engine.state.current!.midi;
    lenient.engine.input(ev(t2 - 12, lenient.clock.t));
    expect(lenient.engine.state.phase).toBe('correct');
    expect(lenient.engine.state.attempts[0]!.octaveSlip).toBe(true);
  });

  it('a 20-note session ends after 20 prompts; streaks and summary', () => {
    const { engine, clock } = makeEngine();
    engine.start();
    let n = 0;
    while (engine.state.phase !== 'done') {
      const target = engine.state.current!.midi;
      clock.advance(1000);
      if (n === 5) engine.input(ev(target + 1, clock.t));
      engine.input(ev(target, clock.t - 50));
      clock.advance(400);
      n++;
    }
    expect(n).toBe(20);
    expect(engine.state.attempts).toHaveLength(20);
    expect(engine.state.bestStreak).toBe(20);
    const sum = summarize(engine.state.attempts);
    expect(sum).toMatchObject({ total: 20, correct: 20, accuracy: 1, medianMs: 950 });
    expect(sum.slowest).toHaveLength(5);
  });

  it('timed session ends after five minutes', () => {
    const { engine, clock } = makeEngine({ length: 'time5' });
    engine.start();
    expect(engine.state.total).toBeNull();
    while (engine.state.phase !== 'done') {
      clock.advance(10_000);
      if (engine.state.phase === 'prompt') engine.input(ev(engine.state.current!.midi, clock.t));
      clock.advance(400);
    }
    expect(clock.t - engine.state.startedAt).toBeGreaterThanOrEqual(TIMED_SESSION_MS);
    // One prompt every 10.4 s; a prompt is shown only before the five minutes are up.
    expect(engine.state.attempts.length).toBe(Math.ceil(TIMED_SESSION_MS / 10_400));
  });

  it('stop ends early', () => {
    const { engine } = makeEngine();
    engine.start();
    engine.stop();
    expect(engine.state.phase).toBe('done');
    expect(engine.state.attempts).toHaveLength(0);
  });

  it('summary counts octave errors among wrong notes', () => {
    const { engine, clock } = makeEngine();
    engine.start();
    const t = engine.state.current!.midi;
    engine.input(ev(t + 12, clock.t));
    engine.input(ev(t + 1, clock.t));
    expect(summarize(engine.state.attempts)).toMatchObject({
      octaveErrors: 1,
      missed: [engine.state.attempts[0]!.item],
    });
    void sounding;
  });
});
