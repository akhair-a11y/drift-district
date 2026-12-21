// Online plan 31.3 gate: the sign-in screen and the session on the client (src/game/account.js, src/ui/AccountPanel.jsx).
// Runs the client against the real worker and World in Node (scripts/worker-harness.mjs) through an injected fetch,
// with a fake localStorage. Covers: create account stores only { token, name } (no password anywhere in storage or
// the console); a fresh page with the token is signed in through /api/me; a dead token is cleared; sign out clears it
// and the server refuses the old token; wrong password and lockout messages pass through; recovery; guest play makes
// no API calls; an unreachable, broken or hanging API falls back to guest play without throwing; the username becomes
// the player name; the panel renders the guest button, the password-reuse note and the right input types.
// Exit code 1 on any failure.   npm run check:signin
import { readFileSync } from "node:fs";
import { makeWorld } from "./worker-harness.mjs";

let fails = 0;
const fail = (m) => { fails++; console.log("FAIL " + m); };
const ok = (m) => console.log("ok   " + m);
const check = (cond, good, bad) => (cond ? ok(good) : fail(bad));

const W = await makeWorld();
let calls = [];
const worldFetch = async (url, init) => {
  const path = new URL(url, "https://dd.test").pathname;
  const body = init && init.body ? JSON.parse(init.body) : undefined;
  calls.push(path);
  const r = await W.raw(path, body);
  return { status: r.status, text: async () => r.text };
};
const makeStore = () => {
  const m = new Map(), writes = [];
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); writes.push(String(v)); }, removeItem: (k) => m.delete(k), m, writes };
};
let n = 0;
// a fresh copy of the module = a new page load
const page = async (storage, fetch = worldFetch) => {
  const A = await import(`../src/game/account.js?page=${++n}`);
  A.configure({ fetch, storage });
  return A;
};
// watch the console: nothing the client logs may hold a password
const logged = [];
for (const k of ["log", "warn", "error", "info", "debug"]) { const o = console[k]; console[k] = (...a) => { logged.push(a.map(String).join(" ")); o(...a); }; }

const PW = "correct-horse-77", PW2 = "battery-staple-88";

/* 1. no session: the sign-in screen */
const store = makeStore();
let A = await page(store);
let a = await A.loadSession();
check(a.state === "none" && a.guest, "no saved session: the sign-in screen shows (state none, guest until signed in)", `no saved session gave ${JSON.stringify(a)}`);

/* 2. create account */
const seen = [];
A.onAccount((x) => seen.push(x));
let r = await A.signUp("RoadKid_7", PW);
check(r.ok && /^[A-Z2-9]{4}(-[A-Z2-9]{4}){3}$/.test(r.recovery || ""), "create account works and hands back the recovery code once", `create account: ${JSON.stringify(r)}`);
const firstCode = r.recovery;
const saved = JSON.parse(store.getItem(A.SESSION_KEY) || "null");
check(saved && Object.keys(saved).sort().join() === "name,token" && /^[0-9a-f]{64}$/.test(saved.token) && saved.name === "RoadKid_7",
  "storage holds only { token, name }", `storage holds ${store.getItem(A.SESSION_KEY)}`);
const leak = [...store.writes, ...store.m.values()].some((v) => v.includes(PW) || (firstCode && v.includes(firstCode)));
check(!leak, "no password or recovery code anywhere in localStorage", "a password or recovery code went into localStorage");
check(A.account.state === "signed" && A.account.name === "RoadKid_7" && !A.account.guest, "the game sees the account (account.name, account.guest false)", `account after sign-up: ${JSON.stringify(A.account)}`);
check(A.nameFor(seen[seen.length - 1], "Player42") === "RoadKid_7" && A.nameFor({ state: "guest" }, "Player42") === "Player42",
  "the username becomes the player name; guests keep theirs", "the player name doesn't follow the account");
const dd = readFileSync(new URL("../src/DriftDistrict.jsx", import.meta.url), "utf8");
check(/onAccount\(\(a\) => \{[^}]*setPlayerName\(\(cur\) => nameFor\(a, cur\)\)/.test(dd) && /setName=\{acct\.state === "signed"/.test(dd),
  "the React shell sets the player name from the account (and keeps it while signed in)", "DriftDistrict.jsx doesn't set the player name from the account");

/* 3. reload: the token finds the account through /api/me; no sign-in screen */
calls = [];
A = await page(store);
a = await A.loadSession();
check(a.state === "signed" && a.name === "RoadKid_7" && calls.join() === "/api/me", "a new page with the token is signed in through /api/me (sign-in screen skipped)", `reload: ${JSON.stringify(a)} calls ${calls}`);
check(A.sessionToken() === saved.token, "the token is there for later parts (31.4 saves)", "sessionToken() doesn't give the token");

/* 4. sign out: storage cleared, server refuses the old token */
await A.signOut();
check(store.getItem(A.SESSION_KEY) === null && A.account.state === "none" && A.account.guest, "sign out clears the session in this browser", "sign out left a session behind");
const me = await W.call("/api/me", { token: saved.token });
check(me && me.ok === false, "the server refuses the old token after sign out", `old token still works: ${JSON.stringify(me)}`);

/* 5. a dead token is cleared on load */
store.setItem(A.SESSION_KEY, JSON.stringify({ token: "ab".repeat(32), name: "RoadKid_7" }));
A = await page(store);
a = await A.loadSession();
check(a.state === "none" && store.getItem(A.SESSION_KEY) === null, "a dead token is cleared on load", `dead token: ${JSON.stringify(a)} ${store.getItem(A.SESSION_KEY)}`);

/* 6. wrong password, then lockout: the server's words pass through */
r = await A.signIn("roadkid_7", "nope-nope-nope");
check(!r.ok && r.error === "Wrong username or password." && A.account.state === "none", "wrong password shows the server's error", `wrong password: ${JSON.stringify(r)}`);
for (let i = 0; i < 3; i++) await A.signIn("roadkid_7", "nope-nope-nope");
r = await A.signIn("roadkid_7", "nope-nope-nope");
check(!r.ok && /Too many tries/.test(r.error) && r.locked > 0, `lockout passes through ("${r.error}")`, `lockout: ${JSON.stringify(r)}`);
r = await A.signIn("roadkid_7", PW);
check(!r.ok && /Too many tries/.test(r.error), "still locked with the right password", `locked account signed in: ${JSON.stringify(r)}`);
W.clock.t += 11 * 60 * 1000;
r = await A.signIn("roadkid_7", PW);
check(r.ok && r.name === "RoadKid_7" && !r.recovery && A.account.state === "signed", "after the lock, the right password signs in (name as registered)", `after lock: ${JSON.stringify(r)}`);
await A.signOut();

/* 7. recovery: code + new password; the old password and the old code stop working */
r = await A.recover("RoadKid_7", "AAAA-BBBB-CCCC-DDDD", PW2);
check(!r.ok && r.error === "That code doesn't match.", "a wrong recovery code shows the server's error", `wrong code: ${JSON.stringify(r)}`);
r = await A.recover("RoadKid_7", firstCode.toLowerCase(), PW2);
check(r.ok && r.recovery && r.recovery !== firstCode && A.account.state === "signed", "recovery sets a new password, signs in and shows a new code", `recovery: ${JSON.stringify(r)}`);
await A.signOut();
r = await A.signIn("RoadKid_7", PW);
check(!r.ok, "the old password no longer works", "the old password still works after recovery");
r = await A.signIn("RoadKid_7", PW2);
check(r.ok, "the new password works", `new password: ${JSON.stringify(r)}`);
r = await A.recover("RoadKid_7", firstCode, "another-pass-99");
check(!r.ok, "the old recovery code works only once", "the old recovery code worked twice");
await A.signOut();
const leaked2 = [...store.writes].some((v) => v.includes(PW) || v.includes(PW2));
check(!leaked2, "no password went into storage across sign-in and recovery", "a password went into storage");

/* 8. guest: zero API calls after choosing */
const gStore = makeStore();
A = await page(gStore);
await A.loadSession();
calls = [];
a = A.playAsGuest();
check(a.state === "guest" && a.guest && a.name === null, "Play as guest: guest state", `guest: ${JSON.stringify(a)}`);
await A.signOut();   // the chip isn't offered a Sign out for guests, but even so nothing may go out without a token
check(calls.length === 0 && gStore.writes.length === 0, "guest play makes no API calls and stores nothing", `guest made calls ${calls} / writes ${gStore.writes}`);
// picking guest while the session check is still on its way keeps guest
let release;
A = await page(makeStore(), (u, i) => new Promise((res) => { release = () => res(worldFetch(u, i)); }));
const pending = A.loadSession();
A.playAsGuest();
release();
a = await pending;
check(a.state === "guest", "choosing guest before the session check returns stays guest", `late answer overrode guest: ${JSON.stringify(a)}`);

/* 9. API unreachable / broken / hanging: guest play, no throw */
const offStore = makeStore();
offStore.setItem("dd_session", JSON.stringify({ token: "cd".repeat(32), name: "Someone" }));
const tries = [
  ["throws", async () => { throw new TypeError("Failed to fetch"); }],
  ["dev server page", async () => ({ status: 200, text: async () => "<!doctype html><html></html>" })],
  ["500 text", async () => ({ status: 500, text: async () => "Internal error" })],
];
for (const [what, f] of tries) {
  try {
    A = await page(offStore, f);
    a = await A.loadSession();
    const s = await A.signIn("RoadKid_7", PW2);
    const u = await A.signUp("NewKid", "longenough1");
    const g = A.playAsGuest();
    check(a.state === "offline" && a.guest && !s.ok && s.offline && s.error && !u.ok && g.state === "guest",
      `API ${what}: offline, sign-in shows a message, guest play goes on`, `API ${what}: ${JSON.stringify([a, s, u, g])}`);
  } catch (e) { fail(`API ${what}: threw ${e.message}`); }
}
check(offStore.getItem("dd_session") !== null, "an unreachable API doesn't throw away a saved session", "an outage cleared the saved session");
// a request that never answers gives up (the timeout is 6 s; fake timers keep the check quick)
{
  const realST = globalThis.setTimeout;
  globalThis.setTimeout = (fn, ms) => realST(fn, Math.min(ms, 20));
  try {
    A = await page(makeStore(), () => new Promise(() => {}));
    a = await A.loadSession();
    check(a.state === "offline", "a hanging API times out to guest play", `hanging API: ${JSON.stringify(a)}`);
  } catch (e) { fail("hanging API threw " + e.message); } finally { globalThis.setTimeout = realST; }
}
// no localStorage at all (private mode): still works, nothing throws
try {
  A = await page(null);
  a = await A.loadSession();
  r = await A.signUp("NoStore_1", "longenough1");
  check(a.state === "none" && r.ok && A.account.state === "signed", "no localStorage: still signs in for this visit", `no storage: ${JSON.stringify([a, r])}`);
} catch (e) { fail("no localStorage threw " + e.message); }

/* 10. client-side source rules */
const src = readFileSync(new URL("../src/game/account.js", import.meta.url), "utf8");
check(!/console\.\w+\(/.test(src), "account.js never logs", "account.js logs something");
check(!logged.some((l) => l.includes(PW) || l.includes(PW2)), "no password reached the console", "a password reached the console");

/* 11. the panel renders: guest button, reuse note, password inputs with autocomplete */
try {
  const { createServer } = await import("vite");
  const vite = await createServer({ configFile: false, logLevel: "silent", appType: "custom", server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true, include: [] } });
  try {
    const React = (await import("react")).default;
    const { renderToString } = await import("react-dom/server");
    const P = await vite.ssrLoadModule("/src/ui/AccountPanel.jsx");
    const h = (view, state = "none") => renderToString(React.createElement(P.AccountPanel, { account: { state }, initialView: view, onClose() {} }));
    const create = h("create"), signin = h("signin"), forgot = h("forgot"), off = h("signin", "offline");
    const esc = (s) => s.replace(/'/g, "&#x27;");
    check(signin.includes("data-guest") && signin.includes("Play as guest"), "the panel has a Play as guest button", "no guest button on the panel");
    check(create.includes(esc(P.REUSE_NOTE)) || create.includes(P.REUSE_NOTE), "Create account says not to reuse a password", "the password-reuse note is missing");
    check(/type="password"[^>]*autoComplete="current-password"|autoComplete="current-password"[^>]*type="password"/i.test(signin.replace(/autocomplete/g, "autoComplete")),
      "sign-in password: type=password, autocomplete current-password", "sign-in password input lacks type or autocomplete");
    const nNew = (create.toLowerCase().match(/autocomplete="new-password"/g) || []).length;
    check(nNew === 2 && /autocomplete="username"/i.test(create), "create: username and two new-password inputs", `create inputs: ${nNew} new-password`);
    check(/recovery/i.test(forgot) && /new password/i.test(forgot), "Forgot password: username, recovery code and new password", "forgot view incomplete");
    check(off.includes(P.OFFLINE_NOTE) && off.includes("data-guest"), "offline: the panel says so and offers guest play", "offline note missing");
    check(!/chatgpt|openai|anthropic|claude|codex|gta|rockstar/i.test(readFileSync(new URL("../src/ui/AccountPanel.jsx", import.meta.url), "utf8")), "no outside branding on the panel", "branding on the panel");
    const { default: DD } = await vite.ssrLoadModule("/src/DriftDistrict.jsx");
    const page0 = renderToString(React.createElement(DD));
    check(page0.length > 1000, "the game still renders with the account hook", "the game doesn't render");
  } finally { await vite.close(); }
} catch (e) { fail("render: " + (e.stack || e.message)); }

console.log(fails ? `\n${fails} sign-in check(s) failed` : "\nall sign-in checks passed");
process.exit(fails ? 1 : 0);
