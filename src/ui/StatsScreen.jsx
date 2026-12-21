// Online plan 40.5: your stats (MENU > ONLINE > STATS). Shows what the server answers (/api/stats, worker/stats.js):
// jobs done, money earned this week and in all, the biggest payout, homes, cars, guns, reputation with each contact,
// deaths and arrests. Nothing here works out a number. Guests see a note to sign in (and no request is made).
import React, { useEffect, useState } from "react";
import { T, HC } from "./hudTheme.js";
import { account, sessionToken } from "../game/account.js";
import { CONTACTS } from "../game/missions/contacts.js";

const usd = (n) => "$" + Math.round(Number(n) || 0).toLocaleString("en-US");
const GUN_NAME = { pistol: "Pistol", revolver: "Revolver", smg: "SMG", shotgun: "Shotgun", rifle: "Assault rifle", sniper: "Sniper rifle", rpg: "Rocket launcher" };

// one request to the server; { ok, ... } or { ok: false, error }
export async function fetchStats({ fetch: f = (...a) => globalThis.fetch(...a), token = sessionToken() } = {}) {
  if (!token) return { ok: false, error: "Sign in to see your stats." };
  try {
    const r = await f("/api/stats", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token }) });
    const j = await r.json();
    return j && typeof j === "object" ? j : { ok: false, error: "Can't load your stats right now." };
  } catch { return { ok: false, error: "Can't load your stats right now." }; }
}

function Cell({ label, value, sub }) {
  return <div style={{ padding: "8px 10px", border: `1px solid ${T.line}`, borderRadius: T.radiusSm, minWidth: 0 }}>
    <div style={{ fontSize: 10, letterSpacing: 1.4, color: T.dim, fontWeight: 600 }}>{label}</div>
    <div style={{ fontSize: 17, fontWeight: 650, marginTop: 2, fontVariantNumeric: "tabular-nums", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value}</div>
    {sub && <div style={{ fontSize: 11, color: T.dim, marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sub}</div>}
  </div>;
}

// data: an /api/stats answer (the checks pass one in); signed: whether to ask the server; btn: the menu's button style
export function StatsScreen({ data = null, signed = account.state === "signed", btn, load = fetchStats }) {
  const [st, setSt] = useState({ data: null, loading: false, error: "" });
  const ask = () => { setSt((s) => ({ ...s, loading: true, error: "" })); load().then((d) => setSt(d && d.ok ? { data: d, loading: false, error: "" } : { data: null, loading: false, error: (d && d.error) || "Can't load your stats right now." })); };
  useEffect(() => { if (!data && signed) ask(); }, [data, signed]);
  if (!signed && !data) return <div data-stats="guest" style={{ fontSize: 12, opacity: 0.6, padding: "8px 0" }}>Sign in to keep stats: jobs, money earned, homes, cars, guns and reputation are saved to your account.</div>;
  const d = data || st.data;
  if (!d) return <div data-stats="empty" style={{ fontSize: 12, opacity: 0.6, padding: "8px 0" }}>{st.error || "Loading your stats…"}</div>;
  const grid = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(130px, 1fr))", gap: 8, marginTop: 8 };
  return (
    <div data-stats="1">
      <div style={grid}>
        <Cell label="JOBS DONE" value={d.jobs} />
        <Cell label="EARNED THIS WEEK" value={usd(d.earned.week)} sub="since Monday, Arizona time" />
        <Cell label="EARNED IN ALL" value={usd(d.earned.total)} />
        <Cell label="BIGGEST PAYOUT" value={d.biggest ? usd(d.biggest.amount) : "—"} sub={d.biggest ? d.biggest.what : "no payout yet"} />
        <Cell label="HOMES" value={d.homes.length} sub={d.homes.length ? d.homes.map((h) => h.name).join(", ") : "the motel room"} />
        <Cell label="CARS" value={d.cars} sub={d.craft ? `+ ${d.craft} boat or helicopter${d.craft > 1 ? "s" : ""}` : undefined} />
        <Cell label="GUNS OWNED" value={d.guns.length} sub={d.guns.length ? d.guns.map((g) => GUN_NAME[g] || g).join(", ") : "melee only"} />
        <Cell label="DEATHS" value={d.deaths} />
        <Cell label="ARRESTS" value={d.arrests} />
      </div>
      <div style={{ fontSize: 10.5, letterSpacing: 1.6, color: T.faint, fontWeight: 600, marginTop: 14 }}>REPUTATION</div>
      <div data-stats-rep="1" style={{ marginTop: 4 }}>
        {CONTACTS.map((c) => {
          const r = d.rep[c.id] || { level: 1, xp: 0, floor: 0, next: 500 };
          const part = r.next ? Math.max(0, Math.min(1, (r.xp - r.floor) / (r.next - r.floor))) : 1;
          return <div key={c.id} data-rep={c.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "5px 0", borderBottom: `1px solid ${T.line}`, fontSize: 12.5 }}>
            <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name} <span style={{ color: T.dim }}>· {c.role}</span></span>
            <span style={{ width: 70, height: 3, background: HC.track, borderRadius: 2 }}><span style={{ display: "block", height: 3, width: Math.round(part * 100) + "%", background: HC.gold, borderRadius: 2 }} /></span>
            <span style={{ width: 92, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>Rep {r.level}{r.next ? <span style={{ color: T.dim }}> · {r.xp}/{r.next}</span> : " · max"}</span>
          </div>;
        })}
      </div>
      <div style={{ fontSize: 11, opacity: 0.5, marginTop: 8 }}>Earned counts job pay and prizes (the Earners board's rule). Play time isn't recorded.</div>
      {!data && btn && <button style={{ ...btn(), marginTop: 10, padding: "6px 12px", fontSize: 11 }} disabled={st.loading} onClick={ask}>{st.loading ? "…" : "REFRESH"}</button>}
    </div>
  );
}
