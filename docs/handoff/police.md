# Police officers on foot (B1, A-bugs, Dec 21 2026)

Branch `a/bugs-copcap`. Gate: `check:copcap` (`scripts/check-cop-cap.mjs`, about 90 s: 10 simulated minutes at 5 stars).

- `footCap(stars)` in `src/game/12-police.js`: officers on foot are capped at `STAR_COPS[stars] * 2 + 2` (5 stars: 10).
- `deployOfficers`: under the cap a car's officers are the farthest civilians (as before). At the cap they come from
  the farthest officer more than 60 m away and out of view (`spareOfficer`), so the city keeps its civilians. With no
  spare officer the car stays parked as deployed and nobody gets out.
- Each car remembers its officers in `v.ai.crew`. When `updateLaw` (`14-law-loop.js`) clears a deployed car,
  `sendOfficersHome(v)` turns its officers who are 60 m+ away and out of view back into pedestrians.
- Before: 24-44 officers on foot near you after 10 minutes. After: 10 at most, 34 of 44 people stay civilians.
- Police gates rerun locally and passing: cops, law, policelife, chase, dispatch, copnet, manhunt, pvr, deathmatch, heist.
