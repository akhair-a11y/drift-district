// Online plan 34.1-34.5 (A-mountaudit): the safe homes' screens. Reads src/game/safe-homes.js (onSafeHome / SH):
//  - at an apartment building's entrance: the building's list (price, vault, garage slots; Buy asks twice; Go inside);
//  - inside your motel room or apartment: the laptop (LaptopMenu.jsx: overview, the job board in its Jobs tab, garage
//    slots, "Safe home: no raids", sell an apartment) and the vault (VaultScreen.jsx, apartments only).
// Server-authoritative: every button asks safe-homes.js, which asks the server; nothing here changes money or homes.
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Building2, X } from "lucide-react";
import { HC, HUD_FONT, HUD_MONO, T, btnStyle } from "./hudTheme.js";
import { LaptopMenu } from "./LaptopMenu.jsx";
import { VaultScreen } from "./VaultScreen.jsx";
import { JobBoardPanel } from "./job-board.jsx";
import { missions } from "../game/missions/engine.js";
import { account } from "../game/account.js";
import { SH, buildingRows, buyHome, closeSafeMenu, goInside, laptopView, onSafeHome, openVault, runHomeAction, sellHome, vaultMove, vaultView } from "../game/safe-homes.js";

const money = (n) => (n === null ? "No limit" : "$" + Math.max(0, Math.round(Number(n) || 0)).toLocaleString("en-US"));
const panel = {
  background: T.panelSolid, backdropFilter: T.blur, WebkitBackdropFilter: T.blur, border: `1px solid ${T.lineStrong}`,
  borderRadius: T.radius, boxShadow: "0 8px 24px rgba(0,0,0,0.28)", color: T.text, fontFamily: HUD_FONT, boxSizing: "border-box",
};

// rows: buildingRows(); signed: account signed in; note, busy, confirm: SH's
export function BuildingMenu({ rows, signed, note, busy, confirm, onBuy, onEnter, onClose }) {
  return (
    <div style={{ position: "absolute", inset: 0, background: T.scrim, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "auto" }}
      onMouseDown={(e) => e.stopPropagation()}>
      <div data-safe-building role="dialog" aria-label="Apartments" style={{ ...panel, width: "min(440px, calc(100vw - 24px))", padding: "16px 18px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 700 }}><Building2 size={16} strokeWidth={1.75} aria-hidden="true" />Apartments</div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: "none", border: "none", color: T.dim, cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={{ fontSize: 12, color: T.dim, marginTop: 2 }}>Safe homes: a private copy each, no raids.</div>
        {rows.map((r) => {
          const asking = confirm && confirm.id === r.id && confirm.kind === "buy";
          return (
            <div key={r.id} data-safe-row={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 0", borderTop: `1px solid ${T.line}`, marginTop: 8 }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>{r.name}</div>
                <div style={{ fontSize: 11.5, color: T.dim, fontFamily: HUD_MONO }}>Vault {money(r.vault)} · {r.garage} cars · {r.locker} gun slots</div>
              </div>
              {r.mine
                ? <button type="button" data-safe-enter={r.id} onClick={() => onEnter(r.id)} style={btnStyle("primary")}>Go inside</button>
                : <>
                  <span style={{ fontFamily: HUD_MONO, fontSize: 13, color: HC.gold || T.text }}>{money(r.price)}</span>
                  <button type="button" data-safe-buy={r.id} disabled={!signed || busy} onClick={() => onBuy(r.id)}
                    style={{ ...btnStyle(asking ? "primary" : undefined), opacity: !signed || busy ? 0.5 : 1 }}>{asking ? "Confirm" : "Buy"}</button>
                </>}
            </div>
          );
        })}
        {note && <div data-safe-note style={{ fontSize: 12.5, color: /is yours|^Sold/.test(note) ? HC.good : /\?/.test(note) ? HC.warn : T.dim, marginTop: 10 }}>{note}</div>}
        <div style={{ fontSize: 11.5, color: T.faint, marginTop: 10 }}>The server takes the price from your Bank first, then Cash. E or ESC to close.</div>
      </div>
    </div>
  );
}

export function SafeHomeHud() {
  const [, setV] = useState(0);
  useEffect(() => onSafeHome(() => setV((x) => x + 1)), []);
  useEffect(() => {   // ESC closes a menu here before the game's own menu opens
    const onKey = (e) => { if (e.key === "Escape" && SH.menu) { e.preventDefault(); e.stopImmediatePropagation(); closeSafeMenu(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const m = SH.menu, signed = account.state === "signed";
  const lap = laptopView(), vault = vaultView();
  const onLaptop = (actionId, payload = {}) => {
    const id = m && m.id;
    if (actionId === "vault") { void openVault(id); return; }
    if (actionId === "laptop" && payload.subAction === "sell") { void sellHome(id); return; }
    void runHomeAction(actionId, payload);
  };
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", fontFamily: HUD_FONT, zIndex: 41 }}>
      {m && m.kind === "building" && <BuildingMenu rows={buildingRows()} signed={signed} note={SH.note} busy={SH.busy} confirm={SH.confirm}
        onBuy={(id) => void buyHome(id)} onEnter={(id) => goInside(id)} onClose={closeSafeMenu} />}
      {lap && <div style={{ pointerEvents: "auto" }} data-safe-laptop={lap.id}>
        <LaptopMenu home={lap} playerId="me" jobBoard={signed ? <JobBoardPanel engine={missions} account={account} onStarted={closeSafeMenu} /> : null}
          onAction={onLaptop} onClose={closeSafeMenu} statusMessage={SH.note} />
      </div>}
      {vault && <div style={{ pointerEvents: "auto" }}><VaultScreen vault={vault} onMove={vaultMove} onClose={closeSafeMenu} notice={SH.note || ""} /></div>}
    </div>
  );
}

let root = null;
export function mountSafeHomeHud() {
  if (root || typeof document === "undefined") return;
  const el = document.createElement("div");
  el.id = "safe-home-hud";
  el.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:41";
  document.body.appendChild(el);
  root = createRoot(el);
  root.render(<SafeHomeHud />);
}
export default SafeHomeHud;
