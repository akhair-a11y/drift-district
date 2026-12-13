      /* --- world simulation: traffic, pedestrians, police, signals --- */
      updateTraffic(dt, now);
      updatePeds(dt, now);
      updateLaw(dt);
      updateServices(dt);
      updateGarage(dt);
      updateCombat(dt);
      updateRockets(dt);
      updateChute(dt);
      updateHelipads(dt);
      updateParked(dt);
      netTick(dt, now);
      if (riding && session.mode === "foot") {   // re-seat after their car moved this frame (no lag behind it)
        updateRide(0);
        if (riding) { player.rig.g.position.copy(player.pos); player.rig.g.rotation.set(0, player.heading, 0, "YXZ"); }
      }
      raceUpdate(dt);
      // a hard knock throws you off your bike
      for (const v of vehicles) {
        if (!v.bail) continue;
        v.bail = false;
        if (v === car && session.mode === "drive") bailOff(v);
        else if (v.isBike && !(v === car && session.mode !== "foot")) v.fallen = true;
      }
      // get hit by anything moving fast while on foot and you go down
      if (session.mode === "foot" && player.down <= 0 && !riding)
        for (const v of vehicles) {
          if (v.vel.length() < 5 || Math.abs(v.pos.y - player.pos.y) > 1.5 || player.pos.y > v.pos.y + (v.isHeli || v.isBike ? 9 : vehTop(v)) - 0.45) continue;
          if (boxDist(player.pos.x, player.pos.z, v.pos.x, v.pos.z, v.heading, v.halfW, v.halfL) < 0.35)
            knockPlayer(v.vel.x, v.vel.z, v.vel.length());
        }
      if (session.mode === "foot" && !riding)      // traffic shoves the player out of its way
        for (const t of traffic) {
          if (t.mode === "off") continue;
          const dx = player.pos.x - t.pos.x, dz = player.pos.z - t.pos.z;
          if (Math.abs(dx) > 7 || Math.abs(dz) > 7) continue;
          if (player.pos.y > tTop(t) - 0.45 && !t.type.bike) continue;   // on the roof (or clearing it)
          const c = Math.cos(t.heading), s = Math.sin(t.heading);
          let lx = dx * c - dz * s, lz = dx * s + dz * c;
          const hw = t.type.body[0] / 2 + 0.35, hl = t.type.body[2] / 2 + 0.35;
          if (Math.abs(lx) < hw && Math.abs(lz) < hl) {
            if (t.speed > 5) { knockPlayer(t.vel.x, t.vel.z, t.speed); if (isGuest()) netEvent("stun", { i: t.idx }); else t.stunT = 3.5; }
            if (hw - Math.abs(lx) < hl - Math.abs(lz)) lx = Math.sign(lx || 1) * hw;
            else lz = Math.sign(lz || 1) * hl;
            player.pos.x = t.pos.x + lx * c + lz * s;
            player.pos.z = t.pos.z - lx * s + lz * c;
          }
        }
      // stolen cars you've left far behind go back into the traffic pool
      for (const v of vehicles.slice())
        if (v.kind === "jacked" && !v.stored && (v !== car || session.mode === "foot") &&
          Math.hypot(v.pos.x - focusPos.x, v.pos.z - focusPos.z) > 230) returnToTraffic(v);
      renderTraffic(dt);
      renderPeds(dt);
      updateSignals(now);
      if (beacon) beacon.visible = Math.sin(now * 3.2) > 0.2;

