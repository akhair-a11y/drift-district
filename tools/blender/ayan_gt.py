# Ayan GT (the player's own car) built in Blender for Drift District.
#
#   blender -b --factory-startup -P tools/blender/ayan_gt.py -- OUT.glb [PREVIEW.png]
#
# Everything is made by this script (no hand-edited .blend), so the model can be rebuilt and tweaked:
# change a number below, run tools/blender/build.sh, and the game picks up the new model.
# Tested with Blender 4.0 (Ubuntu's package). The game loads the .glb with its own small reader
# (src/game/car-model.js), which maps the material NAMES used here onto the game's own materials:
#   paint glass trim chrome cabin housing lamp_head lamp_tail lamp_glow rim_face rim_lip rim_dark disc tyre
# Objects (names matter too): Body Cabin DoorFL DoorRL DoorFR DoorRR Trim Chrome LampL LampR Tail Dash Rim Tyre
#
# Coordinates: everything below is written in GAME units and axes (metres; x = car's left, y = up, z = forward)
# and converted with G() to Blender's axes (x, -z, y). The glTF exporter turns them back (+Y up).
# Original design: a two-plus-two fastback GT, no real brand or car copied.
import bpy, bmesh, math, sys
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "/tmp/ayan-gt.glb"
PREVIEW = argv[1] if len(argv) > 1 else None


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


mat("paint", (23, 195, 178), 0.6, 0.28)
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


# ---------------------------------------------------------------- smooth 1-D profiles (monotone cubic, no overshoot)
def pchip(table):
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


# ---------------------------------------------------------------- the body: lofted cross-sections, nose to tail
# (z, value) tables, tail first. W = half width at the shoulder; YB = underside; SH = shoulder height as a fraction
# of the side; YF = fender crown height (peaks over each wheel); YC = centre line of the bonnet / deck.
W = pchip([(-2.10, 0.735), (-2.07, 0.82), (-2.02, 0.875), (-1.92, 0.915), (-1.70, 0.948), (-1.35, 0.958), (-0.95, 0.948),
           (-0.45, 0.928), (0.20, 0.918), (0.80, 0.918), (1.10, 0.928), (1.35, 0.934), (1.62, 0.925), (1.86, 0.895),
           (1.98, 0.85), (2.05, 0.78), (2.10, 0.68)])
YB = pchip([(-2.10, 0.33), (-2.06, 0.29), (-1.98, 0.25), (-1.84, 0.21), (-1.62, 0.19), (-1.30, 0.172), (-0.95, 0.13), (0.0, 0.125),
            (0.95, 0.13), (1.30, 0.17), (1.62, 0.18), (1.84, 0.195), (1.98, 0.215), (2.06, 0.24), (2.10, 0.28)])
SH = pchip([(-2.10, 0.50), (-1.80, 0.64), (-1.35, 0.66), (-0.60, 0.62), (0.60, 0.60), (1.35, 0.58), (1.85, 0.52), (2.10, 0.45)])
YF = pchip([(-2.10, 0.80), (-2.04, 0.86), (-1.85, 0.895), (-1.55, 0.915), (-1.35, 0.918), (-1.10, 0.895), (-0.85, 0.84),
            (-0.55, 0.812), (0.50, 0.81), (0.85, 0.83), (1.10, 0.872), (1.35, 0.893), (1.60, 0.875), (1.82, 0.80),
            (1.96, 0.68), (2.05, 0.565), (2.10, 0.46)])
YC = pchip([(-2.10, 0.78), (-2.05, 0.86), (-1.95, 0.882), (-1.70, 0.872), (-1.40, 0.85), (-1.10, 0.825), (-0.80, 0.80),
            (0.70, 0.80), (0.95, 0.795), (1.25, 0.785), (1.55, 0.765), (1.80, 0.715), (1.95, 0.64), (2.04, 0.56), (2.10, 0.45)])

CABIN = pchip([(-2.10, 0.0), (-1.55, 0.0), (-0.95, 1.0), (0.40, 1.0), (1.25, 0.0), (2.10, 0.0)])

HALF = 16   # points on half a cross-section (both centre points included)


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


def resample(poly, n, bias=None):
    L = [0.0]
    for i in range(1, len(poly)):
        L.append(L[-1] + math.dist(poly[i], poly[i - 1]))
    tot = L[-1]
    out = []
    j = 0
    for k in range(n):
        t = k / (n - 1)
        if bias:
            t = bias(t)
        s = t * tot
        while j < len(L) - 2 and L[j + 1] < s:
            j += 1
        seg = L[j + 1] - L[j] or 1
        a = (s - L[j]) / seg
        out.append((poly[j][0] + (poly[j + 1][0] - poly[j][0]) * a, poly[j][1] + (poly[j + 1][1] - poly[j][1]) * a))
    return out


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
    zs = [-2.10, -2.085, -2.065, -2.04, -2.01, 2.01, 2.04, 2.065, 2.085, 2.10]
    n = 30
    for i in range(n + 1):
        zs.append(-1.97 + 3.94 * i / n)
    for c in (-1.35, 1.35):     # a little denser over the wheels (the arch cuts and fender crowns)
        for dz in (-0.55, -0.4, -0.25, -0.1, 0.1, 0.25, 0.4, 0.55):
            zs.append(c + dz)
    zs = sorted(set(round(z, 4) for z in zs))
    out = []
    for z in zs:                # drop stations that crowd each other
        if not out or z - out[-1] > 0.035:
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

# doors: four door skins cut out of the body sides (front and rear on each side, a seam at the B-pillar).
# The game hinges them at the same places as before: front door from z 0.845 back to 0.012, rear from -0.012 to -0.845.
DOOR_Z = {"F": (0.012, 0.845), "R": (-0.845, -0.012)}
DOOR_Y = (0.30, 0.79)
for zc in (0.845, 0.012, -0.012, -0.845):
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
    for which in ("F", "R"):
        faces = door_faces(body_bm, side, which)
        # the skin: a copy of those faces, made into a 28 mm thick panel (solidify below)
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
        # make sure the skin faces outward (same way as the body)
        fc = sum((f.calc_center_median() for f in dbm.faces), Vector()) / len(dbm.faces)
        if sum(f.normal.x for f in dbm.faces) * side < 0:
            bmesh.ops.reverse_faces(dbm, faces=dbm.faces)
        ob = new_obj("Door" + which + sname, dbm, ["paint", "trim"])
        sm = ob.modifiers.new("solid", "SOLIDIFY")
        sm.thickness = 0.028
        sm.offset = -1.0
        sm.use_rim = True
        sm.use_even_offset = True
        door_objs[which + sname] = ob
        # the body under it gets a shallow pocket (so the closed door sits flush and an open one shows a door shut)
        bmesh.ops.inset_region(body_bm, faces=faces, thickness=0.005, depth=-0.032, use_even_offset=True)

bmesh.ops.recalc_face_normals(body_bm, faces=body_bm.faces)
body = new_obj("Body", body_bm, ["paint", "cabin", "trim", "housing"])
body_bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())


def hit(origin, direction):
    o, d = G(*origin), G(*direction)
    loc, nrm, idx, dist = body_bvh.ray_cast(o, d.normalized(), 10)
    if loc is None:
        raise RuntimeError(f"no body surface from {origin} along {direction}")
    return loc, nrm


# ---------------------------------------------------------------- cutters (boolean): wheel arches, intakes, lamp pockets, vents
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
    fs = [bm.faces.new([vs[i] for i in q]) for q in idx]
    return fs


def cyl_bm(bm, a, b, r, seg=24):
    """a closed cylinder from point a to point b (Blender space)"""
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
WR, WZ, AR = 0.38, 1.35, 0.44          # wheel radius, axle z, arch radius

c = bmesh.new()
for zc in (WZ, -WZ):
    for s in (1, -1):
        cyl_bm(c, G(s * 0.63, WR, zc), G(s * 1.40, WR, zc), AR, 40)
boolean(body, c, "trim", "arches")

# lamp pockets: a box sunk into the nose / tail corners, square to the surface there
LAMPS = {}
for s in (1, -1):
    for key, y, x, zdir, size in (("head", 0.52, 0.60, -1, (0.40, 0.07, 0.30)), ("tail", 0.715, 0.62, 1, (0.36, 0.06, 0.30))):
        p, n = hit((s * x, y, -3.0 * zdir), (0, 0, zdir))
        nh = Vector((n.x, n.y, 0)).normalized()
        t = Z.cross(nh).normalized()
        LAMPS[(key, s)] = (p, nh, t)
        c = bmesh.new()
        tilt = Matrix.Rotation(-s * 0.12 if key == "head" else 0.0, 3, nh)      # headlamps sweep up toward the corners
        box_bm(c, p + nh * (size[2] / 2 - (0.045 if key == "head" else 0.03)), (tilt @ t, tilt @ Z, nh), size)
        boolean(body, c, "housing" if key == "head" else "trim", "lamp")

# front intake (lower centre) and two side intakes under the lamps; slim bonnet vents
p, n = hit((0, 0.29, 3.0), (0, 0, -1))
c = bmesh.new()
box_bm(c, p + Y * -0.0 + G(0, 0, 0.10) - G(0, 0, 0), (X, Z, -Y), (1.02, 0.15, 0.32))
boolean(body, c, "trim", "intake")
for s in (1, -1):
    p, n = hit((s * 0.70, 0.30, 3.0), (0, 0, -1))
    nh = Vector((n.x, n.y, 0)).normalized()
    c = bmesh.new()
    box_bm(c, p + nh * 0.1, (Z.cross(nh).normalized(), Z, nh), (0.20, 0.11, 0.28))
    boolean(body, c, "trim", "side_intake")
for s in (1, -1):
    p, n = hit((s * 0.34, 3.0, 1.15), (0, -1, 0))
    c = bmesh.new()
    box_bm(c, p, (X, -Y, Z), (0.10, 0.36, 0.05))
    boolean(body, c, "trim", "vent")

# the deck inside the glasshouse is dark cabin (seen through the windows), not body paint
GL_FRONT, GL_REAR = 0.88, -1.38
for f in body.data.polygons:
    gx, gy, gz = to_game(f.center)
    if f.material_index == 0 and gy > 0.765 and GL_REAR + 0.04 < gz < GL_FRONT - 0.04 and abs(gx) < 0.77 and f.normal.z > 0.3:
        f.material_index = 1
smooth(body)

# ---------------------------------------------------------------- glasshouse: windscreen, roof, side glass and rear glass
# one closed shell (the seat-fit check needs closed parts), painted pillars and roof, dark seals at the belt
HT = pchip([(-1.38, 0.80), (-1.30, 0.855), (-1.10, 1.020), (-0.85, 1.145), (-0.60, 1.195), (-0.45, 1.235), (-0.30, 1.250),
            (-0.15, 1.245), (0.05, 1.200), (0.30, 1.085), (0.55, 0.958), (0.75, 0.862), (0.88, 0.80)])
BW = pchip([(-1.38, 0.66), (-1.20, 0.77), (-0.90, 0.835), (-0.30, 0.855), (0.40, 0.845), (0.70, 0.79), (0.88, 0.70)])
BELT = 0.81


def glass_section(z):
    top, bw = HT(z), BW(z)
    h = max(top - BELT, 0.004)
    tw = bw - 0.26 * h   # tumblehome; any more and the driver's head no longer clears the roof rail (seat fit)
    crown = 0.016 * min(1.0, h / 0.3)
    return [(0, 0.74), (bw - 0.02, 0.74), (bw, 0.78), (bw, BELT), (bw - 0.30 * 0.45 * h, BELT + 0.45 * h),
            (tw + 0.012, BELT + 0.84 * h), (tw - 0.04, BELT + 0.975 * h), (tw * 0.5, top + crown * 0.8), (0, top + crown)]


# segment j of the right half (0..7) -> part; the left half mirrors it
SEG = ["hidden", "hidden", "seal", "side", "side", "corner", "top", "top"]


def glass_mat(j, n, z):
    half = 8
    k = j if j < half else n - 1 - j     # mirror the left half onto the right half's segment numbers
    part = SEG[min(k, 7)]
    if part == "hidden" or part == "corner":
        return 0
    if part == "seal":
        return 2
    if part == "top":
        return 0 if -0.52 < z < -0.16 else 1
    # side glass, except the B-pillar, the rear quarter (C-pillar) and the corners at the windscreen base
    if abs(z) < 0.035 or z < -0.90 or z > 0.80:
        return 0
    return 1


gz = sorted(set([GL_FRONT, GL_FRONT - 0.03, GL_REAR, GL_REAR + 0.03] + [GL_REAR + 0.06 + (GL_FRONT - 0.09 - GL_REAR - 0.06) * i / 22 for i in range(23)] + [0.035, -0.035]))
cab_bm = loft(gz, glass_section, glass_mat)
cabin = new_obj("Cabin", cab_bm, ["paint", "glass", "trim"])
smooth(cabin, 35)

# ---------------------------------------------------------------- door skins: solidify, then handles and mirrors
for key, ob in door_objs.items():
    apply_mods(ob)
    side = 1 if key.endswith("L") else -1
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    zh = 0.16 if key.startswith("F") else -0.70
    p, n = hit((side * 2.0, 0.70, zh), (-side, 0, 0))
    f = box_bm(bm, p + n * 0.012, (n, Z, Y), (0.02, 0.035, 0.20))
    for q in f:
        q.material_index = 1
    if key.startswith("F"):   # wing mirror on the front door's top corner
        base = G(side * 0.90, 0.80, 0.70)
        pod = G(side * 1.04, 0.875, 0.66)
        f = box_bm(bm, (base + pod) / 2, (X, Y, Z), (abs(pod.x - base.x) + 0.02, 0.05, 0.03))
        for q in f:
            q.material_index = 1
        ret = bmesh.ops.create_uvsphere(bm, u_segments=10, v_segments=6, radius=1.0)
        for v in ret["verts"]:
            v.co = pod + Vector((v.co.x * 0.10, v.co.y * 0.075, v.co.z * 0.055))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data)
    bm.free()
    smooth(ob)

# ---------------------------------------------------------------- trim: splitter, skirts, diffuser, grille slats, spoiler lip
tbm = bmesh.new()


def prism(bm, outline, y0, y1):
    """outline: list of (x, z) game points (closed, counter-clockwise seen from above); extruded from y0 to y1"""
    lo = [bm.verts.new(G(x, y0, z)) for (x, z) in outline]
    hi = [bm.verts.new(G(x, y1, z)) for (x, z) in outline]
    n = len(outline)
    fs = [bm.faces.new(lo[::-1]), bm.faces.new(hi)]
    for i in range(n):
        fs.append(bm.faces.new((lo[i], lo[(i + 1) % n], hi[(i + 1) % n], hi[i])))
    return fs


def plan(z0, z1, k, n=10, extra=0.0):
    pts = [(W(z0 + (z1 - z0) * i / n) * k + extra, z0 + (z1 - z0) * i / n) for i in range(n + 1)]
    return pts


# front splitter: follows the nose in plan, sticks out 4 cm
r = plan(1.70, 2.10, 0.90) + [(0.42, 2.125), (0.0, 2.13)]
prism(tbm, r + [(-x, z) for (x, z) in reversed(r[:-1])], 0.155, 0.175)
# side skirts between the arches
for s in (1, -1):
    pts = [(s * W(z) * 0.80, z) for z in (-0.86, 0.86)] + [(s * (W(z) * 0.985), z) for z in (0.86, 0.6, 0.0, -0.6, -0.86)]
    if s < 0:
        pts = pts[::-1]
    prism(tbm, pts, 0.15, 0.215)
# rear diffuser: under-tray, a dark back panel and five fins
r = plan(-2.13, -1.62, 0.92)
prism(tbm, [(x, z) for (x, z) in r] + [(-x, z) for (x, z) in reversed(r)], 0.15, 0.18)
box_bm(tbm, G(0, 0.235, -2.05), (X, Z, -Y), (1.20, 0.13, 0.05))
for k in range(5):
    box_bm(tbm, G(-0.40 + 0.20 * k, 0.215, -1.98), (X, Z, -Y), (0.012, 0.08, 0.30))
# grille slats in the front intake
for k in range(3):
    box_bm(tbm, G(0, 0.245 + 0.04 * k, 2.02), (X, Z, -Y), (0.98, 0.012, 0.04))
# window seals are on the glasshouse; the ducktail lip on the boot is painted (part of the Body below)
bmesh.ops.recalc_face_normals(tbm, faces=tbm.faces)
trim = new_obj("Trim", tbm, ["trim"])
smooth(trim, 30)

# ducktail spoiler lip (painted, joined into the body)
sbm = bmesh.new()
r = plan(-2.12, -1.94, 0.92, 6)
prism(sbm, r + [(-x, z) for (x, z) in reversed(r)], 0.862, 0.905)
bmesh.ops.recalc_face_normals(sbm, faces=sbm.faces)
spoiler = new_obj("Spoiler", sbm, ["paint"])

# ---------------------------------------------------------------- chrome: twin exhaust tips
cbm = bmesh.new()
for s in (-0.36, 0.36):
    cyl_bm(cbm, G(s, 0.245, -1.98), G(s, 0.245, -2.11), 0.042, 14)
bmesh.ops.recalc_face_normals(cbm, faces=cbm.faces)
chrome = new_obj("Chrome", cbm, ["chrome"])
smooth(chrome)

# ---------------------------------------------------------------- lamps: headlamps (one object a side, so a crash can break one), tail lamps
for s, name in ((1, "LampL"), (-1, "LampR")):
    p, nh, t = LAMPS[("head", s)]
    bm = bmesh.new()
    base = p - nh * 0.032
    box_bm(bm, base + Z * 0.024, (t, Z, nh), (0.34, 0.014, 0.012))                 # running-light strip
    box_bm(bm, base + Z * 0.024 - t * s * 0.17 - Z * 0.02, (t, Z, nh), (0.014, 0.05, 0.012))   # its inner hook
    for k in (-1, 1):
        cyl_bm(bm, base + t * k * 0.075 - Z * 0.012 - nh * 0.005, base + t * k * 0.075 - Z * 0.012 + nh * 0.012, 0.027, 12)   # projectors
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ob = new_obj(name, bm, ["lamp_head"])

bm = bmesh.new()
for s in (1, -1):
    p, nh, t = LAMPS[("tail", s)]
    box_bm(bm, p - nh * 0.018, (t, Z, nh), (0.33, 0.045, 0.012))
# light bar across the tail, laid onto the curved surface between the two lamps
xs = [-0.40 + 0.8 * i / 12 for i in range(13)]
rows = []
for x in xs:
    row = []
    for y in (0.700, 0.716):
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
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
n_tail = len(bm.faces)
tail = new_obj("Tail", bm, ["lamp_tail", "lamp_glow"])
for f in tail.data.polygons[-((len(rows) - 1) * 4 + 2):]:
    f.material_index = 1

# ---------------------------------------------------------------- dashboard and centre console (seen through the glass)
dbm = bmesh.new()
prof = [(0.52, 0.76), (0.52, 0.875), (0.44, 0.912), (0.27, 0.918), (0.19, 0.885), (0.19, 0.76)]   # (z, y)
for xa, xb in ((-0.70, 0.70),):
    a = [dbm.verts.new(G(xa, y, z)) for (z, y) in prof]
    b = [dbm.verts.new(G(xb, y, z)) for (z, y) in prof]
    n = len(prof)
    dbm.faces.new(a[::-1])
    dbm.faces.new(b)
    for i in range(n):
        dbm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
box_bm(dbm, G(0, 0.82, -0.12), (X, Z, -Y), (0.20, 0.10, 0.70))
bmesh.ops.recalc_face_normals(dbm, faces=dbm.faces)
dash = new_obj("Dash", dbm, ["cabin"])
smooth(dash, 30)

# ---------------------------------------------------------------- wheel: rim (spins) and tyre, axle along x, outer face to +x
def lathe(bm, prof, seg, mat_idx=0):
    rings = []
    for (r, x) in prof:
        ring = []
        for k in range(seg):
            a = 2 * math.pi * k / seg
            ring.append(bm.verts.new(Vector((x, r * math.cos(a), r * math.sin(a)))))
        rings.append(ring)
    fs = []
    for i in range(len(rings) - 1):
        A, B = rings[i], rings[i + 1]
        for k in range(seg):
            f = bm.faces.new((A[k], A[(k + 1) % seg], B[(k + 1) % seg], B[k]))
            f.material_index = mat_idx
            fs.append(f)
    return fs


tyb = bmesh.new()
tp = [(0.262, -0.118), (0.33, -0.156), (0.368, -0.148), (0.381, -0.112), (0.381, -0.045), (0.375, -0.035),
      (0.375, 0.035), (0.381, 0.045), (0.381, 0.112), (0.368, 0.148), (0.33, 0.156), (0.262, 0.118)]
lathe(tyb, tp, 24)
bmesh.ops.recalc_face_normals(tyb, faces=tyb.faces)
tyre = new_obj("Tyre", tyb, ["tyre"])
smooth(tyre, 50)

rb = bmesh.new()
SEGR = 24
# barrel (inside, dark), bright lip on the outer face sloping in to the dish
lathe(rb, [(0.25, -0.125), (0.25, 0.10)], SEGR, 2)
lathe(rb, [(0.224, 0.095), (0.240, 0.126), (0.262, 0.128), (0.262, 0.112)], SEGR, 1)
# brake disc (spins with the wheel; the caliper stays on the steering knuckle)
for f in cyl_bm(rb, Vector((-0.035, 0, 0)), Vector((-0.012, 0, 0)), 0.205, SEGR):
    f.material_index = 3
# hub and centre cap, recessed
for f in cyl_bm(rb, Vector((0.02, 0, 0)), Vector((0.082, 0, 0)), 0.072, 12):
    f.material_index = 0
for k in range(5):   # lug nuts
    a = 2 * math.pi * (k + 0.5) / 5
    for f in cyl_bm(rb, Vector((0.08, 0.045 * math.cos(a), 0.045 * math.sin(a))), Vector((0.094, 0.045 * math.cos(a), 0.045 * math.sin(a))), 0.011, 6):
        f.material_index = 1
# five twin spokes, dished: from the recessed hub (x 0.07) out and forward to the lip (x 0.105)
for k in range(5):
    for da in (-0.13, 0.13):
        a0 = 2 * math.pi * k / 5
        ring = []
        steps = 4
        for i in range(steps + 1):
            t = i / steps
            r = 0.065 + (0.232 - 0.065) * t
            a = a0 + da * (0.35 + 0.65 * t)             # the two arms splay apart toward the lip
            x = 0.072 + 0.034 * math.sin(t * math.pi / 2)
            wdt = 0.030 - 0.008 * t                       # taper
            dep = 0.026
            c = Vector((x, r * math.cos(a), r * math.sin(a)))
            tang = Vector((0, -math.sin(a), math.cos(a)))
            ring.append([rb.verts.new(c + tang * sx * wdt / 2 + Vector((sxx * dep / 2, 0, 0))) for (sx, sxx) in ((-1, 1), (1, 1), (1, -1), (-1, -1))])
        for i in range(steps):
            A, B = ring[i], ring[i + 1]
            for q in range(4):
                rb.faces.new((A[q], A[(q + 1) % 4], B[(q + 1) % 4], B[q])).material_index = 0
        rb.faces.new(ring[0][::-1]).material_index = 0
        rb.faces.new(ring[-1]).material_index = 0
bmesh.ops.recalc_face_normals(rb, faces=rb.faces)
rim = new_obj("Rim", rb, ["rim_face", "rim_lip", "rim_dark", "disc"])
smooth(rim, 35)

# join the spoiler into the body (same painted, dentable mesh)
bpy.ops.object.select_all(action="DESELECT")
spoiler.select_set(True)
body.select_set(True)
bpy.context.view_layer.objects.active = body
bpy.ops.object.join()
smooth(body)

# ---------------------------------------------------------------- report + export
tot = 0
for ob in scene.objects:
    if ob.type != "MESH":
        continue
    dg = bpy.context.evaluated_depsgraph_get()
    me = ob.evaluated_get(dg).to_mesh()
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    mult = 4 if ob.name in ("Rim", "Tyre") else 1
    tot += tris * mult
    print(f"MODEL {ob.name:8s} {tris:6d} triangles" + (" (x4)" if mult > 1 else ""))
print(f"MODEL total {tot} triangles")

kw = dict(filepath=OUT, export_format="GLB", export_apply=True, export_texcoords=False, export_normals=True,
          export_materials="EXPORT", export_yup=True, export_cameras=False, export_lights=False, export_extras=False,
          export_animations=False, export_skins=False, export_morph=False)
try:
    bpy.ops.export_scene.gltf(**kw, export_colors=False)
except TypeError:
    bpy.ops.export_scene.gltf(**kw)
print("MODEL wrote", OUT)

# ---------------------------------------------------------------- optional preview render (Cycles on the CPU)
if PREVIEW:
    # place a second set of wheels and look at the car three-quarter front
    for (sx, sz) in ((0.80, 1.35), (-0.80, 1.35), (0.80, -1.35), (-0.80, -1.35)):
        for src in (rim, tyre):
            dup = src.copy()
            dup.data = src.data
            scene.collection.objects.link(dup)
            dup.location = G(sx, WR, sz)
            if sx < 0:
                dup.scale = (-1, 1, 1)
    rim.hide_render = True
    tyre.hide_render = True
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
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
    cam.lens = 50
    co = bpy.data.objects.new("cam", cam)
    scene.collection.objects.link(co)
    scene.camera = co
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 160
    scene.cycles.use_denoising = False   # Ubuntu's Blender has no OpenImageDenoise; more samples instead
    scene.render.resolution_x = int(argv[2]) if len(argv) > 2 else 1280
    scene.render.resolution_y = scene.render.resolution_x * 9 // 16
    vt = [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items]
    scene.view_settings.view_transform = "AgX" if "AgX" in vt else "Filmic"
    views = (argv[3] if len(argv) > 3 else "front").split(",")
    EYES = {"front": ((4.6, 1.75, 5.4), (0, 0.55, 0.15), 50), "rear": ((-4.4, 1.9, -5.4), (0, 0.6, -0.2), 50),
            "side": ((7.5, 0.9, 0.0), (0, 0.6, 0.0), 50), "top": ((0.01, 8.5, 0.0), (0, 0, 0), 45),
            "nose": ((1.6, 1.1, 4.2), (0, 0.5, 1.6), 40), "tail": ((-1.6, 1.3, -4.2), (0, 0.6, -1.6), 40)}
    for vname in views:
        e, l, lens = EYES[vname]
        cam.lens = lens
        eye, look = G(*e), G(*l)
        co.location = eye
        co.rotation_euler = (look - eye).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = PREVIEW if len(views) == 1 else PREVIEW.replace(".png", f"-{vname}.png")
        bpy.ops.render.render(write_still=True)
    print("MODEL preview", PREVIEW)
