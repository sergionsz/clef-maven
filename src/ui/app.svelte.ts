import { Mic, micSupported } from '../audio/mic';
import { TUNINGS, lowestString } from '../music/bass';
import { midiToFreq } from '../music/note';
import { DEFAULT_NOISE_FLOOR_DB } from '../audio/detector';
import {
  defaultSettings,
  loadSettings,
  saveSettings,
  type InputCalibration,
  type Settings,
} from '../stats/store';

export const app = $state({
  settings: defaultSettings() as Settings,
  loaded: false,
  mic: null as Mic | null,
  micError: '',
  starting: false,
  /** Set by Home's quick start so the drill screen starts at once. */
  autoStart: false,
});

export const debugEnabled =
  typeof location !== 'undefined' && /[?&]debug(?:[=&]|$)/.test(location.search);

export async function initApp(): Promise<void> {
  app.settings = await loadSettings();
  app.loaded = true;
}

export function tuning() {
  return TUNINGS[app.settings.tuning];
}

export function lowestStringHz(): number {
  return midiToFreq(lowestString(tuning()));
}

export function inputKey(): string {
  return app.mic?.deviceId ?? app.settings.deviceId ?? 'default';
}

export function calibration(): InputCalibration {
  return app.settings.inputs[inputKey()] ?? {};
}

export async function updateSettings(fn: (s: Settings) => void): Promise<void> {
  fn(app.settings);
  await saveSettings(app.settings);
}

export async function updateCalibration(fn: (c: InputCalibration) => void): Promise<void> {
  const key = inputKey();
  await updateSettings((s) => {
    const c = s.inputs[key] ?? {};
    fn(c);
    s.inputs[key] = c;
  });
}

/** Start listening. Call from a click/tap handler. */
export async function startMic(): Promise<void> {
  if (app.mic || app.starting) return;
  app.micError = '';
  if (!micSupported()) {
    app.micError = window.isSecureContext
      ? 'This browser cannot capture audio (needs getUserMedia and AudioWorklet).'
      : 'The microphone needs a secure page (https:// or localhost).';
    return;
  }
  app.starting = true;
  try {
    const mic = await Mic.start({
      deviceId: app.settings.deviceId,
      channel: app.settings.channel,
      lowestStringHz: lowestStringHz(),
    });
    app.mic = mic;
    mic.analyzer.noiseFloorDb = calibration().noiseFloorDb ?? DEFAULT_NOISE_FLOOR_DB;
  } catch (err) {
    const e = err as Error;
    app.micError =
      e.name === 'NotAllowedError'
        ? 'Microphone permission was denied. Allow it in the browser settings and try again.'
        : e.name === 'OverconstrainedError' || e.name === 'NotFoundError'
          ? 'That input device is not available. Pick another one.'
          : `Could not start the microphone: ${e.message}`;
  } finally {
    app.starting = false;
  }
}

export async function stopMic(): Promise<void> {
  const mic = app.mic;
  app.mic = null;
  await mic?.stop();
}

export async function restartMic(): Promise<void> {
  if (!app.mic) return;
  await stopMic();
  await startMic();
}
