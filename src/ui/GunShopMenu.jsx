import React from "react";
import { usd } from "../game/shop-buy.js";

// P7: the "3INCH PUNISHER" gun shop menu (state from gunshop.js gunShopState(), actions through gunApi)
// R14: everything is free: TAKE a gun, top up its ammo, or TAKE EVERYTHING (every gun, ammo filled to the cap)
// 33.4: signed in (ui.paid), ammo boxes, grenade refills and body armour show their price and are paid before you get
// them (gunshop.js paidBuy). Guests see exactly the free shop above.
// 36.1: signed in, each gun shows BUY · $price (bought once, then yours on the server); a gun that's yours but not on
// you shows TAKE · YOURS (36.3: IN YOUR LOCKER when it's kept in a home locker); melee stays TAKE · FREE. No TAKE ALL
// GUNS when signed in.
// 36.2: signed in, one weapon per slot: a gun whose slot is taken says SWAPS YOUR <gun> (gunshop.js slotRoom).
export function GunShopMenu({ ui, api, glass, kbd }) {
  const call = (fn, arg) => () => api.current && api.current[fn] && api.current[fn](arg);
  const head = { marginTop: 14, fontSize: 10, letterSpacing: 2.5, opacity: 0.6, fontWeight: 700 };
  const row = { display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", marginTop: 6, borderRadius: 10,
    background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" };
  const tag = { fontSize: 9, letterSpacing: 1.4, opacity: 0.55, fontWeight: 700, marginTop: 2 };
  const btn = (on) => ({
    minWidth: 96, padding: "8px 10px", borderRadius: 9, fontWeight: 800, fontSize: 12, letterSpacing: 0.8, textAlign: "center",
    cursor: on ? "pointer" : "default", opacity: on ? 1 : 0.45, color: "#fff", whiteSpace: "nowrap",
    background: on ? "linear-gradient(135deg,#c81e14,#ff5a2a)" : "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.18)",
  });
  const guns = ui.items;
  const ammo = ui.items.filter((it) => !it.melee && it.owned);
  const belt = ui.belt;   // R20: the Tactical Belt (grenades.js beltShopItem)
  const paid = !!ui.paid, busy = !!ui.busy, armour = paid ? ui.armour : null;
  const allDone = ui.items.every((it) => it.owned && (it.melee || it.full)) && (!belt || belt.full);
  const handLabel = (it) => (it.melee ? "MELEE" : it.hands === 1 ? "ONE-HANDED · DRIVER CAN USE" : "TWO-HANDED");
  return (
    <div style={{ ...glass, pointerEvents: "auto", position: "absolute", top: "50%", right: 22, transform: "translateY(-50%)", zIndex: 20,
      width: 380, maxWidth: "94vw", maxHeight: "88vh", overflowY: "auto", padding: "18px 18px 16px", animation: "fadeIn 0.3s ease",
      background: "rgba(20,12,12,0.86)", boxShadow: "0 20px 60px rgba(0,0,0,0.55), 0 0 40px rgba(255,60,40,0.18)" }}>
      <div style={{ fontStyle: "italic", fontWeight: 900, fontSize: 22, letterSpacing: 2,
        background: "linear-gradient(90deg,#ffe2d4,#ff4a32)", WebkitBackgroundClip: "text", color: "transparent" }}>3INCH PUNISHER</div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginTop: 2 }}>
        <div style={{ fontSize: 10.5, letterSpacing: 1.5, opacity: 0.55 }}>GUNS · AMMO · ESC OR E TO LEAVE</div>
        {paid ? <div style={{ fontWeight: 900, fontSize: 16, color: "#8dff9a", letterSpacing: 1.2 }}>CASH {usd(ui.cash || 0)}</div>
          : <div style={{ fontWeight: 900, fontSize: 18, color: "#8dff9a", letterSpacing: 1.5 }}>ALL FREE</div>}
      </div>
      {!paid && <div style={{ ...btn(!allDone), width: "100%", marginTop: 12, padding: "11px 0", fontSize: 14, letterSpacing: 1.6, boxSizing: "border-box" }}
        onClick={allDone ? undefined : call("takeAll")}>{allDone ? "FULLY LOADED" : "TAKE EVERYTHING · FREE"}</div>}
      {(belt || armour) && <div style={head}>GEAR</div>}
      {belt && (<>
        <div style={row}>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: 13, letterSpacing: 0.8 }}>{belt.name}</div>
            <div style={tag}>{belt.owned ? `${belt.n} / ${belt.cap} GRENADES · HOLD Z` : `${belt.cap} GRENADES · HOLD Z`} · KNIFE · K</div>
          </div>
          {belt.full
            ? <div style={{ ...btn(false), background: "transparent" }}>FULL</div>
            : <div style={btn(!busy)} onClick={busy ? undefined : call("takeBelt")}>{belt.owned ? (paid ? "REFILL · " + usd(belt.refill || 0) : "REFILL · FREE") : "TAKE · FREE"}</div>}
        </div>
      </>)}
      {armour && (
        <div style={row}>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: 13, letterSpacing: 0.8 }}>{armour.name}</div>
            <div style={tag}>{armour.level} / 100 · FILLS TO 100</div>
          </div>
          {armour.full
            ? <div style={{ ...btn(false), background: "transparent" }}>FULL</div>
            : <div style={btn(!busy)} onClick={busy ? undefined : call("buyArmour")}>BUY · {usd(armour.price)}</div>}
        </div>
      )}
      <div style={head}>GUNS</div>
      {guns.map((it) => (
        <div key={it.id} style={row}>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: 13, letterSpacing: 0.8 }}>{it.name}</div>
            <div style={tag}>{handLabel(it)}{paid && (it.yours || it.locker) ? " · YOURS" : ""}{it.swaps ? " · SWAPS YOUR " + it.swaps : ""}</div>
          </div>
          {it.owned
            ? <div style={{ ...btn(false), background: "transparent" }}>{paid && !it.melee && !it.yours ? "ON YOU" : "OWNED"}</div>
            : !paid || !it.price
              ? <div style={btn(!busy)} onClick={busy ? undefined : call("buyGun", it.id)}>TAKE · FREE</div>
              : it.locker
                ? <div style={{ ...btn(false), background: "transparent" }}>IN YOUR LOCKER</div>
              : it.yours
                ? <div style={btn(!busy)} onClick={busy ? undefined : call("buyGun", it.id)}>TAKE · YOURS</div>
                : <div style={btn(!busy)} onClick={busy ? undefined : call("buyGun", it.id)}>BUY · {usd(it.price)}</div>}
        </div>
      ))}
      <div style={head}>AMMO</div>
      {ammo.map((it) => (
        <div key={it.id} style={row}>
          <div style={{ flex: 1 }}>
            <div style={{ fontWeight: 800, fontSize: 13, letterSpacing: 0.8 }}>{it.name}</div>
            <div style={tag}>{it.mag} / {it.res} ROUNDS</div>
          </div>
          {it.full
            ? <div style={{ ...btn(false), background: "transparent" }}>FULL</div>
            : <div style={btn(!busy)} onClick={busy ? undefined : call("buyAmmo", it.id)}>+{it.box} · {paid ? usd(it.boxPrice) : "FREE"}</div>}
        </div>
      ))}
      <button style={{ width: "100%", marginTop: 14, padding: "11px 0", borderRadius: 10, fontWeight: 800, fontSize: 13, letterSpacing: 1.2, cursor: "pointer",
        color: "#fff", background: "linear-gradient(135deg,#3a1a18,#7a2418)", border: "1px solid rgba(255,255,255,0.2)" }}
        onClick={call("close")}>DONE <span style={{ ...kbd, marginLeft: 8 }}>ESC</span></button>
    </div>
  );
}
