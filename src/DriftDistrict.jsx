/*
  DRIFT DISTRICT — open-world Three.js (r128) sandbox.
  This file is the React shell (state, refs, HUD markup). The game lives in ./game/: one ES module
  per feature, each exporting the state it owns, setters for state other files change, its functions,
  and an init() run in order at start-up. ARCHITECTURE.md maps every file.
*/
import React, { useRef, useEffect, useState } from "react";
import { migrateCfg, MODES, PAINTS, RIMS, NEONS, hexCss, DEFAULT_CFG, DEFAULT_LOOK, LOOK_SWATCH, BIND_DEFS, weaponIcon, BIND_LABEL, DEFAULT_BINDS, keyLabel, buildRemap, CONTROLS, CODE_CHARS, newRoomCode, inviteLink, cleanName, inputStyle } from "./config.js";
import { ui } from "./game/ctx.js";
import { init as init00 } from "./game/00-scene.js";
import { init as init01, STYLE_NAME } from "./game/01-city-layout.js";
import { init as init02 } from "./game/02-city-build.js";
import { init as init03 } from "./game/03-time-weather.js";
import { init as init04 } from "./game/04-vehicles.js";
import { init as init05 } from "./game/05-player.js";
import { init as init06 } from "./game/06-skids-input.js";
import { init as init07 } from "./game/07-traffic.js";
import { init as init08 } from "./game/08-peds.js";
import { init as init09 } from "./game/09-carjack.js";
import { init as init10 } from "./game/10-damage-explosions.js";
import { init as init11 } from "./game/11-wanted.js";
import { init as init12 } from "./game/12-police.js";
import { init as init13 } from "./game/13-police-heli-hq.js";
import { init as init14 } from "./game/14-law-loop.js";
import { init as init15 } from "./game/15-services.js";
import { init as init16 } from "./game/16-onfoot-falls.js";
import { init as init17 } from "./game/17-garage-style.js";
import { init as init18 } from "./game/18-combat-core.js";
import { init as init19 } from "./game/19-melee-npc.js";
import { init as init20 } from "./game/20-weapons.js";
import { init as init21, previewGrab } from "./game/21-graphics.js";
import { init as init22 } from "./game/22-game-api.js";
import { init as init23 } from "./game/23-online.js";
import { init as init24 } from "./game/24-parked.js";
import { init as init25 } from "./game/25-passengers.js";
import { init as init26 } from "./game/26-race-core.js";
import { init as init27 } from "./game/27-race-track.js";
import { init as init28 } from "./game/28-race-flow.js";
import { init as init29 } from "./game/29-race-physics.js";
import { init as init30 } from "./game/30-race-tyres.js";
import { init as init31 } from "./game/31-online-sync.js";
import { init as init32 } from "./game/32-maps.js";
import { init as init33 } from "./game/33-input-handlers.js";
import { init as init34 } from "./game/34-vehicle-physics.js";
import { init as init35 } from "./game/35-step.js";
import { init as init36 } from "./game/36-main-loop.js";
import { init as init37 } from "./game/37-audio.js";
import { init as init38 } from "./game/38-wrestling.js";
import { init as init39 } from "./game/39-warmup.js";
const GAME_INITS = [init00, init01, init02, init03, init04, init05, init06, init07, init08, init09, init10, init11, init12, init13, init14, init15, init16, init17, init18, init19, init20, init21, init22, init23, init24, init25, init26, init27, init28, init29, init30, init31, init32, init33, init34, init35, init36, init37, init38, init39];
import { GarageMenu } from "./ui/GarageMenu.jsx";
import { GunShopMenu } from "./ui/GunShopMenu.jsx";
import { WeaponWheel } from "./ui/WeaponWheel.jsx";
import { StyleMenu } from "./ui/StyleMenu.jsx";
import { SettingsMenu } from "./ui/SettingsMenu.jsx";
import { RadioHud } from "./ui/RadioHud.jsx";
import { GpsPanel } from "./ui/GpsPanel.jsx";
import { glass, HC, HUD_FONT, HUD_MONO, HUD_CSS, capLabel, MM_PX, MM_SIZE, T, btnStyle } from "./ui/hudTheme.js";
import { CrewStatus, Icon, MeterRow } from "./ui/HudParts.jsx";
import { ObjectiveCards, ObjectivePanel } from "./ui/ObjectivePanel.jsx";   // 40.6: the mission objective tracker
import { AccountPanel, AccountChip } from "./ui/AccountPanel.jsx";
import { account as accountState, loadSession, onAccount, signOut, showSignIn, nameFor } from "./game/account.js";
import { startSaves, saveNow } from "./game/save.js";   // online 31.4: the signed-in player's save
import { econ as econState, onEcon, startEconomy } from "./game/economy.js";   // online 33.2: Cash and Bank from the server
import { MoneyHud, moneyPlace, MainMenu, menuKey } from "./ui/MainMenu.jsx";   // 33.6: the N menu
import { menuPanels, gameBusy } from "./ui/menu-panels.jsx";
import { toggleMap } from "./game/32-maps.js";
import { edgeCss } from "./ui/hud-layout.js";   // 33.6: the clean edge layout (corner budgets, phone rules)

export default function DriftDistrict() {
  const mountRef = useRef(null);
  const speedRef = useRef(null);
  const driftRef = useRef(null);
  const airRef = useRef(null);
  const vignetteRef = useRef(null);
  const promptRef = useRef(null);
  const minimapRef = useRef(null);
  const zoneRef = useRef(null);
  const clockRef = useRef(null);
  const perfRef = useRef(null);
  const starsRef = useRef(null);
  const healthRef = useRef(null);
  const healthWrapRef = useRef(null);
  const msgRef = useRef(null);
  const bigRef = useRef(null);
  const fadeRef = useRef(null);
  // stage 18.3 HUD: speed cluster, gear, revs, vitals rows, key-cap prompt
  const driveRef = useRef(null), gearRef = useRef(null), revRef = useRef(null), hpTxtRef = useRef(null), armRowRef = useRef(null), stamRowRef = useRef(null), promptViewRef = useRef(null), gpsRef = useRef(null);
  const [mode, setMode] = useState(1);
  const [freeCamOn, setFreeCamOn] = useState(false);
  const [started, setStarted] = useState(false);
  const [load, setLoad] = useState(0);   // warm-up progress (39-warmup.js); the game starts only at 1
  const [garageUI, setGarageUI] = useState(null);
  const garageApi = useRef(null);
  const nitroRef = useRef(null);
  const crossRef = useRef(null);
  const hitRef = useRef(null);
  const weapRef = useRef(null);
  const hpRef = useRef(null), godRef = useRef(null);
  const [styleUI, setStyleUI] = useState(false);
  const styleApi = useRef(null);
  const [gunUI, setGunUI] = useState(null);   // P7 gun shop menu
  const gunApi = useRef(null);
  const armRef = useRef(null);
  const hurtRef = useRef(null);
  const nitroWrapRef = useRef(null);
  const hintRef = useRef(null);
  const stamRef = useRef(null);
  const scopeRef = useRef(null);
  const raceHudRef = useRef(null), raceBigRef = useRef(null), raceResRef = useRef(null), mapRef = useRef(null), raceDashRef = useRef(null);
  const actHudRef = useRef(null), actBigRef = useRef(null), actResRef = useRef(null);   // minigames (stage 22, activity.js)
  const objRef = useRef(null), objCardRef = useRef(null), objEndRef = useRef(null);   // 40.6: objective tracker (objectives.js)
  const raceCtlRef = useRef(null), raceLockRef = useRef(null), wIconRef = useRef(null);
  const [mapOn, setMapOn] = useState(false);
  const [wheel, setWheel] = useState(null);   // weapon wheel contents while TAB is held
  const [netInfo, setNetInfo] = useState({ state: "off", room: "", id: null, host: null, err: "", name: "", peers: [] });
  const [playerName, setPlayerName] = useState(() => "Player" + Math.floor(10 + Math.random() * 90));
  // online plan 31.3: the account (src/game/account.js). A signed-in username is the player name; guests keep PlayerNN.
  const [acct, setAcct] = useState(() => ({ ...accountState }));
  const [acctOpen, setAcctOpen] = useState(false);   // the sign-in screen (src/ui/AccountPanel.jsx)
  useEffect(() => {
    const off = onAccount((a) => { setAcct(a); setPlayerName((cur) => nameFor(a, cur)); });
    loadSession().then((a) => setAcctOpen(a.state === "none" || a.state === "offline"));
    startSaves();   // online 31.4: load on sign-in, save every 30 s and on close (src/game/save.js)
    return off;
  }, []);
  // online 33.2: the server's Cash and Bank for signed-in players (guests: null, nothing asked, nothing shown)
  const [money, setMoney] = useState(null);
  useEffect(() => {
    const off = onEcon((e) => setMoney(e.on && e.loaded ? { cash: e.cash, bank: e.bank, noEarn: !!e.noEarn } : null));   // 33.5: noEarn
    startEconomy();
    setMoney(econState.on && econState.loaded ? { cash: econState.cash, bank: econState.bank, noEarn: !!econState.noEarn } : null);
    return off;
  }, []);
  const [view, setView] = useState(() => ({ w: typeof window !== "undefined" ? window.innerWidth : 1920, h: typeof window !== "undefined" ? window.innerHeight : 1080 }));
  useEffect(() => {
    const fit = () => setView({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener("resize", fit);
    return () => window.removeEventListener("resize", fit);
  }, []);
  const touchUi = typeof document !== "undefined" && !!document.getElementById("touch-controls");
  const moneyWhere = moneyPlace(view.w, view.h, touchUi);
  const [invite] = useState(() => { try { return (new URL(window.location.href).searchParams.get("room") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8); } catch (e) { return ""; } });
  const [inviteOpen, setInviteOpen] = useState(true);
  const wheelSel = useRef(0);
  // settings live in React state; the game loop reads them through cfgRef every frame
  const [cfg, setCfg] = useState(() => {
    try {
      const sv = JSON.parse(window.localStorage.getItem("dd_cfg") || "null");
      if (sv && typeof sv === "object") {
        migrateCfg(sv);                                                  // older saved settings (config.js)
        delete sv.timeFlow;                                              // the clock always starts running
        return { ...DEFAULT_CFG, ...sv };
      }
    } catch (e) { /* no storage */ }
    return DEFAULT_CFG;
  });
  useEffect(() => { try { window.localStorage.setItem("dd_cfg", JSON.stringify(cfg)); } catch (e) { /* no storage */ } }, [cfg]);
  const [look, setLook] = useState(() => {
    try { const sv = JSON.parse(window.localStorage.getItem("dd_look") || "null"); if (sv && typeof sv === "object") return { ...DEFAULT_LOOK, ...sv }; } catch (e) { /* no storage */ }
    return DEFAULT_LOOK;
  });
  useEffect(() => { try { window.localStorage.setItem("dd_look", JSON.stringify(look)); } catch (e) { /* no storage */ } }, [look]);
  const lookRef = useRef(look);
  lookRef.current = look;
  const menuTabRef = useRef(null);
  const cfgRef = useRef(cfg);
  cfgRef.current = cfg;
  const [menu, setMenu] = useState(null);          // null = playing, else the open tab
  // 33.6: the N menu (MainMenu.jsx): null = shut, else its open tab. While it's open the game takes no input, like
  // the pause menu (offline the world waits; online it keeps going).
  const [dmenu, setDmenu] = useState(null);
  const lastDTab = useRef("map");
  const [setsTab, setSetsTab] = useState("graphics");   // the Settings tab's own tab (SettingsMenu inside the N menu)
  const menuOpenRef = useRef(false);
  menuOpenRef.current = !!menu || !!dmenu;
  menuTabRef.current = menu;
  const lastTab = useRef("loadout");
  const [info, setInfo] = useState({ tod: 18, rain: false, ultraOk: true, items: [], cur: 0 });
  const gameApi = useRef(null);
  const holdGame = () => { if (gameApi.current) { gameApi.current.releaseInputs(); gameApi.current.unlockMouse(); setInfo(gameApi.current.state()); } };
  const openMenu = () => {
    holdGame();
    setDmenu(null);
    setMenu(lastTab.current);
  };
  const closeMenu = () => setMenu(null);
  const openDist = (tab) => { holdGame(); setMenu(null); setDmenu(tab || lastDTab.current); };
  const closeDist = () => setDmenu(null);
  const menuCtl = useRef(null);
  menuCtl.current = { open: openMenu, close: () => (dmenu ? closeDist() : closeMenu()), isOpen: !!menu || !!dmenu, openDist };
  // N (and Esc while it's open): a window listener added before the game's own keys (effects run in order), so N
  // opens the menu and Esc closes it before the game sees them. N stays with the game while something else has the
  // screen (gameBusy) or when a custom key binding (Settings > Controls) uses N for another action.
  const distRef = useRef(null);
  distRef.current = { dmenu, menu, acctOpen, open: openDist, close: closeDist };
  useEffect(() => {
    const onKey = (ev) => {
      const D = distRef.current;
      const binds = (cfgRef.current && cfgRef.current.binds) || {};
      const taken = Object.keys(binds).some((id) => id !== "radio" && binds[id] === "KeyN");
      const a = menuKey(ev, !!D.dmenu, !!D.menu || D.acctOpen || taken || !!gameBusy());
      if (!a) return;
      ev.preventDefault();
      ev.stopImmediatePropagation();
      if (a === "open") D.open(); else D.close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // the game: every file in ./game/ is a module; each one sets itself up in order (see ARCHITECTURE.md)
  useEffect(() => {
    if (!mountRef.current) return;
    Object.assign(ui, { mountRef, speedRef, driftRef, airRef, vignetteRef, promptRef, minimapRef, zoneRef, clockRef, perfRef, starsRef, healthRef, healthWrapRef, msgRef, bigRef, fadeRef, setMode, setFreeCamOn, setStarted, setLoad, setGarageUI, garageApi, nitroRef, crossRef, hitRef, weapRef, hpRef, godRef, setStyleUI, styleApi, setGunUI, gunApi, armRef, hurtRef, nitroWrapRef, hintRef, stamRef, scopeRef, raceHudRef, raceBigRef, raceResRef, actHudRef, actBigRef, actResRef, objRef, objCardRef, objEndRef, mapRef, raceDashRef, raceCtlRef, raceLockRef, wIconRef, driveRef, gearRef, revRef, hpTxtRef, armRowRef, stamRowRef, promptViewRef, gpsRef, setMapOn, setWheel, setNetInfo, wheelSel, setCfg, lookRef, setLook, menuTabRef, cfgRef, menuOpenRef, gameApi, menuCtl });
    let cleanup;
    for (const init of GAME_INITS) { const r = init(); if (typeof r === "function") cleanup = r; }
    return cleanup;
  }, []);

  /* ---------------- HUD ---------------- */
  const glassStyle = glass;   // one panel style for the HUD and the menus (src/ui/hudTheme.js)
  const kbd = {
    display: "inline-block", minWidth: 20, textAlign: "center",
    padding: "1px 6px", marginRight: 6, borderRadius: 5,
    background: "rgba(255,255,255,0.06)", border: "1px solid rgba(255,255,255,0.18)",
    fontSize: 11, fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
  };

  return (
    <div
      style={{
        position: "relative", width: "100%", height: "100vh", overflow: "hidden",
        background: "#111214",
        fontFamily: HUD_FONT, color: T.text,
      }}
    >
      <style>{`
        @keyframes chipPop { 0% { transform: scale(1.25); opacity: 0.3; } 100% { transform: scale(1); opacity: 1; } }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes starBlink { 0% { opacity: 1; } 100% { opacity: 0.3; } }
        .ddk { display: inline-block; padding: 0 5px; margin-right: 5px; border-radius: 5px; font-size: 10px; line-height: 16px;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace; background: rgba(14,15,18,0.55);
          border: 1px solid rgba(255,255,255,0.18); }
        ${HUD_CSS}
        ${edgeCss()}
      `}</style>

      <div ref={mountRef} style={{ position: "absolute", inset: 0 }} />

      {/* speed vignette */}
      <div
        ref={vignetteRef}
        style={{
          position: "absolute", inset: 0, pointerEvents: "none", opacity: 0.2,
          background:
            "radial-gradient(ellipse at center, rgba(0,0,0,0) 44%, rgba(10,8,24,0.8) 100%)",
        }}
      />

      {/* cinematic letterbox */}
      <div style={{
        position: "absolute", top: 0, left: 0, right: 0, pointerEvents: "none",
        height: mode === 2 ? "9%" : 0, background: "#05040c", transition: "height 0.7s ease",
      }} />
      <div style={{
        position: "absolute", bottom: 0, left: 0, right: 0, pointerEvents: "none",
        height: mode === 2 ? "9%" : 0, background: "#05040c", transition: "height 0.7s ease",
      }} />

      {/* menu button + context hints (full controls live in the pause menu) */}
      <div className="ddtl" style={{ position: "absolute", top: 16, left: 16, display: "flex", flexDirection: "column", alignItems: "flex-start", gap: 8 }}>
        {/* 33.6: MENU opens the N menu (Map, Jobs, Online, Garage, Homes, Stats, Style, Settings); Esc still pauses */}
        <div data-menu-button onClick={() => openDist()} style={{ ...glassStyle, pointerEvents: "auto", cursor: "pointer", padding: "7px 12px 7px 10px",
          display: "flex", alignItems: "center", gap: 9, fontSize: 12, fontWeight: 700, letterSpacing: 1.5 }}>
          <span style={{ display: "inline-flex", flexDirection: "column", gap: 3 }}>
            {[0, 1, 2].map((k) => <span key={k} style={{ width: 13, height: 2, borderRadius: 1, background: "rgba(255,255,255,0.85)" }} />)}
          </span>
          MENU <span style={{ ...kbd, marginRight: 0, fontSize: 10 }}>N</span>
        </div>
        {/* online 33.2: Cash and Bank on small screens and phones (wide screens: the top bar, below) */}
        {moneyWhere === "stack" && <MoneyHud wallet={money} place="stack" />}
        {netInfo.state !== "off" && (
          <div onClick={() => openDist("online")} style={{ ...glassStyle, pointerEvents: "auto", cursor: "pointer",
            padding: "6px 12px", fontSize: 11.5, fontWeight: 700, letterSpacing: 1.2, display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: netInfo.state === "on" ? HC.good : netInfo.state === "connecting" ? HC.gold : HC.bad }} />
            {netInfo.state === "on" ? `ROOM ${netInfo.room} · ${netInfo.peers.length + 1} ONLINE` : netInfo.state === "connecting" ? "CONNECTING…" : "OFFLINE · TAP TO RETRY"}
          </div>
        )}
        <CrewStatus net={netInfo} />
        <div ref={hintRef} style={{ display: cfg.hints ? "flex" : "none", flexWrap: "wrap", gap: "4px 10px", maxWidth: 380,
          fontSize: 11.5, color: "rgba(255,255,255,0.88)", textShadow: "0 1px 3px rgba(0,0,0,0.8)", pointerEvents: "none" }} />
        {/* race controls (28-race-flow.js raceCtl): in the column now (33.6), so they never sit on the chips above */}
        <div ref={raceCtlRef} className="keep" style={{ ...glassStyle, display: "none", padding: "10px 14px", maxWidth: 300, pointerEvents: "none", transition: "opacity .4s" }} />
      </div>

      {/* top right: camera chip, clock, wanted stars, weapon card (stage 18.3: one stack, no fixed offsets) */}
      <div className="ddtr" style={{ position: "absolute", top: 16, right: 16, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, pointerEvents: "none" }}>
        {/* 33.6: FPS and the clock share one row; the camera chip shows for a moment after a change, then fades */}
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center", gap: 8 }}>
          {/* FPS and ping (perf-hud.js writes it 4 times a second; Settings > Camera & HUD > FPS & ping) */}
          <div ref={perfRef} style={{ ...glassStyle, display: cfg.perfHud === false ? "none" : "block", padding: "3px 10px", fontSize: 12, fontWeight: 800,
            fontFamily: HUD_MONO, color: HC.text, whiteSpace: "nowrap" }} />
          <div ref={clockRef} style={{ ...glassStyle, display: cfg.clock ? "block" : "none", padding: "6px 14px", fontSize: 13, fontWeight: 800, letterSpacing: 1.5,
            fontFamily: HUD_MONO, color: HC.cream }}>18:18</div>
        </div>
        <div key={mode} className="ddcam" style={{ ...glassStyle, display: cfg.camChip ? "block" : "none", padding: "7px 14px", fontSize: 12.5, fontWeight: 700, letterSpacing: 1 }}>
          <span style={{ ...capLabel, marginRight: 8 }}>CAM</span>
          {MODES[mode].toUpperCase()}
        </div>
        <div ref={starsRef} style={{ ...glassStyle, display: "flex", gap: 2, padding: "5px 8px", opacity: 0, transition: "opacity 0.5s" }} />
        <div ref={wIconRef} className="keep" style={{ ...glassStyle, padding: "7px 12px", display: "none", alignItems: "center", gap: 10, minWidth: 160, justifyContent: "flex-end" }} />
        {/* 40.6: the objective checklist (current step, next steps, ticks, timer), last in the stack so nothing overlaps */}
        <ObjectivePanel panelRef={objRef} />
      </div>

      {/* online 33.2: the top bar (Cash, Bank, level) for signed-in players on wide screens; hidden under menus,
          the map, the free camera and the account chip so nothing sits on top of anything */}
      {moneyWhere === "top" && started && !menu && !dmenu && !mapOn && !freeCamOn && !acctOpen && !styleUI && (
        <MoneyHud wallet={money} place="top" level={1} xp={0} next={100} />
      )}

      {/* tyre lock reticle (the race controls are in the top-left column) */}
      <div ref={raceLockRef} style={{ display: "none", position: "absolute", width: 34, height: 34, marginLeft: -17, marginTop: -17, pointerEvents: "none", zIndex: 5,
        border: "2px solid #ff4f4f", borderRadius: 6, boxShadow: "0 0 12px rgba(255,79,79,0.7)" }}>
        <div style={{ position: "absolute", left: "50%", top: "50%", width: 6, height: 6, margin: -3, borderRadius: 3, background: "#ff4f4f" }} />
      </div>

      {/* bottom right (stage 18.3): radio, race dash and the speed cluster stack upwards, so nothing overlaps */}
      <div className="ddbr" style={{ position: "absolute", right: 20, bottom: 20, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 8, pointerEvents: "none" }}>
        {/* car radio: station and song for a few seconds after a change (stage 18.2) */}
        <RadioHud cfg={cfg} glassStyle={glassStyle} />

        {/* racing dash: gear, revs, nitro, tyres */}
        <div ref={raceDashRef} className="keep" style={{ ...glassStyle, display: "none", padding: "8px 14px", width: 200 }}>
          <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
            <span style={capLabel}>GEAR</span>
            <span data-k="gear" style={{ fontSize: 30, fontWeight: 900, fontFamily: HUD_MONO, color: HC.gold }}>1</span>
          </div>
          <div style={{ height: 6, borderRadius: 3, background: HC.track, overflow: "hidden" }}>
            <div data-k="rpm" style={{ height: "100%", width: "20%", background: "linear-gradient(90deg,#9fe870,#ffd166 70%,#ff5a4a)" }} />
          </div>
          <div style={{ ...capLabel, display: "flex", justifyContent: "space-between", marginTop: 7 }}><span data-k="nostitle">NITRO</span><span data-k="noskey">SHIFT</span></div>
          <div style={{ height: 6, borderRadius: 3, background: HC.track, overflow: "hidden", marginTop: 3 }}>
            <div data-k="nos" style={{ height: "100%", width: "40%", background: "linear-gradient(90deg,#4aa8ff,#c8ecff)" }} />
          </div>
          <div style={{ ...capLabel, display: "flex", gap: 6, alignItems: "center", marginTop: 7 }}>
            <span>TYRES</span>
            {[0, 1, 2, 3].map((k) => <span key={k} data-k={"t" + k} style={{ width: 12, height: 16, borderRadius: 3, background: "#9fe870", display: "inline-block" }} />)}
          </div>
        </div>

        {/* speed cluster: speed, gear (or altitude in a helicopter), revs, vehicle health, nitro. Shows while
            driving, and while falling or parachuting (your falling speed); hidden on foot */}
        <div ref={driveRef} style={{ ...glassStyle, padding: "10px 16px 12px", width: 200, opacity: 0, transition: "opacity 0.35s" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10 }}>
            <div ref={gearRef} style={{ display: "none", marginRight: "auto", padding: "2px 8px", borderRadius: 8, border: "1px solid rgba(255,209,102,0.5)",
              fontFamily: HUD_MONO, fontWeight: 900, fontSize: 18, color: HC.gold, lineHeight: "24px", minWidth: 16, textAlign: "center" }}>1</div>
            <span ref={speedRef} style={{ fontSize: 44, fontWeight: 800, lineHeight: 1, fontFamily: HUD_MONO, color: HC.cream,
              textShadow: "none" }}>0</span>
            <span style={{ ...capLabel, alignSelf: "flex-end", marginBottom: 4 }}>{cfg.units === "mph" ? "MPH" : "KM/H"}</span>
          </div>
          <div style={{ marginTop: 8, height: 4, borderRadius: 2, background: HC.track, overflow: "hidden" }}>
            <div ref={revRef} style={{ height: "100%", width: "10%", borderRadius: 2, background: "linear-gradient(90deg,#9fe870,#ffd166 75%,#ff5a4a)", transition: "width 0.08s" }} />
          </div>
          <div ref={healthWrapRef} style={{ marginTop: 7, opacity: 0, transition: "opacity 0.4s" }}>
            <MeterRow icon="car" barRef={healthRef} fill="#7be08a" height={5} barStyle={{ transition: "width 0.25s, background 0.4s" }} />
          </div>
          <div ref={nitroWrapRef} style={{ marginTop: 5, opacity: 0, transition: "opacity 0.4s" }}>
            <MeterRow icon="flame" iconColor={HC.cyan} barRef={nitroRef} fill="#9CC9E8" height={5} barStyle={{ transition: "none" }} />
          </div>
        </div>
      </div>

      {/* drift + air indicators */}
      <div
        ref={driftRef}
        style={{
          position: "absolute", bottom: 34, left: "50%", transform: "translateX(-50%)",
          pointerEvents: "none", opacity: 0, transition: "opacity 0.15s",
          fontSize: 14, fontWeight: 600, letterSpacing: 8, color: "#E9C46A",
          textShadow: "0 1px 8px rgba(0,0,0,0.55)",
        }}
      >
        DRIFT
      </div>
      <div
        ref={airRef}
        style={{
          position: "absolute", bottom: 62, left: "50%", transform: "translateX(-50%)",
          pointerEvents: "none", opacity: 0, transition: "opacity 0.15s",
          fontSize: 12, fontWeight: 600, letterSpacing: 6, color: "#9CC9E8",
          textShadow: "0 1px 8px rgba(0,0,0,0.55)",
        }}
      >
        AIR
      </div>

      {/* centre message (WANTED / EVADED / RESPRAYED): a banner with a soft backing so it reads on any background */}
      <div
        ref={msgRef}
        style={{
          position: "absolute", top: "26%", left: "50%", transform: "translateX(-50%)",
          pointerEvents: "none", opacity: 0, transition: "opacity 0.4s",
          fontSize: 19, fontWeight: 700, letterSpacing: 6, padding: "8px 34px", width: "max-content", maxWidth: "min(460px, calc(100vw - 32px))",
          boxSizing: "border-box", textAlign: "center",
          background: "radial-gradient(ellipse at center, rgba(8,9,11,0.6) 0%, rgba(8,9,11,0.32) 55%, rgba(8,9,11,0) 78%)",
          textShadow: "0 2px 14px rgba(0,0,0,0.75)",
        }}
      />

      {/* WASTED / BUSTED */}
      <div
        ref={bigRef}
        style={{
          position: "absolute", top: "42%", left: 0, right: 0, textAlign: "center",
          pointerEvents: "none", opacity: 0, transition: "opacity 0.5s",
          fontFamily: "Georgia, 'Times New Roman', serif", fontStyle: "italic",
          fontSize: 92, fontWeight: 700, letterSpacing: 2,
          textShadow: "0 4px 0 rgba(0,0,0,0.85), 0 0 30px rgba(0,0,0,0.6)",
        }}
      />

      {/* respray fade */}
      <div ref={fadeRef} style={{ position: "absolute", inset: 0, background: "#000", opacity: 0, pointerEvents: "none" }} />

      {/* damage vignette */}
      <div ref={hurtRef} style={{ position: "absolute", inset: 0, pointerEvents: "none", opacity: 0,
        background: "radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(170,10,10,0.75) 100%)" }} />

      {/* crosshair + hit marker */}
      <div ref={crossRef} style={{ position: "absolute", left: 0, top: 0, width: 32, height: 32, borderRadius: "50%",
        border: "2px solid rgba(255,255,255,0.85)", boxShadow: "0 0 6px rgba(0,0,0,0.6)", pointerEvents: "none", display: "none" }}>
        <div style={{ position: "absolute", left: 13, top: 13, width: 4, height: 4, borderRadius: 2, background: "#fff" }} />
        <div ref={hitRef} style={{ position: "absolute", inset: -8, opacity: 0, transition: "opacity 0.08s",
          background: "linear-gradient(45deg, transparent 46%, #ff5a4a 46%, #ff5a4a 54%, transparent 54%), linear-gradient(-45deg, transparent 46%, #ff5a4a 46%, #ff5a4a 54%, transparent 54%)" }} />
      </div>

      {/* minimap with your vitals under it (stage 18.3: labelled rows; armour shows only when you have some,
          stamina only on foot while it's spent). weapRef is kept for old code; the weapon card is top right */}
      <div style={{ display: cfg.minimap ? "block" : "none" }}>
        {/* GPS strip over the minimap (stage 18.4, gps.js stepGps): next turn and the distance left */}
        <div ref={gpsRef} className="ddmmstack" style={{ ...glassStyle, position: "absolute", left: 20, bottom: `calc(${MM_SIZE} + 68px)`, width: `clamp(184px, ${MM_SIZE}, 252px)`, boxSizing: "border-box", padding: "5px 8px",
          display: "none", alignItems: "center", gap: 9, pointerEvents: "none" }} />
        <div className="ddmmstack" style={{ position: "absolute", left: 20, bottom: 60, width: MM_SIZE, height: MM_SIZE, borderRadius: "50%",
          padding: 2, background: T.panel, border: `1px solid ${T.lineStrong}`,
          boxShadow: "0 8px 24px rgba(0,0,0,0.28)", pointerEvents: "none",
          backdropFilter: T.blur, WebkitBackdropFilter: T.blur }}>
          <canvas ref={minimapRef} width={MM_PX} height={MM_PX} style={{ display: "block", width: "100%", height: "100%", borderRadius: "50%" }} />
        </div>
        <div className="ddmmstack" style={{ ...glassStyle, position: "absolute", left: 20, bottom: 14, width: 162, padding: "6px 11px", display: "flex", flexDirection: "column", gap: 4 }}>
          <div ref={godRef} style={{ display: "none", position: "absolute", right: 6, top: -12, width: 6, height: 6, borderRadius: "50%",
            background: HC.gold, animation: "fadeIn 0.4s ease" }} />
          <MeterRow icon="heart" iconColor="#E58C8A" barRef={hpRef} txtRef={hpTxtRef} fill="#7BD389" height={5} />
          <MeterRow icon="shield" iconColor={HC.blue} rowRef={armRowRef} barRef={armRef} fill="#7AA7E0" height={4}
            rowStyle={{ display: "none", opacity: 0, paddingRight: 31 }} barStyle={{ width: "0%" }} />
          <MeterRow icon="run" iconColor={HC.gold} rowRef={stamRowRef} barRef={stamRef} fill="#E9C46A" height={3}
            rowStyle={{ display: "none", opacity: 0, paddingRight: 31 }} barStyle={{ transition: "none" }} />
        </div>
        <div ref={weapRef} style={{ display: "none" }}>FISTS</div>
      </div>

      {/* district name */}
      <div
        ref={zoneRef}
        style={{
          position: "absolute", top: 70, left: "50%", transform: "translateX(-50%)",
          pointerEvents: "none", opacity: 0, transition: "opacity 0.8s ease",
          fontSize: 22, fontWeight: 500, letterSpacing: 9, color: "#F2F2EF",
          textShadow: "0 1px 12px rgba(0,0,0,0.6)",
          whiteSpace: "nowrap", textTransform: "uppercase", maxWidth: 460, overflow: "hidden", textOverflow: "ellipsis",
        }}
      />

      {/* enter / exit prompt. The game writes plain text to promptRef (other code and the checks read it);
          promptViewRef shows it as key caps and labels (stage 18.3, hud-dom.js) */}
      <div ref={promptRef} style={{ display: "none", opacity: 0 }}>E — GET IN</div>
      <div
        ref={promptViewRef}
        className="ddprompt"
        style={{
          ...glassStyle, position: "absolute", bottom: 100, left: "50%",
          transform: "translateX(-50%)", padding: "7px 16px 7px 8px", display: "flex", alignItems: "center",
          fontSize: 12.5, fontWeight: 800, letterSpacing: 1.6, whiteSpace: "nowrap", maxWidth: 460, overflow: "hidden", boxSizing: "border-box",
          opacity: 0, transition: "opacity 0.2s", color: "#c9f6ff",
        }}
      />

      {/* AYAN AUTOS menu */}
      {styleUI && (
        <div onMouseDown={(e) => e.target === e.currentTarget && previewGrab(e)}
          style={{ position: "absolute", inset: 0, zIndex: 20, display: "flex", alignItems: "center", paddingLeft: "3vw", cursor: "grab",
          background: "linear-gradient(90deg, rgba(8,6,20,0.55) 0%, rgba(8,6,20,0.12) 55%, rgba(8,6,20,0) 100%)", animation: "fadeIn 0.25s ease" }}>
          <StyleMenu look={look} setLook={setLook} cfg={cfg} setCfg={setCfg} title={STYLE_NAME} onDone={() => styleApi.current && styleApi.current.close()} />
        </div>
      )}
      {gunUI && gunUI.open && (
        <GunShopMenu ui={gunUI} api={gunApi} glass={glassStyle} kbd={kbd} />
      )}
      {garageUI && garageUI.open && (
        <GarageMenu ui={garageUI} api={garageApi} glass={glassStyle} kbd={kbd} />
      )}

      {/* street race: live standings, countdown, results */}
      <div ref={raceHudRef} className="keep" style={{ ...glassStyle, display: "none", position: "absolute", top: 58, left: "50%", transform: "translateX(-50%)",
        padding: "8px 18px", fontSize: 13, letterSpacing: 0.5, textAlign: "center", zIndex: 4, minWidth: 220, maxWidth: 460, boxSizing: "border-box", pointerEvents: "none" }} />
      <div ref={raceBigRef} style={{ position: "absolute", left: "50%", top: "38%", transform: "translate(-50%,-50%)", fontWeight: 900, fontSize: 120,
        letterSpacing: 4, opacity: 0, transition: "opacity .25s, transform .35s", pointerEvents: "none", zIndex: 6, whiteSpace: "nowrap",
        textShadow: "0 4px 24px rgba(0,0,0,0.55)" }} />
      <div ref={raceResRef} className="keep" style={{ ...glassStyle, display: "none", position: "absolute", left: "50%", top: "56%", transform: "translateX(-50%)",
        padding: "14px 22px", fontSize: 14, minWidth: 260, zIndex: 6, pointerEvents: "none" }} />

      {/* minigames (stage 22): lobby / instructions / timer card, countdown, results */}
      <div ref={actHudRef} className="keep" style={{ ...glassStyle, display: "none", position: "absolute", top: 100, left: "50%", transform: "translateX(-50%)",
        padding: "8px 18px", fontSize: 13, letterSpacing: 0.5, textAlign: "center", zIndex: 4, minWidth: 240, maxWidth: 460, pointerEvents: "none" }} />
      <div ref={actBigRef} style={{ position: "absolute", left: "50%", top: "38%", transform: "translate(-50%,-50%)", fontWeight: 900, fontSize: 110,
        letterSpacing: 4, opacity: 0, transition: "opacity .25s, transform .35s", pointerEvents: "none", zIndex: 6, whiteSpace: "nowrap",
        textShadow: "0 4px 24px rgba(0,0,0,0.55)" }} />
      <div ref={actResRef} className="keep" style={{ ...glassStyle, display: "none", position: "absolute", left: "50%", top: "56%", transform: "translateX(-50%)",
        padding: "14px 22px", fontSize: 14, minWidth: 260, zIndex: 6, pointerEvents: "none", textAlign: "center" }} />

      {/* 40.6: the objective title card (begin) and pass / fail card (end) */}
      <ObjectiveCards cardRef={objCardRef} endRef={objEndRef} />

      {/* full map */}
      <div style={{ position: "absolute", inset: 0, zIndex: 8, display: mapOn ? "block" : "none", background: "#121119" }}>
        <canvas ref={mapRef} style={{ width: "100%", height: "100%", display: "block", cursor: "grab" }} />
        <div className="keep" style={{ ...glassStyle, position: "absolute", top: 14, left: "50%", transform: "translateX(-50%)", padding: "8px 16px", fontSize: 12, fontWeight: 700, letterSpacing: 1.5 }}>
          CITY MAP · pick a place or click the map for GPS · click the pin or right-click to clear · wheel zooms · drag to pan · <span style={kbd}>M</span> / <span style={kbd}>ESC</span> close
        </div>
        <div className="keep" style={{ ...glassStyle, position: "absolute", bottom: 14, left: 14, padding: "8px 12px", fontSize: 11, lineHeight: 1.7 }}>
          <div><span style={{ color: "#ffffff" }}>▲</span> You &nbsp; <span style={{ color: T.friend }}>●</span> Friends &nbsp; <span style={{ color: "#2ee6d0" }}>●</span> Your cars</div>
          <div><span style={{ color: "#ff3040" }}>●</span> Police &nbsp; <span style={{ color: "#ffd34d" }}>- -</span> Race route &nbsp; <span style={{ color: "#9fe870" }}>●</span> Pickups &nbsp; <span style={{ color: "#b36bff" }}>━</span> Waypoint route &nbsp; <span style={{ color: HC.gold }}>━</span> Objective</div>
        </div>
        <div className="keep" style={{ ...glassStyle, position: "absolute", top: 14, right: 14, padding: "8px 14px", fontSize: 11, fontWeight: 700, letterSpacing: 1, cursor: "pointer" }}
          onClick={() => gameApi.current && gameApi.current.closeMap()}>CLOSE</div>
        <GpsPanel open={mapOn} glassStyle={glassStyle} />
      </div>

      {/* sniper scope */}
      <div ref={scopeRef} style={{ position: "absolute", inset: 0, pointerEvents: "none", display: "none", zIndex: 5,
        background: "radial-gradient(circle at 50% 50%, rgba(0,0,0,0) 0, rgba(0,0,0,0) 33vmin, rgba(0,0,0,0.96) 33.4vmin)" }}>
        <div style={{ position: "absolute", left: "50%", top: "50%", width: "66vmin", height: 1, transform: "translate(-50%,-50%)", background: "rgba(0,0,0,0.85)" }} />
        <div style={{ position: "absolute", left: "50%", top: "50%", width: 1, height: "66vmin", transform: "translate(-50%,-50%)", background: "rgba(0,0,0,0.85)" }} />
        <div style={{ position: "absolute", left: "50%", top: "50%", width: 6, height: 6, borderRadius: 3, transform: "translate(-50%,-50%)", background: "#ff3b30" }} />
        <div style={{ position: "absolute", left: "50%", top: "50%", width: "66vmin", height: "66vmin", borderRadius: "50%", transform: "translate(-50%,-50%)",
          boxShadow: "inset 0 0 6vmin rgba(0,0,0,0.75)", border: "2px solid rgba(0,0,0,0.9)" }} />
        <div style={{ position: "absolute", left: "50%", bottom: "8%", transform: "translateX(-50%)", color: "rgba(255,255,255,0.75)", fontSize: 12, letterSpacing: 2 }}>
          WHEEL / [ ] ZOOM
        </div>
      </div>

      {freeCamOn && (
        <div className="keep" style={{ ...glassStyle, position: "absolute", top: 14, left: "50%", transform: "translateX(-50%)", padding: "8px 16px",
          fontSize: 12, fontWeight: 700, letterSpacing: 1.5, zIndex: 6 }}>
          FREE CAMERA · WASD move · mouse / LMB-drag look · Q/E or wheel height · Z/C zoom · SHIFT fast · <span style={kbd}>F2</span> exit
        </div>
      )}

      {/* weapon wheel */}
      {wheel && <WeaponWheel data={wheel} sel={wheelSel} onPick={(i) => gameApi.current && gameApi.current.closeWheel(i)} />}

      {/* 33.6: the N menu, hosting the game's own panels (src/ui/menu-panels.jsx) */}
      {dmenu && (
        <MainMenu tab={dmenu} setTab={(t) => { lastDTab.current = t; setDmenu(t); }} onClose={closeDist}
          guest={acct.state !== "signed"} wallet={money}
          {...menuPanels({ net: netInfo, api: gameApi, name: playerName, setName: acct.state === "signed" ? () => {} : setPlayerName,
            cfg, setCfg, look, setLook, info, setInfo, account: acct, settingsTab: setsTab, setSettingsTab: setSetsTab,
            glass: glassStyle, kbd, close: closeDist, openMap: () => { closeDist(); toggleMap(true); } })} />
      )}

      {/* pause / settings menu */}
      {menu && (
        <SettingsMenu cfg={cfg} setCfg={setCfg} tab={menu} setTab={(t) => { lastTab.current = t; setMenu(t); }}
          api={gameApi} info={info} setInfo={setInfo} onClose={closeMenu} glass={glassStyle} kbd={kbd}
          net={netInfo} name={playerName} setName={acct.state === "signed" ? () => {} : setPlayerName} look={look} setLook={setLook} />
      )}

      {/* account chip (31.3): before play and while paused */}
      {load >= 1 && !acctOpen && (!started || menu) && !mapOn && (
        <AccountChip account={acct} onSignOut={() => { signOut(); setPlayerName("Player" + Math.floor(10 + Math.random() * 90)); setAcctOpen(true); }}
          onSignIn={() => { showSignIn(); setAcctOpen(true); }} />
      )}

      {/* sign-in screen (31.3): before play when there's no valid session; never blocks guest play */}
      {load >= 1 && acctOpen && <AccountPanel account={acct} onClose={() => setAcctOpen(false)} />}

      {/* invited via a room link: pick a name and jump in */}
      {invite && inviteOpen && netInfo.state === "off" && !menu && !dmenu && !acctOpen && acct.state !== "loading" && (
        <div style={{ ...glassStyle, pointerEvents: "auto", position: "absolute", left: "50%", top: "38%", transform: "translate(-50%,-50%)",
          padding: "20px 24px", width: "min(360px, 88vw)", background: "rgba(18,16,38,0.82)", zIndex: 12, animation: "fadeIn 0.5s ease",
          boxShadow: "0 20px 60px rgba(0,0,0,0.5)" }}>
          <div style={{ fontSize: 11, letterSpacing: 2.5, opacity: 0.6, fontWeight: 700 }}>YOU'RE INVITED</div>
          <div style={{ fontSize: 22, fontWeight: 900, letterSpacing: 1, marginTop: 4 }}>Room <span style={{ fontFamily: "ui-monospace, Menlo, monospace", letterSpacing: 4 }}>{invite}</span></div>
          <div style={{ fontSize: 12, opacity: 0.6, marginTop: 12 }}>Your name</div>
          <input value={playerName} maxLength={16} autoFocus readOnly={acct.state === "signed"} onChange={(e) => setPlayerName(cleanName(e.target.value))}
            onKeyDown={(e) => { if (e.key === "Enter" && gameApi.current) { gameApi.current.netJoin(invite, playerName); setInviteOpen(false); } }}
            style={{ ...inputStyle, width: "100%", boxSizing: "border-box", marginTop: 6 }} />
          <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <button onClick={() => { if (gameApi.current) gameApi.current.netJoin(invite, playerName); setInviteOpen(false); }}
              style={{ ...btnStyle("primary"), flex: 1, padding: "11px 0", letterSpacing: 1.2 }}>JOIN</button>
            <button onClick={() => setInviteOpen(false)} style={{ ...btnStyle(), padding: "11px 14px" }}>Play solo</button>
          </div>
        </div>
      )}

      {/* loading screen: covers the warm-up (shaders, textures, seats, raceway) so the first seconds of play run smooth */}
      {load < 1 && (
        <div style={{ position: "absolute", inset: 0, zIndex: 40, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
          background: "radial-gradient(circle at 50% 40%, #1b1c20 0%, #0c0d0f 72%)", color: T.text, pointerEvents: "auto" }}>
          <div style={{ fontWeight: 600, fontSize: 30, letterSpacing: 10, color: T.text }}>DRIFT DISTRICT</div>
          <div style={{ marginTop: 26, width: 240, height: 2, borderRadius: 1, background: "rgba(255,255,255,0.12)", overflow: "hidden" }}>
            <div style={{ width: Math.round(Math.max(0.04, load) * 100) + "%", height: "100%", background: T.accent, transition: "width 0.2s ease" }} />
          </div>
          <div style={{ marginTop: 12, fontSize: 12.5, fontWeight: 500, letterSpacing: 0.5, color: T.dim }}>Loading the city… {Math.round(load * 100)}%</div>
        </div>
      )}

      {/* start hint */}
      {load >= 1 && !started && !acctOpen && acct.state !== "loading" && !(invite && inviteOpen && netInfo.state === "off") && (
        <div
          style={{
            ...glassStyle, position: "absolute", left: "50%", top: "58%",
            transform: "translate(-50%,-50%)", padding: "14px 26px",
            fontSize: 14, fontWeight: 600, letterSpacing: 1,
            animation: "fadeIn 0.8s ease",
          }}
        >
          Click to play — <span style={kbd}>W A S D</span> walk, <span style={kbd}>E</span> by the car to get in, <span style={kbd}>N</span> menu, <span style={kbd}>ESC</span> settings & all controls
        </div>
      )}
    </div>
  );
}
