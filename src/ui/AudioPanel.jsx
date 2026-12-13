import React, { useEffect, useState } from "react";
import { MRow, MSeg, MToggle, mSeg } from "./menuParts.jsx";
import { STATIONS } from "../game/audio-music.js";
import { audioInfo, nextSong, uiBeep, unlockAudio } from "../game/37-audio.js";

// Settings > Audio: volumes, the radio stations and how the music plays
export function AudioPanel({ cfg, setCfg, head }) {
  const set = (k, v) => setCfg((c) => ({ ...c, [k]: v }));
  const c = { cfg, set };
  const [info, setInfo] = useState(() => audioInfo());
  useEffect(() => { const id = setInterval(() => setInfo(audioInfo()), 500); return () => clearInterval(id); }, []);
  const slider = (k, title, hint, d) => (
    <MRow title={title} hint={(hint ? hint + " · " : "") + Math.round((cfg[k] ?? d) * 100) + "%"}>
      <input type="range" min={0} max={1} step={0.01} value={cfg[k] ?? d} onChange={(e) => set(k, +e.target.value)}
        style={{ width: 190, accentColor: "#ff4fd8" }} />
    </MRow>
  );
  const st = (cfg.station | 0) % STATIONS.length;
  return <>
    <div style={{ ...head, marginTop: 4 }}>VOLUME</div>
    {slider("volMaster", "Master", "", 0.8)}
    {slider("volMusic", "Music", "Radio and chase music", 0.6)}
    {slider("volSfx", "Effects", "Guns, explosions, crashes, fights, footsteps", 0.9)}
    {slider("volVeh", "Vehicles", "Engines, tyres, sirens, helicopters", 0.85)}
    {slider("volEnv", "Ambience", "Rain, wind, passing traffic", 0.75)}
    {slider("volUi", "Interface", "Menus, map, wanted alerts", 0.7)}
    <MRow title="Test sound" hint={info.ready ? "Plays a short chime at the current volume" : "Sound starts after your first click or key press"}>
      <div style={mSeg(false)} onClick={() => { unlockAudio(); setTimeout(() => uiBeep("open"), 60); }}>PLAY</div>
    </MRow>

    <div style={head}>MUSIC</div>
    <MSeg c={c} k="musicMode" title="Music plays" hint={cfg.musicMode === "vehicle" ? "Only in vehicles, like a car radio" : cfg.musicMode === "off" ? "No music" : "Everywhere, on foot too"}
      opts={[["always", "ALWAYS"], ["vehicle", "IN VEHICLES"], ["off", "OFF"]]} />
    <MToggle c={c} k="chaseMusic" title="Chase music" hint="Switches to fast music from 2 wanted stars until you lose the police" />
    <MRow title="Now playing" hint={info.title ? `${info.playing} · ${info.title}` : "Nothing"}>
      <div style={mSeg(false)} onClick={() => nextSong()}>NEXT SONG</div>
    </MRow>
    <div style={{ fontSize: 11, opacity: 0.5, margin: "10px 0 6px" }}>Stations · in game press N for the next one, past the last one to turn the radio off (SHIFT + N: previous). Every song is composed by the game, so they never run out.</div>
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
      {STATIONS.map((s, i) => (
        <div key={s.id} onClick={() => setCfg((o) => ({ ...o, station: i, radioOff: false }))} style={{ padding: "10px 12px", borderRadius: 10, cursor: "pointer",
          background: st === i && !cfg.radioOff ? "linear-gradient(135deg,rgba(255,79,216,0.35),rgba(122,92,255,0.35))" : "rgba(255,255,255,0.06)",
          border: st === i && !cfg.radioOff ? "1px solid rgba(255,140,230,0.8)" : "1px solid rgba(255,255,255,0.12)" }}>
          <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.8 }}>{s.name}</div>
          <div style={{ fontSize: 11, opacity: 0.6, marginTop: 2 }}>{s.genre}</div>
        </div>
      ))}
      <div onClick={() => set("radioOff", true)} style={{ padding: "10px 12px", borderRadius: 10, cursor: "pointer",
        background: cfg.radioOff ? "linear-gradient(135deg,rgba(255,79,216,0.35),rgba(122,92,255,0.35))" : "rgba(255,255,255,0.06)",
        border: cfg.radioOff ? "1px solid rgba(255,140,230,0.8)" : "1px solid rgba(255,255,255,0.12)" }}>
        <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 0.8 }}>RADIO OFF</div>
        <div style={{ fontSize: 11, opacity: 0.6, marginTop: 2 }}>Chase music still plays if it's on</div>
      </div>
    </div>

    <div style={head}>OTHER</div>
    <MToggle c={c} k="bgMute" title="Mute in the background" hint="Silence the game while its tab or window isn't in front" />
  </>;
}
