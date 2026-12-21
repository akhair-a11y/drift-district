# R63 Meridian Job

R63.1. Press E in a multiplayer lobby to cycle preferred jobs. The host reserves unique picks, then fills unclaimed roles in roster order. Repeated picks never leave a crew stuck. Role assignments travel in the host countdown params. A full party gets eight seconds to choose, and unanimous retry keeps jobs. Driver gets an upgraded SUV with nitro. Lookout marks nearby police for everyone. Gunner gets rifle ammo. Vault tech increases drill speed while physically at the door. Solo keeps the original mission.

The host alarm drives backup at 60 and 120 seconds on players still wanted. This reuses the city's existing networked pursuit system. Roles and the backup clock do not require a separate copy of the city or a new packet per frame. Run npm run check:heist. Also check a larger group and simultaneous entry under lag.

Next R63.2 optional second pickup versus early cash-out and split payouts, then progression and higher difficulty unlocks. Keep payouts tied to one authoritative round result, preserve solo and avoid duplicating payouts on retry or disconnect. Follow the shared board and keep R63 taken until all parts are live.

Local real-worker WebSocket trials at 65 ms latency plus 35 ms jitter. Two and four clients joined one round per group with matching role lists. Simulated host alarm at 60 s yielded four stars on each client. Solo and multiplayer headless heist checks passed.
- R63.1 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.
