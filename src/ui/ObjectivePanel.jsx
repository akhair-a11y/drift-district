// Online plan 40.6: where the mission objective tracker shows (src/game/objectives.js writes into these, only when
// something changes, like the other direct-DOM HUD pieces). The checklist panel sits at the bottom of the top-right
// stack (under the clock, wanted stars and weapon card, so nothing overlaps); the title card shows low in the middle
// for ~3 s when a job starts and the pass / fail card high in the middle for ~4 s when it ends.
import React from "react";
import { glass } from "./hudTheme.js";

// the checklist panel (goes inside the top-right HUD stack)
export function ObjectivePanel({ panelRef }) {
  return (
    <div ref={panelRef} className="ddobj keep" aria-label="Objective" style={{ ...glass, display: "none", padding: "8px 11px 9px",
      width: "clamp(190px, 21vw, 260px)", boxSizing: "border-box", textAlign: "left", pointerEvents: "none", overflowWrap: "anywhere" }} />
  );
}
// the title card (begin) and the pass / fail card (end)
export function ObjectiveCards({ cardRef, endRef }) {
  const card = { ...glass, display: "none", position: "absolute", left: "50%", transform: "translateX(-50%)", textAlign: "center",
    padding: "12px 26px 14px", maxWidth: "min(520px, 86vw)", zIndex: 5, pointerEvents: "none", animation: "fadeIn 0.35s ease" };
  return (
    <>
      <div ref={cardRef} className="ddobj-card keep" style={{ ...card, top: "58%" }} />
      <div ref={endRef} className="ddobj-end keep" style={{ ...card, top: "15%" }} />
    </>
  );
}
