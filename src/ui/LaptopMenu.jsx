// Online plan 34.3: Home Laptop menu (Overview, Jobs placeholder for 37, Garage placeholder for 35,
// Security placeholder for 39). Minimal Drift District design language (hudTheme.js tokens, Lucide icons,
// no neon/italics/outside brands). Server-authoritative callbacks only via onAction.
import React, { useState, useEffect } from "react";
import { LayoutGrid, Briefcase, Car, Shield, Lock, Home, X, Vault, KeyRound } from "lucide-react";
import { T, HC, HUD_FONT, HUD_MONO, btnStyle, menuHead } from "./hudTheme.js";
import { MRow } from "./menuParts.jsx";
import { Ico } from "./ui-icons.jsx";
import { HOME_TIER_SPECS } from "../game/home-actions.js";

export const LAPTOP_TABS = [
  ["overview", "Overview", LayoutGrid],
  ["jobs", "Jobs", Briefcase],
  ["garage", "Garage", Car],
  ["security", "Security", Shield],
];

export const SECURITY_TIERS = [
  { level: 1, name: "Level 1 — Included Guards", costLabel: "Included", upkeepLabel: "No daily upkeep", detail: "Armoured interior guards defend your property line." },
  { level: 2, name: "Level 2 — Patrol", costLabel: "10% of house price", upkeepLabel: "0.25% / day", detail: "4 extra guards patrolling the grounds outside." },
  { level: 3, name: "Level 3 — Fortress", costLabel: "15% of house price", upkeepLabel: "0.5% / day", detail: "Cameras, intrusion alarm, heavy gunner and armoured doors." },
];

function money(n) {
  return "$" + Math.max(0, Math.round(Number(n) || 0)).toLocaleString("en-US");
}

function vaultCapLabel(cap) {
  if (cap === 0) return "None";
  if (cap === null || cap === undefined) return "No limit";
  return money(cap);
}

export function LaptopMenu({
  home = {},
  playerId = null,
  cars = [],
  jobs = [],
  jobBoard = null,   // 37.2: the job board (src/ui/job-board.jsx JobBoardPanel) for the Jobs tab; the old list otherwise
  security = null,
  initialTab = "overview",
  onAction,
  onClose,
  statusMessage = "",
}) {
  const [tab, setTab] = useState(initialTab);
  const tier = home?.tier || "apartment";
  const spec = HOME_TIER_SPECS[tier] || HOME_TIER_SPECS.apartment;
  const isSafe = tier === "motel" || tier === "apartment" || home?.kind === "safe";
  const isOwner = playerId != null && home?.ownerId != null ? playerId === home.ownerId : Boolean(home?.isOwner ?? true);

  const usedSlots = Number.isFinite(home?.garageUsed) ? home.garageUsed : cars.length;
  const maxSlots = Number.isFinite(home?.garageSlots) ? home.garageSlots : spec.garageSlots;
  const vaultCap = home?.vaultCap !== undefined ? home.vaultCap : spec.vaultCap;
  const securityLevel = Number(security?.level ?? home?.securityLevel ?? 1);
  const guardCount = Number(security?.guards ?? home?.guards ?? spec.guards);
  const hasVault = tier !== "motel";

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        onClose && onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const dispatch = (actionId, payload = {}) => {
    if (typeof onAction === "function") onAction(actionId, payload);
  };

  const keep = (e) => e.stopPropagation();
  const handleKeyDown = (e) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      onClose && onClose();
    }
  };

  const title = LAPTOP_TABS.find(([id]) => id === tab)?.[1] || "Overview";
  const homeTitle = home?.name || spec.label;

  return (
    <div
      data-laptop-menu
      onKeyDown={handleKeyDown}
      onMouseDown={(e) => {
        e.stopPropagation();
        if (e.target === e.currentTarget && onClose) onClose();
      }}
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 30,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 12,
        boxSizing: "border-box",
        background: T.scrim,
        backdropFilter: "blur(4px)",
        WebkitBackdropFilter: "blur(4px)",
        pointerEvents: "auto",
        fontFamily: HUD_FONT,
      }}
    >
      <div
        role="dialog"
        aria-label="Home Laptop"
        className="ddmenu"
        style={{
          width: "min(780px, 94vw)",
          height: "min(560px, 88vh)",
          display: "flex",
          overflow: "hidden",
          background: T.panelSolid,
          border: `1px solid ${T.line}`,
          borderRadius: 14,
          boxShadow: "0 24px 60px rgba(0,0,0,0.5)",
          color: T.text,
        }}
      >
        {/* Left rail */}
        <div
          className="ddrail"
          style={{
            width: 196,
            flexShrink: 0,
            padding: "22px 12px 14px",
            borderRight: `1px solid ${T.line}`,
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          <div className="ddrail-title" style={{ padding: "0 10px", marginBottom: 18 }}>
            <div style={{ fontWeight: 600, fontSize: 16, letterSpacing: 0.2, color: T.text }}>Laptop</div>
            <div style={{ fontSize: 10.5, letterSpacing: 1.6, color: T.faint, marginTop: 3, textTransform: "uppercase" }}>
              {homeTitle}
            </div>
          </div>

          <div className="ddtabs" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
            {LAPTOP_TABS.map(([id, label, Icon]) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  className="ddtab"
                  data-laptop-tab={id}
                  aria-pressed={active}
                  onClick={() => setTab(id)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 10px",
                    borderRadius: T.radiusSm,
                    cursor: "pointer",
                    fontSize: 13,
                    fontWeight: active ? 600 : 500,
                    fontFamily: HUD_FONT,
                    whiteSpace: "nowrap",
                    textAlign: "left",
                    border: "1px solid transparent",
                    color: active ? T.text : T.dim,
                    background: active ? T.sel : "transparent",
                  }}
                >
                  <Ico as={Icon} size={16} style={{ opacity: active ? 1 : 0.7 }} />
                  {label}
                </button>
              );
            })}
          </div>

          <div style={{ flex: 1, minHeight: 12 }} />

          <div className="ddrail-btns" style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <button
              type="button"
              data-laptop-close
              onClick={() => onClose && onClose()}
              style={{ ...btnStyle(), display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}
            >
              <Ico as={X} size={14} />
              Close (Esc)
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="ddcontent" style={{ flex: 1, overflowY: "auto", padding: "18px 26px 22px", minWidth: 0 }} onMouseDown={keep}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, marginBottom: 8 }}>
            <div style={{ fontSize: 18, fontWeight: 600, letterSpacing: 0.1, color: T.text }}>{title}</div>
            <span
              style={{
                fontSize: 10.5,
                fontWeight: 600,
                letterSpacing: 1.2,
                textTransform: "uppercase",
                padding: "4px 8px",
                borderRadius: T.radiusSm,
                border: `1px solid ${T.line}`,
                color: isSafe ? HC.good : HC.warn,
              }}
            >
              {isSafe ? "Safe home" : "Guarded property"}
            </span>
          </div>

          {statusMessage && (
            <div
              role="status"
              style={{
                marginTop: 8,
                marginBottom: 8,
                padding: "8px 12px",
                borderRadius: T.radiusSm,
                border: `1px solid ${T.lineStrong}`,
                background: T.hover,
                fontSize: 12.5,
                color: T.text,
              }}
            >
              {statusMessage}
            </div>
          )}

          {tab === "overview" && (
            <div>
              <div style={{ ...menuHead, marginTop: 10 }}>Property</div>
              <MRow title={homeTitle} hint={home?.address || spec.label}>
                <span style={{ fontFamily: HUD_MONO, fontSize: 12.5, color: T.dim }}>
                  {isSafe ? "Private copy" : "Single owner"}
                </span>
              </MRow>
              <MRow title="Owner" hint={isOwner ? "You own this home" : "Visiting mode"}>
                <span style={{ fontFamily: HUD_MONO, fontSize: 12.5, color: T.text }}>
                  {home?.ownerName || (isOwner ? "You" : "Owner")}
                </span>
              </MRow>
              <MRow title="Garage slots" hint={tier === "motel" ? "1 street spot outside" : "Registered vehicles stored here"}>
                <span style={{ fontFamily: HUD_MONO, fontSize: 12.5, color: T.text }}>
                  {`${usedSlots}/${maxSlots}`}
                </span>
              </MRow>
              <MRow title="Vault capacity" hint={hasVault ? "Owner-only cash and locker room" : "Not included with motel room"}>
                <span style={{ fontFamily: HUD_MONO, fontSize: 12.5, color: hasVault ? T.text : T.faint }}>
                  {vaultCapLabel(vaultCap)}
                </span>
              </MRow>

              <div style={menuHead}>Quick actions</div>
              <MRow title="Spawn point" hint="Return to this bed when you rejoin after a long break">
                <button
                  type="button"
                  disabled={!isOwner}
                  onClick={() => dispatch("bed", { action: "setSpawn" })}
                  style={{ ...btnStyle(isOwner ? "primary" : undefined), display: "inline-flex", alignItems: "center", gap: 6, opacity: isOwner ? 1 : 0.45 }}
                >
                  <Ico as={Home} size={14} />
                  {isOwner ? "Set spawn" : "Owner only"}
                </button>
              </MRow>
              <MRow title="Private garage" hint={tier === "motel" ? "Park outside in your street spot" : "Walk down to your bays"}>
                <button
                  type="button"
                  disabled={tier === "motel"}
                  onClick={() => dispatch("garage", { action: "openGarage" })}
                  style={{ ...btnStyle(), display: "inline-flex", alignItems: "center", gap: 6, opacity: tier === "motel" ? 0.45 : 1 }}
                >
                  <Ico as={Car} size={14} />
                  {tier === "motel" ? "Street spot" : "Enter garage"}
                </button>
              </MRow>
              {hasVault && (
                <MRow title="Vault room" hint="Cash safe and weapon locker">
                  <button
                    type="button"
                    disabled={!isOwner}
                    onClick={() => dispatch("vault", { action: "openVault" })}
                    style={{ ...btnStyle(), display: "inline-flex", alignItems: "center", gap: 6, opacity: isOwner ? 1 : 0.45 }}
                  >
                    <Ico as={Vault} size={14} />
                    {isOwner ? "Open vault" : "Owner only"}
                  </button>
                </MRow>
              )}
              {tier !== "motel" && (
                <MRow title="Sell property" hint="Server verifies ownership and payout">
                  <button
                    type="button"
                    disabled={!isOwner}
                    onClick={() => dispatch("laptop", { subAction: "sell" })}
                    style={{ ...btnStyle("danger"), display: "inline-flex", alignItems: "center", gap: 6, opacity: isOwner ? 1 : 0.45 }}
                  >
                    <Ico as={KeyRound} size={14} />
                    {isOwner ? "Request sale" : "Owner only"}
                  </button>
                </MRow>
              )}
            </div>
          )}

          {tab === "jobs" && (
            <div data-laptop-section="jobs">
              <div style={{ ...menuHead, marginTop: 10 }}>Contracts &amp; work</div>
              {jobBoard ? (
                <div data-laptop-jobboard>{jobBoard}</div>
              ) : jobs.length > 0 ? (
                jobs.map((job) => (
                  <MRow key={job.id || job.title} title={job.title} hint={job.description || "Server-verified payout"}>
                    <span style={{ fontFamily: HUD_MONO, fontSize: 12.5, color: HC.gold, marginRight: 6 }}>
                      {job.payoutLabel || money(job.payout || 0)}
                    </span>
                    <button type="button" style={btnStyle()} onClick={() => dispatch("laptop", { subAction: "startJob", jobId: job.id })}>
                      Start
                    </button>
                  </MRow>
                ))
              ) : (
                <div
                  style={{
                    marginTop: 10,
                    padding: "16px 14px",
                    borderRadius: T.radius,
                    border: `1px solid ${T.line}`,
                    background: T.hover,
                  }}
                >
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: T.text }}>Jobs board coming in Stage 37</div>
                  <div style={{ fontSize: 12, color: T.dim, marginTop: 4, lineHeight: 1.45 }}>
                    House robberies, car exports, courier runs and crew contracts will appear here. All payouts are verified by the server.
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "garage" && (
            <div data-laptop-section="garage">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", ...menuHead, marginTop: 10 }}>
                <span>Stored vehicles</span>
                <span data-garage-slots style={{ fontFamily: HUD_MONO, color: T.text, fontSize: 12 }}>
                  {`${usedSlots}/${maxSlots}`}
                </span>
              </div>

              {tier === "motel" ? (
                <MRow title="Street parking spot" hint="Motel includes 1 street spot instead of a private garage">
                  <span style={{ fontFamily: HUD_MONO, fontSize: 12, color: T.dim }}>
                    {`${usedSlots}/${maxSlots}`}
                  </span>
                </MRow>
              ) : null}

              {cars.length > 0 ? (
                cars.map((car, i) => (
                  <MRow key={car.id || `${car.model}-${i}`} title={car.name || car.model || `Vehicle ${i + 1}`} hint={car.plate || car.status || "Stored"}>
                    <span style={{ fontFamily: HUD_MONO, fontSize: 11.5, color: car.destroyed ? HC.bad : T.dim }}>
                      {car.destroyed ? "Claim needed" : car.status || "Ready"}
                    </span>
                    <button
                      type="button"
                      disabled={!isOwner}
                      onClick={() => dispatch("garage", { action: car.destroyed ? "claimInsurance" : "deliverCar", carId: car.id })}
                      style={{ ...btnStyle(), opacity: isOwner ? 1 : 0.45 }}
                    >
                      {car.destroyed ? "Claim" : "Call"}
                    </button>
                  </MRow>
                ))
              ) : (
                <div
                  style={{
                    marginTop: 10,
                    padding: "16px 14px",
                    borderRadius: T.radius,
                    border: `1px solid ${T.line}`,
                    background: T.hover,
                  }}
                >
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: T.text }}>No registered cars yet (Stage 35)</div>
                  <div style={{ fontSize: 12, color: T.dim, marginTop: 4, lineHeight: 1.45 }}>
                    Register a street car to store it here. Garage slots used: <span style={{ fontFamily: HUD_MONO, color: T.text }}>{`${usedSlots}/${maxSlots}`}</span>.
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === "security" && (
            <div data-laptop-section="security">
              <div style={{ ...menuHead, marginTop: 10 }}>Home protection</div>
              {isSafe ? (
                <div
                  data-safe-home-note
                  style={{
                    marginTop: 10,
                    padding: "16px 14px",
                    borderRadius: T.radius,
                    border: `1px solid ${T.line}`,
                    background: T.hover,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, color: HC.good }}>
                    <Ico as={Lock} size={16} />
                    Safe home — no raids
                  </div>
                  <div style={{ fontSize: 12, color: T.dim, marginTop: 6, lineHeight: 1.45 }}>
                    Private interior copy. Other players cannot raid this home, PvP is disabled inside, and police cannot follow you in.
                  </div>
                </div>
              ) : (
                <div>
                  <MRow title="Active security" hint={`Included guards: ${guardCount} inside`}>
                    <span style={{ fontFamily: HUD_MONO, fontSize: 12.5, color: HC.warn }}>
                      Level {securityLevel}
                    </span>
                  </MRow>

                  <div style={menuHead}>Upgrades (Stage 39)</div>
                  {SECURITY_TIERS.map((tierDef) => {
                    const active = securityLevel >= tierDef.level;
                    const canBuy = isOwner && !active && tierDef.level > 1;
                    return (
                      <MRow key={tierDef.level} title={tierDef.name} hint={`${tierDef.detail} · ${tierDef.upkeepLabel}`}>
                        <span style={{ fontFamily: HUD_MONO, fontSize: 11.5, color: T.dim }}>{tierDef.costLabel}</span>
                        {active ? (
                          <span style={{ fontSize: 11.5, fontWeight: 600, color: HC.good, padding: "0 6px" }}>Active</span>
                        ) : (
                          <button
                            type="button"
                            disabled={!canBuy}
                            onClick={() => dispatch("laptop", { subAction: "security", level: tierDef.level })}
                            style={{ ...btnStyle(), opacity: canBuy ? 1 : 0.45 }}
                          >
                            {isOwner ? "Upgrade" : "Owner only"}
                          </button>
                        )}
                      </MRow>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default LaptopMenu;
