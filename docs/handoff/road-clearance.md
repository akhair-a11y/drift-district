# C-city recovery • R30–32 / B22–26

Resume on c/city-roads. Read COLLAB and current board first. This is WIP, no lock or deploy yet. Owner wants checkpoints for Codex or either Claude to continue after usage resets. Cinder Yard phases 1–4 live through 62c8cba. Priority here before returning to c/city-downtown 489f3ca (investigate check:city failure, rebase, verify, deploy, then Residential and Sunset Heights).

- Bridge-only deck lookup for AI, loose traffic and guest interpolation, walker routing and shore guard. Shared map background uses actual sea-level terrain runs below roads. Camera tests sight line against terrain and bridge grades while respecting ceilings. Clipped high banks poking through Dry Creek deck.
- check:water passed. Quarter-metre probe of both bridges including ±7.75 m sidewalk offsets reduced worst Dry Creek vertical step from .87 to .08 m. Lakeshore outer sidewalk still .19 m. Tunnel cover must be excluded from street height.
- Next align bridge ribbon and supports, address flicker on sidewalks and building corners, add check:roadclear for map, grade, camera and AI, register in check:all and check-times, run check:changed and build. Verify gate results before normal backup/merge/deploy protocol. No browser screenshots. Update docs and release only these claims after Deploy.
