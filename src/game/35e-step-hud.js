// per-frame HUD: speedo, crosshair, weapon icon, health, prompts, minimap, zone names
import { actHides, drawActMini } from "./activity.js";
import { DEFAULT_BINDS, hexCss, keyLabel, weaponIcon } from "../config.js";
import { ui } from "./ctx.js";
import { camera, mount, net, online } from "./00-scene.js";
import { ZONE_NAMES, zoneAt } from "./01-city-layout.js";
import { NEWMAP } from "./map-mode.js";
import { districtAt } from "./world-layout.js";
import { car, ownCar, set_car, vehicles } from "./04-vehicles.js";
import { player, session } from "./05-player.js";
import { traffic } from "./07-traffic.js";
import { peds } from "./08-peds.js";
import { law } from "./11-wanted.js";
import { overlayT } from "./14-law-loop.js";
import { HELI_W, LOCK, _scr, curW, godOn, maxHP, hw, mouse, pl, scoped } from "./18-combat-core.js";
import { pickups } from "./19-melee-npc.js";
import { heliGun } from "./20-weapons.js";
import { carSwap, set_carSwap } from "./25-passengers.js";
import { RACE, race, raceCam, raceLock } from "./26-race-core.js";
import { TO, TRK, onTrackPos } from "./27-race-track.js";
import { _lkp } from "./28-race-flow.js";
import { tyreWorld } from "./30-race-tyres.js";
import { MH, MS, drawSeaBack, hintBinds, mmBg, mmZoom, set_hintBinds, set_mmZoom, set_zoneCheck, set_zoneHideAt, set_zoneName, zoneCheck, zoneHideAt, zoneName } from "./32-maps.js";
import { fwd } from "./34-vehicle-physics.js";
import { drawWaypointMini, drawWaypointTag, updateWaypoint } from "./waypoint.js";
import { drawObjMini, stepObjectives } from "./objectives.js";   // 40.6: the mission objective tracker
import { starsHtml, stepHudDom, weaponHtml } from "./hud-dom.js";
import { airFire } from "./handed.js";
import { drawPeerMarks, peerMarks } from "./minimap-peers.js";
import { drawCallMini } from "./call-car.js";

export function stepHud(dt, now, drifting, view) {
  const { onFoot, fpos, fvel, fhead, speed01 } = view;
  /* --- HUD (direct DOM, no React re-render) --- */
  updateWaypoint(dt, fpos);
  stepObjectives(dt, fpos);   // 40.6: objective route, world markers, the checklist panel (written only on changes)
  const racing = race && (race.phase === "count" || race.phase === "run");   // a race has its own guide
  const mm = ui.minimapRef.current;
  if (mm) {
    const g = mm.getContext("2d");
    const W = mm.width, C = W / 2;
    const zT = onFoot ? 1.7 : 1.35 - 0.55 * speed01;
    set_mmZoom(mmZoom + ((zT - mmZoom) * Math.min(1, 2 * dt)));
    g.clearRect(0, 0, W, W);
    g.save();
    g.beginPath(); g.arc(C, C, C - 2, 0, Math.PI * 2); g.clip();
    g.fillStyle = "#16171b"; g.fillRect(0, 0, W, W);
    g.translate(C, C);
    g.rotate(fhead);
    g.scale(mmZoom, mmZoom);
    if (TRK.bg && onTrackPos(fpos.x, fpos.z)) g.drawImage(TRK.bg, -(TRK.BGH - (fpos.x - TO.x)) * MS, -(TRK.BGH - (fpos.z - TO.z)) * MS);
    else { if (NEWMAP) drawSeaBack(g, (x) => (fpos.x - x) * MS, (z) => (fpos.z - z) * MS); g.drawImage(mmBg, -(MH - fpos.x) * MS, -(MH - fpos.z) * MS); }   // 41.1: the far sea
    for (const pk of pickups) {
      if (!pk.g.visible) continue;
      g.fillStyle = hexCss(pk.col);
      g.beginPath(); g.arc((fpos.x - pk.pos.x) * MS, (fpos.z - pk.pos.z) * MS, 2.2, 0, Math.PI * 2); g.fill();
    }
    for (const p of peds) {
      g.fillStyle = p.state === "fight" ? "#ff9a3a" : p.cop ? "#5aa0ff" : p.state === "down" ? "#ff6b6b" : "#f2d7a8";
      g.fillRect((fpos.x - p.pos.x) * MS - 1, (fpos.z - p.pos.z) * MS - 1, 2, 2);
    }
    for (const t of traffic) {
      if (t.mode === "off") continue;
      g.save();
      g.translate((fpos.x - t.pos.x) * MS, (fpos.z - t.pos.z) * MS);
      g.rotate(-t.heading);
      g.fillStyle = t.mode === "free" ? "#ff8a5c" : t.type.taxi ? "#f2c12e" : "#d4d6e0";
      g.fillRect(-1.1, -2.2, 2.2, 4.4);
      g.restore();
    }
    for (const v of vehicles) {
      if (v === car && !onFoot) continue;
      g.save();
      g.translate((fpos.x - v.pos.x) * MS, (fpos.z - v.pos.z) * MS);
      g.rotate(-v.heading);
      g.fillStyle = v.kind === "police" ? (Math.sin(now * 13) > 0 ? "#ff3040" : "#3070ff") : v.kind === "ems" ? "#ffffff" : v.kind === "fire" ? "#ff5030" : v.wreck ? "#555" : v === ownCar ? "#2ee6d0" : v.stored ? "#2ee6d0" : "#9fd8ff";
      g.fillRect(-v.halfW * 1.6, -v.halfL * 1.35, v.halfW * 3.2, v.halfL * 2.7);
      g.restore();
    }
    // friends online are drawn after the map, in screen space (minimap-peers.js, R25)
    if (!racing) drawWaypointMini(g, fpos.x, fpos.z, MS, mmZoom, (C - 9) / mmZoom);
    if (!racing) drawObjMini(g, fpos.x, fpos.z, MS, mmZoom, (C - 9) / mmZoom);   // 40.6: objective (yellow), over your own waypoint
    for (const r of race ? race.rivals : []) { g.fillStyle = "#ff9a3a"; g.strokeStyle = "#fff"; g.lineWidth = 1.2 / mmZoom; g.beginPath(); g.arc((fpos.x - r.v.pos.x) * MS, (fpos.z - r.v.pos.z) * MS, 3.6 / mmZoom, 0, Math.PI * 2); g.fill(); g.stroke(); }
    // race: next checkpoint (pinned to the rim), or the start ring nearby
    {
      const ci = race && (race.phase === "run" || race.phase === "count") && TRK.built ? TRK.cpIdx[race.prog % TRK.cpIdx.length] : -1;
      const tgt = ci >= 0 ? [TO.x + TRK.main.px[ci], TO.z + TRK.main.pz[ci]] : !race ? [RACE.ring.x, RACE.ring.z] : null;
      if (tgt) {
        let dx = (fpos.x - tgt[0]) * MS, dy = (fpos.z - tgt[1]) * MS;
        const L = Math.hypot(dx, dy), R = (C - 9) / mmZoom;
        if (race || L < R) {
          if (L > R) { dx *= R / L; dy *= R / L; }
          g.fillStyle = race ? "#ffd34d" : "#ffffff"; g.strokeStyle = "#15151c"; g.lineWidth = 1.5 / mmZoom;
          g.beginPath(); g.arc(dx, dy, 5 / mmZoom, 0, Math.PI * 2); g.fill(); g.stroke();
          if (!race) { g.fillStyle = "#15151c"; g.fillRect(dx - 2 / mmZoom, dy - 2 / mmZoom, 2 / mmZoom, 2 / mmZoom); g.fillRect(dx, dy, 2 / mmZoom, 2 / mmZoom); }
        }
      }
    }
    drawActMini(g, fpos.x, fpos.z, MS, mmZoom, (C - 9) / mmZoom);   // minigame starts (stage 22)
    drawCallMini(g, fpos.x, fpos.z, MS, mmZoom, (C - 9) / mmZoom);   // 35.4: your car on its way to you (call-car.js)
    g.restore();
    // friends online: always shown, pinned to the rim pointing their way when they're off the map (R25)
    drawPeerMarks(g, peerMarks(net.peers.values(), fpos, fhead, MS, mmZoom, C, actHides), W);
    // you-are-here arrow
    g.fillStyle = "#ffffff";
    g.strokeStyle = "rgba(0,0,0,0.6)"; g.lineWidth = 1.5;
    g.beginPath(); g.moveTo(C, C - 8); g.lineTo(C + 6, C + 6); g.lineTo(C, C + 3); g.lineTo(C - 6, C + 6);
    g.closePath(); g.fill(); g.stroke();
    if (!racing) drawWaypointTag(g, W);
  }
  set_zoneCheck(zoneCheck - (dt));
  if (zoneCheck <= 0) {
    set_zoneCheck(0.4);
    const zn = onTrackPos(fpos.x, fpos.z) ? "DRIFT DISTRICT RACEWAY" : NEWMAP ? (districtAt(fpos.x, fpos.z)?.name || "") : ZONE_NAMES[zoneAt(fpos.x, fpos.z)];
    if (zn !== zoneName && ui.zoneRef.current) {
      set_zoneName(zn);
      ui.zoneRef.current.textContent = zn;
      ui.zoneRef.current.style.opacity = "1";
      set_zoneHideAt(now + 2.8);
    }
  }
  if (ui.zoneRef.current && now > zoneHideAt) ui.zoneRef.current.style.opacity = "0";

  if (ui.speedRef.current)
    ui.speedRef.current.textContent = Math.round((onFoot && player.air ? Math.hypot(player.air.vx, player.air.vy, player.air.vz) : fvel.length()) * (ui.cfgRef.current.units === "mph" ? 2.23694 : 3.6));   // in the air: your full falling speed
  if (ui.raceDashRef.current) {
    const on = session.mode === "drive" && car.racing && car.rr;
    const el = ui.raceDashRef.current;
    el.style.display = on ? "block" : "none";
    if (on) {
      const R = car.rr, q = (k) => el.querySelector(`[data-k="${k}"]`);
      q("gear").textContent = R.shiftT > 0 ? "–" : String(R.gear);
      q("rpm").style.width = Math.round(R.rpm * 100) + "%";
      q("nos").style.width = Math.round(R.nitro * 100) + "%";
      q("nos").style.opacity = car.boosting ? "1" : "0.75";
      q("noskey").textContent = keyLabel((ui.cfgRef.current.binds || DEFAULT_BINDS).shift);
      q("nostitle").textContent = R.od > 0 ? `OVERDRIVE ${R.od.toFixed(1)}s` : "NITRO";
      q("nostitle").style.color = R.od > 0 ? "#d08bff" : "";
      q("nos").style.background = R.od > 0 ? "linear-gradient(90deg,#b04aff,#f0c8ff)" : "linear-gradient(90deg,#4aa8ff,#c8ecff)";
      if (R.od > 0) q("nos").style.width = "100%";
      if (car.raceSkin) { const W = car.raceSkin.userData.wheels; for (let k = 0; k < 4; k++) { const e = q("t" + k); if (!e) continue; e.style.display = k < W.length ? "inline-block" : "none"; if (W[k]) e.style.background = W[k].flat ? "#ff4f4f" : "#9fe870"; } }
    }
    const lk = ui.raceLockRef.current;
    if (lk) {
      if (on && raceLock && raceLock.v.raceSkin) {
        tyreWorld(raceLock.v, raceLock.k, _lkp); _lkp.project(camera);
        lk.style.display = _lkp.z < 1 ? "block" : "none";
        lk.style.left = ((_lkp.x * 0.5 + 0.5) * mount.clientWidth) + "px"; lk.style.top = ((-_lkp.y * 0.5 + 0.5) * mount.clientHeight) + "px";
      } else lk.style.display = "none";
    }
  }
  // context control hints (top-left), only rewritten when the situation changes
  if (ui.hintRef.current) {
    const hk = session.mode === "drive" ? (car.racing ? "r" : car.isHeli ? "h" : car.mods && car.mods.nitro ? "dn" : "d") : session.mode === "foot" ? (player.air && !player.air.jump ? (player.air.chute ? "c" : "a") : curW().melee ? "f" : "fg") : "x";
    const B = ui.cfgRef.current.binds || DEFAULT_BINDS;
    if (ui.hintRef.current.dataset.k !== hk || hintBinds !== B) {
      ui.hintRef.current.dataset.k = hk; set_hintBinds(B);
      const K = (k, t) => `<span style="white-space:nowrap"><span class="ddk">${k}</span>${t}</span>`;
      const L = (id) => keyLabel(B[id]);
      ui.hintRef.current.innerHTML =
        hk === "r" ? [K(L("jump"), "drift"), K(L("shift"), "nitro"), K("RMB", "aim tyres"), K("RMB+LMB", "shoot"), K(L("reset"), "reset"), K(L("quit"), "leave race")].join("")
        : hk === "h" ? [K(L("fwd") + "/" + L("back"), "fly"), K(L("left") + "/" + L("right"), "turn"), K(L("shift") + "+" + L("left") + "/" + L("right"), "sharp turn"), K(L("jump"), "up"), K(L("shift"), "down"), K("LMB", "fire"), K("TAB", "weapons"), K(L("enter"), "jump out")].join("")
        : hk === "d" || hk === "dn" ? [K(L("jump"), "drift"), hk === "dn" ? K(L("shift"), "nitro") : "", K("LMB", "mouse steer"), K(L("camera"), "camera"), K(L("lookback"), "look back"), K(L("enter"), "get out"), K(L("map"), "map")].join("")
        : hk === "fg" ? [K("LMB", ui.cfgRef.current.autoAim ? "fire (auto-aim)" : "fire"), K("RMB", "aim"), K(L("reset"), "reload"), K(L("jump"), "jump"), K(L("lookback"), "crouch"), K(L("shift") + "+" + L("lookback"), "prone"), K(L("wheel"), "weapons"), K(L("enter"), "get in"), K(L("map"), "map")].join("")
        : hk === "a" ? [K(L("shift"), "dive"), K(L("shift") + "+" + L("fwd"), "track"), K(L("back"), "slow"), K(L("left") + "/" + L("right"), "steer"), K(L("jump"), "parachute")].join("")
        : hk === "c" ? [K(L("fwd") + "/" + L("left") + "/" + L("right"), "steer"), K(L("jump"), "cut away")].join("")
        : hk === "f" ? [K(L("shift"), "sprint"), K("LMB", "combo"), K("RMB+LMB", "heavy"), K(L("attack"), "kick"), K("RMB", "block"), K(L("jump"), "jump"), K(L("shift") + "×2", "dash"), K(L("lookback"), "crouch"), K(L("wheel"), "weapons"), K(L("camera"), "camera"), K(L("map"), "map")].join("")
        : "";
    }
  }
  if (ui.starsRef.current) {
    const s = law.stars;
    const key = s + (law.seen ? "s" : "u");
    if (ui.starsRef.current.dataset.k !== key) {
      ui.starsRef.current.dataset.k = key;
      ui.starsRef.current.innerHTML = starsHtml(s);   // stage 18.3: drawn stars, hidden while you're clean
      ui.starsRef.current.style.animation = s > 0 && !law.seen ? "starBlink 0.7s steps(2) infinite" : "none";
    }
    ui.starsRef.current.style.opacity = s > 0 ? "1" : "0";
  }
  {
    const w = curW();
    const hG = heliGun() ? HELI_W[hw.sel] : null;
    const gunUp = !!hG || (!w.melee && overlayT <= 0 && ((session.mode === "foot" && airFire(player.air, w)) || (session.mode === "drive" && !car.isHeli)));   // 14.6 / 14.8: in the air, the guns you can fire there
    if (ui.crossRef.current) {
      const ch = ui.crossRef.current;
      let cx = mouse.x, cy = mouse.y, show = gunUp && mouse.in;
      if (pl.lock) {
        _scr.set(pl.lock.pos.x, pl.lock.pos.y + 1.15, pl.lock.pos.z).project(camera);
        cx = (_scr.x * 0.5 + 0.5) * mount.clientWidth; cy = (-_scr.y * 0.5 + 0.5) * mount.clientHeight; show = gunUp;
      }
      let col = pl.lock ? "#ff5a4a" : "rgba(255,255,255,0.85)", sc = 1 + pl.recoil * 0.8, fill = "transparent", st = "";
      const msl = hG ? hw.sel === 1 : !!w.rocket;   // missiles or rocket launcher: the ring is the lock window
      if (msl) {
        const win = (LOCK.win * mount.clientHeight) / 16;   // ring scale that matches the lock window (ring radius 16px)
        if (hw.cand) {   // the ring jumps onto the target: yellow while it locks (shrinking), red once locked
          _scr.set(hw.cand.pos.x, hw.cand.pos.y + hw.candY, hw.cand.pos.z).project(camera);
          cx = (_scr.x * 0.5 + 0.5) * mount.clientWidth; cy = (-_scr.y * 0.5 + 0.5) * mount.clientHeight;
          if (hw.lock) { col = "#ff3b30"; fill = "rgba(255,59,48,0.22)"; sc = 1; st = "lock"; }
          else { col = "#ffd60a"; sc = 1 + (win - 1) * Math.max(0, 1 - hw.lockT / LOCK.time); st = "acq"; }
        } else { col = "rgba(255,255,255,0.7)"; sc = win; st = "none"; }   // no target: the size of the window
      }
      ch.dataset.lock = st;
      ch.style.display = show && !scoped && !raceCam ? "block" : "none";
      ch.style.transform = `translate(${cx - 18}px, ${cy - 18}px) scale(${sc})`;
      ch.style.borderColor = col;
      ch.style.background = fill;
      if (ui.hitRef.current) {   // white X on a hit, a bigger red one when it takes them down (stage 14.3)
        const hs = ui.hitRef.current.style, kill = pl.hitKill > 0;
        hs.opacity = pl.hitMark > 0 ? "1" : "0";
        if (pl.hitKillShown !== kill) { pl.hitKillShown = kill; hs.transform = kill ? "scale(1.45)" : "scale(1)"; hs.filter = kill ? "none" : "grayscale(1) brightness(2.6)"; }
      }
    }
    mount.style.cursor = gunUp ? "none" : "default";
    if (ui.wIconRef.current && hG) {
      if (ui.wIconRef.current.dataset.k !== hG.id) {
        ui.wIconRef.current.dataset.k = hG.id;
        ui.wIconRef.current.innerHTML = weaponHtml(weaponIcon(hG.id), hG.name, "inf");
      }
      ui.wIconRef.current.style.display = ui.cfgRef.current.minimap && overlayT <= 0 ? "flex" : "none";
    } else if (ui.wIconRef.current) {
      const inv = pl.inv[w.id];
      const key = w.id + "|" + (w.melee ? "" : godOn() ? "inf" : pl.reloadT > 0 ? "R" : inv.mag + "/" + inv.res);
      if (ui.wIconRef.current.dataset.k !== key) {
        ui.wIconRef.current.dataset.k = key;
        ui.wIconRef.current.innerHTML = weaponHtml(weaponIcon(w.id), w.name, w.melee ? null : godOn() ? "inf" : { mag: inv.mag, res: inv.res, reloading: pl.reloadT > 0, fill: inv.mag / w.mag, lowMag: inv.mag <= Math.ceil(w.mag * 0.25) });
      }
      // stage 18.3: the weapon card shows on foot, or in a car with a gun up for drive-bys; fists in a car hide it
      const wOn = session.mode === "foot" || (session.mode === "drive" && !w.melee && !car.isHeli);
      ui.wIconRef.current.style.display = ui.cfgRef.current.minimap && wOn && overlayT <= 0 ? "flex" : "none";
      if (pl.reloadT > 0 && !w.melee) { const rl = ui.wIconRef.current.querySelector('[data-k="rl"]'); if (rl) rl.style.width = Math.round(100 * (1 - pl.reloadT / w.reload)) + "%"; }
    }
    if (ui.weapRef.current) {
      const inv = pl.inv[w.id];
      const txt = hG ? hG.name : w.melee ? w.name : godOn() ? `${w.name} · ∞` : pl.reloadT > 0 ? `${w.name} · RELOADING` : `${w.name}  ${inv.mag} / ${inv.res}`;
      if (ui.weapRef.current.dataset.t !== txt) { ui.weapRef.current.dataset.t = txt; ui.weapRef.current.textContent = txt; }
    }
    if (ui.hpRef.current) ui.hpRef.current.style.width = Math.max(0, Math.min(100, 100 * pl.hp / maxHP())) + "%";
    if (ui.godRef.current) ui.godRef.current.style.display = godOn() ? "block" : "none";
    if (ui.hpRef.current) ui.hpRef.current.style.background = pl.hp > .4 * maxHP() ? "linear-gradient(90deg,#3fbf5f,#7be08a)" : "linear-gradient(90deg,#c0342a,#ff6a5a)";
    if (ui.armRef.current) ui.armRef.current.style.width = pl.armor + "%";
    if (ui.stamRef.current) {
      ui.stamRef.current.style.width = (pl.stam * 100).toFixed(1) + "%";
      ui.stamRef.current.parentNode.style.opacity = pl.stam < 0.995 && session.mode === "foot" ? "1" : "0";
      ui.stamRef.current.style.background = pl.stamOut > 0 ? "#ff8a5c" : "linear-gradient(90deg,#e0a321,#ffe08a)";
    }
    if (ui.hurtRef.current) ui.hurtRef.current.style.opacity = Math.min(0.85, pl.flash * 0.7 + (pl.hp < .3 * maxHP() ? 0.25 + 0.15 * Math.sin(now * 5) : 0)).toFixed(2);
  }
  if (ui.nitroRef.current && ui.nitroWrapRef.current) {
    const show = session.mode !== "foot" && car.mods.nitro;
    ui.nitroWrapRef.current.style.opacity = show ? "1" : "0";
    if (show) ui.nitroRef.current.style.width = car.nitroFuel * 100 + "%";
  }
  if (ui.healthRef.current && ui.healthWrapRef.current) {
    const show = session.mode !== "foot";
    ui.healthWrapRef.current.style.opacity = show ? "1" : "0";
    if (show) {
      const hp = car.wreck ? 0 : car.health;
      ui.healthRef.current.style.width = hp + "%";
      ui.healthRef.current.style.background = hp > 55 ? "#7be08a" : hp > 25 ? "#f2c14e" : "#ff5a4a";
    }
  }
  if (ui.driftRef.current)
    ui.driftRef.current.style.opacity = drifting ? "1" : "0";
  if (ui.airRef.current)
    ui.airRef.current.style.opacity = car.airborne ? "1" : "0";
  if (ui.vignetteRef.current)
    ui.vignetteRef.current.style.opacity = (0.2 + 0.5 * speed01 * speed01 * (ui.cfgRef.current.speedFx ? 1 : 0)).toFixed(2);
  stepHudDom(dt, view);   // stage 18.3: gear, revs, vitals rows, key-cap prompts, minimap N (hud-dom.js)
  if (carSwap) { set_car(carSwap); set_carSwap(null); }
}
