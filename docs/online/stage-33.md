# Stage 33: Money core and HUD (6 parts)

Goal (PLAN.md, "Money", "Death, arrest and fairness"): Cash and Bank on the server, a ledger row for every change,
prices on everything for signed-in players, losses on death and arrest, cheat mode earns nothing. Folds in co-op
item R65 (save cash and progression). Stage gate: `check:money`.

## 33.1 Wallets and the ledger on the server

Preparation on c/money-33-1. Open wallets lazily on first server access so migration avoids writes for dormant players. The shared db.js migration is registered on this branch. Keep it after all already shipped migrations on merge.
- Depends on: 31.2.
- Files: `worker/money.js`, `worker/db.js` (tables `wallets`, `ledger` as a new migration), `scripts/check-money.mjs`.
- Build: one function that changes money (account, amount, reason, source), refuses anything below zero, writes the
  ledger row in the same transaction. New accounts start with $1,000 cash. Big purchases take Bank first, small ones
  Cash first. Every payout or price comes from server-side tables, never from the browser's number.
- Checks: `check:money` (server part: no negative balance; every change has a ledger row; concurrent spends can't
  overspend; an unknown reason is refused).

## 33.2 Cash and Bank on the HUD; one client money module
- Depends on: 33.1. Beside: 33.3.
- Files: `src/game/economy.js` (asks the server, mirrors balances), `src/ui/HudParts.jsx` (Cash/Bank),
  `src/game/38-wrestling.js` (`addMoney` routes through economy for signed-in players), `src/game/mg-casino.js`,
  minigame prize calls, `scripts/check-economy.mjs`.
- Build: the DD Arena wallet and minigame prizes become requests that the server pays into Cash; guests keep the old
  local wallet. A faked payout typed in the browser console is refused by the server.
- Checks: `check:economy` (prize paid once; console fake refused; guest wallet unchanged).

- Built (A-econ, a/online-33-2): `src/game/economy.js` (mirror of the server's Cash and Bank, `requestPrize`),
  `worker/prizes.js` + `/api/prize` (prize table, pays once per run id, pace per kind, $75,000 a day), DD Arena and
  every activity win pay server prizes for signed-in players (`38-wrestling.js` `addMoney(n, kind, id)`,
  `activity.js` `runPrize`); guests keep the local wallet and make no request; nothing asked with iamgod on (the
  server-side flag is 33.5). HUD: the 33.6 top bar (Cash, Bank, level placeholder) mounted as `MoneyHud`; the side
  list and N menu not mounted yet (reasons and next steps in `docs/handoff/money.md`). Casino chips stay practice
  chips. Gate `check:economy`; `check:menu` updated.

## 33.3 Bank, ATMs and home vault API
- Depends on: 33.1. Beside: 33.2, 33.4.
- Files: `src/game/atm.js`, `worker/money.js`, places for about 8 ATMs (ask the city lane owner on the board before
  touching `world-places.js` or `activity-places.js`; otherwise place them from `atm.js`), `scripts/check-bank.mjs`.
- Build: deposit and withdraw at the bank (MERIDIAN TRUST) and ATMs; 0.5% per real day on the balance above $25,000,
  worked out from the wall clock; vault deposit/withdraw API with per-tier caps (used by 34.3).
- Checks: `check:bank` (deposit/withdraw math, the fee over several days, the cap on a safe-home vault).

- Built (folded in by A-merge3, a/batch-online-3): `src/game/atm.js` (rules, 8 ATM spots, fee and vault math), gate `check:bank`. Wired: `/api/wallet` (balances) and `/api/bank` (`deposit` / `withdraw`, a player's own money only, through `wallets().change`), and the 0.5% daily fee above $25,000 settled from the wall clock before every wallet read or change (`worker/money.js` `settle`, migration 5 `bank_fees`, ledger reason `fee`). Gate `check:worldwire`. Not yet: ATM props in the world and the ATM screen (needs 33.2's HUD balances); the vault deposit/withdraw route waits for 34.3's server side.
- Wired (A-mountaudit, `a/mount-audit`, Dec 22; gate `check:mounts`, notes `docs/handoff/mount-audit.md`): `src/game/atm-live.js` puts an ATM kiosk at each of the 8 spots (a spot the city built over is nudged to clear ground); on foot "E — ATM" opens `src/ui/AtmScreen.jsx`: Cash and Bank, Deposit / Withdraw an amount or all, through `/api/bank`; guests get a sign-in note and make no call.

## 33.4 Prices on everything
- Depends on: 33.2. Beside: 33.3.
- Files: `worker/prices.js` (the one price list), `src/game/gunshop.js` and `src/ui/GunShopMenu.jsx` (prices shown and
  charged; the gun prices themselves are 36.1), `src/ui/StyleMenu.jsx` and `src/game/look-studio.js` (clothes),
  `src/ui/GarageMenu.jsx` and `src/game/car-style.js` (respray, repairs, mods), `scripts/check-prices.mjs`.
- Build: signed-in players pay for clothes, ammo, armour, repairs and mods; guests keep everything free.
- Checks: `check:prices` (signed-in pays the listed price; not enough money refuses; guest still free).

- Built (A-prices, a/online-33-4): `worker/prices.js` (the one price list) + `/api/buy { token, kind, item, qty?, id }`
  in `worker/world.js` (the server looks up the price and charges it once per purchase id through `wallets().change`;
  unknown items refused; not enough money refused with the price). Client `src/game/shop-buy.js` (new): signed-in
  players pay first, then get the item, and the HUD refreshes; guests stay free with no request. Gun shop: ammo boxes,
  grenade refills and a new BODY ARMOUR row priced (guns and the belt stay free for 36.1). SWEENEY JEANS: a cart of
  what you changed (`look-studio.js` `clothesCart`), paid on DONE / leaving, refused pieces put back. Ayan Autos:
  respray, finish, rims, neon, tint, spoiler, engine, brakes, handling, nitro and repairs (by damage %) priced. Gate
  `check:prices`. Notes and the table: `docs/handoff/prices.md`. Gap: Settings > Character still changes clothes for
  free (B-chars' `CharacterPanel.jsx`).

## 33.5 Death and arrest losses, giving cash, cheats earn nothing
- Depends on: 33.2.
- Files: `src/game/14-law-loop.js` (wasted / busted hooks), `src/game/free-roam-cheats.js`, `src/game/give-cash.js`,
  `worker/money.js`, `scripts/check-money.mjs`.
- Build: death 10% of cash (min $100, max $10,000; half drops as a cash bag if a player killed you); arrest 20% (min
  $500, max $25,000). Face-to-face give, $10,000 a day per player. With iamgod on, payouts and sales pay 0 and the HUD
  says so.
- Checks: `check:money` stage gate (death and arrest math, daily give cap, cheat payout = 0, console fake refused).

- Built (A-losses, a/online-33-5): `worker/losses.js` + migration 8 (`cheat_flags`, `cash_bags`), routes `/api/loss`,
  `/api/give`, `/api/bag`, `/api/cheats` in `worker/world.js`; `worker/money.js` reasons `death`, `arrest`, `give`,
  `gift`, `bag`, `carsale` and the no-earnings gate (`EARNINGS`, `opts.noEarn`), `transfer()`; `worker/prizes.js`
  answers 403 while flagged. Game: `src/game/give-cash.js` (losses from `wasted()` / `busted()` in free roam, the
  killer's cash bag, the H key give panel within 4 m), `economy.js` (`reportLoss`, `giveCash`, `pickBag`,
  `syncCheats`, `cheatUsed`, `econ.noEarn`), the top bar's "Cheats on: no earnings". The bag is a real pickup (half
  the death's loss, first signed-in player to walk or drive over it, 5 minutes), capped by the dead player's daily
  giving allowance. Guests unchanged. Gate `check:money`; notes `docs/handoff/money.md`.

## 33.6 Menu and HUD layout (Abdallah's references, PLAN.md "UI and interiors")
- Depends on: 33.2. Beside: 33.3-33.5.
- Files: `src/ui/MainMenu.jsx` (one full-screen tabbed menu, key N), `src/ui/SideMenu.jsx` (left list above the
  minimap), `src/ui/TopBar.jsx` (Cash, Bank, level, XP bar, at most two "now on" buttons), a small hook in
  `src/ui/HudParts.jsx` (HEADS-UP), `scripts/check-menu.mjs`. References: `docs/refs/online-ui/1-*.png`, `2-*.png`.
- Build: the clean edge layout and one-press menu from PLAN.md; existing panels (Garage, Style, Gunshop, Online,
  Settings) open as its tabs instead of separate pop-ups; guests see the same layout without money. The phone
  layout keeps the touch stick clear.
- Checks: `check:menu` (every tab opens from the side list and from N; Esc closes; nothing overlaps the minimap or
  the touch stick at 3 screen sizes; guest layout has no money).

- Built (folded in by A-merge3, a/batch-online-3): `src/ui/MainMenu.jsx`, `SideMenu.jsx`, `TopBar.jsx`, gate `check:menu`. Hidden: not mounted anywhere (waits for 33.2's balance mirror and a HUD claim). Notes `docs/handoff/online-menu.md`.
- Built and mounted (A-menus, a/menus-n, Dec 22): N, the MENU button and the phone Menu button open `MainMenu`, one
  full-screen tabbed menu (Map, Jobs, Online, Garage, Homes, Stats, Style, Settings) hosting the game's own panels
  (`src/ui/menu-panels.jsx`); guests get no Garage, Homes or money. The radio moved from N to . and ,. Clean edge layout:
  corner height budgets and phone rules in `src/ui/hud-layout.js`; the race controls joined the top-left column; FPS and
  clock share a row; the camera chip fades after a change. `SideMenu.jsx` retired (the MENU button replaces the side
  list). Gates `check:menus` (new), `check:menu` (updated). Notes `docs/handoff/menus.md`.