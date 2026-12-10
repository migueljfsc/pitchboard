import { useEffect, useState } from "react";
import type { BoardDoc } from "@/board/types";
import { fetchPlaybook } from "@/share/api";
import { parseStoredDoc } from "@/share/cloud";
import { printBoards, printSubtitle } from "@/export/print";
import { Viewer } from "@/pages/Viewer";
import { useI18n } from "@/i18n/context";
import { cn } from "@/lib/utils";

type Loaded = { name: string; boards: { name: string; folder: string | null; doc: BoardDoc }[] };

/**
 * A published folder, read-only: its boards in a list, the chosen one in the viewer, and the
 * whole playbook printed at once. Each board is validated as a shared board is (D31); one that
 * does not validate is left out rather than failing the rest.
 */
export function Playbook({
  slug,
  onFork,
  onMissing,
}: {
  slug: string;
  onFork: (doc: BoardDoc) => void;
  onMissing: () => void;
}) {
  const { t } = useI18n();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [index, setIndex] = useState(0);

  useEffect(() => {
    let live = true;
    void fetchPlaybook(slug)
      .then((playbook) => {
        const boards = playbook.boards.flatMap((b) => {
          const doc = parseStoredDoc(b.doc);
          return doc ? [{ name: b.name, folder: b.folder, doc }] : [];
        });
        if (live) setLoaded({ name: playbook.name, boards });
      })
      .catch(() => {
        if (live) onMissing();
      });
    return () => {
      live = false;
    };
  }, [slug, onMissing]);

  if (!loaded) return null;

  if (loaded.boards.length === 0) {
    return (
      <div className="flex h-full items-center justify-center bg-ink-900 text-sm text-ink-300">
        {t("playbook.empty", { name: loaded.name })}
      </div>
    );
  }

  const current = loaded.boards[Math.min(index, loaded.boards.length - 1)];
  const aside = (
    <nav
      aria-label={t("playbook.boards")}
      className="flex w-56 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-ink-700 bg-ink-800 p-2"
    >
      {loaded.boards.map((board, i) => {
        const heading = board.folder !== (loaded.boards[i - 1]?.folder ?? null) ? board.folder : null;
        return (
          <div key={i} className="flex flex-col">
            {heading && (
              <span className="mt-2 px-2 pb-1 text-[10px] font-semibold uppercase tracking-wide text-ink-400">
                {heading}
              </span>
            )}
            <button
              type="button"
              onClick={() => setIndex(i)}
              aria-current={i === index ? "true" : undefined}
              className={cn(
                "truncate rounded-md px-2 py-1.5 text-left text-xs transition",
                i === index ? "bg-accent/15 text-white ring-1 ring-accent/50" : "text-ink-300 hover:bg-white/[0.05] hover:text-white",
              )}
            >
              {board.name}
            </button>
          </div>
        );
      })}
    </nav>
  );

  return (
    <Viewer
      key={index}
      doc={current.doc}
      context={t("playbook.context", { name: loaded.name })}
      aside={aside}
      onFork={() => onFork(current.doc)}
      onPrint={(view) =>
        void printBoards(
          loaded.boards.map((b) => ({ doc: b.doc, subtitle: printSubtitle(t, b.doc, b.folder) })),
          view,
          loaded.name,
        )
      }
    />
  );
}
