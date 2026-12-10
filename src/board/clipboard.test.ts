import { describe, expect, it } from "vitest";
import { clipText, copyClip, pasteClip, readClip } from "./clipboard";
import { addAnnotation, annotationsOf } from "./annotations";
import { addSceneAfter } from "./scenes";
import { moveEntities } from "./interaction";
import { boardDocSchema } from "./schema";
import { changeFormation, createBoardDoc, sidesFor } from "@/formations";
import type { Annotation, BoardDoc } from "./types";

const BACK = ["home-2", "home-5", "home-6", "home-3"];

const arrow = (from: string, to: string | null): Annotation => ({
  id: "ann-1",
  kind: "arrow",
  a: { x: 30, y: 30 },
  b: { x: 40, y: 20 },
  color: "#ffffff",
  dash: "solid",
  from,
  to,
});

/** A board with a back four pushed up in its first scene, and three scenes. */
function source(): BoardDoc {
  let doc = addSceneAfter(addSceneAfter(createBoardDoc(), 0), 1);
  doc = moveEntities(doc, 0, BACK, { x: 12, y: 0 }, "scene");
  return addAnnotation(doc, arrow(doc.scenes[0].id, doc.scenes[1].id));
}

describe("copyClip", () => {
  it("is nothing when nothing is selected", () => {
    expect(copyClip(source(), 0, [], [])).toBeNull();
  });

  it("names players by side and shirt, and leaves the ball out", () => {
    const clip = copyClip(source(), 0, [...BACK, "ball"], [])!;
    expect(clip.players.map((p) => `${p.side}:${p.number}`)).toEqual(["0:2", "0:5", "0:6", "0:3"]);
  });

  it("survives the clipboard as text, and rejects anything else", () => {
    const clip = copyClip(source(), 0, BACK, ["ann-1"])!;
    expect(readClip(clipText(clip))).toEqual(clip);
    expect(readClip("just some words")).toBeNull();
    expect(readClip(JSON.stringify({ kind: "pitchboard/clip", version: 2 }))).toBeNull();
  });
});

describe("pasteClip", () => {
  it("puts the players where they stood, on another board, matched by shirt", () => {
    const from = source();
    const clip = copyClip(from, 0, BACK, [])!;
    const target = changeFormation(createBoardDoc(), 0, "3-5-2");
    const pasted = pasteClip(target, 0, clip, "scene");
    if (!pasted.ok) throw new Error(pasted.reason);
    for (const p of clip.players) {
      const id = pasted.doc.teams[0].players.find((x) => x.number === p.number)!.id;
      expect(pasted.doc.scenes[0].positions[id]).toEqual(p.at);
    }
    expect(boardDocSchema.safeParse(pasted.doc).success).toBe(true);
  });

  it("says when the players already stand there, and changes nothing", () => {
    const from = source();
    const clip = copyClip(from, 0, BACK, [])!;
    const pasted = pasteClip(from, 0, clip, "scene");
    if (!pasted.ok) throw new Error(pasted.reason);
    expect(pasted.inPlace).toBe(BACK.length);
    expect(pasted.players).toHaveLength(BACK.length);
    expect(pasted.doc).toBe(from);
  });

  it("counts players with no shirt to match", () => {
    const clip = copyClip(source(), 0, BACK, [])!;
    const target = createBoardDoc();
    target.teams[0].players = target.teams[0].players.filter((p) => p.number !== 5);
    const pasted = pasteClip(target, 0, clip, "scene");
    if (!pasted.ok) throw new Error(pasted.reason);
    expect(pasted.missing).toBe(1);
    expect(pasted.players).toHaveLength(3);
  });

  it("starts a drawing on this scene, for as many scenes as it ran", () => {
    const from = source();
    const clip = copyClip(from, 0, [], ["ann-1"])!;
    const pasted = pasteClip(from, 1, clip, "scene");
    if (!pasted.ok) throw new Error(pasted.reason);
    const copy = annotationsOf(pasted.doc).find((a) => a.id === pasted.annotations[0])!;
    expect(copy.from).toBe(from.scenes[1].id);
    expect(copy.to).toBe(from.scenes[2].id);
  });

  it("offsets a drawing pasted onto its own double", () => {
    const from = source();
    const clip = copyClip(from, 0, [], ["ann-1"])!;
    const pasted = pasteClip(from, 0, clip, "scene");
    if (!pasted.ok) throw new Error(pasted.reason);
    const copy = annotationsOf(pasted.doc).find((a) => a.id === pasted.annotations[0]) as Extract<Annotation, { kind: "arrow" }>;
    expect(copy.id).not.toBe("ann-1");
    expect(copy.a.x).not.toBe(30);
  });

  it("refuses a clip from another sport", () => {
    const clip = copyClip(source(), 0, BACK, [])!;
    const futsal = createBoardDoc(...sidesFor("futsal"), undefined, {}, "futsal");
    expect(pasteClip(futsal, 0, clip, "scene")).toEqual({ ok: false, reason: "sport" });
  });
});
