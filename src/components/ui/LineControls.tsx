/**
 * The controls a line is styled with, wherever one is: a link, the offside line, the
 * presenter's pen. Drawn rather than named, so a row of choices costs one line of panel.
 */

import type { LinkArrows } from "@/board/types";
import { cn } from "@/lib/utils";

/** How a line is broken: a link's are solid or dotted, the offside line and the pen dashed. */
export type GlyphLine = "solid" | "dotted" | "dashed";

const DASH: Record<GlyphLine, string | undefined> = {
  solid: undefined,
  dotted: "0.1 2.6",
  dashed: "4 2.6",
};

/**
 * A short sample of the line itself, so the choice needs no words: its dash, where its heads
 * are, and how heavy it is.
 */
export function LineGlyph({
  line,
  arrows = "none",
  weight = 1.6,
}: {
  line: GlyphLine;
  arrows?: LinkArrows;
  weight?: number;
}) {
  return (
    <svg width="22" height="10" viewBox="0 0 22 10" aria-hidden className="shrink-0">
      <line
        x1={arrows === "both" ? 5 : 2}
        y1="5"
        x2={arrows === "none" ? 20 : 17}
        y2="5"
        stroke="currentColor"
        strokeWidth={weight}
        strokeLinecap={line === "dashed" ? "butt" : "round"}
        strokeDasharray={DASH[line]}
      />
      {arrows !== "none" && <path d="M16 1.5 L21 5 L16 8.5 Z" fill="currentColor" />}
      {arrows === "both" && <path d="M6 1.5 L1 5 L6 8.5 Z" fill="currentColor" />}
    </svg>
  );
}

/** Adjoining buttons, one of which is on. */
export function Segmented<T extends string>({
  options,
  value,
  label,
  glyph,
  onPick,
}: {
  options: readonly T[];
  value: T;
  label: (v: T) => string;
  glyph: (v: T) => React.ReactNode;
  onPick: (v: T) => void;
}) {
  return (
    <div className="flex overflow-hidden rounded border border-ink-600">
      {options.map((v) => (
        <button
          key={v}
          type="button"
          aria-label={label(v)}
          aria-pressed={value === v}
          title={label(v)}
          onClick={() => onPick(v)}
          className={cn(
            "flex items-center px-1 py-1 transition",
            value === v ? "bg-accent/15 text-white ring-1 ring-inset ring-accent/70" : "text-ink-400 hover:text-ink-200",
          )}
        >
          {glyph(v)}
        </button>
      ))}
    </div>
  );
}
