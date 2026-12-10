/**
 * How the presenter's pen draws — its colour, its line and its weight — as the presenter
 * last left it. Per browser, through the ordinary storage layer, validated rather than
 * trusted (D31).
 */

import { PALETTE } from "@/components/ui/palette";
import { browserStore, keyFor, read, write, type Store } from "./storage";

export const PEN_KEY = keyFor("pen");

export const PEN_WIDTHS = ["thin", "medium", "thick"] as const;
export type PenWidth = (typeof PEN_WIDTHS)[number];

export type PenStyle = {
  /** A palette colour; null is the chalk. */
  color: string | null;
  dashed: boolean;
  width: PenWidth;
};

export const DEFAULT_PEN: PenStyle = { color: null, dashed: false, width: "medium" };

export function loadPen(store: Store | null = browserStore()): PenStyle {
  const stored = read(store, PEN_KEY, (raw) => (raw && typeof raw === "object" ? raw : null)) as
    | Record<string, unknown>
    | null;
  const color = stored?.color;
  const width = stored?.width;
  return {
    color: typeof color === "string" && (PALETTE as readonly string[]).includes(color) ? color : null,
    dashed: stored?.dashed === true,
    width: PEN_WIDTHS.includes(width as PenWidth) ? (width as PenWidth) : DEFAULT_PEN.width,
  };
}

export const savePen = (style: PenStyle, store: Store | null = browserStore()): boolean =>
  write(store, PEN_KEY, style);
