/*
  Online plan stage 40.3: Admin service (stub, ready to wire into worker/world.js).

  Security rules:
  - Admin privilege comes ONLY from the `users.admin` column in SQLite (checked via injected `who(token)`).
  - Never hardcode any admin username, password, token, or personal detail in code, tests, or docs.
  - Every route verifies `actor && actor.admin === true` before touching any data or service hook,
    returning `{ ok: false, error: "Forbidden", status: 403 }` for missing, malformed, guest, or non-admin tokens.
  - Passwords, salts, hashes, session tokens, and recovery codes are never written to `admin_log`.
    Only explicit non-secret columns are ever projected from `users`.
*/
import { ACC, pbkdf2 } from "./accounts.js";

export const ADMIN_ROUTES = [
  "/api/admin/overview",
  "/api/admin/money",
  "/api/admin/ban",
  "/api/admin/kick",
  "/api/admin/reset-password",
  "/api/admin/ledger",
  "/api/admin/usage",
  "/api/admin/reset-player",
];

// migration 6 in worker/db.js; ensureTable() runs it too (idempotent) for standalone use and the checks
export const ADMIN_LOG_SCHEMA = `CREATE TABLE IF NOT EXISTS admin_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  admin_id INTEGER NOT NULL,
  admin_name TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT,
  detail TEXT,
  at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS admin_log_at ON admin_log(at);`;

const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ALLOWED_BALANCES = new Set(["cash", "bank"]);

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const randHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));

// same recovery code format as worker/accounts.js: 4 groups of 4 (no 0/O/1/I)
function recoveryCode() {
  const b = crypto.getRandomValues(new Uint8Array(16));
  let s = "";
  for (let i = 0; i < 16; i++) s += CODE_CHARS[b[i] % CODE_CHARS.length] + (i % 4 === 3 && i < 15 ? "-" : "");
  return s;
}
const normCode = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

const cleanText = (v, max, fallback = "") => {
  if (typeof v !== "string") return fallback;
  const s = v.trim();
  return s ? s.slice(0, max) : fallback;
};

const clampInt = (v, min, max, fallback) => {
  if (typeof v !== "number" || !Number.isFinite(v)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(v)));
};

const parseDetail = (raw) => {
  if (!raw || typeof raw !== "string") return null;
  try { return JSON.parse(raw); } catch { return null; }
};

export class AdminService {
  // sql: Durable Object ctx.storage.sql (or scripts/worker-harness.mjs fakeSql)
  // who: async (token) => { id, name, admin } | null
  // now: () => ms
  // money: optional { adjust({ userId, name, amount, balance, reason, actor }), ledger({ userId, name, limit }) }
  // usage: optional { todayFor(actor)?, summary(actor)?, historyFor(actor, days) }
  // kick: optional async (name, reason) => boolean
  constructor(sql, { who, now, money, usage, kick } = {}) {
    this.sql = sql;
    this.who = who;
    this.now = typeof now === "function" ? now : () => Date.now();
    this.money = money || null;
    this.usage = usage || null;
    this.kick = typeof kick === "function" ? kick : null;
    this.ensureTable();
  }

  q(query, ...b) {
    return this.sql.exec(query, ...b).toArray();
  }

  ensureTable() {
    this.sql.exec(ADMIN_LOG_SCHEMA);
  }

  async requireAdmin(token) {
    if (typeof this.who !== "function") return null;
    if (typeof token !== "string" || !token.trim()) return null;
    const actor = await this.who(token);
    if (!actor || actor.admin !== true) return null;
    return actor;
  }

  findUser(name) {
    const clean = cleanText(name, 32);
    if (!clean) return null;
    return this.q(
      "SELECT id, name, name_key, admin, banned, created FROM users WHERE name_key = ?",
      clean.toLowerCase()
    )[0] || null;
  }

  audit(actor, action, target, detail) {
    const safeDetail = detail && typeof detail === "object" ? JSON.stringify(detail) : null;
    this.q(
      "INSERT INTO admin_log (admin_id, admin_name, action, target, detail, at) VALUES (?, ?, ?, ?, ?, ?)",
      actor.id,
      String(actor.name || ""),
      String(action),
      target == null ? null : String(target),
      safeDetail,
      this.now()
    );
  }

  recentLogs(limit = 25) {
    const n = clampInt(limit, 1, 100, 25);
    return this.q(
      "SELECT id, admin_name, action, target, detail, at FROM admin_log ORDER BY id DESC LIMIT ?",
      n
    ).map((row) => ({
      id: row.id,
      adminName: row.admin_name,
      action: row.action,
      target: row.target,
      detail: parseDetail(row.detail),
      at: row.at,
    }));
  }

  async usageSnapshot(actor) {
    if (!this.usage) return null;
    if (typeof this.usage.todayFor === "function") return await this.usage.todayFor(actor);
    if (typeof this.usage.summary === "function") return await this.usage.summary(actor);
    if (typeof this.usage.historyFor === "function") {
      const h = await this.usage.historyFor(actor, 1);
      if (Array.isArray(h)) return h[0] || null;
      return h || null;
    }
    return null;
  }

  async handle(path, body, token) {
    const actor = await this.requireAdmin(token);
    if (!actor) return { ok: false, error: "Forbidden", status: 403 };

    const b = body && typeof body === "object" && !Array.isArray(body) ? body : {};

    switch (path) {
      case "/api/admin/overview":
        return await this.overview(actor);
      case "/api/admin/money":
        return await this.adjustMoney(actor, b);
      case "/api/admin/ban":
        return await this.setBanned(actor, b);
      case "/api/admin/kick":
        return await this.kickPlayer(actor, b);
      case "/api/admin/reset-password":
        return await this.resetPassword(actor, b);
      case "/api/admin/ledger":
        return await this.getLedger(b);
      case "/api/admin/usage":
        return await this.getUsage(actor, b);
      case "/api/admin/reset-player":
        return this.resetPlayer(actor, b);
      default:
        return { ok: false, error: "Unknown admin route.", status: 404 };
    }
  }

  async overview(actor) {
    const counts = this.q(
      `SELECT COUNT(*) AS total,
              COALESCE(SUM(CASE WHEN banned != 0 THEN 1 ELSE 0 END), 0) AS banned,
              COALESCE(SUM(CASE WHEN admin != 0 THEN 1 ELSE 0 END), 0) AS admins
       FROM users`
    )[0] || { total: 0, banned: 0, admins: 0 };

    const users = this.q(
      "SELECT name, admin, banned, created FROM users ORDER BY name_key ASC LIMIT 100"
    ).map((u) => ({
      name: u.name,
      admin: !!u.admin,
      banned: !!u.banned,
      created: u.created,
    }));

    const bannedList = this.q(
      "SELECT name FROM users WHERE banned != 0 ORDER BY name_key ASC LIMIT 100"
    ).map((u) => u.name);

    return {
      ok: true,
      usage: await this.usageSnapshot(actor),
      players: Number(counts.total) || 0,
      banned: Number(counts.banned) || 0,
      admins: Number(counts.admins) || 0,
      users,
      bannedList,
      recent: this.recentLogs(25),
    };
  }

  async adjustMoney(actor, b) {
    const name = cleanText(b.name, 32);
    if (!name) return { ok: false, error: "Player name is required.", status: 400 };
    if (typeof b.amount !== "number" || !Number.isFinite(b.amount) || !Number.isInteger(b.amount) || b.amount === 0) {
      return { ok: false, error: "Amount must be a non-zero whole number.", status: 400 };
    }
    const balance = b.balance === undefined ? "cash" : b.balance;
    if (typeof balance !== "string" || !ALLOWED_BALANCES.has(balance)) {
      return { ok: false, error: "Balance must be cash or bank.", status: 400 };
    }
    const reason = cleanText(b.reason, 120, "admin_adjust");
    if (!this.money || typeof this.money.adjust !== "function") {
      return { ok: false, error: "Money service not wired yet.", status: 501 };
    }
    const target = this.findUser(name);
    if (!target) return { ok: false, error: "Player not found.", status: 404 };

    const res = await this.money.adjust({
      userId: target.id,
      name: target.name,
      amount: b.amount,
      balance,
      reason,
      actor: { id: actor.id, name: actor.name },
    });
    if (!res || res.ok === false) {
      return {
        ok: false,
        error: (res && res.error) || "Money adjustment failed.",
        status: (res && res.status) || 400,
      };
    }

    this.audit(actor, "money", target.name, { amount: b.amount, balance, reason });
    return { ...res, ok: true, name: target.name, amount: b.amount, balance, reason };
  }

  async setBanned(actor, b) {
    const name = cleanText(b.name, 32);
    if (!name) return { ok: false, error: "Player name is required.", status: 400 };
    if (typeof b.banned !== "boolean") {
      return { ok: false, error: "Banned flag must be true or false.", status: 400 };
    }
    const reason = cleanText(b.reason, 120, b.banned ? "admin_ban" : "admin_unban");
    const target = this.findUser(name);
    if (!target) return { ok: false, error: "Player not found.", status: 404 };
    if (b.banned && target.admin) {
      return { ok: false, error: "Cannot ban an admin account.", status: 400 };
    }

    this.q("UPDATE users SET banned = ? WHERE id = ?", b.banned ? 1 : 0, target.id);
    let kicked = false;
    if (b.banned) {
      this.q("DELETE FROM sessions WHERE user_id = ?", target.id);
      if (this.kick) kicked = !!(await this.kick(target.name, reason));
    }

    this.audit(actor, b.banned ? "ban" : "unban", target.name, { banned: b.banned, reason, kicked });
    return { ok: true, name: target.name, banned: b.banned, kicked };
  }

  async kickPlayer(actor, b) {
    const name = cleanText(b.name, 32);
    if (!name) return { ok: false, error: "Player name is required.", status: 400 };
    const reason = cleanText(b.reason, 120, "admin_kick");
    const target = this.findUser(name);
    if (!target) return { ok: false, error: "Player not found.", status: 404 };

    const kicked = this.kick ? !!(await this.kick(target.name, reason)) : false;
    this.audit(actor, "kick", target.name, { reason, kicked });
    return { ok: true, name: target.name, kicked };
  }

  async resetPassword(actor, b) {
    const name = cleanText(b.name, 32);
    if (!name) return { ok: false, error: "Player name is required.", status: 400 };
    const target = this.findUser(name);
    if (!target) return { ok: false, error: "Player not found.", status: 404 };

    const code = recoveryCode();
    const rcSalt = randHex(16);
    const rcHash = await pbkdf2(normCode(code), rcSalt, ACC.rounds);

    this.q("UPDATE users SET rc_salt = ?, rc_hash = ? WHERE id = ?", rcSalt, rcHash, target.id);
    this.q("DELETE FROM sessions WHERE user_id = ?", target.id);
    this.q("DELETE FROM login_fails WHERE name_key = ?", target.name_key);
    this.audit(actor, "reset_password", target.name, { sessionsCleared: true });

    // Recovery code is returned ONCE here and never stored in plaintext or written to admin_log.
    return { ok: true, name: target.name, recovery: code };
  }

  async getLedger(b) {
    const limit = clampInt(b.limit, 1, 200, 50);
    const name = cleanText(b.name, 32);
    let userId = null;
    let targetName = null;
    if (name) {
      const target = this.findUser(name);
      if (!target) return { ok: false, error: "Player not found.", status: 404 };
      userId = target.id;
      targetName = target.name;
    }

    if (!this.money || typeof this.money.ledger !== "function") {
      return { ok: true, entries: [], wired: false };
    }
    const res = await this.money.ledger({ userId, name: targetName, limit });
    const entries = Array.isArray(res) ? res : (res && Array.isArray(res.entries) ? res.entries : []);
    return { ok: true, entries, wired: true };
  }

  async getUsage(actor, b) {
    const days = clampInt(b.days, 1, 90, 7);
    if (!this.usage || typeof this.usage.historyFor !== "function") {
      return { ok: true, days: [], wired: false };
    }
    const res = await this.usage.historyFor(actor, days);
    if (res && typeof res === "object" && !Array.isArray(res)) {
      if (res.ok === false) {
        return { ok: false, error: res.error || "Forbidden", status: res.status || 403 };
      }
      return { ...res, ok: true, wired: true };
    }
    return { ok: true, days: Array.isArray(res) ? res : [], wired: true };
  }

  resetPlayer(actor, b) {
    const name = cleanText(b.name, 32);
    if (!name) return { ok: false, error: "Player name is required.", status: 400 };
    const target = this.findUser(name);
    if (!target) return { ok: false, error: "Player not found.", status: 404 };
    if (typeof b.confirm !== "string" || b.confirm !== target.name) {
      return { ok: false, error: "Confirmation name must match the player's exact username.", status: 400 };
    }

    this.q("DELETE FROM saves WHERE user_id = ?", target.id);
    this.audit(actor, "reset_player", target.name, { clearedSave: true });
    return { ok: true, name: target.name, clearedSave: true };
  }
}
