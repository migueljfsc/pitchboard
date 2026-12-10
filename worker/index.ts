/**
 * Pitchboard Worker — the API surface. The SPA itself is served by the static-asset
 * layer ahead of this script (see `run_worker_first` in wrangler.jsonc), so a page load
 * never reaches here and never counts against the free tier's request budget.
 *
 * `Env` is ambient: worker-configuration.d.ts is generated from wrangler.jsonc by the
 * `types` script that typecheck and build both run first, and worker/secrets.d.ts merges in
 * the secrets wrangler.jsonc cannot hold. Adding a binding to wrangler.jsonc is therefore the
 * only place a binding is declared; there is no hand-written mirror to drift from it.
 */

import {
  authorizeUrl,
  clearedOauthCookie,
  exchangeCode,
  newOauthChallenge,
  oauthCookie,
  OAUTH_COOKIE,
  NEXT_COOKIE,
  clearedNextCookie,
  nextCookie,
  parseOauthCookie,
  safeNext,
  timingSafeEqual,
} from "./lib/google";
import {
  copyBoard,
  createBoard,
  createProject,
  deleteBoard,
  deleteBoards,
  deleteProject,
  getBoard,
  listAllBoards,
  listBoards,
  listDeletedBoards,
  listProjects,
  moveBoard,
  purgeDeletedBoards,
  restoreDeletedBoards,
  moveBoards,
  updateProject,
  updateBoard,
  type Ctx,
} from "./lib/boards";
import {
  createPreset,
  deletePreset,
  listPresets,
  savePreset,
} from "./lib/presets";
import { deleteAccount } from "./lib/account";
import { adminDeleteUser, adminRestoreBoards, adminStats, adminUser, isAdmin } from "./lib/admin";
import { countUsage } from "./lib/usage";
import { createFormation, deleteFormation, listFormations, saveFormation } from "./lib/formations";
import { sweep } from "./lib/cleanup";
import { fail, json, secured } from "./lib/http";
import {
  publishBoard,
  publishProject,
  readPlaybook,
  readShare,
  sharePage,
  unpublishBoard,
  unpublishProject,
} from "./lib/shares";
import { SLUG_LENGTH } from "./lib/limits";
import {
  clearedSessionCookie,
  createSession,
  destroySession,
  readCookie,
  resolveSession,
  sessionCookie,
  SESSION_TTL_S,
} from "./lib/session";
import { userForGoogleIdentity } from "./lib/users";
import { login, register, requestReset, resetPassword, verifyEmail, type AuthCtx } from "./lib/auth";

/**
 * Sign-in ends in a browser navigation, not a fetch, so a failure has to be something a page
 * can render rather than a status code nobody sees. The reason rides in the query string;
 * the SPA reads it and the hash — which carries shared boards (D33) — is left alone.
 */
function backToApp(origin: string, error?: string): Response {
  const url = error ? `${origin}/app?auth_error=${encodeURIComponent(error)}` : `${origin}/app`;
  const headers = new Headers({ location: url, "cache-control": "no-store" });
  headers.append("set-cookie", clearedOauthCookie());
  headers.append("set-cookie", clearedNextCookie());
  return new Response(null, { status: 302, headers });
}

/** Every response leaves with the security headers, whichever route made it. */
export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    return secured(await app.fetch(request, env, ctx));
  },

  /** The daily sweep of expired rows (`triggers.crons` in wrangler.jsonc). */
  async scheduled(_controller: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(sweep(env, Math.floor(Date.now() / 1000)));
  },
};

const app = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (!url.pathname.startsWith("/api/")) {
      // A published board's page, named after the board (run_worker_first sends /share/* here).
      const share = SHARE_PAGE.exec(url.pathname);
      if (share && request.method === "GET") return sharePage(request, env, share[1]);
      // Otherwise only reachable if the asset layer defers to the script; this is a backstop
      // rather than a route table.
      return env.ASSETS.fetch(request);
    }

    // One clock reading per request, passed down. Sessions are compared against it in
    // several places and a function that read the time twice could expire a session
    // between the check and the renewal.
    const now = Math.floor(Date.now() / 1000);
    const route = `${request.method} ${url.pathname}`;

    switch (route) {
      case "GET /api/me": {
        const user = await resolveSession(env, request, now);
        // `admin` tells the account menu to offer the way to /admin, and tells only the admin.
        return user
          ? json({ user: { ...user, admin: isAdmin(user, env.ADMIN_EMAILS) } })
          : fail("unauthorized", 401);
      }

      // Erasure (D110). Everything the account owns goes in one transaction, and the cookie
      // is cleared on the same response.
      case "DELETE /api/me": {
        const user = await resolveSession(env, request, now);
        return user ? deleteAccount(env, request, user) : fail("unauthorized", 401);
      }

      // Idempotent, and never reports whether there was anything to sign out of: the
      // cookie is cleared either way, so a stale tab cannot learn anything by asking.
      case "POST /api/auth/logout": {
        await destroySession(env, request);
        return json({ ok: true }, 200, { "set-cookie": clearedSessionCookie() });
      }

      // Anonymous usage counters (D119): no session, a fixed list of events, capped rows.
      case "POST /api/usage":
        return countUsage(env, request, now);

      // Email and password (D109). Each answers JSON and sets the session cookie itself.
      case "POST /api/auth/register":
        return register(authCtx(env, request, ctx, url, now));
      case "POST /api/auth/verify":
        return verifyEmail(authCtx(env, request, ctx, url, now));
      case "POST /api/auth/login":
        return login(authCtx(env, request, ctx, url, now));
      case "POST /api/auth/reset/request":
        return requestReset(authCtx(env, request, ctx, url, now));
      case "POST /api/auth/reset":
        return resetPassword(authCtx(env, request, ctx, url, now));

      case "GET /api/auth/google/start": {
        const { state, verifier } = newOauthChallenge();
        // Where the user was when they clicked sign in — a deep link to a saved board has to
        // survive the round trip through Google, or signing in to open a board drops you on a
        // blank one instead.
        const next = safeNext(url.searchParams.get("next"));
        const headers = new Headers({
          location: await authorizeUrl(env.GOOGLE_CLIENT_ID, url.origin, state, verifier),
          "cache-control": "no-store",
        });
        headers.append("set-cookie", oauthCookie(state, verifier));
        headers.append("set-cookie", nextCookie(next));
        return new Response(null, { status: 302, headers });
      }

      case "GET /api/auth/google/callback": {
        // Google reports a declined consent screen here rather than by failing the redirect.
        const denied = url.searchParams.get("error");
        if (denied) return backToApp(url.origin, denied);

        const code = url.searchParams.get("code");
        const state = url.searchParams.get("state");
        const challenge = parseOauthCookie(readCookie(request.headers.get("cookie"), OAUTH_COOKIE));

        // The state check is the CSRF defence: without it, an attacker can complete a
        // sign-in of their own account in someone else's browser and watch what they save.
        if (!code || !state || !challenge || !timingSafeEqual(state, challenge.state)) {
          return backToApp(url.origin, "invalid_state");
        }

        let user;
        try {
          const identity = await exchangeCode(env, code, url.origin, challenge.verifier);
          user = await userForGoogleIdentity(env, identity, now);
        } catch (cause) {
          // The message is one of this module's own codes — never Google's body, which
          // would put an unbounded string into a URL the browser then displays.
          return backToApp(url.origin, cause instanceof Error ? cause.message : "sign_in_failed");
        }

        const { token } = await createSession(env, user.id, now);

        // Two Set-Cookie headers — the session is issued and the OAuth scratch is dropped.
        // Cookies are the one header that must not be folded into a comma-separated value,
        // so this appends rather than building an object literal.
        // `?welcome=1` marks a sign-in that has JUST happened, which the client cannot work
        // out for itself: after the redirect the page loads fresh, and a returning visitor
        // with a thirty-day cookie looks identical to someone who signed in a second ago.
        // It is what lets the offer to save the local board appear once rather than nag.
        //
        // The cookie is re-validated rather than trusted: it is the browser's copy of a value
        // this Worker wrote, and browser storage is not a trusted channel.
        const next = safeNext(
          decodeURIComponent(readCookie(request.headers.get("cookie"), NEXT_COOKIE) ?? ""),
        );
        const separator = next.includes("?") ? "&" : "?";
        const headers = new Headers({
          location: `${url.origin}${next}${separator}welcome=1`,
          "cache-control": "no-store",
        });
        headers.append("set-cookie", sessionCookie(token, SESSION_TTL_S));
        headers.append("set-cookie", clearedOauthCookie());
        headers.append("set-cookie", clearedNextCookie());
        return new Response(null, { status: 302, headers });
      }

      default:
        return (
          (await publicRoute(env, request, url)) ??
          (await adminRoute(env, request, url, now)) ??
          (await dispatch(env, request, url, now))
        );
    }
  },
};

/**
 * Links in emails are built from the origin the request arrived on, like the Google callback,
 * so a link sent from the custom domain comes back to it.
 */
function authCtx(env: Env, request: Request, ctx: ExecutionContext, url: URL, now: number): AuthCtx {
  return { env, request, waitUntil: (promise) => ctx.waitUntil(promise), origin: url.origin, now };
}

/**
 * Everything that needs a signed-in user. Ids are matched by shape, so a malformed one is a
 * 404 before it reaches the database rather than a query that was never going to match.
 */
const ID = "([A-Za-z0-9_-]{22})";
const SLUG = `([2-9bcdfghjkmnpqrstvwxz]{${SLUG_LENGTH}})`;

/**
 * The unauthenticated surface, checked before anything that needs a session. Two reads:
 * a published board, and a published folder's boards. Everything else answers 401 to a
 * stranger.
 */
const SHARE_ROUTE = new RegExp(`^/api/shares/${SLUG}$`);
const PLAYBOOK_ROUTE = new RegExp(`^/api/playbooks/${SLUG}$`);

/** The page a published board is opened at. Mirrors `SHARE_PATH` in `src/share/routes.ts`. */
const SHARE_PAGE = new RegExp(`^/share/${SLUG}$`);

async function publicRoute(env: Env, request: Request, url: URL): Promise<Response | null> {
  if (request.method !== "GET") return null;
  const share = SHARE_ROUTE.exec(url.pathname);
  if (share) return readShare(env, share[1]);
  const playbook = PLAYBOOK_ROUTE.exec(url.pathname);
  if (playbook) return readPlaybook(env, playbook[1]);
  return null;
}

/**
 * The operator's surface (D108). Reads are GETs; the writes are DELETE on a user (D110) and
 * POST to restore that user's deleted boards (D127).
 * Anything under /api/admin/ that is not one of those, not signed in or not an admin answers
 * the same 404, so none of it can be told apart from a
 * path that does not exist. The session is checked only once the path matches.
 */
const ADMIN_STATS = /^\/api\/admin\/stats$/;
const ADMIN_USER = new RegExp(`^/api/admin/users/${ID}$`);
const ADMIN_RESTORE = new RegExp(`^/api/admin/users/${ID}/restore$`);

async function adminRoute(env: Env, request: Request, url: URL, now: number): Promise<Response | null> {
  if (!url.pathname.startsWith("/api/admin/")) return null;
  const userId = ADMIN_USER.exec(url.pathname)?.[1];
  const read = request.method === "GET" && (ADMIN_STATS.test(url.pathname) || userId !== undefined);
  const erase = request.method === "DELETE" && userId !== undefined;
  const restoreFor = request.method === "POST" ? ADMIN_RESTORE.exec(url.pathname)?.[1] : undefined;
  if (!read && !erase && !restoreFor) return fail("not_found", 404);
  if (!isAdmin(await resolveSession(env, request, now), env.ADMIN_EMAILS)) {
    return fail("not_found", 404);
  }
  if (erase) return adminDeleteUser({ env, now }, request, userId);
  if (restoreFor) return adminRestoreBoards({ env, now }, request, restoreFor);
  return userId ? adminUser({ env, now }, userId) : adminStats({ env, now });
}

const ROUTES: Array<{ method: string; pattern: RegExp; handle: (ctx: Ctx, ...p: string[]) => Promise<Response> }> = [
  { method: "GET", pattern: new RegExp(`^/api/projects$`), handle: listProjects },
  { method: "POST", pattern: new RegExp(`^/api/projects$`), handle: createProject },
  { method: "PATCH", pattern: new RegExp(`^/api/projects/${ID}$`), handle: updateProject },
  { method: "DELETE", pattern: new RegExp(`^/api/projects/${ID}$`), handle: deleteProject },
  { method: "GET", pattern: new RegExp(`^/api/projects/${ID}/boards$`), handle: listBoards },
  { method: "POST", pattern: new RegExp(`^/api/projects/${ID}/boards$`), handle: createBoard },
  { method: "GET", pattern: new RegExp(`^/api/boards$`), handle: listAllBoards },
  { method: "PATCH", pattern: new RegExp(`^/api/boards$`), handle: moveBoards },
  { method: "DELETE", pattern: new RegExp(`^/api/boards$`), handle: deleteBoards },
  { method: "GET", pattern: new RegExp(`^/api/boards/${ID}$`), handle: getBoard },
  { method: "PUT", pattern: new RegExp(`^/api/boards/${ID}$`), handle: updateBoard },
  { method: "PATCH", pattern: new RegExp(`^/api/boards/${ID}$`), handle: moveBoard },
  { method: "POST", pattern: new RegExp(`^/api/boards/${ID}/copy$`), handle: copyBoard },
  { method: "DELETE", pattern: new RegExp(`^/api/boards/${ID}$`), handle: deleteBoard },
  { method: "GET", pattern: new RegExp(`^/api/trash$`), handle: listDeletedBoards },
  { method: "POST", pattern: new RegExp(`^/api/trash/restore$`), handle: restoreDeletedBoards },
  { method: "DELETE", pattern: new RegExp(`^/api/trash$`), handle: purgeDeletedBoards },
  { method: "POST", pattern: new RegExp(`^/api/boards/${ID}/publish$`), handle: publishBoard },
  { method: "DELETE", pattern: new RegExp(`^/api/boards/${ID}/publish$`), handle: unpublishBoard },
  { method: "POST", pattern: new RegExp(`^/api/projects/${ID}/publish$`), handle: publishProject },
  { method: "DELETE", pattern: new RegExp(`^/api/projects/${ID}/publish$`), handle: unpublishProject },
  { method: "GET", pattern: new RegExp(`^/api/presets$`), handle: listPresets },
  { method: "POST", pattern: new RegExp(`^/api/presets$`), handle: createPreset },
  { method: "PUT", pattern: new RegExp(`^/api/presets/${ID}$`), handle: savePreset },
  { method: "DELETE", pattern: new RegExp(`^/api/presets/${ID}$`), handle: deletePreset },
  { method: "GET", pattern: new RegExp(`^/api/formations$`), handle: listFormations },
  { method: "POST", pattern: new RegExp(`^/api/formations$`), handle: createFormation },
  { method: "PUT", pattern: new RegExp(`^/api/formations/${ID}$`), handle: saveFormation },
  { method: "DELETE", pattern: new RegExp(`^/api/formations/${ID}$`), handle: deleteFormation },
];

async function dispatch(env: Env, request: Request, url: URL, now: number): Promise<Response> {
  for (const route of ROUTES) {
    const match = route.pattern.exec(url.pathname);
    if (!match || route.method !== request.method) continue;

    // Authenticated last, so an unknown path never costs a session lookup.
    const user = await resolveSession(env, request, now);
    if (!user) return fail("unauthorized", 401);

    return route.handle({ env, request, user, now }, ...match.slice(1));
  }
  return fail("not_found", 404);
}
