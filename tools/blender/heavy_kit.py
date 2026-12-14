# Blender kit for Drift District's big vehicles (truck, bus, ambulance, fire truck): builds one from a spec file in
# tools/blender/heavy/.
#
#   blender -b --factory-startup -P tools/blender/heavy_kit.py -- SPEC OUT.glb [PREVIEW.png [WIDTH [VIEWS]]]
#
# Cars are lofted from profiles (car_kit.py); these are blocks instead: each solid is a side profile (z, y) pushed out
# to a half width and rounded off, then the solids are joined into one closed shell (the seat fit tests closed parts
# with ray parity, so nothing may overlap inside one object). Parts and materials are the same set the cars use, so
# src/game/car-model.js reads them the same way:
#   objects  Body (chassis, cab lower, boxes; wheel arches cut) Cabin (the cab's upper shell, glass + paint)
#            DoorFL DoorFR Trim Chrome LampL LampR Tail Glow (marker lamps) Dash
#   materials paint cargo stripe glass trim chrome cabin housing lamp_head lamp_tail lamp_glow lamp_amber
# Coordinates in the specs are GAME units and axes (metres; x = vehicle's left, y = up, z = forward), converted with G().
import bpy, bmesh, math, sys, os
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
SPEC = argv[0] if argv else "truck"
OUT = argv[1] if len(argv) > 1 else f"/tmp/{SPEC}.glb"
PREVIEW = argv[2] if len(argv) > 2 else None
S = {}
exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "heavy", SPEC + ".py")).read(), S)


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


mat("paint", S.get("PAINT", (40, 70, 140)), 0.5, 0.3)
mat("cargo", (226, 228, 230), 0.1, 0.55)
mat("stripe", (209, 31, 42), 0.3, 0.45)
mat("glass", (12, 18, 26), 0.6, 0.04, alpha=0.55)
mat("trim", (23, 25, 31), 0.0, 0.62)
mat("chrome", (223, 227, 234), 1.0, 0.12)
mat("cabin", (27, 29, 34), 0.1, 0.75)
mat("housing", (70, 74, 82), 1.0, 0.25)
mat("lamp_head", (255, 241, 201), emit=(255, 241, 201))
mat("lamp_tail", (48, 6, 10), emit=(255, 34, 51))
mat("lamp_glow", (200, 12, 20), emit=(255, 20, 30))
mat("lamp_amber", (255, 140, 20), emit=(255, 140, 20))
mat("rim_face", (185, 189, 198), 0.85, 0.28)
mat("rim_lip", (215, 218, 226), 1.0, 0.15)
mat("rim_dark", (40, 40, 44), 0.4, 0.5)
mat("disc", (95, 95, 100), 0.9, 0.35)
mat("tyre", (24, 25, 28), 0.0, 0.95)
X, Y, Z = Vector((1, 0, 0)), Vector((0, 1, 0)), Vector((0, 0, 1))
GX, GY, GZ = X, Z, -Y          # game axes in Blender space


def new_obj(name, bm, mats):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(MATS[m])
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def smooth(ob, angle=35):
    for p in ob.data.polygons:
        p.use_smooth = True
    ob.data.use_auto_smooth = True
    ob.data.auto_smooth_angle = math.radians(angle)


def apply_mods(ob):
    bpy.context.view_layer.objects.active = ob
    for md in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=md.name)


# ---------------------------------------------------------------- building blocks
def prism_bm(bm, prof, x0, x1, mi=0):
    """a closed prism: side profile [(z, y), ...] (convex) from game x0 to x1"""
    a = [bm.verts.new(G(x0, y, z)) for (z, y) in prof]
    b = [bm.verts.new(G(x1, y, z)) for (z, y) in prof]
    fs = [bm.faces.new(a), bm.faces.new(b[::-1])]
    n = len(prof)
    for i in range(n):
        fs.append(bm.faces.new((a[i], b[i], b[(i + 1) % n], a[(i + 1) % n])))
    for f in fs:
        f.material_index = mi
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    return fs


def rounded(bm, faces, r, segs=2):
    """round every edge of the faces' shell (a box-like part) by r"""
    if r <= 0:
        return
    edges = list({e for f in faces if f.is_valid for e in f.edges})
    bmesh.ops.bevel(bm, geom=edges, offset=r, offset_type="OFFSET", segments=segs, profile=0.5, affect="EDGES", clamp_overlap=True)


def rect(z0, z1, y0, y1):
    return [(z0, y0), (z1, y0), (z1, y1), (z0, y1)]


def gbox(bm, c, size, mi=0, r=0.0):
    """an axis-aligned box in game coordinates (centre, full size), optionally rounded"""
    (x, y, z), (w, h, d) = c, size
    fs = prism_bm(bm, rect(z - d / 2, z + d / 2, y - h / 2, y + h / 2), x - w / 2, x + w / 2, mi)
    rounded(bm, fs, min(r, w * 0.45, h * 0.45, d * 0.45), 2)


def gcyl(bm, a, b, r, seg=16, mi=0):
    a, b = G(*a), G(*b)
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
    for f in fs:
        f.material_index = mi
    bmesh.ops.recalc_face_normals(bm, faces=fs)
    return fs


def solid(sd, mats):
    """one spec solid as its own object: {prof, w, r, mat}"""
    bm = bmesh.new()
    fs = prism_bm(bm, sd["prof"], -sd["w"], sd["w"], mats.index(sd.get("mat", "paint")))
    rounded(bm, fs, sd.get("r", 0.05), sd.get("segs", 3))
    return new_obj("s", bm, mats)


def boolean(target, other, op):
    md = target.modifiers.new("b", "BOOLEAN")
    md.operation = op
    md.solver = "EXACT"
    md.object = other
    md.material_mode = "TRANSFER"
    apply_mods(target)
    bpy.data.objects.remove(other)


def union(name, solids, mats):
    objs = [solid(sd, mats) for sd in solids]
    base = objs[0]
    for o in objs[1:]:
        boolean(base, o, "UNION")
    base.name = name
    base.data.name = name
    return base


def paint_regions(ob, rules, cuts):
    """cut the shell at the region edges, then give faces inside a region that face the right way its material"""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    for (axis, v) in cuts:
        co, no = {"x": (G(v, 0, 0), X), "y": (G(0, v, 0), Z), "z": (G(0, 0, v), Y)}[axis]
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    names = [m.name for m in ob.data.materials]
    for f in bm.faces:
        c, n = to_game(f.calc_center_median()), to_game(f.normal)
        for r in rules:
            if r["test"](c, n):
                f.material_index = names.index(r["mat"])
                break
    bm.to_mesh(ob.data)
    bm.free()


# ---------------------------------------------------------------- the body: chassis, cab lower, boxes (one closed shell)
WR, WX, TYRE_W = S["WR"], S["WX"], S.get("TYRE_W", 1.0)
AXLES, AR, ARCH_IN = S["AXLES"], S["AR"], S["ARCH_IN"]
BODY_MATS = ["paint", "cargo", "stripe", "trim", "housing"]
body = union("Body", S["BODY"], BODY_MATS)
c = bmesh.new()
for zc in AXLES:
    for s in (1, -1):
        gcyl(c, (s * ARCH_IN, WR, zc), (s * 1.6, WR, zc), AR, 40, BODY_MATS.index("trim"))
cut = new_obj("arches", c, BODY_MATS)
boolean(body, cut, "DIFFERENCE")
if S.get("BODY_REGIONS"):
    paint_regions(body, S["BODY_REGIONS"], S.get("BODY_CUTS", []))
smooth(body)

# ---------------------------------------------------------------- the cab's upper shell: glass and pillars, closed
CAB_MATS = ["paint", "glass", "trim"]
cabin = union("Cabin", S["CABIN"], CAB_MATS)
paint_regions(cabin, S["WINDOWS"], S["WINDOW_CUTS"])
smooth(cabin)
# the body's top under the cab is the cab floor: dark, not paint (you see it through the windows)
_cv = [to_game(cabin.matrix_world @ v.co) for v in cabin.data.vertices]
cx0, cx1 = min(p[0] for p in _cv), max(p[0] for p in _cv)
cz0, cz1 = min(p[2] for p in _cv), max(p[2] for p in _cv)
cy0 = min(p[1] for p in _cv)
paint_regions(body, [{"mat": "trim", "test": (lambda c, n: n[1] > 0.7 and cx0 + 0.005 < c[0] < cx1 - 0.005 and cz0 + 0.005 < c[2] < cz1 - 0.005
                                              and cy0 - 0.15 < c[1] < cy0 + 0.3)}],
              [("x", cx0), ("x", cx1), ("z", cz0), ("z", cz1)])

# ---------------------------------------------------------------- doors: a skin on each side over the door opening
D = S["DOOR"]   # {z: (z0, z1), y: (y0, y1), x: outer face, win: (z0, z1, y0, y1) or None, handle: (y, z), mats}
for side, name in ((1, "DoorFL"), (-1, "DoorFR")):
    bm = bmesh.new()
    x0, x1 = side * (D["x"] - 0.012), side * (D["x"] + 0.022)
    fs = prism_bm(bm, rect(D["z"][0], D["z"][1], D["y"][0], D["y"][1]), min(x0, x1), max(x0, x1), 0)
    rounded(bm, fs, 0.012, 2)
    hy, hz = D["handle"]
    gbox(bm, (side * (D["x"] + 0.03), hy, hz), (0.02, 0.04, 0.2), 2, 0.008)
    for st in D.get("steps", []):   # grab rail beside the door
        gcyl(bm, (side * (D["x"] + 0.05), st[0], st[2]), (side * (D["x"] + 0.05), st[1], st[2]), 0.016, 8, 3)
    ob = new_obj(name, bm, ["paint", "glass", "trim", "chrome"])
    if D.get("win"):
        z0, z1, y0, y1 = D["win"]
        paint_regions(ob, [{"mat": "glass", "test": (lambda c, n, s=side: abs(n[0]) > 0.7 and z0 < c[2] < z1 and y0 < c[1] < y1)},
                           {"mat": "trim", "test": (lambda c, n, s=side: n[0] * s < -0.7)}],   # inside: glass both faces, door card
                      [("z", z0), ("z", z1), ("y", y0), ("y", y1)])
    else:
        paint_regions(ob, [{"mat": "trim", "test": (lambda c, n, s=side: n[0] * s < -0.7)}], [])
if D.get("win"):   # behind a door's window the body's side is the dark stairwell, not paint
    z0, z1, y0, y1 = D["win"]
    paint_regions(body, [{"mat": "trim", "test": (lambda c, n: abs(n[0]) > 0.7 and abs(c[0]) > D["x"] - 0.1 and z0 < c[2] < z1 and y0 < c[1] < y1)}],
                  [("z", z0), ("z", z1), ("y", y0), ("y", y1)])
    smooth(ob, 30)

# ---------------------------------------------------------------- trim, chrome, lamps, markers, dashboard: boxes and bars
def parts(name, items, mats):
    bm = bmesh.new()
    for it in items:
        kind = it[0]
        if kind == "box":       # ("box", centre, size, mat, round, mirror)
            _, cc, sz, m, r, *mir = it
            for sx in ((1, -1) if mir and mir[0] else (1,)):
                gbox(bm, (cc[0] * sx, cc[1], cc[2]), sz, mats.index(m), r)
        elif kind == "cyl":     # ("cyl", a, b, radius, mat, mirror)
            _, a, b, r, m, *mir = it
            for sx in ((1, -1) if mir and mir[0] else (1,)):
                gcyl(bm, (a[0] * sx, a[1], a[2]), (b[0] * sx, b[1], b[2]), r, 14, mats.index(m))
        elif kind == "ring":    # ("ring", z, r0, r1, x0, x1, mat): an arch flare over a wheel, both sides
            _, zc, r0, r1, x0, x1, m = it
            for sx in (1, -1):
                n = 14
                for k in range(n):
                    a0, a1 = math.pi * k / n, math.pi * (k + 1) / n
                    pts = []
                    for (rr, aa) in ((r0, a0), (r1, a0), (r1, a1), (r0, a1)):
                        pts.append((zc + rr * math.cos(aa), WR + rr * math.sin(aa)))
                    prism_bm(bm, pts, min(sx * x0, sx * x1), max(sx * x0, sx * x1), mats.index(m))
    ob = new_obj(name, bm, mats)
    smooth(ob, 30)
    return ob


parts("Trim", S["TRIM"], ["trim", "housing", "cabin"])
parts("Chrome", S["CHROME"], ["chrome"])
for s, name in ((1, "LampL"), (-1, "LampR")):
    parts(name, [("box", (s * h[0], h[1], h[2]), h[3], "lamp_head", 0.02) for h in S["HEAD"]], ["lamp_head"])
parts("Tail", [("box", t[0], t[1], "lamp_tail", 0.01, True) for t in S["TAIL"]], ["lamp_tail"])
if S.get("MARKERS"):
    parts("Glow", [("box", m[0], m[1], m[2], 0, m[3] if len(m) > 3 else False) for m in S["MARKERS"]], ["lamp_amber", "lamp_glow"])
parts("Dash", S["DASH"], ["cabin"])

# ---------------------------------------------------------------- wheels: only for the preview (the game shares the GT's)
wheel_objs = []
if PREVIEW:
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
    bmesh.ops.recalc_face_normals(rb, faces=rb.faces)
    rim = new_obj("Rim", rb, ["rim_face", "rim_lip", "rim_dark", "disc"])
    wheel_objs = [rim, tyre]

# ---------------------------------------------------------------- report + export
tot = 0
for ob in scene.objects:
    if ob.type != "MESH" or ob in wheel_objs:
        continue
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    tris = sum(len(p.vertices) - 2 for p in me.polygons)
    tot += tris
    print(f"MODEL {ob.name:8s} {tris:6d} triangles")
print(f"MODEL total {tot} triangles (wheels shared, not counted)")

bpy.ops.object.select_all(action="DESELECT")
for ob in scene.objects:
    ob.select_set(ob.type == "MESH" and ob not in wheel_objs)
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
    for zc in AXLES:
        for sx in (WX, -WX):
            for src in (rim, tyre):
                dup = src.copy()
                dup.data = src.data
                scene.collection.objects.link(dup)
                dup.location = G(sx, WR, zc)
                dup.scale = (TYRE_W * (1 if sx > 0 else -1), 1, 1)
    rim.hide_render = True
    tyre.hide_render = True
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, 0))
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
    scene.cycles.samples = 96
    scene.cycles.use_denoising = False
    scene.render.resolution_x = int(argv[3]) if len(argv) > 3 else 1280
    scene.render.resolution_y = scene.render.resolution_x * 9 // 16
    vt = [i.identifier for i in scene.view_settings.bl_rna.properties["view_transform"].enum_items]
    scene.view_settings.view_transform = "AgX" if "AgX" in vt else "Filmic"
    views = (argv[4] if len(argv) > 4 else "front").split(",")
    L = S["LEN"] / 4.2
    EYES = {"front": ((4.6 * L, 1.9 * L, 5.4 * L), (0, 1.2, 0.15), 50), "rear": ((-4.4 * L, 2.0 * L, -5.4 * L), (0, 1.2, -0.2), 50),
            "side": ((7.5 * L, 1.5, 0.0), (0, 1.3, 0.0), 50), "top": ((0.01, 8.5 * L, 0.0), (0, 0, 0), 45)}
    for vname in views:
        e, l, lens = EYES[vname]
        cam.lens = lens
        eye, look = G(*e), G(*l)
        co.location = eye
        co.rotation_euler = (look - eye).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = PREVIEW if len(views) == 1 else PREVIEW.replace(".png", f"-{vname}.png")
        bpy.ops.render.render(write_still=True)
    print("MODEL preview", PREVIEW)
