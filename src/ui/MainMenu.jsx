// Online plan 33.6: the one-press menu (N) and the money top bar.
// MainMenu: one full-screen tabbed menu that hosts the game's existing panels (src/ui/menu-panels.jsx builds them):
// Map, Jobs, Online, Garage, Homes, Stats, Style, Settings. It only draws the tabs and the frame; each panel does
// its own work. DriftDistrict.jsx owns the open tab, the N key (menuKey below) and the input lock.
// MoneyHud (33.2): the top bar alone (Cash, Bank, level) fed by src/game/economy.js.
// docs/handoff/menus.md
import React, { useEffect, useRef } from "react";
import { X, Map as MapIcon, BriefcaseBusiness, Globe, Car, House, Trophy, Shirt, Settings, Banknote, Landmark } from "lucide-react";
import { HUD_FONT, T, HC, btnStyle } from "./hudTheme.js";
import { TopBar } from "./TopBar.jsx";
export const TOP_BAR = { top: 8, height: 46, maxWidth: 360 };   // 33.2 (MoneyHud below)

const css = `
.dd33{position:absolute;inset:0;pointer-events:none;font:600 14px ${HUD_FONT};color:${T.text}}
.dd33 button{pointer-events:auto;color:inherit;font:inherit;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:10px;background:${T.panel};border:1px solid ${T.line};border-radius:9px;min-height:36px;padding:0 13px}
.dd33 button:hover,.dd33 button:focus-visible{background:${T.panelSolid}}
.dd33 button:focus-visible{outline:2px solid ${T.accent};outline-offset:-3px}
.dd33-top{position:absolute;left:50%;transform:translateX(-50%);top:12px;display:flex;align-items:center;gap:16px;background:${T.panelSolid};padding:6px 14px;border:1px solid ${T.line};border-radius:13px;white-space:nowrap;font-variant-numeric:tabular-nums}
.dd33-top:empty{display:none}
.dd33-wallet{display:grid;gap:2px;font-size:13px}
.dd33-wallet span{display:flex;align-items:center;gap:7px}
.dd33-wallet span:first-child{color:${HC.good}}
.dd33-level{font-size:12px;text-transform:uppercase;letter-spacing:.08em}
.dd33-level progress{display:block;height:6px;width:96px;accent-color:${T.accent};margin-top:4px}
.dd33-top button{color:${T.onAccent};background:${T.accent}}
.dd33-top button:hover,.dd33-top button:focus-visible{background:${HC.cyan}}
.dd33-hud .dd33-top{top:${TOP_BAR.top}px;max-width:${TOP_BAR.maxWidth}px;overflow:hidden}
.dd33-hud .dd33-wallet{line-height:15px}
.dd33-inline{position:static;inset:auto}
.dd33-inline .dd33-top{position:static;transform:none;padding:5px 11px;border-radius:10px;background:${T.panel}}
.dd33-inline .dd33-wallet{display:flex;gap:12px;font-size:12px}
`;

// 33.2: where the money sits on the live HUD. Wide screens: the top bar, top centre, in TOP_BAR's box (clear of the
// MENU button top left, the clock and weapon stack top right, and the street-race card at 58 px). Small screens and
// phones (touch, or narrower than 920 px like menuLayout): one line in the top-left stack under MENU, so it can't
// cover anything.
export const moneyPlace = (width,height,touch) => touch || width < 920 ? "stack" : "top";
export function MoneyHud({width,height,touch,wallet,level,xp,next,place}) {
  if (!wallet) return null;
  const where = place || moneyPlace(width,height,touch);
  const inline = where === "stack";
  return <div className={inline ? "dd33 dd33-inline" : "dd33 dd33-hud"} data-money={where}>
    <style>{css}</style>
    <TopBar wallet={wallet} level={inline ? null : level} xp={xp} next={next} compact={inline}/>
  </div>;
}

// ---------------------------------------------------------------- the N menu
// [id, label, icon, signed-in only]. Guests (signed out) get no Garage or Homes tab: both need an account.
export const MENU_TABS = [
  ["map", "Map", MapIcon], ["jobs", "Jobs", BriefcaseBusiness], ["online", "Online", Globe], ["garage", "Garage", Car, true],
  ["homes", "Homes", House, true], ["stats", "Stats", Trophy], ["style", "Style", Shirt], ["settings", "Settings", Settings],
];
export const tabsFor = (guest) => MENU_TABS.filter((t) => !(guest && t[3]));
export const MENU_KEY = "KeyN";

// What one keydown does to the menu: "open", "close" or undefined (not the menu's key; the game gets it).
// blocked: something else has the screen (pause menu, map, a shop, the arena), so N stays with the game.
export function menuKey(event, active, blocked = false) {
  if (!event || event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey)
    return undefined;
  if (event.key === "Escape" || event.code === "Escape") return active ? "close" : undefined;
  if (event.target?.closest?.("input,textarea,select,[contenteditable=true]")) return undefined;
  if (event.code !== MENU_KEY) return undefined;
  if (active) return "close";
  return blocked ? undefined : "open";
}

const mcss = `
.ddn{position:absolute;inset:0;z-index:30;display:flex;align-items:center;justify-content:center;background:${T.scrim};pointer-events:auto;
  font-family:${HUD_FONT};color:${T.text};animation:fadeIn .2s ease;backdrop-filter:blur(4px);-webkit-backdrop-filter:blur(4px)}
.ddn-panel{width:min(1180px,calc(100vw - 32px));height:min(820px,calc(100vh - 32px));display:flex;flex-direction:column;background:${T.panelSolid};
  border:1px solid ${T.line};border-radius:${T.radius}px;box-shadow:0 8px 24px rgba(0,0,0,0.22);overflow:hidden;outline:none}
.ddn-head{display:flex;align-items:stretch;gap:8px;border-bottom:1px solid ${T.lineStrong};padding:0 8px 0 4px;flex-shrink:0}
.ddn-tabs{display:flex;flex:1;min-width:0;overflow-x:auto;scrollbar-width:none}
.ddn-tabs::-webkit-scrollbar{display:none}
.ddn-tab{display:flex;align-items:center;gap:8px;background:transparent;border:0;border-bottom:2px solid transparent;color:${T.dim};font:500 14px ${HUD_FONT};
  padding:0 16px;min-height:52px;white-space:nowrap;cursor:pointer}
.ddn-tab:hover{color:${T.text};background:${T.hover}}
.ddn-tab[aria-selected=true]{color:${T.text};font-weight:600;border-bottom-color:${T.accent}}
.ddn-tab:focus-visible{outline:2px solid ${T.accent};outline-offset:-4px}
.ddn-side{display:flex;align-items:center;gap:12px;flex-shrink:0}
.ddn-wallet{display:grid;gap:1px;font:600 12px ${HUD_FONT};font-variant-numeric:tabular-nums}
.ddn-wallet span{display:flex;align-items:center;gap:6px}
.ddn-wallet span:first-child{color:${HC.good}}
.ddn-key{font-size:11px;color:${T.faint};white-space:nowrap}
.ddn-x{display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;padding:0 !important}
.ddn-body{flex:1;min-height:0;overflow:auto;padding:18px 22px 24px;position:relative}
.ddn-body.ddn-fill{padding:0;overflow:hidden}
@media (max-width:760px),(max-height:520px){
  .ddn-panel{width:100vw;height:100vh;border-radius:0;border:0}
  .ddn-tab{padding:0 12px;min-height:46px;font-size:13px}
  .ddn-key,.ddn-wallet{display:none}
  .ddn-body{padding:12px}
}
@media (max-width:480px){.ddn-tab span{display:none}.ddn-tab{padding:0 14px}}
`;
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });

// tab: the open tab; setTab(id); onClose(); panels: { id: () => node } (only the open tab's function runs);
// guest: signed out (no Garage, Homes or money); wallet: { cash, bank } for signed-in players.
export function MainMenu({ tab, setTab, onClose, panels = {}, guest = false, wallet = null, fill = {} }) {
  const tabs = tabsFor(guest);
  const cur = tabs.some((t) => t[0] === tab) ? tab : tabs[0][0];
  const panel = useRef(null);
  useEffect(() => {
    const b = panel.current && panel.current.querySelector(".ddn-tab[aria-selected=true]");
    if (b) { if (typeof b.scrollIntoView === "function") b.scrollIntoView({ block: "nearest", inline: "nearest" }); }
  }, [cur]);
  useEffect(() => { if (panel.current && typeof panel.current.focus === "function") panel.current.focus(); }, []);
  // arrows on the tab strip move between tabs
  const onTabKey = (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    const i = tabs.findIndex((t) => t[0] === cur), n = tabs.length;
    setTab(tabs[(i + (e.key === "ArrowRight" ? 1 : n - 1)) % n][0]);
  };
  const body = panels[cur];
  return <div className="ddn" data-menu={cur} onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <style>{mcss}</style>
    <div className="ddn-panel ddmenu" role="dialog" aria-modal="true" aria-label="Menu" tabIndex={-1} ref={panel}>
      <div className="ddn-head">
        <div className="ddn-tabs" role="tablist" aria-label="Menu sections" onKeyDown={onTabKey}>
          {tabs.map(([id, label, Icon]) => <button key={id} type="button" role="tab" className="ddn-tab" data-menu-tab={id}
            aria-selected={cur === id} tabIndex={cur === id ? 0 : -1} onClick={() => setTab(id)}>
            <Icon size={17} strokeWidth={1.75} aria-hidden="true" /><span>{label}</span></button>)}
        </div>
        <div className="ddn-side">
          {!guest && wallet && <div className="ddn-wallet" data-menu-wallet>
            <span aria-label="Cash"><Banknote size={14} aria-hidden="true" />{dollars.format(wallet.cash)}</span>
            <span aria-label="Bank"><Landmark size={14} aria-hidden="true" />{dollars.format(wallet.bank)}</span>
          </div>}
          <span className="ddn-key">N or Esc to close</span>
          <button type="button" className="ddn-x" style={btnStyle()} aria-label="Close menu" onClick={onClose}><X size={18} aria-hidden="true" /></button>
        </div>
      </div>
      <div className={fill[cur] ? "ddn-body ddn-fill" : "ddn-body"} role="tabpanel" data-menu-body={cur} key={cur}>
        {typeof body === "function" ? body() : body || null}
      </div>
    </div>
  </div>;
}
