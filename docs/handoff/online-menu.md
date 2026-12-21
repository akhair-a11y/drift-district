# 33.6 edge HUD and district menu

C-ui, branch c/ui-33-6 only until 33.2. MainMenu accepts viewport dimensions,
touch, guest, wallet, level/xp/next, two events, payday, suggestion, contextual
hints, panel nodes and an onOpenChange input-lock callback. Panel keys are jobs,
gunshop, style, garage, home, crew, police and settings. Shop hosts gunshop and style.
Money stays hidden for guests. The rail collapses above the map on short screens.
Run check:menu for server-rendered markup, key decisions and computed layout bounds.

For integration, claim the real HUD hook, connect the trusted balance mirror and
existing panels in embedded mode, coordinate input focus with game controls, and
verify key conflicts and mobile safe areas. Do not mount alongside duplicate HUD
elements. Layout checks are headless and use injected content. Real panels, gameplay
focus and visual placement need verification after wiring.
