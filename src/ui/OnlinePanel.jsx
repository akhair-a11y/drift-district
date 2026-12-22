import React, { useState, useEffect, useRef } from "react";
import { T, btnStyle } from "./hudTheme.js";
import { newRoomCode, inviteLink, cleanName, inputStyle } from "../config.js";
import { onPassive, passiveUi, togglePassive } from "../game/passive.js";   // 40.2
import { Leaderboards } from "./Leaderboards.jsx";   // 40.1
import { StatsScreen } from "./StatsScreen.jsx";   // 40.5
import { account as accountState, onAccount } from "../game/account.js";   // 40.3: the admin row (the database's admin flag)

// the open (public) rooms, from the game server's lobby: asked for only while this panel is open and you're not in a
// room, every LOBBY_POLL_MS (the menu is the only place that asks, so playing costs the server nothing)
export const LOBBY_POLL_MS = 5000;
export async function fetchRooms() {
  const r = await fetch("/lobby", { cache: "no-store" });
  if (!r.ok) throw new Error("lobby " + r.status);
  const j = await r.json();
  return Array.isArray(j.rooms) ? j.rooms : [];
}

// 40.2 passive mode (src/game/passive.js): signed-in players switch it here; guests see a one-line note
function PassiveRow({ head, btn }) {
  const [p, setP] = useState(passiveUi);
  useEffect(() => {
    const off = onPassive(setP);
    const timer = setInterval(() => setP(passiveUi()), 1000);   // the cooldown counts down while the menu is open
    return () => { off(); clearInterval(timer); };
  }, []);
  if (!p.signed) return <div data-passive="guest" style={{ fontSize: 11.5, opacity: 0.55, marginTop: 10 }}>Sign in to use passive mode.</div>;
  const wait = p.why && !p.busy ? p.why : "";
  return (
    <>
      <div style={head}>PASSIVE MODE</div>
      <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button data-passive={p.on ? "on" : "off"} disabled={!!wait || p.busy} onClick={() => togglePassive()}
          style={{ ...btn(), opacity: wait || p.busy ? 0.5 : 1, borderColor: p.on ? "#9fd8ff" : undefined, color: p.on ? "#9fd8ff" : undefined }}>
          {p.busy ? "…" : p.on ? "PASSIVE · ON" : "PASSIVE · OFF"}
        </button>
        <span style={{ fontSize: 12, opacity: 0.65 }}>
          {wait || p.note || (p.on ? "Players can't hurt you and you can't hurt them. No jobs. Minigames still count." : "Turn on to cruise: no player damage either way, no jobs. 2-minute cooldown.")}
        </span>
      </div>
    </>
  );
}

// 40.1 the leaderboards (Leaderboards.jsx): closed until asked for, so the menu costs the server nothing by itself
function BoardsRow({ head, btn, initialOpen = false }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <>
      <div style={{ ...head, display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span>LEADERBOARDS</span>
        <button data-boards-toggle={open ? "1" : "0"} style={{ ...btn(), padding: "4px 10px", fontSize: 10.5 }} onClick={() => setOpen(!open)}>{open ? "HIDE" : "SHOW"}</button>
      </div>
      {open ? <Leaderboards btn={btn} /> : <div style={{ fontSize: 11.5, opacity: 0.55, marginTop: 6 }}>Net worth, this week's top earners and most wanted. Weekly #1s win $25,000.</div>}
    </>
  );
}

// 40.3 the admin page (admin-mount.jsx): only for an account the server flags as admin; the server checks again on
// every /api/admin/* call. Loaded on the first press, so players never download it.
export function AdminRow({ head, btn, admin }) {
  const [on, setOn] = useState(() => !!accountState.admin);
  useEffect(() => onAccount((a) => setOn(!!a.admin)), []);
  if (!(admin ?? on)) return null;
  return (
    <>
      <div style={head}>ADMIN</div>
      <div style={{ display: "flex", gap: 10, marginTop: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button data-admin-open="1" style={btn()} onClick={() => { import("./admin-mount.jsx").then((m) => m.openAdmin()).catch(() => {}); }}>OPEN ADMIN PAGE</button>
        <span style={{ fontSize: 12, opacity: 0.65 }}>Players, bans, password resets, the ledger and today's server usage.</span>
      </div>
    </>
  );
}

// 40.5 your stats (StatsScreen.jsx, /api/stats): closed until asked for, like the boards
function StatsRow({ head, btn, initialOpen = false }) {
  const [open, setOpen] = useState(initialOpen);
  return (
    <>
      <div style={{ ...head, display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span>STATS</span>
        <button data-stats-toggle={open ? "1" : "0"} style={{ ...btn(), padding: "4px 10px", fontSize: 10.5 }} onClick={() => setOpen(!open)}>{open ? "HIDE" : "SHOW"}</button>
      </div>
      {open ? <StatsScreen btn={btn} /> : <div style={{ fontSize: 11.5, opacity: 0.55, marginTop: 6 }}>Jobs done, money earned, your biggest payout, homes, cars, guns and reputation.</div>}
    </>
  );
}

export function OnlinePanel({ net, api, name, setName, head, btn, initialRooms = null, boardsOpen = false, statsOpen = false }) {
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);
  const [pub, setPub] = useState(true);              // new rooms are public unless you untick it
  const [rooms, setRooms] = useState(initialRooms);  // null: still loading; [] none open
  const [roomsErr, setRoomsErr] = useState(false);
  const crew = net.crew || { members: [], incoming: [], outgoing: [] };
  const captain = crew.members[0];
  const [routeNote, setRouteNote] = useState("");
  useEffect(() => { setRouteNote(""); }, [captain, net.room]);
  function routeButton(text, op, id) {
    return <button style={{ ...btn(), padding: "6px 10px", fontSize: 11 }}
      onClick={() => setRouteNote(api.current?.crewRoute?.(op, id) || "")}>{text}</button>;
  }
  const crewButton = (label, op, id) => (
    <button style={{ ...btn(), padding: "6px 10px", fontSize: 11 }}
      onClick={() => api.current?.crewAction?.(op, id)}>{label}</button>
  );
  const on = net.state === "on";
  const join = (c, makePub) => { const r = (c || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); if (r && api.current) api.current.netJoin(r, name, makePub); };
  const listening = !on && net.state !== "connecting";
  useEffect(() => {
    if (!listening) return undefined;
    let alive = true, timer = 0;
    const load = () => fetchRooms().then((list) => { if (alive) { setRooms(list); setRoomsErr(false); } }, () => { if (alive) setRoomsErr(true); })
      .finally(() => { if (alive) timer = setTimeout(load, LOBBY_POLL_MS); });
    load();
    return () => { alive = false; clearTimeout(timer); };
  }, [listening]);
  const isHost = on && net.host === net.id;
  const toggle = (onPub) => ({
    padding: "6px 12px", fontSize: 11.5, fontWeight: 600, letterSpacing: 0.4, borderRadius: T.radiusSm, cursor: "pointer",
    border: "1px solid " + (onPub ? T.accent : T.line),
    background: onPub ? T.accent : "transparent", color: onPub ? T.onAccent : T.dim,
  });
  const copy = () => {
    const link = inviteLink(net.room);
    const done = () => { setCopied(true); setTimeout(() => setCopied(false), 1600); };
    if (navigator.clipboard) navigator.clipboard.writeText(link).then(done, done); else done();
  };
  return (
    <>
      <div style={{ ...head, marginTop: 4 }}>YOUR NAME</div>
      <input value={name} maxLength={16} onChange={(e) => setName(cleanName(e.target.value))} disabled={on}
        style={{ ...inputStyle, width: 220, marginTop: 8, opacity: on ? 0.6 : 1 }} />
      {!on && (
        <>
          <div style={head}>SHARED WORLD</div>
          <div style={{ display: "flex", gap: 10, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button data-join-world="1" style={btnStyle("primary")} onClick={() => api.current?.netJoinWorld?.(name)}>JOIN WORLD</button>
            <span style={{ fontSize: 12, opacity: 0.65 }}>No room code needed · up to 8 players per live copy</span>
          </div>
          <div style={head}>PLAY WITH FRIENDS</div>
          <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button style={btn()} onClick={() => join(newRoomCode(), pub)}>CREATE A ROOM</button>
            <button data-pub-new={pub ? "1" : "0"} style={toggle(pub)} onClick={() => setPub(!pub)} title="Public rooms show in everyone's list below; private ones join by code only">
              {pub ? "PUBLIC" : "PRIVATE · CODE ONLY"}
            </button>
            <span style={{ opacity: 0.5, fontSize: 12 }}>or join one:</span>
            <input value={code} placeholder="CODE" maxLength={8} onChange={(e) => setCode(e.target.value.toUpperCase())}
              onKeyDown={(e) => { if (e.key === "Enter") join(code); }} style={{ ...inputStyle, width: 90, letterSpacing: 2, textTransform: "uppercase" }} />
            <button style={btn()} onClick={() => join(code)}>JOIN</button>
          </div>
          <div style={{ ...head, display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <span>OPEN ROOMS</span>
            {rooms && rooms.length > 0 && <span style={{ fontSize: 10, opacity: 0.5, letterSpacing: 1 }}>{rooms.length} OPEN</span>}
          </div>
          <div data-rooms="1" style={{ marginTop: 6, maxHeight: 220, overflowY: "auto" }}>
            {rooms === null && !roomsErr && <div style={{ fontSize: 12, opacity: 0.55, padding: "8px 0" }}>Looking for rooms…</div>}
            {roomsErr && !(rooms && rooms.length) && <div style={{ fontSize: 12, opacity: 0.55, padding: "8px 0" }}>Can't load the room list right now. Codes still work.</div>}
            {rooms && rooms.length === 0 && !roomsErr && <div style={{ fontSize: 12, opacity: 0.55, padding: "8px 0" }}>No open rooms right now. Create one and it shows here for everyone.</div>}
            {rooms && rooms.map((r) => (
              <div key={r.code} data-room={r.code} style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 0", borderBottom: "1px solid rgba(255,255,255,0.07)", fontSize: 13 }}>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{(r.host || "Someone") + "'s room"}</span>
                <span style={{ fontSize: 12, opacity: 0.7, fontVariantNumeric: "tabular-nums" }}>{r.n}/{r.max}</span>
                {r.full
                  ? <span style={{ fontSize: 10, fontWeight: 800, letterSpacing: 1.5, color: "#ff9a8a", width: 64, textAlign: "center" }}>FULL</span>
                  : <button data-join={r.code} style={{ ...btn(), padding: "6px 14px", width: 64 }} onClick={() => join(r.code)}>JOIN</button>}
              </div>
            ))}
          </div>
          {net.state === "connecting" && <div style={{ marginTop: 12, fontSize: 13, opacity: 0.8 }}>{net.room === "WORLD" ? "Connecting to the world…" : `Connecting to room ${net.room}…`}</div>}
          {net.state === "error" && net.err && <div style={{ marginTop: 12, fontSize: 13, color: "#ff9a8a" }}>{net.err}</div>}
          <div style={{ fontSize: 11.5, opacity: 0.55, marginTop: 14, lineHeight: 1.5 }}>
            Join World drops you into the shared city with no code (overflow players share copy 2+). Private and public rooms stay available for testing. Up to 8 players per live copy.
          </div>
        </>
      )}
      {on && (
        <>
          {net.world ? (
            <>
              <div style={head}>WORLD</div>
              <div data-world-copy={String(net.copy || 1)} style={{ fontSize: 22, fontWeight: 600, letterSpacing: 1.2, marginTop: 6 }}>
                WORLD · COPY {net.copy || 1}
              </div>
              <div style={{ fontSize: 11.5, opacity: 0.55, marginTop: 4 }}>
                Shared city · overflow players join copy 2+ with the same accounts and saves.
              </div>
            </>
          ) : (
            <>
              <div style={head}>ROOM</div>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 6, flexWrap: "wrap" }}>
                <div style={{ fontSize: 28, fontWeight: 600, letterSpacing: 5, fontFamily: "ui-monospace, Menlo, monospace" }}>{net.room}</div>
                <button style={btnStyle("primary")} onClick={copy}>{copied ? "LINK COPIED ✓" : "COPY INVITE LINK"}</button>
              </div>
              <div style={{ fontSize: 11, opacity: 0.5, marginTop: 6, wordBreak: "break-all" }}>{inviteLink(net.room)}</div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
                {isHost
                  ? <button data-pub-room={net.pub ? "1" : "0"} style={toggle(net.pub)} onClick={() => api.current && api.current.netSetPub && api.current.netSetPub(!net.pub)}>
                      {net.pub ? "PUBLIC · LISTED" : "PRIVATE · CODE ONLY"}
                    </button>
                  : <span data-pub-room={net.pub ? "1" : "0"} style={{ fontSize: 11, fontWeight: 800, letterSpacing: 1.2, opacity: 0.7 }}>{net.pub ? "PUBLIC ROOM" : "PRIVATE ROOM · CODE ONLY"}</span>}
                <span style={{ fontSize: 11, opacity: 0.5 }}>{isHost ? "tap to switch" : "the host picks"}</span>
              </div>
            </>
          )}
          <PassiveRow head={head} btn={btn} />
          <div style={head}>PLAYERS · {net.peers.length + 1}/8</div>
          <div style={{ fontSize: 12, color: "#adcae0", marginBottom: 8 }}>
            {captain ? "Your crew stays together between activities in this room." : "Invite friends in this room to a crew and share health."}
          </div>
          {captain && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
            {routeButton("SHARE GPS PIN", "share")}{routeButton("SHARE MY LOCATION", "here")}
            {routeNote && <div role="status" style={{ width: "100%", fontSize: 12 }}>{routeNote}</div>}
          </div>}
          {[{ id: net.id, name: net.name + " (you)" }, ...net.peers].map((p) => (
            <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap", padding: "8px 0", borderBottom: "1px solid rgba(255,255,255,0.07)", fontSize: 13 }}>
              <span style={{ marginRight: "auto", overflowWrap: "anywhere" }}>{p.name}</span>
              {p.id === net.host && <span style={{ fontSize: 10, fontWeight: 600, letterSpacing: 1.2, color: "#E9C46A" }}>HOST · RUNS THE CITY</span>}
              {crew.members.includes(p.id) && <span style={{ color: "#9fe870", fontSize: 11 }}>
                {p.id === captain ? "LEADER" : "CREW"}{Number.isFinite(p.hp) && " · " + p.hp + " HP"}
              </span>}
              {p.id === net.id ? captain && crewButton("LEAVE CREW", "leave") :
                crew.joining ? crew.joining === p.id && "JOINING…" :
                crew.incoming.includes(p.id) ? <>{crewButton("JOIN CREW", "accept", p.id)}{crewButton("DECLINE", "decline", p.id)}</> :
                crew.outgoing.includes(p.id) ? crewButton("CANCEL INVITE", "cancel", p.id) :
                !crew.members.includes(p.id) && (!captain || captain === net.id) && crewButton("INVITE", "invite", p.id)}
              {p.pin && <div style={{ display: "flex", width: "100%", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ marginRight: "auto", fontSize: 12, color: "#c9b1ff", overflowWrap: "anywhere" }}>{p.pin.label}</span>
                {routeButton("SET GPS", "follow", p.id)}{routeButton("DISMISS", "dismiss", p.id)}
              </div>}
            </div>
          ))}
          <div style={{ fontSize: 11.5, opacity: 0.55, marginTop: 12, lineHeight: 1.5 }}>
            Time of day, weather, traffic lights and traffic are shared: the host's game runs them for everyone.
            If the host leaves, someone else takes over automatically. Online, the menu doesn't pause the city.
          </div>
          <button data-leave-world={net.world ? "1" : undefined} style={{ ...btn(), marginTop: 14 }} onClick={() => api.current && api.current.netLeave()}>{net.world ? "LEAVE WORLD" : "LEAVE ROOM"}</button>
        </>
      )}
      <StatsRow head={head} btn={btn} initialOpen={statsOpen} />
      <BoardsRow head={head} btn={btn} initialOpen={boardsOpen} />
      <AdminRow head={head} btn={btn} />
    </>
  );
}
