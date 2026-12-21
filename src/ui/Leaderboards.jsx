// Online plan 40.1: the Leaderboards tab (MENU > ONLINE > LEADERBOARDS). Shows what the server answers
// (worker/leaderboards.js through src/game/plaza-screen.js fetchBoards): each board's top 10 and your own rank.
// Nothing here works out a number. Only in-game usernames are shown.
import React, { useEffect, useState } from "react";
import { T, HC } from "./hudTheme.js";
import { boards as boardState, fetchBoards, fmtValue, onBoards } from "../game/plaza-screen.js";
import { account } from "../game/account.js";

const resetText = (ms, now) => {
  const left = Math.max(0, ms - now), d = Math.floor(left / 864e5), h = Math.floor((left % 864e5) / 36e5);
  return d > 0 ? `${d}d ${h}h` : `${h}h ${Math.floor((left % 36e5) / 6e4)}m`;
};

// data: an /api/boards answer (the checks pass one in); without it the tab reads the shared state and asks once
export function Leaderboards({ data = null, signed = account.state === "signed", btn, now = Date.now() }) {
  const [st, setSt] = useState({ ...boardState });
  const [sel, setSel] = useState("networth");
  useEffect(() => {
    if (data) return undefined;
    const off = onBoards(setSt);
    fetchBoards(true);
    return off;
  }, [data]);
  const d = data || st.data;
  if (!d) return <div data-boards="empty" style={{ fontSize: 12, opacity: 0.6, padding: "8px 0" }}>{st.error || (st.loading ? "Loading the boards…" : "Join the world or sign in to see the boards.")}</div>;
  const b = d.boards.find((x) => x.id === sel) || d.boards[0];
  const tab = (on) => ({ padding: "5px 10px", fontSize: 11, fontWeight: 600, letterSpacing: 0.4, borderRadius: T.radiusSm, cursor: "pointer",
    border: "1px solid " + (on ? T.accent : T.line), background: on ? T.accent : "transparent", color: on ? T.onAccent : T.dim });
  const mineShown = b.me && b.top.some((r) => r.rank === b.me.rank);
  return (
    <div data-boards="1">
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
        {d.boards.map((x) => <button key={x.id} data-board-tab={x.id} style={tab(x.id === b.id)} onClick={() => setSel(x.id)}>{x.name.toUpperCase()}</button>)}
      </div>
      <div style={{ fontSize: 11.5, color: T.dim, marginTop: 8 }}>
        {b.weekly ? `This week · resets Monday 00:00 Arizona time (in ${resetText(d.resetsAt, now)}) · #1 wins $25,000` : "All time"}
        {d.crown && b.id === "networth" ? ` · ${d.crown} wears the crown on the map` : ""}
      </div>
      <div data-board={b.id} style={{ marginTop: 6 }}>
        {!b.live && <div data-board-soon="1" style={{ fontSize: 12.5, opacity: 0.6, padding: "8px 0" }}>{b.note || "Coming soon"}: this board opens once house raids are live.</div>}
        {b.live && !b.top.length && <div style={{ fontSize: 12.5, opacity: 0.6, padding: "8px 0" }}>Nobody on this board yet.</div>}
        {b.live && b.top.map((r) => (
          <div key={r.rank} data-board-row={r.rank} style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0", borderBottom: `1px solid ${T.line}`, fontSize: 13,
            fontWeight: b.me && b.me.rank === r.rank ? 700 : 400 }}>
            <span style={{ width: 22, color: r.rank === 1 ? HC.gold : T.dim, fontVariantNumeric: "tabular-nums" }}>{r.rank}</span>
            <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {r.name}{r.title && <span style={{ marginLeft: 8, fontSize: 10, letterSpacing: 1, color: HC.gold }}>{r.title.toUpperCase()}</span>}
            </span>
            <span style={{ fontVariantNumeric: "tabular-nums", color: T.text }}>{fmtValue(b, r.value)}</span>
          </div>
        ))}
      </div>
      {b.live && <div data-board-me={b.me ? b.me.rank : "none"} style={{ fontSize: 12, marginTop: 8, color: T.dim }}>
        {b.me ? (mineShown ? `You're #${b.me.rank}.` : `You: #${b.me.rank} of ${b.count} · ${fmtValue(b, b.me.value)}`) : signed ? "You're not on this board yet." : "Sign in to get on the boards."}
      </div>}
      {b.id === "wanted" && b.live && <div style={{ fontSize: 11, opacity: 0.5, marginTop: 6 }}>Heat: 2 for each paid job, 1 for each arrest at full bail.</div>}
      {!data && btn && <button style={{ ...btn(), marginTop: 10, padding: "6px 12px", fontSize: 11 }} onClick={() => fetchBoards(true)}>REFRESH</button>}
    </div>
  );
}
