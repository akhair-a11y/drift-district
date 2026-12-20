# R61 crew rescues

Free roam, on foot against the game. A compatible living crew member on the same level within 100 m enables a 20 second rescue window. Downed players may hold J for 1.5 seconds to give up. The nearest casualty's bearing, distance and countdown appear on foot. Within 2.6 m and clear of walls, hold J for 2.5 seconds. Other teammates can provide cover. Any crew member can take over with a fresh hold. The casualty gets up with 40% health and can press E near their dropped weapon to reclaim it and its ammo. Drops use the normal owner inventory, never transferred between users.

Private crewHp messages carry short-lived aid intent. The downed player checks current position, crew membership, injury ID and hold time. Healthy friends can still rescue after a leader leaves. No rescuers, timeout or room disconnect returns to normal respawn. Player shots, activities, vehicle deaths, cheats and solo retain their prior paths. check:crew covers stale signals, distance, weapon recovery, a replacement medic, and disconnect.

Resume by checking the board, latest branch checks and live stable ref before any further merge. Next queue item after R61 is R62 shared getaway vehicles.
- R61 lock taken, backup pushed, rebased. Verify latest GitHub Checks and Freshness and local results before fast-forward. Watch Deploy before release.

2026-12-20 21:45Z R61 live d06a2f4. Free-roam crew revives via private health messages with local injury and proximity checks. Hold J to revive, E to recover the dropped weapon. Checks, Deploy, stable and seed 7 smoke confirmed. Under simulated lag 2 and 4 clients completed rescues in about 3 seconds at Race HQ, blocked inside solid geometry.

Local timing note. Both full local runs passed 12 of 13 checks. check:entry had intermittent 72 ms own car and 64 ms Bayrunner frames. A separate isolated suite run hit 83 ms on Sea Viper. Three standalone runs, a GC trace run, the final isolated suite run and all GitHub groups passed unchanged. The timing spikes are unresolved. Profile entry on slower hardware.
