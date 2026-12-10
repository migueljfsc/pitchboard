import { describe, expect, it } from "vitest";
import { createBoardDoc } from "@/formations";
import { addSceneAfter } from "@/board/scenes";
import { timingSignature } from "./narration";

describe("a narration's timing", () => {
  const board = () => addSceneAfter(createBoardDoc(), 0);

  it("is the same for the same timing", () => {
    const doc = board();
    expect(timingSignature(structuredClone(doc))).toBe(timingSignature(doc));
  });

  it("changes when a scene holds longer", () => {
    const doc = board();
    const held = { ...doc, scenes: doc.scenes.map((s, i) => (i === 1 ? { ...s, holdMs: s.holdMs + 1000 } : s)) };
    expect(timingSignature(held)).not.toBe(timingSignature(doc));
  });

  it("changes when the scenes are not the same ones", () => {
    const doc = board();
    expect(timingSignature({ ...doc, scenes: doc.scenes.slice(0, 1) })).not.toBe(timingSignature(doc));
  });
});
