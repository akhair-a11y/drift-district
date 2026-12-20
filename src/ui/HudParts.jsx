// Small building blocks for the HUD (stage 18.3): icons and labelled meter rows.
import React from "react";
import { HC, HUD_MONO } from "./hudTheme.js";

const PATHS = {
  heart: "M12 20.5s-7.2-4.4-9.2-9C1.4 8.1 3.4 4.8 6.6 4.8c2 0 3.5 1.1 5.4 3.2 1.9-2.1 3.4-3.2 5.4-3.2 3.2 0 5.2 3.3 3.8 6.7-2 4.6-9.2 9-9.2 9z",
  shield: "M12 2.5l7.5 2.8v5.8c0 4.8-3.2 8.9-7.5 10.4-4.3-1.5-7.5-5.6-7.5-10.4V5.3z",
  bolt: "M13.2 2.5L4.8 13.6h6.1l-1.1 7.9 8.4-11.1h-6.1z",
  run: "M14 4.2a1.9 1.9 0 1 1-3.8 0 1.9 1.9 0 0 1 3.8 0zM9.6 8.2l3.6-.8 2.6 3.4 3 .8-.5 1.8-3.8-1-1.2-1.4-1 3.4 2.8 2.6-.6 5.3h-2l.5-4.2-2.7-2.2-1.3 3.4-4.7 1.6-.6-1.8 3.8-1.4 1.6-5.2-1.4.4-1.2 2.6-1.8-.8 1.6-3.4z",
  car: "M5.2 10.6l1.6-4.2A2 2 0 0 1 8.7 5h6.6a2 2 0 0 1 1.9 1.4l1.6 4.2h.7a1 1 0 0 1 1 1v5.2h-2V19h-3v-2.2H8.5V19h-3v-2.2h-2v-5.2a1 1 0 0 1 1-1zM7.4 10.6h9.2l-1.2-3.4H8.6zM7 14.6a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4zm10 0a1.2 1.2 0 1 0 0-2.4 1.2 1.2 0 0 0 0 2.4z",
  flame: "M12.2 2.4c.6 3.6 5.6 5.4 5.6 10.6A5.8 5.8 0 0 1 6.2 13c0-3 1.7-4.6 2.4-7 1.3 1.2 2 2.7 2 4.4 1.4-1.9 1.9-4.6 1.6-8z",
};
export function Icon({ name, size = 13, color = HC.dim, style }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: "block", flexShrink: 0, ...style }}>
      <path d={PATHS[name]} fill={color} fillRule="evenodd" />
    </svg>
  );
}
// one labelled bar: icon, track with a fill (the game sets the fill's width through barRef), optional number
export function MeterRow({ icon, iconColor, barRef, rowRef, txtRef, fill, height = 6, rowStyle, barStyle }) {
  return (
    <div ref={rowRef} style={{ display: "flex", alignItems: "center", gap: 7, transition: "opacity 0.35s", ...rowStyle }}>
      <Icon name={icon} color={iconColor} />
      <div style={{ flex: 1, height, borderRadius: height, background: HC.track, overflow: "hidden" }}>
        <div ref={barRef} style={{ height: "100%", width: "100%", borderRadius: height, background: fill, transition: "width 0.2s", ...barStyle }} />
      </div>
      {txtRef && <span ref={txtRef} style={{ width: 24, textAlign: "right", fontFamily: HUD_MONO, fontSize: 11, fontWeight: 800, color: HC.text }}>100</span>}
    </div>
  );
}

// Keep the driving view clear. Show at most three teammates, prioritizing
// anyone in danger. The Online panel always has the complete roster.
export function CrewStatus({ net }) {
  if (net.state !== "on" || !net.crew?.members.length) return null;
  const peers = net.peers.filter(p => net.crew.members.includes(p.id));
  if (!peers.length) return null;
  const leader = peers.find(p => p.id === net.crew.members[0]);
  const goal = leader?.goal || peers.find(p => p.goal)?.goal;
  const pin = peers.find(p => p.pin);
  if (peers.length > 3) peers.sort((a, b) => (a.hp ?? Infinity) - (b.hp ?? Infinity));
  const clip = { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
  return (
    <div aria-label="Crew" style={{ background: "rgba(10,14,21,.72)", borderRadius: 8, padding: "6px 9px",
      width: "min(178px, 38vw)", pointerEvents: "none", fontSize: 11, fontWeight: 650, color: HC.cream }}>
      {peers.slice(0, 3).map(p => {
        const color = p.hp <= 25 ? HC.bad : p.hp <= 50 ? HC.warn : HC.good;
        return (
          <div key={p.id} style={{ display: "grid", gridTemplateColumns: "1fr 29% 28px", alignItems: "center", gap: 5, height: 17 }}>
            <span style={clip}>{p.name}</span>
            <div style={{ height: 4, borderRadius: 2, background: "#ffffff30", overflow: "hidden" }}>
              <div style={{ height: "100%", width: Math.min(100, p.hp ?? 0) + "%", background: color, transition: "width .18s" }} />
            </div>
            <span style={{ color, textAlign: "right", fontFamily: HUD_MONO }}>{p.hp ?? "—"}</span>
          </div>
        );
      })}
      {peers.length > 3 && <div style={{ color: HC.dim }}>+{peers.length - 3} in Online</div>}
      {(pin || goal) && <div style={{ marginTop: 3, color: HC.cyan, lineHeight: 1.25, display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 2, overflow: "hidden", overflowWrap: "anywhere" }}>
        {pin ? "Pin · " + pin.pin.label : goal}
      </div>}
    </div>
  );
}
