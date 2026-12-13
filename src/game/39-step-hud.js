      /* --- HUD (direct DOM, no React re-render) --- */
      const mm = minimapRef.current;
      if (mm) {
        const g = mm.getContext("2d");
        const W = mm.width, C = W / 2;
        const zT = onFoot ? 1.7 : 1.35 - 0.55 * speed01;
        mmZoom += (zT - mmZoom) * Math.min(1, 2 * dt);
        g.clearRect(0, 0, W, W);
        g.save();
        g.beginPath(); g.arc(C, C, C - 2, 0, Math.PI * 2); g.clip();
        g.fillStyle = "#1b1a26"; g.fillRect(0, 0, W, W);
        g.translate(C, C);
        g.rotate(fhead);
        g.scale(mmZoom, mmZoom);
        if (TRK.bg && onTrackPos(fpos.x, fpos.z)) g.drawImage(TRK.bg, -(TRK.BGH - (fpos.x - TO.x)) * MS, -(TRK.BGH - (fpos.z - TO.z)) * MS);
        else g.drawImage(mmBg, -(HALF - fpos.x) * MS, -(HALF - fpos.z) * MS);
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
        // friends online: pink dots (pinned to the rim when they're off the map)
        for (const p of net.peers.values()) {
          if (!p.st) continue;
          const px = p.st.m === "d" && p.veh ? p.veh.pos.x : p.x, pz = p.st.m === "d" && p.veh ? p.veh.pos.z : p.z;
          let dx = (fpos.x - px) * MS, dy = (fpos.z - pz) * MS;
          const L = Math.hypot(dx, dy), R = C - 9;
          if (L > R) { dx *= R / L; dy *= R / L; }
          g.fillStyle = "#ff4fd8"; g.strokeStyle = "#ffffff"; g.lineWidth = 1.5;
          g.beginPath(); g.arc(dx, dy, 4.2, 0, Math.PI * 2); g.fill(); g.stroke();
        }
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
        g.restore();
        // you-are-here arrow
        g.fillStyle = "#ffffff";
        g.strokeStyle = "rgba(0,0,0,0.6)"; g.lineWidth = 1.5;
        g.beginPath(); g.moveTo(C, C - 8); g.lineTo(C + 6, C + 6); g.lineTo(C, C + 3); g.lineTo(C - 6, C + 6);
        g.closePath(); g.fill(); g.stroke();
      }
      zoneCheck -= dt;
      if (zoneCheck <= 0) {
        zoneCheck = 0.4;
        const zn = onTrackPos(fpos.x, fpos.z) ? "DRIFT DISTRICT RACEWAY" : ZONE_NAMES[zoneAt(fpos.x, fpos.z)];
        if (zn !== zoneName && zoneRef.current) {
          zoneName = zn;
          zoneRef.current.textContent = zn;
          zoneRef.current.style.opacity = "1";
          zoneHideAt = now + 2.8;
        }
      }
      if (zoneRef.current && now > zoneHideAt) zoneRef.current.style.opacity = "0";

      if (speedRef.current)
        speedRef.current.textContent = Math.round(fvel.length() * (cfgRef.current.units === "mph" ? 2.23694 : 3.6));
      if (raceDashRef.current) {
        const on = session.mode === "drive" && car.racing && car.rr;
        const el = raceDashRef.current;
        el.style.display = on ? "block" : "none";
        if (on) {
          const R = car.rr, q = (k) => el.querySelector(`[data-k="${k}"]`);
          q("gear").textContent = R.shiftT > 0 ? "–" : String(R.gear);
          q("rpm").style.width = Math.round(R.rpm * 100) + "%";
          q("nos").style.width = Math.round(R.nitro * 100) + "%";
          q("nos").style.opacity = car.boosting ? "1" : "0.75";
          q("noskey").textContent = keyLabel((cfgRef.current.binds || DEFAULT_BINDS).shift);
          q("nostitle").textContent = R.od > 0 ? `OVERDRIVE ${R.od.toFixed(1)}s` : "NITRO";
          q("nostitle").style.color = R.od > 0 ? "#d08bff" : "";
          q("nos").style.background = R.od > 0 ? "linear-gradient(90deg,#b04aff,#f0c8ff)" : "linear-gradient(90deg,#4aa8ff,#c8ecff)";
          if (R.od > 0) q("nos").style.width = "100%";
          if (car.raceSkin) car.raceSkin.userData.wheels.forEach((w, k) => { q("t" + k).style.background = w.flat ? "#ff4f4f" : "#9fe870"; });
        }
        const lk = raceLockRef.current;
        if (lk) {
          if (on && raceLock && raceLock.v.raceSkin) {
            tyreWorld(raceLock.v, raceLock.k, _lkp); _lkp.project(camera);
            lk.style.display = _lkp.z < 1 ? "block" : "none";
            lk.style.left = ((_lkp.x * 0.5 + 0.5) * mount.clientWidth) + "px"; lk.style.top = ((-_lkp.y * 0.5 + 0.5) * mount.clientHeight) + "px";
          } else lk.style.display = "none";
        }
      }
      // context control hints (top-left), only rewritten when the situation changes
      if (hintRef.current) {
        const hk = session.mode === "drive" ? (car.racing ? "r" : car.isHeli ? "h" : car.mods && car.mods.nitro ? "dn" : "d") : session.mode === "foot" ? (curW().melee ? "f" : "fg") : "x";
        const B = cfgRef.current.binds || DEFAULT_BINDS;
        if (hintRef.current.dataset.k !== hk || hintBinds !== B) {
          hintRef.current.dataset.k = hk; hintBinds = B;
          const K = (k, t) => `<span style="white-space:nowrap"><span class="ddk">${k}</span>${t}</span>`;
          const L = (id) => keyLabel(B[id]);
          hintRef.current.innerHTML =
            hk === "r" ? [K(L("jump"), "drift"), K(L("shift"), "nitro"), K("RMB", "aim tyres"), K("RMB+LMB", "shoot"), K(L("reset"), "reset"), K(L("quit"), "leave race")].join("")
            : hk === "h" ? [K(L("fwd") + "/" + L("back"), "fly"), K(L("left") + "/" + L("right"), "turn"), K(L("jump"), "up"), K(L("shift"), "down"), K("LMB", "fire"), K("TAB", "weapons"), K(L("enter"), "jump out")].join("")
            : hk === "d" || hk === "dn" ? [K(L("jump"), "drift"), hk === "dn" ? K(L("shift"), "nitro") : "", K("LMB", "mouse steer"), K(L("camera"), "camera"), K(L("lookback"), "look back"), K(L("enter"), "get out"), K(L("map"), "map")].join("")
            : hk === "fg" ? [K("LMB", cfgRef.current.autoAim ? "fire (auto-aim)" : "fire"), K("RMB", "aim"), K(L("reset"), "reload"), K(L("jump"), "jump"), K(L("wheel"), "weapons"), K(L("enter"), "get in"), K(L("map"), "map")].join("")
            : hk === "f" ? [K(L("shift"), "sprint"), K("LMB", "combo"), K("RMB", "block"), K(L("jump"), "jump"), K(L("shift") + "×2", "dash"), K(L("wheel"), "weapons"), K(L("camera"), "camera"), K(L("map"), "map")].join("")
            : "";
        }
      }
      if (starsRef.current) {
        const s = law.stars;
        const key = s + (law.seen ? "s" : "u");
        if (starsRef.current.dataset.k !== key) {
          starsRef.current.dataset.k = key;
          starsRef.current.textContent = "★".repeat(s) + "☆".repeat(5 - s);
          starsRef.current.style.animation = s > 0 && !law.seen ? "starBlink 0.7s steps(2) infinite" : "none";
        }
        starsRef.current.style.opacity = s > 0 ? "1" : "0.25";
      }
      {
        const w = curW();
        const hG = heliGun() ? HELI_W[hw.sel] : null;
        const gunUp = !!hG || (!w.melee && overlayT <= 0 && ((session.mode === "foot" && !player.air) || (session.mode === "drive" && !car.isHeli)));
        if (crossRef.current) {
          const ch = crossRef.current;
          let cx = mouse.x, cy = mouse.y, show = gunUp && mouse.in;
          if (pl.lock) {
            _scr.set(pl.lock.pos.x, pl.lock.pos.y + 1.15, pl.lock.pos.z).project(camera);
            cx = (_scr.x * 0.5 + 0.5) * mount.clientWidth; cy = (-_scr.y * 0.5 + 0.5) * mount.clientHeight; show = gunUp;
          }
          let col = pl.lock ? "#ff5a4a" : "rgba(255,255,255,0.85)";
          if (hG && hw.cand && hw.sel === 1) {   // missile lock: the ring jumps onto the target
            _scr.set(hw.cand.pos.x, hw.cand.pos.y + hw.candY, hw.cand.pos.z).project(camera);
            cx = (_scr.x * 0.5 + 0.5) * mount.clientWidth; cy = (-_scr.y * 0.5 + 0.5) * mount.clientHeight;
            col = hw.lock ? "#ff3b30" : "#ffb340";
          }
          ch.style.display = show && !scoped && !raceCam ? "block" : "none";
          ch.style.transform = `translate(${cx - 18}px, ${cy - 18}px) scale(${hG && hw.sel === 1 ? (hw.lock ? 1.25 : 1.6 - hw.lockT) : 1 + pl.recoil * 0.8})`;
          ch.style.borderColor = col;
          if (hitRef.current) { hitRef.current.style.opacity = pl.hitMark > 0 ? "1" : "0"; }
        }
        mount.style.cursor = gunUp ? "none" : "default";
        if (wIconRef.current && hG) {
          if (wIconRef.current.dataset.k !== hG.id) {
            wIconRef.current.dataset.k = hG.id;
            wIconRef.current.innerHTML = `<svg width="64" height="26" viewBox="0 0 64 26" style="flex-shrink:0">${weaponIcon(hG.id)}</svg>` +
              `<div style="text-align:right;line-height:1.1"><div style="font-size:10px;letter-spacing:1.5px;opacity:.75">${hG.name}</div>` +
              `<div style="font-family:ui-monospace,monospace;font-size:15px;font-weight:800;color:#fff">∞</div></div>`;
          }
          wIconRef.current.style.display = cfgRef.current.minimap ? "flex" : "none";
        } else if (wIconRef.current) {
          const inv = pl.inv[w.id];
          const key = w.id + "|" + (w.melee ? "" : pl.reloadT > 0 ? "R" : inv.mag + "/" + inv.res);
          if (wIconRef.current.dataset.k !== key) {
            wIconRef.current.dataset.k = key;
            wIconRef.current.innerHTML = `<svg width="64" height="26" viewBox="0 0 64 26" style="flex-shrink:0">${weaponIcon(w.id)}</svg>` +
              `<div style="text-align:right;line-height:1.1"><div style="font-size:10px;letter-spacing:1.5px;opacity:.75">${w.name}</div>` +
              (w.melee ? "" : `<div style="font-family:ui-monospace,monospace;font-size:15px;font-weight:800;color:${inv.mag ? "#fff" : "#ff6b5c"}">${pl.reloadT > 0 ? "RELOAD" : inv.mag + '<span style="opacity:.5;font-size:12px"> / ' + inv.res + "</span>"}</div>`) + `</div>`;
          }
          wIconRef.current.style.display = cfgRef.current.minimap ? "flex" : "none";
        }
        if (weapRef.current) {
          const inv = pl.inv[w.id];
          const txt = hG ? hG.name : w.melee ? w.name : pl.reloadT > 0 ? `${w.name} · RELOADING` : `${w.name}  ${inv.mag} / ${inv.res}`;
          if (weapRef.current.dataset.t !== txt) { weapRef.current.dataset.t = txt; weapRef.current.textContent = txt; }
        }
        if (hpRef.current) hpRef.current.style.width = Math.max(0, pl.hp) + "%";
        if (godRef.current) godRef.current.style.display = godOn() ? "block" : "none";
        if (hpRef.current) hpRef.current.style.background = pl.hp > 40 ? "linear-gradient(90deg,#3fbf5f,#7be08a)" : "linear-gradient(90deg,#c0342a,#ff6a5a)";
        if (armRef.current) armRef.current.style.width = pl.armor + "%";
        if (stamRef.current) {
          stamRef.current.style.width = (pl.stam * 100).toFixed(1) + "%";
          stamRef.current.parentNode.style.opacity = pl.stam < 0.995 && session.mode === "foot" ? "1" : "0";
          stamRef.current.style.background = pl.stamOut > 0 ? "#ff8a5c" : "linear-gradient(90deg,#e0a321,#ffe08a)";
        }
        if (hurtRef.current) hurtRef.current.style.opacity = Math.min(0.85, pl.flash * 0.7 + (pl.hp < 30 ? 0.25 + 0.15 * Math.sin(now * 5) : 0)).toFixed(2);
      }
      if (nitroRef.current && nitroWrapRef.current) {
        const show = session.mode !== "foot" && car.mods.nitro;
        nitroWrapRef.current.style.opacity = show ? "1" : "0";
        if (show) nitroRef.current.style.width = car.nitroFuel * 100 + "%";
      }
      if (healthRef.current && healthWrapRef.current) {
        const show = session.mode !== "foot";
        healthWrapRef.current.style.opacity = show ? "1" : "0";
        if (show) {
          const hp = car.wreck ? 0 : car.health;
          healthRef.current.style.width = hp + "%";
          healthRef.current.style.background = hp > 55 ? "#7be08a" : hp > 25 ? "#f2c14e" : "#ff5a4a";
        }
      }
      if (driftRef.current)
        driftRef.current.style.opacity = drifting ? "1" : "0";
      if (airRef.current)
        airRef.current.style.opacity = car.airborne ? "1" : "0";
      if (vignetteRef.current)
        vignetteRef.current.style.opacity = (0.2 + 0.5 * speed01 * speed01 * (cfgRef.current.speedFx ? 1 : 0)).toFixed(2);
      if (carSwap) { car = carSwap; carSwap = null; }
    }

