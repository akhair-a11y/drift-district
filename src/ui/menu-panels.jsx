// Online plan 33.6: what each tab of the N menu (MainMenu.jsx) shows. Every tab hosts a panel the game already has,
// as it is: the GPS list (GpsPanel), the job board (JobBoardPanel), Online (OnlinePanel: crew, passive, invites, admin
// row for admins), your stats and the leaderboards, the look (CharacterPanel) and the whole settings menu
// (SettingsMenu). Garage and Homes list what you own from the game's own state (owned-cars.js, owned-craft.js,
// safe-homes.js) and use its own calls (call your car, claim insurance, route to a home); the vault, security and
// selling stay at the home, as before. Nothing here runs while the menu is shut: only the open tab's function is called.
// docs/handoff/menus.md
import React, { useEffect, useReducer, useState } from "react";
import { MapPinned, Navigation } from "lucide-react";
import { T, HC, btnStyle, menuHead } from "./hudTheme.js";
import { GpsPanel } from "./GpsPanel.jsx";
import { JobBoardPanel } from "./job-board.jsx";
import { OnlinePanel } from "./OnlinePanel.jsx";
import { SettingsMenu } from "./SettingsMenu.jsx";
import { StatsScreen } from "./StatsScreen.jsx";
import { Leaderboards } from "./Leaderboards.jsx";
import { CharacterPanel } from "./CharacterPanel.jsx";
import { missions } from "../game/missions/engine.js";
import { own, menuRows, refreshCars, claimInsurance } from "../game/owned-cars.js";
import { craftRows, craftSt } from "../game/owned-craft.js";
import { callCar } from "../game/call-car.js";
import { SH, onSafeHome, refreshSafeHomes, entrances, safeMenuOpen } from "../game/safe-homes.js";
import { PROPERTY, isGuarded } from "../game/property-data.js";
import { gpsTo } from "../game/gps.js";
import { WP, setWaypoint } from "../game/waypoint.js";
import { mapOpen } from "../game/32-maps.js";
import { gunOpen } from "../game/gunshop.js";
import { styleOpen } from "../game/17-garage-style.js";
import { carryOpen } from "../game/carry-panel.js";
import { session } from "../game/05-player.js";
import { startedFlag } from "../game/06-skids-input.js";
import { freeCam } from "../game/18-combat-core.js";
import { inMatch } from "../game/38-wrestling.js";
import { isDowned } from "../game/crew-rescue.js";

// may N open the menu now? Not before play starts, and not while something else has the screen: the full map, a shop,
// the look studio, the garage, the carry panel, a home's or a garage door's menu, the free camera, a wrestling match
// (N is a match key there) or while you're down. The pause menu and the sign-in screen are checked by the caller.
export function gameBusy() {
  try {
    if (!startedFlag) return "start";
    if (mapOpen) return "map";
    if (gunOpen || styleOpen || carryOpen) return "shop";
    if (session && session.mode === "garage") return "garage";
    if (safeMenuOpen() || own.menu || craftSt.menu) return "home";
    if (freeCam && freeCam.on) return "freecam";
    if (inMatch()) return "match";
    if (isDowned()) return "down";
  } catch { return "loading"; }
  return "";
}

const btn = (accent) => btnStyle(accent === "danger" ? "danger" : accent ? "primary" : undefined);
const usd = (n) => "$" + Math.max(0, Math.round(Number(n) || 0)).toLocaleString("en-US");
const note = { fontSize: 12.5, color: T.dim, lineHeight: 1.5 };
const rowStyle = { display: "flex", alignItems: "center", gap: 12, padding: "10px 12px", border: `1px solid ${T.line}`, borderRadius: T.radiusSm, marginTop: 8 };
const small = { ...btnStyle(), padding: "6px 12px", fontSize: 12, flexShrink: 0 };
function SignIn({ what }) {
  return <div data-menu-guest style={note}>Sign in to {what}. Playing as a guest keeps everything else: the map, jobs for fun, Online, your look and settings.</div>;
}

// Map: the GPS list (the same one as on the full map) and the full map itself one press away
function MapTab({ openMap }) {
  return <div style={{ display: "flex", flexDirection: "column", gap: 12, height: "100%" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
      <button type="button" data-menu-fullmap style={{ ...btn(true), display: "inline-flex", alignItems: "center", gap: 8 }} onClick={openMap}>
        <MapPinned size={15} aria-hidden="true" />Open the full map (M)</button>
      <span style={note}>Pick a place below to set the GPS, or open the map and click anywhere.</span>
    </div>
    <div style={{ flex: 1, minHeight: 280, display: "flex" }}><GpsPanel open embedded glassStyle={{}} /></div>
  </div>;
}

// Garage: your cars, boats and helicopters (owned-cars.js / owned-craft.js); Call it and Claim insurance work from
// here, taking a car out still happens at your garage door, registering at a Clean Plates shop
function GarageTab({ signed, close }) {
  const [, bump] = useReducer((n) => n + 1, 0);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!signed) return undefined;
    let live = true;
    refreshCars().then(() => { if (live) bump(); }).catch(() => {});
    return () => { live = false; };
  }, [signed]);
  if (!signed) return <SignIn what="own cars, boats and helicopters" />;
  const cars = menuRows(null), boats = craftRows("boat"), helis = craftRows("heli");
  const act = async (r) => {
    if (r.act[0] === "call") { close(); await callCar(r.c.id); return; }
    if (r.act[0] === "claim") { const x = await claimInsurance(r.c.id); setMsg(x && x.ok ? "Insurance paid." : (x && x.error) || "Can't claim right now."); bump(); }
  };
  const list = (title, rows, empty, where) => <section data-menu-garage={title.toLowerCase()}>
    <div style={menuHead}>{title}</div>
    {!rows.length && <div style={{ ...note, marginTop: 6 }}>{own.loaded ? empty : "Loading…"}</div>}
    {rows.map((r) => <div key={r.c.id} style={rowStyle}>
      <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 600, fontSize: 13.5 }}>{r.label}</div><div style={{ ...note, fontSize: 12 }}>{r.note}</div></div>
      {r.act && (r.act[0] === "call" || r.act[0] === "claim") && where === "car"
        ? <button type="button" style={small} onClick={() => act(r)}>{r.act[1]}</button>
        : r.act ? <span style={{ ...note, fontSize: 11.5 }}>{r.act[0] === "register" ? "Register at a Clean Plates shop" : where === "car" ? "At your garage door" : "At a dock or helipad desk"}</span> : null}
    </div>)}
  </section>;
  return <div data-menu-garage-list>
    {own.slots && <div style={note}>Garage slots used {own.slots.used} of {own.slots.total}</div>}
    {msg && <div role="status" style={{ ...note, color: HC.good, marginTop: 6 }}>{msg}</div>}
    {list("Cars", cars, "No cars yet. Register a stolen car at a Clean Plates shop.", "car")}
    {list("Boats", boats, "No boats yet. Register one at a dock desk.", "craft")}
    {list("Helicopters", helis, "No helicopters yet. Register one at a helipad desk.", "craft")}
  </div>;
}

// Homes: the motel room (everyone's), apartments you bought and guarded homes you own. Route sets the GPS to the
// door; the vault, the laptop (security, selling) and the bed are inside, as before.
export function ownedHomeIds() {
  const ids = ["motel"];
  for (const [id, row] of SH.rows) if (row && row.mine && !ids.includes(id)) ids.push(id);
  for (const id of own.homes || []) if (PROPERTY[id] && !ids.includes(id)) ids.push(id);
  return ids;
}
export function routeHome(id) {
  const P = PROPERTY[id];
  if (!P) return false;
  if (isGuarded(P)) return gpsTo("home:" + id);
  const e = (entrances() || []).find((x) => x.homes.includes(id));
  if (!e) return false;
  setWaypoint(e.x, e.z); WP.name = P.name; WP.placeId = "";
  return true;
}
const KIND = { motel: "Motel room", apartment: "Apartment" };
function HomesTab({ signed }) {
  const [, bump] = useReducer((n) => n + 1, 0);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    if (!signed) return undefined;
    const off = onSafeHome(() => bump());
    refreshSafeHomes().catch(() => {});
    refreshCars().then(() => bump()).catch(() => {});
    return off;
  }, [signed]);
  if (!signed) return <SignIn what="buy and keep homes" />;
  return <div data-menu-homes>
    <div style={note}>Inside each home: the vault (Cash and weapons), the laptop (jobs, security, selling) and the bed (spawn here).</div>
    {msg && <div role="status" style={{ ...note, color: HC.good, marginTop: 6 }}>{msg}</div>}
    {ownedHomeIds().map((id) => {
      const P = PROPERTY[id], row = SH.rows.get(id) || {};
      return <div key={id} data-menu-home={id} style={rowStyle}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontWeight: 600, fontSize: 13.5 }}>{P.name}</div>
          <div style={{ ...note, fontSize: 12 }}>{KIND[P.kind] || (isGuarded(P) ? "Guarded home" : "Home")}
            {P.garage ? ` · ${P.garage} garage slot${P.garage > 1 ? "s" : ""}` : ""}
            {P.vault ? ` · vault holds ${usd(P.vault)}${row.stored ? `, ${usd(row.stored)} stored` : ""}` : ""}</div>
        </div>
        <button type="button" style={{ ...small, display: "inline-flex", alignItems: "center", gap: 6 }}
          onClick={() => setMsg(routeHome(id) ? `GPS set to ${P.name}.` : "No route there right now.")}><Navigation size={13} aria-hidden="true" />Route</button>
      </div>;
    })}
  </div>;
}

// ctx: what DriftDistrict.jsx hands over. Returns { panels, fill } for <MainMenu>.
// ctx = { net, api, name, setName, cfg, setCfg, look, setLook, info, setInfo, account, settingsTab, setSettingsTab, close, openMap }
export function menuPanels(ctx) {
  const signed = !!(ctx.account && ctx.account.state === "signed");
  const head = menuHead;
  return {
    fill: { settings: true },
    panels: {
      map: () => <MapTab openMap={ctx.openMap} />,
      jobs: () => <JobBoardPanel engine={missions} account={ctx.account} onStarted={ctx.close} />,
      online: () => <OnlinePanel net={ctx.net} api={ctx.api} name={ctx.name} setName={ctx.setName} head={head} btn={btn} />,
      garage: () => <GarageTab signed={signed} close={ctx.close} />,
      homes: () => <HomesTab signed={signed} />,
      stats: () => <div data-menu-stats>
        <div style={{ ...head, marginTop: 0 }}>Your stats</div><StatsScreen btn={btn} signed={signed} />
        <div style={head}>Leaderboards</div><Leaderboards btn={btn} signed={signed} />
      </div>,
      style: () => <div data-menu-style>
        <div style={{ ...note, marginBottom: 4 }}>Your look. More clothes and the full look studio are at the clothes shops in the city.</div>
        <CharacterPanel look={ctx.look} setLook={ctx.setLook} head={head} btn={btn} />
      </div>,
      settings: () => <SettingsMenu cfg={ctx.cfg} setCfg={ctx.setCfg} tab={ctx.settingsTab} setTab={ctx.setSettingsTab} api={ctx.api} info={ctx.info}
        setInfo={ctx.setInfo} onClose={ctx.close} glass={ctx.glass} kbd={ctx.kbd} net={ctx.net} name={ctx.name} setName={ctx.setName} look={ctx.look} setLook={ctx.setLook} />,
    },
  };
}
