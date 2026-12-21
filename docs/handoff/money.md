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

Before release, claim worker/db.js once A-online releases it. Append walletSchema
to MIGRATIONS, adapt the older-schema test to exercise the real migration, and
verify check:worlddb, check:money and check:accounts. No player-facing activation
until the earlier Online stages are live. Run branch CI on current main again.
