# Blender car kit for Drift District: builds a car model from a spec file in tools/blender/cars/.
#
#   blender -b --factory-startup -P tools/blender/car_kit.py -- SPEC OUT.glb [PREVIEW.png [WIDTH [VIEWS]]]
#
# SPEC is a car name (tools/blender/cars/<name>.py). The spec holds numbers only: body profiles, glasshouse, door cuts,
# lamps, intakes and trim. This file turns them into the same set of parts the Ayan GT has (tools/blender/ayan_gt.py,
# the first car, kept as it is), so the game's reader (src/game/car-model.js) handles every car the same way:
#   objects  Body Cabin DoorFL DoorRL DoorFR DoorRR Trim Chrome LampL LampR Tail Dash (Rim Tyre if the spec has wheels)
#   materials paint glass trim chrome cabin housing lamp_head lamp_tail lamp_glow (rim_face rim_lip rim_dark disc tyre)
# Coordinates in the specs are GAME units and axes (metres; x = car's left, y = up, z = forward), converted with G().
import bpy, bmesh, math, sys, os
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SPEC = argv[0] if argv else "sedan"
OUT = argv[1] if len(argv) > 1 else f"/tmp/{SPEC}.glb"
PREVIEW = argv[2] if len(argv) > 2 else None
S = {}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "cars", SPEC + ".py")).read(), S)


def G(x, y, z):
    return Vector((x, -z, y))


def to_game(v):
    return (v.x, v.z, -v.y)


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene

# ---------------------------------------------------------------- materials (names are what the game reads)
MATS = {}


def lin(c):
    return tuple(((x / 255.0) ** 2.2) for x in c)


def mat(name, rgb, metal=0.0, rough=0.5, emit=None, alpha=1.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*lin(rgb), 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if emit:
        b.inputs["Emission Color"].default_value = (*lin(emit), 1)
        b.inputs["Emission Strength"].default_value = 4.0
    if alpha < 1:
        b.inputs["Alpha"].default_value = alpha
        m.blend_method = "BLEND"
    if name == "paint":
        b.inputs["Coat Weight"].default_value = 1.0
        b.inputs["Coat Roughness"].default_value = 0.05
    MATS[name] = m
    return m


mat("paint", S.get("PAINT", (40, 70, 140)), 0.6, 0.28)
mat("glass", (12, 18, 26), 0.6, 0.04, alpha=0.55)
mat("trim", (23, 25, 31), 0.0, 0.62)
mat("chrome", (223, 227, 234), 1.0, 0.12)
mat("cabin", (27, 29, 34), 0.1, 0.75)
mat("housing", (70, 74, 82), 1.0, 0.25)
mat("lamp_head", (255, 241, 201), emit=(255, 241, 201))
mat("lamp_tail", (48, 6, 10), emit=(255, 34, 51))
mat("lamp_glow", (200, 12, 20), emit=(255, 20, 30))
mat("rim_face", (185, 189, 198), 0.85, 0.28)
mat("rim_lip", (215, 218, 226), 1.0, 0.15)
mat("rim_dark", (40, 40, 44), 0.4, 0.5)
mat("disc", (95, 95, 100), 0.9, 0.35)
mat("tyre", (24, 25, 28), 0.0, 0.95)


def new_obj(name, bm, mats):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(MATS[m])
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def smooth(ob, angle=40):
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.use_auto_smooth = True
    ob.data.auto_smooth_angle = math.radians(angle)


def apply_mods(ob):
    bpy.context.view_layer.objects.active = ob
    for md in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)


def pchip(table):
    """smooth 1-D profile through (x, y) points: monotone cubic, no overshoot"""
    xs = [p[0] for p in table]
    ys = [p[1] for p in table]
    n = len(xs)
    h = [xs[i + 1] - xs[i] for i in range(n - 1)]
    d = [(ys[i + 1] - ys[i]) / h[i] for i in range(n - 1)]
    m = [0.0] * n
    m[0], m[-1] = d[0], d[-1]
    for i in range(1, n - 1):
        if d[i - 1] * d[i] <= 0:
            m[i] = 0.0
        else:
            w1, w2 = 2 * h[i] + h[i - 1], h[i] + 2 * h[i - 1]
            m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i])

    def f(x):
        if x <= xs[0]:
            return ys[0]
        if x >= xs[-1]:
            return ys[-1]
        i = 0
        while xs[i + 1] < x:
            i += 1
        t = (x - xs[i]) / h[i]
        t2, t3 = t * t, t * t * t
        return ((2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h[i] * m[i]
                + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h[i] * m[i + 1])
    return f


def catmull(pts, sub=10):
    P = [pts[0]] + pts + [pts[-1]]
    out = []
    for i in range(1, len(P) - 2):
        p0, p1, p2, p3 = P[i - 1], P[i], P[i + 1], P[i + 2]
        for s in range(sub):
            t = s / sub
            t2, t3 = t * t, t * t * t
            out.append(tuple(0.5 * (2 * p1[k] + (-p0[k] + p2[k]) * t + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2
                                    + (-p0[k] + 3 * p1[k] - 3 * p2[k] + p3[k]) * t3) for k in range(2)))
    out.append(pts[-1])
    return out


def resample(poly, n):
    L = [0.0]
    for i in range(1, len(poly)):
        L.append(L[-1] + math.dist(poly[i], poly[i - 1]))
    tot = L[-1]
    out = []
    j = 0
    for k in range(n):
        s = k / (n - 1) * tot
        while j < len(L) - 2 and L[j + 1] < s:
            j += 1
        seg = L[j + 1] - L[j] or 1
        a = (s - L[j]) / seg
        out.append((poly[j][0] + (poly[j + 1][0] - poly[j][0]) * a, poly[j][1] + (poly[j + 1][1] - poly[j][1]) * a))
    return out


# ---------------------------------------------------------------- the body: lofted cross-sections, tail to nose
W, YB, SH, YF, YC, CABIN = (pchip(S[k]) for k in ("W", "YB", "SH", "YF", "YC", "CABIN"))
Z0, Z1 = S["Z0"], S["Z1"]           # tail, nose
WZ, WR, WX = S["WZ"], S["WR"], S["WX"]
ZR, ZF = S.get("WZ_REAR", -WZ), WZ   # rear and front axle
HALF = 16


def section(z):
    w, yb, yf, yc = W(z), YB(z), YF(z), YC(z)
    H = yf - yb
    sh = yb + SH(z) * H
    k = CABIN(z)   # beside the seats the top corner is squarer, so a seated driver's shoulders clear it (seat fit)
    ctrl = [(0, yb), (0.5 * w, yb), (0.84 * w, yb + 0.012 * H / 0.65), (0.95 * w, yb + 0.12 * H), (w, sh),
            (0.988 * w, sh + 0.45 * (yf - sh)), ((0.94 + 0.018 * k) * w, yf - 0.03 * H), ((0.83 + 0.05 * k) * w, yf),
            (0.58 * w, 0.45 * yf + 0.55 * yc), (0.28 * w, yc + 0.004), (0, yc)]
    return resample(catmull(ctrl), HALF)


def zstations():
    e = 0.09
    zs = [Z0, Z0 + 0.015, Z0 + 0.035, Z0 + 0.06, Z1 - 0.06, Z1 - 0.035, Z1 - 0.015, Z1]
    n = S.get("STATIONS", 30)
    for i in range(n + 1):
        zs.append(Z0 + e + (Z1 - Z0 - 2 * e) * i / n)
    for c in (ZR, ZF):
        for dz in (-0.55, -0.4, -0.25, -0.1, 0.1, 0.25, 0.4, 0.55):
            zs.append(c + dz)
    zs += S.get("EXTRA_Z", [])
    zs = sorted(set(round(z, 4) for z in zs if Z0 <= z <= Z1))
    out = []
    for z in zs:
        if not out or z - out[-1] > 0.035 or z in (Z0, Z1):
            out.append(z)
    return out


def loft(zs, sec_fn, mat_fn=None):
    bm = bmesh.new()
    loops = []
    for z in zs:
        right = sec_fn(z)
        full = right + [(-x, y) for (x, y) in reversed(right[1:-1])]
        loops.append([bm.verts.new(G(x, y, z)) for (x, y) in full])
    n = len(loops[0])
    for i in range(len(loops) - 1):
        a, b = loops[i], loops[i + 1]
        for j in range(n):
            f = bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
            if mat_fn:
                f.material_index = mat_fn(j, n, 0.5 * (zs[i] + zs[i + 1]))
    bm.faces.new(loops[0])
    bm.faces.new(loops[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


body_bm = loft(zstations(), section)

# doors: skins cut out of the body sides on the game's own hinge lines (front and rear on each side, or one a side)
DOOR_Z = S["DOOR_Z"]
DOOR_Y = S["DOOR_Y"]
for zc in sorted(set(z for r in DOOR_Z.values() for z in r)):
    bmesh.ops.bisect_plane(body_bm, geom=body_bm.verts[:] + body_bm.edges[:] + body_bm.faces[:], plane_co=G(0, 0, zc), plane_no=(0, 1, 0))
for yc in DOOR_Y:
    bmesh.ops.bisect_plane(body_bm, geom=body_bm.verts[:] + body_bm.edges[:] + body_bm.faces[:], plane_co=G(0, yc, 0), plane_no=(0, 0, 1))
body_bm.normal_update()


def door_faces(bm, side, which):
    z0, z1 = DOOR_Z[which]
    out = []
    for f in bm.faces:
        c = f.calc_center_median()
        gx, gy, gz = to_game(c)
        if side * gx > 0.5 and DOOR_Y[0] < gy < DOOR_Y[1] and z0 < gz < z1 and side * f.normal.x > 0.35:
            out.append(f)
    return out


door_objs = {}
for side, sname in ((1, "L"), (-1, "R")):
    for which in DOOR_Z:
        faces = door_faces(body_bm, side, which)
        dbm = bmesh.new()
        vmap = {}
        for f in faces:
            vs = []
            for v in f.verts:
                if v not in vmap:
                    vmap[v] = dbm.verts.new(v.co)
                vs.append(vmap[v])
            dbm.faces.new(vs)
        bmesh.ops.recalc_face_normals(dbm, faces=dbm.faces)
        if sum(f.normal.x for f in dbm.faces) * side < 0:
            bmesh.ops.reverse_faces(dbm, faces=dbm.faces)
        ob = new_obj("Door" + which + sname, dbm, ["paint", "trim"])
        sm = ob.modifiers.new("solid", "SOLIDIFY")
        sm.thickness = 0.028
        sm.offset = -1.0
        sm.use_rim = True
        sm.use_even_offset = True
        door_objs[which + sname] = ob
        bmesh.ops.inset_region(body_bm, faces=faces, thickness=0.005, depth=-0.032, use_even_offset=True)

bmesh.ops.recalc_face_normals(body_bm, faces=body_bm.faces)
body = new_obj("Body", body_bm, ["paint", "cabin", "trim", "housing"])
body_bvh = None


def refresh_bvh():
    global body_bvh
    body_bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())


refresh_bvh()


def hit(origin, direction):
    o, d = G(*origin), G(*direction)
    loc, nrm, idx, dist = body_bvh.ray_cast(o, d.normalized(), 10)
    if loc is None:
        raise RuntimeError(f"no body surface from {origin} along {direction}")
    return loc, nrm


def box_bm(bm, center, axes, size):
    """an oriented box: axes = (u, v, w) unit vectors in Blender space, size = full extents along them"""
    u, v, w = axes
    hs = [s / 2 for s in size]
    vs = []
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (-1, 1):
                vs.append(bm.verts.new(center + u * sx * hs[0] + v * sy * hs[1] + w * sz * hs[2]))
    idx = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    return [bm.faces.new([vs[i] for i in q]) for q in idx]


def gbox(bm, c, size):
    """an axis-aligned box in game coordinates (centre, full size)"""
    return box_bm(bm, G(*c), (X, Z, -Y), size)


def cyl_bm(bm, a, b, r, seg=24):
    ax = (b - a).normalized()
    t = ax.orthogonal().normalized()
    s = ax.cross(t)
    ra, rb = [], []
    for k in range(seg):
        ang = 2 * math.pi * k / seg
        off = (t * math.cos(ang) + s * math.sin(ang)) * r
        ra.append(bm.verts.new(a + off))
        rb.append(bm.verts.new(b + off))
    fs = []
    for k in range(seg):
        fs.append(bm.faces.new((ra[k], ra[(k + 1) % seg], rb[(k + 1) % seg], rb[k])))
    fs.append(bm.faces.new(ra[::-1]))
    fs.append(bm.faces.new(rb))
    return fs


def boolean(target, cutter_bm, mat_name, name):
    bmesh.ops.recalc_face_normals(cutter_bm, faces=cutter_bm.faces)
    cut = new_obj(name, cutter_bm, [mat_name])
    md = target.modifiers.new(name, "BOOLEAN")
    md.operation = "DIFFERENCE"
    md.solver = "EXACT"
    md.object = cut
    md.material_mode = "TRANSFER"
    apply_mods(target)
    bpy.data.objects.remove(cut)


X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))

# ---------------------------------------------------------------- cutters: wheel arches, lamp pockets, grilles and intakes
c = bmesh.new()
for zc in (ZF, ZR):
    for s in (1, -1):
        cyl_bm(c, G(s * S["ARCH_IN"], WR, zc), G(s * 1.60, WR, zc), S["AR"], 40)
boolean(body, c, "trim", "arches")
refresh_bvh()


def surface_frame(x, y, zdir):
    """a point on the nose (zdir -1: ray going back from in front) or tail (zdir +1), with a horizontal outward normal"""
    p, n = hit((x, y, -3.0 * zdir), (0, 0, zdir))
    nh = Vector((n.x, n.y, 0))
    nh = nh.normalized() if nh.length > 1e-4 else Vector((0, -zdir, 0)) * -1
    return p, nh, Z.cross(nh).normalized()


LAMPS = {}
for s in (1, -1):
    for key, spec, zdir in (("head", S["HEAD"], -1), ("tail", S["TAIL"], 1)):
        p, nh, t = surface_frame(s * spec["x"], spec["y"], zdir)
        LAMPS[(key, s)] = (p, nh, t)
        size = spec["size"]
        c = bmesh.new()
        tilt = Matrix.Rotation(-s * spec.get("tilt", 0.0), 3, nh)
        box_bm(c, p + nh * (size[2] / 2 - spec.get("sink", 0.03)), (tilt @ t, tilt @ Z, nh), size)
        boolean(body, c, "housing" if key == "head" else "trim", "lamp")
refresh_bvh()

for cut in S.get("CUTS", []):
    for s in ((1, -1) if cut.get("mirror") else (1,)):
        x = s * cut["x"]
        if cut["at"] in ("front", "rear"):
            p, nh, t = surface_frame(x, cut["y"], -1 if cut["at"] == "front" else 1)
            axes = (t, Z, nh)
        else:   # "top": from above, at (x, z)
            p, n = hit((x, 3.0, cut["z"]), (0, -1, 0))
            nh = Vector((0, 0, 1))
            axes = (X, -Y, Z)
        c = bmesh.new()
        box_bm(c, p + nh * cut.get("push", 0.0), axes, cut["size"])
        boolean(body, c, cut.get("mat", "trim"), "cut")
refresh_bvh()

# the deck inside the glasshouse is dark cabin (seen through the windows), not body paint
GL_FRONT, GL_REAR = S["GL_FRONT"], S["GL_REAR"]
for f in body.data.polygons:
    gx, gy, gz = to_game(f.center)
    if f.material_index == 0 and gy > S["DECK_Y"] and GL_REAR + 0.04 < gz < GL_FRONT - 0.04 and abs(gx) < S["DECK_X"] and f.normal.z > 0.3:
        f.material_index = 1
smooth(body)

# ---------------------------------------------------------------- glasshouse: one closed shell (seat fit needs closed parts)
HT, BW = pchip(S["HT"]), pchip(S["BW"])
BELT, BASE, TUMBLE = S["BELT"], S["BELT"] - 0.07, S.get("TUMBLE", 0.26)
ROOF_PAINT = S.get("ROOF_PAINT")      # (z0, z1): painted roof panel; the rest of the top is glass (screens)
SIDE_GLASS = S["SIDE_GLASS"]          # (z0, z1): side window run
PILLARS = S.get("PILLARS", [0.0])     # z of painted pillars between side windows


def glass_section(z):
    top, bw = HT(z), BW(z)
    h = max(top - BELT, 0.004)
    tw = bw - TUMBLE * h
    crown = S.get("CROWN", 0.016) * min(1.0, h / 0.3)
    return [(0, BASE), (bw - 0.02, BASE), (bw, BASE + 0.04), (bw, BELT), (bw - 0.30 * 0.45 * h, BELT + 0.45 * h),
            (tw + 0.012, BELT + 0.84 * h), (tw - 0.04, BELT + 0.975 * h), (tw * 0.5, top + crown * 0.8), (0, top + crown)]


SEG = ["hidden", "hidden", "seal", "side", "side", "corner", "top", "top"]


def glass_mat(j, n, z):
    k = j if j < 8 else n - 1 - j
    part = SEG[min(k, 7)]
    if part in ("hidden", "corner"):
        return 0
    if part == "seal":
        return 2
    if part == "top":
        return 0 if ROOF_PAINT and ROOF_PAINT[0] < z < ROOF_PAINT[1] else 1
    if any(abs(z - p) < 0.035 for p in PILLARS) or z < SIDE_GLASS[0] or z > SIDE_GLASS[1]:
        return 0
    return 1


gz = [GL_FRONT, GL_FRONT - 0.03, GL_REAR, GL_REAR + 0.03] + [GL_REAR + 0.06 + (GL_FRONT - 0.09 - GL_REAR - 0.06) * i / 22 for i in range(23)]
for p in PILLARS:
    gz += [p - 0.035, p + 0.035]
for zz in SIDE_GLASS + tuple(ROOF_PAINT or ()):
    gz += [zz]
gz = sorted(set(round(z, 4) for z in gz))
gz2 = []
for z in gz:
    if not gz2 or z - gz2[-1] > 0.012:
        gz2.append(z)
cab_bm = loft(gz2, glass_section, glass_mat)
cabin = new_obj("Cabin", cab_bm, ["paint", "glass", "trim"])
smooth(cabin, 35)

# ---------------------------------------------------------------- door skins: solidify, then handles and mirrors
HANDLE = S["HANDLE"]   # {"y": .., "F": z, "R": z}
MIRROR = S.get("MIRROR")
for key, ob in door_objs.items():
    apply_mods(ob)
    side = 1 if key.endswith("L") else -1
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    p, n = hit((side * 2.0, HANDLE["y"], HANDLE[key[0]]), (-side, 0, 0))
    for q in box_bm(bm, p + n * 0.012, (n, Z, Y), (0.02, 0.035, 0.20)):
        q.material_index = 1
    if key.startswith("F") and MIRROR:
        (bx, by, bz), (px, py, pz) = MIRROR
        base, pod = G(side * bx, by, bz), G(side * px, py, pz)
        for q in box_bm(bm, (base + pod) / 2, (X, Y, Z), (abs(pod.x - base.x) + 0.02, 0.05, 0.03)):
            q.material_index = 1
        ret = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=1.0)
        for v in ret["verts"]:
            v.co = pod + Vector((v.co.x * 0.10, v.co.y * 0.075, v.co.z * 0.055))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    smooth(ob)

# ---------------------------------------------------------------- trim: bumper lips, skirts, under-trays, grille bars


def prism(bm, outline, y0, y1):
    lo = [bm.verts.new(G(x, y0, z)) for (x, z) in outline]
    hi = [bm.verts.new(G(x, y1, z)) for (x, z) in outline]
    n = len(outline)
    fs = [bm.faces.new(lo[::-1]), bm.faces.new(hi)]
    for i in range(n):
        fs.append(bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i])))
    return fs


def plan(z0, z1, k, n=10):
    return [(W(z0 + (z1 - z0) * i / n) * k, z0 + (z1 - z0) * i / n) for i in range(n + 1)]


def plan_slab(bm, z0, z1, k, y0, y1, nose=None):
    r = plan(z0, z1, k)
    if nose:
        r = r + [(nose[0], nose[1]), (0.0, nose[1])]
        prism(bm, r + [(-x, z) for (x, z) in reversed(r[:-1])], y0, y1)
    else:
        prism(bm, r + [(-x, z) for (x, z) in reversed(r)], y0, y1)


tbm = bmesh.new()
for sl in S.get("SLABS", []):
    plan_slab(tbm, *sl)
SK = S.get("SKIRT")   # (z0, z1, y0, y1)
if SK:
    z0, z1, y0, y1 = SK
    for s in (1, -1):
        pts = [(s * W(z) * 0.80, z) for z in (z0, z1)] + [(s * (W(z) * 0.985), z) for z in (z1, 0.5 * (z0 + z1), z0)]
        if s < 0:
            pts = pts[::-1]
        prism(tbm, pts, y0, y1)
for (cx, cy, cz), size in S.get("TRIM_BOXES", []):
    gbox(tbm, (cx, cy, cz), size)
bmesh.ops.recalc_face_normals(tbm, faces=tbm.faces)
trim = new_obj("Trim", tbm, ["trim"])
smooth(trim, 30)

extra_paint = []
for sp in S.get("SPOILER", []):    # painted, joined into the body
    sbm = bmesh.new()
    plan_slab(sbm, *sp)
    bmesh.ops.recalc_face_normals(sbm, faces=sbm.faces)
    extra_paint.append(new_obj("Spoiler", sbm, ["paint"]))

# ---------------------------------------------------------------- chrome: exhaust tips, grille surround
cbm = bmesh.new()
for (x, y, z0, z1, r) in S.get("PIPES", []):
    cyl_bm(cbm, G(x, y, z0), G(x, y, z1), r, 14)
for (cx, cy, cz), size in S.get("CHROME_BOXES", []):
    gbox(cbm, (cx, cy, cz), size)
if not cbm.faces:
    gbox(cbm, (0, 0.2, 0), (0.01, 0.01, 0.01))   # (keeps the part list the same for every car)
bmesh.ops.recalc_face_normals(cbm, faces=cbm.faces)
chrome = new_obj("Chrome", cbm, ["chrome"])
smooth(chrome)

# ---------------------------------------------------------------- lamps: headlamps (one object a side, a crash breaks one), tail lamps
HS = S["HEAD"]
for s, name in ((1, "LampL"), (-1, "LampR")):
    p, nh, t = LAMPS[("head", s)]
    bm = bmesh.new()
    w, h = HS["size"][0], HS["size"][1]
    base = p - nh * (HS.get("sink", 0.03) - 0.002)
    if HS.get("style") == "strip":     # running-light strip over two projectors
        box_bm(bm, base + Z * h * 0.34, (t, Z, nh), (w * 0.85, 0.014, 0.012))
        for k in (-1, 1):
            cyl_bm(bm, base + t * k * w * 0.19 - Z * h * 0.17 - nh * 0.005, base + t * k * w * 0.19 - Z * h * 0.17 + nh * 0.012, min(0.03, h * 0.38), 12)
    else:                              # a lens panel with a lit inner ring and a projector
        box_bm(bm, base - nh * 0.004, (t, Z, nh), (w * 0.92, h * 0.80, 0.008))
        box_bm(bm, base + Z * h * 0.30, (t, Z, nh), (w * 0.86, 0.012, 0.014))
        cyl_bm(bm, base + t * s * w * 0.18 - nh * 0.004, base + t * s * w * 0.18 + nh * 0.012, min(0.034, h * 0.3), 12)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    new_obj(name, bm, ["lamp_head"])

TS = S["TAIL"]
bm = bmesh.new()
for s in (1, -1):
    p, nh, t = LAMPS[("tail", s)]
    w, h = TS["size"][0], TS["size"][1]
    box_bm(bm, p - nh * (TS.get("sink", 0.03) - 0.012), (t, Z, nh), (w * 0.92, h * 0.80, 0.012))
n_lens = len(bm.faces)
TB = S.get("TAILBAR")   # (x half span, y0, y1): a lit bar laid on the surface between the lamps
if TB:
    xs = [-TB[0] + 2 * TB[0] * i / 12 for i in range(13)]
    rows = []
    for x in xs:
        row = []
        for y in (TB[1], TB[2]):
            p, n = hit((x, y, -3.0), (0, 0, 1))
            row.append((p + n * 0.004, p - n * 0.004))
        rows.append(row)
    vo = [[bm.verts.new(r[k][0]) for k in range(2)] for r in rows]
    vi = [[bm.verts.new(r[k][1]) for k in range(2)] for r in rows]
    for i in range(len(rows) - 1):
        bm.faces.new((vo[i][0], vo[i + 1][0], vo[i + 1][1], vo[i][1]))
        bm.faces.new((vi[i][1], vi[i + 1][1], vi[i + 1][0], vi[i][0]))
        bm.faces.new((vi[i][0], vi[i + 1][0], vo[i + 1][0], vo[i][0]))
        bm.faces.new((vo[i][1], vo[i + 1][1], vi[i + 1][1], vi[i][1]))
    for e, i in ((0, 0), (1, len(rows) - 1)):
        q = (vo[i][0], vo[i][1], vi[i][1], vi[i][0])
        bm.faces.new(q if e == 0 else q[::-1])
for k, f in enumerate(bm.faces):
    f.material_index = 0 if k < n_lens else 1
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
tail = new_obj("Tail", bm, ["lamp_tail", "lamp_glow"])
if not TB:
    tail.data.materials.pop(index=1)

# ---------------------------------------------------------------- dashboard and centre console (seen through the glass)
dbm = bmesh.new()
DZ, DY = S["DASH"]   # front edge z (behind the windscreen base) and top height
prof = [(DZ, DY - 0.16), (DZ, DY - 0.04), (DZ - 0.08, DY - 0.004), (DZ - 0.25, DY), (DZ - 0.33, DY - 0.035), (DZ - 0.33, DY - 0.16)]
a = [dbm.verts.new(G(-S["DASH_X"], y, z)) for (z, y) in prof]
b = [dbm.verts.new(G(S["DASH_X"], y, z)) for (z, y) in prof]
nn = len(prof)
dbm.faces.new(a[::-1])
dbm.faces.new(b)
for i in range(nn):
    dbm.faces.new((a[i], a[(i + 1) % nn], b[(i + 1) % nn], b[i]))
if S.get("CONSOLE"):
    gbox(dbm, *S["CONSOLE"])
bmesh.ops.recalc_face_normals(dbm, faces=dbm.faces)
dash = new_obj("Dash", dbm, ["cabin"])
smooth(dash, 30)

# ---------------------------------------------------------------- wheels: only for the preview unless the spec has its own
# (most cars share the Ayan GT's rim and tyre in the game, scaled to their wheel size)
wheel_objs = []
if PREVIEW or S.get("OWN_WHEELS"):
    k = WR / 0.381

    def lathe(bm, prof, seg, mat_idx=0):
        rings = []
        for (r, x) in prof:
            ring = []
            for q in range(seg):
                a_ = 2 * math.pi * q / seg
                ring.append(bm.verts.new(Vector((x, r * k * math.cos(a_), r * k * math.sin(a_)))))
            rings.append(ring)
        for i in range(len(rings) - 1):
            A, B = rings[i], rings[i + 1]
            for q in range(seg):
                bm.faces.new((A[q], A[(q + 1) % seg], B[(q + 1) % seg], B[q])).material_index = mat_idx

    tyb = bmesh.new()
    lathe(tyb, [(0.262, -0.118), (0.33, -0.156), (0.368, -0.148), (0.381, -0.112), (0.381, -0.045), (0.375, -0.035),
                (0.375, 0.035), (0.381, 0.045), (0.381, 0.112), (0.368, 0.148), (0.33, 0.156), (0.262, 0.118)], 24)
    bmesh.ops.recalc_face_normals(tyb, faces=tyb.faces)
    tyre = new_obj("Tyre", tyb, ["tyre"])
    smooth(tyre, 50)
    rb = bmesh.new()
    lathe(rb, [(0.25, -0.125), (0.25, 0.10)], 24, 2)
    lathe(rb, [(0.224, 0.095), (0.240, 0.126), (0.262, 0.128), (0.262, 0.112)], 24, 1)
    for f in cyl_bm(rb, Vector((0.02, 0, 0)), Vector((0.10, 0, 0)), 0.20 * k, 24):
        f.material_index = 0
    bmesh.ops.recalc_face_normals(rb, faces=rb.faces)
    rim = new_obj("Rim", rb, ["rim_face", "rim_lip", "rim_dark", "disc"])
    smooth(rim, 35)
    wheel_objs = [rim, tyre]

if extra_paint:
    bpy.ops.object.select_all(action="DESELECT")
    for o in extra_paint:
        o.select_set(True)
    body.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.join()
    smooth(body)

# ---------------------------------------------------------------- report + export
tot = 0
for ob in scene.objects:
    if ob.type != "MESH" or (ob in wheel_objs and not S.get("OWN_WHEELS")):
        continue
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    mult = 4 if ob.name in ("Rim", "Tyre") else 1
    tot += tris * mult
    print(f"MODEL {ob.name:8s} {tris:6d} triangles" + (" (x4)" if mult > 1 else ""))
print(f"MODEL total {tot} triangles (wheels {'own' if S.get('OWN_WHEELS') else 'shared, not counted'})")

bpy.ops.object.select_all(action="DESELECT")
for ob in scene.objects:
    ob.select_set(ob.type == "MESH" and (ob not in wheel_objs or bool(S.get("OWN_WHEELS"))))
kw = dict(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_texcoords=False, export_normals=True,
          export_materials="EXPORT", export_yup=True, export_cameras=False, export_lights=False, export_extras=False,
          export_animations=False, export_skins=False, export_morph=False)
try:
    bpy.ops.export_scene.gltf(**kw, export_colors=False)
except TypeError:
    bpy.ops.export_scene.gltf(**kw)
print("MODEL wrote", OUT)

# ---------------------------------------------------------------- optional preview render (Cycles on the CPU)
if PREVIEW:
    rim, tyre = wheel_objs
    for (sx, sz) in ((WX, ZF), (-WX, ZF), (WX, ZR), (-WX, ZR)):
        for src in (rim, tyre):
            dup = src.copy()
            dup.data = src.data
            scene.collection.objects.link(dup)
            dup.location = G(sx, WR, sz)
            dup.scale = (S.get("TYRE_W", 1.0) * (1 if sx > 0 else -1), 1, 1)
    rim.hide_render = True
    tyre.hide_render = True
    bpy.ops.mesh.primitive_plane_add(size=60, location=(0, 0, 0))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("floor")
    fm.use_nodes = True
    fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.32, 0.33, 0.36, 1)
    fm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.6
    floor.data.materials.append(fm)
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = (0.55, 0.62, 0.75, 1)
    bg.inputs["Strength"].default_value = 0.9
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 3.5
    sun.angle = math.radians(8)
    so = bpy.data.objects.new("sun", sun)
    scene.collection.objects.link(so)
    so.rotation_euler = (math.radians(50), math.radians(10), math.radians(35))
    cam = bpy.data.cameras.new("cam")
    co = bpy.data.objects.new("cam", cam)
    scene.collection.objects.link(co)
    scene.camera = co
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 128
    scene.cycles.use_denoising = False
    scene.render.resolution_x = int(argv[3]) if len(argv) > 3 else 1280
    scene.render.resolution_y = scene.render.resolution_x * 9 // 16
    vt = [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items]
    scene.view_settings.view_transform = "AgX" if "AgX" in vt else "Filmic"
    views = (argv[4] if len(argv) > 4 else "front").split(",")
    L = max(Z1 - Z0, 4.2) / 4.2
    EYES = {"front": ((4.6 * L, 1.75 * L, 5.4 * L), (0, 0.6, 0.15), 50), "rear": ((-4.4 * L, 1.9 * L, -5.4 * L), (0, 0.65, -0.2), 50),
            "side": ((7.5 * L, 0.95, 0.0), (0, 0.65, 0.0), 50), "top": ((0.01, 8.5 * L, 0.0), (0, 0, 0), 45)}
    for vname in views:
        e, l, lens = EYES[vname]
        cam.lens = lens
        eye, look = G(*e), G(*l)
        co.location = eye
        co.rotation_euler = (look - eye).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = PREVIEW if len(views) == 1 else PREVIEW.replace(".png", f"-{vname}.png")
        bpy.ops.render.render(write_still=True)
    print("MODEL preview", PREVIEW)
