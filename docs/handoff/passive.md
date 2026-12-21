# Online 40.2: passive mode and griefing rules (A-passive, a/online-40-2)

Plan: PLAN.md "Keeping a shared world fair". Gate: `npm run check:fairness` (`scripts/check-fairness.mjs`).

## What players see
- **MENU → ONLINE → PASSIVE MODE** (in a room or the shared world; `src/ui/OnlinePanel.jsx` `PassiveRow`): one button,
  `PASSIVE · OFF` / `PASSIVE · ON`, with a line under it. While a switch isn't allowed the button is greyed and the
  line says why ("You can switch passive mode again in 1:42.", "Not during a raid.", "Not within 5 minutes of a raid
  (3:10 left)."). Switching shows `PASSIVE MODE ON · NO PVP, NO JOBS` / `PASSIVE MODE OFF`. No key: the free keys
  live in `33-input-handlers.js` (held by another lane), and a menu toggle is harder to hit by accident.
- **Guests**: no passive mode (the row says "Sign in to use passive mode."). Nothing on the server could hold their
  cooldown, and guest play stays exactly as before (nothing is gated for them; a guest can still be hurt by and hurt
  anyone who isn't passive, as before; a signed-in passive player is safe from guests too).
- **Other players** see a passive player's name tag pale ghost blue and faded (`passive-pvp.js` `tintTags`).

## Rules
- Cooldown: one switch every 2 minutes, either way (`PASSIVE.cooldownMs`). Asking for what you already have is free.
- While passive, in free roam: no damage either way between you and any other player. Shots, punches, knives, axes,
  grenades, rockets and blasts, and hits on each other's cars do nothing; bullets pass through a passive player
  (and through you, for them) and lock-on skips them. Police, NPCs and traffic are unchanged.
- No jobs: the mission engine refuses to start one (`missions/engine.js` `blocked`), the server refuses
  `/api/mission/start` and accepting an invite (declining still works).
- **Minigames are opt-in fights, so passive doesn't apply inside them** (deathmatch, royale, PvR, wrestling and every
  other activity): while one runs for you (`actBusy()`), your state doesn't say passive and the gates are open; when
  it ends you're passive again. Joining one is your choice, like turning passive off.
- Raids (39.3, not built yet): can't switch on during a raid or within 5 minutes of one; a raid switches passive off.
- Griefing: a player kill pays only the dropped cash bag (33.5); a repeat kill of the same player by the same killer
  within 5 minutes of the killer's last kill of them drops nothing (every kill counts, so killing someone every 4
  minutes drops one bag, then nothing); a death with a passive victim or a passive named killer drops nothing.
- Offline players' cars: a friend's car exists in your world only as part of their live state (`31-online-sync.js`
  builds `p.veh` from it), so it leaves with them (`23-online.js removePeer`). On the server the car goes home on
  sign-out (`owned-cars.js beforeSignOut`, the closing-tab beacon) or after 3 minutes with no ping (35.3 `settle`).
  No route shows another player's out car. `check:fairness` checks both sides.

## Server (`worker/passive.js`, migration 16 in `worker/db.js`)
- `passive_mode (user_id, on_now, changed, raid, raid_at)`, `pvp_kills (victim, killer, at)` (rows kept an hour).
- `Passive`: `status(uid)`, `set(uid, on)`, `isOn(uid)`, `raid(uid, "start" | "end")` (39.3's hook), `killed(victim,
  killerName)` (records the kill; true when it may drop a bag), `handle(b, u)`.
- `worker/world.js`: `this.passive`; `/api/passive { token, on? } -> { ok, on, wait, raid, raidWait }` (429 cooldown,
  409 raid, 401 signed out); the mission routes refuse start / accept while passive (403, `passive: true`).
- `worker/losses.js`: `setFair(passive)`; `cashLoss` asks `killed()` for a death with a killer named (also when
  there's no Cash to lose, so it counts), and answers `noBag: true` when it said no.

## Game
- `src/game/passive.js`: state, server calls and the menu snapshot. Imports only `account.js` so the menu can load it.
  `passiveOn()`, `passiveEff()` (on and no minigame running), `setPassive(on)`, `togglePassive()`, `refreshPassive()`
  (on sign-in), `resetPassive()` (sign-out), `passiveWhy(on)`, `passiveUi()`, `onPassive(fn)`, `passiveRaid(phase)`
  (39.3's client hook), `configurePassive({ fetch, now })` (checks), `bindPassive({ busy, flash })`.
- `src/game/passive-pvp.js`: `passiveBlocks(peerId)` (either of us passive, online), `peerPassive(peer)` (their state's
  `ps: 1`), `passiveNet(m)` (adds `ps` to my state), `tintTags()`. Binds `actBusy` and `flash` into `passive.js`.
- Gates (HEADS-UP, shared files): `23-online.js` `netDirect` drops `pvp` / `carhit` to or from a blocked peer, the
  `pvp` and `carhit` handlers ignore them (and don't stamp `hitMeT`, so no kill credit), a friend's explosions
  (`chain-boom.js peerBooms(bm, safe)`) show but don't hurt, `sendState` calls `passiveNet`;
  `18-combat-core.js` `ghostPeer(p)`: `hitPed`, `rayHit` (passes through), `targetables` / `findAuto` (no lock-on);
  `19-melee-npc.js meleeHit`.

## Not done / limits
- **Being run over by a friend's car** still knocks you down and hurts: `31-online-sync.js remoteVehContact` calls
  `hitByVehicle` for every remote car, and that file is held by A-diet. Follow-up (one line, for its owner): add
  `&& !(v.peerCar && passiveBlocks(v.peerId))` to the `hitByVehicle` condition. Car-to-car bumps still push both cars
  and dent your own (as hitting a wall would); your hits on their car do nothing.
- The browser decides damage, as for every fight in the game: a modified browser could ignore passive. The server
  holds what it can: the cooldown, missions, the bag rules.
- 39.3 must call `Passive.raid(uid, "start" | "end")` for the raider and the owner, and `passiveRaid()` in their games.
