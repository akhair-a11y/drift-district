import React, { useState, useEffect, useRef } from "react";
import { newRoomCode, inviteLink, cleanName, inputStyle } from "../config.js";

export function OnlinePanel({ net, api, name, setName, head, btn }) {
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const on = net.state === "on";
  const join = (c) => { const r = (c || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); if (r && api.current) api.current.netJoin(r, name); };
  const copy = () => {
    const link = inviteLink(net.room);
    const done = () => { setCopied(true); setTimeout(() => setCopied(false), 1600); };
    if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, done); else done();
  };
  return (
    <>
      <div style={{ ...head, marginTop: 4 }}>YOUR NAME</div>
      <input value={name} maxLength={16} onChange={(e) => setName(cleanName(e.target.value))} disabled={on}
        style={{ ...inputStyle, width: 220, marginTop: 8, opacity: on ? 0.6 : 1 }} />
      {!on && (
        <>
          <div style={head}>PLAY WITH FRIENDS</div>
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button style={btn("linear-gradient(135deg,#ff4fd8,#7a5cff)")} onClick={() => join(newRoomCode())}>CREATE A ROOM</button>
            <span style={{ opacity: 0.5, fontSize: 12 }}>or join one:</span>
            <input value={code} placeholder="CODE" maxLength={8} onChange={(e) => setCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => { if (e.key === "Enter") join(code); }} style={{ ...inputStyle, width: 90, letterSpacing: 2, textTransform: "uppercase" }} />
            <button style={btn()} onClick={() => join(code)}>JOIN</button>
          </div>
          {net.state === "connecting" && <div style={{ marginTop: 12, fontSize: 13, opacity: 0.8 }}>Connecting to room {net.room}…</div>}
          {net.state === "error" && net.err && <div style={{ marginTop: 12, fontSize: 13, color: "#ff9a8a" }}>{net.err}</div>}
          <div style={{ fontSize: 11.5, opacity: 0.55, marginTop: 14, lineHeight: 1.5 }}>
            Create a room, then send your friends the invite link. They just open it in a browser and press Join; no accounts needed. Up to 8 players.
          </div>
        </>
      )}
      {on && (
        <>
          <div style={head}>ROOM</div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 6, flexWrap: "wrap" }}>
            <div style={{ fontSize: 30, fontWeight: 900, letterSpacing: 5, fontFamily: "ui-monospace, Menlo, monospace" }}>{net.room}</div>
            <button style={btn("linear-gradient(135deg,#ff4fd8,#7a5cff)")} onClick={copy}>{copied ? "LINK COPIED ✓" : "COPY INVITE LINK"}</button>
          </div>
          <div style={{ fontSize: 11, opacity: 0.5, marginTop: 6, wordBreak: "break-all" }}>{inviteLink(net.room)}</div>
          <div style={head}>PLAYERS · {net.peers.length + 1}/8</div>
          {[{ id: net.id, name: net.name + " (you)" }, ...net.peers].map((p) => (
            <div key={p.id} style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.07)", fontSize: 13 }}>
              <span>{p.name}</span>
              {p.id === net.host && <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.5, color: "#ffd38a" }}>HOST · RUNS THE CITY</span>}
            </div>
          ))}
          <div style={{ fontSize: 11.5, opacity: 0.55, marginTop: 12, lineHeight: 1.5 }}>
            Time of day, weather, traffic lights and traffic are shared: the host's game runs them for everyone.
            If the host leaves, someone else takes over automatically. Online, the menu doesn't pause the city.
          </div>
          <button style={{ ...btn(), marginTop: 14 }} onClick={() => api.current && api.current.netLeave()}>LEAVE ROOM</button>
        </>
      )}
    </>
  );
}
