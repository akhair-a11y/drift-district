# Draws the master layout JSON (scripts/plan-preview.mjs) as a top-down map. North (-z) is at the top.
# Usage: python3 scripts/plan-preview.py plan.json out.png [px]
import json, math, sys
from PIL import Image, ImageDraw, ImageFont, ImageFilter
J = json.load(open(sys.argv[1])); OUT = sys.argv[2]; PX = int(sys.argv[3]) if len(sys.argv) > 3 else 1600
X0, X1, Z0, Z1 = J["view"]; SS = 2; W = PX * SS; S = W / (X1 - X0)
def P(x, z): return ((x - X0) * S, (z - Z0) * S)
def font(sz, bold=True):
    for f in (["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"] if bold else []) + ["/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]:
        try: return ImageFont.truetype(f, int(sz))
        except Exception: pass
    return ImageFont.load_default()
def inpoly(x, z, P_):
    c = False; j = len(P_) - 1
    for i in range(len(P_)):
        xi, zi = P_[i]; xj, zj = P_[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi: c = not c
        j = i
    return c
KIND = {"downtown": (176, 172, 166), "midtown": (184, 180, 168), "apartments": (186, 182, 170), "entertainment": (190, 176, 170), "waterfront": (196, 188, 168),
        "beach": (226, 208, 160), "industrial": (168, 166, 160), "luxury": (150, 168, 112), "park": (112, 160, 92), "suburb": (156, 172, 118),
        "countryside": (184, 168, 122), "coast": (160, 162, 120)}
# ---- ground: colour by district, shaded by the heightfield ----
H = J["height"]; C = J["cell"]; nz = len(H); nx = len(H[0])
g = Image.new("RGB", (nx, nz))
px = g.load()
dists = J["districts"]
for j in range(nz):
    for i in range(nx):
        x = X0 + (i + 0.5) * C; z = Z0 + (j + 0.5) * C; h = H[j][i]
        if h < -2.2:
            d = min(1, (-2.2 - h) / 6); px[i, j] = (int(70 - 30 * d), int(140 - 40 * d), int(178 - 20 * d)); continue
        if h < -0.5:
            px[i, j] = (82, 150, 172); continue
        col = (150, 165, 120)
        for D in dists:
            if inpoly(x, z, D["poly"]): col = KIND[D["kind"]]; break
        if h < 1.2 and not any(inpoly(x, z, D["poly"]) for D in dists if D["kind"] in ("downtown", "midtown", "industrial")): col = tuple(int(a * 0.5 + b * 0.5) for a, b in zip(col, (226, 210, 164)))
        # hillshade (light from the north-west) and a touch of height tint
        hx = H[j][min(nx - 1, i + 1)] - H[j][max(0, i - 1)]; hz = H[min(nz - 1, j + 1)][i] - H[max(0, j - 1)][i]
        sh = max(0.55, min(1.3, 1 + (-hx - hz) * 0.09)) * (1 + h * 0.006)
        px[i, j] = tuple(max(0, min(255, int(c * sh))) for c in col)
img = g.resize((W, W), Image.BILINEAR)
dr = ImageDraw.Draw(img, "RGBA")
# lakes
for L in J["lakes"]:
    dr.polygon([P(x, z) for x, z in L["poly"]], fill=(74, 142, 176), outline=(220, 214, 180), width=int(1.2 * S))
    if L.get("island"): dr.polygon([P(x, z) for x, z in L["island"]], fill=(112, 160, 92))
# beach sand band along the beach shore and the coast outline
dr.line([P(x, z) for x, z in J["land"] + [J["land"][0]]], fill=(236, 224, 184), width=int(2 * S))
# ---- roads: sidewalk underlay, then asphalt, then centre markings ----
E = J["edges"]; CL = J["classes"]
def poly_line(pts, wid, col):
    pp = [P(x, z) for x, z in pts]
    dr.line(pp, fill=col, width=max(1, int(wid * S)), joint="curve")
    r = wid * S / 2
    for a in (pp[0], pp[-1]): dr.ellipse([a[0] - r, a[1] - r, a[0] + r, a[1] + r], fill=col)
for e in E:
    if e["cls"] in ("dirt", "walk"): continue
    if e["walk"] > 0: poly_line(e["pts"], e["w"] + 2 * e["walk"], (214, 210, 200))
    if e["bulb"]:
        x, z = e["pts"][-1]; r = (e["bulb"] + e["walk"]) * S; a = P(x, z); dr.ellipse([a[0] - r, a[1] - r, a[0] + r, a[1] + r], fill=(214, 210, 200))
for e in E:
    if e["cls"] == "walk": poly_line(e["pts"], e["w"], (232, 214, 170)); continue
    col = tuple(int(CL[e["cls"]]["col"][k:k + 2], 16) for k in (1, 3, 5))
    poly_line(e["pts"], e["w"], col)
    if e["bulb"]:
        x, z = e["pts"][-1]; r = e["bulb"] * S; a = P(x, z); dr.ellipse([a[0] - r, a[1] - r, a[0] + r, a[1] + r], fill=col)
for e in E:
    if e.get("tunnel"):
        a, b = e["tunnel"]; pts = [p for p, sv in zip(e["pts"], e["s"]) if a <= sv <= b]
        if len(pts) > 1:
            dr.line([P(x, z) for x, z in pts], fill=(30, 30, 34, 230), width=int((e["w"] + 4) * S))
            dr.line([P(x, z) for x, z in pts], fill=(250, 250, 250, 120), width=max(1, int(1 * S)))
for e in E:
    if e["cls"] in ("hw", "av"): dr.line([P(x, z) for x, z in e["pts"]], fill=(230, 200, 80), width=max(1, int(0.5 * S)))
# ---- roundabouts: a ring road round a green island ----
for R in J.get("roundabouts", []):
    a = P(R["x"], R["z"]); ro = (R["r"] + 6) * S; ri = (R["r"] - 5) * S
    dr.ellipse([a[0] - ro, a[1] - ro, a[0] + ro, a[1] + ro], fill=(68, 71, 78))
    dr.ellipse([a[0] - ri, a[1] - ri, a[0] + ri, a[1] + ri], fill=(112, 160, 92), outline=(214, 210, 200), width=int(1.5 * S))
# ---- trees ----
for x, z, k in J.get("trees", []):
    a = P(x, z); r = (2.2 if k == "p" else 3) * S
    dr.ellipse([a[0] - r, a[1] - r, a[0] + r, a[1] + r], fill=(46, 104, 52, 230) if k == "t" else (70, 130, 60, 230) if k == "p" else (120, 128, 70, 220))
# ---- Downtown blocks (old tower designs) and the triangles Harbor Boulevard leaves ----
for b in J.get("blocks", []):
    k = min(1.3, 0.8 + b["h"] / 250)
    col = (116, 124, 142) if b["kind"] == "tower" else (138, 120, 150)
    dr.polygon([P(x, z) for x, z in b["poly"]], fill=tuple(min(255, int(c * k)) for c in col), outline=(50, 50, 56))
# ---- building lots (rotated) and sites ----
BK = {"tower": (120, 128, 146), "block": (150, 140, 132), "apartment": (170, 150, 130), "venue": (172, 110, 140), "shopfront": (200, 150, 110),
      "house": (196, 120, 96), "mansion": (232, 232, 222), "warehouse": (124, 132, 140), "barn": (160, 90, 70)}
for p in J["parcels"]:
    c, s_ = math.cos(p["ang"]), math.sin(p["ang"]); w, d = p["w"] / 2, p["d"] / 2
    corners = [P(p["x"] + u * c - v * s_, p["z"] + u * s_ + v * c) for u, v in ((-w, -d), (w, -d), (w, d), (-w, d))]
    col = BK.get(p["kind"], (150, 150, 150)); k = min(1.25, 0.85 + p["h"] / 250)
    dr.polygon(corners, fill=tuple(min(255, int(a * k)) for a in col), outline=(60, 60, 64))
fs = font(8.5 * SS)
for st in J["sites"]:
    x0, z0 = P(st["x"] - st["w"] / 2, st["z"] - st["d"] / 2); x1, z1 = P(st["x"] + st["w"] / 2, st["z"] + st["d"] / 2)
    new = "new" in st
    dr.rectangle([x0, z0, x1, z1], fill=(250, 196, 70, 215) if new else (90, 190, 230, 215), outline=(30, 30, 36), width=2)
for h in J["heliports"]:
    a = P(h["x"], h["z"]); r = 7 * S
    dr.ellipse([a[0] - r, a[1] - r, a[0] + r, a[1] + r], fill=(60, 64, 70), outline=(250, 250, 250), width=2)
    dr.text(a, "H", fill=(255, 255, 255), font=font(9 * SS), anchor="mm")
# ---- names: sites, districts, roads ----
def label(xy, t, f, col=(20, 20, 24), halo=(255, 255, 255, 200)):
    dr.text(xy, t, fill=col, font=f, anchor="mm", stroke_width=max(2, SS * 2), stroke_fill=halo)
for st in J["sites"]:
    if not st["name"]: continue
    t = st["name"]
    if len(t) > 11 and " " in t:
        sp = [i for i, c in enumerate(t) if c == " "]; m = min(sp, key=lambda i: abs(i - len(t) / 2)); t = t[:m] + "\n" + t[m + 1:]
    x, z = P(st["x"], st["z"])
    dr.multiline_text((x, z), t, fill=(20, 20, 24), font=fs, anchor="mm", align="center", stroke_width=SS * 2, stroke_fill=(255, 255, 255, 200), spacing=0)
fd = font(15 * SS)
DLAB = {"downtown": (132, -192), "beach": (40, 316), "docks": (270, -330), "vista": (-170, -300), "park": (-170, -150), "drycreek": (-400, -170), "sunset": (-200, 100), "marina": (262, 110), "neon": (130, 160), "eastridge": (300, -80), "midtown": (-6, -186), "northgate": (100, -222), "lantern": (-380, 320)}
for D in dists:
    if D["id"] in DLAB: label(P(*DLAB[D["id"]]), D["name"], fd, col=(255, 255, 255), halo=(30, 30, 40, 200))
fr = font(7.5 * SS, bold=False); seen = set()
for e in E:
    if not e["name"] or len(e["pts"]) < 6: continue
    key = e["name"]
    pts = e["pts"]; m = pts[len(pts) // 2]; n2 = pts[min(len(pts) - 1, len(pts) // 2 + 2)]
    if (key, round(m[0] / 120), round(m[1] / 120)) in seen: continue
    seen.add((key, round(m[0] / 120), round(m[1] / 120)))
    ang = -math.degrees(math.atan2(n2[1] - m[1], n2[0] - m[0]))
    if ang > 90: ang -= 180
    if ang < -90: ang += 180
    tw = int(fr.getlength(key)) + 8; th = int(11 * SS)
    t = Image.new("RGBA", (tw, th)); ImageDraw.Draw(t).text((tw / 2, th / 2), key, fill=(255, 255, 255), font=fr, anchor="mm", stroke_width=SS, stroke_fill=(20, 20, 20))
    t = t.rotate(ang, expand=True, resample=Image.BICUBIC); a = P(*m)
    img.paste(t, (int(a[0] - t.width / 2), int(a[1] - t.height / 2)), t)
# ---- scale bar, north arrow, legend, numbers ----
st = J["stats"]
box = [12 * SS, W - 150 * SS, 470 * SS, W - 12 * SS]
dr.rectangle(box, fill=(255, 255, 255, 225), outline=(40, 40, 40))
fl = font(9 * SS, bold=False); y = box[1] + 8 * SS
for t in ["DRIFT DISTRICT  master layout v1  (north up)", f"roads {st['roadKm']} km, {len(J['nodes'])} junctions, steepest road {round(st['maxGrade'] * 100)}%",
          f"regular grid: {round(st['gridRoadShare'] * 100)}% of road length, {round(st['gridLotShare'] * 100)}% of built-up land",
          f"{st['parcels']} building lots, {st['blocks']} Downtown blocks, {len(J['sites'])} sites (blue = existing place moved, yellow = new)", "grey road = street, darker = avenue/highway (yellow line), brown = dirt, black = tunnel", "H = heliport, green circles = roundabouts and trees, sand = beach and park paths"]:
    dr.text((box[0] + 8 * SS, y), t, fill=(20, 20, 20), font=fl); y += 14 * SS
sx = W - 230 * SS; sy = W - 30 * SS
dr.rectangle([sx, sy, sx + 100 * S, sy + 5 * SS], fill=(20, 20, 20)); dr.text((sx + 50 * S, sy - 8 * SS), "100 m", fill=(20, 20, 20), font=fl, anchor="mm")
img = img.resize((PX, PX), Image.LANCZOS)
img.save(OUT)
print("saved", OUT)
