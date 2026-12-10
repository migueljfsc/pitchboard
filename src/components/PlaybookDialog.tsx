import { useState } from "react";
import { BookOpen, Check, Link2, X } from "lucide-react";
import { Action } from "@/components/ui/DialogControls";
import { Modal } from "@/components/ui/Modal";
import { useI18n } from "@/i18n/context";
import { ApiError, playbookUrl, publishProject, unpublishProject, type Project } from "@/share/api";

/**
 * A folder as a playbook: one read-only link to every board in it and in the folders under it.
 * The link follows the folder, as a board's does; withdrawing it kills it, and publishing again
 * mints a new one.
 */
export function PlaybookDialog({
  project,
  onClose,
  onChange,
}: {
  project: Project;
  onClose: () => void;
  /** The folder's slug after a publish or a withdraw. */
  onChange: (slug: string | null) => void;
}) {
  const { t } = useI18n();
  const [slug, setSlug] = useState<string | null>(project.share_slug ?? null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const copy = async () => {
    try {
      const minted = slug ?? (await publishProject(project.id));
      setSlug(minted);
      onChange(minted);
      setError(null);
      await navigator.clipboard.writeText(playbookUrl(minted)).catch(() => undefined);
      setCopied(true);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.code : "unknown");
    }
  };

  const withdraw = async () => {
    try {
      await unpublishProject(project.id);
      setSlug(null);
      setCopied(false);
      onChange(null);
      setError(null);
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.code : "unknown");
    }
  };

  return (
    <Modal onClose={onClose} layer={60} labelledBy="playbook-title" className="flex max-w-lg flex-col">
      <div className="flex items-center gap-2 border-b border-ink-700 px-4 py-3">
        <BookOpen size={14} className="text-ink-300" />
        <h2 id="playbook-title" className="truncate text-sm font-semibold text-white">
          {t("playbook.share.title", { name: project.name })}
        </h2>
        <button
          type="button"
          onClick={onClose}
          aria-label={t("share.close")}
          className="ml-auto flex size-6 items-center justify-center rounded text-ink-400 transition hover:text-white"
        >
          <X size={15} />
        </button>
      </div>
      <div className="flex flex-col gap-3 p-4">
        <p className="text-[11px] leading-relaxed text-ink-300">{t("playbook.share.blurb")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Action onClick={() => void copy()} icon={copied ? Check : Link2} primary>
            {t(copied ? "share.board.copied" : "share.board.copy")}
          </Action>
          {slug && (
            <Action onClick={() => void withdraw()} icon={X}>
              {t("share.board.withdraw")}
            </Action>
          )}
        </div>
        {slug && (
          <input
            readOnly
            value={playbookUrl(slug)}
            onFocus={(e) => e.currentTarget.select()}
            aria-label={t("share.board.copy")}
            className="rounded border border-ink-600 bg-ink-900 px-2 py-1.5 font-mono text-[11px] text-ink-300 outline-none"
          />
        )}
        {error && (
          <p role="alert" className="text-[11px] text-red-300">
            {t(`boards.error.${error}` as "boards.error.unknown")}
          </p>
        )}
      </div>
    </Modal>
  );
}
