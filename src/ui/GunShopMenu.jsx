import React from "react";
import { familyFor, HUD_FONT, HUD_MONO } from "./hudTheme.js";

// P7: the "3INCH PUNISHER" gun shop menu (state from gunshop.js gunShopState(), actions through gunApi)
// R14: everything is free: TAKE a gun, top up its ammo, or TAKE EVERYTHING (every gun, ammo filled to the cap)
// R19b: tactical family of docs/design-language.md (shared with the deathmatch): olive drab panel, bone text,
// coyote-tan accent (the one primary, TAKE EVERYTHING, is a tan fill with dark olive text), hairline rows,
// outline buttons, counts in the mono stack, no gradients or glow.
const F = familyFor("gunshop");
const TAC = {
  ...F, dim: "rgba(236,232,220,0.58)", faint: "rgba(236,232,220,0.34)", lineStrong: "rgba(236,232,220,0.18)",
};
export function GunShopMenu({ ui, api, glass, kbd }) {
  const call = (fn, arg) => () => api.current && api.current[fn] && api.current[fn](arg);
  const head = { marginTop: 16, paddingBottom: 6, fontSize: 10.5, letterSpacing: 1.6, color: TAC.dim, fontWeight: 600,
    textTransform: "uppercase", borderBottom: `1px solid ${TAC.line}` };
  const row = { display: "flex", alignItems: "center", gap: 10, padding: "11px 2px", borderBottom: `1px solid ${TAC.line}` };
  const tag = { fontSize: 10, letterSpacing: 1.4, color: TAC.faint, fontWeight: 600, marginTop: 3, textTransform: "uppercase" };
  const btn = (on, primary) => ({
    minWidth: 92, padding: "7px 10px", borderRadius: 7, fontWeight: 600, fontSize: 11.5, letterSpacing: 1.2, textAlign: "center",
    textTransform: "uppercase", cursor: on ? "pointer" : "default", whiteSpace: "nowrap", boxSizing: "border-box",
    color: primary && on ? TAC.onAccent : on ? TAC.text : TAC.faint,
    background: primary && on ? TAC.accent : "transparent",
    border: `1px solid ${primary && on ? TAC.accent : on ? TAC.lineStrong : TAC.line}`,
  });
  const guns = ui.items;
  const ammo = ui.items.filter((it) => !it.melee && it.owned);
  const belt = ui.belt;   // R20: the Tactical Belt (grenades.js beltShopItem)
  const allDone = ui.items.every((it) => it.owned && (it.melee || it.full)) && (!belt || belt.full);
  const handLabel = (it) => (it.melee ? "Melee" : it.hands === 1 ? "One-handed · driver can use" : "Two-handed");
  const name = { fontWeight: 600, fontSize: 13, letterSpacing: 0.6 };
  return (
    <div style={{ ...glass, pointerEvents: "auto", position: "absolute", top: "50%", right: 22, transform: "translateY(-50%)", zIndex: 20,
      width: 380, maxWidth: "94vw", maxHeight: "88vh", overflowY: "auto", padding: "18px 18px 16px", animation: "fadeIn 0.3s ease",
      color: TAC.text, background: TAC.panel, border: `1px solid ${TAC.line}`, borderRadius: 10,
      boxShadow: "0 18px 48px rgba(0,0,0,0.5)", fontFamily: HUD_FONT }}>
      <div style={{ fontWeight: 600, fontSize: 19, letterSpacing: 3, textTransform: "uppercase" }}>3Inch Punisher</div>
      <div style={{ height: 2, width: 44, background: TAC.accent, marginTop: 6 }} />
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 8 }}>
        <div style={{ fontSize: 10.5, letterSpacing: 1.6, color: TAC.dim, fontWeight: 600 }}>GUNS · AMMO · ESC OR E TO LEAVE</div>
        <div style={{ fontWeight: 600, fontSize: 12, color: TAC.accent, letterSpacing: 1.6 }}>ALL FREE</div>
      </div>
      <div style={{ ...btn(!allDone, true), width: "100%", marginTop: 14, padding: "11px 0", fontSize: 13, letterSpacing: 1.6 }}
        onClick={allDone ? undefined : call("takeAll")}>{allDone ? "Fully loaded" : "Take everything · free"}</div>
      {belt && (<>
        <div style={head}>Gear</div>
        <div style={row}>
          <div style={{ flex: 1 }}>
            <div style={name}>{belt.name}</div>
            <div style={tag}>{belt.owned ? `${belt.n} / ${belt.cap} grenades · hold Z` : `${belt.cap} grenades · hold Z`} · knife · K</div>
          </div>
          {belt.full
            ? <div style={btn(false)}>Full</div>
            : <div style={btn(true)} onClick={call("takeBelt")}>{belt.owned ? "Refill · free" : "Take · free"}</div>}
        </div>
      </>)}
      <div style={head}>Guns</div>
      {guns.map((it) => (
        <div key={it.id} style={row}>
          <div style={{ flex: 1 }}>
            <div style={name}>{it.name}</div>
            <div style={tag}>{handLabel(it)}</div>
          </div>
          {it.owned
            ? <div style={btn(false)}>Owned</div>
            : <div style={btn(true)} onClick={call("buyGun", it.id)}>Take · free</div>}
        </div>
      ))}
      <div style={head}>Ammo</div>
      {ammo.map((it) => (
        <div key={it.id} style={row}>
          <div style={{ flex: 1 }}>
            <div style={name}>{it.name}</div>
            <div style={{ ...tag, fontFamily: HUD_MONO, letterSpacing: 0.6 }}>{it.mag} / {it.res} ROUNDS</div>
          </div>
          {it.full
            ? <div style={btn(false)}>Full</div>
            : <div style={{ ...btn(true), fontFamily: HUD_MONO, letterSpacing: 0.4 }} onClick={call("buyAmmo", it.id)}>+{it.box} · FREE</div>}
        </div>
      ))}
      <button style={{ ...btn(true), width: "100%", marginTop: 16, padding: "10px 0", fontSize: 12.5, fontFamily: "inherit" }}
        onClick={call("close")}>Done <span style={{ ...kbd, marginLeft: 8 }}>ESC</span></button>
    </div>
  );
}
