import React, { useEffect, useMemo, useState } from "react";
import { filterPlaces, gpsClear, mapPlaces, gpsTo, fmtDist, jobCount, jobLayer, setJobLayer } from "../game/gps.js";
import { WP } from "../game/waypoint.js";
import { HC, capLabel } from "./hudTheme.js";

// GPS list on the full map (stage 18.4): pick a named place to route there, or clear the route.
// Clicking the map still drops a waypoint anywhere, as before.
// 33.6: embedded = the N menu's Map tab (the same list, in the menu's flow instead of floating over the map).
export function GpsPanel({ open, glassStyle, embedded = false }) {
  const [jobs, setJobs] = useState(jobLayer);   // the JOBS layer (gps.js job map): job starts on the map and in this list
  const places = useMemo(() => (open ? mapPlaces() : []), [open, jobs]);   // R82: only places where you can do something
  const jobsHere = useMemo(() => (open ? jobCount() : 0), [open, jobs]);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const results = useMemo(() => filterPlaces(places, query, type), [places, query, type]);
  const [cur, setCur] = useState({ on: false, id: "", name: "", left: 0 });
  useEffect(() => {
    if (!open) { setQuery(""); setType(""); return undefined; }
    const read = () => setCur({ on: WP.on, id: WP.placeId || "", name: WP.name || "", left: WP.left || 0 });
    read();
    const id = setInterval(read, 300);
    return () => clearInterval(id);
  }, [open]);
  if (!open) return null;
  const groups = [];
  for (const p of results) { let g = groups.find((x) => x.name === p.type); if (!g) groups.push((g = { name: p.type, items: [] })); g.items.push(p); }
  const row = (on) => ({
    display: "block", width: "100%", textAlign: "left", padding: "6px 10px", margin: "2px 0", borderRadius: 8, cursor: "pointer",
    fontSize: 11.5, fontWeight: 700, letterSpacing: 1, color: on ? "#fff" : HC.text, fontFamily: "inherit",
    background: on ? "rgba(179,107,255,0.55)" : "rgba(255,255,255,0.05)", border: on ? "1px solid rgba(226,204,255,0.7)" : "1px solid rgba(255,255,255,0.08)",
  });
  return (
    <div data-gps-panel="" style={embedded ? { ...glassStyle, pointerEvents: "auto", position: "relative", width: "100%", maxHeight: "100%", boxSizing: "border-box",
      display: "flex", flexDirection: "column", padding: "10px 10px 8px", background: "rgba(255,255,255,0.02)", boxShadow: "none" } : { ...glassStyle, pointerEvents: "auto", position: "absolute", top: 56, right: 14, width: "min(238px, 36vw)", maxHeight: "calc(100% - 150px)",
      display: "flex", flexDirection: "column", padding: "10px 10px 8px", background: "rgba(16,14,34,0.78)" }}
      onMouseDown={(e) => e.stopPropagation()} onWheel={(e) => e.stopPropagation()}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
        <div style={capLabel}>GPS</div>
        <button data-jobs-layer={jobs ? "on" : "off"} aria-pressed={jobs} title="Show the jobs you can take now on the map"
          onClick={() => setJobs(setJobLayer(!jobs))}
          style={{ ...row(jobs), width: "auto", margin: 0, padding: "3px 9px", fontSize: 10, color: jobs ? "#1c1606" : HC.text,
            background: jobs ? "#ffc23d" : "rgba(255,255,255,0.05)", border: jobs ? "1px solid #ffd77a" : "1px solid rgba(255,255,255,0.14)" }}>
          JOBS {jobs ? "ON" : "OFF"}{jobsHere ? " · " + jobsHere : ""}
        </button>
      </div>
      <input aria-label="Search places" type="search" placeholder="Name, activity or service" value={query}
        style={{ ...row(false), boxSizing: "border-box", cursor: "text", letterSpacing: 0, padding: "9px 10px" }}
        onChange={e => setQuery(e.target.value)}
        onKeyDown={e => { if (e.key === "Enter" && results.length) { gpsTo(results[0].id); e.currentTarget.blur(); } }} />
      <select aria-label="Place type" value={type} onChange={e => setType(e.target.value)}
        style={{ ...row(false), background: "#252539", marginBottom: 8 }}>
        <option value="">All types ({places.length})</option>
        {[...new Set(places.map(p => p.type))].sort().map(t => <option key={t}>{t}</option>)}
      </select>
      {cur.on ? (
        <div style={{ marginBottom: 8, padding: "7px 10px", borderRadius: 10, background: "rgba(179,107,255,0.18)", border: "1px solid rgba(179,107,255,0.45)" }}>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.8 }}>{cur.name || "WAYPOINT"}</div>
          <div style={{ fontSize: 11, color: HC.dim, marginTop: 2 }}>{fmtDist(cur.left)} by road</div>
          <button style={{ ...row(false), marginTop: 6, textAlign: "center" }} onClick={() => gpsClear()}>CLEAR ROUTE</button>
        </div>
      ) : (
        <div style={{ fontSize: 11, color: HC.dim, marginBottom: 8, lineHeight: 1.4 }}>Pick a place, or click anywhere on the map.</div>
      )}
      <div style={{ overflowY: "auto", minHeight: 0 }}>
      {!results.length && <div role="status" style={{ fontSize: 12, padding: 8 }}>No matches. Try another name or type.</div>}
      {groups.map((g) => (
        <div key={g.name} style={{ marginTop: 4 }}>
          <div style={{ ...capLabel, fontSize: 9, margin: "6px 2px 2px" }}>{g.name.toUpperCase()}</div>
          {g.items.map((p) => (
            <button key={p.id} data-place={p.id} style={{ ...row(cur.on && cur.id === p.id), display: "flex", alignItems: "center", gap: 9 }} onClick={() => gpsTo(p.id)}>
              <svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16" style={{flexShrink: 0}} fill="none" stroke={p.color} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"><path d={p.icon} /></svg>
              {p.name}
            </button>
          ))}
        </div>
      ))}
      </div>
    </div>
  );
}
