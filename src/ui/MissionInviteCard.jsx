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

// ---------------------------------------------------------------- 37.7 / 37.8 live crew cards (src/ui/InviteHud.jsx)
const smallBtn = (kind = "outline") => ({ ...btnStyle(kind), padding: "4px 9px", fontSize: 11.5, minWidth: 28 });
const rowStyle = { display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderTop: `1px solid ${T.line}`, fontSize: 12 };
const STATE_TEXT = { here: "At the start", in: "On the way", away: "Away", down: "Down", out: "Dropped", invited: "Invited", declined: "Declined", missed: "Missed the start", left: "Left" };
const STATE_COL = { here: HC.good, in: T.dim, away: HC.warn, down: HC.bad, out: HC.bad, invited: T.dim, declined: T.faint, missed: T.faint, left: T.faint };
const pctText = (p) => (typeof p === "number" && Number.isFinite(p) ? `${Math.round(p)}%` : "—");

/**
 * The leader's crew picker: who to invite (crew ticked, nearby players not), and the split (+/- per player, Even).
 * rows: [{ name, crew, on }]; shares: { name: pct } over "you" (first) and the ticked players.
 */
export function MissionCrewPicker({ missionName = "Job", rows = [], youName = "You", shares = {}, payoutAmount = null, cap = 3, error = "", busy = false,
  onToggle, onAdjust, onEven, onStart, onCancel, style }) {
  const chosen = rows.filter((r) => r.on);
  const names = [youName, ...chosen.map((r) => r.name)];
  return (
    <div role="dialog" aria-label="Pick your crew" data-crew-picker="1" style={{ ...cardStyle, ...style }}>
      <span style={labelStyle}>Pick your crew</span>
      <div style={{ marginTop: 6, fontSize: 15, fontWeight: 600, lineHeight: 1.25 }}>{missionName}</div>
      <div style={{ marginTop: 2, fontSize: 11.5, color: T.dim }}>Up to {cap} more · {formatCash(payoutAmount) || "Pay by the server"} top pay</div>
      <div style={{ marginTop: 10 }}>
        {rows.map((r) => (
          <label key={r.name} data-pick-row={r.name} style={{ ...rowStyle, cursor: "pointer" }}>
            <input type="checkbox" checked={!!r.on} disabled={busy} onChange={() => onToggle && onToggle(r.name)} />
            <span style={{ flex: 1 }}>{r.name}</span>
            <span style={{ fontSize: 10.5, color: T.faint }}>{r.crew ? "Crew" : "Nearby"}</span>
          </label>
        ))}
      </div>
      {chosen.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={labelStyle}>Split · at least 15% each</span>
            <button type="button" data-even="1" disabled={busy} onClick={onEven} style={smallBtn()}>Even</button>
          </div>
          {names.map((n, i) => (
            <div key={n} data-split-row={n} style={rowStyle}>
              <span style={{ flex: 1 }}>{i === 0 ? `${n} (you)` : n}</span>
              <button type="button" aria-label={`Less for ${n}`} disabled={busy} onClick={() => onAdjust && onAdjust(n, -5)} style={smallBtn()}>−</button>
              <span style={{ fontFamily: HUD_MONO, minWidth: 38, textAlign: "center", fontWeight: 600 }}>{pctText(shares[n])}</span>
              <button type="button" aria-label={`More for ${n}`} disabled={busy} onClick={() => onAdjust && onAdjust(n, 5)} style={smallBtn()}>+</button>
            </div>
          ))}
        </div>
      )}
      {error && <div style={{ marginTop: 8, fontSize: 11.5, color: HC.warn }}>{error}</div>}
      <div style={{ display: "flex", gap: 8, marginTop: 11 }}>
        <button type="button" data-start="1" disabled={busy} onClick={onStart} style={{ ...btnStyle("primary"), flex: 1, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
          <Ico as={Play} size={14} />{chosen.length ? "Invite and start" : "Start solo"}
        </button>
        <button type="button" data-cancel="1" disabled={busy} onClick={onCancel} style={{ ...btnStyle("outline"), flex: 1 }}>Cancel</button>
      </div>
      <div style={{ fontSize: 10.5, color: T.faint, marginTop: 6, textAlign: "right" }}>ENTER start · BACKSPACE cancel</div>
    </div>
  );
}

/**
 * The gather card (37.7): the start, the timer, who's at the start circle, your share; the leader's split controls and
 * the timer-ran-out choice; Quick travel for a player far away. view: mission-invites.js jobView().
 */
export function MissionGatherCard({ view, onQuickTravel, onStartWithout, onWait, onCallOff, onAdjust, style }) {
  if (!view) return null;
  const v = view, ch = v.choice;
  const timerColor = v.leftMs <= 20000 ? HC.warn : HC.gold;
  const qt = v.quick || {};
  return (
    <div role="region" aria-label="Meet your crew" data-gather-card={v.id} style={{ ...cardStyle, ...style }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <span style={labelStyle}>{v.leader ? "Your crew is gathering" : `${v.leaderName}'s crew`}</span>
        <span data-timer="1" style={{ display: "inline-flex", alignItems: "center", gap: 5, fontFamily: HUD_MONO, fontSize: 11.5, fontWeight: 600, color: timerColor }}>
          <Ico as={Clock} size={13} style={{ color: timerColor }} />{formatTimer(v.leftMs)}
        </span>
      </div>
      <div style={{ marginTop: 6, fontSize: 15, fontWeight: 600, lineHeight: 1.25 }}>{v.name}</div>
      <div style={{ marginTop: 2, fontSize: 11.5, color: T.dim }}>
        Meet at {v.start ? v.start.name : "the start"} · {v.here}/{v.total} there{v.pending.length ? ` · ${v.pending.length} deciding` : ""}
      </div>
      <div style={{ marginTop: 8 }}>
        {v.rows.filter((r) => r.status !== "declined").map((r) => (
          <div key={r.name} data-gather-row={r.name} style={rowStyle}>
            <span style={{ flex: 1, fontWeight: r.me ? 600 : 400 }}>{r.me ? `${r.name} (you)` : r.name}</span>
            <span style={{ fontSize: 11, color: STATE_COL[r.state] || T.dim }}>{STATE_TEXT[r.state] || r.state}</span>
            {v.leader && onAdjust && (r.status === "leader" || r.status === "accepted" || r.status === "invited") ? (
              <>
                <button type="button" aria-label={`Less for ${r.name}`} onClick={() => onAdjust(r.name, -5)} style={smallBtn()}>−</button>
                <span style={{ fontFamily: HUD_MONO, minWidth: 34, textAlign: "center", fontWeight: 600 }}>{pctText(r.pct)}</span>
                <button type="button" aria-label={`More for ${r.name}`} onClick={() => onAdjust(r.name, 5)} style={smallBtn()}>+</button>
              </>
            ) : <span style={{ fontFamily: HUD_MONO, minWidth: 34, textAlign: "right", fontWeight: 600, color: r.me ? HC.good : T.dim }}>{pctText(r.pct)}</span>}
          </div>
        ))}
      </div>
      {v.leader && onAdjust && <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}><button type="button" data-even="1" onClick={() => onAdjust("", 0)} style={smallBtn()}>Even split</button></div>}
      {v.leader && ch ? (
        <div data-gather-choice="1" style={{ marginTop: 10, paddingTop: 9, borderTop: `1px solid ${T.line}` }}>
          <div style={{ fontSize: 12, color: HC.warn, marginBottom: 8 }}>
            {ch.short ? "Not enough players for this job yet." : `Time's up. Still missing: ${ch.missing.join(", ") || "nobody"}.`}
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            {!ch.short && <button type="button" data-start-without="1" onClick={onStartWithout} style={{ ...btnStyle("primary"), flex: 1 }}>Start without them</button>}
            {ch.canWait ? <button type="button" data-wait="1" onClick={onWait} style={{ ...btnStyle("outline"), flex: 1 }}>Wait 1 more minute</button>
              : <button type="button" data-call-off="1" onClick={onCallOff} style={{ ...btnStyle("outline"), flex: 1 }}>Call it off</button>}
          </div>
          <div style={{ fontSize: 10.5, color: T.faint, marginTop: 6, textAlign: "right" }}>{ch.short ? "BACKSPACE" : "ENTER start · BACKSPACE"} {ch.canWait ? "wait" : "call off"}</div>
        </div>
      ) : (
        <div style={{ marginTop: 10, paddingTop: 9, borderTop: `1px solid ${T.line}`, display: "flex", flexDirection: "column", gap: 6 }}>
          <button type="button" data-quick-travel="1" disabled={!qt.allowed} onClick={qt.allowed ? onQuickTravel : undefined}
            style={{ ...btnStyle("outline"), display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, opacity: qt.allowed ? 1 : 0.45, cursor: qt.allowed ? "pointer" : "default" }}>
            <Ico as={Navigation} size={14} />Quick travel{qt.allowed ? " · ENTER" : ""}
          </button>
          <div style={{ fontSize: 11, color: qt.reason === "wanted" || qt.reason === "in_mission" ? HC.warn : T.dim }}>
            {qt.reason === "on_foot" ? "Get out of the vehicle to quick travel" : quickTravelHint({ quickTravelReason: qt.reason, distanceM: qt.dist, wanted: qt.reason === "wanted", inMission: qt.reason === "in_mission" })
              || (v.leader ? "The job starts once everyone is in the circle" : "Head to the start: the leader sets off once everyone is there")}
          </div>
        </div>
      )}
    </div>
  );
}

/** The crew strip while the job runs (37.8): each player in it and how they are (in, away, down, dropped). */
export function MissionCrewStrip({ view, style }) {
  if (!view) return null;
  const rows = view.rows.filter((r) => r.status === "leader" || r.status === "accepted" || r.status === "dropped" || r.status === "missed");
  return (
    <div role="region" aria-label="Your crew" data-crew-strip={view.id} style={{ ...cardStyle, width: "min(220px, calc(100vw - 24px))", padding: "9px 11px", ...style }}>
      <span style={labelStyle}>Crew · {view.name}</span>
      {rows.map((r) => (
        <div key={r.name} data-strip-row={r.name} style={{ display: "flex", gap: 8, fontSize: 11.5, marginTop: 4 }}>
          <span style={{ flex: 1, fontWeight: r.me ? 600 : 400 }}>{r.me ? `${r.name} (you)` : r.name}</span>
          <span style={{ color: STATE_COL[r.state] || T.dim }}>{r.state === "here" || r.state === "in" ? "In" : STATE_TEXT[r.state] || r.state}</span>
          <span style={{ fontFamily: HUD_MONO, color: T.dim, minWidth: 30, textAlign: "right" }}>{pctText(r.pct)}</span>
        </div>
      ))}
    </div>
  );
}
