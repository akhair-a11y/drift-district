// The card lane's React side: <LaneCard id kind keys>{card}</LaneCard> draws a pop-up card into its slot in the lane
// (a portal into #dd-notify-lane). The lane itself (where it is, priorities, the queue, keys): notify-lane-core.js.
// docs/handoff/notify-lane.md.
import React, { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { lane, laneSlot, releaseSlot, refreshLane } from "./notify-lane-core.js";
export * from "./notify-lane-core.js";

// React: <LaneCard id kind keys>{(k) => card}</LaneCard>. keys(code) -> true when the card used the key (omit: none).
// children may be a function of { keys, shown }: keys is true while this card has the keys (show its key hint then).
export function LaneCard({ id, kind, keys = null, children }) {
  const [, setV] = useState(0);
  useEffect(() => lane.onChange(() => setV((x) => x + 1)), []);
  useEffect(() => { lane.post(id, kind, { keys }); refreshLane(); return () => releaseSlot(id); }, [id, kind]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { lane.setKeys(id, keys); });
  const kc = lane.keyCard();
  const state = { keys: !!(keys && kc && kc.id === id), shown: lane.isShown(id) };
  const body = typeof children === "function" ? children(state) : children;
  const slot = laneSlot(id, kind);
  if (!slot) return <div data-notify-slot={id} data-notify-kind={kind}>{body}</div>;   // server-side render / headless: in place
  return createPortal(body, slot);
}
