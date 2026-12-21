# Online 33.1 server accounting

C-money on c/money-33-1, preparation only. The Worker has no public money endpoint.
Call wallets(ctx.storage).balance(authenticatedUserId) on the server for initial access.
Use change(userId, amount, reason, source) only from verified Worker actions.
Derive amount from a server catalogue, an authorized transfer or a validated event.
Source is the server event identifier, unique per reason and account. Never pass
a browser-provided amount, user id, reason or event identifier straight through.

The first access for each account creates the $1,000 starting balance and opening
entry inside the same SQLite transaction. This avoids writing all dormant accounts
on a migration. Existing saves and guest local money stay untouched. The banking
and shopping reason codes are internal primitives for later stages.

The shared db.js now appends walletSchema. Preserve migration order when rebasing.
The migration test starts before this version with a user and a save. Local Wrangler
also passed two simultaneous $800 purchases against $1,000 and a restart with $200
and two ledger entries. No player-facing activation until stages 31 and 32 are live.
