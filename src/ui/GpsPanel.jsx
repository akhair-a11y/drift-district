import React, { useEffect, useMemo, useState } from "react";
import { gpsClear, gpsPlaces, gpsTo, fmtDist } from "../game/gps.js";
import { WP } from "../game/waypoint.js";
import { HC, capLabel } from "./hudTheme.js";

// GPS list on the full map (stage 18.4): pick a named place to route there, or clear the route.
// Clicking the map still drops a waypoint anywhere, as before.
export function GpsPanel({ open, glassStyle }) {
  const places = useMemo(() => (open ? gpsPlaces() : []), [open]);
  const [cur, setCur] = useState({ on: false, id: "", name: "", left: 0 });
  useEffect(() => {
    if (!open) return undefined;
    const read = () => setCur({ on: WP.on, id: WP.placeId || "", name: WP.name || "", left: WP.left || 0 });
    read();
    const id = setInterval(read, 300);
    return () => clearInterval(id);
  }, [open]);
  if (!open) return null;
  const groups = [];
  for (const p of places) { let g = groups.find((x) => x.name === p.group); if (!g) groups.push((g = { name: p.group, items: [] })); g.items.push(p); }
  const row = (on) => ({
    display: "block", width: "100%", textAlign: "left", padding: "6px 10px", margin: "2px 0", borderRadius: 8, cursor: "pointer",
    fontSize: 11.5, fontWeight: 700, letterSpacing: 1, color: on ? "#fff" : HC.text, fontFamily: "inherit",
    background: on ? "rgba(179,107,255,0.55)" : "rgba(255,255,255,0.05)", border: on ? "1px solid rgba(226,204,255,0.7)" : "1px solid rgba(255,255,255,0.08)",
  });
  return (
    <div data-gps-panel="" style={{ ...glassStyle, pointerEvents: "auto", position: "absolute", top: 56, right: 14, width: 214, maxHeight: "calc(100% - 150px)",
      overflowY: "auto", padding: "10px 10px 8px", background: "rgba(16,14,34,0.78)" }}
      onMouseDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <div style={{ ...capLabel, marginBottom: 6 }}>GPS</div>
      {cur.on ? (
        <div style={{ marginBottom: 8, padding: "7px 10px", borderRadius: 10, background: "rgba(179,107,255,0.18)", border: "1px solid rgba(179,107,255,0.45)" }}>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.8 }}>{cur.name || "WAYPOINT"}</div>
          <div style={{ fontSize: 11, color: HC.dim, marginTop: 2 }}>{fmtDist(cur.left)} by road</div>
          <button style={{ ...row(false), marginTop: 6, textAlign: "center" }} onClick={() => gpsClear()}>CLEAR ROUTE</button>
        </div>
      ) : (
        <div style={{ fontSize: 11, color: HC.dim, marginBottom: 8, lineHeight: 1.4 }}>Pick a place, or click anywhere on the map.</div>
      )}
      {groups.map((g) => (
        <div key={g.name} style={{ marginTop: 4 }}>
          <div style={{ ...capLabel, fontSize: 9, margin: "6px 2px 2px" }}>{g.name.toUpperCase()}</div>
          {g.items.map((p) => (
            <button key={p.id} data-place={p.id} style={row(cur.on && cur.id === p.id)} onClick={() => gpsTo(p.id)}>{p.name}</button>
          ))}
        </div>
      ))}
    </div>
  );
}
