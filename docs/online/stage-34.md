# Stage 34: Homes (5 parts)

Goal (PLAN.md, "Houses and properties"): the starter motel, 6 private apartments and 11 one-owner guarded houses
(6 houses, 3 villas, 2 mansions), buyable now and raidable from stage 39. Runs in parallel with stage 35. Folds in
the home half of co-op item R74. Stage gate: `check:homes`.

## 34.1 Property catalogue, places and buy/sell
- Depends on: 33.1.
- Files: `src/game/property-data.js` (every property: id, kind, tier, price, garage and locker slots, vault cap, door
  position), `worker/property.js`, `worker/db.js` (tables `properties`, `owned_properties`), `scripts/check-homes.mjs`.
  Door and sign positions on the map: ask the city lane owner on the board before touching world files.
- Build: buy at list price (Bank first), sell back, motel free for everyone. A player holds at most 2 guarded houses;
  a guarded house has one owner (first come first served) whose name shows on the map and door.
- Checks: `check:homes` (server part: buy, sell, second buyer of an owned guarded house refused, 3rd guarded house
  refused, not enough money refused).

## 34.2 Private interior copies

Branch preparation uses an injected admission service until the property API is live. The membership stub exists only in check-homes. No door is enabled in the city.
- Depends on: 34.1. Beside: 34.3.
- Files: `src/game/home-interior.js` (one template per tier on `interior-kit.js` / `interiors.js`, furniture swaps),
  `scripts/check-homes.mjs`.
- Build: rooms after Abdallah's references (`docs/refs/online-ui/1-*.png`; PLAN.md "UI and interiors"): a bedroom with
  bed, wardrobe, desk and chair, armchair, rug, plants and big windows, simple and uncluttered. The door of a safe home
  takes you into your own copy; ten owners of one apartment each see only their own.
  The owner can invite friends in. Inside, PvP is off and police can't follow.
- Checks: two players own the same apartment and each sees only their own interior; PvP off and police blocked inside.

- Built (folded in by A-merge3, a/batch-online-3): `src/game/home-interior.js` (five private room templates, admission rules against a mock), gate `check:homes`. Hidden: no game import yet. Notes `docs/handoff/home-interior.md`.
- Wired (A-mountaudit, `a/mount-audit`, Dec 22; gate `check:mounts`, notes `docs/handoff/mount-audit.md`): the motel room and the apartments: `src/game/safe-homes.js` builds your private copy (`buildHome`) high above its door the first time you go in.

## 34.3 Inside a home: bed, wardrobe, laptop, vault, garage door
- Depends on: 34.2, 33.3 (vault API).
- Files: `src/game/home-actions.js`, `src/ui/LaptopMenu.jsx`, the garage interior (one per tier, same kit).
- Build: bed (set spawn point and save), wardrobe (saved look), laptop (jobs placeholder for 37, garage list for 35,
  security for 39), vault (per-tier cap, owner only), door to the garage.
- Checks: spawn at home after a long absence (with 32.3); vault cap; only the owner opens the vault.

- Built (folded in by A-merge3, a/batch-online-3): `src/game/home-actions.js` (bed, wardrobe, laptop, vault, garage door; per-tier garages) and `src/ui/LaptopMenu.jsx`, gate `check:homeactions`. Hidden: not mounted; the server routes it calls (spawn, vault) aren't built. Notes `docs/handoff/home-actions.md`.
- Wired (A-mountaudit, `a/mount-audit`, Dec 22; gate `check:mounts`, notes `docs/handoff/mount-audit.md`): safe homes (motel, apartments): an entrance beside each door ("E — GO INSIDE · MOTEL ROOM" / "E — APARTMENTS": the building list, Buy asks twice through `/api/home/buy`); inside, E at the bed (your spawn after a long break, resume.js `homeSpawn`), the wardrobe (look studio), the laptop (`LaptopMenu.jsx` in `src/ui/SafeHomeHud.jsx`, Jobs tab = the job board, sell an apartment through `/api/home/sell`, asks twice), the door. Rights through `createHomeActions`. Guarded homes keep raid-live.js's security laptop.

## 34.4 Guarded house purchase rules and signs
- Depends on: 34.1. Beside: 34.2.
- Files: `src/game/property-signs.js` (For sale signs, owner name on the door and map pin via `gps.js` map uses),
  `scripts/check-homes.mjs`.
- Build: For sale sign buys at list price; the map shows owned houses with the owner's name; property lines stored
  for stage 39's guards and raids.
- Checks: `check:homes` stage gate (all of the above).

- Built (C-signs started it on `c/online-34-4`; A-signs finished it on `a/takeover-34-4`, Dec 21): `src/game/property-signs.js`
  (boards by the 11 guarded doors: FOR SALE / PRIVATE RESIDENCE with the owner / YOUR HOME; E twice within 5 s buys
  through `/api/home/buy`, the Worker decides; map pins under Homes with the price, the owner or "Yours"; property
  lines `guardedLine(id)` and guard circles `guardArea(id)` for stage 39 from the map's plots), wired in `gps.js`,
  `35c-step-world.js`, `33-input-handlers.js`. Gate `check:homes` (and `check:jobmap` for the property lines). Notes
  `docs/handoff/property-signs.md`. The same branch adds the job map (job starts on the full map and the GPS list):
  `docs/handoff/job-map.md`.

## 34.5 Vault room and vault screen (Abdallah's references)
- Depends on: 34.3, 33.3 (vault API); the Weapons section needs 36.3 (build Cash first, add sections as they land).
- Files: `src/game/vault-room.js` (the room behind a heavy door, weapon lockers, a safe; per tier on `interior-kit.js`),
  `src/ui/VaultScreen.jsx`, `worker/property.js` (one "move" route that the server checks), `scripts/check-vault.mjs`.
  References: `docs/refs/online-ui/4-*.png`, `5-*.png`, `6-*.png`.
- Build: Stored (left): Cash stored/cap, Take out $1,000 / $10,000 / All, raid limit on guarded homes (10% of the vault,
  stage 39 default); collapsible Weapons, Armour, Gear, Loot with slot counts. On you (right): Cash with Put in
  $1,000 / $10,000 / All, carried weapons (the one in your hand locked). Every move is a server request.
- Checks: `check:vault` (put in / take out move the right amounts and respect the cap and slots; the raid limit shows
  only on guarded homes; a faked move from the console is refused).

- Built (folded in by A-merge3, a/batch-online-3): `src/game/vault-room.js` and `src/ui/VaultScreen.jsx`, gate `check:vault`. Hidden: not mounted; waits for a vault route on the server (33.3's `applyVaultOp` math is ready). Notes `docs/handoff/vault.md`.
- Wired (A-mountaudit, `a/mount-audit`, Dec 22; gate `check:mounts`, notes `docs/handoff/mount-audit.md`): apartments: E at the vault door opens `VaultScreen.jsx` (`/api/vault`, `/api/vault/move`, $20,000 cap); the motel has none. Guarded homes: raid-live.js.
