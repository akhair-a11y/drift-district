// 33.1. Worker-only accounting. No request handler accepts a balance or payout.
// Appended to the numbered migrations in db.js.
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
  ["sale", "credit"], ["refund", "credit"]   // 34.1: selling a home back, giving back a payment that a race lost
]);

// storage is the World Durable Object's storage. Never await between the
// authorization check and the write. A thrown error rolls back both tables.
export function wallets(storage, now = Date.now) {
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

  // Internal callers supply a server-validated event id and a positive integer
  // from the server catalogue or verified result. The reason controls direction.
  function change(id, amount, reason, source) {
    const mode = order.get(reason);
    if (!mode || !Number.isSafeInteger(amount) || amount <= 0 ||
        typeof source !== "string" || !source.trim() || source.length > 128)
      throw new Error("Invalid transaction");
    return storage.transactionSync(() => {
      const old = open(id);
      if (query("SELECT 1 FROM ledger WHERE user_id = ? AND reason = ? AND source = ?", id, reason, source).length)
        throw new Error("Already processed");
      let { cash, bank } = old;
      if (mode === "credit") cash += amount;
      else if (mode === "deposit") { cash -= amount; bank += amount; }
      else if (mode === "withdraw") { bank -= amount; cash += amount; }
      else {
        const fromCash = mode === "cash" ? Math.min(cash, amount) : Math.max(0, amount - bank);
        cash -= fromCash;
        bank -= amount - fromCash;
      }
      return post(id, old, cash, bank, reason, source);
    });
  }
  return { balance: id => storage.transactionSync(() => open(id)), change };
}
