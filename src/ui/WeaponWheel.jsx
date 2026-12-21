import React, { useState } from "react";

// The weapon wheel. On foot it shows the six carry slots (36.2: melee, pistol, SMG, shotgun, rifle, heavy; one weapon
// each, fists when the melee slot is empty), each with what it holds and its rounds; in a helicopter, its guns.
// data.slots: [{ label, wi, name, owned, mag, res, melee, more }] (20-weapons.js carrySlots); data.items: the
// helicopter's guns (or, from an older game state, every weapon). onPick gets a weapon number (data.cur's kind).
export function WeaponWheel({ data, sel, onPick }) {
  const slots = Array.isArray(data.slots) && data.slots.length ? data.slots : null;
  const list = slots || data.items;
  const pickOf = (i) => (slots ? (slots[i] && slots[i].wi >= 0 ? slots[i].wi : null) : i);
  const idxOf = (wi) => (slots ? Math.max(0, slots.findIndex((s) => s.wi === wi)) : wi);
  const [hi, setHi] = useState(idxOf(data.cur));
  const n = list.length, R = 150;
  const move = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - (r.left + r.width / 2), y = e.clientY - (r.top + r.height / 2);
    if (Math.hypot(x, y) < 40) return;
    let a = Math.atan2(x, -y); if (a < 0) a += Math.PI * 2;
    const i = Math.round(a / ((Math.PI * 2) / n)) % n;
    if (list[i].owned) { setHi(i); sel.current = pickOf(i); }
  };
  const shown = data.hi != null ? idxOf(data.hi) : hi;
  const it = list[shown] || list[idxOf(data.cur)];
  return (
    <div onMouseMove={move} onMouseDown={() => onPick(pickOf(shown))} style={{ position: "absolute", inset: 0, zIndex: 15, cursor: "pointer",
      background: "radial-gradient(circle at center, rgba(10,8,24,0.35) 0%, rgba(10,8,24,0.6) 60%)", animation: "fadeIn 0.12s ease" }}>
      <div style={{ position: "absolute", left: "50%", top: "50%", width: 0, height: 0 }}>
        {list.map((w, i) => {
          const a = (i / n) * Math.PI * 2, x = Math.sin(a) * R, y = -Math.cos(a) * R, on = i === shown;
          return (
            <div key={(w.label || "") + w.name + i} data-slot={w.label || undefined} style={{ position: "absolute", left: x - 56, top: y - 34, width: 112, height: 68, borderRadius: 14,
              display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2,
              background: on ? "linear-gradient(135deg,#ff4fd8,#7a5cff)" : "rgba(18,16,38,0.72)",
              border: on ? "1px solid rgba(255,255,255,0.7)" : "1px solid rgba(255,255,255,0.16)",
              boxShadow: on ? "0 0 24px rgba(255,79,216,0.55)" : "none", opacity: w.owned ? 1 : 0.28, color: "#fff",
              transform: on ? "scale(1.08)" : "none", transition: "transform 0.1s, background 0.1s" }}>
              {w.label && <div style={{ fontSize: 9, letterSpacing: 1.4, opacity: 0.55 }}>{w.label}</div>}
              <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 0.6, textAlign: "center", lineHeight: 1.1 }}>{w.name}{w.more ? ` +${w.more}` : ""}</div>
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
