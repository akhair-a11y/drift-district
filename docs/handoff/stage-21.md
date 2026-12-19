# Stage 21 activities

21.1 and 21.2 candidate on c/city-motorsport. Car sumo at Stunt Park (-230,0) needs 2–4 players. Drag at beach parking (150,275) is a two-lane 400 m race against a friend or an AI. Both use the shared lobby, grid countdown, driver physics and cleanup. Shift for nitro in drag. Temporary instanced decks over the ocean, Y 11, are local to participants. Backspace quits. Enter replays. Times compare at packet precision (hundredths), with grid order breaking exact ties.

Recovery and QA
- npm run check:motorsport exercises solo and simulated friend states. Two actual headless WebSocket clients with 80–140 ms simulated delay each way agreed on both results. A pushed B off with stock contact. Drag ran 7.61 and 11.23 seconds. No visual test.
- Check BOARD, origin/main, latest Checks and Deploy before resuming. Next 21.3 fictional chips and 21.4 shooting range per docs/specs/stages-16-17-20-21-world-performance.md.
- 21.1–2 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-19 17:48Z 21.1 and 21.2 live 1f4e6da. Car sumo at Stunt Park, drag at beach parking. Temporary offshore decks, shared activity manager, vehicle physics and peer contact. Deploy, stable and seed 7 simulation confirmed. Next 21.3. Stage 16 follow-up for intermittent entry timing spikes (Bayrunner 47 ms in local batch).

21.3 candidate c/city-casino. Aurora Casino on Casino Row (site 172,40) with two blackjack tables, six slot machines and reception. Enter next to a table or cabinet, Enter deals, stands or spins, E hits, Backspace or walk away to leave. Each bet costs ten practice chips, refill free when below ten. No cash, purchases, transfers, remote activity or persistence. Nine static batches, 3,176 triangles including three staff silhouettes. Local check:interiors and check:casino passed. Next 21.4.
- 21.3 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

21.3 release now on c/city-casino-traffic. Initial GitHub run on c/city-casino caught two cars in conflicting turns at node 8 for 824 samples (27 s). Local DIAG=1 npm run check:trafficlife reproduced that failure. Approaches now yield to occupied crossings even when past the comfortable braking distance. Both maps showed zero contacts on the same test after the fix. Keep entry timing on the stage 16 list (53 ms own car in first batch).

Final branch c/city-casino-release. The traffic fix passed the previously failing GitHub group. A sound test drove past high revs into traffic, slowing to 7.7 m/s before lift-off, so it could not exercise the crackle. Trigger lift at actual high revs after the upshift, assert those preconditions explicitly and keep all sound assertions. Isolated retest recorded sports lift at 20.6 m/s and one crackle. Local entry spike on Harbor Queen 49 ms in batch, check isolated result too.

2026-12-19 21:49Z 21.3 live 2873075. Aurora Casino on Casino Row, private blackjack and slots with temporary practice chips. Traffic yields before crossing occupied turns. Deploy, stable and seed 7 simulation confirmed. Next 21.4.

21.4 candidate c/city-range. Shooting Range just east of the first gunshop (177,106.7). Stand on foot in the activity circle and press Enter. Each lane has targets at 6, 11 and 16 m. Hit orange for 10, centre 15, press R to reload. Beat 150 solo or 300 together in 45 s. Practice pistol rounds run through playerFire and rayHit but do no world damage. Original weapon and ammo restored by activity snapshot. Leaving a lane removes the police exemption. Local check:range, check-city and road clearance passed. Two scripted clients using real local WebSockets with 80–140 ms delay each way scored 180 each and both won with 360. Results use team totals without individual rank. No browser visual check. Next 16 diagnostics and entry spike investigation.
- 21.4 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

Release branch c/city-range-fixes supersedes c/city-range. Initial run caught existing edge cases in the new city seed. Crossing traffic now gets bumper clearance even at red lights. Wall resolution checks displaced bodies again after a corner hit (wall-hunt seed 1 deepest overlap 0.50 to 0.22 m). Sound check returns from the distant horn test to land for solid surface impacts. All three reproduced and passed targeted retests. Vehicle entry timing remains variable (60 and 70 ms peaks before changes, 29.7 ms own car on isolated pass). Profiling showed spikes in different frames of simulation and drawing, GC alone did not explain them. Don't claim a frame rate fix. Benchmark of skipping hidden nested branches was inconclusive so did not ship that change.
21.4 continuation on c/city-range-seat. The GT had broken a pane in the preceding crash at seed 1. The closed-mesh passenger fit check now uses an intact GT. Same vertices, outfits, slide and driver checks. Run full Checks before release. Keep 16.1 next.

2026-12-19 23:02Z 21.4 live d7a5a86. Two-lane pistol challenge beside the first gun shop, individual points and shared goal. Practice shot hook in playerFire. Deploy, stable and seed 7 simulation confirmed. Next 16.1.
