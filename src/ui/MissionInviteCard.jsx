// Online plan 37.7: mission invite card and late-join phone banner.
// Uses the minimal Drift District HUD language (src/ui/hudTheme.js) and Lucide icons.
import React from "react";
import { Users, Clock, Navigation, ShieldAlert, Play, X, Check } from "lucide-react";
import { T, HC, HUD_FONT, HUD_MONO, btnStyle } from "./hudTheme.js";
import { Ico } from "./ui-icons.jsx";
import { INVITE_CONSTANTS, formatTimer } from "../game/missions/join.js";

const cardStyle = {
  background: T.panelSolid,
  backdropFilter: T.blur,
  WebkitBackdropFilter: T.blur,
  border: `1px solid ${T.lineStrong}`,
  borderRadius: T.radius,
  boxShadow: "0 8px 24px rgba(0,0,0,0.28)",
  color: T.text,
  fontFamily: HUD_FONT,
  width: "min(308px, calc(100vw - 24px))",
  padding: "13px 14px",
  pointerEvents: "auto",
  boxSizing: "border-box",
};

const labelStyle = {
  fontSize: 10,
  fontWeight: 600,
  letterSpacing: 1.6,
  color: T.dim,
  textTransform: "uppercase",
};

const statRowStyle = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 10,
  padding: "7px 0",
  borderTop: `1px solid ${T.line}`,
  fontSize: 12,
};

function formatCash(amount) {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return null;
  return "$" + Math.round(amount).toLocaleString("en-US");
}

function formatShare(payoutAmount, payoutPct) {
  const cash = formatCash(payoutAmount);
  const pct = typeof payoutPct === "number" && Number.isFinite(payoutPct)
    ? `${Math.round(payoutPct)}%`
    : null;
  if (cash && pct) return `${cash} · ${pct}`;
  if (cash) return cash;
  if (pct) return pct;
  return "Even split";
}

function quickTravelHint({ quickTravelReason, distanceM, wanted, inMission }) {
  if (wanted || quickTravelReason === "wanted") return "Clear wanted level to quick travel";
  if (inMission || quickTravelReason === "in_mission") return "Finish current mission first";
  if (quickTravelReason === "too_close" || (typeof distanceM === "number" && distanceM <= INVITE_CONSTANTS.quickTravelMinDist)) {
    const shown = typeof distanceM === "number" && Number.isFinite(distanceM) ? `${Math.round(distanceM)} m away` : "Within 400 m";
    return `${shown} · under 400 m`;
  }
  if (quickTravelReason === "not_accepted") return "Accept invite to quick travel";
  return typeof distanceM === "number" && Number.isFinite(distanceM) ? `${Math.round(distanceM)} m away` : null;
}

export function MissionInviteCard({
  missionName = "Mission",
  leaderName = null,
  playerCount = 1,
  maxPlayers = 4,
  payoutAmount = null,
  payoutPct = null,
  expiresInMs = INVITE_CONSTANTS.expireMs,
  onAccept,
  onDecline,
  style,
}) {
  const remaining = Math.max(0, expiresInMs);
  const expired = remaining <= 0;
  const pct = Math.max(0, Math.min(100, (remaining / INVITE_CONSTANTS.expireMs) * 100));
  const timerColor = remaining <= 10000 ? HC.warn : HC.gold;

  return (
    <div role="dialog" aria-label="Mission invite" style={{ ...cardStyle, ...style }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={labelStyle}>Mission invite</span>
        <span
          data-timer="1"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            fontFamily: HUD_MONO,
            fontSize: 11.5,
            fontWeight: 600,
            fontVariantNumeric: "tabular-nums",
            color: timerColor,
          }}
        >
          <Ico as={Clock} size={13} style={{ color: timerColor }} />
          {expired ? "0 s" : formatTimer(remaining)}
        </span>
      </div>

      <div style={{ marginTop: 6, fontSize: 15, fontWeight: 600, color: T.text, lineHeight: 1.25 }}>
        {missionName}
      </div>
      {leaderName && (
        <div style={{ marginTop: 2, fontSize: 11.5, color: T.dim }}>
          From {leaderName}
        </div>
      )}

      <div style={{ marginTop: 10 }}>
        <div style={statRowStyle}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, color: T.dim }}>
            <Ico as={Users} size={14} style={{ color: T.dim }} />
            Crew
          </span>
          <span style={{ fontFamily: HUD_MONO, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: T.text }}>
            {playerCount}/{maxPlayers}
          </span>
        </div>
        <div style={statRowStyle}>
          <span style={{ color: T.dim }}>Your share</span>
          <span style={{ fontFamily: HUD_MONO, fontWeight: 600, fontVariantNumeric: "tabular-nums", color: HC.good }}>
            {formatShare(payoutAmount, payoutPct)}
          </span>
        </div>
      </div>

      <div style={{ height: 2, borderRadius: 2, background: HC.track, overflow: "hidden", marginTop: 4, marginBottom: 11 }}>
        <div style={{ height: "100%", width: `${pct}%`, background: timerColor, transition: "width 0.2s linear" }} />
      </div>

      <div style={{ display: "flex", gap: 8 }}>
        <button
          type="button"
          data-accept="1"
          disabled={expired}
          onClick={expired ? undefined : onAccept}
          style={{
            ...btnStyle("primary"),
            flex: 1,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
            opacity: expired ? 0.45 : 1,
            cursor: expired ? "default" : "pointer",
          }}
        >
          <Ico as={Check} size={14} />
          Accept
        </button>
        <button
          type="button"
          data-decline="1"
          onClick={onDecline}
          style={{
            ...btnStyle("outline"),
            flex: 1,
            display: "inline-flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 6,
          }}
        >
          <Ico as={X} size={14} />
          Decline
        </button>
      </div>
    </div>
  );
}

export function MissionJoinBanner({
  missionName = "Mission",
  playerCount = 1,
  maxPlayers = 4,
  firstObjectiveDone = false,
  canQuickTravel = false,
  quickTravelReason = null,
  distanceM = null,
  wanted = false,
  inMission = false,
  onJoin,
  onQuickTravel,
  style,
}) {
  const qtAllowed = Boolean(canQuickTravel) && !wanted && !inMission;
  const qtHint = quickTravelHint({ quickTravelReason, distanceM, wanted, inMission });

  return (
    <div role="region" aria-label="Mission in progress" style={{ ...cardStyle, ...style }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={labelStyle}>{firstObjectiveDone ? "Join closed" : "Crew mission"}</span>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            fontFamily: HUD_MONO,
            fontSize: 11.5,
            fontWeight: 600,
            fontVariantNumeric: "tabular-nums",
            color: T.dim,
          }}
        >
          <Ico as={Users} size={13} style={{ color: T.dim }} />
          {playerCount}/{maxPlayers}
        </span>
      </div>

      <div style={{ marginTop: 5, fontSize: 14, fontWeight: 600, color: T.text, lineHeight: 1.25 }}>
        {missionName}
      </div>

      {firstObjectiveDone ? (
        <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${T.line}`, fontSize: 12, color: T.dim }}>
          First objective complete · late join is closed
        </div>
      ) : (
        <div style={{ marginTop: 10, paddingTop: 9, borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 7 }}>
          <div style={{ display: "flex", gap: 8 }}>
            <button
              type="button"
              data-join="1"
              onClick={onJoin}
              style={{
                ...btnStyle("primary"),
                flex: 1,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
              }}
            >
              <Ico as={Play} size={14} />
              Join
            </button>
            <button
              type="button"
              data-quick-travel="1"
              disabled={!qtAllowed}
              onClick={qtAllowed ? onQuickTravel : undefined}
              style={{
                ...btnStyle("outline"),
                flex: 1,
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                opacity: qtAllowed ? 1 : 0.45,
                cursor: qtAllowed ? "pointer" : "default",
              }}
            >
              <Ico as={Navigation} size={14} />
              Quick travel
            </button>
          </div>
          {qtHint && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                fontSize: 11,
                color: wanted || inMission ? HC.warn : T.dim,
              }}
            >
              {(wanted || inMission) && <Ico as={ShieldAlert} size={12} style={{ color: HC.warn }} />}
              <span>{qtHint}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
