// Online plan 33.3 (A-mountaudit): the ATM screen. Reads src/game/atm-live.js (onAtm / atmView); every button asks
// atm-live.js bankMove, which asks the server (/api/bank). Nothing here changes money.
// Minimal Drift District HUD language (hudTheme.js): smoked glass, hairlines, Inter, mono numbers, no neon.
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Landmark, X } from "lucide-react";
import { HC, HUD_FONT, HUD_MONO, T, btnStyle, menuHead } from "./hudTheme.js";
import { atmView, bankMove, closeAtm, onAtm } from "../game/atm-live.js";

const money = (n) => "$" + Math.max(0, Math.round(Number(n) || 0)).toLocaleString("en-US");
const panel = {
  background: T.panelSolid, backdropFilter: T.blur, WebkitBackdropFilter: T.blur, border: `1px solid ${T.lineStrong}`,
  borderRadius: T.radius, boxShadow: "0 8px 24px rgba(0,0,0,0.28)", color: T.text, fontFamily: HUD_FONT, boxSizing: "border-box",
};
const field = {
  width: "100%", boxSizing: "border-box", padding: "8px 10px", fontSize: 14, fontFamily: HUD_MONO, color: T.text,
  background: "rgba(255,255,255,0.05)", border: `1px solid ${T.lineStrong}`, borderRadius: T.radiusSm, outline: "none",
};

// v: atmView(); move(type, amount) -> Promise; onClose()
export function AtmPanel({ v, move, onClose }) {
  const [amount, setAmount] = useState("");
  if (!v) return null;
  const n = Math.floor(Number(amount));
  const ok = Number.isSafeInteger(n) && n > 0 && !v.busy && v.signed;
  const go = (type, a) => { void move(type, a).then((r) => { if (r && r.ok) setAmount(""); }); };
  return (
    <div style={{ position: "absolute", inset: 0, background: T.scrim, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "auto" }}
      onMouseDown={(e) => e.stopPropagation()}>
      <div data-atm-screen={v.id} role="dialog" aria-label="ATM" style={{ ...panel, width: "min(360px, calc(100vw - 24px))", padding: "16px 18px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 700 }}><Landmark size={16} strokeWidth={1.75} aria-hidden="true" />{v.bank}</div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: "none", border: "none", color: T.dim, cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={{ fontSize: 12, color: T.dim, marginTop: 2 }}>{v.label}</div>
        {v.signed ? (
          <>
            <div style={{ display: "flex", gap: 10, marginTop: 14 }}>
              {[["Cash", v.cash, "cash"], ["Bank", v.savings, "bank"]].map(([label, val, k]) => (
                <div key={k} style={{ flex: 1, padding: "10px 12px", border: `1px solid ${T.line}`, borderRadius: T.radiusSm }}>
                  <div style={{ fontSize: 11, color: T.faint, letterSpacing: 1.2, textTransform: "uppercase" }}>{label}</div>
                  <div data-atm-balance={k} style={{ fontFamily: HUD_MONO, fontSize: 17, fontWeight: 600, marginTop: 4 }}>{v.loaded ? money(val) : "…"}</div>
                </div>
              ))}
            </div>
            <div style={menuHead}>Amount</div>
            <input data-atm-amount type="number" min="1" step="1" inputMode="numeric" value={amount} placeholder="0"
              onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))} style={field} autoFocus />
            <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
              <button type="button" data-atm-do="deposit" disabled={!ok} onClick={() => go("deposit", n)} style={{ ...btnStyle("primary"), flex: 1, opacity: ok ? 1 : 0.5 }}>Deposit</button>
              <button type="button" data-atm-do="withdraw" disabled={!ok} onClick={() => go("withdraw", n)} style={{ ...btnStyle(), flex: 1, opacity: ok ? 1 : 0.5 }}>Withdraw</button>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button type="button" data-atm-do="deposit-all" disabled={v.busy || v.cash <= 0} onClick={() => go("deposit", "all")} style={{ ...btnStyle(), flex: 1, opacity: v.busy || v.cash <= 0 ? 0.5 : 1 }}>Deposit all</button>
              <button type="button" data-atm-do="withdraw-all" disabled={v.busy || v.savings <= 0} onClick={() => go("withdraw", "all")} style={{ ...btnStyle(), flex: 1, opacity: v.busy || v.savings <= 0 ? 0.5 : 1 }}>Withdraw all</button>
            </div>
            <div style={{ fontSize: 11.5, color: T.faint, marginTop: 10, lineHeight: 1.45 }}>
              Money in the bank is safe when you die or get arrested. Above {money(v.feeOver)} the bank keeps {v.feePct}% a day of the part over it.
            </div>
          </>
        ) : null}
        {v.note && <div data-atm-note style={{ fontSize: 12.5, color: /^(Deposited|Withdrew)/.test(v.note) ? HC.good : v.signed ? HC.bad : T.dim, marginTop: 12 }}>{v.note}</div>}
        <div style={{ fontSize: 11.5, color: T.faint, marginTop: 10 }}>E or ESC to close</div>
      </div>
    </div>
  );
}

export function AtmScreen() {
  const [, setV] = useState(0);
  useEffect(() => onAtm(() => setV((x) => x + 1)), []);
  useEffect(() => {   // ESC closes the ATM before the game's own menu opens
    const onKey = (e) => { if (e.key === "Escape" && atmView()) { e.preventDefault(); e.stopImmediatePropagation(); closeAtm(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const v = atmView();
  return <div style={{ position: "absolute", inset: 0, pointerEvents: "none", fontFamily: HUD_FONT, zIndex: 41 }}>{v && <AtmPanel v={v} move={bankMove} onClose={closeAtm} />}</div>;
}

let root = null;
export function mountAtmScreen() {
  if (root || typeof document === "undefined") return;
  const el = document.createElement("div");
  el.id = "atm-screen";
  el.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:41";
  document.body.appendChild(el);
  root = createRoot(el);
  root.render(<AtmScreen />);
}
export default AtmScreen;
