# 33.6 The N menu and the clean edge layout (A-menus, branch a/menus-n)

The owner's ask (Dec 21): "similar layout and not clustered and easy to access", one menu that reaches everything,
a HUD that isn't cluttered, one style. Our own look (hudTheme.js tokens, Inter, Lucide icons); nothing copied.

## What players get
- **N** opens one full-screen menu with tabs: **Map, Jobs, Online, Garage, Homes, Stats, Style, Settings**. N again,
  Esc, the X or a click outside closes it. The MENU button (top left, shows `N`) and the phone's Menu button open it
  too; the online room chip opens it on Online. ← / → on the tab strip move between tabs. It opens on the last tab used
  (Map the first time).
- Guests (signed out) see Map, Jobs, Online, Stats, Style, Settings: no Garage or Homes tab and no money. Signed-in
  players see Cash and Bank in the menu's header.
- While it's open the game takes no input (like the pause menu: offline the world waits, online it keeps going).
- **Esc** still pauses into the settings menu (unchanged); **M** the full map, **O** the job board, **E** use.
- **The radio moved from N to `.` (next station) and `,` (previous; SHIFT + `.` too).** A custom radio key set in
  Settings > Controls still works. Settings > Controls shows N (menu) on top and the radio on `. ,`; the Audio tab
  says `.` too.

## What each tab hosts (src/ui/menu-panels.jsx: the existing panels, as they are)
| Tab | Panel | Notes |
| --- | --- | --- |
| Map | `GpsPanel` (new `embedded` prop) + "Open the full map (M)" | the same place list as on the full map |
| Jobs | `JobBoardPanel` (job-board.jsx) with the missions engine | the same board as O; starting a job closes the menu |
| Online | `OnlinePanel` | rooms, world, crew, passive, stats/boards rows, the admin row for flagged admins |
| Garage | your cars, boats, helicopters from `owned-cars.js menuRows` / `owned-craft.js craftRows` | Call it (`callCar`, closes the menu) and Claim insurance work here; take-out stays at the garage door, registering at Clean Plates |
| Homes | motel + apartments you own (`safe-homes.js SH.rows`) + guarded homes (`own.homes`) | Route sets the GPS (`gps.js gpsTo("home:id")` or the safe home's entrance); vault, laptop (security, selling) and bed stay inside the home |
| Stats | `StatsScreen` + `Leaderboards` | guests: sign-in note, no request |
| Style | `CharacterPanel` | the full look studio stays at the clothes shops |
| Settings | `SettingsMenu` (the pause menu itself, inside the tab) | its own sub-tabs; opens on Graphics |

Only the open tab's function runs; shut, the menu isn't rendered. The only always-on piece is one keydown listener.

## Keys, in detail (DriftDistrict.jsx, MainMenu.jsx `menuKey`)
- The N listener is a window keydown listener added in an effect declared before the game's init effect, so it runs
  before `33-input-handlers.js`. Capture listeners (job board, shops, ATM, homes) run before it and keep their keys.
- N does nothing (stays with the game) before play starts, over the pause menu, the sign-in screen, the full map, the
  gun shop, the look studio, the garage, the carry panel, a home's or garage door's menu, the free camera, a wrestling
  match (N is a match key) or while you're down (`menu-panels.jsx gameBusy`), and when a custom key binding gives N
  to another action.
- The phone Menu button sends N (or Esc while any menu is open). It shows only over the pause menu; the N menu has its
  own close button.
- config.js still lists the radio's default as `KeyN` (config.js is B-chars' claim). Behaviour doesn't depend on it:
  37-audio.js ignores a bare N and listens for `.` / `,`. Follow-up for whoever holds config.js: set the radio's
  default to `Period` in `BIND_DEFS`, add a `["menu", "Menu (all tabs)", "KeyN"]` row and fix the CONTROLS text
  ("Next radio station (SHIFT + it: previous)"); then drop the `. ,` display special case in ControlsPanel.jsx.

## The edge layout (src/ui/hud-layout.js)
Six places: top left (MENU, money on small screens, room chip, crew, hints, race controls), top right (FPS + clock on
one row, camera chip, stars, weapon card, objective checklist), bottom right (radio, race dash, speed), bottom left
(GPS strip, minimap, vitals), top centre (money bar, district name, race / minigame cards), bottom centre (prompt).
- Each corner column has a height budget (`edgeCss()`: CSS max-height + clip) from the minimap's size, so whatever a
  column holds it can't reach the next one or the minimap. Overflow is clipped at the bottom of a column (the objective
  checklist's later rows first on short screens).
- Centred cards are at most 460 px wide (race card, minigame card, district name, prompt, centre message wraps).
- The race controls moved from a fixed spot (left 16, top 120, over the chips) into the top-left column.
- FPS and the clock share a row; the camera chip shows for 2.5 s after a camera change, then fades.
- Phones: the top-right column starts under the Menu / Jobs buttons; landscape: the speed column sits left of the
  touch buttons; portrait: it sits above them (160 px wide) and the minimap stack moves up above the stick.
- `check:menus` works out every box at 1280x720, 1366x768, 1920x1080, 2560x1440 and phones (390x844, 844x390,
  412x915, 915x412) and checks no two overlap, with the numbers read from the real components.

## Open: parts owned by other lanes that can still sit over the corners
`check:menus` prints these as notes (not failures). Each is its own React root or DOM element:
- Invite card (`InviteHud.jsx`, right 16, top 96) and contact call cards (`job-board.jsx`, right 16, top 64): over the
  top-right column (clock, stars, weapon, objective). Suggested: one notification lane, e.g. top centre under the
  money bar (top 64, 320 px, stacked), or below the top-right column.
- Raid alerts (`RaidHud.jsx RaidAlerts`, left 16, top 120): over the top-left column's chips. Suggested: the
  top-centre lane, or join the top-left column.
- First-time tips (`tutorial.js`, left 16, top 38%): on 720 px screens over the top-left column and the GPS strip.
- On phone landscape the key prompt (bottom 100, centred) can sit over the speed column while driving.

## Retired
- `SideMenu.jsx` (the C-ui side list, never mounted): the MENU button and N replace it (one entry instead of eight
  always-on rows, the owner's "not clustered"). `MainMenu.jsx`'s old unmounted `MainMenu` was rewritten as this menu.
