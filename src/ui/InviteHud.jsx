// Online plan 37.7 / 37.8: the crew job cards on screen, one root over the game (src/game/mission-invites.js).
// One card at a time, in this order: the leader's crew picker, an invite (Accept / Decline), the late-join card, the
// gather card (the start, the timer, who's there, the split, Quick travel; the leader's choice when time runs out),
// then the crew strip while the job runs. The quick-travel fade sits over the whole screen. Every button asks the
// server through mission-invites.js; ENTER / BACKSPACE do the same (inviteKey), while the card has the keys.
// Where: the card lane (notify-lane.jsx), kind "invite" (the crew strip: "crew"), never over the HUD corners. The
// key hint shows only while this card has the keys (a raid alert with Defend above it takes ENTER first).
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { MissionCrewPicker, MissionCrewStrip, MissionGatherCard, MissionInviteCard, MissionJoinBanner } from "./MissionInviteCard.jsx";
import { LaneCard } from "./notify-lane.jsx";
import {
  MI, answerInvite, answerJoin, callOff, fadeLevel, gatherAdjust, inviteView, jobView, onInvites, inviteKey, pickAdjust, pickCancel, pickConfirm, pickEven, pickNames,
  pickSplit, pickToggle, quickTravel, startWithout, waitLonger,
} from "../game/mission-invites.js";

const box = { width: "100%", pointerEvents: "auto" };
const hint = (t, on = true) => on ? <div data-invite-keys style={{ fontSize: 11, opacity: 0.6, marginTop: 4, textAlign: "right", color: "#fff" }}>{t}</div> : null;
const keys = (code) => inviteKey(code);
// one card in the lane: kind "invite" takes ENTER / BACKSPACE (inviteKey)
const Card = ({ id, kind = "invite", takeKeys = true, children }) => <LaneCard id={id} kind={kind} keys={takeKeys ? keys : null}>{children}</LaneCard>;

export function InviteHud() {
  const [, setV] = useState(0);
  useEffect(() => onInvites(() => setV((x) => x + 1)), []);
  useEffect(() => { const t = setInterval(() => setV((x) => x + 1), 500); return () => clearInterval(t); }, []);   // timers, positions
  const fade = fadeLevel();
  const veil = fade > 0 ? <div data-quick-fade="1" style={{ position: "fixed", inset: 0, background: "#000", opacity: fade, pointerEvents: "none" }} /> : null;
  const P = MI.pick;
  if (P) {
    const names = pickNames();
    return <>{veil}<Card id="invite:pick">{() => <div data-crew-pick-card style={box}>
      <MissionCrewPicker missionName={P.name} rows={P.rows} youName={names[0]} shares={pickSplit()} payoutAmount={P.payout} cap={P.cap} error={P.error} busy={P.busy}
        onToggle={pickToggle} onAdjust={pickAdjust} onEven={pickEven} onStart={() => void pickConfirm()} onCancel={pickCancel} />
    </div>}</Card></>;
  }
  const v = inviteView();
  if (v) {
    return <>{veil}<Card id={`invite:card:${v.id}`}>{(k) => <div data-invite-card={v.id} style={box}>
      <MissionInviteCard missionName={v.name} leaderName={v.leader} playerCount={v.players} maxPlayers={v.maxPlayers}
        payoutAmount={v.payout} payoutPct={v.sharePct} expiresInMs={v.leftMs}
        onAccept={() => void answerInvite(true)} onDecline={() => void answerInvite(false)} />
      {hint("ENTER accept · BACKSPACE decline", k.keys)}
    </div>}</Card></>;
  }
  const J = MI.join;
  if (J) {
    return <>{veil}<Card id={`invite:join:${J.id}`}>{(k) => <div data-join-card={J.id} style={box}>
      <MissionJoinBanner missionName={`${J.name} · ${J.leader}'s crew`} playerCount={J.players} maxPlayers={J.maxPlayers} firstObjectiveDone={false}
        canQuickTravel={false} quickTravelReason="not_accepted" onJoin={() => void answerJoin(true)} onQuickTravel={() => {}} />
      {hint(`ENTER join${Number.isFinite(J.sharePct) ? ` (${J.sharePct}% of the pay)` : ""} · BACKSPACE not now`, k.keys)}
    </div>}</Card></>;
  }
  const g = jobView();
  if (g && g.gathering) {
    return <>{veil}<Card id="invite:gather">{() => <div data-gather-card style={box}>
      <MissionGatherCard view={g} onQuickTravel={() => quickTravel()} onStartWithout={() => void startWithout()} onWait={() => void waitLonger()}
        onCallOff={() => void callOff()} onAdjust={g.leader ? (n, d) => void gatherAdjust(n, d) : null} />
    </div>}</Card></>;
  }
  if (g) return <>{veil}<Card id="invite:crew" kind="crew" takeKeys={false}><div data-crew-strip-card style={{ ...box, pointerEvents: "none" }}><MissionCrewStrip view={g} /></div></Card></>;
  return veil;
}

let root = null;
export function mountInviteHud() {
  if (root || typeof document === "undefined") return;
  const el = document.createElement("div");
  el.id = "invite-hud";
  el.style.cssText = "position:fixed;inset:0;pointer-events:none;z-index:42";
  document.body.appendChild(el);
  root = createRoot(el);
  root.render(<InviteHud />);
}
export default InviteHud;
