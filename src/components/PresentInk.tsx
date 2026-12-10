import { useEffect, useRef, useState } from "react";
import type { PenStyle, PenWidth } from "@/share/penPrefs";

type Point = { x: number; y: number };
/** Each stroke keeps the style it was drawn in, so changing the pen leaves the ink as it is. */
type Stroke = { id: number; points: Point[]; drawing: boolean; style: PenStyle };

/** Screen pixels: the ink, and the dark edge under it that keeps it readable on the grass. */
const WIDTH: Record<PenWidth, number> = { thin: 3, medium: 4.5, thick: 8 };
const EDGE = 3.5;

/**
 * Chalk over the board while presenting: what a coach circles while talking the room
 * through a move. Screen pixels over the canvas, never the document, so it never reaches an
 * export. While the board plays each stroke fades a moment after it is drawn; paused, it stays
 * until it is wiped, the presenter moves to another scene or the window resizes.
 */
export function PresentInk({
  on,
  style,
  playing,
  scene,
  wipes,
}: {
  on: boolean;
  /** How the next stroke is drawn. */
  style: PenStyle;
  playing: boolean;
  /** The scene on screen; changing it while paused wipes the ink. */
  scene: number;
  /** Changing it wipes the ink. */
  wipes: number;
}) {
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  const drawing = useRef<number | null>(null);
  const nextId = useRef(0);

  const [seen, setSeen] = useState({ scene, wipes });
  if (seen.scene !== scene || seen.wipes !== wipes) {
    setSeen({ scene, wipes });
    if (seen.wipes !== wipes || !playing) setStrokes([]);
  }

  useEffect(() => {
    const clear = () => setStrokes([]);
    window.addEventListener("resize", clear);
    return () => window.removeEventListener("resize", clear);
  }, []);

  const at = (e: React.PointerEvent<SVGSVGElement>): Point => {
    const box = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - box.left, y: e.clientY - box.top };
  };

  const finish = () => {
    drawing.current = null;
    setStrokes((s) => s.map((stroke) => (stroke.drawing ? { ...stroke, drawing: false } : stroke)));
  };

  if (!on && strokes.length === 0) return null;

  return (
    <svg
      aria-hidden
      className={
        on
          ? "absolute inset-0 z-20 h-full w-full cursor-crosshair touch-none"
          : "pointer-events-none absolute inset-0 z-20 h-full w-full"
      }
      onPointerDown={(e) => {
        if (!on || e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current = e.pointerId;
        const stroke = { id: nextId.current++, points: [at(e)], drawing: true, style };
        setStrokes((s) => [...s, stroke]);
      }}
      onPointerMove={(e) => {
        if (drawing.current !== e.pointerId) return;
        const p = at(e);
        setStrokes((s) => {
          const last = s[s.length - 1];
          if (!last?.drawing) return s;
          const prev = last.points[last.points.length - 1];
          if (Math.hypot(p.x - prev.x, p.y - prev.y) < 2) return s;
          return [...s.slice(0, -1), { ...last, points: [...last.points, p] }];
        });
      }}
      onPointerUp={finish}
      onPointerCancel={finish}
    >
      {strokes.map((stroke) => {
        const d = stroke.points.map((p) => `${p.x},${p.y}`).join(" ");
        const fading = playing && !stroke.drawing;
        const width = WIDTH[stroke.style.width];
        const dash = stroke.style.dashed ? `${width * 2.4} ${width * 2.2}` : undefined;
        return (
          <g
            key={stroke.id}
            fill="none"
            strokeLinecap={dash ? "butt" : "round"}
            strokeLinejoin="round"
            strokeDasharray={dash}
            className={fading ? "ink-fade" : undefined}
            onAnimationEnd={() => setStrokes((s) => s.filter((other) => other.id !== stroke.id))}
          >
            <polyline points={d} stroke="rgba(0,0,0,0.45)" strokeWidth={width + EDGE} />
            <polyline points={d} stroke={stroke.style.color ?? "var(--color-accent)"} strokeWidth={width} />
          </g>
        );
      })}
    </svg>
  );
}
