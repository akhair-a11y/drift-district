import React, { useState, useEffect, useRef } from "react";

export function WeaponWheel({ data, sel, onPick }) {
  const [hi, setHi] = useState(data.cur);
  const n = data.items.length, R = 150;
  const move = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    if (Math.hypot(x, y) < 40) return;
    let a = Math.atan2(x, -y); if (a < 0) a += Math.PI * 2;
    const i = Math.round(a / ((Math.PI * 2) / n)) % n;
    if (data.items[i].owned) { setHi(i); sel.current = i; }
  };
  const shown = data.hi != null ? data.hi : hi;
  const it = data.items[shown] || data.items[data.cur];
  return (
    <div onMouseMove={move} onMouseDown={() => onPick(shown)} style={{ position: "absolute", inset: 0, zIndex: 15, cursor: "pointer",
      background: "radial-gradient(circle at center, rgba(10,8,24,0.35) 0%, rgba(10,8,24,0.6) 60%)", animation: "fadeIn 0.12s ease" }}>
      <div style={{ position: "absolute", left: "50%", top: "50%", width: 0, height: 0 }}>
        {data.items.map((w, i) => {
          const a = (i / n) * Math.PI * 2, x = Math.sin(a) * R, y = -Math.cos(a) * R, on = i === shown;
          return (
            <div key={w.name} style={{ position: "absolute", left: x - 56, top: y - 34, width: 112, height: 68, borderRadius: 14,
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2,
              background: on ? "linear-gradient(135deg,#ff4fd8,#7a5cff)" : "rgba(18,16,38,0.72)",
              border: on ? "1px solid rgba(255,255,255,0.7)" : "1px solid rgba(255,255,255,0.16)",
              boxShadow: on ? "0 0 24px rgba(255,79,216,0.55)" : "none", opacity: w.owned ? 1 : 0.28, color: "#fff",
              transform: on ? "scale(1.08)" : "none", transition: "transform 0.1s, background 0.1s" }}>
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 0.6, textAlign: "center", lineHeight: 1.1 }}>{w.name}</div>
              <div style={{ fontSize: 10, opacity: 0.75, fontFamily: "ui-monospace, Menlo, monospace" }}>
                {!w.owned ? "—" : w.txt ? w.txt : w.melee ? "melee" : `${w.mag}/${w.res}`}
              </div>
            </div>
          );
        })}
        <div style={{ position: "absolute", left: -72, top: -72, width: 144, height: 144, borderRadius: "50%", background: "rgba(14,12,30,0.72)",
          border: "1px solid rgba(255,255,255,0.14)", backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }} />
        <div style={{ position: "absolute", left: -60, top: -30, width: 120, height: 60, textAlign: "center", color: "#fff" }}>
          <div style={{ fontSize: 10, letterSpacing: 2, opacity: 0.55 }}>EQUIP</div>
          <div style={{ fontSize: 14, fontWeight: 900, letterSpacing: 0.8 }}>{it ? it.name : ""}</div>
          <div style={{ fontSize: 10, opacity: 0.5, marginTop: 2 }}>release TAB</div>
        </div>
      </div>
    </div>
  );
}
