import React, { useState, useEffect, useRef } from "react";
import { T } from "./hudTheme.js";
import { BIND_DEFS, BIND_LABEL, DEFAULT_BINDS, keyLabel, CONTROLS } from "../config.js";
import { mSeg } from "./menuParts.jsx";

export function ControlsPanel({ cfg, setCfg, head, btn, kbd }) {
  const [sub, setSub] = useState(0);
  const [listen, setListen] = useState(null);
  const binds = { ...DEFAULT_BINDS, ...(cfg.binds || {}) };
  useEffect(() => {
    if (!listen) return;
    const onKey = (e) => {
      e.preventDefault(); e.stopImmediatePropagation();
      if (e.code === "Escape") { setListen(null); return; }
      if (e.code === "KeyP") return;   // reserved for pause
      setCfg((c) => {
        const b = { ...(c.binds || DEFAULT_BINDS) };
        const old = b[listen];
        for (const id in b) if (id !== listen && b[id] === e.code) b[id] = old;   // swap with whatever used it
        b[listen] = e.code;
        return { ...c, binds: b };
      });
      setListen(null);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [listen, setCfg]);
  const chip = (id) => (
    <span key={id} title={BIND_LABEL[id] + " — click, then press a key"} onClick={() => setListen(listen === id ? null : id)}
      style={{ ...kbd, cursor: "pointer", marginRight: 4, display: "inline-block",
        background: listen === id ? T.accent : binds[id] !== DEFAULT_BINDS[id] ? "rgba(233,196,106,0.16)" : kbd.background,
        color: listen === id ? T.onAccent : undefined,
        outline: listen === id ? "none" : "1px dashed rgba(255,255,255,0.28)", outlineOffset: 1 }}>
      {listen === id ? "PRESS A KEY…" : id === "radio" && binds.radio === "KeyN" ? ". ," : keyLabel(binds[id])}
    </span>
  );
  const [group, list] = CONTROLS[sub];
  const changed = BIND_DEFS.some(([id, , d]) => binds[id] !== d);
  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginBottom: 12 }}>
        {CONTROLS.map(([g], i) => (
          <div key={g} style={mSeg(i === sub)} onClick={() => { setSub(i); setListen(null); }}>{g.toUpperCase()}</div>
        ))}
      </div>
      {/* 33.6: the menu key (fixed) and where the radio went */}
      <div data-controls-menu style={{ display: "flex", gap: 14, padding: "6px 0 10px", fontSize: 13, alignItems: "center", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ width: 170, flexShrink: 0 }}><span style={kbd}>N</span></div>
        <div style={{ opacity: 0.85 }}>Menu: map, jobs, online, garage, homes, stats, style and settings (the radio moved to . and ,)</div>
      </div>
      <div style={{ ...head, marginTop: 2 }}>{group.toUpperCase()} · CLICK A KEY TO CHANGE IT</div>
      {list.map(([k, d], i) => (
        <div key={i} style={{ display: "flex", gap: 14, padding: "6px 0", borderBottom: "1px solid rgba(255,255,255,0.06)", fontSize: 13, alignItems: "center" }}>
          <div style={{ width: 170, flexShrink: 0 }}>{Array.isArray(k) ? k.map(chip) : <span style={kbd}>{k}</span>}</div>
          <div style={{ opacity: 0.85 }}>{d}</div>
        </div>
      ))}
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 14 }}>
        <button style={{ ...btn(), width: "auto", padding: "8px 14px", fontSize: 10, opacity: changed ? 1 : 0.45 }}
          onClick={() => { setListen(null); setCfg((c) => ({ ...c, binds: { ...DEFAULT_BINDS } })); }}>RESET ALL KEYS</button>
        <div style={{ fontSize: 11, opacity: 0.5 }}>Esc cancels. Picking a key that's already used swaps the two. Settings are saved in this browser.</div>
      </div>
    </div>
  );
}
