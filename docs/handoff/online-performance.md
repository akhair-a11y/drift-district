# R49 online performance and collisions

The old identical-car test displaced a car by 0.087 m and left its visible group unmoved. Missing bike flags compared unequal to false. In 31-online-sync regular peer cars use peer-contact.js to separate their oriented footprints, sweep against walls and correct the rendered position in the same frame. Bikes keep plough and ejection. Exact player ties use opposite sides by peer ID. Different levels, riders, falls, climbs and wrestling skip the standing contact. A missing car packet hides the old vehicle.

23-online sends optional horizontal movement for strafing. Clients predict up to 200 ms and carry the leftover packet interval. Traffic snapshots yield to actions during websocket congestion. No server change.

21-graphics includes the visible-root work from d8800f4. Keep it when resuming 29.5. Auto mode lowers resolution earlier on sustained slow frames and spaces out reflection updates, omitting SSAO and sun shafts until sustained recovery. Fixed resolution opts out. Shadows still refresh each main frame. No real-device FPS claim.

Verify check:peercar (both maps), check:entry, check:bikecrash, check:changed, build, local scripts/qa/net-soak.mjs and full Checks. In the cloud the 45 ms entry threshold varies even on unmodified main. Never loosen it. Resume 29.5 only after live deployment and lock release.
- R49 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-18 20:31Z Live 601533b. Deploy and stable confirmed.
Vehicle entry timing still varies locally on the cloud CPU. In check:changed for 1f0e5cc one Bayrunner entry frame took 63ms, above the 45ms target. Full GitHub suite green. Preserve the timing gate.
