/// <reference lib="es2022" />
// AudioWorklet: collects input samples into hop-sized blocks and posts them to the
// main thread, where the Analyzer runs. Runs in AudioWorkletGlobalScope.

declare const currentTime: number;
declare const sampleRate: number;
declare function registerProcessor(name: string, ctor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
  constructor(options?: unknown);
}

type Channel = 'mix' | 'left' | 'right';

export interface CaptureMessage {
  samples: Float32Array;
  /** AudioContext time of the sample after the last one in this block, s. */
  endTime: number;
}

const BLOCK = 1024;

class CaptureProcessor extends AudioWorkletProcessor {
  private buf = new Float32Array(BLOCK);
  private n = 0;
  private channel: Channel = 'mix';

  constructor(options?: { processorOptions?: { channel?: Channel } }) {
    super(options);
    this.channel = options?.processorOptions?.channel ?? 'mix';
    this.port.onmessage = (e: MessageEvent<{ channel?: Channel }>) => {
      if (e.data.channel) this.channel = e.data.channel;
    };
  }

  process(inputs: Float32Array[][]): boolean {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const left = input[0]!;
    const right = input[1];
    for (let i = 0; i < left.length; i++) {
      let v: number;
      if (!right || this.channel === 'left') v = left[i]!;
      else if (this.channel === 'right') v = right[i]!;
      else v = (left[i]! + right[i]!) * 0.5;
      this.buf[this.n++] = v;
      if (this.n === BLOCK) {
        const msg: CaptureMessage = {
          samples: this.buf,
          endTime: currentTime + (i + 1) / sampleRate,
        };
        this.port.postMessage(msg, [this.buf.buffer]);
        this.buf = new Float32Array(BLOCK);
        this.n = 0;
      }
    }
    return true;
  }
}

registerProcessor('bass-capture', CaptureProcessor);
