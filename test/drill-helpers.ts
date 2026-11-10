import type { EngineDeps } from '../src/drill/engine';
import type { NoteEvent } from '../src/audio/stabilizer';
import { sounding } from '../src/music/note';

/** Manual clock and timer queue for engine tests. */
export class FakeClock implements EngineDeps {
  t = 1000;
  private timers: { at: number; fn: () => void; id: number }[] = [];
  private nextId = 0;
  now = () => this.t;
  schedule = (fn: () => void, ms: number) => {
    const id = this.nextId++;
    this.timers.push({ at: this.t + ms, fn, id });
    return () => {
      this.timers = this.timers.filter((x) => x.id !== id);
    };
  };
  advance(ms: number): void {
    const end = this.t + ms;
    for (;;) {
      this.timers.sort((a, b) => a.at - b.at);
      const next = this.timers[0];
      if (!next || next.at > end) break;
      this.timers.shift();
      this.t = next.at;
      next.fn();
    }
    this.t = end;
  }
}

export function ev(midi: number, onsetTime: number): NoteEvent {
  return { midi: sounding(midi), cents: 0, onsetTime, detectTime: onsetTime + 150 };
}
