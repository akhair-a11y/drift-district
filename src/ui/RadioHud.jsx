import React, { useEffect, useState } from "react";
import { audioInfo } from "../game/37-audio.js";
import { session } from "../game/05-player.js";

// The car radio on the HUD: station and song while you're in a vehicle and the radio is playing
// (Settings > Camera & HUD > Radio on HUD turns it off). Reads the sound manager twice a second.
export function RadioHud({ cfg, glassStyle }) {
  const [s, setS] = useState(null);
  useEffect(() => {
    const id = setInterval(() => {
      const i = audioInfo(), inCar = session && session.mode === "drive";
      setS(inCar && i.ready && (i.title || i.radioOff) ? { name: i.radioOff && !i.chase ? "RADIO OFF" : i.playing, title: i.radioOff && !i.chase ? "" : i.title } : null);
    }, 500);
    return () => clearInterval(id);
  }, []);
  if (!s || cfg.radioHud === false) return null;
  return (
    <div data-radio-hud="" style={{
      ...glassStyle, position: "absolute", right: 20, bottom: 122, padding: "6px 12px", maxWidth: 260, pointerEvents: "none",
      textAlign: "right", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
    }}>
      <div style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.6, color: "#ffd38a" }}>{s.name}</div>
      {s.title ? <div style={{ fontSize: 11, opacity: 0.75, marginTop: 1, color: "#fff3df", overflow: "hidden", textOverflow: "ellipsis" }}>{s.title}</div> : null}
    </div>
  );
}
