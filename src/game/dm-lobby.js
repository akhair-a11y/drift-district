// Shared rules freeze at countdown. Personal side picks travel
// in ac[4], and only the host assigns final teams and sends them in ao[6].
const fields = [
  ["mode", "Mode", ["Free-for-all", "Elimination", "Co-op"]],
  ["bots", "Rivals", [null, 1, 2, 3, 4, 5, 6, 7, 8, 0]],
  ["difficulty", "Difficulty", ["normal", "hard", "easy"]],
  ["rounds", "Rounds", [5, 7, 3]],
  ["seconds", "Round time", [120, 180]],
  ["friendly", "Friendly fire", [false, true]],
  ["manual", "Teams", [false, true]],
  ["side", "Your side", [1, 2]],
];
const settings = Object.fromEntries(fields.map(([key,, values]) => [key, values[0]]));
let cursor = 0;
const cycle = (i, direction) => {
  const [key,, options] = fields[i];
  settings[key] = options[(options.indexOf(settings[key]) + direction + options.length) % options.length];
};
const active = key => {
  if (key === "manual") return settings.mode === "Elimination";
  if (key === "side") return settings.mode === "Elimination" && settings.manual;
  return key !== "friendly" || settings.mode !== "Free-for-all";
};
const label = (key, v) => {
  if (key === "seconds") return v / 60 + " min";
  if (key === "side") return sideName(v);
  if (key === "manual") return v ? "Choose" : "Balance";
  if (key === "friendly") return v ? "On" : "Off";
  return v ?? "Auto";
};
export const sideName = side => side === 1 ? "Blue" : "Red";
export const teamGame = p => p.mode === "Co-op" || p.mode === "Elimination";
export function botCount(p, n) {
  if (p.mode === "Co-op" && !p.bots) return p.bots === 0 ? 1 : 4;
  return Number.isInteger(p.bots) ? Math.min(8, Math.max(n === 1 ? 1 : 0, p.bots)) : Math.max(0, 4 - n);
}
export function assignTeams(p, members, picks) {
  if (!teamGame(p)) return [];
  const n = members.length, count = botCount(p, n);
  if (p.mode === "Co-op") return [...members.map(() => 1), ...Array(count).fill(2)];
  const sides = members.map((id, i) => p.manual ? (i ? picks[id] === 2 ? 2 : 1 : p.side) : 1 + i % 2);
  let blue = sides.filter(x => x === 1).length;
  for (let i = 0; i < count; i++) {
    const side = blue * 2 <= sides.length ? 1 : 2;
    sides.push(side);
    if (side === 1) blue++;
  }
  return sides;
}
const panel = body => `<div style="background:#1e2119;color:#ece8dc;padding:12px 16px;border-radius:7px;text-align:left;min-width:240px">
<div style="color:#c8b48a;letter-spacing:2px;font-size:11px;font-weight:700;margin-bottom:6px">CINDER YARD</div>${body}</div>`;
export const lobby = {
  configure(action) {
    if (action === "use" || action === "quit") cycle(action === "use" ? 1 : 2, 1);
    else if (action === "ArrowUp" || action === "ArrowDown") {
      const step = action === "ArrowUp" ? -1 : 1;
      do { cursor = (cursor + step + fields.length) % fields.length; } while (!active(fields[cursor][0]));
    } else cycle(cursor, action === "ArrowLeft" ? -1 : 1);
  },
  settings: () => ({ ...settings }),
  settingLabel: key => `↑↓ SELECT · ←→ CHANGE · ${key("use")} BOTS · ${key("quit")} LEVEL`,
  // The host accepts only known fields and values. A guest repeats pending
  // edits in state snapshots until the host echoes the sequence number.
  applyRules(target, changes) {
    for (const [key,, values] of fields) {
      if (key !== "side" && values.includes(changes?.[key])) target[key] = changes[key];
    }
  },
  sharedKey(c, action, owner) {
    if (action === "race") {
      if (owner) c.requestStart = true;
      else c.startVote = true;
    } else {
      const before = {...settings};
      this.configure(action);
      for (const [key] of fields) if (before[key] !== settings[key]) {
        if (owner) c.params[key] = settings[key];
        else if (key === "side") c.extra = settings.side;
        else (c.changes ??= {})[key] = settings[key];
      }
    }
    if (!owner && (c.changes || c.startVote)) c.seq = (c.seq || 0) + 1;
  },
  syncRoom(c, owner) {
    this.applyRules(settings, c.params);
    if (!owner) this.applyRules(settings, c.changes);
    settings.side = owner ? c.params.side : c.extra;
    if (!active(fields[cursor][0])) cursor = 0;
  },
  setupCard(footer) {
    return panel(fields.map(([key, name], i) => {
      if (!active(key)) return "";
      const on = i === cursor;
      return `<div style="display:flex;justify-content:space-between;padding:4px 7px;border-radius:4px;${on ? "background:#c8b48a;color:#1e2119" : ""}">
        <span>${name}</span><b style="text-transform:capitalize">${on ? "‹ " : ""}${label(key, settings[key])}${on ? " ›" : ""}</b></div>`;
    }).join("") + (footer || '<div style="opacity:.75;margin-top:6px;font-size:11px">Enter to start · 16 fighters max · Solo needs a rival</div>'));
  },
  readyRoom: true,
  max: 8,
  lobbyLimit: () => 8,
  lobbyKey(c, action, owner) {
    if (owner) return;
    if (action === "race") c.extra = c.extra > 0 ? -c.extra : -(c.extra || -1);
    if (action === "use" && c.params.mode === "Elimination" && c.params.manual) c.extra = Math.abs(c.extra) === 2 ? -1 : -2;
  },
  roomCard(c, me, picks, name) {
    const p = c.params, host = c.owner === me;
    const who = c.members.map((id, i) => {
      const side = p.mode === "Elimination" && p.manual ? " · " + sideName(i ? Math.abs(picks[id]) : p.side) : "";
      const status = !i ? "Host" : picks[id] > 0 ? "Ready" : "Waiting";
      return `<div style="display:flex;justify-content:space-between;gap:18px"><span>${name(id)}${side}</span><b style="color:${status === "Waiting" ? "#c8b48a" : "#97cf96"}">${status}</b></div>`;
    });
    if (p.shared) return this.setupCard(`<div style="border-top:1px solid #ffffff33;margin-top:6px;padding-top:6px;font-size:12px">${who.join("")}</div>
      <div style="opacity:.8;margin-top:7px;font-size:11px">↑↓ Select · ←→ Edit · Enter to start</div>`);
    const mode = ["Free-for-all", "Elimination", "Co-op"].includes(p.mode) ? p.mode : "Free-for-all";
    const skill = ["easy", "normal", "hard"].includes(p.difficulty) ? p.difficulty : "normal";
    return panel(`<b>${mode}</b> · ${botCount(p, c.members.length)} bots · ${skill}<br>
      ${Number(p.rounds) || 5} rounds × ${Number(p.seconds) === 180 ? 3 : 2} min · Friendly fire ${p.friendly ? "on" : "off"}
      <div style="border-top:1px solid #ffffff33;margin:8px 0"></div>${who.join("")}
      <div style="opacity:.8;margin-top:8px">${host ? "Enter to start when ready" : "Enter to toggle ready" + (p.manual && mode === "Elimination" ? " · E to switch team" : "")}</div>`);
  },
  confirm(c, picks) {
    if (c.members.slice(1).some(id => !(picks[id] > 0))) return "WAIT FOR EVERY PLAYER TO READY UP";
    const sides = assignTeams(c.params, c.members, picks);
    if (sides.length && !sides.some(s => s !== sides[0])) return "BOTH TEAMS NEED A FIGHTER";
    c.params.sides = sides;
    return "";
  },
};
