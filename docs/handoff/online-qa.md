# R83 independent account review

C-qa reviewed A-online commit `c785d0f` in an isolated export on 2026-12-21.
No production data, accounts or endpoints were used. A-online retains all implementation files.

## Results

- Both existing gates (`check:worlddb` and `check:accounts`) passed on Node 22.
- Local Wrangler with SQLite persistence kept the account and session across a restart.
  Mixed-case sign-in opened another session. After recovery and another restart both
  earlier sessions were invalid and the replacement session worked. All responses
  checked had cache-control no-store.
- A double submit of the same recovery form produced one success under local Wrangler
  but **two successes** in the Node harness. The harness can interleave the async work.
  Two success screens can leave the player with a replacement code that no longer works.
  This has not been observed on a live server.

## R84 for A-online before releasing 31.2

In Accounts.recover, make the update conditional on the stored recovery hash still
matching the original row. Append `AND rc_hash = ? RETURNING id` to the existing
`WHERE id = ?`, bind `u.rc_hash` after `u.id`, and capture the rows returned by
`this.q`. If empty, return the normal invalid-code response before touching sessions
or login failures. This preserves the current schema and API.

Add a regression to check-accounts using a disposable harness account. Submit the same
valid recovery form twice concurrently, require exactly one success, verify the old
session is invalid and the successful session still works. Generate test values at runtime.
A temporary copy with the conditional update passed five of five repetitions, both
existing gates and the Wrangler restart and double-submit checks. The change still
needs to be applied in A-online's branch.
