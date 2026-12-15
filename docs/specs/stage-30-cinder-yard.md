# Stage 30: Cinder Yard complete deathmatch overhaul (spec)

Owner's ask: Abdallah, 2026-12-15 08:31Z ("ask claude b do this to its deathmatch game"). Owner: Claude B, lane
`B-dm` (it built Cinder Yard, R12 and R16). Request R21. Four phases (his section 18); report to the humans after
each phase, and verify each phase before starting the next.

Everything under "His words" is his message copied word for word. His two reference images are below.

## The look he pointed at (his reference images)

Abdallah attached two reference sheets and asked for them to be used; he says they are AI generated. They are in
`docs/refs/deathmatch/`, split into one picture per panel. The game logo printed in the corner of the first panel
is cropped out, and the panels' captions (which named real maps) are left off. For feel only:

- `ref-1-industrial-yard.png`: a compact industrial yard with several lanes, shipping containers and plenty of cover.
- `ref-2-indoor-walkways.png`: an indoor facility with raised walkways, accessible buildings and several fighting
  heights.
- `ref-3-scrapyard.png`: a scrapyard with wrecked vehicles and fuselage-like hulks, industrial buildings and
  natural cover.
- `ref-4-connected-lanes.png`: connected lanes with flanking routes and recognizable landmarks, so players always
  know where they are.

**The arena stays original** (standing rule, `COLLAB.md` rule 10): inspiration only. No copied maps, layouts, names,
logos, signs or text from any real game, including any sign or writing visible in these pictures. Bot names,
signage and the yard's layout are our own.

## His words

hat should receive the most development effort?
Improvement	Priority
Fixing bots shooting into walls	Critical
Intelligent navigation and cover usage	Critical
Custom teams and bot configuration	Very high
Bot difficulty and fair aiming	Very high
Arena layout and additional routes	High
Bot teamwork and flanking	High
Match scoreboard and presentation	Medium
Improved character appearance	Medium
Additional environmental details	Medium
I'd rather have eight genuinely intelligent bots in a moderately detailed arena than eight stupid bots in a beautiful arena.

The AI improvements could also benefit your other minigames, such as Battle Royale, Protect the VIP, Bank Heist and future team-based combat activities.

The proposed 16-combatant maximum (eight humans plus eight bots) is a design target, not a verified performance limit. Claude should test that before enabling the largest matches, particularly given the other ongoing upgrades to your game.

````
# New Stage — Cinder Yard Complete Deathmatch Overhaul

Add this as a new development stage and assign the next available stage number.

I want to significantly improve the existing Cinder Yard deathmatch arena, taking inspiration from Counter-Strike, Call of Duty and Battlefield multiplayer combat.

The current deathmatch works, but the opponents are not intelligent enough, frequently shoot into walls, and the match configuration and environment need more variety.

Build upon the existing implementation rather than replacing the entire combat system.

## 1. Match setup and multiplayer participation

Replace the current automatic match setup with a proper lightweight configuration menu.

Outside the east entrance, create a clearly marked circular matchmaking area.

- Players must voluntarily enter the circle and interact to participate.
- Display the names of participating players.
- Players outside the circle should remain in ordinary city gameplay.
- One participating player configures the match.
- Other participating players confirm they are ready.
- Start the countdown once the configuration is finalized and everyone is ready.
- Allow players to leave before the match begins.

Do not require invitations, separate multiplayer rooms or complicated matchmaking.

Support all available online players, subject to the existing eight-player room limit.

## 2. Match configuration

Before starting, allow players to configure:

- Game mode.
- Number of bots, from 0 to 8.
- Bot difficulty: Easy, Normal or Hard.
- Number of rounds: 3, 5 or 7.
- Round duration: 2 or 3 minutes.
- Friendly fire on or off, with off as the default.
- Automatic or manual team selection.

The number of bots should be independent of the number of human players.

Do not automatically remove all bots when friends join.

Allow combinations such as:

- One player against seven bots.
- Two friends against six bots.
- One player and three bots against another player and three bots.
- Four friends divided between two teams with AI teammates.
- Four friends against eight bots.
- Eight human players without bots.
- Free-for-all with humans and bots.

Optimize primarily for 4–8 total combatants, but support up to eight additional bots if performance testing confirms that larger matches remain playable.

## 3. Game modes

### Free-for-all

- Every participant fights independently.
- No permanent teams.
- Last surviving participant wins the round.
- Display individual kills, deaths and round wins.

### Team Deathmatch — Elimination

- Divide participants between Blue and Red teams.
- Players can choose their team manually.
- Allow automatic team balancing.
- Fill empty positions with bots according to the selected bot count.
- A team wins when all opposing combatants are eliminated.

### Cooperative Survival

- All human players belong to one team.
- All opposing bots belong to the other team.
- Human players must cooperate to eliminate the opposing team.
- Allow solo gameplay against bots.

Preserve the existing round-based gameplay, protected spectator area and overall results system.

At the end of the match, allow a rematch with the same settings or return to match setup.

## 4. Significantly smarter bot AI

This is the most important part of the update.

The bots should behave like actual video game opponents rather than NPCs that simply move toward the player and continuously shoot.

Implement lightweight behavior states for:

- Searching.
- Patrolling.
- Engaging visible opponents.
- Moving toward cover.
- Peeking.
- Reloading.
- Retreating.
- Flanking.
- Investigating nearby gunfire.
- Returning to combat.

Bots should dynamically select appropriate behavior according to their surroundings, health, ammunition and enemy visibility.

Do not implement computationally expensive AI or external AI services.

## 5. Fix bots shooting into walls

Bots currently frequently shoot directly into walls and other obstacles.

Before firing, check whether an opponent is actually visible.

Use the existing bullet collision system or compatible raycasting to check the path between the weapon muzzle and the intended target.

If a wall, container, crate or other solid obstacle blocks the shot:

- Stop firing.
- Move to a different position.
- Find a nearby opening.
- Attempt to peek around cover.
- Investigate the opponent's last known position.

Checking visibility only from the bot's head is not sufficient. Its weapon may still be obstructed even when its head can see the opponent.

Bots should also:

- Avoid firing directly into their teammates.
- Stop shooting when an opponent disappears behind solid cover.
- Aim at visible body parts when an opponent is partially exposed.
- Never continuously fire into an impenetrable wall.

Do not allow bots to know a player's exact position through walls.

## 6. Better arena navigation

Create a lightweight navigation network specifically suited to Cinder Yard.

Include navigation points for:

- Main lanes.
- Side lanes.
- Cover positions.
- Container entrances.
- Staircases.
- Upper walkways.
- Bridges.
- Tower access.
- Spawn areas.
- Health and armor pickups.

Bots should be able to navigate the entire arena, including elevated areas.

They should:

- Walk around obstacles instead of repeatedly running into them.
- Use stairs and bridges correctly.
- Vault over suitable low walls using existing movement mechanics.
- Navigate between different elevations.
- Avoid falling from walkways unnecessarily.
- Find alternative routes when blocked.
- Recover when stuck.

Precompute the navigation network where practical. Recalculate routes only when necessary rather than every frame.

## 7. Tactical combat behavior

Make bots capable of simple but convincing tactical decisions.

### Using cover

Bots should move behind nearby cover when:

- Reloading.
- Taking significant damage.
- Facing multiple opponents.
- Temporarily losing their firing opportunity.

They should periodically peek from behind cover and shoot when they have a clear line of sight.

### Flanking

Some bots should take alternative routes rather than approaching every opponent directly.

Use the existing side lanes and upper walkways to create opportunities for flanking.

### Searching

When opponents disappear, bots should investigate their last known location.

If the opponent cannot be found, continue searching nearby areas.

Do not give bots permanent access to hidden player coordinates.

### Teamwork

In team modes, bots should:

- Recognize friendly and hostile combatants.
- Avoid bunching together in one location.
- Spread across different lanes.
- Occasionally support nearby teammates.
- Avoid blocking friendly firing positions.
- Share basic last-known enemy information with nearby teammates.

Keep coordination simple and efficient.

## 8. Different bot personalities

Expand the current AI roster to eight named opponents.

- Viper: aggressive assault fighter.
- Ghost: cautious flanker.
- Blaze: fast close-range fighter.
- Reaper: patient marksman.
- Raven: defensive fighter who uses cover frequently.
- Wolf: balanced team-oriented fighter.
- Phantom: unpredictable mobile fighter.
- Spectre: prefers elevated positions and longer-range combat.

These should use one shared AI system with different behavior parameters rather than eight independently programmed systems.

Give each bot a recognizable appearance, clothing combination and name.

Use existing player models where affordable, with simplified detail for bots.

Team colors should make friendly and opposing combatants immediately recognizable.

## 9. Bot difficulty

Difficulty should affect intelligence, reaction time and accuracy rather than simply increasing health or damage.

Easy:
- Slower reactions.
- Lower shooting accuracy.
- Less effective cover usage.
- Predictable movement.
- Longer pauses between attacks.

Normal:
- Reasonable accuracy.
- Appropriate cover usage.
- Occasional flanking.
- Good navigation.
- Natural reaction times.

Hard:
- Faster but believable reactions.
- Better accuracy.
- More effective positioning.
- More frequent flanking.
- Better use of cover and alternative routes.

Bots should never have perfect aim, shoot through walls, instantly identify hidden players or react impossibly quickly.

All difficulties should remain fair.

## 10. Arena expansion and redesign

Improve the existing 76 × 56 m arena so it feels like a professionally designed multiplayer combat map.

Preserve its industrial scrapyard identity, but make the environment more visually detailed and tactically interesting.

Expand it modestly only if necessary to accommodate larger matches.

Retain the main lane, side lanes, elevated walkways and central tower, but improve the layout with:

- Partially accessible warehouses.
- Shipping container passages.
- Small office or control rooms.
- Loading areas.
- Burnt vehicle wrecks.
- Concrete barriers.
- Sandbag positions.
- Storage crates.
- Metal staircases.
- Elevated platforms.
- Narrow connecting corridors.
- Windows and firing openings.
- Additional routes between ground and upper levels.

Create a mixture of close-range, medium-range and longer-range combat opportunities.

Avoid excessive open spaces where players have nowhere to take cover.

Avoid excessive clutter that prevents movement.

Both teams should have approximately equal access to important routes and pickups, although the arena does not need to look perfectly symmetrical.

## 11. Arena graphics and atmosphere

Make Cinder Yard visually distinct from ordinary industrial areas.

Add:

- Weathered concrete.
- Rusted metal.
- Industrial wall textures.
- Detailed shipping containers.
- Damaged structures.
- Security fencing.
- Warning signs.
- Industrial lighting.
- Scattered rubble.
- Yellow and black hazard markings.
- Better shadows.
- Subtle ambient smoke or dust.
- Recognizable Cinder Yard entrance signage.

Improve the existing spectator area with a protected viewing platform overlooking the arena.

Keep graphics consistent with the upgraded Blender vehicles and character models.

Most environmental props should remain static.

## 12. Weapons and equipment

Preserve the current equal starting equipment.

Before the match, optionally allow players to select from a few balanced loadouts:

- Assault: rifle and pistol.
- Close quarters: shotgun or SMG and pistol.
- Marksman: existing precision weapon and pistol.

Reuse existing weapons and ammunition mechanics.

Keep the central sniper pickup, armor and health pickups, but improve their positioning and visibility.

Place equipment in locations that encourage players to move around the arena.

Bots should recognize and use useful pickups when appropriate.

Do not add a complicated weapon attachment or inventory system.

## 13. Improved combat presentation

Make fights feel more satisfying using existing combat effects.

Improve:

- Bot aiming animations.
- Weapon holding poses.
- Reload animations.
- Hit reactions.
- Muzzle flashes.
- Bullet impacts.
- Sparks when bullets strike metal.
- Dust when bullets strike concrete.
- Footstep sounds.
- Directional gunfire audio.
- Elimination feedback.

Bots should visibly aim toward opponents before firing.

Add subtle crouching or leaning behind cover if supported by the existing character animation system.

Avoid realistic blood effects or complicated ragdoll physics.

## 14. Match HUD and scoreboard

Create a dedicated lightweight Cinder Yard HUD.

Display:

- Round number.
- Remaining time.
- Team score or individual round wins.
- Remaining combatants.
- Health and armor.
- Ammunition.
- Recent eliminations.
- Friendly player indicators.

Add a compact scoreboard showing:

- Player and bot names.
- Team membership.
- Kills.
- Deaths.
- Assists, if straightforward.
- Round wins.

At the end of each round, clearly announce the winner.

At the end of the match, display the winning team or player and the top performers.

Use subtle countdown sounds and match-start effects.

## 15. Spawning and spectator improvements

Preserve protected spawn positions and alternating team sides.

Ensure:

- No opposing combatants spawn directly within sight of each other.
- Larger teams have enough separate spawn positions.
- Bots do not overlap at spawn.
- Weapons cannot be fired before the countdown ends.
- Spawn positions remain accessible from the navigation network.

Eliminated players should enter spectator mode for the remainder of the round.

Preserve the protected spectator stand.

If straightforward, allow eliminated players to switch between surviving teammates' cameras.

Prevent spectators from attacking or interfering with active combatants.

## 16. Multiplayer synchronization

Use one authoritative match state through the existing multiplayer architecture.

Synchronize:

- Participants.
- Selected settings.
- Team assignments.
- Bot positions and important actions.
- Countdown and round timer.
- Health and damage.
- Eliminations.
- Pickups.
- Round results.
- Final scoreboard.

Bots should be simulated by one designated authority rather than independently by every connected player.

Handle disconnects, host migration and canceled matches safely.

Do not allow ordinary city traffic, police responses or nonparticipating players to disrupt the match.

Disable cheat advantages inside the arena.

Restore normal player equipment, health, controls and gameplay state after leaving.

## 17. Performance requirements

This is still a lightweight browser game.

- Support up to eight bots without unnecessarily increasing ordinary city NPC populations.
- Reuse existing combat, weapon, animation and multiplayer systems.
- Stagger bot AI updates instead of updating all tactical decisions every frame.
- Cache cover positions and navigation routes.
- Limit unnecessary visibility checks.
- Reuse character models, textures and materials.
- Limit particles, audio sources and dynamic shadows.
- Stop all match-specific calculations when Cinder Yard is inactive.
- Clean up bots, projectiles, pickups and timers after every match.

Do not introduce an entirely new physics engine or expensive AI framework.

## 18. Implementation order

Phase 1:
- Fix bots shooting into walls.
- Improve navigation, cover usage and aiming behavior.
- Add eight configurable bots and difficulty settings.

Phase 2:
- Match configuration menu.
- Shared participation circle.
- Manual and automatic team selection.
- Free-for-all, team elimination and cooperative modes.
- Multiplayer synchronization.

Phase 3:
- Arena redesign.
- Improved graphics and atmosphere.
- Better equipment placement.
- Combat animations and effects.
- Scoreboard and spectator improvements.

Phase 4:
- Performance optimization.
- Regression testing.
- Multiplayer and AI testing.

Verify each phase before proceeding.

## 19. Testing requirements

Specifically test:

- Bots stop shooting when a solid wall blocks their weapon.
- Bots reposition to obtain a clear shot.
- Bots can navigate every lane, staircase and walkway.
- Bots do not target teammates.
- Bots use cover and reload appropriately.
- Bots do not permanently get stuck.
- Eight bots can participate without unacceptable performance loss.
- Two friends can each have three AI teammates.
- Multiple friends can cooperate against bots.
- Team selection and match settings synchronize correctly.
- Nonparticipating players remain unaffected.
- Disconnecting does not permanently break a match.
- Players can restart matches repeatedly without resource accumulation.
- Ordinary city gameplay works normally after leaving.

Run relevant automated and browser tests, but do not claim human gameplay testing unless it has actually occurred.

Preserve a recoverable version through GitHub.

The objective is to turn Cinder Yard into a genuinely entertaining, competitive multiplayer shooter within Drift District, with intelligent opponents, configurable matches, meaningful tactical decisions and a much more immersive environment.

Prioritize smarter bots and reliable combat over excessive cosmetic details. Avoid unnecessary architectural rewrites and excessive Claude Duet usage.
````
