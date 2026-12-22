// Online plan 40.3 (A-mountaudit): the admin page in the game. MENU > ONLINE shows an ADMIN row only to an account whose
// admin flag is set in the database (account.js `admin`, from /api/me or the sign-in: never a name or password in the
// repo). Opening it mounts AdminPage.jsx on a root of its own; every read and action goes to /api/admin/*, which checks
// the flag again on the server and writes each action to `admin_log` (worker/admin.js). There is no money route: the
// money form is hidden (only the server changes money; the ledger is read-only). 32.5's usage meter shows here.
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { AdminPage } from "./AdminPage.jsx";
import { account, onAccount, sessionToken } from "../game/account.js";

async function post(route, body = {}) {
  try {
    const res = await fetch(route, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: sessionToken(), ...body }) });
    const j = await res.json();
    return j && typeof j === "object" ? j : { ok: false, error: "No answer from the server." };
  } catch { return { ok: false, error: "Can't reach the server." }; }
}
// the World's usage answers (worker/usage.js) in the shape AdminPage.jsx's meter reads
const meterRow = (s) => (s ? { day: s.day, requests: s.requests, writes: s.dbWrites, requestLimit: s.limits && s.limits.requests, writeLimit: s.limits && s.limits.dbWrites } : null);
export function usageFor(overview, history) {
  const today = meterRow(overview && overview.usage && overview.usage.ok !== false ? overview.usage : null);
  const days = history && Array.isArray(history.entries) ? history.entries.map(meterRow) : [];
  return today ? { today, days } : null;
}

export function AdminOverlay({ onClose, send = post }) {
  const [acct, setAcct] = useState(() => ({ ...account }));
  const [overview, setOverview] = useState(null);
  const [history, setHistory] = useState(null);
  const [ledger, setLedger] = useState([]);
  useEffect(() => onAccount((a) => setAcct({ ...a })), []);
  const load = async () => {
    const o = await send("/api/admin/overview");
    if (o && o.ok) setOverview(o);
    const u = await send("/api/admin/usage", { days: 7 });
    if (u && u.ok) setHistory(u);
  };
  useEffect(() => { if (acct.admin) void load(); }, [acct.admin]);
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopImmediatePropagation(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    try { if (document.pointerLockElement && document.exitPointerLock) document.exitPointerLock(); } catch { /* not locked */ }
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  const onAction = async (route, body) => {
    const r = await send(route, body);
    if (route === "/api/admin/ledger") { if (r && r.ok) setLedger(Array.isArray(r.entries) ? r.entries : []); }
    else if (r && r.ok) void load();
    return r;
  };
  return <div style={{ position: "fixed", inset: 0, zIndex: 70, pointerEvents: "auto" }}>
    <AdminPage account={acct} overview={overview} usage={usageFor(overview, history)} ledger={ledger} onAction={onAction} onClose={onClose} money={false} />
  </div>;
}

let root = null, el = null;
export function closeAdmin() { if (root) { root.unmount(); root = null; } if (el) { el.remove(); el = null; } }
export function openAdmin() {
  if (root || typeof document === "undefined" || !account.admin) return false;
  el = document.createElement("div");
  el.id = "admin-page";
  document.body.appendChild(el);
  root = createRoot(el);
  root.render(<AdminOverlay onClose={closeAdmin} />);
  return true;
}
