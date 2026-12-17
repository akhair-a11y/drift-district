# C-city recovery • R30–32 / B22–26

B22–26 live 28c66d9. Clear bridge approaches, bank grading, deck-aware street traffic and chase camera, shore guards, curb faces, local paving depth order and shared water map. Ordinary pedestrian routes stay ashore. Headless coverage in check:roadclear. Visual playtest pending.

GitHub Checks 50162549959, Freshness and Deploy 50164594337 passed. Stable matches 28c66d9. Seed 7 monkey ran two simulated minutes with zero issues. Backup backup/2026-12-17-2119Z-before-roads.

- Eight unassisted vehicle crossings, 3528 samples on approaches and spans, 455 traffic positions over water, 846400 map pixels and 14 ground meshes verified. Both maps passed pedestrian and traffic life. Loose traffic slides on the bridge and steep dry hill matched the collision floor within 0.01 m.
- Clear parking within 15 m of bridge samples. Terrain ceiling under Dry Creek brings peak sampled step from 87 cm to 8 cm per quarter metre. Lakeshore outer sidewalk peaks at 19 cm. Leave ordinary walkers ashore and use deck height for responders and fleeing pedestrians. Garage and tunnel coverings remain separate from street surfaces.
- Verify street-level flicker visually on hardware when possible. This cloud pass tested geometry, shader inputs, ground ordering and camera clearance headlessly.
- Next continue C-city Downtown 43aa58b with the skatepark trim fix. Rebase the local integration branch off bed7bbc onto updated main, preserving check:dense and check:roadclear. Residential and Sunset Heights follow.
