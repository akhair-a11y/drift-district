import React, { useState, useEffect, useRef } from "react";
import { PAINTS, RIMS, NEONS, hexCss } from "../config.js";
import { paying, garagePress, garagePrice, priceFor, usd, usdShort } from "../game/shop-buy.js";
import { econ, onEcon } from "../game/economy.js";

// 33.4: signed-in players pay for a respray, every mod level above STOCK (or above what's fitted, for engine, brakes
// and handling) and repairs (scaled by the damage); the price shows on each option and the server charges it
// (worker/prices.js) before the change is made. Refused = nothing changes and the message shows under the buttons.
// Picking what's already fitted, STOCK, neon OFF or no nitro is free. Guests: everything free, exactly as before.
export function GarageMenu({ ui, api, glass, kbd }) {
  const paid = paying();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [cash, setCash] = useState(econ.cash);
  const live = useRef(true);
  useEffect(() => () => { live.current = false; }, []);
  useEffect(() => (paid ? onEcon((e) => setCash(e.cash)) : undefined), [paid]);
  const call = (fn, arg) => () => {
    if (!api.current) return;
    if (!paid) return api.current[fn](arg);   // guests: as before
    if (busy) return;
    const p = garagePrice(ui, fn, arg);
    if (p) { setBusy(true); setMsg(""); }
    garagePress(ui, fn, arg, () => api.current && api.current[fn](arg)).then((r) => {   // pays first, then the change
      if (live.current && p) { setBusy(false); setMsg(r.ok ? `PAID ${usd(r.price || 0)}${r.saved ? " · SAVED TO YOUR CAR" : ""}` : String(r.error || "That didn't go through.").toUpperCase()); }
    });
  };
  // a small price line under an option (signed in, and only when picking it costs money)
  const tagOf = (fn, arg) => { const p = paid ? garagePrice(ui, fn, arg) : 0; return p ? <div style={{ fontSize: 9.5, opacity: 0.75, marginTop: 2 }}>{usdShort(p)}</div> : null; };
  const priceHead = (fn, item) => (paid ? " · " + usd(priceFor("mod", item, 1)) : "");
  const section = { marginTop: 14, fontSize: 10, letterSpacing: 2.5, opacity: 0.6, fontWeight: 700 };
  const row = { display: "flex", flexWrap: "wrap", gap: 7, marginTop: 7 };
  const sw = (c, on) => ({
    width: 26, height: 26, borderRadius: 8, cursor: "pointer", background: c == null ? "transparent" : hexCss(c),
    border: on ? "2px solid #fff" : "1px solid rgba(255,255,255,0.25)",
    boxShadow: on ? "0 0 12px rgba(255,255,255,0.55)" : "none", fontSize: 9, color: "#ddd",
    display: "flex", alignItems: "center", justifyContent: "center",
  });
  const seg = (on) => ({
    flex: 1, padding: "7px 0", borderRadius: 8, cursor: "pointer", textAlign: "center", fontSize: 12, fontWeight: 700,
    background: on ? "linear-gradient(135deg,#ff4fd8,#7a5cff)" : "rgba(255,255,255,0.07)",
    border: "1px solid rgba(255,255,255,0.16)", color: "#fff",
  });
  const btn = (accent, disabled) => ({
    width: "100%", marginTop: 8, padding: "10px 0", borderRadius: 10, fontWeight: 800, fontSize: 13, letterSpacing: 1,
    cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.4 : 1, color: "#fff",
    background: accent || "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.18)",
  });
  const levels = ["STOCK", "L1", "L2", "L3"];
  const rims = ui.rims || RIMS, neons = ui.neons || NEONS;   // stage 15.3: the game sends its longer colour lists
  const pick = (names, cur, fn) => names && (
    <div style={{ ...row, flexWrap: "nowrap" }}>{names.map((l, i) => <div key={l} style={{ ...seg(cur === i), fontSize: 10.5 }} onClick={call(fn, i)}>{l}{tagOf(fn, i)}</div>)}</div>
  );
  return (
    <div style={{ ...glass, pointerEvents: "auto", position: "absolute", top: "50%", right: 22, transform: "translateY(-50%)",
      width: 320, maxHeight: "86vh", overflowY: "auto", padding: "18px 18px 16px", animation: "fadeIn 0.35s ease",
      boxShadow: "0 20px 60px rgba(0,0,0,0.5), 0 0 40px rgba(255,79,216,0.15)" }}>
      <div style={{ fontStyle: "italic", fontWeight: 900, fontSize: 22, letterSpacing: 2,
        background: "linear-gradient(90deg,#ff7be6,#9fe8ff)", WebkitBackgroundClip: "text", color: "transparent" }}>AYAN AUTOS</div>
      <div style={{ fontSize: 12, opacity: 0.75, marginTop: 2 }}>{ui.name} · body {ui.health}%</div>
      <div style={section}>PAINT{priceHead("paint", "paint")}</div>
      <div style={row}>{PAINTS.map((c) => <div key={c} style={sw(c, ui.paint === c)} onClick={call("paint", c)} />)}</div>
      {ui.finishes && <div style={section}>FINISH</div>}
      {pick(ui.finishes, ui.finish, "finish")}
      <div style={section}>RIMS{priceHead("rim", "rim")}</div>
      <div style={row}>{rims.map((c) => <div key={c} style={sw(c, ui.rim === c)} onClick={call("rim", c)} />)}</div>
      <div style={section}>NEON UNDERGLOW{priceHead("neon", "neon")}</div>
      <div style={row}>{neons.map((c) => <div key={String(c)} style={sw(c, ui.neon === c)} onClick={call("neon", c)}>{c == null ? "OFF" : ""}</div>)}</div>
      {ui.tints && <div style={section}>WINDOW TINT</div>}
      {pick(ui.tints, ui.tint, "tint")}
      {ui.canSpoiler && <div style={section}>SPOILER</div>}
      {ui.canSpoiler && pick(ui.spoilers, ui.spoiler, "spoiler")}
      <div style={section}>ENGINE</div>
      <div style={{ ...row, flexWrap: "nowrap" }}>{levels.map((l, i) => <div key={l} style={seg(ui.engine === i)} onClick={call("engine", i)}>{l}{tagOf("engine", i)}</div>)}</div>
      <div style={section}>BRAKES</div>
      <div style={{ ...row, flexWrap: "nowrap" }}>{levels.map((l, i) => <div key={l} style={seg(ui.brakes === i)} onClick={call("brakes", i)}>{l}{tagOf("brakes", i)}</div>)}</div>
      {ui.handling != null && <div style={section}>HANDLING</div>}
      {ui.handling != null && <div style={{ ...row, flexWrap: "nowrap" }}>{levels.map((l, i) => <div key={l} style={seg(ui.handling === i)} onClick={call("handling", i)}>{l}{tagOf("handling", i)}</div>)}</div>}
      <div style={section}>NITRO</div>
      <div style={{ ...row, flexWrap: "nowrap" }}>
        <div style={seg(!ui.nitro)} onClick={call("nitro", false)}>NONE</div>
        <div style={seg(ui.nitro)} onClick={call("nitro", true)}>FITTED · <span style={{ opacity: 0.8 }}>SHIFT</span>{tagOf("nitro", true)}</div>
      </div>
      <button style={btn("linear-gradient(135deg,#2e9b5a,#3fd18a)", ui.health >= 100 || busy)} disabled={ui.health >= 100 || busy} onClick={call("repair")}>REPAIR{paid && ui.health < 100 ? " · " + usd(garagePrice(ui, "repair")) : ""}</button>
      <button style={btn(null, ui.own || ui.isStored)} disabled={ui.own || ui.isStored} onClick={call("store")}>
        {ui.own ? "YOUR CAR ALWAYS WAITS AT SPAWN" : ui.isStored ? "ALREADY IN YOUR GARAGE" : `STORE IN GARAGE · ${ui.stored}/4`}
      </button>
      {paid && <div data-garage-pay="" style={{ marginTop: 8, fontSize: 11, letterSpacing: 0.8, fontWeight: 700, textAlign: "center", color: msg && !msg.startsWith("PAID") ? "#ff8a7a" : "rgba(255,255,255,0.7)" }}>
        {busy ? "PAYING…" : msg || "CASH " + usd(cash)}</div>}
      <button style={btn("linear-gradient(135deg,#ff4fd8,#7a5cff)")} onClick={call("close")}>DRIVE OUT <span style={{ ...kbd, marginLeft: 8 }}>ESC</span></button>
    </div>
  );
}

/* ---------------- settings: defaults + pause menu ---------------- */
