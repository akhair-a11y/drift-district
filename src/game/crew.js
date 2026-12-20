// A crew lasts for the room, independent of the city host and activity lifecycle.
// The relay supplies f. Only the invited player can accept, and only their
// chosen leader can confirm membership. No crew traffic on the simulation tick.
export function createCrew(me, present, send, changed, notify) {
  let members = [], joining = null, serial = 0;
  const incoming = new Map(), outgoing = new Map();
  const post = (to, op, extra) => send(to, { k: "crew", op, ...extra });
  const lead = () => members[0] === me();
  function forget(map, id) {
    clearTimeout(map.get(id)?.timer);
    map.delete(id);
  }
  function remember(map, id, token) {
    forget(map, id);
    const timer = setTimeout(() => {
      forget(map, id);
      if (map === incoming && joining === id) joining = null;
      changed();
    }, 45000);
    map.set(id, { token, timer });
  }
  function clearInvites(reply) {
    for (const map of [incoming, outgoing]) for (const [id, entry] of map) {
      if (reply && id !== joining) post(id, map === incoming ? "decline" : "cancel", { token: entry.token });
      forget(map, id);
    }
    joining = null;
  }
  function sync() {
    if (lead()) for (const id of members.slice(1)) post(id, "roster", { members });
  }
  function departed(id) {
    forget(incoming, id);
    forget(outgoing, id);
    if (joining === id) joining = null;
    if (!members.includes(id)) return;
    members = members.filter(x => x !== id);
    if (members.length < 2) members = [];
    sync();
  }
  function action(op, id) {
    if (op === "leave" && members.length) {
      for (const peer of members) if (peer !== me()) post(peer, "left");
      members = [];
      clearInvites(true);
    } else if (!present(id) || id === me() || joining) return;
    else if (op === "invite" && (!members.length || lead()) && !members.includes(id) && !outgoing.has(id) && !incoming.has(id)) {
      const token = ++serial;
      remember(outgoing, id, token);
      post(id, op, { token });
    } else if (op === "cancel" && outgoing.has(id)) {
      post(id, op, { token: outgoing.get(id).token });
      forget(outgoing, id);
    } else if (op === "accept" && !members.length && incoming.has(id)) {
      joining = id;
      remember(incoming, id, incoming.get(id).token);
      post(id, op, { token: incoming.get(id).token });
    } else if (op === "decline" && incoming.has(id)) {
      post(id, op, { token: incoming.get(id).token });
      forget(incoming, id);
    } else return;
    changed();
  }
  function receive({ f: id, op, token, members: list }) {
    if (!present(id) || id === me()) return;
    if (op === "roster") {
      if (id !== (joining || members[0]) || !Array.isArray(list) || list.length > 8 ||
          list[0] !== id || !list.includes(me()) || new Set(list).size !== list.length) return;
      const next = list.filter(x => x === me() || present(x));
      if (joining) { clearInvites(true); notify(id, "joined"); }
      members = next;
    } else if (op === "left" && members.includes(id)) {
      departed(id);
    } else if (!Number.isSafeInteger(token)) return;
    else if (op === "invite") {
      // Simultaneous invitations settle on one direction, still requiring consent.
      if (members.length || joining || (outgoing.has(id) && me() < id)) {
        post(id, "decline", { token });
        return;
      }
      forget(outgoing, id);
      remember(incoming, id, token);
      notify(id, "invite");
    } else if (op === "accept") {
      if (outgoing.get(id)?.token !== token || joining || (members.length && !lead())) {
        post(id, "cancel", { token });
        return;
      }
      forget(outgoing, id);
      if (!members.length) {
        members = [me()];
        for (const peer of incoming.keys()) action("decline", peer);
      }
      members = [...members, id];
      sync();
      notify(id, "added");
    } else if (op === "cancel" && incoming.get(id)?.token === token) {
      forget(incoming, id);
      if (joining === id) joining = null;
    } else if (op === "decline" && outgoing.get(id)?.token === token) forget(outgoing, id);
    else return;
    changed();
  }
  return {
    action, receive, departed,
    reset() { members = []; clearInvites(false); },
    snapshot: () => ({ members: [...members], incoming: [...incoming.keys()], outgoing: [...outgoing.keys()], joining }),
    includes: id => members.includes(id),
    active: () => members.length > 0,
  };
}
