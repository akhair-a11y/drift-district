// 33.1. Worker-only accounting. No request handler accepts a balance or payout.
// Appended to the numbered migrations in db.js.
// 33.3 (folded in by A-merge3): the bank's daily fee (src/game/atm.js calcDailyBankFee, from the wall clock) is
// settled here before any read or change; its clock lives in bank_fees (migration 5). Deposit and withdraw only move
// a player's own money between Cash and Bank.
import { calcDailyBankFee } from "../src/game/atm.js";

export const bankFeeSchema = `
  CREATE TABLE IF NOT EXISTS bank_fees (
    user_id INTEGER PRIMARY KEY REFERENCES wallets(user_id),
    last_fee INTEGER NOT NULL        -- ms; fees are charged per full real day since then
  );
`;
export const walletSchema = `
  CREATE TABLE IF NOT EXISTS wallets (
    user_id INTEGER PRIMARY KEY REFERENCES users(id),
    cash INTEGER NOT NULL CHECK (cash >= 0),
    bank INTEGER NOT NULL CHECK (bank >= 0)
  );
  CREATE TABLE IF NOT EXISTS ledger (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES wallets(user_id),
    reason TEXT NOT NULL, source TEXT NOT NULL, at INTEGER NOT NULL,
    amount INTEGER NOT NULL, cash_delta INTEGER NOT NULL, bank_delta INTEGER NOT NULL,
    cash_after INTEGER NOT NULL, bank_after INTEGER NOT NULL,
    CHECK (amount = cash_delta + bank_delta),
    UNIQUE(user_id, reason, source)
  );
  CREATE INDEX IF NOT EXISTS ledger_history ON ledger(user_id, id);
`;

const startingCash = 1000;
const order = new Map([
  ["prize", "credit"], ["mission", "credit"],
  ["registration", "bank"], ["home", "bank"], ["insurance", "bank"],
  ["weapon", "cash"], ["ammo", "cash"], ["armour", "cash"],
  ["clothes", "cash"], ["repair", "cash"], ["mod", "cash"],
  ["deposit", "deposit"], ["withdraw", "withdraw"],
  ["sale", "credit"], ["refund", "credit"],   // 34.1: selling a home back, giving back a payment that a race lost
  ["fee", "bank"],   // 33.3: the bank's daily fee on the balance above $25,000 (always <= Bank)
  // 33.5 (worker/losses.js): death and arrest take Cash only (Bank is safe); giving moves Cash to Cash; a cash bag
  // dropped by a player killed by another pays whoever picks it up; carsale: a car sold back (35.3) or to the chop shop (35.2)
  ["death", "cashonly"], ["arrest", "cashonly"], ["give", "cashonly"],
  ["gift", "credit"], ["bag", "credit"], ["carsale", "credit"],
  ["vault_deposit", "cashonly"], ["vault_withdraw", "credit"],   // 39.2: Cash into / out of your own home vault
  ["race", "cashonly"], ["racepot", "credit"],   // 38.5 (worker/race-pots.js): a street race's buy-in from Cash; the pot to its winner
  ["board", "credit"],   // 40.1 (worker/leaderboards.js): a weekly board's $25,000 to its #1, source board:<board>:<week>
  // stage 39 (worker/raids.js, worker/property.js): the fixer's breach kit (2% of the house), a security level bought
  // and its daily upkeep (Bank first); on a takeover the old owner's 80% and the 50% sale of locker overflow go to
  // their Bank (bankcredit), the raider's 10% of the vault to Cash, the old owner's 90% to Cash at their next spawn
  ["breach_kit", "bank"], ["security", "bank"], ["security_upkeep", "bank"],
  ["raid_buyout", "bankcredit"], ["raid_locker_sale", "bankcredit"], ["raid_vault", "credit"], ["raid_vault_owner", "credit"]
]);
// 33.5: money earned (not moved, given or refunded). While the account's cheat flag is on these pay nothing:
// change() refuses them (opts.noEarn). A home sold back ("sale") is your own purchase coming back, not earnings.
export const EARNINGS = new Set(["prize", "mission", "bag", "carsale", "racepot"]);
export const NO_EARN = "Cheats on: no earnings";

// storage is the World Durable Object's storage. Never await between the
// authorization check and the write. A thrown error rolls back both tables.
// opts.noEarn(id) -> true while that account's cheat flag is on (33.5, worker/losses.js): earnings are refused.
export function wallets(storage, now = Date.now, opts = {}) {
  const query = (sql, ...args) => storage.sql.exec(sql, ...args).toArray();
  const read = id => query("SELECT cash, bank FROM wallets WHERE user_id = ?", id)[0];

  function post(id, old, cash, bank, reason, source) {
    if (cash < 0 || bank < 0) throw new Error("Insufficient funds");
    if (!Number.isSafeInteger(cash + bank)) throw new Error("Invalid balance");
    const dc = cash - old.cash, db = bank - old.bank;
    query("UPDATE wallets SET cash = ?, bank = ? WHERE user_id = ?", cash, bank, id);
    query(`INSERT INTO ledger
      (user_id, reason, source, at, amount, cash_delta, bank_delta, cash_after, bank_after)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`, id, reason, source, now(), dc + db, dc, db, cash, bank);
    return { cash, bank };
  }

  // Open on first access so dormant pre-migration players cost no writes.
  function open(id) {
    if (!Number.isSafeInteger(id) || id <= 0) throw new Error("Invalid account");
    const existing = read(id);
    if (existing) return existing;
    if (!query("SELECT 1 FROM users WHERE id = ?", id).length) throw new Error("Unknown account");
    query("INSERT INTO wallets(user_id, cash, bank) VALUES (?, 0, 0)", id);
    return post(id, { cash: 0, bank: 0 }, startingCash, 0, "opening", "starter");
  }

  // 33.3: charge the bank fee for every full day since the last one (inside the caller's transaction).
  // The first call only starts the clock. The ledger source is the day the fee covers up to, so it can't repeat.
  function settle(id, w) {
    const row = query("SELECT last_fee FROM bank_fees WHERE user_id = ?", id)[0];
    const t = now();
    if (!row) { query("INSERT INTO bank_fees (user_id, last_fee) VALUES (?, ?)", id, t); return w; }
    const f = calcDailyBankFee(w.bank, Number(row.last_fee), t);
    if (f.days <= 0) return w;
    query("UPDATE bank_fees SET last_fee = ? WHERE user_id = ?", f.nextFeeMs, id);
    if (!(f.fee > 0) || f.fee > w.bank) return w;
    return post(id, w, w.cash, w.bank - f.fee, "fee", "day:" + f.nextFeeMs);
  }

  // Internal callers supply a server-validated event id and a positive integer
  // from the server catalogue or verified result. The reason controls direction.
  function change(id, amount, reason, source) {
    const mode = order.get(reason);
    if (!mode || !Number.isSafeInteger(amount) || amount <= 0 ||
        typeof source !== "string" || !source.trim() || source.length > 128)
      throw new Error("Invalid transaction");
    if (EARNINGS.has(reason) && opts.noEarn && opts.noEarn(id)) throw new Error(NO_EARN);
    return storage.transactionSync(() => {
      const old = settle(id, open(id));
      if (query("SELECT 1 FROM ledger WHERE user_id = ? AND reason = ? AND source = ?", id, reason, source).length)
        throw new Error("Already processed");
      let { cash, bank } = old;
      if (mode === "credit") cash += amount;
      else if (mode === "cashonly") cash -= amount;   // 33.5: never touches Bank; short of Cash -> Insufficient
      else if (mode === "deposit") { cash -= amount; bank += amount; }
      else if (mode === "withdraw") { bank -= amount; cash += amount; }
      else if (mode === "bankcredit") bank += amount;   // stage 39: paid straight into Bank
      else {
        const fromCash = mode === "cash" ? Math.min(cash, amount) : Math.max(0, amount - bank);
        cash -= fromCash;
        bank -= amount - fromCash;
      }
      return post(id, old, cash, bank, reason, source);
    });
  }
  // 33.5: hand Cash from one player to another (give / gift rows, both in one transaction, same source)
  function transfer(from, to, amount, source) {
    if (!Number.isSafeInteger(amount) || amount <= 0 || from === to ||
        typeof source !== "string" || !source.trim() || source.length > 128) throw new Error("Invalid transaction");
    return storage.transactionSync(() => {
      const a = settle(from, open(from)), b = settle(to, open(to));
      if (query("SELECT 1 FROM ledger WHERE (user_id = ? AND reason = 'give' AND source = ?) OR (user_id = ? AND reason = 'gift' AND source = ?)",
        from, source, to, source).length) throw new Error("Already processed");
      const left = post(from, a, a.cash - amount, a.bank, "give", source);
      post(to, b, b.cash + amount, b.bank, "gift", source);
      return left;
    });
  }
  // newest ledger rows (admin page, 40.3): one player or everyone
  function ledger(id, limit = 50) {
    const n = Math.max(1, Math.min(200, Math.floor(Number(limit)) || 50));
    const cols = "id, user_id, reason, source, at, amount, cash_delta, bank_delta, cash_after, bank_after";
    return id ? query(`SELECT ${cols} FROM ledger WHERE user_id = ? ORDER BY id DESC LIMIT ?`, id, n)
      : query(`SELECT ${cols} FROM ledger ORDER BY id DESC LIMIT ?`, n);
  }
  return { balance: id => storage.transactionSync(() => settle(id, open(id))), change, transfer, ledger };
}
