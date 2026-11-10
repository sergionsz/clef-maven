import { get, set } from 'idb-keyval';
import type { TuningId } from '../music/bass';
import type { InputChannel } from '../audio/mic';
import type { OpenStringResult } from '../audio/calibration';

export const SETTINGS_KEY = 'settings:v1';
export const SETTINGS_VERSION = 1;

export interface InputCalibration {
  noiseFloorDb?: number;
  /** Open-string test result per string index of the tuning it was taken with. */
  openStrings?: { tuning: TuningId; results: OpenStringResult[]; at: number };
}

export interface Settings {
  version: typeof SETTINGS_VERSION;
  tuning: TuningId;
  fretCount: 20 | 21 | 24;
  leftHanded: boolean;
  deviceId?: string;
  channel: InputChannel;
  noteNames: 'letters' | 'solfege';
  /** Keyed by input device id ("default" when unknown). */
  inputs: Record<string, InputCalibration>;
}

export function defaultSettings(): Settings {
  return {
    version: SETTINGS_VERSION,
    tuning: 'standard4',
    fretCount: 20,
    leftHanded: false,
    channel: 'mix',
    noteNames: 'letters',
    inputs: {},
  };
}

/** Brings any stored settings object up to the current schema. */
export function migrateSettings(raw: unknown): Settings {
  const base = defaultSettings();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<Settings> & { version?: number };
  // Only version 1 exists so far; future versions add steps here.
  return {
    ...base,
    ...r,
    version: SETTINGS_VERSION,
    inputs: { ...(r.inputs ?? {}) },
  };
}

export async function loadSettings(): Promise<Settings> {
  try {
    return migrateSettings(await get(SETTINGS_KEY));
  } catch {
    return defaultSettings();
  }
}

export async function saveSettings(s: Settings): Promise<void> {
  try {
    await set(SETTINGS_KEY, plainCopy(s));
  } catch (err) {
    console.warn('Could not save settings', err);
  }
}

/** Plain deep copy (Svelte state proxies cannot be stored in IndexedDB). */
function plainCopy<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}
