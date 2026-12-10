/**
 * The line the board reads off the players: each side's offside line.
 *
 * Like a link, it is recomputed from the frame's interpolated positions, so it moves as the
 * players do. It is switched on per scene (`Scene.offside`) and styled per board
 * (`BoardDoc.overlays`), in the document, because an export and a shared board must show
 * what the coach saw.
 */

import type { BoardDoc, Scene, Vec2 } from "./types";
import { sportOf } from "./sports";

/** Which goal a side defends: `teams[0]` attacks +x throughout, so it defends x = 0. */
const defendsLow = (teamIndex: number): boolean => teamIndex === 0;

/** A side's offside line: where its defending team's second-last player stands. */
export type OffsideLine = { team: 0 | 1; x: number };

/** The offside line's chalk when the board names none. */
export const OFFSIDE_DEFAULT_COLOR = "#ffffff";

export type OffsideStyle = { color: string; dashed: boolean; zone: boolean };

/** How the offside line is drawn: the board's choices, with absent read as the defaults. */
export function offsideStyle(doc: BoardDoc): OffsideStyle {
  const overlays = doc.overlays ?? {};
  return {
    color: overlays.offsideColor ?? OFFSIDE_DEFAULT_COLOR,
    dashed: overlays.offsideSolid !== true,
    zone: overlays.offsideZone !== false,
  };
}

/**
 * The offside line in front of each visible side's goal.
 *
 * An attacker is offside nearer the goal line than both the ball and the second-last
 * defender, and never in his own half, so the line is the nearest of those three to the
 * defended goal. Only on a sport with offside (`SportSpec.offside`), and only for a side of
 * at least two players: with one there is no second-last.
 */
export function offsideLines(
  doc: BoardDoc,
  scene: Scene,
  positions: Record<string, Vec2>,
  ball: Vec2 | null,
): OffsideLine[] {
  if (!scene.offside || !sportOf(doc).offside) return [];
  const half = doc.pitch.length / 2;
  const lines: OffsideLine[] = [];
  doc.teams.forEach((team, i) => {
    if (team.hidden) return;
    const low = defendsLow(i);
    const xs = team.players
      .map((p) => positions[p.id]?.x)
      .filter((x): x is number => x !== undefined)
      .sort((a, b) => (low ? a - b : b - a));
    if (xs.length < 2) return;
    const candidates = [xs[1], half, ...(ball ? [ball.x] : [])];
    const x = low ? Math.min(...candidates) : Math.max(...candidates);
    lines.push({ team: i as 0 | 1, x });
  });
  return lines;
}
