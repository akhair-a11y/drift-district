import React, { useEffect, useRef, useState } from "react";
import { audioInfo } from "../game/37-audio.js";
import { session } from "../game/05-player.js";
import { HC } from "./hudTheme.js";

// The car radio on the HUD: the station and song show for a few seconds when you get in, change
// station or a new song starts, then fade (Settings > Camera & HUD > Radio on HUD turns it off).
// Reads the sound manager twice a second. It sits in the bottom-right stack above the speedometer.
export const RADIO_SHOW_S = 6;
export function RadioHud({ cfg, glassStyle }) {
  const [s, setS] = useState(null);
  const seen = useRef({ key: "", at: 0 });
  useEffect(() => {
    const id = setInterval(() => {
      const i = audioInfo(), inCar = session && session.mode === "drive";
      const cur = inCar && i.ready && (i.title || i.radioOff) ? { name: i.radioOff && !i.chase ? "RADIO OFF" : i.playing, title: i.radioOff && !i.chase ? "" : i.title } : null;
      const key = cur ? cur.name + "|" + cur.title : "";
      const now = Date.now() / 1000;
      if (key !== seen.current.key) seen.current = { key, at: now };
      setS(cur ? { ...cur, on: now - seen.current.at < RADIO_SHOW_S } : null);
    }, 500);
    return () => clearInterval(id);
  }, []);
  if (!s || cfg.radioHud === false) return null;
  return (
    <div data-radio-hud="" style={{
      ...glassStyle, padding: "6px 12px", maxWidth: 260, pointerEvents: "none", display: "flex", alignItems: "center", gap: 9,
      textAlign: "right", whiteSpace: "nowrap", overflow: "hidden", opacity: s.on ? 1 : 0, transition: "opacity 0.6s",
    }}>
      <svg width="14" height="14" viewBox="0 0 24 24" style={{ flexShrink: 0 }}>
        <path d="M9 18.5a3 3 0 1 1-2-2.8V5.2l12-2.6v12.9a3 3 0 1 1-2-2.8V7.1l-8 1.8z" fill={HC.gold} />
      </svg>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.6, color: HC.gold }}>{s.name}</div>
        {s.title ? <div style={{ fontSize: 11, color: HC.dim, marginTop: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{s.title}</div> : null}
      </div>
    </div>
  );
}
