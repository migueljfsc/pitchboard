import { useEffect, useRef, useState } from "react";
import { ChevronUp, Eraser, PenLine } from "lucide-react";
import { LineGlyph, Segmented } from "@/components/ui/LineControls";
import { Swatches } from "@/components/ui/Swatches";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/utils";
import { PEN_WIDTHS, type PenStyle, type PenWidth } from "@/share/penPrefs";

const LINES = ["solid", "dashed"] as const;
const WEIGHT: Record<PenWidth, number> = { thin: 1.2, medium: 2.2, thick: 3.6 };
const CHALK = "var(--color-accent)";

/**
 * The presenter's pen in a present bar: on or off, a wipe, and a popover above the bar for
 * its colour, line and weight.
 */
export function PenTools({
  ink,
  onInkChange,
  onWipe,
  style,
  onStyleChange,
}: {
  ink: boolean;
  onInkChange: (ink: boolean) => void;
  onWipe: () => void;
  style: PenStyle;
  onStyleChange: (style: PenStyle) => void;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Escape closes the popover, not the presentation behind it.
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

  return (
    <div ref={root} className="relative flex shrink-0 items-center gap-1.5">
      <div className="flex">
        <button
          type="button"
          onClick={() => onInkChange(!ink)}
          aria-pressed={ink}
          title={t("present.pen.title")}
          className={cn(
            "flex shrink-0 items-center gap-1.5 rounded-l-md border px-2.5 py-1.5 text-xs transition",
            ink ? "border-accent/70 bg-accent/15 text-white" : "border-ink-600 text-ink-300 hover:text-white",
          )}
        >
          <PenLine size={13} />
          {t("present.pen")}
        </button>
        <button
          type="button"
          onClick={() => setOpen(!open)}
          aria-expanded={open}
          aria-label={t("present.pen.style")}
          title={t("present.pen.style")}
          className={cn(
            "-ml-px flex shrink-0 items-center gap-1 rounded-r-md border px-1.5 transition",
            open || ink ? "border-accent/70 text-white" : "border-ink-600 text-ink-300 hover:text-white",
            open && "bg-accent/15",
          )}
        >
          <span
            aria-hidden
            className="size-3 rounded-full border border-black/40"
            style={{ background: style.color ?? CHALK }}
          />
          <ChevronUp size={11} className={cn("transition", !open && "rotate-180")} />
        </button>
      </div>
      {ink && (
        <button
          type="button"
          onClick={onWipe}
          title={t("present.wipe.title")}
          aria-label={t("present.wipe.title")}
          className="flex size-8 shrink-0 items-center justify-center rounded-md border border-ink-600 text-ink-300 transition hover:text-white"
        >
          <Eraser size={13} />
        </button>
      )}

      {open && (
        <div className="absolute bottom-full right-0 z-40 mb-2 flex w-56 origin-bottom animate-pop-in flex-col gap-2.5 rounded-xl border border-ink-600 bg-ink-800/95 p-3 shadow-xl shadow-black/40 backdrop-blur">
          <p className="text-[11px] font-semibold text-white">{t("present.pen.style")}</p>
          <div className="flex flex-col gap-1.5">
            <span className="text-[10px] text-ink-400">{t("present.pen.color")}</span>
            <Swatches
              value={style.color}
              onChange={(color) => onStyleChange({ ...style, color })}
              none={{ label: t("lines.color.chalk"), preview: CHALK }}
              optionLabel={(color) => t("present.pen.colorAria", { color })}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="w-12 shrink-0 text-[10px] text-ink-400">{t("present.pen.line")}</span>
            <Segmented
              options={LINES}
              value={style.dashed ? "dashed" : "solid"}
              label={(v) => t(v === "solid" ? "lines.solid" : "lines.dashed")}
              glyph={(v) => <LineGlyph line={v} />}
              onPick={(v) => onStyleChange({ ...style, dashed: v === "dashed" })}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="w-12 shrink-0 text-[10px] text-ink-400">{t("present.pen.weight")}</span>
            <Segmented
              options={PEN_WIDTHS}
              value={style.width}
              label={(v) => t(`present.pen.width.${v}`)}
              glyph={(v) => <LineGlyph line="solid" weight={WEIGHT[v]} />}
              onPick={(width) => onStyleChange({ ...style, width })}
            />
          </div>
        </div>
      )}
    </div>
  );
}
