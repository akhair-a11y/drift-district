import React, { useState, useEffect, useRef } from "react";
import { T, HUD_FONT } from "./hudTheme.js";

// R25 minimal menu parts: quiet rows on hairlines, a light pill for the chosen option, a plain switch.
export const mSeg = (on) => ({
  padding: "6px 12px", borderRadius: T.radiusSm, cursor: "pointer", fontSize: 12, fontWeight: on ? 600 : 500, letterSpacing: 0.3, whiteSpace: "nowrap",
  fontFamily: HUD_FONT, transition: "background 0.15s, color 0.15s",
  background: on ? T.accent : "transparent", color: on ? T.onAccent : T.dim,
  border: `1px solid ${on ? T.accent : T.line}`,
});
export function MRow({ title, hint, dim, children }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "11px 0", flexWrap: "wrap",
      borderBottom: `1px solid ${T.line}`, opacity: dim ? 0.38 : 1, pointerEvents: dim ? "none" : "auto" }}>
      <div style={{ minWidth: 0, flex: "1 1 180px" }}>
        <div style={{ fontSize: 13.5, fontWeight: 500, color: T.text }}>{title}</div>
        {hint && <div style={{ fontSize: 11.5, color: T.faint, marginTop: 2, lineHeight: 1.35 }}>{hint}</div>}
      </div>
      <div style={{ display: "flex", gap: 5, flexShrink: 0, alignItems: "center", flexWrap: "wrap" }}>{children}</div>
    </div>
  );
}
export function MToggle({ c, k, title, hint, dim }) {
  const on = c.cfg[k];
  return (
    <MRow title={title} hint={hint} dim={dim}>
      <div role="switch" aria-checked={!!on} onClick={() => c.set(k, !on)} style={{ width: 36, height: 20, borderRadius: 10, cursor: "pointer", position: "relative",
        background: on ? T.accent : "rgba(255,255,255,0.12)", transition: "background 0.18s" }}>
        <div style={{ position: "absolute", top: 3, left: on ? 19 : 3, width: 14, height: 14, borderRadius: 7,
          background: on ? T.onAccent : "rgba(242,242,239,0.75)", transition: "left 0.18s, background 0.18s" }} />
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
