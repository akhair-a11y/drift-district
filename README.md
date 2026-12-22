# Drift District

An open-world driving and action sandbox that runs in the browser: a 650 m city with traffic, pedestrians,
police, day/night and weather, a garage for tuning, weapons, and online rooms to play with friends.

## Play

Open the game link in any modern browser (Chrome, Edge, Firefox, Safari). Press **N** (or MENU, top left) for
the menu: Map, Jobs, Online, Garage, Homes, Stats, Style and Settings. **Esc** pauses into the settings and the full
list of controls. The car radio is on **.** (next station) and **,** (previous).

**With friends:** Esc → **Online** → **Create a room** → **Copy invite link**, and send it. Friends open the
link, type a name and press **Join**. No accounts needed; up to 8 players per room.

The first player in a room is the **host**: their game runs the shared city (time of day, weather, traffic
lights and traffic) and streams it to everyone else. If the host leaves, another player takes over automatically.

## How it's built

| Part | Where | What it does |
| --- | --- | --- |
| Game | `src/DriftDistrict.jsx`, `src/game/` | React + three.js (r128). The game modules are mapped in `ARCHITECTURE.md`. |
| Server | `worker/index.js` | Cloudflare Worker: serves the built game and runs each room as a Durable Object (WebSockets). |
| Deploy | `.github/workflows/deploy.yml` | Every push to `main` builds the game and deploys it to Cloudflare. |

Both the game and the room server run on Cloudflare's free plan.

## Run it locally

```bash
npm install
npm run serve      # builds the game and starts the local server at http://localhost:8787
```

`npm run dev` starts a quick dev server for the game alone (no online rooms).

## Deploying

Pushing to `main` deploys automatically. It needs two repository secrets
(Settings → Secrets and variables → Actions):

- `CLOUDFLARE_API_TOKEN`: an API token made from the "Edit Cloudflare Workers" template
- `CLOUDFLARE_ACCOUNT_ID`: your Cloudflare account ID

The live link is shown at the end of the deploy run (Actions tab), and looks like
`https://drift-district.<your-subdomain>.workers.dev`.
