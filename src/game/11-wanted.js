    /* =====================================================================
       WANTED LEVEL — crimes seen by cops (or reported by witnesses) earn
       stars. Break line of sight long enough and the heat dies down.
       ===================================================================== */
    const law = { stars: 0, lastSeen: -99, seen: false, cd: {}, reports: [], spawnT: 0, sprayCD: 0, heat: 0 };
    // crimes build HEAT; stars only come once enough of it piles up (it cools off when you behave)
    const HEAT = { jack: 24, hitped: 28, crash: 6, shots: 22, ramcop: 40, copkill: 90, copcar: 65 };
    const STAR_HEAT = [0, 30, 90, 180, 300, 450];
    function heatStars(h) { let s = 0; for (let k = 1; k < STAR_HEAT.length; k++) if (h >= STAR_HEAT[k]) s = k; return s; }
    function addHeat(h) {
      law.heat += h;
      const want = heatStars(law.heat);
      if (want > law.stars) addStars(want - law.stars);
    }
    const STAR_COPS = [0, 1, 2, 2, 3, 4];
    function copsWatching(r) {
      for (const v of vehicles)
        if (v.kind === "police" && v.ai && v.ai.active && !v.wreck &&
          v.pos.distanceTo(focusPos) < r && hasLOS(v.pos, focusPos)) return true;
      for (const p of peds) if (p.cop && p.state === "cop" && p.pos.distanceTo(focusPos) < r * 0.6) return true;
      return false;
    }
    function addStars(k, why) {
      const before = law.stars;
      law.stars = Math.min(5, law.stars + k);
      law.heat = Math.max(law.heat, STAR_HEAT[law.stars]);
      law.lastSeen = simNow;
      if (law.stars > before) flash("WANTED", "#ff6b5c", 1.6);
      if (before === 0 && law.stars > 0) law.spawnT = 0;   // the first unit rolls out straight away
    }
    function crime(kind, seenByCop) {
      if (overlayT > 0) return;
      if (race && (race.phase === "count" || race.phase === "run")) return;   // street race: the police look the other way
      if (law.cd[kind] && simNow - law.cd[kind] < 3) return;   // one incident, one charge
      law.cd[kind] = simNow;
      const watched = seenByCop || copsWatching(110);
      let h = HEAT[kind] || 20;
      if (kind === "shots" && watched) h *= 2.5;                 // firing in front of the police
      if (kind === "ramcop" && watched) h *= 1.5;
      if (watched || law.stars > 0) addHeat(h);
      else if (kind !== "crash") law.reports.push({ t: simNow + rr2(2, 4), h: h * 0.9 });   // a witness calls it in (if anyone saw)
    }
    // line of sight: does the segment cross any building-sized collider?
    function hasLOS(a, b) {
      const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
      const n = Math.ceil(L / 4);
      for (let k = 1; k < n; k++) {
        const x = a.x + (dx * k) / n, z = a.z + (dz * k) / n;
        for (const c of nearColliders(x, z, 0.5))
          if (c.x1 - c.x0 > 2.5 && c.z1 - c.z0 > 2.5 && x > c.x0 && x < c.x1 && z > c.z0 && z < c.z1) return false;
      }
      return true;
    }

