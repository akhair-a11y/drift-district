# 34.4 Guarded property signs

C-signs on c/online-34-4. Signed-in players see house, villa and mansion pins.
The map can search by property or current owner. Approach a sale board on foot
and press E twice within five seconds. Leaving cancels confirmation. The Worker
decides the buyer, price and available funds. Guests make no catalogue requests.
The sale board refreshes on purchase or refusal, otherwise once per minute.
Reopen the full map to see refreshed pins. Only boards within 55 m are drawn.
Stage 39 can use guardedLine(id).contains(x,z) for client hints. Verify rights
on the server. Home interior entry, raids and income are separate work.

Run check:homes (includes the actual city with a mock signed-in catalogue),
check:property (real Worker with a test database), check:gps and check:mapuses.
Before merging, sync the latest main and run the entire GitHub suite.
