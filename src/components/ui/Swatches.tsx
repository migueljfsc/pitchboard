import { PALETTE } from "@/components/ui/palette";
import { cn } from "@/lib/utils";

const PALETTE_WHITE = "#f8fafc";

/**
 * The palette laid out flat, for a popover that is already open: a first swatch for the
 * default (`null`), then every palette colour but the white, which the chalk default stands for.
 */
export function Swatches({
  value,
  onChange,
  none,
  optionLabel,
}: {
  value: string | null;
  onChange: (color: string | null) => void;
  /** The default: its name, and what it looks like. */
  none: { label: string; preview: string };
  optionLabel: (color: string) => string;
}) {
  return (
    <div className="grid grid-cols-8 gap-1">
      {[null, ...PALETTE.filter((color) => color !== PALETTE_WHITE)].map((color) => (
        <button
          key={color ?? "none"}
          type="button"
          onClick={() => onChange(color)}
          aria-pressed={value === color}
          aria-label={color ? optionLabel(color) : none.label}
          title={color ? undefined : none.label}
          className={cn(
            "size-4.5 rounded-full border transition",
            value === color ? "border-accent ring-2 ring-accent/60" : "border-black/40 hover:scale-110",
          )}
          style={{ background: color ?? none.preview }}
        />
      ))}
    </div>
  );
}
