import React, { useState, useEffect, useRef } from "react";
import { hexCss, inputStyle } from "../config.js";
import { buildCats, navKey, canStop, rowFocus } from "./style-cats.js";
import { setPreviewFocus } from "../game/21-graphics.js";
import { HUD_FONT } from "./hudTheme.js";
import { paying, payCart, usd, CLOTHES } from "../game/shop-buy.js";
import { clothesCart, cartTotal, revertCart } from "../game/look-studio.js";
import { econ, onEcon } from "../game/economy.js";
import { flash } from "../game/14-law-loop.js";

// SWEENEY JEANS clothing menu: categories down the side, the category's items with pictures on the right. Moving
// through a list tries each item on; ENTER keeps it, ESC puts back what you had and goes back to the categories
// (ESC there leaves the shop). Mouse: click a category, click an item to wear it. Drag beside the menu to turn.
// 33.4: signed-in players pay for what they leave with. Rows show their price; the footer keeps the cart (everything
// changed since you walked in, look-studio.js clothesCart) and DONE (or ESC / E on the categories) pays it piece by
// piece through the server (shop-buy.js). A piece the server refuses goes back to what you had, with the message.
// Closed some other way (the game closed the shop), the cart is paid the same way in the background.
// Guests: no prices, no requests, exactly as before.
const BASE_URL = (import.meta.env && import.meta.env.BASE_URL) || "/";
// the game's one menu look (Sir, Dec 15: clean and minimal, same as the rest of the game): smoked glass, thin lines,
// one light accent, no glows. Same values as B-ui's R25 theme tokens (T in hudTheme.js).
const T = { panel: "rgba(15,16,19,0.92)", line: "rgba(255,255,255,0.09)", lineStrong: "rgba(255,255,255,0.18)", text: "#F2F2EF",
  dim: "rgba(242,242,239,0.58)", faint: "rgba(242,242,239,0.34)", hover: "rgba(255,255,255,0.05)", sel: "rgba(255,255,255,0.09)",
  accent: "#F2F2EF", onAccent: "#121316", radius: 10, radiusSm: 7, blur: "blur(16px) saturate(115%)" };

export function StyleMenu({ look, setLook, cfg, setCfg, title, onDone }) {
  const lookRef = useRef(look); lookRef.current = look;
  // 33.4: the cart (signed in only)
  const paidRef = useRef(paying()); const paid = paidRef.current;
  const ownRef = useRef(look);                       // what you walked in with, then what you've paid for
  const base = !!cfg && cfg.charModel === "base";
  const baseRef = useRef(base); baseRef.current = base;
  const cart = paid ? clothesCart(ownRef.current, look, base) : [];
  const total = cartTotal(cart);
  const [pay, setPay] = useState({ busy: false, msg: "" });
  const busyRef = useRef(false), doneRef = useRef(false), liveRef = useRef(true);
  const [cash, setCash] = useState(econ.cash);
  useEffect(() => (paid ? onEcon((e) => setCash(e.cash)) : undefined), [paid]);
  // pay for the cart one piece at a time; a refused piece (and the rest) goes back. Resolves true when all were paid.
  const checkout = async () => {
    if (busyRef.current) return false;
    const items = clothesCart(ownRef.current, lookRef.current, baseRef.current);
    if (!items.length) return true;
    busyRef.current = true;
    if (liveRef.current) setPay({ busy: true, msg: "" });
    const own = ownRef.current;
    const r = await payCart(own, lookRef.current, baseRef.current);   // shop-buy.js: the server charges each piece
    const { failed, error } = r;
    if (failed.length) setLook((l) => revertCart(l, own, failed));
    ownRef.current = r.own;   // what you now wear is paid for
    busyRef.current = false;
    const msg = failed.length ? `${error} Put back: ${failed.map((x) => x.label.toLowerCase()).join(", ")}.` : "";
    if (liveRef.current) setPay({ busy: false, msg });
    else if (msg) flash(msg.toUpperCase(), "#ff6b5c", 2.4);
    return !failed.length;
  };
  const finish = async () => {   // DONE: pay, then leave (stay open to show a refusal)
    if (paid && clothesCart(ownRef.current, lookRef.current, baseRef.current).length && !(await checkout())) return;
    if (busyRef.current) return;
    doneRef.current = true;
    onDone();
  };
  const finishRef = useRef(finish); finishRef.current = finish;
  useEffect(() => { liveRef.current = true; return () => {   // closed by the game (not DONE): pay the cart in the background
    liveRef.current = false;
    if (paidRef.current && !doneRef.current && !busyRef.current) checkout();
  }; }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const [st, setSt] = useState({ col: "cats", cat: 0, row: 0, kept: look });
  const stRef = useRef(st); stRef.current = st;
  const cats = buildCats(look, cfg, setCfg);
  const catsRef = useRef(cats); catsRef.current = cats;
  const cat = cats[Math.min(st.cat, cats.length - 1)];
  const listRef = useRef(null);

  // the camera goes to what you're dressing
  const r0 = st.col === "items" ? cat.rows[st.row] : null;
  const focus = rowFocus(cat, r0);
  useEffect(() => { setPreviewFocus(focus); }, [focus]);
  useEffect(() => () => setPreviewFocus("full"), []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.target && (e.target.tagName === "TEXTAREA" || e.target.tagName === "INPUT")) {
        if (e.code === "Escape") { e.target.blur(); e.preventDefault(); e.stopPropagation(); }
        return;
      }
      if (busyRef.current) { e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation(); return; }   // 33.4: paying
      const res = navKey(stRef.current, e.code, lookRef.current, catsRef.current);
      if (!res.handled && paidRef.current && (e.code === "Escape" || e.code === "KeyE") &&
          clothesCart(ownRef.current, lookRef.current, baseRef.current).length) {   // 33.4: leaving with a cart pays it first
        e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
        finishRef.current();
        return;
      }
      if (!res.handled) return;   // ESC / E on the category list: the shop closes as before
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      if (res.look !== lookRef.current) setLook(res.look);
      setSt(res.st);
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [setLook]);
  useEffect(() => {   // keep the highlighted row in view
    const el = listRef.current && listRef.current.querySelector(`[data-row="${st.row}"]`);
    if (el && el.scrollIntoView) el.scrollIntoView({ block: "nearest" });
  }, [st.row, st.cat, st.col]);

  const openCat = (i) => {
    const rows = cats[i].rows; let row = rows.findIndex((x) => x.kind === "choice" && x.on(look));
    if (row < 0) row = Math.max(0, rows.findIndex(canStop));
    setSt({ col: "items", cat: i, row, kept: look });
  };
  const keep = (nl, row) => { setLook(nl); setSt((s) => ({ ...s, col: "items", row, kept: nl })); };

  const colors = { panel: T.panel, line: T.line, hi: T.sel };
  const catBtn = (on, hl) => ({ display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderRadius: T.radiusSm, cursor: "pointer", fontWeight: 600, fontSize: 12,
    letterSpacing: 1.2, color: on ? (hl ? T.onAccent : T.text) : T.dim, background: on ? (hl ? T.accent : T.sel) : "transparent" });
  const rowBox = (hl) => ({ display: "flex", alignItems: "center", gap: 12, padding: "7px 10px", borderRadius: T.radiusSm, cursor: "pointer", minHeight: 30,
    background: hl ? colors.hi : "transparent", outline: hl ? `1px solid ${T.lineStrong}` : "none" });
  const arrows = (r, i, val) => (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto" }}>
      <span style={{ cursor: "pointer", color: T.dim, padding: "0 6px" }} onClick={(e) => { e.stopPropagation(); step(r, i, -1); }}>‹</span>
      <span style={{ minWidth: 92, textAlign: "center", fontWeight: 600, fontSize: 12, letterSpacing: 0.6 }}>{val}</span>
      <span style={{ cursor: "pointer", color: T.dim, padding: "0 6px" }} onClick={(e) => { e.stopPropagation(); step(r, i, 1); }}>›</span>
    </div>
  );
  const step = (r, i, d) => {
    if (r.kind === "slider") { keep(r.set(look, Math.min(1, Math.max(0, Math.round((r.get(look) + d * 0.05) * 100) / 100))), i); return; }
    const vals = r.kind === "swatch" ? r.opts : r.opts.map((o) => o[0]);
    const k = vals.findIndex((v) => v === r.get(look));
    keep(r.set(look, vals[(Math.max(0, k) + d + vals.length) % vals.length]), i);
  };

  // 33.4: what picking this row would cost (from what you walked in with); nothing for what you already have
  const priceTag = (r) => {
    const p = cartTotal(clothesCart(ownRef.current, r.apply(ownRef.current), base));
    return p > 0 ? <span style={{ color: T.dim, fontWeight: 600, fontSize: 11.5, letterSpacing: 0.4 }}>{usd(p)}</span> : null;
  };
  const dyePrice = (k) => (base && k !== "hair" ? 0 : CLOTHES["dye:" + k] || 0);
  const renderRow = (r, i) => {
    const hl = st.col === "items" && st.row === i;
    if (r.kind === "head") return <div key={i} style={{ fontSize: 10.5, letterSpacing: 1.6, color: T.faint, fontWeight: 600, margin: "14px 4px 4px" }}>{r.label}</div>;
    if (r.kind === "choice") {
      const on = r.on(st.col === "items" ? st.kept || look : look);
      return (
        <div key={i} data-row={i} style={rowBox(hl)} onClick={() => keep(r.apply(look), i)}>
          <div style={{ width: 52, height: 52, borderRadius: 8, flex: "0 0 52px", background: "rgba(255,255,255,0.04)", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center",
            border: `1px solid ${colors.line}` }}>
            {r.thumb ? <img src={BASE_URL + r.thumb} alt="" loading="lazy" style={{ width: 52, height: 52, objectFit: "cover" }} />
              : <span style={{ fontSize: 18, opacity: r.id === "none" || r.label.startsWith("NO ") ? 0.35 : 0.8 }}>{r.id === "none" || r.label.startsWith("NO ") ? "⊘" : "•"}</span>}
          </div>
          <div style={{ fontWeight: 500, fontSize: 12.5, letterSpacing: 0.4, flex: 1, lineHeight: 1.25 }}>{r.label}</div>
          {paid && !on && priceTag(r)}
          {on && <span style={{ color: T.text, fontWeight: 600, fontSize: 13 }}>✓</span>}
        </div>
      );
    }
    if (r.kind === "swatch") return (
      <div key={i} data-row={i} style={{ ...rowBox(hl), flexWrap: "wrap" }} onClick={() => setSt((s) => ({ ...s, col: "items", row: i }))}>
        <div style={{ fontWeight: 600, fontSize: 11, letterSpacing: 1.5, color: T.dim, width: "100%" }}>{r.label}{paid && dyePrice(r.key) ? ` · ${usd(dyePrice(r.key))} TO CHANGE` : ""}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
          {r.opts.map((h) => <div key={h} onClick={(e) => { e.stopPropagation(); keep(r.set(look, h), i); }} style={{ width: 26, height: 26, borderRadius: 7, cursor: "pointer", background: hexCss(h),
            border: r.get(look) === h ? `2px solid ${T.text}` : `1px solid ${T.lineStrong}` }} />)}
        </div>
      </div>
    );
    if (r.kind === "cycle") {
      const o = r.opts.find((x) => x[0] === r.get(look));
      return <div key={i} data-row={i} style={rowBox(hl)} onClick={() => setSt((s) => ({ ...s, col: "items", row: i }))}>
        <div style={{ fontWeight: 600, fontSize: 11.5, letterSpacing: 1.4, color: T.dim }}>{r.label}{paid && r.label === "SUNGLASSES" ? ` · ${usd(CLOTHES["shades:on"])}` : ""}</div>{arrows(r, i, o ? o[1] : "—")}</div>;
    }
    if (r.kind === "slider") return (
      <div key={i} data-row={i} style={rowBox(hl)} onClick={() => setSt((s) => ({ ...s, col: "items", row: i }))}>
        <div style={{ fontWeight: 600, fontSize: 11.5, letterSpacing: 1.4, color: T.dim, width: 64 }}>{r.label}</div>
        <input type="range" min={0} max={100} value={Math.round(r.get(look) * 100)} onChange={(e) => keep(r.set(look, +e.target.value / 100), i)}
          style={{ flex: 1, accentColor: "#D9D9D4", cursor: "pointer" }} />
        <div style={{ width: 30, textAlign: "right", fontSize: 11.5, opacity: 0.7 }}>{Math.round(r.get(look) * 100)}</div>
      </div>
    );
    if (r.kind === "action") return (
      <div key={i} data-row={i} style={{ ...rowBox(hl), justifyContent: "center", fontWeight: 600, letterSpacing: 1, fontSize: 12.5, border: `1px solid ${T.lineStrong}` }}
        onClick={() => keep(r.run(look), i)}>{r.label}</div>
    );
    if (r.kind === "text") return (
      <div key={i} data-row={i} style={{ padding: "6px 10px" }}>
        <div style={{ fontWeight: 600, fontSize: 11, letterSpacing: 1.5, color: T.dim, marginBottom: 8 }}>{r.label}{paid ? ` · ${usd(CLOTHES["print:back"])} TO CHANGE` : ""}</div>
        <textarea value={look.back || ""} rows={2} maxLength={29} onChange={(e) => setLook((l) => ({ ...l, back: e.target.value.toUpperCase().split("\n").slice(0, 2).join("\n") }))}
          style={{ ...inputStyle, width: "100%", boxSizing: "border-box", resize: "none", letterSpacing: 1, lineHeight: 1.4 }} />
      </div>
    );
    return null;
  };

  return (
    <div style={{ pointerEvents: "auto", background: colors.panel, width: "min(660px, 96vw)", height: "min(620px, 92vh)", borderRadius: T.radius + 4, fontFamily: HUD_FONT,
      border: `1px solid ${T.line}`, backdropFilter: T.blur, WebkitBackdropFilter: T.blur, display: "flex", flexDirection: "column", boxShadow: "0 8px 24px rgba(0,0,0,0.22)", color: T.text, overflow: "hidden" }}>
      <div style={{ padding: "16px 20px 10px", borderBottom: `1px solid ${colors.line}`, display: "flex", alignItems: "baseline", gap: 14 }}>
        <div style={{ fontWeight: 600, fontSize: 16, letterSpacing: 1.4, color: T.text }}>{title}</div>
        <div style={{ fontWeight: 600, fontSize: 11, letterSpacing: 1.6, color: T.faint }}>{cat.label}</div>
      </div>
      <div style={{ flex: 1, display: "flex", minHeight: 0, pointerEvents: pay.busy ? "none" : undefined, opacity: pay.busy ? 0.7 : 1 }}>
        <div style={{ width: 178, padding: "10px 8px", borderRight: `1px solid ${colors.line}`, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
          {cats.map((c, i) => (
            <div key={c.id} style={catBtn(i === st.cat, st.col === "cats")} onClick={() => openCat(i)}>
              {c.label}
            </div>
          ))}
        </div>
        <div ref={listRef} style={{ flex: 1, overflowY: "auto", padding: "8px 10px", opacity: st.col === "cats" ? 0.75 : 1 }}>
          {cat.rows.map(renderRow)}
        </div>
      </div>
      <div style={{ padding: "9px 16px", borderTop: `1px solid ${colors.line}`, display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ fontSize: 10.5, letterSpacing: 1, color: T.faint, flex: 1, lineHeight: 1.5 }}>
          {paid && <div data-cart="" style={{ color: pay.msg ? "#ff8a7a" : T.dim, fontWeight: 600, letterSpacing: 0.8 }}>
            {pay.msg ? pay.msg.toUpperCase() : `${cart.length ? `CART ${usd(total)} (${cart.length} ITEM${cart.length === 1 ? "" : "S"})` : "NOTHING TO PAY"} · CASH ${usd(cash)}`}
          </div>}
          ↑↓ MOVE · ←→ CHANGE · ENTER {st.col === "cats" ? "OPEN" : "KEEP"} · ESC {st.col === "cats" ? "LEAVE" : "UNDO & BACK"} · DRAG BESIDE TO TURN
        </div>
        <button style={{ padding: "9px 18px", borderRadius: T.radiusSm, fontWeight: 600, fontSize: 12.5, letterSpacing: 0.6, cursor: "pointer", fontFamily: HUD_FONT,
          color: T.onAccent, background: T.accent, border: `1px solid ${T.accent}` }} onClick={paid ? finish : onDone}>{!paid ? "DONE" : pay.busy ? "PAYING…" : total ? `PAY ${usd(total)} · DONE` : "DONE"}</button>
      </div>
    </div>
  );
}
