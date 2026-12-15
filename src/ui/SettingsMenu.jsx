import React, { useState, useEffect, useRef } from "react";
import { DEFAULT_CFG } from "../config.js";
import { ControlsPanel } from "./ControlsPanel.jsx";
import { mSeg, MRow, MToggle, MSeg } from "./menuParts.jsx";
import { OnlinePanel } from "./OnlinePanel.jsx";
import { CharacterPanel } from "./CharacterPanel.jsx";
import { AudioPanel } from "./AudioPanel.jsx";
import { previewGrab } from "../game/21-graphics.js";
import { T, HUD_FONT, menuHead, btnStyle, RANGE_ACCENT } from "./hudTheme.js";
import { TAB_ICONS, UiIcon, Ico } from "./ui-icons.jsx";

export function SettingsMenu({ cfg, setCfg, tab, setTab, api, info, setInfo, onClose, glass, kbd, net, name, setName, look, setLook }) {
  const set = (k, v) => setCfg((c) => ({ ...c, [k]: v }));
  const ultra = cfg.quality === "ultra";
  const tabs = [["online", "Online"], ["loadout", "Loadout"], ["graphics", "Graphics"], ["audio", "Audio"], ["display", "Camera & HUD"], ["world", "World"], ["controls", "Controls"]];
  const c = { cfg, set };
  const seg = mSeg;
  const head = menuHead;   // R25 minimal look (hudTheme.js)
  const hh = Math.floor(info.tod), mm = Math.floor((info.tod % 1) * 60);
  // buttons: btn() is a quiet outline; any truthy argument (old callers passed a colour) makes the one light button
  const btn = (accent) => btnStyle(accent === "danger" ? "danger" : accent ? "primary" : undefined);
  const railBtn = { ...btn(), display: "flex", alignItems: "center", justifyContent: "center", gap: 8 };

  return (
    <div onMouseDown={(e) => e.target === e.currentTarget && (tab === "character" ? previewGrab(e, onClose) : onClose())}
      style={{ position: "absolute", inset: 0,
        background: tab === "character" ? "linear-gradient(90deg, rgba(6,7,9,0.55) 0%, rgba(6,7,9,0.15) 55%, rgba(6,7,9,0) 100%)" : T.scrim,
        backdropFilter: tab === "character" ? "none" : "blur(4px)", WebkitBackdropFilter: tab === "character" ? "none" : "blur(4px)",
        display: "flex", alignItems: "center", justifyContent: tab === "character" ? "flex-start" : "center", paddingLeft: tab === "character" ? "3vw" : 0,
        animation: "fadeIn 0.25s ease", zIndex: 20, cursor: tab === "character" ? "grab" : "default" }}>
      <div className="ddmenu" style={{ ...glass, pointerEvents: "auto", background: T.panelSolid, width: tab === "character" ? "min(600px, 94vw)" : "min(780px, 94vw)", height: "min(580px, 90vh)",
        display: "flex", overflow: "hidden", borderRadius: 14, border: `1px solid ${T.line}`, boxShadow: "0 24px 60px rgba(0,0,0,0.5)", fontFamily: HUD_FONT }}>
        {/* tab rail */}
        <div className="ddrail" style={{ width: 196, flexShrink: 0, padding: "22px 12px 14px", borderRight: `1px solid ${T.line}`,
          display: "flex", flexDirection: "column", gap: 2 }}>
          <div className="ddrail-title" style={{ padding: "0 10px", marginBottom: 18 }}>
            <div style={{ fontWeight: 600, fontSize: 16, letterSpacing: 0.2, color: T.text }}>{net.state === "on" ? "Menu" : "Paused"}</div>
            <div style={{ fontSize: 10.5, letterSpacing: 1.6, color: T.faint, marginTop: 3 }}>DRIFT DISTRICT</div>
          </div>
          <div className="ddtabs" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {tabs.map(([id, t]) => (
              <div key={id} className="ddtab" onClick={() => setTab(id)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", borderRadius: T.radiusSm,
                cursor: "pointer", fontSize: 13, fontWeight: tab === id ? 600 : 500, whiteSpace: "nowrap", transition: "background 0.15s, color 0.15s",
                color: tab === id ? T.text : T.dim, background: tab === id ? T.sel : "transparent" }}>
                <Ico as={TAB_ICONS[id]} size={16} style={{ opacity: tab === id ? 1 : 0.7 }} />{t}
              </div>
            ))}
          </div>
          <div style={{ flex: 1, minHeight: 12 }} />
          <div className="ddrail-btns" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <button style={btnStyle("primary")} onClick={onClose}><span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><Ico as={UiIcon.Play} size={14} />RESUME</span></button>
            {info.inRace ? (
              <button style={railBtn} onClick={() => { api.current && api.current.leaveRace(); onClose(); }}><Ico as={UiIcon.Flag} size={14} />LEAVE RACE</button>
            ) : (
              <button style={railBtn} onClick={() => { api.current && api.current.respawn(); onClose(); }}><Ico as={UiIcon.RotateCcw} size={14} />RESPAWN</button>
            )}
            <button style={{ ...railBtn, border: "1px solid transparent", color: T.faint, fontSize: 11.5, padding: "6px 10px" }} onClick={() => setCfg({ ...DEFAULT_CFG })}>Restore defaults</button>
          </div>
        </div>

        {/* content */}
        <div className="ddcontent" style={{ flex: 1, overflowY: "auto", padding: "14px 26px 22px", minWidth: 0 }}>
          <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: 0.1, margin: "6px 0 4px", color: T.text }}>{(tabs.find(([id]) => id === tab) || [0, tab === "character" ? "Character" : ""])[1]}</div>
          {tab === "online" && <OnlinePanel net={net} api={api} name={name} setName={setName} head={head} btn={btn} />}
          {tab === "character" && <CharacterPanel look={look} setLook={setLook} head={head} btn={btn} />}
          {tab === "loadout" && <>
            <div style={{ ...head, marginTop: 4 }}>WEAPONS · CLICK TO EQUIP</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8, marginTop: 8 }}>
              {(info.items || []).map((w, i) => (
                <div key={w.name} onClick={() => { if (!w.owned || !api.current) return; api.current.selectWeapon(i); setInfo(api.current.state()); }}
                  style={{ padding: "10px 12px", borderRadius: T.radiusSm, cursor: w.owned ? "pointer" : "default", opacity: w.owned ? 1 : 0.35,
                    background: info.cur === i ? T.sel : "transparent",
                    border: `1px solid ${info.cur === i ? T.lineStrong : T.line}` }}>
                  <div style={{ fontSize: 10, color: T.faint, fontWeight: 600 }}>{i + 1}</div>
                  <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: 0.3 }}>{w.name}</div>
                  <div style={{ fontSize: 11, opacity: 0.65, marginTop: 2, fontFamily: "ui-monospace, Menlo, monospace" }}>
                    {!w.owned ? "not found yet" : w.melee ? "melee" : `${w.mag} / ${w.res}`}
                  </div>
                </div>
              ))}
            </div>
            <div style={{ fontSize: 11.5, color: T.faint, marginTop: 12 }}>Find more weapons at the glowing rings around the city. In game: Q or 1 to 6 pick a weapon, TAB swaps back to your last one.</div>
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
                style={{ width: 180, accentColor: RANGE_ACCENT }} />
            </MRow>
            <MRow title="Aim sensitivity" hint={"While aiming (RMB) or scoped · " + (cfg.aimSens ?? 0.72).toFixed(2) + "×"} dim={!cfg.mouseCam}>
              <input type="range" min={0.15} max={1.6} step={0.05} value={cfg.aimSens ?? 0.72} onChange={(e) => set("aimSens", +e.target.value)}
                style={{ width: 180, accentColor: RANGE_ACCENT }} />
            </MRow>
            <MRow title="Vehicle camera sensitivity" hint={(cfg.carSens ?? 1).toFixed(2) + "×"} dim={!cfg.mouseCam}>
              <input type="range" min={0.2} max={2.5} step={0.05} value={cfg.carSens ?? 1} onChange={(e) => set("carSens", +e.target.value)}
                style={{ width: 180, accentColor: RANGE_ACCENT }} />
            </MRow>
            <MRow title="Mouse steering sensitivity" hint={"Hold LMB + mouse to steer · " + (cfg.steerSens ?? 1).toFixed(2) + "×"} dim={!cfg.mouseCam}>
              <input type="range" min={0.2} max={2.5} step={0.05} value={cfg.steerSens ?? 1} onChange={(e) => set("steerSens", +e.target.value)}
                style={{ width: 180, accentColor: RANGE_ACCENT }} />
            </MRow>
            <div style={head}>CAMERA</div>
            <MRow title="Field of view" hint={(cfg.fov > 0 ? "+" : "") + cfg.fov + "° from default"}>
              <input type="range" min={-10} max={20} step={1} value={cfg.fov} onChange={(e) => set("fov", +e.target.value)}
                style={{ width: 180, accentColor: RANGE_ACCENT }} />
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
                style={{ width: 200, accentColor: RANGE_ACCENT }} />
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
