import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Eye,
  Plus,
  EyeOff,
  GripVertical,
  Link2,
  Play,
  Ruler,
  Sparkles,
  Sun,
  Trash2,
  X,
  RotateCcw,
} from "lucide-react";
import type { BoardDoc, Link, LinkArrows, LinkLine, LinkStyle } from "@/board/types";
import {
  MAX_LINKS,
  MAX_LINK_NAME,
  MAX_MEMBERS,
  MIN_MEMBERS,
  addMembers,
  deleteLink,
  linkColor,
  linkSide,
  moveLink,
  moveMember,
  removeMember,
  updateLink,
} from "@/board/links";
import { shirtOf } from "@/board/players";
import { sceneSpan } from "@/board/range";
import { isHighlighted, setHighlight } from "@/board/scenes";
import { ColorPicker } from "@/components/ui/ColorPicker";
import { SceneSelect } from "@/components/ui/SceneSelect";
import { Clipped } from "@/components/ui/Clipped";
import type { Change } from "@/lib/history";
import { cn } from "@/lib/utils";
import { useI18n } from "@/i18n/context";
import type { I18n } from "@/i18n/context";
import type { MessageKey } from "@/i18n/core";
import { TabHighlight } from "@/components/ui/TabHighlight";

type Props = {
  doc: BoardDoc;
  onDocChange: Change<BoardDoc>;
  selection: ReadonlySet<string>;
  onSelectMembers: (members: string[]) => void;
  onCreateFromSelection: () => void;
  /** Raises the confirmation; the Editor owns it, as it does the two resets. */
  onClearAll: () => void;
  expanded: string | null;
  onExpandedChange: (id: string | null) => void;
  /** The scene a highlight is set on — highlights are per scene and never carried (D41). */
  sceneIndex: number;
  /** What a side's tab is called — the team's name, as the formations tabs have it. */
  teamLabel: (side: 0 | 1) => string;
  /**
   * The lines a side's formation seeds, for a side with none left — what the empty tab offers
   * to put back. Empty where there is nothing to offer.
   */
  seeded: (side: 0 | 1) => Link[];
};

type Side = 0 | 1 | "both";

const STYLES: { value: LinkStyle }[] = [
  { value: "chain" },
  { value: "polygon" },
  { value: "filled" },
];

const LINES: LinkLine[] = ["solid", "dotted"];
const ARROWS: LinkArrows[] = ["none", "forward", "both"];

/**
 * A short sample of the line itself, so the choice needs no words: solid or
 * dotted, and where its heads are.
 */
function LineGlyph({ line, arrows }: { line: LinkLine; arrows: LinkArrows }) {
  return (
    <svg width="22" height="10" viewBox="0 0 22 10" aria-hidden className="shrink-0">
      <line
        x1={arrows === "both" ? 5 : 2}
        y1="5"
        x2={arrows === "none" ? 20 : 17}
        y2="5"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeDasharray={line === "dotted" ? "0.1 2.6" : undefined}
      />
      {arrows !== "none" && <path d="M16 1.5 L21 5 L16 8.5 Z" fill="currentColor" />}
      {arrows === "both" && <path d="M6 1.5 L1 5 L6 8.5 Z" fill="currentColor" />}
    </svg>
  );
}

export function LinkPanel({
  doc,
  onDocChange,
  selection,
  onSelectMembers,
  onCreateFromSelection,
  onClearAll,
  expanded,
  onExpandedChange,
  sceneIndex,
  teamLabel,
  seeded,
}: Props) {
  // Which row is in the air, and which GAP it would drop into — 0 is above the
  // first row, n below the last. A gap says where the row lands; highlighting a
  // row only says which one it lands near. Both are presentation: the reorder
  // reaches the document on drop.
  const i18n = useI18n();
  const { t } = i18n;
  const [dragging, setDragging] = useState<number | null>(null);
  const [dropAt, setDropAt] = useState<number | null>(null);

  // One side's links at a time, as the formations panel shows one team. A link opened
  // from elsewhere — picked on the board, or just made — brings its side's tab up.
  const [side, setSide] = useState<Side>(0);
  const [shownFor, setShownFor] = useState(expanded);
  if (shownFor !== expanded) {
    setShownFor(expanded);
    const open = doc.links.find((l) => l.id === expanded);
    if (open) setSide(linkSide(doc, open));
  }
  const sides: Side[] = doc.links.some((l) => linkSide(doc, l) === "both") ? [0, 1, "both"] : [0, 1];
  const tab = sides.includes(side) ? side : 0;
  // Positions in the whole list, in document order, of the links on this tab. Reordering
  // moves within the tab, and lands at the matching place in the document — which is
  // draw order.
  const shown = doc.links.flatMap((l, i) => (linkSide(doc, l) === tab ? [i] : []));
  const at = (gap: number) => (gap < shown.length ? shown[gap] : shown[shown.length - 1] + 1);

  const players = [...selection].filter((id) => id !== "ball");
  const numberOf = (id: string) => {
    for (const team of doc.teams) {
      const p = team.players.find((x) => x.id === id);
      if (p) return shirtOf(p);
    }
    return "?";
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <span className="text-xs text-ink-400">
          {t("links.count", { n: doc.links.length })}
        </span>
        {doc.links.length > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            title={t("links.deleteAll.title")}
            className="flex items-center gap-1 rounded px-1 py-0.5 text-[11px] text-ink-400 transition hover:text-red-400"
          >
            <Trash2 size={11} />
            {t("links.deleteAll")}
          </button>
        )}
      </div>

      <button
        type="button"
        disabled={players.length < 2}
        onClick={onCreateFromSelection}
        className="flex items-center justify-center gap-1.5 rounded-md border border-ink-600 bg-ink-800 px-2 py-1.5 text-xs text-ink-200 transition enabled:hover:border-accent enabled:hover:text-white disabled:opacity-45"
      >
        <Link2 size={13} />
        {players.length < 2 ? t("links.needTwo") : t("links.linkPlayers", { n: players.length })}
      </button>

      <div role="tablist" className="flex gap-1 rounded-md bg-ink-900 p-0.5">
        {sides.map((s) => {
          const count = doc.links.filter((l) => linkSide(doc, l) === s).length;
          return (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={tab === s}
              onClick={() => setSide(s)}
              className={cn(
                "relative isolate flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded px-2 py-1 text-[11px] transition",
                tab === s ? "text-white" : "text-ink-400 hover:text-ink-200",
              )}
            >
              {tab === s && <TabHighlight id="link-tab" />}
              {s !== "both" && (
                <span
                  className="size-2 shrink-0 rounded-full ring-1 ring-white/20"
                  style={{ background: doc.teams[s].color }}
                />
              )}
              <Clipped>{s === "both" ? t("links.both") : teamLabel(s)}</Clipped>
              <span className="font-mono text-[10px] text-ink-500">{count}</span>
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-1.5">
        {shown.length === 0 && (
          <p className="text-[11px] leading-relaxed text-ink-500">{t("links.noneOnSide")}</p>
        )}
        {/* A side with nothing linked can have its formation's lines back, in one step. */}
        {shown.length === 0 && tab !== "both" && seeded(tab).length > 0 &&
          doc.links.length + seeded(tab).length <= MAX_LINKS && (
          <button
            type="button"
            onClick={() => onDocChange({ ...doc, links: [...doc.links, ...seeded(tab)] })}
            className="flex items-center justify-center gap-1.5 self-start rounded-md border border-dashed border-ink-600 px-2.5 py-1.5 text-xs text-ink-300 transition hover:border-accent hover:text-white"
          >
            <RotateCcw size={12} />
            {i18n.tn("links.restore", seeded(tab).length, { n: seeded(tab).length })}
          </button>
        )}
        {shown.map((i) => doc.links[i]).map((link, row) => (
          <LinkRow
            key={link.id}
            doc={doc}
            link={link}
            name={displayName(link, tab === "both" ? null : doc.teams[tab].id)}
            index={row}
            count={shown.length}
            dragging={dragging === row}
            dropBefore={dropAt === row}
            dropAfter={dropAt === shown.length && row === shown.length - 1}
            expanded={expanded === link.id}
            numberOf={numberOf}
            onToggle={() => onExpandedChange(expanded === link.id ? null : link.id)}
            onSelect={() => onSelectMembers(link.members)}
            onChange={(patch, merge) => onDocChange(updateLink(doc, link.id, patch), merge)}
            onMove={(from, to) => onDocChange(moveMember(doc, link.id, from, to))}
            // Only players the link does not already hold, and never the ball.
            addable={players.filter((id) => !link.members.includes(id))}
            onAdd={(ids) => onDocChange(addMembers(doc, link.id, ids))}
            onRemoveMember={(id) => onDocChange(removeMember(doc, link.id, id))}
            onDelete={() => onDocChange(deleteLink(doc, link.id))}
            lit={isHighlighted(doc.scenes[sceneIndex], link.id)}
            onToggleLit={() =>
              onDocChange(
                setHighlight(
                  doc,
                  sceneIndex,
                  [link.id],
                  isHighlighted(doc.scenes[sceneIndex], link.id) ? null : linkColor(doc, link),
                ),
              )
            }
            onReorder={(to) => onDocChange(moveLink(doc, shown[row], shown[to]))}
            onDragStart={() => setDragging(row)}
            onDragOver={setDropAt}
            onDrop={() => {
              // The gap index counts positions in the list as it stands; once
              // the dragged row is lifted out, everything below it shifts up.
              if (dragging !== null && dropAt !== null && dropAt !== dragging && dropAt !== dragging + 1) {
                const from = shown[dragging];
                const to = at(dropAt);
                onDocChange(moveLink(doc, from, to > from ? to - 1 : to));
              }
              setDragging(null);
              setDropAt(null);
            }}
            i18n={i18n}
            onDragEnd={() => {
              setDragging(null);
              setDropAt(null);
            }}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * A link's name as its row shows it. Boards made before the panel had tabs seeded
 * "Home — Back 4", under the name the team had then; a seeded link's id still starts
 * with its team's, so under that team's tab the side is not said twice.
 */
function displayName(link: Link, teamId: string | null): string {
  const cut = link.name.indexOf(" — ");
  return teamId && link.id.startsWith(`${teamId}-`) && cut > 0 && cut + 3 < link.name.length
    ? link.name.slice(cut + 3)
    : link.name;
}

function LinkRow({
  doc,
  link,
  name,
  index,
  count,
  dragging,
  dropBefore,
  dropAfter,
  expanded,
  numberOf,
  onToggle,
  onSelect,
  onChange,
  onMove,
  addable,
  onAdd,
  onRemoveMember,
  onDelete,
  lit,
  onToggleLit,
  onReorder,
  onDragStart,
  onDragOver,
  onDrop,
  onDragEnd,
  i18n,
}: {
  doc: BoardDoc;
  link: Link;
  /** What the row calls the link; the name field still edits `link.name`. */
  name: string;
  index: number;
  count: number;
  dragging: boolean;
  dropBefore: boolean;
  dropAfter: boolean;
  expanded: boolean;
  numberOf: (id: string) => number | string;
  onToggle: () => void;
  onSelect: () => void;
  onChange: (patch: Partial<Omit<Link, "id">>, merge?: string) => void;
  onMove: (from: number, to: number) => void;
  /** Selected players this link does not hold yet — what "add" would add. */
  addable: string[];
  onAdd: (ids: string[]) => void;
  onRemoveMember: (id: string) => void;
  onDelete: () => void;
  lit: boolean;
  onToggleLit: () => void;
  onReorder: (to: number) => void;
  onDragStart: () => void;
  onDragOver: (gap: number) => void;
  onDrop: () => void;
  onDragEnd: () => void;
  i18n: I18n;
}) {
  const { t } = i18n;

  // Opened from the board — a click on the connector itself — the row may be far down
  // a long list, so it is brought into view. Nearest, so a row already showing stays put.
  const rowRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (expanded) rowRef.current?.scrollIntoView({ block: "nearest" });
  }, [expanded]);

  return (
    <div
      ref={rowRef}
      onDragOver={(e) => {
        e.preventDefault();
        // Above the midpoint drops before this row, below it drops after.
        const box = e.currentTarget.getBoundingClientRect();
        onDragOver(e.clientY < box.top + box.height / 2 ? index : index + 1);
      }}
      onDrop={(e) => {
        e.preventDefault();
        onDrop();
      }}
      className={cn(
        "relative rounded-md border transition",
        expanded ? "border-accent bg-ink-700" : "border-ink-600",
        link.hidden && "opacity-50",
        dragging && "opacity-40",
      )}
    >
      {/* Sits in the gap between rows, so it marks a position rather than an
          object. Absolute, so nothing reflows while dragging over it. */}
      {dropBefore && <DropLine className="-top-1" />}
      {dropAfter && <DropLine className="-bottom-1" />}

      <div className="group flex items-center gap-1 px-1.5 py-1.5">
        {/* Document order is draw order, so this reorders the stack too. */}
        <button
          type="button"
          draggable
          onDragStart={(e) => {
            // Firefox refuses to start a drag without payload.
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", link.id);
            onDragStart();
          }}
          onDragEnd={onDragEnd}
          onKeyDown={(e) => {
            const to = e.key === "ArrowUp" ? index - 1 : e.key === "ArrowDown" ? index + 1 : null;
            if (to === null || to < 0 || to >= count) return;
            e.preventDefault();
            // The editor nudges the selection on arrow keys from a window
            // listener; stopping here keeps reordering from moving players.
            e.stopPropagation();
            onReorder(to);
          }}
          aria-label={t("links.reorder", { name: link.name })}
          title={t("links.reorder.title")}
          className="flex size-4 shrink-0 cursor-grab items-center justify-center rounded text-ink-500 transition hover:text-ink-200 focus:outline-none focus-visible:text-accent active:cursor-grabbing"
        >
          <GripVertical size={12} />
        </button>
        {/* An explicit chevron, because renaming was undiscoverable behind the dot. */}
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          aria-label={t(expanded ? "links.collapseRow" : "links.expandRow", { name: link.name })}
          title={t("links.edit.title")}
          className="flex size-5 shrink-0 items-center justify-center rounded text-ink-400 transition hover:text-accent"
        >
          <ChevronDown size={13} className={cn("transition-transform", !expanded && "-rotate-90")} />
        </button>
        <span
          className="size-2.5 shrink-0 rounded-full ring-1 ring-white/25"
          style={{ background: linkColor(doc, link) }}
        />
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={expanded}
          className="min-w-0 flex-1 truncate text-left text-xs text-ink-200 hover:text-white"
          title={t("links.row.title", { name: link.name })}
        >
          {name}
        </button>
        <Tiny
          label={t(link.lit ? "links.letDim" : "links.keepLit")}
          folds
          active={link.lit ?? false}
          onClick={() => onChange({ lit: link.lit ? undefined : true })}
        >
          <Sun size={12} />
        </Tiny>
        <Tiny
          label={t(lit ? "links.unhighlight" : "links.highlight")}
          folds
          active={lit}
          onClick={onToggleLit}
        >
          <Sparkles size={12} />
        </Tiny>
        <Tiny
          label={t(link.showDistances ? "links.hideDistances" : "links.showDistances")}
          folds
          active={link.showDistances}
          onClick={() => onChange({ showDistances: !link.showDistances })}
        >
          <Ruler size={12} />
        </Tiny>
        <Tiny
          label={t(link.hidden ? "links.show" : "links.hide")}
          onClick={() => onChange({ hidden: !link.hidden })}
        >
          {link.hidden ? <EyeOff size={12} /> : <Eye size={12} />}
        </Tiny>
      </div>

      {expanded && (
        <div className="flex flex-col gap-2 border-t border-ink-600 px-2 py-2">
          <button
            type="button"
            onClick={onSelect}
            className="rounded border border-ink-600 bg-ink-800 px-1.5 py-1 text-[11px] text-ink-200 transition hover:border-accent hover:text-white"
          >
            {t("links.selectMembers", { n: link.members.length })}
          </button>
          <LinkEditor
            doc={doc}
            link={link}
            numberOf={numberOf}
            onChange={onChange}
            onMove={onMove}
            addable={addable}
            onAdd={onAdd}
            onRemoveMember={onRemoveMember}
            onDelete={onDelete}
            i18n={i18n}
          />
        </div>
      )}
    </div>
  );
}

/**
 * Everything about one link past its name in the list: its name, look, colour, scenes and
 * members. The list opens it under the row; the Selection card shows it for a link picked on
 * the board.
 */
function LinkEditor({
  doc,
  link,
  numberOf,
  onChange,
  onMove,
  addable,
  onAdd,
  onRemoveMember,
  onDelete,
  i18n,
}: {
  doc: BoardDoc;
  link: Link;
  numberOf: (id: string) => number | string;
  onChange: (patch: Partial<Omit<Link, "id">>, merge?: string) => void;
  onMove: (from: number, to: number) => void;
  /** Selected players this link does not hold yet; absent where adding cannot be offered. */
  addable?: string[];
  onAdd?: (ids: string[]) => void;
  onRemoveMember: (id: string) => void;
  onDelete: () => void;
  i18n: I18n;
}) {
  const { t, tn } = i18n;
  const span = sceneSpan(doc, link);
  // Which member chip is in the air, and which GAP it would land in — 0 before the
  // first, n after the last.
  const [lift, setLift] = useState<number | null>(null);
  const [gap, setGap] = useState<number | null>(null);

  const dropMember = () => {
    // The gap counts positions in the list as it stands; once the chip is lifted
    // out, everything after it shifts down one.
    if (lift !== null && gap !== null && gap !== lift && gap !== lift + 1) {
      onMove(lift, gap > lift ? gap - 1 : gap);
    }
    setLift(null);
    setGap(null);
  };

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-1">
        <span className="text-xs text-ink-400">{t("links.name")}</span>
        <input
          value={link.name}
          maxLength={MAX_LINK_NAME}
          onChange={(e) => onChange({ name: e.target.value }, `link-name:${link.id}`)}
          className="w-full rounded border border-ink-600 bg-ink-900 px-1.5 py-1 text-[11px] text-ink-200 outline-none transition hover:border-ink-400 focus:border-accent"
          aria-label={t("links.name.label")}
        />
      </label>

      <div className="flex gap-1">
        {STYLES.map((s) => (
          <button
            key={s.value}
            type="button"
            title={t(`links.style.${s.value}.hint` as MessageKey)}
            aria-pressed={link.style === s.value}
            onClick={() => onChange({ style: s.value })}
            className={cn(
              "flex-1 rounded border px-1 py-1 text-[11px] transition",
              link.style === s.value
                ? "border-accent/70 bg-accent/15 text-white"
                : "border-ink-600 text-ink-400 hover:text-ink-200",
            )}
          >
            {t(`links.style.${s.value}` as MessageKey)}
          </button>
        ))}
      </div>

      {/* One row for the line: its dash, its heads, and whether the dots march.
          Drawn rather than named, so five choices cost one line of panel. */}
      <div className="flex items-center gap-1">
        <Segmented
          options={LINES}
          value={link.line ?? "solid"}
          label={(v) => t(`links.line.${v}` as MessageKey)}
          glyph={(v) => <LineGlyph line={v} arrows="none" />}
          onPick={(v) => onChange({ line: v === "solid" ? undefined : v })}
        />
        <Segmented
          options={ARROWS}
          value={link.arrows ?? "none"}
          label={(v) => t(`links.arrows.${v}` as MessageKey)}
          glyph={(v) => <LineGlyph line="solid" arrows={v} />}
          onPick={(v) => onChange({ arrows: v === "none" ? undefined : v })}
        />
        {link.line === "dotted" && (
          <Tiny
            label={t("links.animate.title")}
            active={link.animate === true}
            onClick={() => onChange({ animate: link.animate ? undefined : true })}
          >
            <Play size={12} />
          </Tiny>
        )}
      </div>

      <div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-ink-400">{t("links.colour")}</span>
          {/* Auto is the default: the link tracks its members' kit, so
              recolouring the team recolours the link with it. */}
          <ColorPicker
            size="md"
            value={link.color ?? null}
            label={t("links.colour.pick", { name: link.name })}
            optionLabel={(c) => t("links.colorAria", { name: link.name, color: c })}
            none={{ label: t("links.auto"), title: t("links.auto.title"), preview: linkColor(doc, link) }}
            onChange={(c) => onChange({ color: c ?? undefined })}
          />
        </div>
      </div>

      {/* Ids, not indices, so reordering scenes carries the unit's span along.
          A link that has never been ranged shows the first scene to the end,
          which is what it has always meant (D47). */}
      {doc.scenes.length > 1 && (
        <div>
          <span className="text-xs text-ink-400">
            {t("links.scenes")}
          </span>
          <div className="mt-1 flex items-center gap-1">
            <SceneSelect
              title={t("links.visibleFrom", { name: link.name })}
              doc={doc}
              value={link.from ?? doc.scenes[0]?.id}
              onChange={(id) => id && onChange({ from: id })}
            />
            <span className="shrink-0 text-[11px] text-ink-500">→</span>
            <SceneSelect
              title={t("links.visibleTo", { name: link.name })}
              doc={doc}
              value={link.to}
              allowEnd
              onChange={(id) => onChange({ to: id })}
            />
            <span className="ml-auto shrink-0 font-mono text-[11px] text-ink-500">
              {tn("drawn.span", span[1] - span[0] + 1)}
            </span>
          </div>
        </div>
      )}

      <div>
        <span className="text-xs text-ink-400">
          {t("links.members")}
        </span>
        <div className="mt-1 flex flex-wrap gap-1">
          {link.members.map((id, i) => (
            <span
              key={id}
              draggable
              title={t("links.dragMember")}
              onDragStart={(e) => {
                // Firefox refuses to start a drag without payload.
                e.dataTransfer.effectAllowed = "move";
                e.dataTransfer.setData("text/plain", id);
                setLift(i);
              }}
              onDragEnd={() => {
                setLift(null);
                setGap(null);
              }}
              // Only while a chip is in the air. A link ROW dragged over this
              // one must keep bubbling to the row's own handler, or it loses
              // its drop marker over anything expanded.
              onDragOver={(e) => {
                if (lift === null) return;
                e.preventDefault();
                e.stopPropagation();
                const box = e.currentTarget.getBoundingClientRect();
                setGap(e.clientX < box.left + box.width / 2 ? i : i + 1);
              }}
              onDrop={(e) => {
                if (lift === null) return;
                e.preventDefault();
                e.stopPropagation();
                dropMember();
              }}
              className={cn(
                "relative flex cursor-grab items-center gap-0.5 rounded border border-ink-600 bg-ink-900 pl-1.5 text-[11px] text-ink-200 active:cursor-grabbing",
                lift === i && "opacity-40",
              )}
            >
              {/* In the gap between chips, so it marks a position rather than
                  a chip. Absolute, so nothing reflows mid-drag. */}
              {gap === i && <DropBar className="-left-1" />}
              {gap === link.members.length && i === link.members.length - 1 && (
                <DropBar className="-right-1" />
              )}
              {numberOf(id)}
              <button
                type="button"
                aria-label={t("links.moveEarlier", { number: numberOf(id) })}
                title={t("links.moveEarlier", { number: numberOf(id) })}
                disabled={i === 0}
                onClick={() => onMove(i, i - 1)}
                className="px-0.5 text-ink-400 enabled:hover:text-accent disabled:opacity-45"
              >
                <ChevronLeft size={11} />
              </button>
              <button
                type="button"
                aria-label={t("links.moveLater", { number: numberOf(id) })}
                title={t("links.moveLater", { number: numberOf(id) })}
                disabled={i === link.members.length - 1}
                onClick={() => onMove(i, i + 1)}
                className="px-0.5 text-ink-400 enabled:hover:text-accent disabled:opacity-45"
              >
                <ChevronRight size={11} />
              </button>
              {/* Refused at two, where the link would have no edge left to
                  draw. Deleting the link is its own button below. */}
              <button
                type="button"
                aria-label={t("links.removeMember", { number: numberOf(id) })}
                title={t(
                  link.members.length > MIN_MEMBERS
                    ? "links.removeMember.title"
                    : "links.removeMember.min",
                )}
                disabled={link.members.length <= MIN_MEMBERS}
                onClick={() => onRemoveMember(id)}
                className="pr-1 text-ink-400 enabled:hover:text-red-400 disabled:opacity-45"
              >
                <X size={11} />
              </button>
            </span>
          ))}
        </div>

        {/* Same gesture that made the link in the first place: pick players on
            the board, then say where they go. */}
        {addable && onAdd && (
          <button
            type="button"
            disabled={addable.length === 0 || link.members.length >= MAX_MEMBERS}
            onClick={() => onAdd(addable)}
            title={t("links.addSelected.title")}
            className="mt-1.5 flex w-full items-center justify-center gap-1 rounded border border-ink-600 bg-ink-800 px-1.5 py-1 text-[11px] text-ink-200 transition enabled:hover:border-accent enabled:hover:text-white disabled:opacity-45"
          >
            <Plus size={11} />
            {addable.length > 0
              ? t("links.addSelected", { n: addable.length })
              : t("links.addSelected.none")}
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={onDelete}
        className="flex items-center justify-center gap-1 rounded border border-ink-600 px-1.5 py-1 text-[11px] text-ink-400 transition hover:border-red-500/60 hover:text-red-400"
      >
        <Trash2 size={11} /> {t("links.delete")}
      </button>
    </div>
  );
}

/**
 * A link picked on the board, in the Selection card: its four switches, then the same editor
 * the list opens. `onPlayers` hands the card back to the players the link joins.
 */
export function LinkCard({
  doc,
  linkId,
  onDocChange,
  sceneIndex,
  onPlayers,
}: {
  doc: BoardDoc;
  linkId: string;
  onDocChange: Change<BoardDoc>;
  sceneIndex: number;
  onPlayers: () => void;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const link = doc.links.find((l) => l.id === linkId);
  if (!link) return null;
  const numberOf = (id: string) => {
    const player = doc.teams.flatMap((team) => team.players).find((p) => p.id === id);
    return player ? shirtOf(player) : "?";
  };
  const onChange = (patch: Partial<Omit<Link, "id">>, merge?: string) =>
    onDocChange(updateLink(doc, link.id, patch), merge);
  const lit = isHighlighted(doc.scenes[sceneIndex], link.id);
  const switches: { label: string; on: boolean; icon: React.ReactNode; flip: () => void }[] = [
    {
      label: t(link.hidden ? "links.show" : "links.hide"),
      on: !link.hidden,
      icon: link.hidden ? <EyeOff size={13} /> : <Eye size={13} />,
      flip: () => onChange({ hidden: !link.hidden }),
    },
    {
      label: t(link.showDistances ? "links.hideDistances" : "links.showDistances"),
      on: !!link.showDistances,
      icon: <Ruler size={13} />,
      flip: () => onChange({ showDistances: !link.showDistances }),
    },
    {
      label: t(lit ? "links.unhighlight" : "links.highlight"),
      on: lit,
      icon: <Sparkles size={13} />,
      flip: () => onDocChange(setHighlight(doc, sceneIndex, [link.id], lit ? null : linkColor(doc, link))),
    },
    {
      label: t(link.lit ? "links.letDim" : "links.keepLit"),
      on: !!link.lit,
      icon: <Sun size={13} />,
      flip: () => onChange({ lit: link.lit ? undefined : true }),
    },
  ];

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <Link2 size={14} className="shrink-0" style={{ color: linkColor(doc, link) }} />
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-white">{link.name}</span>
        <button
          type="button"
          onClick={onPlayers}
          className="shrink-0 rounded px-1.5 py-0.5 text-[10px] text-ink-300 transition hover:bg-white/[0.06] hover:text-white"
        >
          {t("links.card.players", { n: link.members.length })}
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {switches.map(({ label, on, icon, flip }) => (
          <button
            key={label}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={on}
            onClick={flip}
            className={cn(
              "flex h-8 items-center justify-center rounded-lg border transition",
              on
                ? "border-accent/70 bg-accent/15 text-white"
                : "border-ink-600 text-ink-300 hover:border-ink-400 hover:text-white",
            )}
          >
            {icon}
          </button>
        ))}
      </div>
      <LinkEditor
        doc={doc}
        link={link}
        numberOf={numberOf}
        onChange={onChange}
        onMove={(from, to) => onDocChange(moveMember(doc, link.id, from, to))}
        onRemoveMember={(id) => onDocChange(removeMember(doc, link.id, id))}
        onDelete={() => onDocChange(deleteLink(doc, link.id))}
        i18n={i18n}
      />
    </div>
  );
}

/** The members wrap horizontally, so their drop marker stands on end. */
function DropBar({ className }: { className: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-y-0 w-0.5 rounded-full bg-accent",
        className,
      )}
    />
  );
}

function DropLine({ className }: { className: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute inset-x-0 h-0.5 rounded-full bg-accent",
        className,
      )}
    />
  );
}

function Tiny({
  label,
  active,
  onClick,
  children,
  folds,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  /** Off, it steps aside until the row is pointed at or focused, and the name gets the room. */
  folds?: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      title={label}
      onClick={onClick}
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded transition",
        active ? "bg-accent/15 text-white ring-1 ring-inset ring-accent/70" : "text-ink-400 hover:text-ink-200",
        folds && !active && "hidden group-hover:flex group-focus-within:flex",
      )}
    >
      {children}
    </button>
  );
}

/** Adjoining buttons, one of which is on. */
function Segmented<T extends string>({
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
