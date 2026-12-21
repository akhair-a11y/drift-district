// 33.6. Render only after the caller supplies the in-game panels and input lock.
// The component never mutates game state or requests balances on its own.
// 33.2 mounts MoneyHud (below): the top bar alone (Cash, Bank, level) fed by src/game/economy.js. The side list and
// the N menu (MainMenu) stay unmounted until their panels are wired: see docs/handoff/money.md.
import React, { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";
import { HUD_FONT, T, HC } from "./hudTheme.js";
import { SideMenu, sections, menuLayout } from "./SideMenu.jsx";
import { TopBar } from "./TopBar.jsx";
export { menuLayout, sections };
export const TOP_BAR = { top: 8, height: 46, maxWidth: 360 };   // 33.2 (MoneyHud below)

const css = `
.dd33{position:absolute;inset:0;pointer-events:none;font:600 14px ${HUD_FONT};color:${T.text}}
.dd33 button{pointer-events:auto;color:inherit;font:inherit;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:10px;background:${T.panel};border:1px solid ${T.line};border-radius:9px;min-height:36px;padding:0 13px}
.dd33 button:hover,.dd33 button:focus-visible{background:${T.panelSolid}}
.dd33 button:focus-visible{outline:2px solid ${T.accent};outline-offset:-3px}
.dd33-rail{position:absolute;left:18px;display:grid;gap:5px}
.dd33-rail button{justify-content:flex-start;width:fit-content}
.dd33-rail .dd33-pay{color:${HC.good}}
.dd33-top{position:absolute;left:50%;transform:translateX(-50%);top:12px;display:flex;align-items:center;gap:16px;background:${T.panelSolid};padding:6px 14px;border:1px solid ${T.line};border-radius:13px;white-space:nowrap;font-variant-numeric:tabular-nums}
.dd33-top:empty{display:none}
.dd33-wallet{display:grid;gap:2px;font-size:13px}
.dd33-wallet span{display:flex;align-items:center;gap:7px}
.dd33-wallet span:first-child{color:${HC.good}}
.dd33-level{font-size:12px;text-transform:uppercase;letter-spacing:.08em}
.dd33-level progress{display:block;height:6px;width:96px;accent-color:${T.accent};margin-top:4px}
.dd33-top button{color:${T.onAccent};background:${T.accent}}
.dd33-top button:hover,.dd33-top button:focus-visible{background:${HC.cyan}}
.dd33-right{position:absolute;top:16%;right:18px;display:grid;justify-items:end;gap:6px;text-shadow:0 1px 3px #000}
.dd33-right aside{background:${T.panelSolid};border-left:3px solid ${T.accent};padding:12px;max-width:230px;display:grid;gap:8px}
.dd33-right small{color:${T.accent};text-transform:uppercase;letter-spacing:.09em}
.dd33-dialog{position:absolute;inset:0;pointer-events:auto;background:${T.scrim};display:flex;flex-direction:column;padding:clamp(10px,3vw,54px);backdrop-filter:blur(9px)}
.dd33-dialog header{display:flex;gap:8px;align-items:center;background:${T.panelSolid};padding-right:6px;border-bottom:1px solid ${T.lineStrong}}
.dd33-tabs{display:flex;flex:1;overflow-x:auto}
.dd33-tabs button{background:transparent;border:0;border-radius:0;border-bottom:3px solid transparent;color:${T.dim};min-height:54px;padding:0 18px;white-space:nowrap}
.dd33-tabs [aria-current]{color:white;border-bottom-color:${T.accent};background:${T.hover}}
.dd33-content{flex:1;overflow:auto;background:${T.panelSolid};padding:clamp(12px,2vw,32px)}
.dd33-small .dd33-rail{left:10px}
.dd33-small .dd33-rail button{height:44px;width:44px;padding:0}
.dd33-small .dd33-top{left:64px;transform:none;max-width:calc(100% - 92px);overflow:auto;padding:5px 8px;gap:10px}
.dd33-small .dd33-level progress{width:56px}
.dd33-small .dd33-tabs button{padding:0 12px}
.dd33-small .dd33-dialog header>button{min-height:44px}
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

export function menuKey(event,active) {
  if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.altKey || event.metaKey)
    return undefined;
  if (event.key === "Escape" && active) return null;
  if (event.target?.closest?.("input,textarea,select,[contenteditable=true]")) return undefined;
  if (event.code === "KeyN") return active ? null : "jobs";
}

function Shop({panels}) {
  const [page,setPage] = useState("gunshop");
  return <>
    <div className="dd33-tabs">
      {["gunshop","style"].map(id=><button key={id} aria-current={page===id ? "page" : undefined}
        onClick={()=>setPage(id)}>{id==="gunshop" ? "Weapons" : "Style"}</button>)}
    </div>
    {panels[page]}
  </>;
}

export function MainMenu({width,height,touch,guest,wallet,payday,level,xp,next,events,
  suggestion,hints,account,panels,onOpenChange,initial=null}) {
  const [active,setActive] = useState(initial);
  const dialog = useRef(null);
  const layout = menuLayout(width,height,touch,!guest && !!payday);
  function open(id) {
    onOpenChange(!!id);
    setActive(id);
  }
  useEffect(()=>{
    const handle = event => {
      const id = menuKey(event,active);
      if (id === undefined) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      open(id);
    };
    window.addEventListener("keydown",handle,true);
    return ()=>window.removeEventListener("keydown",handle,true);
  },[active,onOpenChange]);
  useEffect(()=>{
    if (!active) return;
    const button = dialog.current.querySelector("header [aria-current]");
    button?.focus();
    button?.scrollIntoView({block:"nearest",inline:"nearest"});
  },[active]);
  return <div className={layout.compact?"dd33 dd33-small":"dd33"}>
    <style>{css}</style>
    {active ? <div role="dialog" aria-modal="true" aria-label="District menu" ref={dialog} className="dd33-dialog">
      <header>
        <nav className="dd33-tabs" aria-label="Sections">
          {sections.map(([id,label,Icon])=><button key={id} aria-current={active===id?"page":undefined}
            onClick={()=>open(id)}><Icon size={17}/>{label}</button>)}
        </nav>
        <button aria-label="Close menu" onClick={()=>open(null)}><X size={19}/></button>
      </header>
      <div className="dd33-content" key={active}>
        {active==="shop" ? <Shop panels={panels}/> : panels[active]}
      </div>
    </div> : <>
      <SideMenu layout={layout} open={open} payday={!guest && payday}/>
      <TopBar account={account} wallet={guest ? null : wallet} level={level} xp={xp} next={next}
        events={events} compact={layout.compact}/>
      {!layout.compact && <div className="dd33-right">
        {hints}
        {suggestion && <aside><small>Suggested job</small>{suggestion.name}
          <button onClick={suggestion.ignore}>Ignore</button></aside>}
      </div>}
    </>}
  </div>;
}
