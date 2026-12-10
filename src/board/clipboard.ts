/**
 * Copy and paste between scenes and boards: players' places and the coach's drawings.
 *
 * A clip names players by side and shirt NUMBER, as a setup file does, because ids are
 * minted per board. It travels as text on the system clipboard, so it reaches another tab
 * and another board, and it is validated on the way back in like any file.
 */

import { z } from "zod";
import type { Annotation, BoardDoc, Sport } from "./types";
import { BALL_ID } from "./types";
import { annotationSchema } from "./schema";
import { DUPLICATE_OFFSET, MAX_ANNOTATIONS, addAnnotation, annotationsOf, freshId, moveAnnotation } from "./annotations";
import { moveEntities, type Carry } from "./interaction";

/** What marks the text as a clip and not someone's prose. */
const CLIP_KIND = "pitchboard/clip";

const vec2 = z.object({ x: z.number().finite(), y: z.number().finite() });

const clipSchema = z.object({
  kind: z.literal(CLIP_KIND),
  version: z.literal(1),
  sport: z.string(),
  players: z
    .array(z.object({ side: z.union([z.literal(0), z.literal(1)]), number: z.number().int().min(0).max(99), at: vec2 }))
    .max(60),
  annotations: z
    .array(
      z.object({
        annotation: annotationSchema,
        /** How many scenes it was shown on; null runs to the end. */
        span: z.number().int().min(1).nullable(),
      }),
    )
    .max(MAX_ANNOTATIONS),
});

export type Clip = z.infer<typeof clipSchema>;

/**
 * The selected players where they stand in this scene, and the selected drawing. Null when
 * there is nothing to copy.
 */
export function copyClip(
  doc: BoardDoc,
  sceneIndex: number,
  playerIds: Iterable<string>,
  annotationIds: Iterable<string>,
): Clip | null {
  const scene = doc.scenes[sceneIndex];
  if (!scene) return null;
  const ids = new Set(playerIds);
  const players: Clip["players"] = [];
  doc.teams.forEach((team, side) => {
    for (const p of team.players) {
      const at = scene.positions[p.id];
      if (ids.has(p.id) && p.id !== BALL_ID && at) players.push({ side: side as 0 | 1, number: p.number, at });
    }
  });

  const wanted = new Set(annotationIds);
  const indexOf = (id: string | null) => doc.scenes.findIndex((s) => s.id === id);
  const annotations = annotationsOf(doc)
    .filter((a) => wanted.has(a.id))
    .map((annotation) => ({
      annotation,
      span: annotation.to === null ? null : Math.max(1, indexOf(annotation.to) - indexOf(annotation.from) + 1),
    }));

  if (players.length === 0 && annotations.length === 0) return null;
  return { kind: CLIP_KIND, version: 1, sport: doc.sport ?? "football", players, annotations };
}

export const clipText = (clip: Clip): string => JSON.stringify(clip);

/** The clip in some text, or null: anything else on the clipboard is not ours to read. */
export function readClip(text: string): Clip | null {
  try {
    const parsed = clipSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export type Pasted =
  | {
      ok: true;
      doc: BoardDoc;
      /** The players moved and the drawings added, to select. */
      players: string[];
      annotations: string[];
      /** Players in the clip with no shirt to match on this board. */
      missing: number;
      /** Of `players`, those already standing where the clip puts them. */
      inPlace: number;
    }
  | { ok: false; reason: "sport" };

/**
 * Put a clip on this scene. Each player goes where the clip says, carried as a drag is;
 * each drawing starts here, for as many scenes as it ran. A drawing pasted onto its own
 * double is offset, so the copy is visibly its own.
 */
export function pasteClip(doc: BoardDoc, sceneIndex: number, clip: Clip, carry: Carry): Pasted {
  const sport: Sport = doc.sport ?? "football";
  if (clip.sport !== sport) return { ok: false, reason: "sport" };
  const scene = doc.scenes[sceneIndex];
  if (!scene) return { ok: true, doc, players: [], annotations: [], missing: 0, inPlace: 0 };

  let next = doc;
  const moved: string[] = [];
  let missing = 0;
  let inPlace = 0;
  for (const { side, number, at } of clip.players) {
    const player = doc.teams[side].players.find((p) => p.number === number);
    const from = player && scene.positions[player.id];
    if (!player || !from) {
      missing++;
      continue;
    }
    moved.push(player.id);
    const delta = { x: at.x - from.x, y: at.y - from.y };
    if (Math.hypot(delta.x, delta.y) < IN_PLACE) {
      inPlace++;
      continue;
    }
    next = moveEntities(next, sceneIndex, [player.id], delta, carry);
  }

  const added: string[] = [];
  const last = doc.scenes.length - 1;
  for (const { annotation, span } of clip.annotations) {
    if (annotationsOf(next).length >= MAX_ANNOTATIONS) break;
    const id = freshId(next);
    const to = span === null ? null : doc.scenes[Math.min(last, sceneIndex + span - 1)].id;
    const copy = { ...structuredClone(annotation), id, from: scene.id, to } as Annotation;
    const doubled = annotationsOf(next).some((a) => sameDrawing(a, copy));
    next = addAnnotation(next, copy);
    if (doubled) next = moveAnnotation(next, id, { x: DUPLICATE_OFFSET, y: DUPLICATE_OFFSET });
    added.push(id);
  }

  return { ok: true, doc: next, players: moved, annotations: added, missing, inPlace };
}

/** Closer than this, in board units, a pasted player is already where the clip puts him. */
const IN_PLACE = 0.01;

/** The same shape in the same place, whatever it is called or when it shows. */
function sameDrawing(a: Annotation, b: Annotation): boolean {
  const geometry = (x: Annotation) =>
    JSON.stringify({ ...x, id: undefined, name: undefined, from: undefined, to: undefined });
  return a.kind === b.kind && geometry(a) === geometry(b);
}
