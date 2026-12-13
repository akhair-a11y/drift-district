    setUltra(gfx.ultra);

    // what the pause menu can read and change
    gameApi.current = {
      state: () => ({ tod, rain: rainOn, ultraOk: gfx.supported, guest: isGuest(), inRace: !!race && race.phase !== "left", ...wheelState() }),
      leaveRace: () => { if (race && race.phase === "lobby") { race = null; raceHud(""); flash("YOU LEFT THE RACE", "#ffd38a", 1.6); } else raceLeave("YOU LEFT THE RACE"); },
      setTod: (h) => { tod = h; envBakeT = 0; updateEnvironment(0); netEvent("tod", { v: h }); },
      setRain: (on) => { rainOn = on; wet = on ? 1 : 0; envBakeT = 0; updateEnvironment(0); netEvent("rain", { v: on }); },
      netJoin: (room, name) => netJoin(room, name),
      closeMap: () => toggleMap(false),
      respawn: () => { if (race) raceLeave(); if (player.air) { player.air = null; myChute.visible = false; } overlayT = 0; respawnPlayer(); flash("RESPAWNED · WANTED LEVEL CLEARED", "#9fe8ff", 2); },
      netLeave: () => netLeave(false),
      resetCar: () => resetCar(),
      releaseInputs: () => { for (const k in keys) keys[k] = false; mouse.l = mouse.r = false; if (timeFast) netEvent("fast", { v: false }); timeFast = false; if (wheelOpen) closeWheel(); },
      selectWeapon: (i) => selectWeapon(i),
      unlockMouse: () => { if (mouseLocked) { unlockQuiet = true; document.exitPointerLock(); } },
      closeWheel: (i) => closeWheel(i),
    };
    if (!gfx.supported) setCfg((c) => ({ ...c, quality: "classic" }));
    // test builds only (TEST_HOOKS=1 npm run build): lets automated tests inspect the game
    if (typeof __TEST_HOOKS__ !== "undefined" && __TEST_HOOKS__) {
      window.__dd = { net, traffic, getTod: () => tod, getRain: () => rainOn, player, car: () => car, session, isGuest,
        law, peds, vehicles, remoteTargets, remoteVehs, hitPed, plHP: () => Math.round(pl.hp), plArmor: () => Math.round(pl.armor), setStars: (n) => { law.stars = n; law.heat = STAR_HEAT[n]; law.lastSeen = simNow; }, race: () => race, raceDef: () => RACE, trk: () => TRK, to: () => TO,
        raceShot: (v, pt) => raceShot(v, pt), tyreWorld: (v, k, o) => tyreWorld(v, k, o), riding: () => riding };
    }

