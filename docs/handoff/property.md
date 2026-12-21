# Homes: catalogue and ownership (online plan 34.1, A-property, Dec 21 2026)

- **Catalogue:** `src/game/property-data.js`, read by both the server and the game. 18 homes: the motel room
  (everyone's), 6 apartments (private copies: two share each building door), 6 guarded houses, 3 villas, 2 mansions,
  with the plan's prices, garage and locker slots and vault caps. Names are original. `KINDS` says which are private
  copies and how many guards a guarded kind gets (39.1). `MAX_GUARDED` = 2.
- **Doors:** `resolveDoors(plotsFrom(RES))` (client, after the world is built) puts each home's door a step out from
  the front of a plot stage 29.2 built (`dense-residential.js` RES.lots and RES.wraps). The map has only two villa
  plots, so mansions take those and villas take the largest free house plots. 34.2 (interiors) and 34.4 (signs, map
  pins) read `doorOf(id)`. The old map (`?map=old`) has no such plots: no doors there.
- **Server:** `worker/property.js`, table `owned_properties` (migration 2 in `worker/db.js`; a unique index keeps one
  owner per guarded home). Routes in `worker/world.js`: `/api/homes` (list with owners and mine), `/api/home/buy`,
  `/api/home/sell`. Buying pays through stage 33's money module (`Property.money = { pay, refund }`); until 33.1 is
  live it's null and buy/sell answer "Homes go on sale soon". Selling refunds 50% of what was paid (a default: the
  plan gives no home sell-back). `raidLock(id)` is stage 39's hook.
- **Gate:** `check:property`.
- **Next:** when C-money's 33.1 lands, set `this.prop.money` in `world.js` to its pay/refund (Bank first for big
  purchases). 34.4 adds For sale signs and map pins from `doorOf`.
- **Income and vault cash (39.2):** each owned home has a `home_vaults` row (migration 13); guarded homes earn 1% of
  their price a day into it, worked out from the server clock on read; `/api/vault`, `/api/vault/move`; selling pays
  the vault out. Notes `docs/handoff/house-income.md`.
- **40.5 pace:** the starter apartment (`apt-ridge-1`, Eastridge Court 1A) is $25,000 (was the plan's $40,000) so a new
  account can buy it in its first hour; the other homes keep the plan's prices. See `docs/handoff/pace.md`.
