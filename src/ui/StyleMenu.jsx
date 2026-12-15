import React, { useState, useEffect, useRef } from "react";
import { hexCss, inputStyle } from "../config.js";
import { buildCats, navKey, canStop, rowFocus } from "./style-cats.js";
import { setPreviewFocus } from "../game/21-graphics.js";

// SWEENEY JEANS clothing menu: categories down the side, the category's items with pictures on the right. Moving
// through a list tries each item on; ENTER keeps it, ESC puts back what you had and goes back to the categories
// (ESC there leaves the shop). Mouse: click a category, click an item to wear it. Drag beside the menu to turn.
const BASE_URL = (import.meta.env && import.meta.env.BASE_URL) || "/";
const ACC = "#ff6fe0";
const ICON = { body: "◉", hair: "✂", brows: "〰", outfit: "👕", shoes: "👟", hat: "🎩", glasses: "👓", jewel: "💍", bag: "👜", reset: "↺",
  tops: "👕", bottoms: "👖", hats: "🧢", print: "✎" };

export function StyleMenu({ look, setLook, cfg, setCfg, title, onDone }) {
  const lookRef = useRef(look); lookRef.current = look;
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
      const res = navKey(stRef.current, e.code, lookRef.current, catsRef.current);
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

  const colors = { panel: "rgba(14,12,30,0.86)", line: "rgba(255,255,255,0.08)", hi: "rgba(255,111,224,0.16)" };
  const catBtn = (on, hl) => ({ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderRadius: 9, cursor: "pointer", fontWeight: 800, fontSize: 12.5,
    letterSpacing: 1.3, color: on ? "#fff" : "rgba(255,255,255,0.72)", background: on ? (hl ? "linear-gradient(90deg,rgba(255,79,216,0.55),rgba(122,92,255,0.35))" : "rgba(255,255,255,0.1)") : "transparent",
    borderLeft: on ? `3px solid ${ACC}` : "3px solid transparent" });
  const rowBox = (hl) => ({ display: "flex", alignItems: "center", gap: 12, padding: "7px 10px", borderRadius: 9, cursor: "pointer", minHeight: 30,
    background: hl ? colors.hi : "transparent", outline: hl ? `1px solid ${ACC}` : "none" });
  const arrows = (r, i, val) => (
    <div style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: "auto" }}>
      <span style={{ cursor: "pointer", opacity: 0.7, padding: "0 6px" }} onClick={(e) => { e.stopPropagation(); step(r, i, -1); }}>◀</span>
      <span style={{ minWidth: 92, textAlign: "center", fontWeight: 800, fontSize: 12, letterSpacing: 1 }}>{val}</span>
      <span style={{ cursor: "pointer", opacity: 0.7, padding: "0 6px" }} onClick={(e) => { e.stopPropagation(); step(r, i, 1); }}>▶</span>
    </div>
  );
  const step = (r, i, d) => {
    if (r.kind === "slider") { keep(r.set(look, Math.min(1, Math.max(0, Math.round((r.get(look) + d * 0.05) * 100) / 100))), i); return; }
    const vals = r.kind === "swatch" ? r.opts : r.opts.map((o) => o[0]);
    const k = vals.findIndex((v) => v === r.get(look));
    keep(r.set(look, vals[(Math.max(0, k) + d + vals.length) % vals.length]), i);
  };

  const renderRow = (r, i) => {
    const hl = st.col === "items" && st.row === i;
    if (r.kind === "head") return <div key={i} style={{ fontSize: 10, letterSpacing: 2.5, opacity: 0.5, fontWeight: 800, margin: "14px 4px 4px" }}>{r.label}</div>;
    if (r.kind === "choice") {
      const on = r.on(st.col === "items" ? st.kept || look : look);
      return (
        <div key={i} data-row={i} style={rowBox(hl)} onClick={() => keep(r.apply(look), i)}>
          <div style={{ width: 52, height: 52, borderRadius: 8, flex: "0 0 52px", background: "rgba(255,255,255,0.06)", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center",
            border: `1px solid ${colors.line}` }}>
            {r.thumb ? <img src={BASE_URL + r.thumb} alt="" loading="lazy" style={{ width: 52, height: 52, objectFit: "cover" }} />
              : <span style={{ fontSize: 18, opacity: r.id === "none" || r.label.startsWith("NO ") ? 0.35 : 0.8 }}>{r.id === "none" || r.label.startsWith("NO ") ? "⊘" : ICON[cat.id] || "•"}</span>}
          </div>
          <div style={{ fontWeight: 700, fontSize: 12.5, letterSpacing: 0.8, flex: 1, lineHeight: 1.25 }}>{r.label}</div>
          {on && <span style={{ color: ACC, fontWeight: 900, fontSize: 15 }}>✓</span>}
        </div>
      );
    }
    if (r.kind === "swatch") return (
      <div key={i} data-row={i} style={{ ...rowBox(hl), flexWrap: "wrap" }} onClick={() => setSt((s) => ({ ...s, col: "items", row: i }))}>
        <div style={{ fontWeight: 800, fontSize: 11, letterSpacing: 1.5, opacity: 0.8, width: "100%" }}>{r.label}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
          {r.opts.map((h) => <div key={h} onClick={(e) => { e.stopPropagation(); keep(r.set(look, h), i); }} style={{ width: 26, height: 26, borderRadius: 7, cursor: "pointer", background: hexCss(h),
            border: r.get(look) === h ? "2px solid #fff" : "1px solid rgba(255,255,255,0.25)", boxShadow: r.get(look) === h ? `0 0 10px ${ACC}` : "none" }} />)}
        </div>
      </div>
    );
    if (r.kind === "cycle") {
      const o = r.opts.find((x) => x[0] === r.get(look));
      return <div key={i} data-row={i} style={rowBox(hl)} onClick={() => setSt((s) => ({ ...s, col: "items", row: i }))}>
        <div style={{ fontWeight: 800, fontSize: 11.5, letterSpacing: 1.4, opacity: 0.85 }}>{r.label}</div>{arrows(r, i, o ? o[1] : "—")}</div>;
    }
    if (r.kind === "slider") return (
      <div key={i} data-row={i} style={rowBox(hl)} onClick={() => setSt((s) => ({ ...s, col: "items", row: i }))}>
        <div style={{ fontWeight: 800, fontSize: 11.5, letterSpacing: 1.4, opacity: 0.85, width: 64 }}>{r.label}</div>
        <input type="range" min={0} max={100} value={Math.round(r.get(look) * 100)} onChange={(e) => keep(r.set(look, +e.target.value / 100), i)}
          style={{ flex: 1, accentColor: ACC, cursor: "pointer" }} />
        <div style={{ width: 30, textAlign: "right", fontSize: 11.5, opacity: 0.7 }}>{Math.round(r.get(look) * 100)}</div>
      </div>
    );
    if (r.kind === "action") return (
      <div key={i} data-row={i} style={{ ...rowBox(hl), justifyContent: "center", fontWeight: 900, letterSpacing: 1.5, fontSize: 12.5, border: `1px solid ${colors.line}` }}
        onClick={() => keep(r.run(look), i)}>{r.label}</div>
    );
    if (r.kind === "text") return (
      <div key={i} data-row={i} style={{ padding: "6px 10px" }}>
        <div style={{ fontWeight: 800, fontSize: 11, letterSpacing: 1.5, opacity: 0.8, marginBottom: 8 }}>{r.label}</div>
        <textarea value={look.back || ""} rows={2} maxLength={29} onChange={(e) => setLook((l) => ({ ...l, back: e.target.value.toUpperCase().split("\n").slice(0, 2).join("\n") }))}
          style={{ ...inputStyle, width: "100%", boxSizing: "border-box", resize: "none", letterSpacing: 1, lineHeight: 1.4 }} />
      </div>
    );
    return null;
  };

  return (
    <div style={{ pointerEvents: "auto", background: colors.panel, width: "min(660px, 96vw)", height: "min(620px, 92vh)", borderRadius: 16,
      border: "1px solid rgba(255,255,255,0.12)", backdropFilter: "blur(10px)", display: "flex", flexDirection: "column", boxShadow: "0 24px 70px rgba(0,0,0,0.55)", color: "#fff", overflow: "hidden" }}>
      <div style={{ padding: "16px 20px 10px", borderBottom: `1px solid ${colors.line}`, display: "flex", alignItems: "baseline", gap: 14 }}>
        <div style={{ fontStyle: "italic", fontWeight: 900, fontSize: 20, letterSpacing: 2, background: "linear-gradient(90deg,#ffb3f0,#c79bff)", WebkitBackgroundClip: "text", color: "transparent" }}>{title}</div>
        <div style={{ fontWeight: 900, fontSize: 13, letterSpacing: 2.5, opacity: 0.8 }}>{cat.label}</div>
      </div>
      <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
        <div style={{ width: 178, padding: "10px 8px", borderRight: `1px solid ${colors.line}`, overflowY: "auto", display: "flex", flexDirection: "column", gap: 2 }}>
          {cats.map((c, i) => (
            <div key={c.id} style={catBtn(i === st.cat, st.col === "cats")} onClick={() => openCat(i)}>
              <span style={{ width: 20, textAlign: "center", fontSize: 14 }}>{ICON[c.id] || "•"}</span>{c.label}
            </div>
          ))}
        </div>
        <div ref={listRef} style={{ flex: 1, overflowY: "auto", padding: "8px 10px", opacity: st.col === "cats" ? 0.75 : 1 }}>
          {cat.rows.map(renderRow)}
        </div>
      </div>
      <div style={{ padding: "9px 16px", borderTop: `1px solid ${colors.line}`, display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ fontSize: 10.5, letterSpacing: 1.2, opacity: 0.6, flex: 1, lineHeight: 1.5 }}>
          ↑↓ MOVE · ←→ CHANGE · ENTER {st.col === "cats" ? "OPEN" : "KEEP"} · ESC {st.col === "cats" ? "LEAVE" : "UNDO & BACK"} · DRAG BESIDE TO TURN
        </div>
        <button style={{ padding: "10px 18px", borderRadius: 10, fontWeight: 800, fontSize: 13, letterSpacing: 1.4, cursor: "pointer", color: "#fff",
          background: "linear-gradient(135deg,#ff4fd8,#7a5cff)", border: "1px solid rgba(255,255,255,0.2)" }} onClick={onDone}>DONE</button>
      </div>
    </div>
  );
}
