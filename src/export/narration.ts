/**
 * A coach's voice over a clip: recorded in the export dialog while the clip plays once, or
 * an audio file attached there.
 *
 * The browser's recorder captures the microphone in whatever container it prefers; the
 * recording, or the file, is decoded back to samples, mixed to one channel, and handed to the
 * export as numbers. The compressed audio is what is kept, in this browser only
 * (`share/narrationStore.ts`), beside the timing it was recorded against.
 */

import type { BoardDoc } from "@/board/types";
import { sceneStartSeconds, totalSeconds } from "@/board/scenes";

export type Narration = {
  sampleRate: number;
  /** One channel, from the moment the clip started. */
  samples: Float32Array;
};

/** A narration and the compressed audio it was decoded from. */
export type Take = { narration: Narration; audio: Blob };

export type Recording = {
  /** Resolves when the recorder is capturing, the moment the clip starts from. */
  began: Promise<void>;
  /** Ends the recording and decodes it. */
  stop: () => Promise<Take>;
  /** Ends the recording and drops it. */
  cancel: () => void;
};

/** Asks for the microphone and starts recording. Rejects when the microphone is refused. */
export async function recordNarration(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
  });
  const release = () => stream.getTracks().forEach((track) => track.stop());
  const recorder = new MediaRecorder(stream);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };
  const began = new Promise<void>((resolve) => recorder.addEventListener("start", () => resolve(), { once: true }));
  const stopped = new Promise<void>((resolve) => recorder.addEventListener("stop", () => resolve(), { once: true }));
  recorder.start();

  return {
    began,
    stop: async () => {
      if (recorder.state !== "inactive") recorder.stop();
      await stopped;
      release();
      const audio = new Blob(chunks, { type: recorder.mimeType });
      return { narration: await decodeNarration(audio), audio };
    },
    cancel: () => {
      if (recorder.state !== "inactive") recorder.stop();
      release();
    },
  };
}

/** Any audio the browser can play, as one channel of samples. Rejects what it cannot read. */
export async function decodeNarration(audio: Blob): Promise<Narration> {
  const context = new AudioContext();
  try {
    const buffer = await context.decodeAudioData(await audio.arrayBuffer());
    const samples = new Float32Array(buffer.length);
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const channel = buffer.getChannelData(c);
      for (let i = 0; i < samples.length; i++) samples[i] += channel[i] / buffer.numberOfChannels;
    }
    return { sampleRate: buffer.sampleRate, samples };
  } finally {
    void context.close();
  }
}

/** Plays a narration back from its start; the returned function stops it. */
export function playNarration(narration: Narration): () => void {
  const context = new AudioContext();
  const buffer = context.createBuffer(1, narration.samples.length, narration.sampleRate);
  buffer.copyToChannel(narration.samples as Float32Array<ArrayBuffer>, 0);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
  return () => {
    source.stop();
    void context.close();
  };
}

/**
 * When each scene of a clip starts, and when it ends: a narration recorded against one
 * timing lines up with that timing only. Any change to it — a hold, a run, the scenes chosen —
 * changes the signature.
 */
export function timingSignature(clip: BoardDoc): string {
  const starts = clip.scenes.map((scene, i) => `${scene.id}@${sceneStartSeconds(clip, i).toFixed(2)}`);
  return `${starts.join("|")}/${totalSeconds(clip).toFixed(2)}`;
}
