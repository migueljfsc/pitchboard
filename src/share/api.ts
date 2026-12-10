/**
 * The API client — the only place in the app that talks to the Worker.
 *
 * SAME ORIGIN, ALWAYS. Every path is relative, so the session cookie rides along without
 * `credentials` ceremony and there is no origin to configure.
 *
 * ERRORS ARE CODES, NOT SENTENCES. The Worker has no locale, so it answers with
 * `{ error: "board_limit_reached" }` and the caller turns that into words through i18n — the
 * same reason the pure engine modules return a `Message` (D38). `ApiError.code` is the key.
 */

/** A board's row, without the document — what a list needs and no more. */
import type { Sport } from "@/board/types";
import { playbookPath, sharePath } from "./routes";
import type { UsageEvent } from "./usage";

export interface BoardSummary {
  id: string;
  name: string;
  version: number;
  share_slug: string | null;
  created_at: number;
  updated_at: number;
}

/** A board's row plus the project it sits in — what the library lists. */
export interface StoredBoardSummary extends BoardSummary {
  project_id: string;
  /** Read from the document by the server, so a list can file boards without them (D114). */
  sport: Sport;
}

export interface StoredBoard extends BoardSummary {
  project_id: string;
  /** The serialised `BoardDoc`. Validated on arrival by the caller, never by the server. */
  doc: string;
}

export interface Project {
  id: string;
  name: string;
  /** The folder this one sits in, or null at the root (D51). */
  parent_id: string | null;
  /** Set on a sport's root only, which cannot be renamed, moved or deleted (D114). */
  sport: Sport | null;
  /** Set while the folder is published as a playbook. */
  share_slug?: string | null;
  created_at: number;
  updated_at: number;
  /** This folder's OWN boards. The subtree total is derived on the client. */
  boards: number;
}

export interface Account {
  id: string;
  email: string;
  displayName: string | null;
  /** In ADMIN_EMAILS; offers the way to /admin (D108). The Worker still checks every call. */
  admin?: boolean;
}

export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly status: number,
    /** Present on a 409 from a board save: the version the server actually holds. */
    readonly version?: number,
  ) {
    super(code);
    this.name = "ApiError";
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      ...init,
      headers: init?.body ? { "content-type": "application/json" } : undefined,
    });
  } catch {
    // A dead network and a dead Worker are the same thing to a caller that has to decide
    // whether to keep the local copy — which it always does.
    throw new ApiError("offline", 0);
  }

  const payload: unknown = await response.json().catch(() => null);
  const body = (payload ?? {}) as Record<string, unknown>;

  if (!response.ok) {
    const code = typeof body.error === "string" ? body.error : "request_failed";
    const version = typeof body.version === "number" ? body.version : undefined;
    throw new ApiError(code, response.status, version);
  }

  return body as T;
}

// --- account ----------------------------------------------------------------------------

/**
 * The signed-in user, or null. A 401 is an answer rather than a failure — being signed out is
 * the normal state, since accounts are optional and the whole app works without one.
 */
export async function fetchAccount(): Promise<Account | null> {
  try {
    const { user } = await call<{ user: Account }>("/me");
    // Coalesced, not returned raw: a 200 with no `user` in it is not this Worker
    // answering. The Vite dev server serves index.html for every unknown path, so in
    // development /api/me is a 200 whose body does not parse — which arrived here as
    // `undefined`, and `undefined !== null` had the whole editor believing it was
    // signed in to an account that cannot be reached.
    return user ?? null;
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 0)) return null;
    throw error;
  }
}

/**
 * A full navigation, not a fetch: the flow ends in a redirect from Google.
 *
 * The current path goes with it, so signing in to open a deep link to a saved board comes
 * back to that board rather than to a blank one. The Worker validates it — a path it wrote is
 * still the browser's copy of it by the time it returns.
 */
export function startGoogleSignIn(): void {
  const next = `${window.location.pathname}${window.location.search}`;
  window.location.href = `/api/auth/google/start?next=${encodeURIComponent(next)}`;
}

export async function signOut(): Promise<void> {
  await call("/auth/logout", { method: "POST" });
}

/**
 * Deletes the account and everything it owns, irreversibly (D110). `confirm` is the address
 * the coach typed; the Worker refuses unless it matches the account's own.
 */
export async function deleteAccount(confirm: string): Promise<void> {
  await call("/me", { method: "DELETE", body: JSON.stringify({ confirm }) });
}

/**
 * Email and password (D109). `key` is `deriveKey`'s output — the password itself never leaves
 * the browser. `lang` picks the language of the email the Worker sends, since it has none.
 *
 * Register and requestReset resolve the same whether or not the address has an account; that
 * is the Worker refusing to say, not this client failing to ask.
 */
export async function registerWithPassword(
  email: string,
  key: string,
  turnstile: string,
  lang: string,
): Promise<void> {
  await call("/auth/register", {
    method: "POST",
    body: JSON.stringify({ email, key, turnstile, lang }),
  });
}

export async function verifyEmail(token: string): Promise<void> {
  await call("/auth/verify", { method: "POST", body: JSON.stringify({ token }) });
}

export async function signInWithPassword(email: string, key: string): Promise<void> {
  await call("/auth/login", { method: "POST", body: JSON.stringify({ email, key }) });
}

export async function requestPasswordReset(
  email: string,
  turnstile: string,
  lang: string,
): Promise<void> {
  await call("/auth/reset/request", {
    method: "POST",
    body: JSON.stringify({ email, turnstile, lang }),
  });
}

export async function resetPassword(token: string, email: string, key: string): Promise<void> {
  await call("/auth/reset", { method: "POST", body: JSON.stringify({ token, email, key }) });
}

// --- projects ---------------------------------------------------------------------------

export async function listProjects(): Promise<Project[]> {
  const { projects } = await call<{ projects: Project[] }>("/projects");
  return projects;
}

export async function createProject(name: string, parentId?: string | null): Promise<Project> {
  const { project } = await call<{ project: Project }>("/projects", {
    method: "POST",
    body: JSON.stringify({ name, parent_id: parentId ?? null }),
  });
  return project;
}

/**
 * Re-file a folder. `null` puts it back at the root.
 *
 * `parent_id` is sent always, because the Worker reads it by PRESENCE: leaving it out means
 * "leave this folder where it is", which is a different request from "move it to the root".
 */
export async function moveProject(id: string, parentId: string | null): Promise<void> {
  await call(`/projects/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ parent_id: parentId }),
  });
}

export async function deleteProject(id: string): Promise<void> {
  await call(`/projects/${id}`, { method: "DELETE" });
}

// --- boards -----------------------------------------------------------------------------

/**
 * Every board on the account, metadata only.
 *
 * One request for the whole library rather than one per project. The list is capped at 200
 * rows by the Worker's own limit, and holding it whole is what lets the view search across
 * projects and show a move the moment it lands, without a per-folder cache to keep in step.
 */
export async function listAllBoards(): Promise<StoredBoardSummary[]> {
  const { boards } = await call<{ boards: StoredBoardSummary[] }>("/boards");
  return boards;
}

export async function createBoard(
  projectId: string,
  name: string,
  doc: string,
): Promise<BoardSummary> {
  const { board } = await call<{ board: BoardSummary }>(`/projects/${projectId}/boards`, {
    method: "POST",
    body: JSON.stringify({ name, doc }),
  });
  return board;
}

export async function fetchBoard(id: string): Promise<StoredBoard> {
  const { board } = await call<{ board: StoredBoard }>(`/boards/${id}`);
  return board;
}

/**
 * Saves, carrying the version that was read. A 409 means another tab got there first; the
 * `ApiError` holds the server's current version so the caller can decide rather than guess.
 */
export async function saveBoard(
  id: string,
  version: number,
  doc: string,
  name?: string,
): Promise<number> {
  const { board } = await call<{ board: { version: number } }>(`/boards/${id}`, {
    method: "PUT",
    body: JSON.stringify(name === undefined ? { version, doc } : { version, doc, name }),
  });
  return board.version;
}

/**
 * Moving a board between projects. The document is not involved, so neither is its version —
 * this cannot conflict with an edit in flight, and does not bump what the editor holds.
 */
export async function moveBoard(id: string, projectId: string): Promise<void> {
  await call(`/boards/${id}`, { method: "PATCH", body: JSON.stringify({ project_id: projectId }) });
}

/**
 * Duplicating a stored board, into the project it already lives in. The document is copied
 * server-side and never travels; the name comes from here because the Worker has no locale.
 */
export async function copyBoard(id: string, name: string): Promise<BoardSummary> {
  const { board } = await call<{ board: BoardSummary }>(`/boards/${id}/copy`, {
    method: "POST",
    body: JSON.stringify({ name }),
  });
  return board;
}

export async function deleteBoard(id: string): Promise<void> {
  await call(`/boards/${id}`, { method: "DELETE" });
}

/** Moving a selection. One transaction on the server, so it cannot half-happen. */
export async function moveBoards(ids: string[], projectId: string): Promise<number> {
  const { moved } = await call<{ moved: number }>("/boards", {
    method: "PATCH",
    body: JSON.stringify({ ids, project_id: projectId }),
  });
  return moved;
}

/**
 * How long a deleted board can be restored (D127). Mirrors `TRASH_KEEP_DAYS` in
 * `worker/lib/limits.ts`; the Worker's sweep is what enforces it.
 */
export const TRASH_KEEP_DAYS = 30;

/** A board in Recently deleted. `project_id` may name a folder that is gone. */
export interface DeletedBoardSummary {
  id: string;
  name: string;
  project_id: string;
  sport: Sport;
  deleted_at: number;
}

export async function listDeletedBoards(): Promise<DeletedBoardSummary[]> {
  const { boards } = await call<{ boards: DeletedBoardSummary[] }>("/trash");
  return boards;
}

/** Back into the folder each left, or its sport's root where that folder is gone. */
export async function restoreBoards(ids: string[]): Promise<number> {
  const { restored } = await call<{ restored: number }>("/trash/restore", {
    method: "POST",
    body: JSON.stringify({ ids }),
  });
  return restored;
}

/** Out of Recently deleted for good. */
export async function purgeBoards(ids: string[]): Promise<number> {
  const { purged } = await call<{ purged: number }>("/trash", {
    method: "DELETE",
    body: JSON.stringify({ ids }),
  });
  return purged;
}

/** Deleting a selection. The ids ride in the body — a hundred of them do not fit in a URL. */
export async function deleteBoards(ids: string[]): Promise<number> {
  const { deleted } = await call<{ deleted: number }>("/boards", {
    method: "DELETE",
    body: JSON.stringify({ ids }),
  });
  return deleted;
}

// --- squad presets ------------------------------------------------------------------------

/**
 * A saved squad's row. The body is the serialised setup team — validated on arrival by
 * `presets.ts`, never by the server, which is the same division boards follow.
 */
export interface StoredPreset {
  id: string;
  label: string;
  body: string;
  created_at: number;
  updated_at: number;
}

/**
 * The whole library in one request. Presets are small and capped at fifty, so the bodies
 * come back with the list rather than a fetch per squad.
 */
export async function listPresets(): Promise<StoredPreset[]> {
  const { presets } = await call<{ presets: StoredPreset[] }>("/presets");
  return presets;
}

/** The id comes back minted by the server; the one the client held was list-scoped. */
export async function createPreset(label: string, body: string): Promise<StoredPreset> {
  const { preset } = await call<{ preset: StoredPreset }>("/presets", {
    method: "POST",
    body: JSON.stringify({ label, body }),
  });
  return preset;
}

/** A whole update — renaming and re-saving the squad are the same request. */
export async function savePreset(id: string, label: string, body: string): Promise<void> {
  await call(`/presets/${id}`, { method: "PUT", body: JSON.stringify({ label, body }) });
}

export async function deletePreset(id: string): Promise<void> {
  await call(`/presets/${id}`, { method: "DELETE" });
}

// --- hand-drawn formations (D122) ----------------------------------------------------------

export interface StoredFormation {
  id: string;
  name: string;
  body: string;
  created_at: number;
  updated_at: number;
}

export async function listFormations(): Promise<StoredFormation[]> {
  const { formations } = await call<{ formations: StoredFormation[] }>("/formations");
  return formations;
}

export async function createFormation(name: string, body: string): Promise<StoredFormation> {
  const { formation } = await call<{ formation: StoredFormation }>("/formations", {
    method: "POST",
    body: JSON.stringify({ name, body }),
  });
  return formation;
}

/** A whole update — renaming and re-saving a shape are the same request. */
export async function saveFormation(id: string, name: string, body: string): Promise<void> {
  await call(`/formations/${id}`, { method: "PUT", body: JSON.stringify({ name, body }) });
}

export async function deleteFormation(id: string): Promise<void> {
  await call(`/formations/${id}`, { method: "DELETE" });
}

// --- sharing -----------------------------------------------------------------------------

/**
 * Publishing writes a new immutable snapshot and re-aims the board's slug at it, so the link
 * is stable across republishes. An already-published board keeps the slug it has — otherwise
 * republishing would break every link the author has already sent.
 */
export async function publishBoard(id: string): Promise<string> {
  const { slug } = await call<{ slug: string }>(`/boards/${id}/publish`, { method: "POST" });
  return slug;
}

export async function unpublishBoard(id: string): Promise<void> {
  await call(`/boards/${id}/publish`, { method: "DELETE" });
}

/** The one route that answers without a session. Returns only what was published. */
export async function fetchShare(slug: string): Promise<{ name: string; doc: string }> {
  const { share } = await call<{ share: { name: string; doc: string } }>(`/shares/${slug}`);
  return share;
}

/** Where a slug is read back. Absolute, because the point of it is to be sent to someone. */
export const shareUrl = (slug: string): string => `${window.location.origin}${sharePath(slug)}`;

/** Publishes a folder as a playbook; a folder already published keeps its slug. */
export async function publishProject(id: string): Promise<string> {
  const { slug } = await call<{ slug: string }>(`/projects/${id}/publish`, { method: "POST" });
  return slug;
}

export async function unpublishProject(id: string): Promise<void> {
  await call(`/projects/${id}/publish`, { method: "DELETE" });
}

/** A published folder's boards, as stored: each document still to be validated. */
export type PlaybookPayload = {
  name: string;
  boards: { name: string; folder: string | null; doc: string }[];
};

export async function fetchPlaybook(slug: string): Promise<PlaybookPayload> {
  const { playbook } = await call<{ playbook: PlaybookPayload }>(`/playbooks/${slug}`);
  return playbook;
}

export const playbookUrl = (slug: string): string => `${window.location.origin}${playbookPath(slug)}`;

// --- admin (D108) -----------------------------------------------------------------------

/** A user's footprint, as the operator sees it. Counts and dates only — never a document. */
export interface AdminUserSummary {
  id: string;
  email: string;
  display_name: string | null;
  created_at: number;
  last_login_at: number | null;
  last_seen_at: number | null;
  projects: number;
  boards: number;
  published: number;
  presets: number;
  bytes: number;
  last_board_at: number | null;
}

export interface AdminTotals {
  users: number;
  signups_7d: number;
  signups_30d: number;
  active_1d: number;
  active_7d: number;
  active_30d: number;
  projects: number;
  boards: number;
  boards_created_7d: number;
  boards_updated_7d: number;
  published: number;
  presets: number;
  sessions: number;
  bytes: number;
}

/** Per UTC day (`YYYY-MM-DD`), only the days that had any. */
export type AdminDaily = Array<{ day: string; n: number }>;

export interface AdminStats {
  totals: AdminTotals;
  users: AdminUserSummary[];
  series: {
    /** Unix seconds; the window's first instant. */
    since: number;
    days: number;
    signups: AdminDaily;
    boards: AdminDaily;
    /** Accounts created before the window — where the cumulative line starts. */
    usersBefore: number;
  };
  /** How accounts sign in; each account is in exactly one bucket. */
  methods: { google: number; password: number; both: number };
  /** Everybody's use, per UTC day and event, only where there was any (D119). */
  usage: Array<{ day: string; event: UsageEvent; n: number }>;
}

export interface AdminUserDetail {
  user: AdminUserSummary;
  projects: Array<{ id: string; name: string; parent_id: string | null; created_at: number; updated_at: number }>;
  boards: Array<{
    id: string;
    name: string;
    project_id: string;
    share_slug: string | null;
    version: number;
    created_at: number;
    updated_at: number;
    bytes: number;
    /** Null when the stored document is not valid JSON. */
    scenes: number | null;
  }>;
  presets: Array<{ id: string; label: string; created_at: number; updated_at: number }>;
  /** Boards in this account's Recently deleted (D127). */
  deleted: Array<{ id: string; name: string; project_id: string; deleted_at: number; bytes: number }>;
}

/** A 404 for anyone who is not the operator — the route does not admit to existing. */
export async function fetchAdminStats(): Promise<AdminStats> {
  const stats = await call<Partial<AdminStats>>("/admin/stats");
  // Same trap as `fetchAccount`: without the Worker, Vite answers with index.html and a 200.
  if (!stats.totals || !stats.users || !stats.series || !stats.methods) throw new ApiError("offline", 0);
  return stats as AdminStats;
}

/** Erases another account (D110). `confirm` is the address the operator typed. */
export async function adminDeleteUser(id: string, confirm: string): Promise<void> {
  await call(`/admin/users/${id}`, { method: "DELETE", body: JSON.stringify({ confirm }) });
}

export async function fetchAdminUser(id: string): Promise<AdminUserDetail> {
  const detail = await call<Partial<AdminUserDetail>>(`/admin/users/${id}`);
  if (!detail.user || !detail.boards || !detail.projects || !detail.presets) {
    throw new ApiError("offline", 0);
  }
  return { ...detail, deleted: detail.deleted ?? [] } as AdminUserDetail;
}

/** Restores another account's deleted boards (D127). */
export async function adminRestoreBoards(id: string, ids: string[]): Promise<number> {
  const { restored } = await call<{ restored: number }>(`/admin/users/${id}/restore`, {
    method: "POST",
    body: JSON.stringify({ ids }),
  });
  return restored;
}
