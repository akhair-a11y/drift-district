# R63 Meridian Job

R63.1. Press E in a multiplayer lobby to cycle preferred jobs. The host reserves unique picks, then fills unclaimed roles in roster order. Repeated picks never leave a crew stuck. Role assignments travel in the host countdown params. A full party gets eight seconds to choose, and unanimous retry keeps jobs. Driver gets an upgraded SUV with nitro. Lookout marks nearby police for everyone. Gunner gets rifle ammo. Vault tech increases drill speed while physically at the door. Solo keeps the original mission.

The host alarm drives backup at 60 and 120 seconds on players still wanted. This reuses the city's existing networked pursuit system. Roles and the backup clock do not require a separate copy of the city or a new packet per frame. Run npm run check:heist. Also check a larger group and simultaneous entry under lag.

Remaining R63 moves to Online 38.7 after the mission framework. Keep the optional pickup, early exit, crew split and unlocks there with server payouts. See 37.5 for hooking up existing rewards.

Local real-worker WebSocket trials at 65 ms latency plus 35 ms jitter. Two and four clients joined one round per group with matching role lists. Simulated host alarm at 60 s yielded four stars on each client. Solo and multiplayer headless heist checks passed.
- R63.1 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-21 04:43Z R63.1 live 3c74913. Meridian Job crew roles and police escalation. E picks a preference. The host assigns unique roles, coordinates backup and keeps assignments on crew retries. Checks, Deploy, stable and seed 7 smoke confirmed. Local changed suite 7/8, startup p95 34.32 vs 17.47 ms. Isolated startup rerun passed. Combined heist, bounty, holdout and copcap checks passed.
