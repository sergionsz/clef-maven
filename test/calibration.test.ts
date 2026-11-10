import { describe, expect, it } from 'vitest';
import { judgeOpenString, noiseFloorFrom } from '../src/audio/calibration';
import { migrateSettings, defaultSettings } from '../src/stats/store';
import { runPipeline } from './helpers';
import { addNoise, silence } from './synth';

describe('calibration', () => {
  it('noise floor near the true noise level', () => {
    const x = addNoise(silence(1000, 48000), 0.01); // -40 dBFS
    const { frames } = runPipeline(x, 48000);
    const floor = noiseFloorFrom(frames);
    expect(floor).toBeGreaterThan(-41);
    expect(floor).toBeLessThan(-38);
  });

  it('judges open strings', () => {
    expect(judgeOpenString(28, [28, 28, 28])).toBe('ok');
    expect(judgeOpenString(28, [40, 28, 40])).toBe('octave');
    expect(judgeOpenString(28, [29, 28])).toBe('wrong');
    expect(judgeOpenString(28, [])).toBe('none');
  });
});

describe('settings migration', () => {
  it('fills defaults for empty or partial data', () => {
    expect(migrateSettings(undefined)).toEqual(defaultSettings());
    const m = migrateSettings({ version: 1, tuning: 'standard5' });
    expect(m.tuning).toBe('standard5');
    expect(m.channel).toBe('mix');
    expect(m.inputs).toEqual({});
  });
});

describe('settings migration: modes', () => {
  it('fills missing mode fields from defaults and keeps saved ones', () => {
    const m = migrateSettings({ version: 1, modes: { read: { fretMax: 9 } } });
    expect(m.modes.read.fretMax).toBe(9);
    expect(m.modes.read.fretMin).toBe(0);
    expect(m.modes.read.accidentals).toBe('naturals');
    expect(m.practiceInput).toBe('mic');
  });
});
