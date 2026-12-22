// Online plan 34.5: Home vault screen (layout after docs/refs/online-ui/6-vault-ui-stored-backpack.png).
// Minimal Drift District design language (docs/design-language.md): dark smoked glass, 1 px hairlines,
// Inter + mono numbers, no neon, no outside names or currencies.
//
// Server-authoritative: this component never changes money or inventory locally. Every button calls
// `onMove({ kind, dir, amount?, itemId? })`, and the parent updates `vault` from the server's answer.
import React, { useEffect, useState } from "react";
import { ChevronDown, ChevronRight, Lock, X } from "lucide-react";
import { HC, HUD_FONT, HUD_MONO, T, btnStyle, menuHead } from "./hudTheme.js";
import { CARRY_WEAPON_LIMIT, computeRaidLimit, getVaultSpec } from "../game/vault-room.js";

const money = (n) => "$" + Math.max(0, Math.floor(Number(n) || 0)).toLocaleString("en-US");

function Section({ title, right, open, onToggle, testId, children }) {
  return (
    <div data-vault-section={testId} style={{ borderBottom: `1px solid ${T.line}` }}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        style={{
          width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between",
          padding: "11px 4px", background: "none", border: "none", cursor: "pointer",
          color: T.text, fontFamily: HUD_FONT, fontSize: 13, fontWeight: 600,
        }}
      >
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          {open ? <ChevronDown size={14} strokeWidth={1.75} aria-hidden="true" /> : <ChevronRight size={14} strokeWidth={1.75} aria-hidden="true" />}
          {title}
        </span>
        {right !== undefined && (
          <span style={{ fontFamily: HUD_MONO, fontSize: 12.5, fontWeight: 600, color: T.dim }}>{right}</span>
        )}
      </button>
      {open && <div style={{ padding: "2px 4px 12px" }}>{children}</div>}
    </div>
  );
}

function ItemGrid({ items, actionLabel, onAction, disabled, emptyText, isWeapon }) {
  if (!items.length) {
    return <div style={{ fontSize: 12, color: T.faint, padding: "4px 2px" }}>{emptyText}</div>;
  }
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(112px, 1fr))", gap: 8 }}>
      {items.map((item) => {
        const locked = isWeapon && (item.locked || item.cheat);
        const whyLocked = item.cheat ? "Cheat item" : item.locked ? "In hand" : "";
        return (
          <div
            key={item.id}
            data-vault-item={item.id}
            data-locked={locked ? "1" : undefined}
            title={whyLocked || item.name}
            style={{
              position: "relative", display: "flex", flexDirection: "column", gap: 4,
              padding: "9px 10px", borderRadius: T.radiusSm,
              background: "rgba(255,255,255,0.035)", border: `1px solid ${locked ? T.lineStrong : T.line}`,
              opacity: locked ? 0.72 : 1,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <span style={{ fontSize: 12, fontWeight: 600, color: T.text, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {item.name}
              </span>
              {locked && <Lock size={12} strokeWidth={2} color={T.dim} aria-label={whyLocked} />}
            </div>
            <div style={{ fontSize: 11, fontFamily: HUD_MONO, color: T.dim }}>
              {isWeapon
                ? (item.melee ? "melee" : `${item.ammo ?? 0} rds`)
                : (item.count > 1 ? `x${item.count}` : (item.value ? money(item.value) : "stored"))}
            </div>
            {locked ? (
              <span style={{ fontSize: 10.5, color: T.faint, fontWeight: 600, marginTop: 2 }}>{whyLocked}</span>
            ) : (
              <button
                type="button"
                disabled={disabled}
                onClick={() => onAction(item)}
                style={{
                  ...btnStyle(), marginTop: 3, padding: "4px 8px", fontSize: 11, width: "100%",
                  opacity: disabled ? 0.45 : 1, cursor: disabled ? "default" : "pointer",
                }}
              >
                {actionLabel}
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}

const countItems = (arr) => (arr || []).reduce((sum, x) => sum + (x.count || 1), 0);

export function VaultScreen({
  vault,
  onMove,
  onClose,
  notice = "",   // stage 39 (RaidHud.jsx): a line under the header, e.g. the raid lock
  initialOpen = { cash: true, weapons: false, armour: false, gear: false, loot: true, carryCash: true, carryWeapons: true },
}) {
  const [open, setOpen] = useState(initialOpen);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [noteErr, setNoteErr] = useState(false);

  useEffect(() => {
    if (!onClose) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const spec = getVaultSpec(vault?.tier || "apartment", vault?.guarded);
  if (!spec) return null;

  const stored = vault?.stored || { cash: 0, weapons: [], armour: [], gear: [], loot: [] };
  const onYou = vault?.onYou || { cash: 0, weapons: [], armour: [], gear: [], loot: [] };
  const storedCash = Math.max(0, Math.floor(Number(stored.cash) || 0));
  const carryCash = Math.max(0, Math.floor(Number(onYou.cash) || 0));
  const carryLimit = vault?.carryLimit || CARRY_WEAPON_LIMIT;
  const raidLimit = computeRaidLimit(storedCash, spec);
  const roomLeft = spec.vaultCap === null ? Infinity : Math.max(0, spec.vaultCap - storedCash);

  const toggle = (k) => setOpen((s) => ({ ...s, [k]: !s[k] }));
  const send = async (move) => {
    if (!onMove || busy) return;
    setBusy(true);
    setNote("");
    setNoteErr(false);
    try {
      const res = await onMove(move);
      if (res && res.ok === false) {
        setNote(res.error || "Move refused by server.");
        setNoteErr(true);
      }
    } catch {
      setNote("Could not reach the server.");
      setNoteErr(true);
    } finally {
      setBusy(false);
    }
  };

  const cashBtns = [
    { label: "$1,000", amount: 1000 },
    { label: "$10,000", amount: 10000 },
    { label: "All", amount: "all" },
  ];
  const keep = (e) => e.stopPropagation();

  return (
    <div
      data-vault-screen="1"
      onKeyDown={keep}
      onMouseDown={(e) => { if (e.target === e.currentTarget && onClose) onClose(); }}
      style={{
        position: "absolute", inset: 0, zIndex: 28, display: "flex", alignItems: "center", justifyContent: "center",
        padding: 16, boxSizing: "border-box", background: T.scrim,
        backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)",
        fontFamily: HUD_FONT, color: T.text, pointerEvents: "auto",
      }}
    >
      <div
        role="dialog"
        aria-label="Vault"
        style={{
          width: "min(980px, 100%)", maxHeight: "min(680px, 94vh)", display: "flex", flexDirection: "column",
          background: T.panelSolid, border: `1px solid ${T.line}`, borderRadius: 12,
          boxShadow: "0 24px 60px rgba(0,0,0,0.5)", overflow: "hidden",
        }}
      >
        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 20px", borderBottom: `1px solid ${T.line}` }}>
          <div>
            <div style={{ fontSize: 18, fontWeight: 600, color: T.text }}>Vault</div>
            <div style={{ ...menuHead, margin: "2px 0 0", fontSize: 10 }}>{spec.label}</div>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            style={{ ...btnStyle(), padding: 7, display: "inline-flex", alignItems: "center", justifyContent: "center" }}
          >
            <X size={16} strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {notice && (
          <div data-vault-notice="1" style={{ padding: "9px 20px", borderBottom: `1px solid ${T.line}`, fontSize: 12.5, color: HC.bad, background: "rgba(239,100,97,0.08)" }}>
            {notice}
          </div>
        )}

        {/* Two-column body: Stored (left) and On you (right) */}
        <div
          className="ddvault-grid"
          style={{
            display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))",
            flex: 1, minHeight: 0, overflowY: "auto",
          }}
        >
          {/* Left: Stored */}
          <div data-vault-col="stored" style={{ padding: "12px 20px 18px", borderRight: `1px solid ${T.line}`, minWidth: 0 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: T.text, marginBottom: 4 }}>Stored</div>

            <Section
              testId="stored-cash"
              title="Cash"
              open={open.cash}
              onToggle={() => toggle("cash")}
              right={`${money(storedCash)} / ${spec.vaultCap === null ? "No limit" : money(spec.vaultCap)}`}
            >
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12, color: T.dim, minWidth: 58 }}>Take out</span>
                {cashBtns.map((b) => {
                  const canTake = b.amount === "all" ? storedCash > 0 : storedCash >= b.amount;
                  return (
                    <button
                      key={b.label}
                      type="button"
                      data-take={String(b.amount)}
                      disabled={busy || !canTake}
                      onClick={() => send({ kind: "cash", dir: "out", amount: b.amount })}
                      style={{
                        ...btnStyle(), flex: "1 1 82px", padding: "8px 10px", fontFamily: HUD_MONO, fontSize: 12,
                        opacity: busy || !canTake ? 0.42 : 1, cursor: busy || !canTake ? "default" : "pointer",
                      }}
                    >
                      {b.label}
                    </button>
                  );
                })}
                {spec.guarded && (
                  <span data-raid-limit={String(raidLimit)} style={{ marginLeft: "auto", fontSize: 12, color: T.dim, whiteSpace: "nowrap" }}>
                    Raid limit <span style={{ fontFamily: HUD_MONO, color: HC.warn, fontWeight: 600 }}>{money(raidLimit)}</span>
                  </span>
                )}
              </div>
            </Section>

            <Section
              testId="stored-weapons"
              title="Weapons"
              open={open.weapons}
              onToggle={() => toggle("weapons")}
              right={`${stored.weapons.length}/${spec.lockerSlots}`}
            >
              <ItemGrid
                items={stored.weapons}
                actionLabel="Take out"
                disabled={busy}
                isWeapon
                emptyText="No weapons stored in this locker."
                onAction={(w) => send({ kind: "weapon", dir: "out", itemId: w.id })}
              />
            </Section>

            <Section
              testId="stored-armour"
              title="Armour"
              open={open.armour}
              onToggle={() => toggle("armour")}
              right={`${countItems(stored.armour)}/${spec.armorSlots}`}
            >
              <ItemGrid
                items={stored.armour}
                actionLabel="Take out"
                disabled={busy}
                emptyText="No spare armour stored."
                onAction={(x) => send({ kind: "armour", dir: "out", itemId: x.id })}
              />
            </Section>

            <Section
              testId="stored-gear"
              title="Gear"
              open={open.gear}
              onToggle={() => toggle("gear")}
              right={`${countItems(stored.gear)}/${spec.gearSlots}`}
            >
              <ItemGrid
                items={stored.gear}
                actionLabel="Take out"
                disabled={busy}
                emptyText="No gear stored."
                onAction={(x) => send({ kind: "gear", dir: "out", itemId: x.id })}
              />
            </Section>

            <Section
              testId="stored-loot"
              title="Loot"
              open={open.loot}
              onToggle={() => toggle("loot")}
              right={`${countItems(stored.loot)}/${spec.lootSlots}`}
            >
              <ItemGrid
                items={stored.loot}
                actionLabel="Take out"
                disabled={busy}
                emptyText="No valuables waiting for the fence."
                onAction={(x) => send({ kind: "loot", dir: "out", itemId: x.id })}
              />
            </Section>
          </div>

          {/* Right: On you */}
          <div data-vault-col="on-you" style={{ padding: "12px 20px 18px", minWidth: 0 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 4 }}>
              <span style={{ fontSize: 13, fontWeight: 600, color: T.text }}>On you</span>
              <span style={{ fontSize: 11.5, fontFamily: HUD_MONO, color: T.dim }}>{onYou.weapons.length}/{carryLimit}</span>
            </div>

            <Section
              testId="carry-cash"
              title="Cash"
              open={open.carryCash}
              onToggle={() => toggle("carryCash")}
              right={money(carryCash)}
            >
              <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 12, color: T.dim, minWidth: 46 }}>Put in</span>
                {cashBtns.map((b) => {
                  const canPut = b.amount === "all"
                    ? carryCash > 0 && roomLeft > 0
                    : carryCash >= b.amount && roomLeft >= b.amount;
                  return (
                    <button
                      key={b.label}
                      type="button"
                      data-put={String(b.amount)}
                      disabled={busy || !canPut}
                      onClick={() => send({ kind: "cash", dir: "in", amount: b.amount })}
                      style={{
                        ...btnStyle(), flex: "1 1 78px", padding: "8px 10px", fontFamily: HUD_MONO, fontSize: 12,
                        opacity: busy || !canPut ? 0.42 : 1, cursor: busy || !canPut ? "default" : "pointer",
                      }}
                    >
                      {b.label}
                    </button>
                  );
                })}
              </div>
            </Section>

            <Section
              testId="carry-weapons"
              title="Weapons"
              open={open.carryWeapons}
              onToggle={() => toggle("carryWeapons")}
              right={`${onYou.weapons.length}/${carryLimit}`}
            >
              <ItemGrid
                items={onYou.weapons}
                actionLabel="Put in"
                disabled={busy}
                isWeapon
                emptyText="No weapons carried."
                onAction={(w) => send({ kind: "weapon", dir: "in", itemId: w.id })}
              />
            </Section>
          </div>
        </div>

        {/* Footer */}
        <div style={{ padding: "10px 20px", borderTop: `1px solid ${T.line}`, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, fontSize: 12 }}>
          <span role="status" style={{ color: noteErr ? HC.bad : T.dim }}>
            {note || "Every move is checked and saved by the server."}
          </span>
          {spec.guarded && (
            <span style={{ color: T.faint, whiteSpace: "nowrap" }}>
              Guarded vault · {Math.round(spec.raidCut * 100)}% raid cut
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
