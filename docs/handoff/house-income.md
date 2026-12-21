# Online 39.2: daily house income and the home vault's cash (A-income, a/online-39-2, Dec 21 2026)

**What players get.** Each guarded home (house, villa, mansion: `KINDS[kind].guarded` in `src/game/property-data.js`;
34.4's signs aren't needed for this) adds 1% of its list price per real day to its vault: a $150,000 house earns
$1,500 a day, a mansion $15,000. Apartments and the motel earn nothing. The money waits in the vault; the owner takes
it out (or puts cash in) through `/api/vault/move`. No screen shows it yet: `VaultScreen.jsx` (34.5) and the laptop
aren't mounted, so this part is server only. When they are, `/api/vault` gives everything the Stored side needs.

**The rule (worker/property.js `accrue`).** No timers. Whenever the owner's vault or homes are read (`/api/vault`,
`/api/vault/move`, `/api/homes`, a sale), the server works out the income from `home_vaults.accrued` up to the World's
clock (`now()`; the browser's clock is never asked): `floor(elapsed * perDay / 1 day)` whole dollars, fractional days
counted. `accrued` moves on only by the time those whole dollars cover, so the part of a dollar not yet earned waits
for the next read (many reads add exactly the same as one). Capped by the vault limit (`property-data.js` `vault`:
house $250,000, villa $1,000,000, mansion no limit); once full, `accrued` jumps to now, so time spent full earns
nothing later. Writes happen only when a whole dollar came in or the vault is full.

**Ownership.** Buying starts a fresh vault (cash 0, `accrued` = now). Selling works the income out to the moment of the
sale, then pays the vault's cash to the seller's Cash (reason `sale`, like the 50% sell-back) and deletes the row, so
a not-owned house earns nothing and the next owner starts from their own purchase. A home bought before 39.2 (no
row yet) counts from its `owned_properties.bought` time.

**Cheats.** The cheat flag (33.5) doesn't stop it: the income is the house's, not earnings from play (33.5's rule
for `sale`). Taking it out (`vault_withdraw`) isn't in `EARNINGS` either.

**Moves.** `/api/vault/move { token, id, move: { kind: "cash", dir: "in"|"out", amount: n | "all" } }` (the move shape
`VaultScreen.jsx` sends). Your own home only, whole dollars, "in" up to the cap and the Cash you carry ("all" = as much
as fits), "out" up to what's stored. Ledger reasons (worker/money.js): `vault_deposit` (Cash only) and
`vault_withdraw` (credit), source `vault:<home>:<time>:<n>`. Weapons go through the locker (36.3). During a raid
(`raidLock`, 39.5) the owner can't take cash out.

**Table.** `home_vaults (user_id, prop_id, cash, accrued, earned)`, migration 13 in `worker/db.js`
(`HOME_VAULTS_SCHEMA` in `worker/property.js`).

**Gate.** `check:raids` (stage 39's gate; 39.1, 39.3-39.5 add their cases): several days land in the vault, the cap,
no back pay for time spent full, villas and mansions, apartments earn nothing, repeated reads don't double, a sent
clock is ignored, selling stops it and pays the vault out, a restart (new World on the same db) keeps the time, the
cheat flag, vault moves and faked moves.

**For 39.4 (takeover).** Call `prop.accrue(oldOwner, id)` first, then split the row's `cash` (10% raider / 90% old
owner) and give the new owner a fresh row (as `buy` does).
