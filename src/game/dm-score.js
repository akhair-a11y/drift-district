// Names can come from peers. Keep them in text nodes even in the HTML activity HUD.
export const safe = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
const color = ["#ece8dc", "#93c5fd", "#fda4af"];
export function scoreboard(list, totals, final = false) {
  const sorted = [...list].sort((a,b) => b.wins-a.wins || b.kills-a.kills || a.deaths-b.deaths);
  const first = sorted[0];
  if (!first) return "";
  let title = "";
  if (final) {
    const winner = first.team ? totals[1] === totals[2] ? "" : totals[1] > totals[2] ? "BLUE" : "RED"
      : sorted[1]?.wins === first.wins && sorted[1].kills === first.kills ? "" : safe(first.name);
    const best = Math.max(...list.map(f => f.kills));
    title = `<b>${winner ? winner + " · CHAMPION" : "DRAW"}</b>`;
    if (best) title += `<div>Most kills · ${sorted.filter(f => f.kills === best).map(f => safe(f.name)).join(" / ")} · ${best}</div>`;
  }
  const rows = sorted.map(f => `<tr style="color:${color[f.team]};opacity:${f.alive || final ? 1 : .65}">
    <td style="text-align:left;max-width:16ch;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${safe(f.name)}</td>
    <td>${["—","Blue","Red"][f.team]}</td><td>${f.kills}</td><td>${f.deaths}</td><td>${f.wins}</td></tr>`).join("");
  return `<div style="max-height:${final ? 65 : 44}vh;overflow:auto;font:600 12px/1.35 ui-monospace,monospace;color:#ece8dc">
    ${title}<table style="width:100%;min-width:220px;text-align:right;border-spacing:4px 0">
    <thead style="color:#c8b48a"><tr><th style="text-align:left">FIGHTER</th><th>SIDE</th><th>K</th><th>D</th><th>W</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
}
