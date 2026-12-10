/**
 * MP4 and WebM, via mediabunny.
 *
 * The loop is offline: render a frame, hand it to the encoder, repeat. There is
 * no requestAnimationFrame and no compositor, so no frame can be captured stale
 * and export time is decoupled from clip length. That is the whole reason this
 * runs in a worker.
 */

import {
  AudioSample,
  AudioSampleSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  Quality,
  WebMOutputFormat,
  getFirstEncodableAudioCodec,
} from "mediabunny";

import { drawBoard } from "@/board/render";
import { totalSeconds } from "@/board/scenes";
import { pickCodec } from "./codecs";
import { exportView, frameCount, frameTime } from "./frame";
import type { Narration } from "./narration";
import {
  MIME,
  type ExportPhase,
  type ExportRequest,
  type ExportResult,
  type VideoFormat,
} from "./types";

export async function encodeVideo(
  request: ExportRequest,
  report: (phase: ExportPhase, done: number, total: number) => void,
): Promise<ExportResult> {
  const { doc, pitchView, size, fps, bitrate } = request;
  const format = request.format as VideoFormat;

  const codec = await pickCodec(format, size, bitrate);
  if (!codec) {
    throw new Error(
      `This browser cannot encode ${format.toUpperCase()} at ${size.width}x${size.height}. Try a smaller size, or export a GIF.`,
    );
  }

  const canvas = new OffscreenCanvas(size.width, size.height);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("The browser would not give the export worker a 2D canvas.");

  const target = new BufferTarget();
  const container = format === "mp4" ? new Mp4OutputFormat() : new WebMOutputFormat();
  const output = new Output({ format: container, target });
  const source = new CanvasSource(canvas, { codec, quality: new Quality({ bitrate }) });
  output.addVideoTrack(source, { frameRate: fps });
  const voice = request.narration ? await narrationTrack(output, container.getSupportedAudioCodecs(), request.narration) : null;
  await output.start();

  // A clip carries the caption but never a transparent background: neither
  // container keeps an alpha channel.
  const look = { caption: request.look?.caption };
  const view = { ...exportView(doc, size, pitchView, look), turf: new Map() };
  const frames = frameCount(totalSeconds(doc), fps);
  const end = frames / fps;

  try {
    for (let i = 0; i < frames; i++) {
      // The voice is fed a second ahead of the picture, so the two are written interleaved.
      await voice?.until(Math.min(end, frameTime(i, fps) + 1));
      drawBoard(ctx, doc, frameTime(i, fps), view);
      // Awaited so encoder and writer backpressure is respected; without it a
      // long export queues every frame in memory at once.
      await source.add(frameTime(i, fps), 1 / fps);
      report("render", i + 1, frames);
    }
    // Flushing the encoder and writing the container is its own wait, long
    // enough on a big clip to look like a hang if the bar stays on the last frame.
    await voice?.until(end, true);
    report("finalise", 0, 1);
    await output.finalize();
    report("finalise", 1, 1);
  } catch (err) {
    await output.cancel();
    throw err;
  }

  if (!target.buffer) throw new Error("The encoder finished without producing a file.");
  return { buffer: target.buffer, mime: MIME[format], extension: format, codec };
}

/** Seconds of voice per sample handed to the encoder. */
const VOICE_CHUNK_S = 0.5;

/**
 * The narration as an audio track, fed in chunks up to a time. Nothing past the clip's last
 * frame is written; a narration shorter than the clip leaves the rest silent.
 */
async function narrationTrack(output: Output, codecs: Parameters<typeof getFirstEncodableAudioCodec>[0], narration: Narration) {
  const { sampleRate, samples } = narration;
  const codec = await getFirstEncodableAudioCodec(codecs, { numberOfChannels: 1, sampleRate, quality: QUALITY_HIGH });
  if (!codec) throw new Error("This browser cannot encode the narration's audio in this format. Try the other video format.");
  const source = new AudioSampleSource({ codec, quality: QUALITY_HIGH });
  output.addAudioTrack(source);
  const chunk = Math.round(VOICE_CHUNK_S * sampleRate);
  let at = 0;
  return {
    /** Feeds whole chunks up to `seconds`; the last call feeds what remains up to it. */
    until: async (seconds: number, last = false) => {
      const upTo = Math.round(seconds * sampleRate);
      const stop = Math.min(samples.length, last ? upTo : Math.floor(upTo / chunk) * chunk);
      while (at < stop) {
        const next = Math.min(stop, at + chunk);
        const sample = new AudioSample({
          data: samples.slice(at, next),
          format: "f32-planar",
          numberOfChannels: 1,
          sampleRate,
          timestamp: at / sampleRate,
        });
        await source.add(sample);
        sample.close();
        at = next;
      }
    },
  };
}
