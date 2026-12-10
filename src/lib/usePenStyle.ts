import { useState } from "react";
import { loadPen, savePen, type PenStyle } from "@/share/penPrefs";

/** The presenter's pen style, as this browser last left it, kept as it changes. */
export function usePenStyle(): [PenStyle, (style: PenStyle) => void] {
  const [style, setStyle] = useState(loadPen);
  return [
    style,
    (next) => {
      setStyle(next);
      savePen(next);
    },
  ];
}
