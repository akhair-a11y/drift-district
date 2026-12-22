/*
  Online plan stage 31.2: accounts (sign-up, sign-in, sign-out, recovery), run inside the World Durable Object.

  - Username: 3-16 letters, digits or underscore, unique, not case-sensitive, short blocklist (worker/blocklist.js).
  - Password: at least 8 characters (at most 128). Stored only as a salted PBKDF2-SHA256 hash, 100,000 rounds.
  - 5 wrong passwords in 10 minutes lock that username for 10 minutes.
  - Success returns a random session token (32 bytes, hex). Only its SHA-256 is stored.
  - Sign-up also returns a one-time recovery code (shown once; stored hashed). Recovery sets a new password, signs
    out every session and returns a new recovery code.
  - No response ever contains a password, a hash or a salt.
*/
import { blockedName } from "./blocklist.js";

export const ACC = {
  rounds: 100000, minPw: 8, maxPw: 128, failMax: 5, failWindow: 10 * 60 * 1000, lockFor: 10 * 60 * 1000,
  sessionDays: 180, nameRe: /^[A-Za-z0-9_]{3,16}$/,
};

const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const randHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));

export async function pbkdf2(secret, saltHex, rounds = ACC.rounds) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), "PBKDF2", false, ["deriveBits"]);
  const salt = new Uint8Array(saltHex.match(/../g).map((h) => parseInt(h, 16)));
  return hex(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: rounds }, key, 256));
}
export const sha256 = async (s) => hex(await crypto.subtle.digest("SHA-256", enc.encode(s)));
// constant-time compare of two hex strings
function same(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}
// a recovery code people can write down: 4 groups of 4 (no 0/O/1/I)
function recoveryCode() {
  const A = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", b = crypto.getRandomValues(new Uint8Array(16));
  let s = "";
  for (let i = 0; i < 16; i++) s += A[b[i] % A.length] + (i % 4 === 3 && i < 15 ? "-" : "");
  return s;
}
const normCode = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

export function checkName(name) {
  if (typeof name !== "string" || !ACC.nameRe.test(name)) return "Usernames are 3-16 letters, digits or _.";
  if (blockedName(name)) return "Please pick another username.";
  return null;
}
export function checkPassword(pw) {
  if (typeof pw !== "string" || pw.length < ACC.minPw) return `Passwords need at least ${ACC.minPw} characters.`;
  if (pw.length > ACC.maxPw) return "That password is too long.";
  return null;
}

export class Accounts {
  // sql: the Durable Object's ctx.storage.sql; now: () => ms (the checks move the clock)
  constructor(sql, now = () => Date.now()) { this.sql = sql; this.now = now; }

  q(query, ...b) { return this.sql.exec(query, ...b).toArray(); }
  userByKey(key) { return this.q("SELECT * FROM users WHERE name_key = ?", key)[0] || null; }

  async newSession(userId) {
    const token = randHex(32), t = this.now();
    this.q("INSERT INTO sessions (token_hash, user_id, created, seen) VALUES (?, ?, ?, ?)", await sha256(token), userId, t, t);
    return token;
  }
  // the account behind a token, or null (expired, signed out, banned)
  async who(token) {
    if (typeof token !== "string" || !/^[0-9a-f]{64}$/.test(token)) return null;
    const th = await sha256(token), s = this.q("SELECT * FROM sessions WHERE token_hash = ?", th)[0];
    if (!s) return null;
    if (this.now() - s.seen > ACC.sessionDays * 864e5) { this.q("DELETE FROM sessions WHERE token_hash = ?", th); return null; }
    const u = this.q("SELECT id, name, admin, banned FROM users WHERE id = ?", s.user_id)[0];
    if (!u || u.banned) return null;
    if (this.now() - s.seen > 60000) this.q("UPDATE sessions SET seen = ? WHERE token_hash = ?", this.now(), th);
    return { id: u.id, name: u.name, admin: !!u.admin };
  }

  locked(key) {
    const t = this.now();
    this.q("DELETE FROM login_fails WHERE at < ?", t - ACC.failWindow - ACC.lockFor);
    const fails = this.q("SELECT at FROM login_fails WHERE name_key = ? AND at > ? ORDER BY at", key, t - ACC.failWindow - ACC.lockFor);
    // locked if 5 fails fall inside one 10-minute window that ended less than 10 minutes ago
    for (let i = 0; i + ACC.failMax - 1 < fails.length; i++) {
      const a = fails[i].at, b = fails[i + ACC.failMax - 1].at;
      if (b - a <= ACC.failWindow && t - b < ACC.lockFor) return Math.ceil((ACC.lockFor - (t - b)) / 1000);
    }
    return 0;
  }

  async signUp(name, password) {
    const bad = checkName(name) || checkPassword(password);
    if (bad) return { ok: false, error: bad };
    const key = name.toLowerCase();
    if (this.userByKey(key)) return { ok: false, error: "That username is taken." };
    const pwSalt = randHex(16), rcSalt = randHex(16), code = recoveryCode();
    const pwHash = await pbkdf2(password, pwSalt), rcHash = await pbkdf2(normCode(code), rcSalt);
    if (this.userByKey(key)) return { ok: false, error: "That username is taken." };   // raced while hashing
    this.q("INSERT INTO users (name, name_key, pw_salt, pw_hash, rc_salt, rc_hash, created) VALUES (?, ?, ?, ?, ?, ?, ?)",
      name, key, pwSalt, pwHash, rcSalt, rcHash, this.now());
    const u = this.userByKey(key);
    return { ok: true, token: await this.newSession(u.id), name: u.name, recovery: code };
  }

  async signIn(name, password) {
    if (typeof name !== "string" || typeof password !== "string" || name.length > 32 || password.length > ACC.maxPw) return { ok: false, error: "Wrong username or password." };
    const key = name.toLowerCase(), wait = this.locked(key);
    if (wait) return { ok: false, error: `Too many tries. Try again in ${Math.ceil(wait / 60)} min.`, locked: wait };
    const u = this.userByKey(key);
    const ok = u ? same(await pbkdf2(password, u.pw_salt), u.pw_hash) : (await pbkdf2(password, "00".repeat(16)), false);
    if (!ok) {
      this.q("INSERT INTO login_fails (name_key, at) VALUES (?, ?)", key, this.now());
      const w = this.locked(key);
      return w ? { ok: false, error: `Too many tries. Try again in ${Math.ceil(w / 60)} min.`, locked: w } : { ok: false, error: "Wrong username or password." };
    }
    if (u.banned) return { ok: false, error: "This account can't sign in." };
    this.q("DELETE FROM login_fails WHERE name_key = ?", key);
    return { ok: true, token: await this.newSession(u.id), name: u.name };
  }

  async signOut(token) {
    if (typeof token === "string" && /^[0-9a-f]{64}$/.test(token)) this.q("DELETE FROM sessions WHERE token_hash = ?", await sha256(token));
    return { ok: true };
  }

  // forgotten password: the recovery code sets a new one, signs out everywhere and gives a fresh code
  async recover(name, code, password) {
    const bad = checkPassword(password);
    if (bad) return { ok: false, error: bad };
    if (typeof name !== "string" || name.length > 32) return { ok: false, error: "That code doesn't match." };
    const key = name.toLowerCase(), wait = this.locked(key);
    if (wait) return { ok: false, error: `Too many tries. Try again in ${Math.ceil(wait / 60)} min.`, locked: wait };
    const u = this.userByKey(key);
    const ok = u ? same(await pbkdf2(normCode(code), u.rc_salt), u.rc_hash) : false;
    if (!ok) { this.q("INSERT INTO login_fails (name_key, at) VALUES (?, ?)", key, this.now()); return { ok: false, error: "That code doesn't match." }; }
    const pwSalt = randHex(16), rcSalt = randHex(16), fresh = recoveryCode();
    // only the first of two submissions racing past the hash checks above may win: the code is single-use (R84)
    const won = this.q("UPDATE users SET pw_salt = ?, pw_hash = ?, rc_salt = ?, rc_hash = ? WHERE id = ? AND rc_hash = ? RETURNING id",
      pwSalt, await pbkdf2(password, pwSalt), rcSalt, await pbkdf2(normCode(fresh), rcSalt), u.id, u.rc_hash);
    if (!won.length) return { ok: false, error: "That code doesn't match." };
    this.q("DELETE FROM sessions WHERE user_id = ?", u.id);
    this.q("DELETE FROM login_fails WHERE name_key = ?", key);
    return { ok: true, token: await this.newSession(u.id), name: u.name, recovery: fresh };
  }
}
