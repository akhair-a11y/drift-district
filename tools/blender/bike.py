# Blender model of Drift District's motorcycle (batch 4). Same parts and materials as the cars, so
# src/game/car-model.js reads it the same way (dressCar; traffic through trafficParts).
#
#   blender -b --factory-startup -P tools/blender/bike.py -- OUT.glb [PREVIEW.png [WIDTH [VIEWS]]]
#
# Everything the rider touches stays where the classic bike has it (src/game/04-vehicles.js buildBike and
# heavy-detail.js): wheels at z +-0.68, radius 0.34; rider seat top y 0.905 from z -0.47 to 0; pillion to z -0.76;
# bars at y 1.07, z 0.6, grips out to x 0.36; footpegs at (+-0.19, 0.44, -0.2). Physics is untouched.
#   objects  Body (tank, tail, nose fairing, front fender: painted, dents) Cabin (windscreen) Trim (seats, engine,
#            frame, bars, mirrors, hugger) Chrome (forks, pipes, silencer, fins, pegs) LampL LampR Tail Glow Dash
# Game axes: x = left, y = up, z = forward (metres), converted with G().
import bpy, bmesh, math, sys
from mathutils import Vector

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "/tmp/bike.glb"
PREVIEW = argv[1] if len(argv) > 1 else None


def G(x, y, z):
    return Vector((x, -z, y))


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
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


mat("paint", (200, 30, 40), 0.5, 0.3)
mat("glass", (12, 18, 26), 0.6, 0.04, alpha=0.55)
mat("trim", (23, 25, 31), 0.0, 0.62)
mat("chrome", (223, 227, 234), 1.0, 0.12)
mat("cabin", (27, 29, 34), 0.1, 0.75)
mat("housing", (70, 74, 82), 1.0, 0.25)
mat("lamp_head", (255, 241, 201), emit=(255, 241, 201))
mat("lamp_tail", (48, 6, 10), emit=(255, 34, 51))
mat("lamp_glow", (200, 12, 20), emit=(255, 20, 30))
mat("lamp_amber", (255, 140, 20), emit=(255, 140, 20))


# ---------------------------------------------------------------- mesh helpers (all in game units)
def ring(cx, cy, z, w, h, n=2.6, seg=18, x_off=0.0):
    """a superellipse section: half width w, half height h, centre (cx, cy) at z"""
    pts = []
    for i in range(seg):
        a = 2 * math.pi * i / seg
        c, s = math.cos(a), math.sin(a)
        x = w * (abs(c) ** (2 / n)) * (1 if c >= 0 else -1)
        y = h * (abs(s) ** (2 / n)) * (1 if s >= 0 else -1)
        pts.append((cx + x + x_off, cy + y, z))
    return pts


def loft(bm, rings, cap=True, mi=0):
    """join rings (same point count) into a tube; close both ends with a fan"""
    vs = [[bm.verts.new(G(*p)) for p in r] for r in rings]
    n = len(rings[0])
    for a, b in zip(vs, vs[1:]):
        for i in range(n):
            f = bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
            f.material_index = mi
    if cap:
        for r, flip in ((vs[0], True), (vs[-1], False)):
            c = sum((v.co for v in r), Vector()) / n
            cv = bm.verts.new(c)
            for i in range(n):
                tri = (r[i], r[(i + 1) % n], cv) if not flip else (r[(i + 1) % n], r[i], cv)
                f = bm.faces.new(tri)
                f.material_index = mi
    return vs


def section_loft(bm, zs, fn, seg=18, mi=0, n=2.6):
    rings = []
    for z in zs:
        cx, cy, w, h = fn(z)
        rings.append(ring(cx, cy, z, max(w, 0.004), max(h, 0.004), n, seg))
    return loft(bm, rings, True, mi)


def rbox(bm, c, size, mi=0, n=5.0, seg=16, steps=4):
    """a rounded box along z: size (w, h, d), centre c"""
    w, h, d = size
    zs = [c[2] - d / 2 + d * k / steps for k in range(steps + 1)]
    def fn(z):
        t = abs(z - c[2]) / (d / 2)
        k = (1 - t ** 6) ** (1 / 6) if t < 1 else 0.6
        k = max(k, 0.6)
        return (c[0], c[1], w / 2 * k, h / 2 * k)
    return section_loft(bm, zs, fn, seg, mi, n)


def tube(bm, a, b, r, mi=0, seg=10, r2=None):
    a, b = Vector(a), Vector(b)
    ax = (b - a).normalized()
    up = Vector((0, 1, 0)) if abs(ax.y) < 0.9 else Vector((1, 0, 0))
    u = ax.cross(up).normalized()
    v = ax.cross(u).normalized()
    rings = []
    for p, rr in ((a, r), (b, r if r2 is None else r2)):
        rings.append([tuple(p + (u * math.cos(2 * math.pi * i / seg) + v * math.sin(2 * math.pi * i / seg)) * rr) for i in range(seg)])
    return loft(bm, rings, True, mi)


def transform(verts, fn):
    for r in verts:
        for v in (r if isinstance(r, list) else [r]):
            x, y, z = v.co.x, v.co.z, -v.co.y
            v.co = G(*fn(x, y, z))


def new_obj(name, bm, mats, smooth_angle=40):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(MATS[m])
    for p in me.polygons:
        p.use_smooth = True
    me.use_auto_smooth = True
    me.auto_smooth_angle = math.radians(smooth_angle)
    ob = bpy.data.objects.new(name, me)
    scene.collection.objects.link(ob)
    return ob


def ease(t):
    t = min(max(t, 0.0), 1.0)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- Body: tank, tail, fairing, front fender (paint)
body = bmesh.new()


def tank(z):   # z -0.1 .. 0.58: rises to a crest over the middle, waisted low at the knees
    t = (z + 0.1) / 0.68
    end = min(t, 1 - t)
    pinch = 0.35 + 0.65 * ease(end / 0.18)
    top = 0.95 + 0.11 * math.sin(math.pi * min(1, t * 1.15)) ** 0.7
    bot = 0.8
    w = (0.155 + 0.06 * math.sin(math.pi * t)) * pinch
    return (0, (top + bot) / 2, w, (top - bot) / 2 * (0.6 + 0.4 * pinch))


section_loft(body, [-0.1 + 0.68 * k / 16 for k in range(17)], tank, 20, 0, 2.4)


def tail(z):   # z -0.44 .. -1.1: narrows and rises to a sharp tail
    t = (-0.44 - z) / 0.66
    top = 0.93 + 0.08 * t
    bot = 0.7 + 0.24 * t ** 1.2
    w = 0.15 * (1 - 0.6 * t) * (0.55 + 0.45 * ease(min(1, (1 - t) / 0.06))) * (0.75 + 0.25 * ease(min(1, t / 0.08)))
    return (0, (top + bot) / 2, w, max(0.012, (top - bot) / 2))


section_loft(body, [-0.44 - 0.66 * k / 12 for k in range(13)], tail, 16, 0, 2.2)


def nose_tb(z):
    t = (z - 0.5) / 0.52
    return t, 1.14 - 0.2 * t ** 1.3, 0.74 + 0.17 * t ** 1.1


def nose(z):   # z 0.5 .. 1.02: the half fairing round the headlamps, sloping down to a beak
    t, top, bot = nose_tb(z)
    w = (0.23 - 0.12 * t ** 1.3) * (0.45 + 0.55 * ease(min(1, (1 - t) / 0.1)))
    return (0, (top + bot) / 2, w, (top - bot) / 2 * (0.75 + 0.25 * ease(min(1, (1 - t) / 0.1))))


section_loft(body, [0.5 + 0.52 * k / 14 for k in range(15)], nose, 22, 0, 3.2)
# front fender: an arc over the front wheel, its section across the arc
fr = []
for k in range(11):
    a = math.radians(40 + 95 * k / 10)   # from ahead of the axle, over the top, to behind it
    cy, cz = 0.34 + 0.39 * math.sin(a), 0.68 + 0.39 * math.cos(a)
    ry, rz = math.sin(a), math.cos(a)
    row = []
    for i in range(12):
        b = 2 * math.pi * i / 12
        x, r = 0.08 * math.cos(b), 0.012 * math.sin(b) - 0.02 * math.cos(b) ** 2
        row.append((x, cy + ry * r, cz + rz * r))
    fr.append(row)
loft(body, fr, True, 0)
new_obj("Body", body, ["paint"], 35)

# ---------------------------------------------------------------- Cabin: the windscreen (glass)
scr = bmesh.new()
rows = []
for k in range(5):
    t = k / 4
    z = 0.82 - 0.16 * t
    y = nose_tb(z)[1] - 0.012 + 0.13 * t
    w = 0.17 - 0.06 * t
    rows.append([(w * math.sin(math.pi * (i / 8 - 0.5)) , y + 0.02 * math.cos(math.pi * (i / 8 - 0.5)), z + 0.05 * math.cos(math.pi * (i / 8 - 0.5))) for i in range(9)])
vv = [[scr.verts.new(G(*p)) for p in r] for r in rows]
th = [[scr.verts.new(G(p[0], p[1] - 0.006, p[2] - 0.004)) for p in r] for r in rows]
for L in (vv, th):
    for a, b in zip(L, L[1:]):
        for i in range(8):
            scr.faces.new((a[i], a[i + 1], b[i + 1], b[i]) if L is vv else (a[i + 1], a[i], b[i], b[i + 1]))
for a, b in ((vv[0], th[0]), (vv[-1], th[-1])):
    for i in range(8):
        scr.faces.new((a[i + 1], a[i], b[i], b[i + 1]))
for r in range(4):
    for i in (0, 8):
        scr.faces.new((vv[r][i], vv[r + 1][i], th[r + 1][i], th[r][i]))
new_obj("Cabin", scr, ["glass"], 60)

# ---------------------------------------------------------------- Trim: seats, engine, frame, bars, mirrors
tr = bmesh.new()   # material 0 trim, 1 cabin (seat leather), 2 housing (engine castings)
def seat(z):
    t = (z + 0.47) / 0.47   # 0 at the back of the rider seat, 1 at the tank
    return (0, 0.87, 0.155 * (0.85 + 0.15 * math.sin(math.pi * t)) * (0.5 + 0.5 * ease(min(t, 1 - t) / 0.08)), 0.04 * (0.6 + 0.4 * ease(min(t, 1 - t) / 0.08)))


section_loft(tr, [-0.47 + 0.47 * k / 8 for k in range(9)], seat, 16, 1, 3.0)


def pillion(z):
    t = (-0.5 - z) / 0.27
    return (0, 0.955 + 0.02 * t, 0.1 * (1 - 0.3 * t) * (0.5 + 0.5 * ease(min(t, 1 - t) / 0.12)), 0.03 * (0.6 + 0.4 * ease(min(t, 1 - t) / 0.12)))


section_loft(tr, [-0.5 - 0.27 * k / 6 for k in range(7)], pillion, 14, 1, 3.0)
rbox(tr, (0, 0.4, 0.02), (0.3, 0.24, 0.46), 2, 5.0, 16, 4)                       # crankcase
cyl = rbox(tr, (0, 0.62, 0.2), (0.3, 0.24, 0.2), 2, 6.0, 16, 3)                  # cylinder block, leaning forward
transform(cyl, lambda x, y, z: (x, 0.62 + (y - 0.62) * math.cos(0.35) - (z - 0.2) * math.sin(0.35), 0.2 + (y - 0.62) * math.sin(0.35) + (z - 0.2) * math.cos(0.35)))
rad = rbox(tr, (0, 0.68, 0.46), (0.36, 0.3, 0.05), 0, 6.0, 12, 2)               # radiator
transform(rad, lambda x, y, z: (x, 0.68 + (y - 0.68) * math.cos(0.25) - (z - 0.46) * math.sin(0.25), 0.46 + (y - 0.68) * math.sin(0.25) + (z - 0.46) * math.cos(0.25)))
rbox(tr, (0, 1.1, 0.66), (0.18, 0.1, 0.06), 0, 5.0, 12, 2)                       # dash pod
tube(tr, (0, 0.86, -0.96), (0, 0.68, -1.1), 0.02, 0, 8)                         # plate hanger
rbox(tr, (0, 0.6, -1.12), (0.22, 0.15, 0.02), 0, 8.0, 12, 1)                     # plate backing
rbox(tr, (-0.13, 0.38, -0.34), (0.03, 0.06, 0.66), 0, 4.0, 8, 3)                 # chain guard
for s in (-1, 1):
    tube(tr, (s * 0.11, 0.5, -0.22), (s * 0.11, 0.34, -0.68), 0.032, 2, 10)        # swingarm
    tube(tr, (s * 0.09, 1.07, 0.6), (s * 0.29, 1.07, 0.6), 0.018, 0, 8)           # clip-on bars
    tube(tr, (s * 0.26, 1.07, 0.6), (s * 0.37, 1.07, 0.6), 0.024, 0, 10)          # grips
    tube(tr, (s * 0.19, 1.08, 0.66), (s * 0.23, 1.21, 0.71), 0.009, 0, 6)             # mirror stalks
    rbox(tr, (s * 0.25, 1.23, 0.71), (0.1, 0.05, 0.025), 0, 3.0, 12, 1)           # mirror heads
    tube(tr, (s * 0.15, 0.95, 0.58), (s * 0.15, 0.55, -0.1), 0.028, 0, 8)         # frame rails under the tank
    tube(tr, (s * 0.07, 0.92, -0.42), (s * 0.06, 0.92, -1.0), 0.015, 0, 6)        # subframe
rbox(tr, (0, 0.5, -0.56), (0.14, 0.04, 0.3), 0, 4.0, 10, 3)                      # rear hugger
new_obj("Trim", tr, ["trim", "cabin", "housing"], 40)

# ---------------------------------------------------------------- Chrome: forks, pipes, silencer, fins, pegs
ch = bmesh.new()
for s in (-1, 1):
    tube(ch, (s * 0.09, 1.04, 0.62), (s * 0.09, 0.36, 0.69), 0.026, 0, 10)        # fork legs (to the axle)
    tube(ch, (s * 0.09, 1.1, 0.6), (s * 0.09, 0.95, 0.615), 0.03, 0, 10)          # fork tops above the clamp
    tube(ch, (s * 0.12, 0.44, -0.2), (s * 0.24, 0.44, -0.2), 0.016, 0, 8)         # footpegs
    tube(ch, (s * 0.12, 0.56, -0.5), (s * 0.21, 0.56, -0.5), 0.014, 0, 8)         # pillion pegs
    tube(ch, (s * 0.08, 0.55, 0.32), (s * 0.08, 0.27, 0.14), 0.024, 0, 10)        # exhaust headers
    tube(ch, (s * 0.08, 0.27, 0.14), (0.06, 0.26, -0.2), 0.024, 0, 10)
tube(ch, (0.06, 0.26, -0.2), (0.16, 0.44, -0.42), 0.026, 0, 10)                  # link pipe
tube(ch, (0.16, 0.45, -0.42), (0.17, 0.62, -0.8), 0.062, 0, 16, 0.052)           # silencer
tube(ch, (0.17, 0.62, -0.8), (0.17, 0.635, -0.84), 0.034, 0, 12)                 # silencer tip
tube(ch, (0, 0.52, -0.3), (0, 0.85, -0.55), 0.03, 0, 10)                         # rear shock
for k, y in enumerate((-0.06, 0, 0.06)):                                         # cooling fins
    f = rbox(ch, (0, 0.62 + y, 0.2), (0.34, 0.012, 0.22), 0, 8.0, 12, 1)
    transform(f, lambda x, yy, z: (x, 0.62 + (yy - 0.62) * math.cos(0.35) - (z - 0.2) * math.sin(0.35), 0.2 + (yy - 0.62) * math.sin(0.35) + (z - 0.2) * math.cos(0.35)))
new_obj("Chrome", ch, ["chrome"], 50)

# ---------------------------------------------------------------- lamps
for name, s in (("LampL", 1), ("LampR", -1)):
    lb = bmesh.new()
    # a slim lens set into the fairing's face, angled back along its side
    cx, cy, w, h = nose(0.95)
    rbox(lb, (s * 0.062, cy + 0.004, 0.955), (0.075, 0.048, 0.11), 0, 2.4, 14, 4)   # twin lamp pods through the beak
    new_obj(name, lb, ["lamp_head"], 60)
tl = bmesh.new()
loft(tl, [ring(0, 0.985, -1.07, 0.06, 0.02, 4.0, 12), ring(0, 0.99, -1.105, 0.055, 0.017, 4.0, 12)], True, 0)
new_obj("Tail", tl, ["lamp_tail"], 60)
gl = bmesh.new()   # 0 amber indicators, 1 red glow
for s in (-1, 1):
    tube(gl, (s * 0.16, 0.93, 0.9), (s * 0.2, 0.93, 0.9), 0.016, 0, 8)
    tube(gl, (s * 0.03, 0.74, -1.06), (s * 0.1, 0.74, -1.06), 0.014, 0, 8)
new_obj("Glow", gl, ["lamp_amber", "lamp_glow"], 60)
da = bmesh.new()
rbox(da, (0, 1.115, 0.635), (0.13, 0.06, 0.012), 0, 8.0, 10, 1)
new_obj("Dash", da, ["cabin"], 60)

# ---------------------------------------------------------------- report + export
tot = 0
for ob in scene.objects:
    if ob.type != "MESH":
        continue
    tris = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    tot += tris
    print(f"MODEL {ob.name:8s} {tris:6d} triangles")
print(f"MODEL total {tot} triangles (wheels shared, not counted)")
bpy.ops.object.select_all(action="DESELECT")
for ob in scene.objects:
    ob.select_set(ob.type == "MESH")
kw = dict(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_texcoords=False, export_normals=True,
          export_materials="EXPORT", export_yup=True, export_cameras=False, export_lights=False, export_extras=False,
          export_animations=False, export_skins=False, export_morph=False)
try:
    bpy.ops.export_scene.gltf(**kw, export_colors=False)
except TypeError:
    bpy.ops.export_scene.gltf(**kw)
print("MODEL wrote", OUT)

if PREVIEW:
    # wheels for the picture only (the game uses the shared GT rim and tyre)
    for zc in (0.68, -0.68):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.25, minor_radius=0.085, location=G(0, 0.34, zc), rotation=(0, math.pi / 2, 0))
        t = bpy.context.active_object
        t.data.materials.append(MATS["trim"])
        bpy.ops.mesh.primitive_cylinder_add(radius=0.19, depth=0.05, location=G(0, 0.34, zc), rotation=(0, math.pi / 2, 0))
        bpy.context.active_object.data.materials.append(MATS["housing"])
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("floor")
    fm.use_nodes = True
    fm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.32, 0.33, 0.36, 1)
    floor.data.materials.append(fm)
    world = bpy.data.worlds.new("w")
    scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.55, 0.62, 0.75, 1)
    sun = bpy.data.lights.new("sun", "SUN")
    sun.energy = 3.5
    so = bpy.data.objects.new("sun", sun)
    scene.collection.objects.link(so)
    so.rotation_euler = (math.radians(50), math.radians(10), math.radians(35))
    cam = bpy.data.cameras.new("cam")
    co = bpy.data.objects.new("cam", cam)
    scene.collection.objects.link(co)
    scene.camera = co
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 64
    scene.cycles.use_denoising = False
    scene.render.resolution_x = int(argv[2]) if len(argv) > 2 else 960
    scene.render.resolution_y = scene.render.resolution_x * 9 // 16
    views = (argv[3] if len(argv) > 3 else "front").split(",")
    EYES = {"front": ((2.0, 1.3, 2.4), (0, 0.7, 0.1)), "rear": ((-1.9, 1.4, -2.4), (0, 0.7, -0.2)), "side": ((3.3, 0.9, 0.0), (0, 0.65, 0.0)), "top": ((0.01, 3.6, 0.0), (0, 0, 0))}
    for vname in views:
        e, l = EYES[vname]
        cam.lens = 50
        eye, look = G(*e), G(*l)
        co.location = eye
        co.rotation_euler = (look - eye).to_track_quat("-Z", "Y").to_euler()
        scene.render.filepath = PREVIEW if len(views) == 1 else PREVIEW.replace(".png", f"-{vname}.png")
        bpy.ops.render.render(write_still=True)
    print("MODEL preview", PREVIEW)
