import React, { useState, useEffect, useRef } from "react";

export const mSeg = (on) => ({
  padding: "6px 11px", borderRadius: 8, cursor: "pointer", fontSize: 11, fontWeight: 700, letterSpacing: 0.5, whiteSpace: "nowrap",
  background: on ? "linear-gradient(135deg,#ff4fd8,#7a5cff)" : "rgba(255,255,255,0.07)",
  border: "1px solid rgba(255,255,255,0.16)", color: "#fff",
});
export function MRow({ title, hint, dim, children }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "9px 0",
      borderBottom: "1px solid rgba(255,255,255,0.07)", opacity: dim ? 0.38 : 1, pointerEvents: dim ? "none" : "auto" }}>
      <div><div style={{ fontSize: 13, opacity: 0.92 }}>{title}</div>{hint && <div style={{ fontSize: 11, opacity: 0.5, marginTop: 1 }}>{hint}</div>}</div>
      <div style={{ display: "flex", gap: 5, flexShrink: 0, alignItems: "center" }}>{children}</div>
    </div>
  );
}
export function MToggle({ c, k, title, hint, dim }) {
  const on = c.cfg[k];
  return (
    <MRow title={title} hint={hint} dim={dim}>
      <div onClick={() => c.set(k, !on)} style={{ width: 40, height: 22, borderRadius: 11, cursor: "pointer", position: "relative",
        background: on ? "linear-gradient(135deg,#ff4fd8,#7a5cff)" : "rgba(255,255,255,0.14)", transition: "background 0.2s" }}>
        <div style={{ position: "absolute", top: 3, left: on ? 21 : 3, width: 16, height: 16, borderRadius: 8,
          background: "#fff", transition: "left 0.2s", boxShadow: "0 1px 4px rgba(0,0,0,0.4)" }} />
      </div>
    </MRow>
  );
}
export function MSeg({ c, k, opts, title, hint, dim }) {
  return (
    <MRow title={title} hint={hint} dim={dim}>
      {opts.map(([v, t]) => <div key={String(v)} style={mSeg(c.cfg[k] === v)} onClick={() => c.set(k, v)}>{t}</div>)}
    </MRow>
  );
}
