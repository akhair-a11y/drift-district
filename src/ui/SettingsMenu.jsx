import React, { useState, useEffect, useRef } from "react";
import { DEFAULT_CFG } from "../config.js";
import { ControlsPanel } from "./ControlsPanel.jsx";
import { mSeg, MRow, MToggle, MSeg } from "./menuParts.jsx";
import { OnlinePanel } from "./OnlinePanel.jsx";
import { CharacterPanel } from "./CharacterPanel.jsx";
import { AudioPanel } from "./AudioPanel.jsx";
import { previewGrab } from "../game/21-graphics.js";

export function SettingsMenu({ cfg, setCfg, tab, setTab, api, info, setInfo, onClose, glass, kbd, net, name, setName, look, setLook }) {
  const set = (k, v) => setCfg((c) => ({ ...c, [k]: v }));
  const ultra = cfg.quality === "ultra";
  const tabs = [["online", "Online"], ["loadout", "Loadout"], ["graphics", "Graphics"], ["audio", "Audio"], ["display", "Camera & HUD"], ["world", "World"], ["controls", "Controls"]];
  const c = { cfg, set };
  const seg = mSeg;
  const head = { fontSize: 10, letterSpacing: 2.5, opacity: 0.55, fontWeight: 700, marginTop: 16, marginBottom: 2 };
  const hh = Math.floor(info.tod), mm = Math.floor((info.tod % 1) * 60);
  const btn = (accent) => ({ padding: "10px 16px", borderRadius: 10, fontWeight: 800, fontSize: 12, letterSpacing: 1.2, cursor: "pointer",
    color: "#fff", background: accent || "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.18)" });

  return (
    <div onMouseDown={(e) => e.target === e.currentTarget && (tab === "character" ? previewGrab(e, onClose) : onClose())}
      style={{ position: "absolute", inset: 0,
        background: tab === "character" ? "linear-gradient(90deg, rgba(8,6,20,0.55) 0%, rgba(8,6,20,0.15) 55%, rgba(8,6,20,0) 100%)" : "rgba(8,6,20,0.45)",
        backdropFilter: tab === "character" ? "none" : "blur(3px)", WebkitBackdropFilter: tab === "character" ? "none" : "blur(3px)",
        display: "flex", alignItems: "center", justifyContent: tab === "character" ? "flex-start" : "center", paddingLeft: tab === "character" ? "3vw" : 0,
        animation: "fadeIn 0.25s ease", zIndex: 20, cursor: tab === "character" ? "grab" : "default" }}>
      <div style={{ ...glass, pointerEvents: "auto", background: "rgba(18,16,38,0.78)", width: tab === "character" ? "min(600px, 94vw)" : "min(760px, 94vw)", height: "min(560px, 88vh)",
        display: "flex", overflow: "hidden", boxShadow: "0 24px 70px rgba(0,0,0,0.55), 0 0 40px rgba(122,92,255,0.15)" }}>
        {/* tab rail */}
        <div style={{ width: 178, flexShrink: 0, padding: "20px 12px", borderRight: "1px solid rgba(255,255,255,0.08)",
          display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ fontStyle: "italic", fontWeight: 900, fontSize: 18, letterSpacing: 2, marginBottom: 2,
            background: "linear-gradient(90deg,#ff7be6,#9fe8ff)", WebkitBackgroundClip: "text", color: "transparent" }}>{net.state === "on" ? "MENU" : "PAUSED"}</div>
          <div style={{ fontSize: 10, letterSpacing: 2, opacity: 0.45, marginBottom: 14 }}>DRIFT DISTRICT</div>
          {tabs.map(([id, t]) => (
            <div key={id} onClick={() => setTab(id)} style={{ padding: "9px 12px", borderRadius: 9, cursor: "pointer", fontSize: 13, fontWeight: 650,
              background: tab === id ? "rgba(255,255,255,0.12)" : "transparent",
              borderLeft: tab === id ? "3px solid #ff4fd8" : "3px solid transparent" }}>{t}</div>
          ))}
          <div style={{ flex: 1 }} />
          <button style={btn("linear-gradient(135deg,#ff4fd8,#7a5cff)")} onClick={onClose}>RESUME</button>
          {info.inRace ? (
            <button style={{ ...btn("linear-gradient(135deg,#ff4f4f,#c0262c)"), marginTop: 6 }} onClick={() => { api.current && api.current.leaveRace(); onClose(); }}>LEAVE RACE</button>
          ) : (
            <button style={{ ...btn(), marginTop: 6 }} onClick={() => { api.current && api.current.respawn(); onClose(); }}>RESPAWN</button>
          )}
          <button style={{ ...btn(), marginTop: 6, fontSize: 10, opacity: 0.75 }} onClick={() => setCfg({ ...DEFAULT_CFG })}>RESTORE DEFAULTS</button>
        </div>

        {/* content */}
        <div style={{ flex: 1, overflowY: "auto", padding: "16px 22px 20px" }}>
          {tab === "online" && <OnlinePanel net={net} api={api} name={name} setName={setName} head={head} btn={btn} />}
          {tab === "character" && <CharacterPanel look={look} setLook={setLook} head={head} btn={btn} />}
          {tab === "loadout" && <>
            <div style={{ ...head, marginTop: 4 }}>WEAPONS · CLICK TO EQUIP</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8, marginTop: 8 }}>
              {(info.items || []).map((w, i) => (
                <div key={w.name} onClick={() => { if (!w.owned || !api.current) return; api.current.selectWeapon(i); setInfo(api.current.state()); }}
                  style={{ padding: "10px 12px", borderRadius: 10, cursor: w.owned ? "pointer" : "default", opacity: w.owned ? 1 : 0.35,
                    background: info.cur === i ? "linear-gradient(135deg,rgba(255,79,216,0.35),rgba(122,92,255,0.35))" : "rgba(255,255,255,0.06)",
                    border: info.cur === i ? "1px solid rgba(255,140,230,0.8)" : "1px solid rgba(255,255,255,0.12)" }}>
                  <div style={{ fontSize: 10, opacity: 0.5, fontWeight: 700 }}>{i + 1}</div>
                  <div style={{ fontSize: 13, fontWeight: 800, letterSpacing: 0.8 }}>{w.name}</div>
                  <div style={{ fontSize: 11, opacity: 0.65, marginTop: 2, fontFamily: "ui-monospace, Menlo, monospace" }}>
                    {!w.owned ? "not found yet" : w.melee ? "melee" : `${w.mag} / ${w.res}`}
                  </div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 11, opacity: 0.5, marginTop: 12 }}>Find more weapons at the glowing rings around the city. In game: Q or 1 to 6 pick a weapon, TAB swaps back to your last one.</div>
            <div style={{ marginTop: 10 }}>
              <MToggle c={c} k="autoAim" title="Aim assist" hint="On: firing or holding RMB locks onto the nearest threat, fists home in. Off: bullets go exactly where the crosshair is, RMB just aims" />
            </div>
          </>}
          {tab === "graphics" && <>
            <MSeg c={c} k="quality" title="Quality" hint={info.ultraOk ? "ULTRA = post-processing (press G to switch) · CLASSIC = fastest" : "ULTRA needs WebGL2 (not available in this browser)"}
              opts={info.ultraOk ? [["ultra", "ULTRA"], ["classic", "CLASSIC"]] : [["classic", "CLASSIC"]]} />
            <MSeg c={c} k="resScale" title="Render resolution" hint="Auto lowers it when frames run slow" dim={!ultra}
              opts={[["auto", "AUTO"], [1, "100%"], [0.75, "75%"], [0.5, "50%"]]} />
            <MSeg c={c} k="shadows" title="Shadows" opts={[["off", "OFF"], ["normal", "NORMAL"], ["high", "HIGH"]]} />
            <MSeg c={c} k="carModel" title="Car model" hint="Your Ayan GT: NEW is the detailed model, CLASSIC is the old one (to compare)"
              opts={[["new", "NEW"], ["classic", "CLASSIC"]]} />
            <MSeg c={c} k="charModel" title="Character model" hint="Everyone on foot: NEW is the realistic model, CLASSIC is the old one (to compare), BASE is the free fitted body with Sims-style sliders, hair, clothes, shoes and accessories"
              opts={[["new", "NEW"], ["classic", "CLASSIC"], ["base", "BASE"]]} />
            <div style={head}>ULTRA EFFECTS</div>
            <MToggle c={c} k="bloom" title="Bloom" hint="Glow on neon, lamps, tail lights, fire" dim={!ultra} />
            <MToggle c={c} k="motionBlur" title="Motion blur" hint="At speed; your own car stays sharp" dim={!ultra} />
            <MToggle c={c} k="sunFx" title="Sun rays & lens flare" dim={!ultra} />
            <MToggle c={c} k="ao" title="Ambient occlusion" hint="Contact shading at walls, curbs, under cars" dim={!ultra} />
            <MToggle c={c} k="refl" title="Live reflections" hint="Paint, glass and wet roads reflect the city" dim={!ultra} />
            <MToggle c={c} k="film" title="Film grain & vignette" dim={!ultra} />
          </>}

          {tab === "audio" && <AudioPanel cfg={cfg} setCfg={setCfg} head={head} />}

          {tab === "display" && <>
            <div style={{ ...head, marginTop: 4 }}>AIM & MOUSE</div>
            <MToggle c={c} k="autoAim" title="Aim assist" hint="On: firing or holding RMB locks onto the nearest threat, fists home in. Off: bullets go exactly where the crosshair is, RMB just aims" />
            <MToggle c={c} k="mouseCam" title="Mouse look" hint="Click the game to capture the mouse, move it to look around. Esc releases it" />
            <MSeg c={c} k="driveMouse" title="Driving / flying mouse" dim={!cfg.mouseCam}
              hint={cfg.driveMouse === "camera" ? "Mouse moves the camera; hold LMB to steer with it" : "Mouse steers; hold LMB to look around"}
              opts={[["camera", "CAMERA"], ["vehicle", "VEHICLE"]]} />
            <MToggle c={c} k="invertY" title="Invert mouse Y" dim={!cfg.mouseCam} />
            <MRow title="Mouse sensitivity" hint={"Looking around · " + cfg.sens.toFixed(1) + "×"} dim={!cfg.mouseCam}>
              <input type="range" min={0.2} max={3} step={0.05} value={cfg.sens} onChange={(e) => set("sens", +e.target.value)}
                style={{ width: 180, accentColor: "#ff4fd8" }} />
            </MRow>
            <MRow title="Aim sensitivity" hint={"While aiming (RMB) or scoped · " + (cfg.aimSens ?? 0.72).toFixed(2) + "×"} dim={!cfg.mouseCam}>
              <input type="range" min={0.15} max={1.6} step={0.05} value={cfg.aimSens ?? 0.72} onChange={(e) => set("aimSens", +e.target.value)}
                style={{ width: 180, accentColor: "#ff4fd8" }} />
            </MRow>
            <MRow title="Vehicle camera sensitivity" hint={(cfg.carSens ?? 1).toFixed(2) + "×"} dim={!cfg.mouseCam}>
              <input type="range" min={0.2} max={2.5} step={0.05} value={cfg.carSens ?? 1} onChange={(e) => set("carSens", +e.target.value)}
                style={{ width: 180, accentColor: "#ff4fd8" }} />
            </MRow>
            <MRow title="Mouse steering sensitivity" hint={"Hold LMB + mouse to steer · " + (cfg.steerSens ?? 1).toFixed(2) + "×"} dim={!cfg.mouseCam}>
              <input type="range" min={0.2} max={2.5} step={0.05} value={cfg.steerSens ?? 1} onChange={(e) => set("steerSens", +e.target.value)}
                style={{ width: 180, accentColor: "#ff4fd8" }} />
            </MRow>
            <div style={head}>CAMERA</div>
            <MRow title="Field of view" hint={(cfg.fov > 0 ? "+" : "") + cfg.fov + "° from default"}>
              <input type="range" min={-10} max={20} step={1} value={cfg.fov} onChange={(e) => set("fov", +e.target.value)}
                style={{ width: 180, accentColor: "#ff4fd8" }} />
            </MRow>
            <MToggle c={c} k="speedFx" title="Speed effects" hint="FOV kick, edge vignette and colour fringe at speed" />
            <MToggle c={c} k="shake" title="Camera shake" hint="Crashes and explosions" />
            <MSeg c={c} k="units" title="Speed units" opts={[["kmh", "KM/H"], ["mph", "MPH"]]} />
            <div style={head}>HUD</div>
            <MToggle c={c} k="hints" title="Control hints" hint="The small key line in the top-left corner" />
            <MToggle c={c} k="minimap" title="Minimap, health & weapon" />
            <MToggle c={c} k="clock" title="Clock" />
            <MToggle c={c} k="perfHud" title="FPS & ping" hint="Frame rate, and your delay to the game server when online, top right" />
            <MToggle c={c} k="radioHud" title="Radio on HUD" hint="Station and song above the speedometer while you drive" />
            <MToggle c={c} k="camChip" title="Camera mode label" />
          </>}

          {tab === "world" && <>
            <MRow title="Time of day" hint={String(hh).padStart(2, "0") + ":" + String(mm).padStart(2, "0")}>
              <input type="range" min={0} max={23.98} step={0.05} value={info.tod}
                onChange={(e) => { const h = +e.target.value; setInfo((i) => ({ ...i, tod: h })); api.current && api.current.setTod(h); }}
                style={{ width: 200, accentColor: "#ff4fd8" }} />
            </MRow>
            <MRow title="Quick pick">
              {[["Dawn", 6.2], ["Noon", 12.5], ["Sunset", 18.3], ["Night", 22.5]].map(([t, h]) => (
                <div key={t} style={seg(Math.abs(info.tod - h) < 0.05)} onClick={() => { setInfo((i) => ({ ...i, tod: h })); api.current && api.current.setTod(h); }}>{t.toUpperCase()}</div>
              ))}
            </MRow>
            <MSeg c={c} k="timeFlow" title="Time flow" hint="Normal: one game hour every 40 s"
              opts={[[0, "FROZEN"], [0.5, "SLOW"], [1, "NORMAL"], [3, "FAST"]]} />
            <MRow title="Weather" hint="Rain also wets the roads and fogs the distance">
              {[[false, "CLEAR"], [true, "RAIN"]].map(([v, t]) => (
                <div key={t} style={seg(info.rain === v)} onClick={() => { setInfo((i) => ({ ...i, rain: v })); api.current && api.current.setRain(v); }}>{t}</div>
              ))}
            </MRow>
          </>}

          {tab === "controls" && <ControlsPanel cfg={cfg} setCfg={setCfg} head={head} btn={btn} kbd={kbd} />}
        </div>
      </div>
    </div>
  );
}
