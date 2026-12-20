# R60 · Crew tools

C-city, c/city-crew. First slice is the Online panel. Invite, cancel, accept, decline, leave, share health and transfer leadership on departure. Crew is per room and survives activities. Room host and crew leader are independent. No changes to match rules, damage or solo play. Only the leader sends rosters. Invitations expire after 45 seconds. Members use the same room relay as other direct messages.

- npm run check:crew and build passed before lock. Check latest branch CI, Freshness and local check:changed before merge. Watch Deploy and confirm stable plus seed 7 smoke before releasing lock.
- Next R60 steps are shared map routes, objectives and in-game teammate health, then consensual group start and instant retry voting. R61 rescues follow. Stage 26 needs explicit permission.
- R60.1 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-20 15:26Z R60.1 live 91a93f0. Online menu crew invitations, health and leadership transfer. Deploy, stable and seed 7 smoke passed. Four local WebSocket clients confirmed opt-in, health isolation and leadership transfer. Sea Viper entry peaked at 60 ms on first local run and 20.5 ms on isolated retry. Next R60.2 shared routes.
Timing follow-up. GitHub green on all 8 groups. Local combined Node 22 suite intermittently failed entry (50–83 ms), isolated retries passed, previous release passed comparison suite. Node 24 passed entry but hit 148 ms check:start (passed on 22). No thresholds changed. Investigate frame spikes separately.

R60.2 WIP. Share GPS pin or current location in Online. One offer per teammate, ignored until Set GPS, verified local road routing and nonmember isolation. Run build, changed, GitHub checks and Deploy. Next R60.3 teammate HUD and objectives.
- R60.2 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.
- 392d566 blocked by GPS and waypoint privacy checks. Move opt-in pin action to menu API, keep the private GPS out of networking. Both original gates and crew check passed locally. Verify new commit.

2026-12-20 15:50Z R60.2 live 52b55b4. Optional shared GPS destinations with routes from each player’s location. Deploy, stable and seed 7 smoke passed. Local check:changed passed all eight including entry and start. Next R60.3 crew HUD.

R60.3 WIP. Compact crew HUD under room status. At most 3 teammates by HP plus shared pin or public activity objective. No extra per-frame packets. Targeted HUD and crew checks passed. Verify latest commit before merge. Next group start and retry voting.
- R60.3 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-20 16:08Z R60.3 live 076c2a8. Compact display with crew health, shared pins and activity objectives. Deploy, stable and seed 7 smoke passed. Local check:changed passed all nine including entry and start. Next R60.4 crew activities.

R60.4 WIP. Ordinary crew lobbies start 1.5s after all members join. Custom ready rooms and role assignment keep existing flow. Unanimous retry during crew results uses a fresh session and same slots. Local check:activity passed before last adjustment to reset quick countdown when a member leaves. After deploy switch to R77 racing before R61 per owner.
- R60.4 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-20 16:23Z R60.4 live d9a496c. Ordinary crew lobbies start together and offer unanimous retry. Custom ready rooms and role games retain existing rules. Deploy, stable and seed 7 smoke passed. Local check:changed passed all eight including entry and start. Next R77 Race HQ.
