// R12: DEATHMATCH at CINDER YARD (the arena: dm-arena.js). Walk to the gate on the yard's east side and press
// ENTER. By default four fighters (you, any friends who join, and AI rivals for the empty places) play 5 elimination rounds:
// everyone starts the round at their own spawn with the same gear (pistol and rifle, full ammo, full health, no
// armour), no respawns within the round, last one standing takes the round. A round that runs 120 s is a draw.
// Out of the round, you watch from the glass stand over the north wall until the next one starts. Pickups (a sniper
// on the centre tower, health and armour at the sides) come back every round. After 5 rounds the most round wins takes it
// (kills break a tie). The score is wins + kills / 100 (kills count up to 49).
// Online: the host runs the rounds and the AI rivals; friends see and shoot the rivals (mg-npc.js) and each other.
// A member tells the host they're out of the round through their activity state's extra text ("... OUT R3").
// Being killed in the round never ends your match: the WASTED screen is cancelled the same frame (before the
// activity manager would count it) and you go to the stand.
import * as THREE from "three";
import { scene } from "./00-scene.js";
import { ui } from "./ctx.js";
import { NEWMAP } from "./map-mode.js";
import { player, session } from "./05-player.js";
import { flash, lastFate, overlayT, set_overlayT } from "./14-law-loop.js";
import { WEAPONS, WI, pl } from "./18-combat-core.js";
import { selectWeapon } from "./20-weapons.js";
import { actCur, actFmt, dismountNow, onActivityNetTick, onActivityTick, registerActivity } from "./activity.js";
import { definePlace } from "./activity-places.js";
import { clearHostEnemies, endSquad, hostRigCount, mgHurt, newSquad, playerTargets, showHostEnemies, spawnEnemy, squadNet, stepHostEnemies, tickSquad } from "./mg-npc.js";
import { DM, PICKUPS, SPAWNS, ensureArena, inYard, setGate, toWorld } from "./dm-arena.js";

import { ROSTER, brain, rivalStep } from "./dm-ai.js";
import { lobby, botCount, sideName } from "./dm-lobby.js";
import { netDirect } from "./23-online.js";
import { safe, scoreboard } from "./dm-score.js";
import { uiBeep } from "./37-audio.js";
import { yardNav } from "./dm-nav.js";
import { objRun } from "./obj-run.js";   // 40.6: the objective tracker's steps

export const DMC = {
  id: "deathmatch", rounds: 5, fighters: 4, roundT: 120, breakT: 5, aiHold: 1.5, duration: 740, hostStale: 3.5, pickR: 1.1,
  loadout: { pistol: [12, 48], rifle: [30, 120] },
  names: ROSTER.map(r => r.name),
};
const PICK_COL = { sniper: 0xc8b48a, health: 0xece8dc, armor: 0x6f8a9a };
// the tactical family (docs/design-language.md section 3, shared with 3 Inch Punisher): olive panel, bone text,
// coyote tan accent, muted status colours, numbers in the mono stack
const TC = { panel: "rgba(30,33,25,0.94)", text: "#ECE8DC", accent: "#C8B48A", onAccent: "#1D2017", line: "rgba(236,232,220,0.12)",
  good: "#7BD389", bad: "#EF6461", gold: "#E9C46A", mono: "ui-monospace, SFMono-Regular, Menlo, monospace" };
const lab = (s) => `<span style="font-weight:600;letter-spacing:1.6px;opacity:.62;font-size:10px">${s}</span>`;
const num = (s) => `<span style="font-family:${TC.mono};font-weight:600">${s}</span>`;
function tacHud(rows) {
  return `<div style="background:${TC.panel};color:${TC.text};border:1px solid ${TC.line};border-left:2px solid ${TC.accent};border-radius:7px;padding:7px 10px;margin-top:4px;text-align:left;line-height:1.55">${rows.join("<br>")}</div>`;
}

// the spawn for fighter k (members first, then the AI rivals) in round r (1..5): the first two at opposite ends,
// corner to corner (so two players are always on opposite sides), the other two on the other diagonal, also split
// between the ends; sides swap every round and the diagonals every two rounds, so nobody gets the same corner twice running
export function spawnFor(k, r) {
  if (k >= 4) {
    const [x, z] = EXTRA_SPAWNS[k - 4];
    return r % 2 ? [x, z] : [-x, -z];
  }
  const d = Math.floor((r - 1) / 2) % 2, s = (r - 1) % 2 ? -1 : 1;
  const [mx, mz] = SPAWNS[2 * d], [ox, oz] = SPAWNS[2 - 2 * d];
  const pick = [[s, mx, mz], [-s, mx, mz], [-s, ox, oz], [s, ox, oz]][k % 4];
  return [pick[0] * pick[1], pick[0] * pick[2]];
}
// where a fighter who is out of the round stands (on the stand, spread along it)
function standSpot(k) {
  const S = DM.stand;
  return [S.x0 + 1.2 + ((k * 2.6) % (S.x1 - S.x0 - 2.4)), (S.z0 + S.z1) / 2];
}

let V = null;   // the pickups' meshes
function visuals() {
  if (V || !scene) return V;
  const geo = new THREE.BoxGeometry(1, 1, 1), out = [];
  for (const p of PICKUPS) {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: PICK_COL[p.k], emissive: PICK_COL[p.k], emissiveIntensity: 0.4 }));
    const [x, z] = toWorld(p.x, p.z);
    // Pickup silhouettes remain distinct for players who cannot distinguish their colours.
    if (p.k === "sniper") m.scale.set(1.12, .19, .23);
    else if (p.k === "armor") m.scale.set(.54, .68, .28);
    else m.scale.set(.53, .46, .46);
    m.position.set(x, (p.y || 0) + 0.55, z); m.visible = false; m.castShadow = true;
    scene.add(m); out.push(m);
  }
  V = { picks: out };
  return V;
}

function loadout() {
  for (const w of WEAPONS) {
    const iv = pl.inv[w.id];
    if (!iv || w.id === "fists") continue;
    const L = DMC.loadout[w.id];
    iv.owned = !!L;
    if (L) { iv.mag = L[0] || w.mag || 0; iv.res = L[1]; }
  }
  pl.hp = 100; pl.armor = 0; pl.reloadT = 0;
  if (WI.rifle != null) selectWeapon(WI.rifle);
}
function takePickup(k) {
  if (k === "health") { pl.hp = Math.min(100, pl.hp + 50); flash("+50 HEALTH", TC.good, 1); return; }
  if (k === "armor") { pl.armor = Math.min(100, pl.armor + 50); flash("+50 ARMOUR", TC.text, 1); return; }
  const w = WEAPONS.find((q) => q.id === k), iv = pl.inv[k];
  if (!w || !iv) return;
  iv.owned = true; iv.mag = w.mag; iv.res = w.mag * 2;
  if (WI[k] != null) selectWeapon(WI[k]);
  flash(`${(w.name || k).toUpperCase()}`, TC.accent, 1.2);
}
// Pairs on opposite halves. At least six metres apart and blocked at three heights.
const EXTRA_SPAWNS = [
  [-32.25, 1.75], [32.25, -1.75], [-13.75, 21.75], [13.75, -21.75],
  [-18.75, -19.25], [18.75, 19.25], [-6.25, -3.75], [6.25, 3.75],
  [-26.75, 14.25], [26.75, -14.25], [-28.75, 7.25], [28.75, -7.25],
];
export function matchSpawn(sides, slot, round) {
  const team = sides?.[slot];
  if (!team) return spawnFor(slot, round);
  let rank = 0;
  for (let i = 0; i < slot; i++) if (sides[i] === team) rank++;
  // The original FFA second pair uses the opposite diagonal order.
  return spawnFor(rank * 2 + (rank === 1 ? 2 - team : team - 1), round);
}
const aiCount = ctx => botCount(ctx.params, ctx.members.length);
const rounds = ctx => [3, 5, 7].includes(ctx.params.rounds) ? ctx.params.rounds : 5;
const seconds = ctx => ctx.params.seconds === 180 ? 180 : 120;
function side(ctx, id) {
  const slot = String(id).startsWith("ai:") ? ctx.members.length + DMC.names.indexOf(id.slice(3)) : ctx.members.indexOf(id);
  return ctx.params.sides?.[slot] || 0;
}
function friendly(id, ctx) {
  if (!ctx.data.started || !ctx.members.includes(id) || ctx.data.dead || ctx.data.ph !== "fight") return true;
  const remote = ctx.peers().find(q => q.id === id);
  if (remote?.gone || remote?.done || String(remote?.extra).endsWith(" OUT R" + ctx.data.r)) return true;
  const mine = side(ctx, ctx.me);
  return !!mine && side(ctx, id) === mine && !ctx.params.friendly;
}
function teamWon(ctx) {
  const mine = side(ctx, ctx.me), score = ctx.data.teamWins;
  return ctx.done === 1 && score[mine] > score[3 - mine];
}
const wasted = () => overlayT > 0 && lastFate === "wasted";

// 40.6: the tracker's steps: one per round (last one standing, or the other team wiped out), then the match; the
// live pickups as markers (fighters aren't marked: no seeing through the yard's walls)
function dmSteps(ctx) {
  const n = ctx && ctx.params ? rounds(ctx) : 5, team = ctx && ctx.params ? side(ctx, ctx.me) : 0;
  const steps = [];
  for (let r = 1; r <= n; r++) steps.push({ id: "r" + r, text: team ? `Round ${r}: wipe out the other team` : `Round ${r}: be the last one standing`, kind: "kill" });
  steps.push({ id: "match", text: team ? "Win the most rounds as a team" : "Win the most rounds", kind: "win" });
  return { subtitle: "DEATHMATCH", steps };
}
function dmObj(ctx, st, list) {
  const T = objRun(ctx, DMC.id);
  if (!T.on) return;
  const D = ctx.data, n = rounds(ctx);
  T.step(st.ph === "over" ? n : Math.min(n, Math.max(1, D.r)) - 1);
  if (st.ph === "fight") {
    const mine = side(ctx, ctx.me), foes = list.filter((f) => f.id !== ctx.me && !(mine && side(ctx, f.id) === mine));
    T.progress(foes.filter((f) => !f.alive).length, foes.length);
  }
  const up = st.ph === "fight" && !D.dead;
  T.marks(up ? D.picks.map((p) => (p ? 1 : 0)).join("") : "", () => (up ? PICKUPS.map((p, k) => (D.picks[k] ? { at: toWorld(p.x, p.z), kind: "pickup", label: p.k.toUpperCase() } : null)).filter(Boolean) : []));
}

export let DEATHMATCH = null;
export function registerDeathmatch() {
  if (!NEWMAP) return;   // the arena stands on the redeveloped map's open ground (the old grid city has no room)
  ensureArena();   // (or on the first tick, once the city and the scene are there)
  const [sx, sz] = toWorld(...DM.start);
  definePlace({ id: DMC.id, name: "CINDER YARD", at: () => [sx, sz], h: -Math.PI / 2, r: 3, col: "#C8B48A" });   // outside the east gate

DEATHMATCH = registerActivity({
  id: DMC.id, name: "DEATHMATCH", col: "#C8B48A", min: 1, max: DMC.fighters, solo: true,
  ...lobby, friendly,
  nextParams: params => ({ ...params, sides: [] }),
  blurb: "Cinder Yard · Elimination rounds",
  objectives: dmSteps,
  duration: ctx => rounds(ctx) * (seconds(ctx) + DMC.breakT) + 15, scoreLabel: "WINS", lowWins: false, noPolice: true, noCheats: true, restore: true,
  noWeapons: (ctx) => !ctx.data.started || ctx.data.dead || ctx.data.ph !== "fight" || !!ctx.done,
  rules: (ctx) => [
    `${ctx.members.length} player${ctx.solo ? "" : "s"} and ${aiCount(ctx)} AI · ${ctx.params?.difficulty || "normal"} · ${rounds(ctx)} rounds, same gear every round.`,
    side(ctx, ctx.me) ? `${sideName(side(ctx, ctx.me))} team · Eliminate the other side. Friendly fire ${ctx.params.friendly ? "on" : "off"}.` : "No respawns in a round: last one standing wins it. Out? Watch from the stand.",
    "Low walls with a yellow top: SPACE at a run to vault. Sniper on the centre tower; stairs up to the walkways.",
  ],
  setup(ctx) {
    const D = ctx.data, n = ctx.members.length;
    Object.assign(D, { r: 1, ph: "fight", phT: 0, teamWins: [0, 0, 0], wins: {}, aiK: {}, pk: 0, dead: false, myR: 0, seen: {}, deaths: {}, feed: [], picks: PICKUPS.map(() => true), win: null });
    setGate(true);
    if (ctx.owner) {
      D.nav = yardNav();
      D.rivals = [];
      for (let k = 0; k < aiCount(ctx); k++) D.rivals.push({ name: DMC.names[k % DMC.names.length], slot: n + k, p: null, alive: true, kills: 0 });
      newRoundAI(ctx);
    }
    spawnMe(ctx, 1);
    flash("DEATHMATCH · CINDER YARD", TC.accent, 2);
  },
  stepCount(dt, ctx, left) {
    const beat = Math.ceil(left);
    if (beat > 0 && beat <= 3 && beat !== ctx.data.beat) { ctx.data.beat = beat; uiBeep("count"); }
  },
  resultsCard(ctx) { return scoreboard(ctx.data.board, ctx.data.teamWins, true); },
  onGo(ctx) { uiBeep("go"); ctx.data.started = true; ctx.data.phT = 0; loadout(); },
  step(dt, ctx) {
    const D = ctx.data;
    let st;
    if (ctx.owner) { hostRounds(ctx); st = D; }
    else {
      const h = ctx.host();
      if ((!h || h.age > DMC.hostStale) && ctx.t > 4) { ctx.lose("HOST LEFT"); return; }
      st = h && h.d ? { r: h.d.r, ph: h.d.ph, phT: ctx.t - (h.d.pt || 0), win: h.d.wn } : null;
      if (st) { D.wins = Object.fromEntries(h.d.w || []); D.aiK = Object.fromEntries(h.d.k || []); D.aiRows = h.d.ai || []; D.r = st.r; D.ph = st.ph; D.win = st.win; D.teamWins = h.d.tw || D.teamWins; D.pickMask = h.d.pm; if (h.d.deaths) D.deaths = Object.fromEntries(h.d.deaths); }
    }
    if (!st) return;
    if (st.ph === "fight" && D.myR !== st.r) spawnMe(ctx, st.r);   // a new round: back in at my spawn
    if (!ctx.owner && D.pickMask != null) D.picks.forEach((_, k) => { D.picks[k] = !!(D.pickMask & (1 << k)); });
    const wins = D.wins[ctx.me] || 0, kills = D.pk + (D.aiK[ctx.me] || 0), score = wins + Math.min(kills, 49) / 100;
    ctx.setScore(score);
    ctx.setExtra(`${wins}W ${kills}K${D.dead ? `${D.killer ? " BY " + D.killer : ""} OUT R${D.r}` : ""}`);
    const list = fighters(ctx);
    for (const f of list) {
      const key = D.r + ":" + f.id;
      if (!f.alive && !f.gone && !D.seen[key] && st.ph !== "over") {
        D.seen[key] = true;
        if (ctx.owner) {
          D.deaths[f.id] = (D.deaths[f.id] || 0) + 1;
          const killer = D.rivals.find(r => r.name === f.killer);
          if (killer) killer.kills++;
        }
        D.feed.unshift({ name: f.name, until: ctx.t + 3 });
        D.feed.length = Math.min(2, D.feed.length);
      }
      f.team = side(ctx, f.id);
      f.deaths = D.deaths[f.id] || 0;
      if (f.id === ctx.me) f.kills = kills;
    }
    D.board = list;
    dmObj(ctx, st, list);   // 40.6
    if (st.ph === "over") { ctx.setExtra(`${wins}W ${kills}K`); flash("MATCH OVER", TC.accent, 2.4); ctx.finish(score); return; }
    // pickups (only while you're in the round)
    if (!D.dead && session.mode === "foot" && st.ph === "fight") PICKUPS.forEach((p, k) => {
      if (!D.picks[k]) return;
      const [x, z] = toWorld(p.x, p.z);
      if (Math.hypot(player.pos.x - x, player.pos.z - z) < DMC.pickR && Math.abs(player.pos.y - (p.y || 0)) < 1) {
        if (ctx.owner) { D.picks[k] = false; takePickup(p.k); }
        else if (ctx.t >= D.requestAfter) {
          netDirect(ctx.members[0], { k: "mg", pick: k, r: D.r, sid: ctx.sid });
          D.requestAfter = ctx.t + .35;
        }
      }
    });
    const alive = list.filter(f => f.alive);
    const team = side(ctx, ctx.me);
    const left = Math.max(0, seconds(ctx) - (ctx.t - st.phT));
    const summary = team ? `${lab("YOU · " + sideName(team).toUpperCase())} &nbsp; <b style="color:#93c5fd">BLUE ${D.teamWins[1]}</b> · <b style="color:#fda4af">RED ${D.teamWins[2]}</b>` : `${lab("WINS")} ${num(wins)} · ${lab("KILLS")} ${num(kills)}`;
    const rows = [summary];
    if (st.ph === "fight") {
      rows.unshift(`${lab("ROUND")} ${num(D.r + "/" + rounds(ctx))} · ${num(alive.length)} ${lab("LEFT")} · <span style="color:${left <= 15 ? TC.bad : TC.accent}">${num(actFmt(left))}</span>`);
      if (D.dead) rows.push("OUT · WATCHING FROM THE STAND", scoreboard(list, D.teamWins));
      else {
        const clock = Math.ceil(left);
        const score = team ? ` · <span style="color:#93c5fd">${D.teamWins[1]}</span>–<span style="color:#fda4af">${D.teamWins[2]}</span>` : "";
        ctx.hud(`<span style="font-size:12px;white-space:nowrap;font-variant-numeric:tabular-nums">R${D.r}/${rounds(ctx)} &nbsp; <b style="color:${clock <= 15 ? TC.bad : TC.accent}">${Math.floor(clock/60)}:${String(clock%60).padStart(2,"0")}</b> &nbsp; ${alive.length} LEFT${score}</span>`);
        return;
      }
    } else {
      const next = D.r < rounds(ctx) ? "NEXT ROUND" : "FINAL RESULTS";
      rows.unshift(`${lab("ROUND " + D.r)} ${D.win ? safe(nameOf(ctx, D.win)) + " · VICTORY" : "DRAW"}`);
      rows.push(scoreboard(list, D.teamWins), lab(next) + " " + num(Math.ceil(Math.max(0, DMC.breakT - (ctx.t - st.phT))) + "s"));
    }
    ctx.hud(tacHud(rows));
  },
  hostNet(ctx) {
    const D = ctx.data;
    if (!D.rivals) return null;
    return {
      r: D.r, ph: D.ph, pt: Math.round((ctx.t - D.phT) * 10) / 10, wn: D.win || 0,
      w: Object.entries(D.wins).map(([id, n]) => [id === "me" ? ctx.me : id, n]),
      deaths: Object.entries(D.deaths), k: Object.entries(D.aiK), tw: D.teamWins.slice(),
      pm: D.picks.reduce((mask, up, i) => mask | (up ? 1 << i : 0), 0),
      ai: D.rivals.map((r) => [r.name, r.alive ? 1 : 0, r.kills, D.wins["ai:" + r.name] || 0, r.alive ? Math.round(r.p.hp) : 0]),
      e: D.S ? squadNet(D.S) : [],
    };
  },
  onDirect(m, ctx, from) {
    const D = ctx.data;
    if (!ctx.members.includes(m.f) || D.ph !== "fight") return;
    if (m.k === "kill") { if (!D.dead && (!side(ctx, ctx.me) || side(ctx, m.f) !== side(ctx, ctx.me))) D.pk++; return; }
    if (m.k !== "mg") return;
    if (m.pick != null) {
      if (m.sid !== ctx.sid || m.r !== D.r || !Number.isInteger(m.pick) || !PICKUPS[m.pick]) return;
      const item = PICKUPS[m.pick];
      if (ctx.owner && D.picks[m.pick] && from && fighters(ctx).some(f => f.id === m.f && f.alive)) {
        const [x, z] = toWorld(item.x, item.z);
        if (!(Math.hypot(from.x - x, from.z - z) < 2.5 && Math.abs(from.y - (item.y || 0)) < 1.3)) return;
        D.picks[m.pick] = false;
        netDirect(m.f, { k: "mg", sid: ctx.sid, r: D.r, pick: m.pick, grant: true });
      } else if (!ctx.owner && m.f === ctx.members[0] && m.grant && !D.dead && !D.grants.has(m.pick)) {
        D.grants.add(m.pick); D.picks[m.pick] = false; takePickup(item.k);
      }
    } else if (!ctx.owner && m.f === ctx.members[0] && !D.dead && D.started) { mgHurt(m); if (wasted()) D.killer = m.rival; }
  },
  aiRows: (ctx) => (ctx.owner ? (ctx.data.rivals || []).map((r) => [r.name, r.alive ? 1 : 0, r.kills, ctx.data.wins["ai:" + r.name] || 0]) : ctx.data.aiRows || [])
    .map(([name, , kills, wins]) => ({ id: "ai:" + name, name: name + " (AI)", score: wins + Math.min(kills, 49) / 100, done: 1, msg: `${wins}W ${kills}K` })),
  result: (ctx, rows) => side(ctx, ctx.me) ? teamWon(ctx) : !!rows[0] && rows[0].me && ctx.done === 1 && !(rows[1] && rows[1].score >= rows[0].score),   // a tie isn't a win
  winText: "CHAMPION OF CINDER YARD",
  finishText: "MATCH OVER",
  onEnd(ctx) { stopAll(ctx); },
  cleanup(ctx) { stopAll(ctx); },
});
onActivityTick(dmTick);   // (registered here, not at load: activity.js may not have finished loading yet)
onActivityNetTick(dmNetTick);
}

// ---------------------------------------------------------------- fighters and rounds
function nameOf(ctx, id) {
  if (id === "team:1" || id === "team:2") return sideName(+id.at(-1)).toUpperCase();
  if (id === ctx.me) return "YOU";
  if (String(id).startsWith("ai:")) return String(id).slice(3);
  const q = ctx.peers().find((p) => p.id === id);
  return q ? q.name : "PLAYER";
}
// everyone in the match this round: { id, name, wins, alive }
function fighters(ctx) {
  const D = ctx.data, out = [{ id: ctx.me, name: "YOU", killer: D.killer, wins: D.wins[ctx.me] || 0, alive: !D.dead && !ctx.done }];
  for (const q of ctx.peers()) {
    const out_ = q.gone || q.done || (typeof q.extra === "string" && q.extra.endsWith(` OUT R${D.r}`));
    out.push({ id: q.id, name: q.name, gone: q.gone || q.done, killer: / BY (\w+) OUT/.exec(q.extra)?.[1],
      kills: Number(/(\d+)K/.exec(q.extra)?.[1] || 0), wins: D.wins[q.id] || 0, alive: !out_ });
  }
  const ai = ctx.owner ? (D.rivals || []).map((r) => [r.name, r.alive ? 1 : 0, r.kills]) : (D.aiRows || []);
  for (const [name, al, kills] of ai) out.push({ id: "ai:" + name, name, kills, wins: D.wins["ai:" + name] || 0, alive: !!al });
  return out;
}
const aliveList = (ctx) => fighters(ctx).filter((f) => f.alive);
// the host: end the round when one (or none) is left or the clock runs out; the break; the next round; the end
function hostRounds(ctx) {
  const D = ctx.data, el = ctx.t - D.phT;
  if (D.S) D.S.frozen = D.ph !== "fight" || el < DMC.aiHold;
  if (D.ph === "fight") {
    const alive = aliveList(ctx);
    const teams = side(ctx, ctx.me) && new Set(alive.map(f => side(ctx, f.id)));
    if (((teams ? teams.size : alive.length) <= 1 && el > 0.5) || el >= seconds(ctx)) {
      if (teams) {
        const winner = teams.size === 1 ? [...teams][0] : 0;
        D.win = winner ? "team:" + winner : null;
        if (winner) {
          D.teamWins[winner]++;
          for (const f of fighters(ctx)) if (side(ctx, f.id) === winner) D.wins[f.id] = D.teamWins[winner];
        }
      } else {
        D.win = alive.length === 1 ? alive[0].id : null;
        if (D.win) D.wins[D.win] = (D.wins[D.win] || 0) + 1;
      }
      if (D.S) D.S.frozen = true;
      D.ph = "break"; D.phT = ctx.t;
      flash(D.win ? `ROUND ${D.r}: ${nameOf(ctx, D.win)} ${D.win === ctx.me ? "WIN IT" : "WINS IT"}` : `ROUND ${D.r}: A DRAW`, D.win === ctx.me ? TC.gold : TC.accent, 2.6);
    }
  } else if (D.ph === "break" && el >= DMC.breakT) {
    if (D.r >= rounds(ctx)) { D.ph = "over"; D.phT = ctx.t; }
    else { D.r++; D.ph = "fight"; D.phT = ctx.t; D.win = null; newRoundAI(ctx); }
  }
}
// the host: a fresh squad of rivals at their spawns for this round
function newRoundAI(ctx) {
  const D = ctx.data;
  if (D.S) { endSquad(D.S); D.S = null; }
  if (!D.rivals.length) return;
  const S = D.S = newSquad({
    canDamage(p, from = ctx.me) {
      return D.started && D.ph === "fight" && fighters(ctx).some(f => f.id === from && f.alive) &&
        (!p.mgTeam || ctx.params.friendly || side(ctx, from) !== p.mgTeam);
    },
    onLocalHit(p) { if (wasted()) D.killer = p.mgName; },
    absorb(p, dmg) {
      const b = S.brains.get(p);
      if (!b?.armor) return dmg;
      const shield = Math.min(b.armor, dmg * .6);
      b.armor -= shield;
      return dmg - shield;
    },
    pickup(p, b) {
      let goal, distance = p.hp < 60 ? 24 : 10;
      for (let i = 0; i < PICKUPS.length; i++) {
        if (!D.picks[i]) continue;
        const item = PICKUPS[i], y = item.y || 0;
        if (item.k === "health" ? p.hp >= 90 : item.k === "armor" ? b.armor > 0 : b.sniper || b.profile.range < 18) continue;
        const [x,z] = toWorld(item.x, item.z);
        const d = Math.hypot(x - p.pos.x, z - p.pos.z, y - p.pos.y);
        if (d < DMC.pickR) {
          if (item.k === "health") p.hp = Math.min(p.mgHp0, p.hp + 50);
          else if (item.k === "armor") b.armor = 50;
          else b.sniper = true;
          D.picks[i] = false;
          return;
        }
        if (d < distance && (item.k === "health" || Math.abs(p.pos.y-y) < 1)) {
          distance = d; goal = { x, y, z };
        }
      }
      return goal;
    },
    reports: new Map(),
    nav: D.nav, brains: new Map(), rivalStep,
    targets: () => {   // the players still in the round (a member out of it says so in their extra text)
      const T = playerTargets(ctx, !D.dead && !ctx.done), P = ctx.peers();
      for (const t of T) if (!t.me) { const q = P.find((p) => p.id === t.id); if (!q || q.gone || q.done || String(q.extra).endsWith(` OUT R${D.r}`)) t.alive = false; }
      for (const t of T) t.team = side(ctx, t.me ? ctx.me : t.id);
      return T;
    },
    onKill: (p, by) => {
      const r = D.rivals.find((q) => q.p === p);
      if (r) r.alive = false;
      if (String(by).startsWith("ai:")) { const k = D.rivals.find((q) => q.name === by.slice(3)); if (k) k.kills++; }
      else {
        const id = by === "me" ? ctx.me : by;
        if (!p.mgTeam || side(ctx, id) !== p.mgTeam) D.aiK[id] = (D.aiK[id] || 0) + 1;
      }
    },
  });
  // Reuse a target descriptor per rival. Each call still samples the current pose
  // and checks living targets before the muzzle test.
  const targets = [];
  S.targetsFor = (p) => {
    targets.length = 0;
    if (S.T) targets.push(...S.T);
    for (const r of D.rivals) if (r.p && r.p !== p && r.alive && !r.p.mgDead) {
      const t = r.target;
      t.x = r.p.pos.x; t.y = r.p.pos.y; t.z = r.p.pos.z;
      targets.push(t);
    }
    return targets;
  };
  for (const r of D.rivals) {
    const [lx, lz] = matchSpawn(ctx.params.sides, r.slot, D.r), [x, z] = toWorld(lx, lz);
    const profile = ROSTER[DMC.names.indexOf(r.name)];
    const team = side(ctx, "ai:" + r.name);
    const look = { top: [team === 1 ? 0x356cba : team === 2 ? 0xb44038 : profile.top], bot: [profile.bottom], skin: [0xe0ac7e, 0x8d5524, 0xc68642], hair: [0x302825] };
    r.p = spawnEnemy(S, "rival", x, z, { name: r.name, h: Math.atan2(-lx, -lz), look });
    if (r.p) {
      r.p.mgTeam = team;
      r.target = { id: "ai:" + r.name, ped: r.p, team, foot: true, alive: true };
      const mind = brain(profile, ctx.params?.difficulty);
      mind.think = (r.slot - ctx.members.length) / 60; // spread initial scans over eight frames
      S.brains.set(r.p, mind);
      r.p.pos.y = D.nav.nearest(r.p.pos).y;
    }
    r.alive = !!r.p;
  }
}
// me: into the round at my spawn, with the round's gear
function spawnMe(ctx, r) {
  const D = ctx.data, [lx, lz] = matchSpawn(ctx.params.sides, ctx.slot, r), [x, z] = toWorld(lx, lz);
  dismountNow(x, z, Math.atan2(-lx, -lz));
  if (D.started) loadout();
  else { selectWeapon(WI.fists); pl.hp = 100; pl.armor = 0; }
  D.dead = false; D.killer = null; D.feed = []; D.myR = r; D.requestAfter = 0; D.grants = new Set(); D.picks = PICKUPS.map(() => true);
}
// me: out of the round, up on the stand
function toStand(ctx) {
  const [lx, lz] = standSpot(ctx.slot), [x, z] = toWorld(lx, lz);
  dismountNow(x, z, Math.PI);
  player.pos.y = DM.stand.top + ((ensureArena() || {}).y || 0);
  player.rig.g.position.copy(player.pos);
}
function stopAll(ctx) {
  const D = ctx.data;
  if (D.S) { endSquad(D.S); D.S = null; }
  if (V) for (const m of V.picks) m.visible = false;
  clearHostEnemies();
  setGate(false);
}

// ---------------------------------------------------------------- every frame (before the manager's wasted check)
const dmTick = (dt, now, myDef, myPhase, sharedDef) => {
  if (!DEATHMATCH || !ensureArena()) return;
  visuals();
  const mine = myDef === DEATHMATCH && (myPhase === "count" || myPhase === "run");
  setGate(mine || sharedDef === DEATHMATCH);
  const c = actCur(), ctx = mine && c && c.ctx;
  if (V && ctx) V.picks.forEach((m, k) => { m.visible = !!ctx && !ctx.data.dead && !!(ctx.data.picks && ctx.data.picks[k]); if (m.visible) {
      m.rotation.y += dt * 1.5;
      m.position.y = (PICKUPS[k].y || 0) + .67 + .1 * Math.sin(now * 3 + k);
    } });
  if (!ctx || !ctx.data || ctx.done) return;
  const D = ctx.data;
  // killed in the round: no WASTED, no hospital; out of this round, onto the stand
  if (wasted()) {
    set_overlayT(0);
    if (ui.bigRef.current) ui.bigRef.current.style.opacity = "0";
    if (ui.mountRef.current) ui.mountRef.current.style.filter = "none";
    pl.hp = 100; pl.armor = 0; pl.flash = 0;
    if (!D.dead) { D.dead = true; flash(`OUT OF ROUND ${D.r}`, TC.bad, 2); }
    toStand(ctx);
  }
  if (D.dead) {   // watching: can't be hurt, stays on the stand
    pl.hp = 100;
    const S = DM.stand, [x0, z0] = toWorld(S.x0, S.z0), [x1, z1] = toWorld(S.x1, S.z1);
    if (player.pos.x < x0 || player.pos.x > x1 || player.pos.z < z0 || player.pos.z > z1 || player.pos.y < S.top - 0.5) toStand(ctx);
  } else if (myPhase === "run" && session.mode === "foot" && !inYard(player.pos.x, player.pos.z, -1.5) && D.ph === "fight") {
    D.dead = true; flash("OUT OF THE YARD", TC.bad, 2); toStand(ctx);   // (can't happen with the gate shut; just in case)
  }
  if (ctx.owner && myPhase === "run" && D.S) tickSquad(D.S, dt);
};
const dmNetTick = (dt) => {
  if (!DEATHMATCH) return;
  const c = actCur(), ctx = c && c.ctx;
  const mine = c && c.def === DEATHMATCH && (c.phase === "count" || c.phase === "run") && ctx && !ctx.owner;
  if (!mine) { if (c && c.def === DEATHMATCH && hostRigCount()) clearHostEnemies(); return; }
  const h = ctx.host();
  if (h && h.d && h.d.e) showHostEnemies(h.d.e, h.p);
  stepHostEnemies(dt);
};
