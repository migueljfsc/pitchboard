import { useEffect, useRef, useState } from "react";
import { ChevronUp, Flag } from "lucide-react";
import type { BoardDoc, Overlays } from "@/board/types";
import { OFFSIDE_DEFAULT_COLOR } from "@/board/overlays";
import { setSceneOffside } from "@/board/scenes";
import { LineGlyph, Segmented } from "@/components/ui/LineControls";
import { Swatches } from "@/components/ui/Swatches";
import { useI18n } from "@/i18n/context";
import type { Change } from "@/lib/history";
import { cn } from "@/lib/utils";

const LINES = ["dashed", "solid"] as const;

/** Only what differs from the defaults, and nothing at all when nothing does. */
function tidy(overlays: Overlays): Overlays | undefined {
  const clean: Overlays = {};
  if (overlays.offsideColor) clean.offsideColor = overlays.offsideColor;
  if (overlays.offsideSolid) clean.offsideSolid = true;
  if (overlays.offsideZone === false) clean.offsideZone = false;
  return Object.keys(clean).length ? clean : undefined;
}

/**
 * The offside line in the scene panel: shown in this scene or not, and beside it a popover for
 * how the board draws it — line, shading, colour — and for every scene at once.
 */
export function OffsideControl({
  doc,
  sceneIndex,
  onDocChange,
}: {
  doc: BoardDoc;
  sceneIndex: number;
  onDocChange: Change<BoardDoc>;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const overlays = doc.overlays ?? {};
  const here = !!doc.scenes[sceneIndex]?.offside;
  const everywhere = doc.scenes.every((scene) => scene.offside);
  const zone = overlays.offsideZone !== false;

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key, true);
    };
  }, [open]);

  const style = (patch: Partial<Overlays>) => {
    const next = { ...doc, overlays: tidy({ ...overlays, ...patch }) };
    if (!next.overlays) delete next.overlays;
    onDocChange(next, "offside-style");
  };

  return (
    <div ref={root} className="relative flex flex-col gap-1">
      <span className="text-xs text-ink-400">{t("offside.label")}</span>
      <div className="flex">
        <button
          type="button"
          onClick={() => onDocChange(setSceneOffside(doc, [sceneIndex], !here))}
          aria-pressed={here}
          title={t("offside.title")}
          className={cn(
            "flex items-center gap-1.5 rounded-l-md border px-2 py-1 text-xs transition",
            here ? "border-accent/70 bg-accent/15 text-white" : "border-ink-600 text-ink-300 hover:border-ink-400 hover:text-white",
          )}
        >
          <Flag size={13} />
          {t("offside.line")}
        </button>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={t("offside.style")}
          title={t("offside.style")}
          className={cn(
            "-ml-px flex items-center gap-1 rounded-r-md border px-1.5 transition",
            here ? "border-accent/70 text-white" : "border-ink-600 text-ink-300 hover:text-white",
            open && "bg-accent/15",
          )}
        >
          <span
            aria-hidden
            className="size-3 rounded-full border border-black/40"
            style={{ background: overlays.offsideColor ?? OFFSIDE_DEFAULT_COLOR }}
          />
          <ChevronUp size={11} className={cn("transition", !open && "rotate-180")} />
        </button>
      </div>

      {open && (
        <div className="absolute bottom-full left-0 z-40 mb-2 flex origin-bottom animate-pop-in flex-col gap-2 rounded-xl border border-ink-600 bg-ink-800/95 p-2.5 shadow-xl shadow-black/40 backdrop-blur">
          <div className="flex items-center gap-1">
            <Segmented
              options={LINES}
              value={overlays.offsideSolid ? "solid" : "dashed"}
              label={(v) => t(v === "solid" ? "lines.solid" : "lines.dashed")}
              glyph={(v) => <LineGlyph line={v} />}
              onPick={(v) => style({ offsideSolid: v === "solid" })}
            />
            <button
              type="button"
              onClick={() => style({ offsideZone: !zone })}
              aria-pressed={zone}
              aria-label={t("lines.zone")}
              title={t("lines.zone")}
              className={cn(
                "flex items-center rounded border border-ink-600 px-1 py-1 transition",
                zone ? "bg-accent/15 text-white ring-1 ring-inset ring-accent/70" : "text-ink-400 hover:text-ink-200",
              )}
            >
              <ZoneGlyph />
            </button>
            {doc.scenes.length > 1 && (
              <button
                type="button"
                onClick={() => onDocChange(setSceneOffside(doc, doc.scenes.map((_, i) => i), !everywhere))}
                className="ml-auto whitespace-nowrap pl-2 text-[10px] text-ink-400 underline-offset-2 transition hover:text-white hover:underline"
              >
                {t(everywhere ? "lines.offAll" : "lines.onAll")}
              </button>
            )}
          </div>
          <Swatches
            value={overlays.offsideColor ?? null}
            onChange={(color) => style({ offsideColor: color ?? undefined })}
            none={{ label: t("lines.color.chalk"), preview: OFFSIDE_DEFAULT_COLOR }}
            optionLabel={(color) => t("lines.colorAria", { color })}
          />
        </div>
      )}
    </div>
  );
}

/** The ground behind the line, shaded: a line with a wash on one side. */
function ZoneGlyph() {
  return (
    <svg width="22" height="10" viewBox="0 0 22 10" aria-hidden className="shrink-0">
      <rect x="2" y="1" width="10" height="8" fill="currentColor" opacity="0.3" />
      <line x1="12" y1="0.5" x2="12" y2="9.5" stroke="currentColor" strokeWidth="1.6" />
    </svg>
  );
}
