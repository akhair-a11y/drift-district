// Online plan stage 31.1: run the worker's World Durable Object in Node for the headless checks.
// node:sqlite stands in for the Durable Object's ctx.storage.sql: sql.exec(query, ...bindings) -> cursor
// { toArray(), one(), [Symbol.iterator] }, several statements at once when there are no bindings (as on Cloudflare).
// makeWorld({ db, now }) -> { world, db, call(path, body), clock } ; call() goes through the worker's own fetch.
import { DatabaseSync } from "node:sqlite";

process.removeAllListeners("warning");   // node:sqlite prints an experimental warning; the checks don't need it

export function fakeSql(db) {
  return {
    exec(query, ...b) {
      let rows = [];
      const multi = !b.length && query.trim().replace(/;\s*$/, "").includes(";");
      if (multi) db.exec(query);
      else rows = db.prepare(query).all(...b.map((v) => (typeof v === "boolean" ? Number(v) : v)));
      rows = rows.map((r) => ({ ...r }));
      return { toArray: () => rows, one: () => { if (rows.length !== 1) throw new Error("expected one row"); return rows[0]; }, [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
}

export async function makeWorld(opts = {}) {
  const db = opts.db || new DatabaseSync(":memory:");
  const clock = { t: opts.t ?? 1_800_000_000_000 };
  const { World } = await import("../worker/world.js");
  const ctx = { storage: { sql: fakeSql(db), transactionSync(fn) { db.exec("BEGIN"); try { const r = fn(); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; } } }, waitUntil() {} };
  const world = new World(ctx, {}, () => clock.t);
  const worker = (await import("../worker/index.js")).default;
  const env = { WORLD: { idFromName: (n) => n, get: () => world }, ASSETS: { fetch: () => new Response("asset") } };
  const raw = async (path, body, headers = {}) => {
    const res = await worker.fetch(new Request("https://dd.test" + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    const text = await res.text();
    return { status: res.status, text, json: (() => { try { return JSON.parse(text); } catch { return null; } })(), headers: res.headers };
  };
  const call = async (path, body, headers) => (await raw(path, body, headers)).json;
  return { world, db, clock, call, raw, sql: ctx.storage.sql };
}
