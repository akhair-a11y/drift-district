# Online 33.4 prices on everything (A-prices, a/online-33-4)

Signed-in players pay for ammo, grenade refills, body armour, clothes, repairs, resprays and car mods. Guests keep
everything free and see the shops exactly as before (no prices, no requests). Gun prices are 36.1
(`docs/handoff/guns-owned.md`): a gun is bought once (kind `weapon`) and then owned on the server; the Tactical Belt
stays free (a gun still comes loaded with one box).

## How it works
- **Server** `worker/prices.js`: the one price list (`AMMO`, `ARMOUR`, `CLOTHES`, `MODS`, `REPAIR`) and
  `shop(wallet).buy(uid, { kind, item, qty, id })`. Route in `worker/world.js`:
  `/api/buy { token, kind, item, qty?, id }` -> `{ ok, price, cash, bank }` or `{ ok: false, error }`
  (401 signed out, 400 not for sale / bad id, 402 not enough money, 409 same id again).
  The browser names the item; the price is looked up here; `wallets().change(uid, price, reason, "<kind>:<item>:<id>")`
  charges it once (Cash first, then Bank). Reasons: ammo `ammo`, armour `armour`, clothes `clothes`, repair `repair`,
  respray and mods `mod`. Unknown kind or item, bad quantity, bad id: "That isn't for sale." / "Bad purchase id.".
  Not enough money: "Not enough money. That costs $X; you have $Y." and nothing is taken. No migration.
- **Client** `src/game/shop-buy.js` (new): `buy(kind, item, qty)` (guests: `{ ok: true, free: true }` at once, no
  request), `paying()`, `garageCost/garagePrice/garagePress`, `payCart`, `usd`. After every purchase it awaits
  `economy.js` `refreshEcon()` so the HUD shows the new Cash. `configureShop({ fetch })` for the checks.
- **Gun shop** (`src/game/gunshop.js`, `src/ui/GunShopMenu.jsx`): signed in, `gunShopState()` adds `paid`, `busy`,
  box prices, the belt's refill price and a BODY ARMOUR row (fills to 100). `buyAmmo`, `buyBelt` (refill), `buyArmour`
  go through `paidBuy`: one purchase at a time, charged first, then given; refused = a red message, nothing given.
  36.1: no take-all when signed in; guns show BUY · $price (see guns-owned.md). Header shows CASH instead of ALL FREE.
  Cop ammo drops and street pickups stay free.
- **Clothes** (`src/ui/StyleMenu.jsx`, cart logic in `src/game/look-studio.js` `clothesCart` / `revertCart`): you can
  try anything on; what you leave with is the cart (everything changed since you walked in). Rows show their price, the
  footer shows CART $X and CASH; DONE becomes PAY $X · DONE, and ESC / E on the category list pays too. Each piece is
  bought in turn (`payCart`); the first refused piece and the ones after it go back to what you had, with the message,
  and the shop stays open. Closed by the game some other way: paid in the background, a refusal flashes on screen.
  Free: taking a piece off, skin, eyes, body shape, build, gender, the character model, and a body's own default
  pieces (a reset or a change of body). BASE bodies are priced per MakeHuman item; NEW / CLASSIC per look field.
- **Garage** (`src/ui/GarageMenu.jsx`): signed in, each option shows its price (section titles for respray, rims and
  neon; a small line under paid levels), REPAIR shows its price, and a line shows CASH / PAYING / the result. A press
  that costs money is paid first (`garagePress`), then the change is made (`17-garage-style.js` garageApi unchanged).
  Free: what's fitted, STOCK, neon OFF, no nitro, a lower engine / brakes / handling level.

## Price table (first pass; balance in stage 40)
| Kind | Item | Price |
| --- | --- | --- |
| ammo (a box) | pistol 48 / revolver 24 / SMG 120 / rifle 90 / shotgun 24 / sniper 15 / rockets 4 | $120 / $150 / $250 / $300 / $180 / $400 / $500 |
| ammo | grenade (belt refill buys the missing ones) | $150 each |
| weapon (36.1, once, then owned) | pistol / revolver / SMG / shotgun / assault rifle / sniper rifle / rocket launcher | $1,200 / $2,200 / $5,500 / $4,000 / $12,000 / $20,000 / $50,000 |
| weapon | fists, bat, axe | free |
| armour | vest (to 100) | $1,000 |
| clothes, NEW / CLASSIC | tops $30-$650 (jacket), bottoms $45-$90, shoes $120-$250, caps $20-$60, haircut $20-$90, facial hair $30, sunglasses $150 | |
| clothes, BASE | outfits $250-$4,800 (work suit to the halter gown), shoes $120-$650, hats $45-$750, glasses $150-$480, earrings $180-$950, necklaces $250-$600, bracelet $450, ring $1,500, anklet $700, bags $20-$1,800, hair $120-$240, brows $40 | |
| clothes | dye a piece $25, hair colour $80, back print $50 | |
| repair | car, by damage % (sent by the client, capped at 100) | $200 + $20 per % (full wreck $2,200) |
| mod | respray $500, rims $600, neon $750, nitro $10,000 | |
| mod | finish gloss / metallic / matte | $800 / $1,500 / $2,500 |
| mod | tint light / dark / limo | $300 / $500 / $800 |
| mod | spoiler lip / wing / GT wing | $1,200 / $2,500 / $4,500 |
| mod | engine L1-L3 / brakes L1-L3 / handling L1-L3 | $2.5K/7.5K/15K, $1K/3K/6K, $1.5K/4.5K/9K |

## Known gaps (for later parts)
- Settings > Character (`src/ui/CharacterPanel.jsx`, B-chars' file) still changes clothes for free. Signed-in players
  should only change body settings there (or be sent to SWEENEY JEANS). Not done here: not this lane's file.
- The look and the car's mods live in the browser / the save; the server doesn't yet check that what you wear or
  have fitted was paid for (a later stage with server-side car and wardrobe records). Repair damage is the client's
  number, capped at 100 %.
- No wardrobe: changing back to a piece you had before costs again.
- iamgod doesn't make anything free for signed-in players (it just earns nothing: 33.5).
- Gate: `check:prices`.
