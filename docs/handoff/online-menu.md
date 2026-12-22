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
QA follow-up: place the account summary through the account slot rather than overlaying the existing centered chip. check:menu now budgets eight rail rows when payday is present. Startup spike 160.5 ms in local smoke, startup passed in isolation.

33.6 (A-menus, Dec 22): the N menu is mounted, rewritten to host the game's own panels; the side list (SideMenu.jsx)
was retired for the MENU button. See docs/handoff/menus.md.

33.2 (A-econ): the top bar is mounted on the live HUD as `MoneyHud` (MainMenu.jsx, Cash/Bank from src/game/economy.js). The side list and N menu are still unmounted; what wiring them needs is in docs/handoff/money.md (HUD).
