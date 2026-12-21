# 37.6 jobs, UI preparation

Branch c/jobs-37-6, no gameplay imports. JobMenu renders the jobs panel for C-ui
33.6. Server supplies jobs, serverNow in milliseconds, reserve(id) and refresh().
Rows have id, name, description, crew, tab, group, risk, tags, payout, xp, status
and optionally until (server ms) or unlock. Timers request a new listing. Only
a server ready state enables a request. No client award code. Test check:jobmenu.

Before release adapt fields to 37.1, wire to the district menu, add server XP,
level and reputation enforcement with the mission owner and extend the check to
finished, failed and replayed claims. Verify pointer, keyboard and touch in-game.
