/**
 * Editing the squads themselves. Every function returns a new document.
 *
 * Player identity is the `id`; the number and label are presentation, so either
 * can change freely without touching positions, paths or links.
 */

import type { BoardDoc, Player, Scene, Team, Vec2 } from "./types";
import { pruneLinks } from "./links";
import { contrastOn } from "@/lib/color";

/** What a player's token reads: the shirt text if given, otherwise the number. */
export const shirtOf = (player: Player): string => player.shirt ?? String(player.number);

/** The name to show for a player: their label if given, otherwise their shirt. */
export function displayName(doc: BoardDoc, id: string): string {
  for (const team of doc.teams) {
    const p = team.players.find((x) => x.id === id);
    if (p) return p.label.trim() || shirtOf(p);
  }
  return id;
}

/**
 * Which player wears the keeper's kit: the one the team names, or whoever wears 1 (D90).
 * Null where the team has no keeper's kit, or nobody to wear it.
 */
export function keeperOf(team: Team): string | null {
  if (!team.keeper) return null;
  if (team.keeper.player) return team.keeper.player;
  return team.players.find((p) => p.number === 1)?.id ?? null;
}

/**
 * Put a player in his side's keeper kit. A side with no keeper's kit yet is given one that
 * cannot be taken for either side's.
 */
export function setKeeper(doc: BoardDoc, id: string): BoardDoc {
  const index = doc.teams.findIndex((t) => t.players.some((p) => p.id === id));
  if (index < 0) return doc;
  const team = doc.teams[index];
  const kit = team.keeper ?? freeKeeperKit(doc.teams);
  const teams = doc.teams.slice() as [Team, Team];
  teams[index] = { ...team, keeper: { ...kit, player: id } };
  return { ...doc, teams };
}

/** The first keeper's kit no shirt on the board is already wearing. */
export function freeKeeperKit(teams: readonly Team[]): { color: string; textColor: string } {
  const worn = new Set(
    teams.flatMap((t) => [t.color, t.keeper?.color ?? ""]).map((c) => c.toLowerCase()),
  );
  const color = KEEPER_COLORS.find((c) => !worn.has(c)) ?? KEEPER_COLORS[0];
  return { color, textColor: contrastOn(color) };
}

/**
 * The kit colours a keeper is given, in order, from the team picker's palette. No green: a
 * keeper is the player a coach looks for first, and a green shirt is the one the pitch hides.
 */
export const KEEPER_COLORS = ["#f59e0b", "#0891b2", "#7c3aed", "#18181b", "#e11d48"] as const;

/** The team without `id` in its keeper's kit: the kit stays for whoever is named next. */
function dropKeeper(team: Team, id: string): Team {
  if (team.keeper?.player !== id) return team;
  return { ...team, keeper: { color: team.keeper.color, textColor: team.keeper.textColor } };
}

/** Team a player belongs to, or null. */
export function teamOf(doc: BoardDoc, id: string): Team | null {
  return doc.teams.find((t) => t.players.some((p) => p.id === id)) ?? null;
}

function patchPlayer(doc: BoardDoc, id: string, fields: Partial<Omit<Player, "id">>): BoardDoc {
  let touched = false;

  const teams = doc.teams.map((team) => {
    const i = team.players.findIndex((p) => p.id === id);
    if (i < 0) return team;
    const players = team.players.slice();
    const next: Player = { ...players[i], ...fields };
    if (next.shirt === undefined) delete next.shirt;
    players[i] = next;
    touched = true;
    return { ...team, players };
  }) as [Team, Team];

  return touched ? { ...doc, teams } : doc;
}

/** Free text under the token. Trimmed of nothing — people type as they type. */
export function setPlayerLabel(doc: BoardDoc, id: string, label: string): BoardDoc {
  return patchPlayer(doc, id, { label: label.slice(0, 40) });
}

/**
 * The other player in this one's team already wearing `number`, if any.
 *
 * Same team only — the two sides number independently, and a 10 on each is how
 * football works.
 */
export function shirtClash(doc: BoardDoc, id: string, number: number): Player | null {
  return teamOf(doc, id)?.players.find((p) => p.id !== id && p.number === number) ?? null;
}

/**
 * Shirt number, clamped to the range the schema accepts.
 *
 * A number already worn in the same team is refused outright rather than
 * clamped to something else: the caller asked for a specific shirt, and quietly
 * granting a different one is worse than not moving. Anywhere a build derives an
 * id from the number, two players on one shirt would also collide on the id.
 */
export function setPlayerNumber(doc: BoardDoc, id: string, number: number): BoardDoc {
  if (!Number.isFinite(number)) return doc;
  const wanted = Math.max(0, Math.min(99, Math.round(number)));
  if (shirtClash(doc, id, wanted)) return doc;
  return patchPlayer(doc, id, { number: wanted, shirt: undefined });
}

/**
 * Give `id` the shirt `number` a teammate already wears, and that teammate `vacated` — the
 * number `id` wore before the edit began. Refused when `vacated` is worn by anyone else, or
 * when nobody wears `number` (that is a plain renumber). The teammate keeps any shirt text, and
 * a keeper's kit stays on the player wearing it rather than following the 1.
 */
export function swapShirt(doc: BoardDoc, id: string, number: number, vacated: number): BoardDoc {
  const other = shirtClash(doc, id, number);
  if (!other || shirtClash(doc, id, vacated)) return doc;
  const team = teamOf(doc, id)!;
  const keeper = keeperOf(team);
  let next = patchPlayer(doc, other.id, { number: vacated });
  next = patchPlayer(next, id, { number, shirt: undefined });
  if (keeper && team.keeper && !team.keeper.player && (keeper === id || keeper === other.id)) {
    next = setKeeper(next, keeper);
  }
  return next;
}

/** A whole number the schema accepts as a shirt number, or null. */
export function asShirtNumber(text: string): number | null {
  const n = Number(text);
  return text.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 99 ? n : null;
}

/**
 * Text that is not a shirt at all: digits past 99, which read as a number on the token
 * while the player wears another underneath.
 */
export function isBadShirt(text: string): boolean {
  return /^\s*\d+\s*$/.test(text) && asShirtNumber(text) === null;
}

/**
 * What the token reads. A whole number from 0 to 99 is a renumber, and clears any shirt text;
 * anything else but digits is shown in place of the number, which stays underneath. Two
 * players may share a shirt text — only numbers clash.
 */
export function setPlayerShirt(doc: BoardDoc, id: string, text: string): BoardDoc {
  const number = asShirtNumber(text);
  if (number !== null) return setPlayerNumber(doc, id, number);
  if (isBadShirt(text)) return doc;
  const shirt = text.trim().slice(0, MAX_SHIRT);
  return shirt ? patchPlayer(doc, id, { shirt }) : doc;
}

// ---------------------------------------------------------------- squad size

/** Matches the schema's cap. */
export const MAX_SQUAD = 30;
/** The longest a player's label may be. */
export const MAX_LABEL = 40;
/** The longest a player's shirt text may be. */
export const MAX_SHIRT = 3;
/** The longest a team's name may be. */
export const MAX_TEAM_NAME = 60;

const allIds = (doc: BoardDoc): Set<string> =>
  new Set(doc.teams.flatMap((t) => t.players.map((p) => p.id)));

/** Lowest shirt number not already worn in this team. */
function freshNumber(team: Team): number {
  const worn = new Set(team.players.map((p) => p.number));
  for (let n = 1; n <= 99; n++) if (!worn.has(n)) return n;
  return 99;
}

/**
 * Ids are independent of shirt numbers, which can be edited freely, so this
 * checks every id in the document rather than deriving one from the number.
 */
function freshId(doc: BoardDoc, teamId: string): string {
  const taken = allIds(doc);
  for (let n = 1; ; n++) {
    const id = `${teamId}-${n}`;
    if (!taken.has(id)) return id;
  }
}

/**
 * Somewhere to stand that is not on top of anybody.
 *
 * Walks up the touchline nearest the team's own goal until it finds a gap. Falls
 * back to the first candidate if the whole line is busy, which only happens on a
 * board far more crowded than eleven a side.
 */
function freeSpot(doc: BoardDoc, teamIndex: 0 | 1): Vec2 {
  const scene = doc.scenes[0];
  const x = teamIndex === 0 ? 6 : doc.pitch.length - 6;
  const occupied = Object.values(scene.positions);

  for (let y = 5; y <= doc.pitch.width - 5; y += 3.5) {
    const clear = occupied.every((p) => Math.hypot(p.x - x, p.y - y) > 3);
    if (clear) return { x, y };
  }
  return { x, y: doc.pitch.width / 2 };
}

/**
 * Add a player to a team.
 *
 * A position goes into EVERY scene, not just the current one — the schema
 * requires it, and a player missing from a later scene would vanish mid-animation.
 */
/**
 * Move a player to the other side, keeping everything he did.
 *
 * What a coach does when the kit split got a player wrong -- a white shirt drawn red. He keeps
 * his id, so his positions, runs, timings and the ball stay his; only the side changes. A link
 * is a unit of one side, so he leaves any he was in. On a board from video it is also a label:
 * this track wears the other kit (D88).
 */
export function switchSide(doc: BoardDoc, id: string): BoardDoc {
  const from = doc.teams.findIndex((t) => t.players.some((p) => p.id === id));
  if (from < 0) return doc;
  const player = doc.teams[from].players.find((p) => p.id === id)!;
  const teams = doc.teams.map((team, i) => ({
    ...dropKeeper(team, id),
    players: i === from ? team.players.filter((p) => p.id !== id) : [...team.players, player],
  })) as [Team, Team];
  const links = doc.links
    .map((link) => ({ ...link, members: link.members.filter((m) => m !== id) }))
    .filter((link) => link.members.length >= 2);
  return pruneLinks({ ...doc, teams, links });
}

export function addPlayer(doc: BoardDoc, teamIndex: 0 | 1): BoardDoc {
  const team = doc.teams[teamIndex];
  if (team.players.length >= MAX_SQUAD) return doc;

  const player: Player = {
    id: freshId(doc, team.id),
    number: freshNumber(team),
    label: "",
  };
  const at = freeSpot(doc, teamIndex);

  const teams = doc.teams.slice() as [Team, Team];
  teams[teamIndex] = { ...team, players: [...team.players, player] };

  return {
    ...doc,
    teams,
    scenes: doc.scenes.map((scene) => ({
      ...scene,
      positions: { ...scene.positions, [player.id]: { ...at } },
    })),
  };
}

/**
 * Remove a player, and every trace of them.
 *
 * Positions, runs, travel overrides and waits go from all scenes; links lose them and
 * are dropped if fewer than two members remain. A scene where they were carrying
 * the ball gets it back as a loose one, where they were standing.
 */
export function removePlayer(doc: BoardDoc, id: string): BoardDoc {
  if (!allIds(doc).has(id)) return doc;

  const teams = doc.teams.map((team) => ({
    ...dropKeeper(team, id),
    players: team.players.filter((p) => p.id !== id),
  })) as [Team, Team];

  const scenes = doc.scenes.map((scene): Scene => {
    const positions = { ...scene.positions };
    const dropped = positions[id];
    delete positions[id];

    const paths = { ...scene.paths };
    delete paths[id];

    const next: Scene = { ...scene, positions, paths };

    if (scene.travel) {
      const travel = { ...scene.travel };
      delete travel[id];
      if (Object.keys(travel).length === 0) delete next.travel;
      else next.travel = travel;
    }

    if (scene.delay) {
      const delay = { ...scene.delay };
      delete delay[id];
      if (Object.keys(delay).length === 0) delete next.delay;
      else next.delay = delay;
    }

    if (scene.unseen?.includes(id)) {
      const unseen = scene.unseen.filter((u) => u !== id);
      if (unseen.length === 0) delete next.unseen;
      else next.unseen = unseen;
    }

    if (scene.highlight) {
      const highlight = { ...scene.highlight };
      delete highlight[id];
      if (Object.keys(highlight).length === 0) delete next.highlight;
      else next.highlight = highlight;
    }

    if (scene.run) {
      const run = { ...scene.run };
      delete run[id];
      if (Object.keys(run).length === 0) delete next.run;
      else next.run = run;
    }

    if (scene.carrier === id) {
      next.carrier = null;
      // The ball drops where they stood. With no position to drop it at, the
      // scene simply has no ball — the board is allowed to be without one (D44).
      if (dropped) next.ballPos = dropped;
      else delete next.ballPos;
    }

    return next;
  });

  return pruneLinks({ ...doc, teams, scenes });
}
