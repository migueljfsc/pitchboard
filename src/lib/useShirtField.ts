import { useRef, useState } from "react";
import type { BoardDoc, Player } from "@/board/types";
import { asShirtNumber, isBadShirt, shirtClash, shirtOf } from "@/board/players";

/**
 * A shirt field that writes as it is typed. A free number or a text goes straight to the
 * document; a number a teammate wears is held as a draft and swapped on Enter or on leaving
 * the field, the teammate taking the number this player wore when the field was entered.
 * Escape drops the draft.
 */
export function useShirtField(
  doc: BoardDoc,
  player: Player,
  onShirt: (text: string) => void,
  onSwap: (number: number, vacated: number) => void,
) {
  // null while the field shows the committed shirt rather than a draft.
  const [draft, setDraft] = useState<string | null>(null);
  const vacated = useRef<number | null>(null);
  const text = draft ?? shirtOf(player);
  const wanted = asShirtNumber(text);
  const clash = wanted !== null ? shirtClash(doc, player.id, wanted) : null;
  const bad = isBadShirt(text);

  const commit = (value: string) => {
    const n = asShirtNumber(value);
    if (n !== null && vacated.current !== null && shirtClash(doc, player.id, n)) {
      onSwap(n, vacated.current);
      vacated.current = n;
    }
    setDraft(null);
  };

  /** The next shirt along that nobody else on the team wears, or null at the end. */
  const nextFree = (direction: 1 | -1): number | null => {
    for (let n = player.number + direction; n >= 0 && n <= 99; n += direction) {
      if (!shirtClash(doc, player.id, n)) return n;
    }
    return null;
  };

  const input = {
    value: text,
    onFocus: () => {
      vacated.current = player.number;
    },
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const value = e.target.value;
      setDraft(value);
      const n = asShirtNumber(value);
      if (n !== null ? !shirtClash(doc, player.id, n) : value.trim() !== "" && !isBadShirt(value)) {
        onShirt(value);
      }
    },
    onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === "Enter") {
        e.preventDefault();
        commit(e.currentTarget.value);
        return;
      }
      if (e.key === "Escape" && draft !== null) {
        e.stopPropagation();
        setDraft(null);
        return;
      }
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      e.preventDefault();
      const n = nextFree(e.key === "ArrowUp" ? 1 : -1);
      if (n === null) return;
      setDraft(null);
      onShirt(String(n));
    },
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      commit(e.currentTarget.value);
      vacated.current = null;
    },
    "aria-invalid": bad,
  };

  return { text, clash, bad, input };
}
