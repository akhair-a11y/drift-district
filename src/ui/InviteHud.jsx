// Online plan 37.7 (A-mountaudit): the crew job invite card on screen (MissionInviteCard.jsx). Reads
// src/game/mission-invites.js (onInvites / inviteView); Accept and Decline ask the server through it.
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { MissionInviteCard } from "./MissionInviteCard.jsx";
import { answerInvite, inviteView, onInvites } from "../game/mission-invites.js";

export function InviteHud() {
  const [, setV] = useState(0);
  useEffect(() => onInvites(() => setV((x) => x + 1)), []);
  useEffect(() => { const t = setInterval(() => { if (inviteView()) setV((x) => x + 1); }, 500); return () => clearInterval(t); }, []);   // the countdown
  const v = inviteView();
  if (!v) return null;
  return (
    <div data-invite-card={v.id} style={{ position: "absolute", right: 16, top: 96, width: "min(320px, calc(100vw - 24px))", pointerEvents: "auto" }}>
      <MissionInviteCard missionName={v.name} leaderName={v.leader} playerCount={v.players} maxPlayers={v.maxPlayers}
        payoutAmount={v.payout} payoutPct={v.sharePct} expiresInMs={v.leftMs}
        onAccept={() => void answerInvite(true)} onDecline={() => void answerInvite(false)} />
      <div style={{ fontSize: 11, opacity: 0.6, marginTop: 4, textAlign: "right", color: "#fff" }}>ENTER accept · BACKSPACE decline</div>
    </div>
  );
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
