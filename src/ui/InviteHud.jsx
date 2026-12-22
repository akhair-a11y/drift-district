// Online plan 37.7 / 37.8: the crew job cards on screen, one root over the game (src/game/mission-invites.js).
// One card at a time, in this order: the leader's crew picker, an invite (Accept / Decline), the late-join card, the
// gather card (the start, the timer, who's there, the split, Quick travel; the leader's choice when time runs out),
// then the crew strip while the job runs. The quick-travel fade sits over the whole screen. Every button asks the
// server through mission-invites.js; ENTER / BACKSPACE do the same (inviteKey).
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { MissionCrewPicker, MissionCrewStrip, MissionGatherCard, MissionInviteCard, MissionJoinBanner } from "./MissionInviteCard.jsx";
import {
  MI, answerInvite, answerJoin, callOff, fadeLevel, gatherAdjust, inviteView, jobView, onInvites, pickAdjust, pickCancel, pickConfirm, pickEven, pickNames,
  pickSplit, pickToggle, quickTravel, startWithout, waitLonger,
} from "../game/mission-invites.js";

const box = { position: "absolute", right: 16, top: 96, width: "min(320px, calc(100vw - 24px))", pointerEvents: "auto" };
const hint = (t) => <div style={{ fontSize: 11, opacity: 0.6, marginTop: 4, textAlign: "right", color: "#fff" }}>{t}</div>;

export function InviteHud() {
  const [, setV] = useState(0);
  useEffect(() => onInvites(() => setV((x) => x + 1)), []);
  useEffect(() => { const t = setInterval(() => setV((x) => x + 1), 500); return () => clearInterval(t); }, []);   // timers, positions
  const fade = fadeLevel();
  const veil = fade > 0 ? <div data-quick-fade="1" style={{ position: "fixed", inset: 0, background: "#000", opacity: fade, pointerEvents: "none" }} /> : null;
  const P = MI.pick;
  if (P) {
    const names = pickNames();
    return <>{veil}<div style={box}>
      <MissionCrewPicker missionName={P.name} rows={P.rows} youName={names[0]} shares={pickSplit()} payoutAmount={P.payout} cap={P.cap} error={P.error} busy={P.busy}
        onToggle={pickToggle} onAdjust={pickAdjust} onEven={pickEven} onStart={() => void pickConfirm()} onCancel={pickCancel} />
    </div></>;
  }
  const v = inviteView();
  if (v) {
    return <>{veil}<div data-invite-card={v.id} style={box}>
      <MissionInviteCard missionName={v.name} leaderName={v.leader} playerCount={v.players} maxPlayers={v.maxPlayers}
        payoutAmount={v.payout} payoutPct={v.sharePct} expiresInMs={v.leftMs}
        onAccept={() => void answerInvite(true)} onDecline={() => void answerInvite(false)} />
      {hint("ENTER accept · BACKSPACE decline")}
    </div></>;
  }
  const J = MI.join;
  if (J) {
    return <>{veil}<div data-join-card={J.id} style={box}>
      <MissionJoinBanner missionName={`${J.name} · ${J.leader}'s crew`} playerCount={J.players} maxPlayers={J.maxPlayers} firstObjectiveDone={false}
        canQuickTravel={false} quickTravelReason="not_accepted" onJoin={() => void answerJoin(true)} onQuickTravel={() => {}} />
      {hint(`ENTER join${Number.isFinite(J.sharePct) ? ` (${J.sharePct}% of the pay)` : ""} · BACKSPACE not now`)}
    </div></>;
  }
  const g = jobView();
  if (g && g.gathering) {
    return <>{veil}<div style={box}>
      <MissionGatherCard view={g} onQuickTravel={() => quickTravel()} onStartWithout={() => void startWithout()} onWait={() => void waitLonger()}
        onCallOff={() => void callOff()} onAdjust={g.leader ? (n, d) => void gatherAdjust(n, d) : null} />
    </div></>;
  }
  if (g) return <>{veil}<div style={{ ...box, top: 150, width: "min(220px, calc(100vw - 24px))", pointerEvents: "none" }}><MissionCrewStrip view={g} /></div></>;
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
