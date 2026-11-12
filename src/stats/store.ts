import { clear, entries, get, set, setMany } from 'idb-keyval';
import { DEFAULT_RT_TARGET_MS, migrateItemStats, type ItemStats } from './item-stats';
import { initialCourse, type CourseState } from '../drill/course';
import {
  MODES,
  MODE_IDS,
  type ModeId,
  type ModeSettings,
  type SessionLength,
  type TimeLimit,
} from '../drill/modes';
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
  /** Response time a note must beat to count as mastered, ms. */
  rtTargetMs: number;
  /** How long a correct answer stays on screen before the next prompt, ms. */
  holdCorrectMs: number;
  /** Session options for the course. */
  courseOptions: { length: SessionLength; timeLimit: TimeLimit };
  modes: Record<ModeId, ModeSettings>;
  lastMode?: ModeId | 'course';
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
    rtTargetMs: DEFAULT_RT_TARGET_MS,
    holdCorrectMs: 1500,
    courseOptions: { length: 20, timeLimit: 0 },
    modes: Object.fromEntries(
      MODE_IDS.map((id) => [
        id,
        { ...MODES[id].defaults, strings: [...MODES[id].defaults.strings] },
      ]),
    ) as Record<ModeId, ModeSettings>,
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
    courseOptions: { ...base.courseOptions, ...(r.courseOptions ?? {}) },
    modes: Object.fromEntries(
      MODE_IDS.map((id) => [id, { ...base.modes[id], ...(r.modes?.[id] ?? {}) }]),
    ) as Record<ModeId, ModeSettings>,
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
  /** 'course' for course sessions. */
  mode: ModeId | 'course';
  /** Course level index, for course sessions. */
  level?: number;
  /** Which course, for course sessions (missing in records from the combined course). */
  course?: 'fretboard' | 'clef';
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

// ---- Per-item stats: stats:v1:<mode>:<item> ----

/** Stats live per free-practice mode, and under 'course' for the course. */
export type StatsNamespace = ModeId | 'course';

export const statsKey = (mode: StatsNamespace, item: string) => `stats:v1:${mode}:${item}`;

export async function loadStats(mode: StatsNamespace): Promise<Record<string, ItemStats>> {
  const out: Record<string, ItemStats> = {};
  try {
    const prefix = `stats:v1:${mode}:`;
    for (const [k, v] of await entries()) {
      if (typeof k !== 'string' || !k.startsWith(prefix)) continue;
      const rec = migrateItemStats(v);
      if (rec) out[k.slice(prefix.length)] = rec;
    }
  } catch (err) {
    console.warn('Could not load stats', err);
  }
  return out;
}

export async function saveStats(mode: StatsNamespace, item: string, rec: ItemStats): Promise<void> {
  try {
    await set(statsKey(mode, item), plainCopy(rec));
  } catch (err) {
    console.warn('Could not save stats', err);
  }
}

// ---- Course position ----

export const COURSE_KEY = 'course:v1';

/** Raw stored course state; validate with migrateCourse (needs the level count). */
export async function loadCourseRaw(): Promise<unknown> {
  try {
    return (await get(COURSE_KEY)) ?? initialCourse();
  } catch {
    return initialCourse();
  }
}

export async function saveCourse(c: CourseState): Promise<void> {
  try {
    await set(COURSE_KEY, plainCopy(c));
  } catch (err) {
    console.warn('Could not save course', err);
  }
}

// ---- Export / import ----

export const EXPORT_FORMAT = 'clef-maven-progress';

export interface ExportFile {
  format: typeof EXPORT_FORMAT;
  version: 1;
  exportedAt: string;
  settings: Settings;
  sessions: SessionRecord[];
  course?: unknown;
  /** Keyed by full storage key, e.g. "stats:v1:read:F#3". */
  stats: Record<string, ItemStats>;
}

export async function exportAll(): Promise<ExportFile> {
  const stats: Record<string, ItemStats> = {};
  for (const [k, v] of await entries()) {
    if (typeof k === 'string' && k.startsWith('stats:v1:')) {
      const rec = migrateItemStats(v);
      if (rec) stats[k] = rec;
    }
  }
  return {
    format: EXPORT_FORMAT,
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: await loadSettings(),
    sessions: await loadSessions(),
    course: await loadCourseRaw(),
    stats,
  };
}

/** Checks an import file; returns a readable problem, or the parsed data. */
export function parseImport(
  text: string,
): { ok: true; data: ExportFile } | { ok: false; error: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That file is not valid JSON.' };
  }
  const r = raw as Partial<ExportFile>;
  if (!r || r.format !== EXPORT_FORMAT) {
    return { ok: false, error: 'That file is not a Clef Maven progress export.' };
  }
  const stats: Record<string, ItemStats> = {};
  for (const [k, v] of Object.entries(r.stats ?? {})) {
    const rec = migrateItemStats(v);
    if (k.startsWith('stats:v1:') && rec) stats[k] = rec;
  }
  return {
    ok: true,
    data: {
      format: EXPORT_FORMAT,
      version: 1,
      exportedAt: String(r.exportedAt ?? ''),
      settings: migrateSettings(r.settings),
      sessions: Array.isArray(r.sessions) ? r.sessions.slice(-MAX_SESSIONS) : [],
      course: r.course ?? initialCourse(),
      stats,
    },
  };
}

/**
 * Replaces progress and settings on this device with the imported data. Input calibration
 * for this device's own microphones is kept, since device ids differ between machines.
 */
export async function importAll(data: ExportFile): Promise<Settings> {
  const local = await loadSettings();
  const settings: Settings = {
    ...data.settings,
    inputs: { ...data.settings.inputs, ...local.inputs },
  };
  await clear();
  await setMany([
    [SETTINGS_KEY, plainCopy(settings)],
    [SESSIONS_KEY, plainCopy(data.sessions)],
    [COURSE_KEY, plainCopy(data.course ?? initialCourse())],
    ...Object.entries(data.stats).map(([k, v]) => [k, plainCopy(v)] as [string, ItemStats]),
  ]);
  return settings;
}
