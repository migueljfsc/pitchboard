import { describe, expect, it } from "vitest";
import { OFFSIDE_DEFAULT_COLOR, offsideLines, offsideStyle } from "./overlays";
import { drawBoard } from "./render";
import { createRecordingCtx } from "./recording-ctx";
import { fitViewport } from "./geometry";
import { boardDocSchema } from "./schema";
import { frameAt } from "./timeline";
import { addSceneAfter, sceneStartSeconds, setSceneOffside } from "./scenes";
import { createBoardDoc, sidesFor } from "@/formations";
import type { BoardDoc } from "./types";

const withOverlays = (doc: BoardDoc, overlays: BoardDoc["overlays"]): BoardDoc => ({ ...doc, overlays });
const withOffside = (doc: BoardDoc): BoardDoc => ({ ...doc, scenes: doc.scenes.map((s) => ({ ...s, offside: true as const })) });
const positionsOf = (doc: BoardDoc) => doc.scenes[0].positions;

/** Home defends x = 0: its two deepest players, placed. */
function homeBackLine(doc: BoardDoc, deepest: number, second: number, rest = 40): BoardDoc {
  const positions = { ...positionsOf(doc) };
  const home = doc.teams[0].players.map((p) => p.id);
  for (const id of home) positions[id] = { x: rest, y: positions[id].y };
  positions[home[0]] = { x: deepest, y: 34 };
  positions[home[1]] = { x: second, y: 20 };
  return { ...doc, scenes: [{ ...doc.scenes[0], positions }, ...doc.scenes.slice(1)] };
}

describe("offsideLines", () => {
  it("is drawn only when the board asks for it", () => {
    const doc = createBoardDoc();
    expect(offsideLines(doc, doc.scenes[0], positionsOf(doc), null)).toEqual([]);
    const on = withOffside(doc);
    expect(offsideLines(on, on.scenes[0], positionsOf(doc), null)).toHaveLength(2);
  });

  it("stands at the second-last defender", () => {
    const doc = withOffside(homeBackLine(createBoardDoc(), 3, 18));
    const home = offsideLines(doc, doc.scenes[0], positionsOf(doc), null).find((l) => l.team === 0)!;
    expect(home.x).toBe(18);
  });

  it("never leaves the attackers' own half", () => {
    const doc = withOffside(homeBackLine(createBoardDoc(), 60, 62, 70));
    const home = offsideLines(doc, doc.scenes[0], positionsOf(doc), null).find((l) => l.team === 0)!;
    expect(home.x).toBe(doc.pitch.length / 2);
  });

  it("follows the ball when it is nearer the goal than the defenders", () => {
    const doc = withOffside(homeBackLine(createBoardDoc(), 3, 18));
    const home = offsideLines(doc, doc.scenes[0], positionsOf(doc), { x: 10, y: 30 }).find((l) => l.team === 0)!;
    expect(home.x).toBe(10);
  });

  it("mirrors for the side defending the far goal", () => {
    const doc = withOffside(createBoardDoc());
    const xs = doc.teams[1].players.map((p) => positionsOf(doc)[p.id].x).sort((a, b) => b - a);
    const away = offsideLines(doc, doc.scenes[0], positionsOf(doc), null).find((l) => l.team === 1)!;
    expect(away.x).toBe(Math.max(xs[1], doc.pitch.length / 2));
  });

  it("is not drawn for a hidden side, nor on a game without offside", () => {
    const doc = withOffside(createBoardDoc());
    const hidden: BoardDoc = { ...doc, teams: [{ ...doc.teams[0], hidden: true }, doc.teams[1]] };
    expect(offsideLines(hidden, hidden.scenes[0], positionsOf(doc), null).map((l) => l.team)).toEqual([1]);
    const futsal = withOffside(createBoardDoc(...sidesFor("futsal"), undefined, {}, "futsal"));
    expect(offsideLines(futsal, futsal.scenes[0], positionsOf(futsal), null)).toEqual([]);
  });

  it("moves with the players, read from the interpolated frame", () => {
    const doc = withOffside(createBoardDoc());
    const frame = frameAt(doc, 0);
    expect(offsideLines(doc, doc.scenes[0], frame.positions, frame.ball)).toEqual(offsideLines(doc, doc.scenes[0], positionsOf(doc), null));
  });
});

describe("the board with its lines", () => {
  it("validates, and draws more with them than without", () => {
    const doc = withOffside(createBoardDoc());
    expect(boardDocSchema.safeParse(doc).success).toBe(true);
    const view = { ...fitViewport(1200, 800, doc.pitch.length, doc.pitch.width), width: 1200, height: 800, interactive: false };
    const on = createRecordingCtx();
    const off = createRecordingCtx();
    drawBoard(on.ctx, doc, 0, view);
    drawBoard(off.ctx, createBoardDoc(), 0, view);
    expect(on.log.length).toBeGreaterThan(off.log.length);
  });
});

describe("offsideStyle", () => {
  it("is chalk, dashed and shaded behind when the board says nothing", () => {
    const doc = withOffside(createBoardDoc());
    expect(offsideStyle(doc)).toEqual({ color: OFFSIDE_DEFAULT_COLOR, dashed: true, zone: true });
  });

  it("takes the board's colour, line and zone", () => {
    const doc = withOverlays(createBoardDoc(), { offsideColor: "#ef4444", offsideSolid: true, offsideZone: false });
    expect(offsideStyle(doc)).toEqual({ color: "#ef4444", dashed: false, zone: false });
    expect(boardDocSchema.safeParse(doc).success).toBe(true);
  });
});

describe("the offside line, scene by scene", () => {
  it("is carried into a scene added after one that shows it, and not otherwise", () => {
    const on = setSceneOffside(createBoardDoc(), [0], true);
    expect(addSceneAfter(on, 0).scenes[1].offside).toBe(true);
    expect(addSceneAfter(createBoardDoc(), 0).scenes[1].offside).toBeUndefined();
  });

  it("is switched on and off per scene, leaving the rest", () => {
    const doc = addSceneAfter(addSceneAfter(createBoardDoc(), 0), 1);
    const on = setSceneOffside(doc, [1], true);
    expect(on.scenes.map((s) => !!s.offside)).toEqual([false, true, false]);
    const off = setSceneOffside(on, [1], false);
    expect("offside" in off.scenes[1]).toBe(false);
    expect(setSceneOffside(doc, [0], false)).toBe(doc);
    expect(boardDocSchema.safeParse(on).success).toBe(true);
  });

  it("comes on at the start of the move into the scene that shows it", () => {
    const doc = setSceneOffside(addSceneAfter(createBoardDoc(), 0), [1], true);
    const view = { ...fitViewport(1200, 800, doc.pitch.length, doc.pitch.width), width: 1200, height: 800, interactive: false };
    const drawn = (t: number) => {
      const rec = createRecordingCtx();
      drawBoard(rec.ctx, doc, t, view);
      return rec.log.length;
    };
    const start = sceneStartSeconds(doc, 1);
    expect(drawn(start - 0.05)).toBeGreaterThan(drawn(0));
  });
});
