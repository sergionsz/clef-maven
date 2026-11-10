import { get, set } from 'idb-keyval';
import { MODES, type ModeId, type ModeSettings } from '../drill/modes';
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
  /** Where drills listen: the mic, or the computer keyboard for testing. */
  practiceInput: 'mic' | 'keyboard';
  modes: Record<ModeId, ModeSettings>;
  lastMode?: ModeId;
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
    practiceInput: 'mic',
    modes: { read: { ...MODES.read.defaults, strings: [...MODES.read.defaults.strings] } },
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
    modes: {
      read: { ...base.modes.read, ...(r.modes?.read ?? {}) },
    },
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

export const SESSIONS_KEY = 'sessions:v1';
const MAX_SESSIONS = 200;

export interface SessionRecord {
  version: 1;
  mode: ModeId;
  at: number;
  durationMs: number;
  total: number;
  correct: number;
  medianMs: number | null;
  octaveSlips: number;
  input: 'mic' | 'keyboard';
}

export async function loadSessions(): Promise<SessionRecord[]> {
  try {
    const raw = await get(SESSIONS_KEY);
    return Array.isArray(raw) ? (raw as SessionRecord[]) : [];
  } catch {
    return [];
  }
}

/** Appends a session summary, keeping the last 200. */
export async function saveSession(rec: SessionRecord): Promise<void> {
  try {
    const all = await loadSessions();
    all.push(plainCopy(rec));
    await set(SESSIONS_KEY, all.slice(-MAX_SESSIONS));
  } catch (err) {
    console.warn('Could not save session', err);
  }
}
