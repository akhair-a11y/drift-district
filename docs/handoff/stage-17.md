# R59 graphics and responsiveness

17.1 c/city-detail. Scene counts showed traffic submitted 96 high detail wheel assemblies at 1,136 triangles each including off slots. Now pack active wheels, two per bike or four per car. A closed hub and tyre at 168 triangles replaces distant assemblies beyond 76 m, returning to normal at 64 m. No changes to the simulation, drivable cars or remote players. The extra instanced batch costs up to one extra draw in a mixed scene.
In a 60-step headless start the wheel counts went from 109,056 triangles to 27,072. No hardware FPS measurement. Both maps passed check:trafficlife including matrix equality, transitions, mixed cars and bikes, unused slots and traffic AI. Next 17.2 adaptive graphics.
- 17.1 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-20 04:27Z 17.1 live 67300ca. Simpler distant traffic wheels with full detail near the camera. Deploy, stable and seed 7 simulation confirmed. Next 17.2.

17.2 c/city-adaptive. Auto resolution only. After sustained low FPS already reduces AO and reflection refresh, persistent average above 32 ms for 1.7 s lowers bloom resolution. Restore below 22 ms for 3 s before AO comes back. Manual resolution resets the timers and disables automatic reflection throttling. check:entry verifies hysteresis, quality recovery, shadows, and the actual bloom pass dependencies on stand-in targets (1,378,860 to 342,060 target pixels at 1080p). No GPU benchmark or visual test. Next 17.3 multiplayer smoothing.
- 17.2 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-20 04:46Z 17.2 live 2f35761. Reduce bloom work under sustained load in Auto mode. Deploy, stable and seed 7 simulation confirmed. Next 17.3.

17.3 c/city-smoothing. A 12 Hz packet stream with 0–65 ms variable extra delay at 60 frames/s gave RMS speed errors of 7.22 m/s for cars and helicopters, 1.44 walking, and 2.20 helicopter ascent. Damp along-track timing errors only. Legacy packets remain valid. Send steering angle and helicopter vertical speed when relevant. The same test now measures 2.30, 0.46 and 0.46 respectively, with a 200 ms prediction limit, no local control changes, and the same packet frequency. Check peercar, host migration soak and standard release gates. Next 17.4 effects.
- 17.3 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-20 05:01Z 17.3 live dedc624. Smooth peer motion under latency. Deploy, stable and seed 7 simulation confirmed. Next 17.4.
Four local clients with late join and host handover. Largest visible recent-position gap 1.01 m (1554 samples, 40 ms + 20 ms jitter), 1.89 m (2155 samples with 80 ms + 60 ms jitter and 2% forced stalls). Raw maxima 23.9 and 37 m included a hidden peer at origin. Earlier undumped stress run peaked at 30.2 m, visibility unknown.

17.4 WIP. Pool packs visible particles, skips idle uploads and draws, fades distant standard graphics earlier, adds arcing sparks and hydrant droplets, lower dust and taller fire. check:damagelook verified 0 idle, 3 active, 2 after expiry, full 320 after wrap. Check GitHub, build and check:changed before merge.
- 17.4 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-20 05:37Z 17.4 live 02a929e. Visual effects. Deploy, stable and seed 7 simulation confirmed. Next 17.5.

17.5 WIP. Restored speed lift after height assignment, capped acceleration and braking motion tied to speed effects, continuous impact shake with scope suppression, carry chase with parachute descent, gentle result framing. check:camera passes after reducing fore-aft movement. Verify build, check:changed and GitHub before merge. Next R60 crew tools.
- 17.5 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-20 15:04Z 17.5 live fe3a6a8. Restored speed lift, subtle acceleration and braking, smoother impact shake, descent follow and result framing. Deploy, stable and seed 7 simulation confirmed. R59 complete. Next R60.
