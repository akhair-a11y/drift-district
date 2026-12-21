/*
  Online plan stage 32.1: live copies of the shared world ("world:main").

  Pressing Play or Join World connects to /ws/WORLD with no room code. Live copies reuse the existing Room Durable
  Object under deterministic codes WORLD1, WORLD2, ... (each capped at 8 players). A client is routed to the lowest
  copy with room: Room.fetch checks the cap synchronously before accepting the socket and replies HTTP 409 when the
  overflow header is set, so concurrent 8th/9th joins can never overfill a copy or rely on a stale lobby count.

  Private and public player rooms (/ws/<CODE>) remain available for testing and never pass through here.
*/
export const WORLD_ID = "world:main";
export const WORLD_ROUTE = "WORLD";
export const WORLD_COPY_PREFIX = "WORLD";
export const WORLD_MAX_COPIES = 50;
export const WORLD_OVERFLOW_HEADER = "x-dd-world-overflow";
export const WORLD_COPY_HEADER = "x-dd-world-copy";

export function worldCopyCode(n) {
  return `${WORLD_COPY_PREFIX}${n}`;
}

export function isWorldRoute(code) {
  return code === WORLD_ROUTE;
}

// matches WORLD1..WORLD999 (fits inside the 8-char room code limit)
export function parseWorldCopy(code) {
  const m = /^WORLD([1-9]\d{0,2})$/.exec(String(code || ""));
  return m ? Number(m[1]) : 0;
}

// forward a /ws/WORLD upgrade request to the first live copy with a free slot
export async function joinWorldCopy(req, env) {
  const url = new URL(req.url);
  for (let copy = 1; copy <= WORLD_MAX_COPIES; copy++) {
    const code = worldCopyCode(copy);
    const targetUrl = `${url.origin}/ws/${code}${url.search}`;
    const headers = new Headers(req.headers);
    headers.set(WORLD_OVERFLOW_HEADER, "1");
    headers.set(WORLD_COPY_HEADER, String(copy));
    const fwd = typeof Request === "function" && req instanceof Request
      ? new Request(targetUrl, { method: req.method, headers })
      : { url: targetUrl, method: req.method, headers };
    const res = await env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(fwd);
    if (res.status !== 409) return res;
  }
  return new Response(JSON.stringify({ ok: false, error: "All world copies are full." }), {
    status: 503,
    headers: { "content-type": "application/json", "cache-control": "no-store" },
  });
}
