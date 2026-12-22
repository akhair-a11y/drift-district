# The card lane: one place for pop-up cards (A-notify, branch a/notify-lane)

Before this, each pop-up card had its own fixed spot, and several sat over the HUD corners (check:menus listed them as
notes): crew invites and contact calls over the top-right column (clock, stars, weapon, objective checklist), raid alerts
over the top-left chips, first-time tips over the top-left column and the GPS strip on 720 px screens, and on phones in
landscape the key prompt over the speed display. Now every pop-up card draws in one lane.

## Where the lane is (src/ui/hud-layout.js `laneBox()`, its CSS in `edgeCss()`)
- **Desktop**: top centre, right under the money bar (top 62), 340 px wide, at most half the screen tall (and never down
  to the key prompt). It shares the centre column with the centred race / minigame cards, like the money bar does.
- **Phones, landscape**: between the GPS strip and the top-right column, from the top down to just above the key
  prompt. The top-left column stops short of it (at most 144 px + the GPS strip's width).
- **Phones, landscape, the key prompt** (`.ddprompt` on the prompt in DriftDistrict.jsx): right under the lane and above
  the speed column's budget, centred in the lane's width (it used to sit over the speed display and the minimap).
- **Phones, portrait**: there is no free space, so while a card shows (`#dd-notify-lane[data-shown]`) the top-left and
  top-right columns stop 150 px under the Menu / Jobs buttons (the objective checklist clips its later rows) and the lane
  takes the band under them, full width, down to the GPS strip. With no card the columns keep their full height.
- The lane scrolls if a card is taller than its room (a long crew picker on a phone), and it's hidden while empty.

## How cards behave (src/ui/notify-lane-core.js `createLane`, the `lane` singleton)
- Order: `PRIORITY` raidAlert 0, raidCard 1 (raid end / trespass cards), raidStatus 2 (your raid's progress), invite 10
  (crew picker, invite, late join, gather card), call 20 (contact calls), crew 25 (the crew strip while a job runs),
  tip 30 (first-time tips). The same kind: in the order they came. Posting a card again keeps its place.
- At most 2 cards show on a desktop and 1 on a phone (`MAX_SHOWN`, phone = `#touch-controls` on the page); the rest
  wait hidden and come up as cards above them go.
- Keys: only the top shown card that takes keys gets ENTER / BACKSPACE (`laneKey`, called from
  33-input-handlers.js before the old order). A raid alert with Defend takes ENTER (raid-live.js `raidKey`); invite
  cards take ENTER / BACKSPACE (mission-invites.js `inviteKey`); calls, tips, the crew strip and the raid status take
  none. A queued (hidden) card never gets a key. With no card that takes keys, the old order runs unchanged (inviteKey,
  then raidKey, e.g. BACKSPACE twice to call off your raid). A card's key hint ("ENTER accept · BACKSPACE decline",
  "Defend · ENTER") shows only while it has the keys.
- Waiting: a contact call in the queue keeps its 8 s until it shows (`createJobBoard({ held })`); a tip waits while the
  lane has no room for it, the same way it waits for the objective cards (`lane.fits("tip", "tip")` in tutorial.js).

## Using it
- React: `<LaneCard id kind keys>{(k) => card}</LaneCard>` from `src/ui/notify-lane.jsx` (a portal into the card's slot;
  `k.keys` true while the card has the keys). Give each card a stable id that includes its kind.
- Plain DOM (tutorial.js): `laneSlot(id, kind)` for the element to draw into, `laneShow(id, kind, on)`.
- Game modules import `notify-lane-core.js` (plain JS; node runs the game modules without JSX), never the .jsx.
- The cards keep their own roots, state and logic; only their place moved. The quick-travel fade (InviteHud), the
  raid hint and the board's raid prompt (RaidHud), menus and full-screen panels are not lane cards.

## Gate
`npm run check:notify` (in check:all): queue and priority, max shown, keys (the pure lane and the real game key handler),
each source draws in the lane (server render + sources), the lane and the landscape prompt never overlap a corner,
money, stars, the objective tracker or the prompt at 1280x720, 1366x768, 1920x1080, 2560x1440, 390x844, 844x390,
412x915, 915x412 (with and without a card), the CSS worked out at each size matches the model, and the lane element
(slots shown / hidden in order) on a stand-in DOM. `check:menus` now asserts the cards are in the lane (the old notes).

## Open
- Desktop: the lane shares the top centre with the race / minigame cards, the district name and the centre message; a
  card that comes up during a race sits over the race card. A follow-up could hold calls and tips while a race or
  minigame card shows.
- Phones in portrait: the key prompt still sits over the touch stick / buttons (not part of this change).
