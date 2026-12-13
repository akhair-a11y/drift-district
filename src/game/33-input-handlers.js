    const onKeyDown = (ev) => {
      if (menuCtl.current.isOpen && ev.key && ev.key.length === 1 && !(ev.target && (ev.target.tagName === "INPUT" || ev.target.tagName === "TEXTAREA"))) {
        cheatBuf = (cheatBuf + ev.key.toLowerCase()).slice(-6);
        if (cheatBuf === "iamgod") { cheatBuf = ""; god = !god; }
        if (cheatBuf.endsWith("buzzer")) { cheatBuf = ""; buzzer(); }
      }
      const e = remapEv(ev);
      if (!e) return;
      if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;   // typing a name / code
      if (!startedFlag) { startedFlag = true; setStarted(true); }
      if (styleOpen) { if (e.code === "Escape" || e.code === "KeyE") { e.preventDefault(); closeStyle(); } return; }
      if (e.code === "F2" && !menuCtl.current.isOpen) { e.preventDefault(); if (!e.repeat) toggleFreeCam(); return; }
      if (freeCam.on && e.code !== "Escape" && e.code !== "KeyP") { freeCam.keys[e.code] = true; e.preventDefault(); return; }
      if (mapOpen && (e.code === "Escape" || e.code === "KeyM")) { if (!e.repeat) toggleMap(false); e.preventDefault(); return; }
      if (mapOpen) return;
      if (e.code === "Escape" || e.code === "KeyP") {
        if (e.repeat) return;
        if (menuCtl.current.isOpen) menuCtl.current.close();
        else if (garageApi.current && session.mode === "garage") garageApi.current.close();
        else menuCtl.current.open();
        e.preventDefault();
        return;
      }
      if (menuCtl.current.isOpen) return;
      switch (e.code) {
        case "KeyW": case "ArrowUp": keys.f = true; break;
        case "KeyS": case "ArrowDown": keys.b = true; break;
        case "KeyA": case "ArrowLeft": keys.l = true; break;
        case "KeyD": case "ArrowRight": keys.r = true; break;
        case "Space": keys.hb = true; break;
        case "KeyC": lookBack = true; break;
        case "KeyV":
          if (!e.repeat) {
            camDist = (camDist + 1) % 4;
            modeIdx = camDist === 3 ? 1 : 0;
            blendStart = performance.now() / 1000;
            setMode(camDist);
          }
          break;
        case "BracketLeft": if (scoped) scopeFov = Math.max(5, scopeFov / 1.2); break;
        case "BracketRight": if (scoped) scopeFov = Math.min(35, scopeFov * 1.2); break;
        case "KeyE":
          if (!e.repeat && riding) { endRide(false); break; }
          if (!e.repeat && session.mode === "foot") { const fr = friendRideNear(); if (fr) { askRide(fr); break; } }
          if (!e.repeat && nearStyleRing()) { openStyle(); break; }
          if (!e.repeat) {
            if (session.mode === "foot") {
              const v = nearestVehicle(2.8);
              const t = v ? null : nearestTraffic(2.6);
              if (v) startEnter(v);
              else if (t) startJack(t);
            } else if (session.mode === "drive" && car.racing) flash("BACKSPACE (OR THE MENU) LEAVES THE RACE", "#ffd38a", 1.6);
            else if (session.mode === "drive" && overlayT <= 0 && car.isHeli && car.pos.y - landHeightAt(car.pos.x, car.pos.z, car.pos.y) > 2.5) heliBail();
            else if (session.mode === "drive" && overlayT <= 0 && car.vel.length() < (car.health <= 0 ? 14 : 3.5)) startExit();
            else if (session.mode === "drive" && overlayT <= 0 && !car.isHeli) jumpOut();
          }
          break;
        case "KeyT": if (!e.repeat) { timeFast = true; netEvent("fast", { v: true }); } break;
        case "KeyF": keys.atk = true; break;
        case "KeyQ": if (!e.repeat) cycleWeapon(); break;
        case "Tab": if (!e.repeat) openWheel(); e.preventDefault(); break;
        case "Digit1": case "Digit2": case "Digit3": case "Digit4": case "Digit5": case "Digit6": case "Digit7": case "Digit8": case "Digit9":
          if (wheelOpen) closeWheel(+e.code.slice(5) - 1); else selectWeapon(+e.code.slice(5) - 1);
          break;
        case "ShiftLeft": case "ShiftRight":
          if (!e.repeat) { const tn = performance.now() / 1000; if (tn - lastShiftT < 0.3 && session.mode === "foot") pl.dashReq = true; lastShiftT = tn; }
          keys.nitro = true; break;
        case "KeyY": if (!e.repeat) { if (isGuest()) netEvent("rain", { v: !rainOn }); else rainOn = !rainOn; } break;
        case "KeyG": if (!e.repeat) toggleGraphics(); break;
        case "KeyR": if (!e.repeat) { if (session.mode === "drive" && car.racing) raceResetCar(); else reloadGun(); } break;
        case "Enter": if (!e.repeat) raceKey("race"); break;
        case "Backspace": if (!e.repeat) raceKey("quit"); e.preventDefault(); break;
        case "KeyM": if (!e.repeat) toggleMap(); break;
        default: return;
      }
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(e.code))
        e.preventDefault();
    };
    const onKeyUp = (ev) => {
      const e = remapEv(ev);
      if (!e) return;
      if (freeCam.on) freeCam.keys[e.code] = false;
      switch (e.code) {
        case "KeyC": lookBack = false; break;
        case "KeyW": case "ArrowUp": keys.f = false; break;
        case "KeyS": case "ArrowDown": keys.b = false; break;
        case "KeyA": case "ArrowLeft": keys.l = false; break;
        case "KeyD": case "ArrowRight": keys.r = false; break;
        case "Space": keys.hb = false; break;
        case "KeyT": timeFast = false; netEvent("fast", { v: false }); break;
        case "Tab": closeWheel(); break;
        case "KeyF": keys.atk = false; break;
        case "ShiftLeft": case "ShiftRight": keys.nitro = false; break;
        default: break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    // mouse: aim with the cursor, LMB fire / punch, RMB lock-on + over-the-shoulder
    const onMouseMove = (e) => {
      if (mouseLocked) {   // captured mouse: movement turns the camera, the crosshair stays centred
        mouse.x = mount.clientWidth / 2; mouse.y = mount.clientHeight * 0.44; mouse.in = true;
        if (wheelOpen) {   // steering the weapon wheel without a cursor
          wheelVec.x = wheelVec.x * 0.8 + e.movementX; wheelVec.y = wheelVec.y * 0.8 + e.movementY;   // follows where you're pushing now
          const L = Math.hypot(wheelVec.x, wheelVec.y);
          if (L > 90) { wheelVec.x *= 90 / L; wheelVec.y *= 90 / L; }
          if (L > 14) {
            let a = Math.atan2(wheelVec.x, -wheelVec.y); if (a < 0) a += Math.PI * 2;
            const n = wheelHeli ? HELI_W.length : WEAPONS.length;
            const i = Math.round(a / ((Math.PI * 2) / n)) % n;
            if ((wheelHeli || pl.inv[WEAPONS[i].id].owned) && wheelSel.current !== i) { wheelSel.current = i; setWheel((w) => (w ? { ...w, hi: i } : w)); }
          }
          return;
        }
        if (!cfgRef.current.mouseCam || menuOpenRef.current) return;
        const C = cfgRef.current, inv = C.invertY ? -1 : 1;
        const aiming = session.mode === "foot" && mouse.r && !curW().melee;
        const k = 0.0023 * C.sens * (scoped ? (scopeFov / 55) * (C.aimSens ?? 0.72) / 0.72 : aiming ? (C.aimSens ?? 0.72) : session.mode === "drive" ? (C.carSens ?? 1) : 1);
        if (freeCam.on) {
          freeCam.yaw -= e.movementX * k; freeCam.pitch = THREE.MathUtils.clamp(freeCam.pitch + e.movementY * k * inv, -1.5, 1.5);
          return;
        }
        if (session.mode === "drive" && !mouse.r && ((C.driveMouse === "vehicle") !== (!!mouse.l && !heliGun()))) {   // mouse steering
          mouseSteer = THREE.MathUtils.clamp(mouseSteer + e.movementX * k * 1.6 * (C.steerSens ?? 1), -1, 1);
          if (car.isHeli) mousePitchIn = THREE.MathUtils.clamp(mousePitchIn + e.movementY * k * 1.4 * inv, -1, 1);
          lastSteerT = performance.now() / 1000;
          return;
        }
        if (session.mode === "foot") camYaw -= e.movementX * k;
        else carCamOff -= e.movementX * k;
        const fp = camDist === 3 || scoped || aiming;
        camPitch = THREE.MathUtils.clamp(camPitch + e.movementY * k * 0.8 * inv, fp ? -1.35 : -1.0, fp ? 1.35 : 1.3);
        lastMouseLook = performance.now() / 1000;
        return;
      }
      if (freeCam.on && (e.buttons & 1)) {   // no captured mouse: drag with the left button to look around
        const k = 0.003 * cfgRef.current.sens;
        freeCam.yaw -= e.movementX * k; freeCam.pitch = THREE.MathUtils.clamp(freeCam.pitch + e.movementY * k, -1.5, 1.5);
        return;
      }
      const r = mount.getBoundingClientRect();
      mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.in = true;
    };
    const wheelClick = () => { if (wheelOpen) { closeWheel(wheelSel.current); return true; } return false; };
    const onLockChange = () => {
      const was = mouseLocked;
      mouseLocked = document.pointerLockElement === mount;
      if (was && !mouseLocked) {
        mouse.l = false; mouse.r = false;
        if (!unlockQuiet && !menuOpenRef.current && !wheelOpen && !mapOpen) menuCtl.current.open();   // Esc while playing = pause menu
      }
      unlockQuiet = false;
    };
    document.addEventListener("pointerlockchange", onLockChange);

    const onMouseDown = (e) => {
      if (!startedFlag) { startedFlag = true; setStarted(true); }
      if (menuOpenRef.current) return;
      if (wheelClick()) return;   // weapon wheel open: a click picks the highlighted weapon
      if (cfgRef.current.mouseCam && !mouseLocked && mount.requestPointerLock) { try { mount.requestPointerLock(); } catch (er) { /* not allowed here */ } }
      if (freeCam.on) return;   // free camera: the mouse only looks
      if (e.button === 0) mouse.l = true;
      if (e.button === 2) mouse.r = true;
    };
    const onMouseUp = (e) => { if (e.button === 0) mouse.l = false; if (e.button === 2) mouse.r = false; };
    const onMouseLeave = () => { if (mouseLocked) return; mouse.in = false; mouse.l = false; mouse.r = false; };
    const onCtx = (e) => e.preventDefault();
    const onWheel = (e) => {   // scroll: weapon / scope zoom / free-cam height
      if (menuOpenRef.current || wheelOpen) return;
      e.preventDefault();
      if (freeCam.on) { freeCam.pos.y = Math.max(0.3, freeCam.pos.y - e.deltaY * 0.01); return; }
      if (scoped) { scopeFov = THREE.MathUtils.clamp(scopeFov * (e.deltaY > 0 ? 1.15 : 1 / 1.15), 5, 35); return; }
      cycleWeapon(e.deltaY > 0 ? 1 : -1);
    };
    mount.addEventListener("wheel", onWheel, { passive: false });
    mount.addEventListener("mousemove", onMouseMove);
    mount.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mouseup", onMouseUp);
    mount.addEventListener("mouseleave", onMouseLeave);
    mount.addEventListener("contextmenu", onCtx);

