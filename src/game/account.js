/*
  Online plan 31.3: the player's account on the client (sign-in screen: src/ui/AccountPanel.jsx).

  Talks to the World's JSON API (worker/world.js, docs/handoff/online.md): POST /api/signup, /api/signin,
  /api/signout, /api/recover, /api/me on the same origin. Keeps only the session token and the username in
  localStorage `dd_session` ({ token, name }); a password is never stored, kept in a variable or logged here.

  account (read it anywhere in the game):
    state  "loading" (checking a saved session) | "none" (no session, pick on the sign-in screen) |
           "signed" (signed in) | "guest" (chose guest play) | "offline" (API unreachable: guest play)
    name   the username when signed in (it is also the in-game player name), else null
    guest  true unless signed in (guest play is exactly the old game: everything free, cheats, local saves)
    admin  the server's admin flag (set by hand in the database only)
  Guest play never waits for the API and makes no API call once chosen; an unreachable or slow API (npm run dev
  with no worker, the headless checks, an outage) falls back to guest play.
*/
export const SESSION_KEY = "dd_session";
const TIMEOUT_MS = 6000;
export const OFFLINE_MSG = "Sign-in is offline right now. You can play as guest.";

export const account = { state: "loading", name: null, guest: true, admin: false };

// the outside world, swappable for the headless check (scripts/check-signin.mjs)
const env = {
  fetch: (...a) => globalThis.fetch(...a),
  storage: () => { try { return globalThis.localStorage || null; } catch (e) { return null; } },
  base: "",
};
export function configure(o = {}) {
  if (o.fetch) env.fetch = o.fetch;
  if (o.storage !== undefined) { const s = o.storage; env.storage = () => s; }
  if (o.base !== undefined) env.base = o.base;
}

const subs = new Set();
// onAccount(fn): fn(copy of account) on every change; returns the unsubscribe
export function onAccount(fn) { subs.add(fn); return () => subs.delete(fn); }
function set(next) {
  Object.assign(account, next);
  account.guest = account.state !== "signed";
  if (account.guest) { account.name = null; account.admin = false; }
  const copy = { ...account };
  for (const fn of subs) { try { fn(copy); } catch (e) { /* a listener's problem stays its own */ } }
}

function readStore() {
  try {
    const v = JSON.parse(env.storage()?.getItem(SESSION_KEY) || "null");
    return v && typeof v.token === "string" ? { token: v.token, name: typeof v.name === "string" ? v.name : "" } : null;
  } catch (e) { return null; }
}
function writeStore(token, name) { try { env.storage()?.setItem(SESSION_KEY, JSON.stringify({ token, name })); } catch (e) { /* no storage */ } }
function clearStore() { try { env.storage()?.removeItem(SESSION_KEY); } catch (e) { /* no storage */ } }

let guestChosen = false;   // after "Play as guest" nothing more goes to the API until the player asks to sign in

// one POST; resolves { ok, ...answer } or { ok: false, offline: true } when the API can't be reached
async function post(path, body) {
  let timer;
  try {
    const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const req = env.fetch(env.base + path, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body || {}),
      signal: ctl ? ctl.signal : undefined, credentials: "same-origin",
    });
    const late = new Promise((_, no) => { timer = setTimeout(() => { if (ctl) ctl.abort(); no(new Error("timeout")); }, TIMEOUT_MS); });
    const res = await Promise.race([req, late]);
    const text = await res.text();
    let j = null;
    try { j = JSON.parse(text); } catch (e) { /* the dev server's page, an outage page */ }
    if (!j || typeof j !== "object" || typeof j.ok !== "boolean") return { ok: false, offline: true, error: OFFLINE_MSG };
    return j;
  } catch (e) {
    return { ok: false, offline: true, error: OFFLINE_MSG };
  } finally { clearTimeout(timer); }
}

// on load: a saved session goes straight in (no sign-in screen); a dead token is cleared; no API means guest play
export async function loadSession() {
  guestChosen = false;
  set({ state: "loading" });
  const saved = readStore();
  const r = await post("/api/me", saved ? { token: saved.token } : {});
  if (guestChosen) return { ...account };   // the player already picked guest while we waited
  if (r.offline) { set({ state: "offline" }); return { ...account }; }   // a saved token is kept for next time
  if (saved && r.ok && typeof r.name === "string") {
    writeStore(saved.token, r.name);
    set({ state: "signed", name: r.name, admin: !!r.admin });
  } else {
    if (saved) clearStore();
    set({ state: "none" });
  }
  return { ...account };
}

// the three forms on the sign-in screen; each resolves { ok, error?, recovery?, locked?, offline? }
async function finish(r) {
  if (!r.ok) return { ok: false, error: r.error || "Something went wrong. Try again.", locked: r.locked || 0, offline: !!r.offline };
  if (typeof r.token !== "string" || typeof r.name !== "string") return { ok: false, error: "Something went wrong. Try again." };
  writeStore(r.token, r.name);
  set({ state: "signed", name: r.name, admin: false });
  return { ok: true, name: r.name, recovery: r.recovery || null };
}
export async function signUp(name, password) { guestChosen = false; return finish(await post("/api/signup", { name: String(name || "").trim(), password })); }
export async function signIn(name, password) { guestChosen = false; return finish(await post("/api/signin", { name: String(name || "").trim(), password })); }
export async function recover(name, code, password) { guestChosen = false; return finish(await post("/api/recover", { name: String(name || "").trim(), code, password })); }

// sign out: the server forgets the token, this browser forgets it too, back to the sign-in screen
// 31.4: work to finish while the session still exists (the last save); each hook gets up to 3 s
const beforeOut = new Set();
export function beforeSignOut(fn) { beforeOut.add(fn); return () => beforeOut.delete(fn); }
export async function signOut() {
  if (account.state === "signed") for (const fn of beforeOut) { try { await Promise.race([fn(), new Promise((r) => setTimeout(r, 3000))]); } catch (e) { /* signing out goes on */ } }
  const saved = readStore();
  clearStore();
  set({ state: "none" });
  if (saved) await post("/api/signout", { token: saved.token });
  return { ok: true };
}

// "Play as guest": today's game, nothing sent to the account API afterwards
export function playAsGuest() {
  guestChosen = true;
  set({ state: "guest" });
  return { ...account };
}
// back to the sign-in screen from guest play (the player asked)
export function showSignIn() { guestChosen = false; set({ state: "none" }); }

// the in-game player name: a signed-in username is the name (React shell: DriftDistrict.jsx playerName); guests keep theirs
export function nameFor(a, current) { return a && a.state === "signed" && a.name ? a.name : current; }

// the session token for later parts (31.4 saves); null for guests
export function sessionToken() { return account.state === "signed" ? (readStore()?.token || null) : null; }
