import workletUrl from './capture.worklet.ts?worker&url';
import { Analyzer } from './analyzer';
import type { DetectorFrame } from './detector';
import type { NoteEvent } from './stabilizer';
import type { CaptureMessage } from './capture.worklet';

export type InputChannel = 'mix' | 'left' | 'right';

export interface MicOptions {
  deviceId?: string;
  channel?: InputChannel;
  lowestStringHz: number;
  noiseFloorDb?: number;
}

type Listener<T> = (v: T) => void;

/** Lists audio inputs. Labels are empty until mic permission has been granted once. */
export async function listInputs(): Promise<MediaDeviceInfo[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  const all = await navigator.mediaDevices.enumerateDevices();
  return all.filter((d) => d.kind === 'audioinput');
}

export function micSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof AudioWorkletNode !== 'undefined'
  );
}

/**
 * The microphone input source: permission, AudioContext, worklet and Analyzer.
 * Frame and event times are on the performance.now() clock, in ms.
 */
export class Mic {
  readonly kind = 'mic' as const;
  readonly ctx: AudioContext;
  readonly analyzer: Analyzer;
  readonly deviceLabel: string;
  readonly deviceId: string;
  private stream: MediaStream;
  private node: AudioWorkletNode;
  private source: MediaStreamAudioSourceNode;
  private frameListeners = new Set<Listener<DetectorFrame>>();
  private eventListeners = new Set<Listener<NoteEvent>>();
  private rawListeners = new Set<Listener<Float32Array>>();
  /** performance.now() ms minus stream-clock ms. */
  private clockOffset: number | null = null;
  private stopped = false;

  private constructor(
    ctx: AudioContext,
    stream: MediaStream,
    source: MediaStreamAudioSourceNode,
    node: AudioWorkletNode,
    opts: MicOptions,
  ) {
    this.ctx = ctx;
    this.stream = stream;
    this.source = source;
    this.node = node;
    const track = stream.getAudioTracks()[0];
    this.deviceLabel = track?.label ?? 'Microphone';
    this.deviceId = track?.getSettings().deviceId ?? opts.deviceId ?? 'default';
    this.analyzer = new Analyzer({
      sampleRate: ctx.sampleRate,
      lowestStringHz: opts.lowestStringHz,
      noiseFloorDb: opts.noiseFloorDb,
    });
    node.port.onmessage = (e: MessageEvent<CaptureMessage>) => this.onBlock(e.data);
  }

  /**
   * Must be called from a user gesture (tap/click): iOS only lets an AudioContext
   * start inside one, so the context is created before the first await.
   */
  static async start(opts: MicOptions): Promise<Mic> {
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    const resumed = ctx.resume();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: opts.deviceId ? { exact: opts.deviceId } : undefined,
          // Speech filters damage low notes.
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      await resumed;
      await ctx.audioWorklet.addModule(workletUrl);
      const source = ctx.createMediaStreamSource(stream);
      const node = new AudioWorkletNode(ctx, 'bass-capture', {
        numberOfInputs: 1,
        numberOfOutputs: 0,
        processorOptions: { channel: opts.channel ?? 'mix' },
      });
      source.connect(node);
      return new Mic(ctx, stream, source, node, opts);
    } catch (err) {
      await ctx.close().catch(() => {});
      throw err;
    }
  }

  get sampleRate(): number {
    return this.ctx.sampleRate;
  }

  get running(): boolean {
    return !this.stopped;
  }

  setChannel(channel: InputChannel): void {
    this.node.port.postMessage({ channel });
  }

  onFrame(fn: Listener<DetectorFrame>): () => void {
    this.frameListeners.add(fn);
    return () => this.frameListeners.delete(fn);
  }

  onEvent(fn: Listener<NoteEvent>): () => void {
    this.eventListeners.add(fn);
    return () => this.eventListeners.delete(fn);
  }

  /** Raw sample blocks, for recording fixtures. */
  onRaw(fn: Listener<Float32Array>): () => void {
    this.rawListeners.add(fn);
    return () => this.rawListeners.delete(fn);
  }

  private onBlock(msg: CaptureMessage): void {
    if (this.stopped) return;
    for (const fn of this.rawListeners) fn(msg.samples);
    if (this.clockOffset === null) {
      // Stream clock is 0 at the first sample; map it onto performance.now().
      const ts = this.ctx.getOutputTimestamp?.();
      const ctxToPerf =
        ts && ts.performanceTime !== undefined && ts.contextTime !== undefined
          ? ts.performanceTime - ts.contextTime * 1000
          : performance.now() - this.ctx.currentTime * 1000;
      const streamStartCtxMs = msg.endTime * 1000 - (msg.samples.length * 1000) / this.sampleRate;
      this.clockOffset = streamStartCtxMs + ctxToPerf;
    }
    const out = this.analyzer.push(msg.samples, this.clockOffset);
    for (const f of out.frames) for (const fn of this.frameListeners) fn(f);
    for (const ev of out.events) for (const fn of this.eventListeners) fn(ev);
  }

  async stop(): Promise<void> {
    if (this.stopped) return;
    this.stopped = true;
    this.source.disconnect();
    this.node.port.onmessage = null;
    for (const t of this.stream.getTracks()) t.stop();
    await this.ctx.close().catch(() => {});
  }
}
