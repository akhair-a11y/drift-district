// Online plan 39 (lane A-raidlive): the raids' HUD. Reads raid-live.js (onRaid / raidState) and shows:
//  - the hint for E at a guarded home's door or the things inside (go inside, break the lock, a breach charge, the
//    security laptop, the vault, the deed terminal, leave);
//  - at someone else's board: what a raid takes (breach kit 2%, the full price in cash and bank, the owner online);
//  - during your raid: the step's state (breaching, the 60 s hold with its bar, paused while a defender is in the
//    office or you're out of it, the off-property countdown);
//  - the owner's alert ("Your house is being raided") with its one-time Defend button (click or ENTER);
//  - the end cards (house taken and what changed; raid failed and the lock; your house kept or lost; cash back);
//  - inside your home: the security menu (Level 1 base guards, Level 2 Patrol, Level 3 Fortress: price, daily upkeep,
//    buy), selling the home from there (Sell, then a confirm with the sale price and the vault payout; refused during a
//    raid), and the vault screen (VaultScreen.jsx), locked with a clear note during a raid.
// Minimal Drift District HUD language (hudTheme.js): smoked glass, hairlines, Inter, mono numbers, no neon.
// Server-authoritative: every button asks raid-live.js, which asks the server; nothing here changes money.
// Where: the owner's alerts, your raid's status and the end cards are cards in the card lane (notify-lane.jsx; an
// alert is the most urgent card there and takes ENTER for Defend while it has the keys), never over the HUD corners.
// The hint, the board's prompt and the menus keep their own places.
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Shield, ShieldAlert, Swords, X } from "lucide-react";
import { HC, HUD_FONT, HUD_MONO, T, btnStyle, capLabel, menuHead } from "./hudTheme.js";
import { VaultScreen } from "./VaultScreen.jsx";
import { LaneCard } from "./notify-lane.jsx";
import { RAID_RULES } from "../game/raids.js";
import { SECURITY_LEVELS } from "../game/house-guards.js";
import { SELL_RAID, askSell, buySecurity, cancelSell, closeMenu, confirmSell, defend, onRaid, raidKey, raidState, vaultMove, vaultView } from "../game/raid-live.js";

const money = (n) => "$" + Math.max(0, Math.round(Number(n) || 0)).toLocaleString("en-US");
const panel = {
  background: T.panelSolid, backdropFilter: T.blur, WebkitBackdropFilter: T.blur, border: `1px solid ${T.lineStrong}`,
  borderRadius: T.radius, boxShadow: "0 8px 24px rgba(0,0,0,0.28)", color: T.text, fontFamily: HUD_FONT, boxSizing: "border-box",
};
const toneCol = (tone) => (tone === "good" ? HC.good : tone === "bad" ? HC.bad : HC.warn);

function Bar({ value, tone = HC.cream }) {
  return (
    <div style={{ height: 4, borderRadius: 2, background: HC.track, overflow: "hidden", marginTop: 8 }}>
      <div data-raid-bar={String(Math.round(value * 100))} style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, height: "100%", background: tone }} />
    </div>
  );
}

// during your raid: what the step needs now
export function RaidStatus({ raid, task }) {
  if (!raid) return null;
  const hold = raid.phase === "hold", secs = Math.floor((raid.captureMs || 0) / 1000), need = RAID_RULES.captureHoldMs / 1000;
  let line = "", sub = "";
  if (task && task.kind === "breach") { line = raid.armored ? "Breach charge" : "Breaking the lock"; sub = `${Math.max(0, Math.ceil(task.need - task.t))} s · stay at the door`; }
  else if (raid.phase === "in") { line = raid.armored ? "Blow the armoured door" : "Get inside"; sub = "E at the front door"; }
  else if (raid.phase === "office") { line = "Find the office"; sub = "The deed terminal is on the desk"; }
  else if (hold) { line = `Hold the office · ${secs} / ${need} s`; sub = raid.contested ? "Paused: a defender is in the room" : raid.raiderIn ? "Stay in the room" : "Paused: get back in the office"; }
  else if (raid.phase === "out") { line = "The deed is yours"; sub = "Get out of the house"; }
  const out = raid.outT > 0 && raid.phase !== "out";
  return (
    <div data-raid-status={raid.phase} style={{ ...panel, width: "min(320px, calc(100vw - 24px))", padding: "11px 14px", pointerEvents: "none" }}>
      <div style={{ ...capLabel, display: "flex", alignItems: "center", gap: 6 }}><Swords size={12} strokeWidth={2} aria-hidden="true" />Raid · {raid.name}</div>
      <div style={{ fontSize: 14, fontWeight: 600, marginTop: 5 }}>{line}</div>
      <div style={{ fontSize: 12, color: hold && (raid.contested || !raid.raiderIn) ? HC.warn : T.dim, marginTop: 2 }}>{sub}</div>
      {hold && <Bar value={(raid.captureMs || 0) / RAID_RULES.captureHoldMs} tone={raid.contested ? HC.warn : HC.cream} />}
      {task && task.kind === "breach" && <Bar value={task.t / task.need} />}
      {out && <div style={{ fontSize: 12, color: HC.warn, marginTop: 6 }}>Off the property: back within {Math.max(0, Math.ceil(RAID_RULES.emptyResetMs / 1000 - raid.outT))} s or the raid ends</div>}
    </div>
  );
}

// at someone else's board
export function RaidPrompt({ prompt }) {
  if (!prompt) return null;
  return (
    <div data-raid-prompt={prompt.id} style={{ ...panel, position: "absolute", left: "50%", bottom: 132, transform: "translateX(-50%)", width: "min(320px, calc(100vw - 24px))", padding: "12px 14px", pointerEvents: "none" }}>
      <div style={capLabel}>Raid this house?</div>
      <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>{prompt.name}</div>
      <div style={{ fontSize: 12, color: T.dim, marginTop: 2 }}>Owner: {prompt.owner} (must be online)</div>
      {[["Breach kit (2%)", money(prompt.kit)], ["Cash and bank needed", money(prompt.price)], ["Hold the deed terminal", `${RAID_RULES.captureHoldMs / 1000} s`]].map(([k, v]) => (
        <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, padding: "6px 0", borderTop: `1px solid ${T.line}`, marginTop: 6 }}>
          <span style={{ color: T.dim }}>{k}</span><span style={{ fontFamily: HUD_MONO, fontWeight: 600 }}>{v}</span>
        </div>
      ))}
      <div style={{ fontSize: 12, marginTop: 8, fontWeight: 600 }}>E again to buy the kit and start</div>
    </div>
  );
}

// the owner: your house is being raided
// one alert (a card in the lane); keyHint: this card has ENTER now
export function RaidAlert({ a, busy, onDefend, keyHint = true }) {
  return (
    <div data-raid-alert={a.propertyId} style={{ ...panel, width: "min(290px, calc(100vw - 24px))", padding: "12px 14px", borderColor: "rgba(239,100,97,0.45)", pointerEvents: "auto" }}>
      <div style={{ ...capLabel, color: HC.bad, display: "flex", alignItems: "center", gap: 6 }}><ShieldAlert size={12} strokeWidth={2} aria-hidden="true" />Your house is being raided</div>
      <div style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>{a.name}</div>
      <div style={{ fontSize: 12, color: T.dim, marginTop: 2 }}>The vault and selling are locked until it ends.</div>
      {a.defendAvailable ? (
        <button type="button" data-defend={a.propertyId} disabled={busy} onClick={() => onDefend(a.propertyId)} style={{ ...btnStyle("primary"), marginTop: 10, width: "100%" }}>{keyHint ? "Defend · ENTER" : "Defend"}</button>
      ) : (
        <div style={{ fontSize: 12, color: T.faint, marginTop: 8 }}>Defend used</div>
      )}
    </div>
  );
}
export function RaidAlerts({ alerts, busy, onDefend }) {
  if (!alerts || !alerts.length) return null;
  return <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>{alerts.map((a) => <RaidAlert key={a.propertyId} a={a} busy={busy} onDefend={onDefend} />)}</div>;
}
// ENTER on the top alert: Defend (raid-live.js raidKey); nothing else is the alert's
const defendKey = (code) => code === "Enter" && raidKey("Enter");

export function RaidCard({ card }) {
  if (!card) return null;
  return (
    <div data-raid-card={card.kind} style={{ ...panel, width: "min(380px, calc(100vw - 24px))", padding: "14px 16px", pointerEvents: "none", borderColor: toneCol(card.tone) }}>
      <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: 0.4, color: toneCol(card.tone) }}>{card.title}</div>
      {card.lines.map((l, i) => <div key={i} style={{ fontSize: 12.5, color: T.text, marginTop: i ? 4 : 8 }}>{l}</div>)}
    </div>
  );
}

// the laptop's Sell: a button, then the confirm with what the server says the sale pays now
export function SellHome({ id, sell, raided, busy, onSell, onConfirm, onCancel }) {
  if (raided) return <div data-sell-locked style={{ fontSize: 12, color: HC.warn, marginTop: 4 }}>{SELL_RAID}</div>;
  if (!sell) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "6px 0" }}>
        <div style={{ flex: 1, fontSize: 12, color: T.dim }}>Sell back for half of what you paid, plus the vault's cash.</div>
        <button type="button" data-sell-ask={id} disabled={busy} onClick={() => onSell(id)} style={{ ...btnStyle(), opacity: busy ? 0.5 : 1 }}>Sell…</button>
      </div>
    );
  }
  return (
    <div data-sell-confirm={id} style={{ marginTop: 4 }}>
      {[["Sale price (50%)", money(sell.price)], ["Vault payout", money(sell.vault)], ["To your cash", money(sell.total)]].map(([k, v]) => (
        <div key={k} style={{ display: "flex", justifyContent: "space-between", fontSize: 12, padding: "5px 0", borderTop: `1px solid ${T.line}` }}>
          <span style={{ color: T.dim }}>{k}</span><span style={{ fontFamily: HUD_MONO, fontWeight: 600 }}>{v}</span>
        </div>
      ))}
      <div style={{ fontSize: 11.5, color: T.faint, marginTop: 4 }}>The guards and the security level go with the house.</div>
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <button type="button" data-sell-go={id} disabled={busy} onClick={() => onConfirm(id)} style={{ ...btnStyle("primary"), flex: 1, opacity: busy ? 0.5 : 1 }}>Sell for {money(sell.total)}</button>
        <button type="button" data-sell-cancel={id} disabled={busy} onClick={onCancel} style={{ ...btnStyle(), flex: 1 }}>Keep it</button>
      </div>
    </div>
  );
}

// inside your home: the laptop's security menu
export function SecurityMenu({ id, name, sec, note, busy, onBuy, onClose, sell = null, raided = false, onSell = () => {}, onConfirmSell = () => {}, onCancelSell = () => {} }) {
  const level = sec ? sec.level : 1, feats = SECURITY_LEVELS[level] || SECURITY_LEVELS[1];
  const has = [feats.extraOutsideGuards ? `+${feats.extraOutsideGuards} guards outside` : "Base guards only", feats.heavyGunner && "Heavy gunner", feats.cameras && "Cameras", feats.alarmToOwner && "Alarm to you", feats.armoredDoors && "Armoured doors"].filter(Boolean);
  return (
    <div style={{ position: "absolute", inset: 0, background: T.scrim, display: "flex", alignItems: "center", justifyContent: "center", pointerEvents: "auto" }}>
      <div data-security-menu={id} style={{ ...panel, width: "min(400px, calc(100vw - 24px))", padding: "16px 18px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 15, fontWeight: 700 }}><Shield size={16} strokeWidth={1.75} aria-hidden="true" />Security · {name}</div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ background: "none", border: "none", color: T.dim, cursor: "pointer" }}><X size={16} /></button>
        </div>
        <div style={menuHead}>Now</div>
        <div data-security-level={String(level)} style={{ fontSize: 14, fontWeight: 600, marginTop: 4 }}>Level {level} · {feats.label}</div>
        <div style={{ fontSize: 12, color: T.dim, marginTop: 2 }}>{has.join(" · ")}</div>
        {sec && sec.upkeep > 0 && <div style={{ fontSize: 12, color: T.dim, marginTop: 4 }}>Upkeep <span style={{ fontFamily: HUD_MONO }}>{money(sec.upkeep)}</span> a day (unpaid: the level switches off)</div>}
        {sec && sec.switchedOff && <div style={{ fontSize: 12, color: HC.warn, marginTop: 4 }}>Upkeep unpaid: back to the level below</div>}
        <div style={menuHead}>Upgrades</div>
        {(sec ? sec.offers : [2, 3].map((lv) => ({ level: lv, label: SECURITY_LEVELS[lv].label, install: 0, daily: 0 }))).map((o) => {
          const owned = level >= o.level;
          return (
            <div key={o.level} data-security-offer={String(o.level)} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0", borderTop: `1px solid ${T.line}` }}>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: 13, fontWeight: 600 }}>Level {o.level} · {o.label}</div>
                <div style={{ fontSize: 11.5, color: T.dim, fontFamily: HUD_MONO }}>{money(o.install)} + {money(o.daily)} / day</div>
              </div>
              {owned ? <span style={{ fontSize: 12, color: HC.good }}>Active</span>
                : <button type="button" data-buy-level={String(o.level)} disabled={busy || !sec} onClick={() => onBuy(id, o.level)} style={{ ...btnStyle(), opacity: busy || !sec ? 0.5 : 1 }}>Buy</button>}
            </div>
          );
        })}
        <div style={menuHead}>Sell this home</div>
        <SellHome id={id} sell={sell} raided={raided} busy={busy} onSell={onSell} onConfirm={onConfirmSell} onCancel={onCancelSell} />
        {note && note !== (raided ? SELL_RAID : null) && <div data-security-note style={{ fontSize: 12, color: HC.bad, marginTop: 8 }}>{note}</div>}
        <div style={{ fontSize: 11.5, color: T.faint, marginTop: 10 }}>E or ESC to close</div>
      </div>
    </div>
  );
}

export function RaidHud() {
  const [, setV] = useState(0);
  useEffect(() => onRaid(() => setV((v) => v + 1)), []);
  useEffect(() => {   // ESC closes a menu here before the game's own menu opens
    const onKey = (e) => { if (e.key === "Escape" && raidState().menu) { e.preventDefault(); e.stopImmediatePropagation(); closeMenu(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  const s = raidState(), m = s.menu;
  useEffect(() => { if (m) try { document.exitPointerLock(); } catch { /* not locked */ } }, [m && m.kind, m && m.id]);
  const vault = m && m.kind === "vault" ? vaultView() : null;
  return (
    <div style={{ position: "absolute", inset: 0, pointerEvents: "none", fontFamily: HUD_FONT, zIndex: 40 }}>
      {s.hint && !m && <div data-raid-hint style={{ ...panel, position: "absolute", left: "50%", bottom: 92, transform: "translateX(-50%)", padding: "7px 12px", fontSize: 12.5, fontWeight: 600, letterSpacing: 0.4 }}>{s.hint}</div>}
      <RaidPrompt prompt={s.raid ? null : s.prompt} />
      {s.raid && <LaneCard id={`raid:status:${s.raid.id}`} kind="raidStatus"><RaidStatus raid={s.raid} task={s.task} /></LaneCard>}
      {(s.alerts || []).map((a) => (
        <LaneCard key={a.propertyId} id={`raid:alert:${a.propertyId}`} kind="raidAlert" keys={a.defendAvailable ? defendKey : null}>
          {(k) => <RaidAlert a={a} busy={s.busy} onDefend={(id) => defend(id)} keyHint={k.keys} />}
        </LaneCard>
      ))}
      {s.card && <LaneCard id={`raid:card:${s.card.kind}`} kind="raidCard"><RaidCard card={s.card} /></LaneCard>}
      {m && m.kind === "security" && <SecurityMenu id={m.id} name={m.name} sec={s.security} note={m.note} busy={s.busy} onBuy={buySecurity} onClose={closeMenu}
        sell={m.sell} raided={m.raided} onSell={askSell} onConfirmSell={confirmSell} onCancelSell={cancelSell} />}
      {vault && <VaultScreen vault={vault} onMove={vaultMove} onClose={closeMenu}
        notice={vault.raided ? "Your house is being raided: the vault stays shut until the raid ends." : m.note || ""} />}
    </div>
  );
}

let root = null;
export function mountRaidHud() {
  if (root || typeof document === "undefined") return;
  const el = document.createElement("div");
  el.id = "raid-hud";
  el.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:40";
  document.body.appendChild(el);
  root = createRoot(el);
  root.render(<RaidHud />);
}
export default RaidHud;
