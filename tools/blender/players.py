# Realistic player parts for Drift District, built in Blender (Settings > Graphics > Character model: NEW).
#
#   blender -b --factory-startup -P tools/blender/players.py -- OUT_DIR [preview]
#   (tools/blender/players.sh runs it and writes assets/models/players.glb + src/game/models/players.glb.js)
#
# Every part is built on the joints of the game's rig (src/game/05-player.js makeHuman), in that part's own space,
# under the same name as the code-built ("classic") shape it replaces (the cache keys in src/game/human-model.js):
#   torso / jacket / pelvis / neck        hips space, minus the mesh's own offset (torso +0.30, pelvis -0.05, neck +0.51)
#   deltoid, upperArm, sleeve*, elbow*    the arm's space (pivot at the shoulder, the elbow 0.27 below)
#   fore, sleeveFore, cuff, hand          the forearm's space (pivot at the elbow)
#   legSkin, legPants, legJoggers, ...    the leg's space (pivot at the hip; the game cuts them at the knee, y -0.43)
#   sneaker, boot, sole                   leg space (the sole's bottom at y -0.886, where the gait puts the ground)
#   head*, ears*, face*.*                 the head's own space: the game scales the head group by HEAD_S (0.6, 0.78,
#                                         0.72), so a real-size head is built in metres and divided by that scale
# Game axes: x = the character's left, y = up, z = forward. Blender axes: (x, -z, y). Parts on the right of the
# body are built; the game mirrors them for the left (hands, thighs).
#
# Shapes are lofted from measured cross-sections (a real 1.78 m adult), smoothed with Blender's subdivision surface,
# given fabric folds and creases, decimated to a budget and shaded with ambient occlusion baked by Cycles into vertex
# colours (so armpits, folds, the gaps between fingers and the lips read without any texture).
import bpy, bmesh, sys, os, math, struct, json, base64, time
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
OUT = argv[0] if argv else "/tmp/players-out"
PREVIEW = "preview" in argv
os.makedirs(OUT, exist_ok=True)
T0 = time.time()
def log(*a): print("PLAYERS", f"{time.time() - T0:6.1f}s", *a, flush=True)

# ------------------------------------------------------------------ small maths
TAU = math.tau
def sstep(a, b, x):
    t = np.clip((np.asarray(x, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)
def gauss(x, c, s): return np.exp(-((np.asarray(x, float) - c) / s) ** 2)
def angd(a, b): return (np.asarray(a, float) - b + math.pi) % TAU - math.pi   # signed angle difference
def spline(keys, x):
    """Catmull-Rom through keyframes [(x, value), ...] (sorted by x), clamped at the ends"""
    xs = np.array([k[0] for k in keys], float); vs = np.array([k[1] for k in keys], float)
    x = np.asarray(x, float)
    out = np.empty_like(x)
    i = np.clip(np.searchsorted(xs, x) - 1, 0, len(xs) - 2)
    x0, x1 = xs[i], xs[i + 1]
    t = np.clip((x - x0) / (x1 - x0), 0, 1)
    p0 = vs[np.maximum(i - 1, 0)]; p1 = vs[i]; p2 = vs[i + 1]; p3 = vs[np.minimum(i + 2, len(xs) - 1)]
    # non-uniform spacing: scale tangents by the segment length
    h = x1 - x0
    hm = np.where(i > 0, xs[i] - xs[np.maximum(i - 1, 0)], h); hp = np.where(i + 2 < len(xs), xs[np.minimum(i + 2, len(xs) - 1)] - xs[i + 1], h)
    m1 = (p2 - p0) / np.maximum(h + hm, 1e-9) * h
    m2 = (p3 - p1) / np.maximum(h + hp, 1e-9) * h
    t2, t3 = t * t, t * t * t
    out = (2 * t3 - 3 * t2 + 1) * p1 + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2 + (t3 - t2) * m2
    return np.where(x <= xs[0], vs[0], np.where(x >= xs[-1], vs[-1], out))

# ------------------------------------------------------------------ mesh building (game axes)
class Mesh:
    def __init__(self, V=None, F=None):
        self.V = np.zeros((0, 3)) if V is None else np.asarray(V, float)
        self.F = [] if F is None else list(F)
    def add(self, other):
        o = len(self.V)
        self.V = np.vstack([self.V, other.V]) if len(self.V) else other.V.copy()
        self.F += [[i + o for i in f] for f in other.F]
        return self

def loft(nv, nu, ring, cap0=True, cap1=True, v0=0.0, v1=1.0):
    """ring(v, u) -> (N, 3) points for arrays v (rows) and u (columns): a tube with rows of nu points"""
    V = np.linspace(v0, v1, nv)[:, None] * np.ones((1, nu))
    U = (np.arange(nu) / nu)[None, :] * np.ones((nv, 1))
    P = ring(V, U)                                 # (nv, nu, 3)
    verts = P.reshape(-1, 3)
    F = []
    for i in range(nv - 1):
        for j in range(nu):
            a, b = i * nu + j, i * nu + (j + 1) % nu
            F.append([a, b, b + nu, a + nu])
    m = Mesh(verts, F)
    if cap0:
        c = len(m.V); m.V = np.vstack([m.V, P[0].mean(0)])
        m.F += [[c, (j + 1) % nu, j] for j in range(nu)]
    if cap1:
        c = len(m.V); m.V = np.vstack([m.V, P[-1].mean(0)])
        base = (nv - 1) * nu
        m.F += [[c, base + j, base + (j + 1) % nu] for j in range(nu)]
    return m

def superellipse(theta, n):
    s, c = np.sin(theta), np.cos(theta)
    e = 2.0 / n
    return np.sign(s) * np.abs(s) ** e, np.sign(c) * np.abs(c) ** e

def section_tube(keys, nv, nu, y0, y1, cap0=True, cap1=True, bumps=None, axis_y=True):
    """A body part lofted along y from y0 (v=0) to y1 (v=1) through cross-sections.
    keys: list of (y, dict(a=half-width x, b=half-depth z, cx, cz, n=superellipse exponent))
    bumps(y, theta) -> multiplicative radial offset (anatomy, folds); theta 0 = +z (front), pi/2 = +x (outer side)"""
    ky = [k[0] for k in keys]
    def prof(name, default):
        return [(k[0], k[1].get(name, default if not callable(default) else default(k[1]))) for k in keys]
    A, B = prof("a", 0.05), prof("b", lambda d: d.get("a", 0.05))
    CX, CZ, N = prof("cx", 0.0), prof("cz", 0.0), prof("n", 2.0)
    def ring(V, U):
        y = y0 + (y1 - y0) * V
        th = U * TAU
        a, b, cx, cz, n = spline(A, y), spline(B, y), spline(CX, y), spline(CZ, y), spline(N, y)
        sx, sz = superellipse(th, n)
        k = 1.0 + (bumps(y, th) if bumps else 0.0)
        return np.stack([cx + a * sx * k, y, cz + b * sz * k], -1)
    return loft(nv, nu, ring, cap0, cap1)

# ------------------------------------------------------------------ Blender objects
def g2b(P): return np.stack([P[:, 0], -P[:, 2], P[:, 1]], -1)     # game -> Blender
def b2g(P): return np.stack([P[:, 0], P[:, 2], -P[:, 1]], -1)     # Blender -> game
COLL = bpy.data.collections.new("parts"); bpy.context.scene.collection.children.link(COLL)
def to_obj(name, m, smooth=True):
    me = bpy.data.meshes.new(name)
    me.from_pydata([tuple(v) for v in g2b(m.V)], [], [tuple(f) for f in m.F])
    me.validate(); me.update()
    ob = bpy.data.objects.new(name, me)
    COLL.objects.link(ob)
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-6)
    bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = smooth
    return ob

def apply_mods(ob):
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.selected_objects: o.select_set(False)
    ob.select_set(True)
    dg = bpy.context.evaluated_depsgraph_get()
    ev = ob.evaluated_get(dg)
    me = bpy.data.meshes.new_from_object(ev)
    old = ob.data; ob.modifiers.clear(); ob.data = me; bpy.data.meshes.remove(old)

def subdivide(ob, levels=1):
    md = ob.modifiers.new("sub", "SUBSURF"); md.levels = levels; md.render_levels = levels; md.quality = 3
    apply_mods(ob)

def decimate(ob, tris):
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if n <= tris: return
    md = ob.modifiers.new("dec", "DECIMATE"); md.ratio = tris / n; md.use_collapse_triangulate = True
    apply_mods(ob)

def triangulate(ob):
    md = ob.modifiers.new("tri", "TRIANGULATE"); md.quad_method = "SHORTEST_DIAGONAL"
    apply_mods(ob)

def verts_g(ob):
    co = np.empty(len(ob.data.vertices) * 3); ob.data.vertices.foreach_get("co", co)
    return b2g(co.reshape(-1, 3))
def set_verts_g(ob, P):
    ob.data.vertices.foreach_set("co", g2b(P).reshape(-1)); ob.data.update()
def normals_g(ob):
    ob.data.update()
    n = np.empty(len(ob.data.vertices) * 3); ob.data.vertices.foreach_get("normal", n)
    return b2g(n.reshape(-1, 3))

def displace(ob, fn):
    """move every vertex along its normal by fn(P, N) metres (P, N in game axes)"""
    P, N = verts_g(ob), normals_g(ob)
    d = fn(P, N)
    set_verts_g(ob, P + N * d[:, None])

def orient_out(ob, centre_fn):
    """faces point away from centre_fn(face centres) (open tubes and shells, where 'outside' is ambiguous)"""
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.faces.ensure_lookup_table()
    C = np.array([b2g(np.array([f.calc_center_median()]))[0] for f in bm.faces])
    Nn = np.array([b2g(np.array([f.normal]))[0] for f in bm.faces])
    ctr = centre_fn(C)
    if np.sum(np.einsum("ij,ij->i", Nn, C - ctr)) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
    bm.to_mesh(ob.data); bm.free(); ob.data.update()

def recalc_out(ob):
    bm = bmesh.new(); bm.from_mesh(ob.data)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(ob.data); bm.free(); ob.data.update()

def bvh(ob):
    bm = bmesh.new(); bm.from_mesh(ob.data); bm.transform(ob.matrix_world)
    t = BVHTree.FromBMesh(bm); bm.free(); return t

def keep_inside(inner, outer, centre, axis=True, margin=0.004, ymin=-9, ymax=9):
    """pull inner's vertices in where they come within margin of outer, along the ray from the centre (an axis: the
    centre at the vertex's height), the way scripts/check-characters.mjs tests it"""
    T = bvh(outer)
    P = verts_g(inner)
    c = np.asarray(centre, float)
    moved = 0
    for i in range(len(P)):
        if not (ymin <= P[i, 1] <= ymax): continue
        o = c.copy()
        if axis: o[1] = P[i, 1]
        d = P[i] - o; L = np.linalg.norm(d)
        if L < 1e-5: continue
        d /= L
        far = None
        # the outermost layer of the shell along this ray
        start = Vector(g2b(o[None])[0]); dirb = Vector(g2b(d[None])[0])
        dist = 0.0
        for _ in range(8):
            hit = T.ray_cast(start + dirb * (dist + 1e-5), dirb, 2.0)
            if hit[0] is None: break
            dist = dist + 1e-5 + hit[3]; far = dist
        if far is None: continue
        if L > far - margin:
            P[i] = o + d * max(0.0, far - margin); moved += 1
    set_verts_g(inner, P)
    return moved

def keep_outside(outer, inner, centre, axis=True, margin=0.004, ymin=-9, ymax=9):
    """push outer's vertices out so every layer of inner stays margin inside it (rays from the centre / axis)"""
    T = bvh(inner)
    P = verts_g(outer)
    c = np.asarray(centre, float)
    moved = 0
    for i in range(len(P)):
        if not (ymin <= P[i, 1] <= ymax): continue
        o = c.copy()
        if axis: o[1] = P[i, 1]
        d = P[i] - o; L = np.linalg.norm(d)
        if L < 1e-5: continue
        d /= L
        start = Vector(g2b(o[None])[0]); dirb = Vector(g2b(d[None])[0])
        dist, far = 0.0, None
        for _ in range(8):
            hit = T.ray_cast(start + dirb * (dist + 1e-5), dirb, 2.0)
            if hit[0] is None: break
            dist = dist + 1e-5 + hit[3]; far = dist
        if far is None: continue
        if L < far + margin:
            P[i] = o + d * (far + margin); moved += 1
    set_verts_g(outer, P)
    return moved

PARTS = {}      # export name -> object
def part(name, ob, budget):
    triangulate(ob)
    decimate(ob, budget)
    PARTS[name] = ob
    return ob

# ------------------------------------------------------------------ fabric folds
def folds(P, keys, amp=0.003):
    """soft horizontal-ish folds: keys = [(y centre, y width, theta centre, theta width, depth, frequency), ...]"""
    return np.zeros(len(P))

log("start", OUT)

# ------------------------------------------------------------------ swept tubes (fingers, laces)
def sweep(path, radii, nu=10, cap0=True, cap1=True, flat=1.0, up=(0, 0, 1)):
    """a tube along a polyline (game axes) with a radius per point; flat < 1 squashes it along the 'up' side"""
    P = np.asarray(path, float); R = np.asarray(radii, float)
    T = np.gradient(P, axis=0); T /= np.linalg.norm(T, axis=1)[:, None]
    n0 = np.cross(T[0], up); n0 = n0 / np.linalg.norm(n0) if np.linalg.norm(n0) > 1e-6 else np.cross(T[0], [1, 0, 0])
    frames = [n0]
    for i in range(1, len(P)):            # parallel transport
        n = frames[-1] - T[i] * np.dot(frames[-1], T[i]); frames.append(n / np.linalg.norm(n))
    rings = []
    for i in range(len(P)):
        n = frames[i]; b = np.cross(T[i], n)
        th = np.arange(nu) / nu * TAU
        rings.append(P[i] + R[i] * (np.cos(th)[:, None] * n + flat * np.sin(th)[:, None] * b))
    rings = np.array(rings)
    def ring(V, U):
        return rings
    m = loft(len(P), nu, lambda V, U: rings, cap0, cap1)
    return m

def ellipsoid(c, r, nv=14, nu=18):
    def ring(V, U):
        ph = V * math.pi; th = U * TAU
        return np.stack([c[0] + r[0] * np.sin(ph) * np.sin(th), c[1] - r[1] * np.cos(ph), c[2] + r[2] * np.sin(ph) * np.cos(th)], -1)
    m = loft(nv, nu, ring, False, False)
    return m

# ------------------------------------------------------------------ body: torso (the shirt), pelvis (the jeans' seat)
def torso_keys(f):
    if not f:
        return [(-0.035, dict(a=0.176, b=0.116, n=2.3)), (0.02, dict(a=0.168, b=0.11, n=2.3)), (0.1, dict(a=0.158, b=0.104, n=2.35)),
                (0.19, dict(a=0.16, b=0.108, cz=0.002, n=2.4)), (0.27, dict(a=0.165, b=0.116, cz=0.006, n=2.5)),
                (0.35, dict(a=0.168, b=0.122, cz=0.01, n=2.6)), (0.41, dict(a=0.172, b=0.118, cz=0.008, n=2.8)),
                (0.46, dict(a=0.18, b=0.104, cz=0.0, n=3.1)), (0.495, dict(a=0.176, b=0.088, cz=-0.008, n=3.3)),
                (0.525, dict(a=0.142, b=0.074, cz=-0.012, n=2.8)), (0.548, dict(a=0.104, b=0.066, cz=-0.008, n=2.4)),
                (0.562, dict(a=0.084, b=0.06, cz=-0.003, n=2.2))]
    return [(-0.035, dict(a=0.172, b=0.114, n=2.3)), (0.02, dict(a=0.158, b=0.104, n=2.3)), (0.1, dict(a=0.138, b=0.095, n=2.3)),
            (0.19, dict(a=0.142, b=0.098, cz=0.002, n=2.4)), (0.27, dict(a=0.148, b=0.104, cz=0.006, n=2.5)),
            (0.35, dict(a=0.15, b=0.11, cz=0.008, n=2.6)), (0.41, dict(a=0.153, b=0.108, cz=0.006, n=2.7)),
            (0.46, dict(a=0.16, b=0.096, cz=0.0, n=3.0)), (0.495, dict(a=0.158, b=0.084, cz=-0.007, n=3.1)),
            (0.525, dict(a=0.128, b=0.071, cz=-0.01, n=2.7)), (0.548, dict(a=0.094, b=0.063, cz=-0.007, n=2.3)),
            (0.562, dict(a=0.08, b=0.058, cz=-0.003, n=2.2))]

def torso_bumps(f, shirt=True):
    def b(y, th):
        k = 0.0
        front = np.cos(th)
        # chest: pecs (or the bust), shoulder blades, the spine groove, the waist's soft sides
        if f:
            k = k + 0.2 * gauss(y, 0.345, 0.045) * np.exp(-(angd(np.abs(angd(th, 0)), 0.5) / 0.38) ** 2)
            k = k + 0.03 * gauss(y, 0.395, 0.03) * np.exp(-(angd(np.abs(angd(th, 0)), 0.4) / 0.4) ** 2)
        else:
            k = k + 0.055 * gauss(y, 0.375, 0.045) * np.exp(-(angd(np.abs(angd(th, 0)), 0.55) / 0.42) ** 2)
            k = k - 0.02 * gauss(y, 0.33, 0.03) * np.exp(-(angd(th, 0) / 0.18) ** 2)                   # between the pecs
        k = k + 0.045 * gauss(y, 0.39, 0.06) * np.exp(-(angd(np.abs(angd(th, math.pi)), 0.75) / 0.45) ** 2)   # shoulder blades
        k = k - (0.008 if shirt else 0.03) * sstep(0.02, 0.12, y) * sstep(0.5, 0.4, y) * np.exp(-(angd(th, math.pi) / 0.2) ** 2)
        k = k + 0.035 * gauss(y, 0.36, 0.08) * np.exp(-(angd(np.abs(angd(th, 0)), 1.9) / 0.35) ** 2)  # lats under the arms
        if shirt:
            # fabric: soft creases where a tee gathers at the sides of the waist and pulls from the armpits
            side = np.exp(-(angd(np.abs(angd(th, 0)), math.pi / 2) / 0.5) ** 2)
            k = k + 0.012 * np.sin(y * 95 + 1.3 * np.sign(np.sin(th))) * sstep(0.2, 0.05, y) * sstep(-0.03, 0.02, y) * side
            pull = np.exp(-(angd(np.abs(angd(th, 0)), 1.15) / 0.3) ** 2) * gauss(y, 0.4, 0.05)
            k = k + 0.01 * np.sin((y - 0.3) * 120 + np.abs(angd(th, 0)) * 9) * pull
            k = k + 0.012 * np.sin(th * 7 + y * 30) * gauss(y, -0.03, 0.012)          # a little wave in the hem
        return k
    return b

def build_torso(f):
    keys = torso_keys(f)
    m = section_tube(keys, 48, 48, -0.035, 0.562, cap0=True, cap1=True, bumps=torso_bumps(f))
    m.V[:, 1] -= 0.30                                  # the torso mesh sits 0.30 above the hips
    ob = to_obj(f"torso{'true' if f else 'false'}0", m)
    recalc_out(ob)
    subdivide(ob, 1)
    return ob

def build_jacket(f, torso):
    # an open jacket: the torso's shape, looser, hanging lower, with the front open (the tee shows)
    keys = [(y, dict(d, a=d["a"] * 1.07 + 0.008, b=d["b"] * 1.08 + 0.008)) for y, d in torso_keys(f)]
    keys = [(-0.1, dict(keys[0][1], a=keys[0][1]["a"] + 0.012, b=keys[0][1]["b"] + 0.006))] + keys
    ky = keys
    def bumps(y, th):
        k = torso_bumps(f, True)(y, th) * 0.8
        k = k + 0.02 * np.sin(y * 70 + np.abs(angd(th, 0)) * 4) * gauss(y, 0.12, 0.1) * np.exp(-(angd(np.abs(angd(th, 0)), 1.5) / 0.6) ** 2)
        return k
    open_ = 0.21     # half the opening at the front, as a fraction of a turn... (radians: 0.42)
    nu, nv = 44, 50
    A = [(k[0], k[1]["a"]) for k in ky]; B = [(k[0], k[1]["b"]) for k in ky]
    CZ = [(k[0], k[1].get("cz", 0.0)) for k in ky]; NN = [(k[0], k[1].get("n", 2.0)) for k in ky]
    y0, y1 = -0.1, 0.562
    V = []
    for i in range(nv):
        y = y0 + (y1 - y0) * i / (nv - 1)
        # the opening narrows toward the collar (lapels meet higher up)
        th0 = 0.42 - 0.12 * sstep(0.3, 0.55, y)
        for j in range(nu):
            th = th0 + (TAU - 2 * th0) * j / (nu - 1)
            a, b, cz, n = spline(A, y), spline(B, y), spline(CZ, y), spline(NN, y)
            sx, sz = superellipse(th, n)
            k = 1 + bumps(y, th)
            V.append([a * sx * k, y - 0.30, cz + b * sz * k])
    F = [[i * nu + j, i * nu + j + 1, (i + 1) * nu + j + 1, (i + 1) * nu + j] for i in range(nv - 1) for j in range(nu - 1)]
    m = Mesh(V, F)
    ob = to_obj(f"jacket{'true' if f else 'false'}", m)
    orient_out(ob, lambda C: np.stack([np.zeros(len(C)), C[:, 1], np.zeros(len(C))], -1))
    sol = ob.modifiers.new("thick", "SOLIDIFY"); sol.thickness = 0.006; sol.offset = 1.0; sol.use_rim = True
    apply_mods(ob)
    subdivide(ob, 1)
    return ob

def pelvis_keys(f):
    w = 1.06 if f else 1.0
    return [(-0.2, dict(a=0.05, b=0.045, cz=0.0, n=2.0)), (-0.185, dict(a=0.1 * w, b=0.075, n=2.3)), (-0.15, dict(a=0.168 * w, b=0.108, cz=-0.004, n=2.6)),
            (-0.09, dict(a=0.182 * w, b=0.118, cz=-0.006, n=2.6)), (-0.04, dict(a=0.178 * w, b=0.113, cz=-0.004, n=2.5)),
            (0.0, dict(a=0.168 * w, b=0.108, n=2.4)), (0.022, dict(a=0.164 * w, b=0.105, n=2.4))]

def build_pelvis(f):
    def bumps(y, th):
        k = 0.06 * gauss(y, -0.1, 0.04) * np.exp(-(angd(np.abs(angd(th, math.pi)), 0.5) / 0.45) ** 2)    # the seat
        k = k - 0.03 * gauss(y, -0.09, 0.06) * np.exp(-(angd(th, math.pi) / 0.12) ** 2)                 # the cleft, softly
        k = k + 0.018 * gauss(y, 0.008, 0.007)                                                           # the waistband
        k = k + 0.01 * np.sin(np.abs(angd(th, 0)) * 14) * gauss(y, -0.14, 0.03) * np.exp(-(angd(th, 0) / 0.6) ** 2)  # creases at the fly
        return k
    m = section_tube(pelvis_keys(f), 30, 48, -0.2, 0.022, cap0=True, cap1=True, bumps=bumps)
    m.V[:, 1] += 0.05                                   # the pelvis mesh sits 0.05 below the hips
    ob = to_obj(f"pelvis{'true' if f else 'false'}", m)
    recalc_out(ob); subdivide(ob, 1)
    return ob

def build_neck():
    keys = [(-0.04, dict(a=0.062, b=0.058, cz=-0.012)), (0.03, dict(a=0.058, b=0.054, cz=-0.006)), (0.09, dict(a=0.054, b=0.052, cz=0.0)),
            (0.15, dict(a=0.052, b=0.05, cz=0.004)), (0.19, dict(a=0.05, b=0.048, cz=0.006))]
    def bumps(y, th):   # the cords at the front of the neck (sternocleidomastoid) and the Adam's apple
        k = 0.06 * np.exp(-(angd(np.abs(angd(th, 0)), 0.75) / 0.3) ** 2) * gauss(y, 0.06, 0.06)
        k = k + 0.05 * np.exp(-(angd(th, 0) / 0.2) ** 2) * gauss(y, 0.09, 0.02)
        return k
    m = section_tube(keys, 16, 24, -0.04, 0.19, True, True, bumps)
    ob = to_obj("neck", m); recalc_out(ob); subdivide(ob, 1)
    return ob

# ------------------------------------------------------------------ arms (built for the right of the screen, +x)
OUT_SIDE = math.pi / 2          # theta of the outer side (+x)
def build_arms():
    obs = {}
    # deltoid: the shoulder's cap of muscle (in the shirt's colour under a sleeve, skin with a tank top)
    keys = [(-0.105, dict(a=0.034, b=0.037)), (-0.07, dict(a=0.046, b=0.047, cx=0.002)), (-0.025, dict(a=0.05, b=0.05, cx=0.002)),
            (0.004, dict(a=0.045, b=0.046, cx=-0.004)), (0.024, dict(a=0.03, b=0.034, cx=-0.012))]
    def dbump(y, th): return 0.06 * gauss(y, -0.05, 0.03) * np.exp(-(angd(th, OUT_SIDE) / 0.9) ** 2)
    obs["deltoid"] = to_obj("deltoid", section_tube(keys, 16, 28, -0.105, 0.024, True, True, dbump))
    # upper arm (skin): biceps in front, triceps behind
    keys = [(0.02, dict(a=0.041, b=0.044)), (-0.05, dict(a=0.042, b=0.045)), (-0.12, dict(a=0.04, b=0.046, cz=0.003)),
            (-0.19, dict(a=0.038, b=0.042, cz=0.002)), (-0.25, dict(a=0.034, b=0.036)), (-0.29, dict(a=0.032, b=0.033))]
    def ubump(y, th):
        k = 0.06 * gauss(y, -0.13, 0.05) * np.exp(-(angd(th, 0) / 0.6) ** 2)
        k = k + 0.05 * gauss(y, -0.09, 0.06) * np.exp(-(angd(th, math.pi) / 0.7) ** 2)
        return k
    obs["upperArm"] = to_obj("upperArm", section_tube(keys, 22, 24, -0.29, 0.02, True, True, ubump))
    # sleeves: a tee's short sleeve ends mid-arm; a long sleeve runs to the elbow (the forearm has its own)
    def sleeve(y0, y1, keys, name, fold_y):
        def b(y, th):
            k = 0.03 * np.sin(y * 140 + th * 2) * gauss(y, fold_y, 0.03) * np.exp(-(angd(th, -OUT_SIDE) / 1.0) ** 2)   # gathers under the arm
            k = k + 0.02 * gauss(y, y0 + 0.006, 0.006)                                                              # the hem
            return k
        return to_obj(name, section_tube(keys, 22, 26, y0, y1, False, False, b))
    sk = [(-0.152, dict(a=0.051, b=0.054)), (-0.1, dict(a=0.052, b=0.055)), (-0.04, dict(a=0.056, b=0.057)), (0.005, dict(a=0.054, b=0.055, cx=-0.003)), (0.034, dict(a=0.038, b=0.042, cx=-0.014))]
    obs["sleeveShort"] = sleeve(-0.152, 0.034, sk, "sleeveShort", -0.03)
    lk = [(-0.298, dict(a=0.046, b=0.049)), (-0.24, dict(a=0.048, b=0.051)), (-0.15, dict(a=0.051, b=0.054)), (-0.04, dict(a=0.056, b=0.057)), (0.005, dict(a=0.054, b=0.055, cx=-0.003)), (0.034, dict(a=0.038, b=0.042, cx=-0.014))]
    obs["sleeveLong"] = sleeve(-0.298, 0.034, lk, "sleeveLong", -0.25)
    # elbow balls (the joint, under the forearm's group): bare and sleeved
    obs["elbow"] = to_obj("elbow", ellipsoid((0, 0, -0.003), (0.034, 0.038, 0.036)))
    obs["elbowSleeve"] = to_obj("elbowSleeve", ellipsoid((0, 0, -0.002), (0.047, 0.05, 0.05)))
    # forearm (skin): the muscle near the elbow, tapering to a flat wrist (the palm faces the body)
    keys = [(0.02, dict(a=0.035, b=0.037)), (-0.03, dict(a=0.04, b=0.042)), (-0.09, dict(a=0.035, b=0.038)), (-0.15, dict(a=0.027, b=0.032)),
            (-0.19, dict(a=0.02, b=0.029)), (-0.21, dict(a=0.019, b=0.028))]
    def fbump(y, th):
        return 0.07 * gauss(y, -0.04, 0.035) * np.exp(-(angd(th, 0.6) / 0.6) ** 2) + 0.04 * gauss(y, -0.2, 0.01) * np.exp(-(angd(np.abs(angd(th, 0)), math.pi / 2) / 0.35) ** 2)
    obs["fore"] = to_obj("fore", section_tube(keys, 20, 24, -0.21, 0.02, True, True, fbump))
    fk = [(-0.2, dict(a=0.037, b=0.041)), (-0.15, dict(a=0.043, b=0.046)), (-0.06, dict(a=0.049, b=0.051)), (0.03, dict(a=0.05, b=0.052))]
    def fsb(y, th): return 0.04 * np.sin(y * 160 + th * 3) * gauss(y, -0.165, 0.025) + 0.03 * np.sin(y * 120) * gauss(y, 0.0, 0.03) * np.exp(-(angd(th, 0) / 0.8) ** 2)
    obs["sleeveFore"] = to_obj("sleeveFore", section_tube(fk, 20, 24, -0.2, 0.03, False, False, fsb))
    ck = [(-0.208, dict(a=0.034, b=0.038)), (-0.2, dict(a=0.036, b=0.04)), (-0.18, dict(a=0.036, b=0.04)), (-0.175, dict(a=0.033, b=0.037))]
    obs["cuff"] = to_obj("cuff", section_tube(ck, 6, 24, -0.208, -0.175, False, False))
    for k, ob in obs.items():
        if k.startswith("sleeve") or k == "cuff": orient_out(ob, lambda C: np.stack([np.zeros(len(C)), C[:, 1], np.zeros(len(C))], -1))
        else: recalc_out(ob)
    return obs

def build_hand():
    """the right hand (+x): palm toward the body (-x), thumb forward (+z), fingers relaxed in a soft curl"""
    m = Mesh()
    # palm and the back of the hand, from the wrist (y -0.2) to the knuckles (y -0.285)
    keys = [(-0.292, dict(a=0.011, b=0.036, cx=-0.002, n=2.6)), (-0.282, dict(a=0.014, b=0.041, cx=-0.001, n=2.8)), (-0.255, dict(a=0.0155, b=0.04, n=2.8)),
            (-0.225, dict(a=0.0165, b=0.034, n=2.6)), (-0.205, dict(a=0.018, b=0.029, n=2.3)), (-0.195, dict(a=0.019, b=0.028))]
    def pb(y, th):   # the thumb's mound (front, palm side) and the heel of the hand
        k = 0.25 * gauss(y, -0.225, 0.018) * np.exp(-(angd(th, -0.55) / 0.45) ** 2)
        k = k + 0.12 * gauss(y, -0.215, 0.015) * np.exp(-(angd(th, -2.3) / 0.5) ** 2)
        return k
    m.add(section_tube(keys, 14, 24, -0.292, -0.195, True, True, pb))
    # fingers: index (front) to little finger (back); joints bend toward the palm (-x)
    fingers = [(0.026, 0.074, 0.0088), (0.009, 0.082, 0.0087), (-0.009, 0.077, 0.0083), (-0.025, 0.062, 0.0074)]
    for zi, (z0, L, r) in enumerate(fingers):
        segs = [0.45, 0.3, 0.25]; bends = [0.22, 0.55, 0.38]
        p = np.array([0.0, -0.281, z0]); d = np.array([0.0, -1.0, 0.0])
        spread = (zi - 1.5) * 0.04
        d = np.array([0.0, -math.cos(spread), math.sin(spread)])
        pts, rad = [p.copy()], [r]
        for s, bnd in zip(segs, bends):
            # rotate the direction toward -x by the joint's bend
            c, sn = math.cos(bnd), math.sin(bnd)
            d = np.array([d[0] * c + d[1] * sn, -d[0] * sn + d[1] * c, d[2]])
            for t in (0.5, 1.0):
                pts.append(pts[-1] + d * L * s * 0.5); rad.append(r * (1 - 0.22 * (len(pts) / 7)))
        rad[-1] *= 0.82
        m.add(sweep(pts, rad, nu=10, cap0=True, cap1=True, flat=0.88, up=(1, 0, 0)))
    # thumb: from the heel of the palm, forward and down, curling toward the index finger
    tp = [np.array([-0.006, -0.212, 0.022])]
    d = np.array([-0.25, -0.62, 0.74]); d /= np.linalg.norm(d)
    tr = [0.0115]
    for s, bnd in [(0.022, 0.2), (0.022, 0.25), (0.018, 0.35), (0.016, 0.3)]:
        c, sn = math.cos(bnd), math.sin(bnd)
        d = np.array([d[0] * c - d[2] * sn * 0.4, d[1] * c - 0.2 * sn, d[2] * c + d[0] * sn * 0.3]); d /= np.linalg.norm(d)
        tp.append(tp[-1] + d * s); tr.append(tr[-1] * 0.92)
    tr[-1] *= 0.85
    m.add(sweep(tp, tr, nu=10, cap0=True, cap1=True, flat=0.85, up=(1, 0, 0)))
    ob = to_obj("hand", m)
    recalc_out(ob)
    return ob

# ------------------------------------------------------------------ legs (leg space: the hip joint at 0; built for the +x leg, the
# inner side is -x, so the thigh leans in a little toward the crotch)
INNER = -math.pi / 2
def leg_skin_keys():
    return [(0.02, dict(a=0.075, b=0.079, cx=-0.02)), (-0.1, dict(a=0.076, b=0.08, cx=-0.018)), (-0.25, dict(a=0.065, b=0.068, cx=-0.01)),
            (-0.37, dict(a=0.052, b=0.055, cx=-0.004)), (-0.43, dict(a=0.047, b=0.05, cz=0.002)), (-0.5, dict(a=0.048, b=0.054, cz=-0.006)),
            (-0.58, dict(a=0.047, b=0.053, cz=-0.008)), (-0.67, dict(a=0.037, b=0.041, cz=-0.004)), (-0.75, dict(a=0.031, b=0.034, cz=-0.002)),
            (-0.82, dict(a=0.03, b=0.033, cz=0.0))]
def leg_skin_bumps(y, th):
    k = 0.07 * gauss(y, -0.41, 0.025) * np.exp(-(angd(th, 0) / 0.5) ** 2)                                  # kneecap
    k = k - 0.03 * gauss(y, -0.45, 0.02) * np.exp(-(angd(np.abs(angd(th, 0)), 0.8) / 0.3) ** 2)          # either side of it
    k = k + 0.08 * gauss(y, -0.53, 0.05) * np.exp(-(angd(np.abs(angd(th, math.pi)), 0.5) / 0.5) ** 2)    # calf, two heads
    k = k + 0.05 * gauss(y, -0.2, 0.09) * np.exp(-(angd(th, 0.3) / 0.6) ** 2)                            # quads
    k = k - 0.03 * gauss(y, -0.3, 0.07) * np.exp(-(angd(th, INNER + 0.4) / 0.5) ** 2)                    # the inner thigh flattens
    k = k + 0.06 * gauss(y, -0.79, 0.015) * np.exp(-(angd(np.abs(angd(th, 0)), math.pi / 2) / 0.4) ** 2)  # ankle bones
    return k

def fabric_leg(keys, y0, y1, hem_y, stack, name, crease_back=True, cap=False):
    def b(y, th):
        k = 0.0
        # stacking folds at the hem, all round, strongest at the front and sides
        k = k + stack * np.sin(y * 110 + np.sin(th * 2) * 2.2) * sstep(hem_y + 0.1, hem_y + 0.02, y)
        # creases behind the knee and whiskers at the top of the thigh
        if crease_back:
            k = k + 0.02 * np.sin(y * 150 + th * 2) * gauss(y, -0.44, 0.04) * np.exp(-(angd(th, math.pi) / 0.7) ** 2)
        k = k + 0.012 * np.sin(y * 120 + th * 6) * gauss(y, -0.04, 0.04) * np.exp(-(angd(th, -0.6) / 0.5) ** 2)
        k = k + 0.015 * gauss(y, hem_y + 0.004, 0.005)                                       # the hem's turned edge
        return k
    ob = to_obj(name, section_tube(keys, 64, 28, y0, y1, cap, cap, b))
    orient_out(ob, lambda C: np.stack([np.zeros(len(C)), C[:, 1], np.zeros(len(C))], -1))
    return ob

def build_legs():
    obs = {}
    obs["legSkin"] = to_obj("legSkin", section_tube(leg_skin_keys(), 70, 26, -0.82, 0.02, True, True, leg_skin_bumps)); recalc_out(obs["legSkin"])
    jeans = [(-0.79, dict(a=0.06, b=0.063)), (-0.7, dict(a=0.059, b=0.062)), (-0.55, dict(a=0.061, b=0.066, cz=-0.004)), (-0.43, dict(a=0.061, b=0.063, cx=-0.003)),
             (-0.25, dict(a=0.074, b=0.077, cx=-0.01)), (-0.1, dict(a=0.085, b=0.088, cx=-0.017)), (0.035, dict(a=0.084, b=0.087, cx=-0.018))]
    obs["legPants"] = fabric_leg(jeans, -0.79, 0.035, -0.79, 0.04, "legPants")
    jog = [(-0.712, dict(a=0.052, b=0.055)), (-0.68, dict(a=0.06, b=0.063)), (-0.6, dict(a=0.064, b=0.068, cz=-0.004)), (-0.43, dict(a=0.064, b=0.066, cx=-0.003)),
           (-0.25, dict(a=0.078, b=0.081, cx=-0.01)), (-0.1, dict(a=0.089, b=0.092, cx=-0.016)), (0.035, dict(a=0.088, b=0.09, cx=-0.018))]
    j = fabric_leg(jog, -0.712, 0.035, -0.712, 0.07, "legJoggers")
    cuff = [(-0.768, dict(a=0.05, b=0.054)), (-0.76, dict(a=0.052, b=0.056)), (-0.715, dict(a=0.052, b=0.056)), (-0.705, dict(a=0.05, b=0.054))]
    def cb(y, th): return 0.025 * np.sin(th * 26) * sstep(-0.765, -0.755, y) * sstep(-0.705, -0.715, y)       # ribbing
    c = to_obj("legJoggers.cuff", section_tube(cuff, 8, 52, -0.768, -0.705, False, False, cb))
    orient_out(c, lambda C: np.stack([np.zeros(len(C)), C[:, 1], np.zeros(len(C))], -1))
    obs["legJoggers"] = join([j, c], "legJoggers")
    shorts = [(-0.37, dict(a=0.086, b=0.088, cx=-0.006)), (-0.3, dict(a=0.087, b=0.09, cx=-0.008)), (-0.15, dict(a=0.09, b=0.093, cx=-0.014)), (0.035, dict(a=0.09, b=0.092, cx=-0.018))]
    def sb(y, th):
        k = 0.02 * np.sin(th * 3 + y * 40) * sstep(-0.25, -0.36, y)                                       # the hem swings
        k = k + 0.014 * gauss(y, -0.366, 0.005)
        k = k + 0.015 * np.sin(y * 120 + th * 4) * gauss(y, -0.06, 0.05) * np.exp(-(angd(th, INNER) / 0.6) ** 2)
        return k
    obs["legShorts"] = to_obj("legShorts", section_tube(shorts, 30, 30, -0.37, 0.035, False, False, sb))
    orient_out(obs["legShorts"], lambda C: np.stack([np.zeros(len(C)), C[:, 1], np.zeros(len(C))], -1))
    # knee balls fill the bend (the shin group turns about the knee); the size of each leg there
    # (a short barrel with flat ends rather than a ball: the leg above and below stays inside it at every height it spans)
    for kind, (a, b) in (("skin", (0.051, 0.055)), ("pants", (0.056, 0.058)), ("joggers", (0.054, 0.058))):
        keys = [(-0.024, dict(a=a - 0.003, b=b - 0.003)), (-0.014, dict(a=a, b=b)), (0.014, dict(a=a, b=b)), (0.024, dict(a=a - 0.003, b=b - 0.003))]
        obs[f"knee{kind}"] = to_obj(f"knee{kind}", section_tube(keys, 8, 24, -0.024, 0.024, True, True)); recalc_out(obs[f"knee{kind}"])
    return obs

def join(obs, name):
    for o in bpy.context.selected_objects: o.select_set(False)
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active; ob.name = name; ob.data.name = name
    return ob

# ------------------------------------------------------------------ shoes (leg space; the ground at y -0.886)
SOLE_BOT, SOLE_TOP = -0.886, -0.862
def shoe_loft(name, z0, z1, top, halfw, medial, nz=40, nu=36, chunky=1.0, flatbot=SOLE_TOP - 0.002):
    """an upper lofted heel (z0) to toe (z1): each section a rounded arch from the sole's top to top(z), half width halfw(z)"""
    def ring(V, U):
        z = z0 + (z1 - z0) * V
        t = top(z); w = halfw(z); cx = medial(z)
        th = U * TAU
        sx, sy = superellipse(th, 2.6 * chunky)          # sin -> x, cos -> y
        yc = (t + flatbot) / 2; hy = (t - flatbot) / 2
        y = np.maximum(yc + hy * sy, flatbot)
        # the toe and the heel round off in plan view
        return np.stack([cx + w * sx, y, z], -1)
    m = loft(nz, nu, ring, True, True)
    return to_obj(name, m)

def build_shoes():
    obs = {}
    # sneaker: a low heel collar, a padded tongue, a rounded toe box with a little toe spring
    top = lambda z: spline([(-0.07, -0.845), (-0.066, -0.79), (-0.04, -0.786), (0.0, -0.795), (0.05, -0.8), (0.1, -0.826), (0.15, -0.845), (0.185, -0.856), (0.198, -0.86)], z)
    hw = lambda z: spline([(-0.07, 0.012), (-0.064, 0.032), (-0.04, 0.038), (0.02, 0.042), (0.09, 0.047), (0.13, 0.048), (0.17, 0.04), (0.19, 0.026), (0.198, 0.01)], z)
    med = lambda z: -0.006 * sstep(0.06, 0.18, z)
    up = shoe_loft("sneaker", -0.07, 0.198, top, hw, med)
    recalc_out(up)
    # laces: five flat bars across the instep, lying on the upper; a heel tab
    P = verts_g(up)
    lace = Mesh()
    T = bvh(up)
    for i, z in enumerate(np.linspace(0.015, 0.1, 5)):
        pts = []
        for x in np.linspace(-0.018, 0.018, 7):
            o = Vector(g2b(np.array([[x + med(z), -0.7, z]]))[0]); d = Vector(g2b(np.array([[0, -1.0, 0]]))[0])
            h = T.ray_cast(o, d, 1.0)
            yy = b2g(np.array([tuple(h[0])]))[0][1] if h[0] else top(z)
            pts.append([x + med(z), yy + 0.0025, z + 0.004 * (x / 0.018) ** 2 * (1 if i % 2 else -1)])
        lace.add(sweep(pts, [0.0022] * 7, nu=6, flat=0.45, up=(0, 1, 0)))
    tab = ellipsoid((0, -0.785, -0.066), (0.012, 0.012, 0.006), 8, 10)
    obs["sneaker"] = join([up, to_obj("laces", lace), to_obj("tab", tab)], "sneaker")
    # sole: the midsole with a raised rim and tread on the bottom, a touch of toe spring
    def sring(V, U):
        z = -0.077 + 0.285 * V
        th = U * TAU
        w = spline([(-0.077, 0.016), (-0.07, 0.036), (-0.04, 0.043), (0.02, 0.046), (0.09, 0.052), (0.13, 0.053), (0.17, 0.045), (0.195, 0.03), (0.208, 0.012)], z) + 0.0
        sx, sy = superellipse(th, 3.2)
        spring = 0.012 * sstep(0.13, 0.208, z) ** 2
        y = (SOLE_BOT + SOLE_TOP) / 2 + sy * (SOLE_TOP - SOLE_BOT) / 2 + spring
        x = w * sx + -0.006 * sstep(0.06, 0.18, z)
        return np.stack([x, y, z], -1)
    sole = to_obj("sole", loft(36, 40, sring, True, True)); recalc_out(sole)
    subdivide(sole, 1)
    def tread(P, N):
        bot = (N[:, 1] < -0.7) & (P[:, 1] < SOLE_BOT + 0.004)
        return np.where(bot, -0.0015 * (np.sin(P[:, 2] * 260) > 0.3), 0) + 0.0012 * gauss(P[:, 1], SOLE_TOP - 0.004, 0.002)
    displace(sole, tread)
    obs["sole"] = sole
    # boot: a work boot, higher and rounder in the toe, with a shaft round the ankle (snug enough for a jogger's cuff)
    btop = lambda z: spline([(-0.07, -0.84), (-0.068, -0.79), (-0.03, -0.775), (0.01, -0.78), (0.06, -0.795), (0.11, -0.818), (0.16, -0.838), (0.19, -0.85), (0.2, -0.855)], z)
    bhw = lambda z: spline([(-0.07, 0.014), (-0.066, 0.035), (-0.04, 0.041), (0.02, 0.045), (0.09, 0.05), (0.13, 0.05), (0.17, 0.045), (0.193, 0.032), (0.2, 0.014)], z)
    bu = shoe_loft("boot", -0.07, 0.2, btop, bhw, med, chunky=1.2); recalc_out(bu)
    shaft = [(-0.8, dict(a=0.042, b=0.047, cz=-0.006)), (-0.77, dict(a=0.043, b=0.046, cz=-0.004)), (-0.73, dict(a=0.043, b=0.045, cz=-0.002)), (-0.705, dict(a=0.044, b=0.046, cz=-0.001)), (-0.698, dict(a=0.045, b=0.047))]
    def shb(y, th): return 0.03 * gauss(y, -0.702, 0.004) + 0.012 * np.sin(y * 200) * np.exp(-(angd(th, 0) / 0.5) ** 2) * sstep(-0.79, -0.76, y)
    sh = to_obj("bootShaft", section_tube(shaft, 14, 28, -0.8, -0.698, True, True, shb)); recalc_out(sh)
    lace = Mesh()
    for z, y in zip(np.linspace(0.0, 0.08, 4), np.linspace(-0.784, -0.8, 4)):
        lace.add(sweep([[-0.02, y + 0.002, z], [0, y + 0.004, z + 0.002], [0.02, y + 0.002, z]], [0.0022] * 3, nu=6, flat=0.5, up=(0, 1, 0)))
    for y in np.linspace(-0.77, -0.715, 3):
        lace.add(sweep([[-0.02, y, 0.04], [0, y + 0.001, 0.048], [0.02, y, 0.04]], [0.002] * 3, nu=6, flat=0.5, up=(0, 0, 1)))
    obs["boot"] = join([bu, sh, to_obj("bootLaces", lace)], "boot")
    return obs

# ------------------------------------------------------------------ the head (built in real metres round the head group's origin;
# exported divided by HEAD_S, since the game scales the head group by it so the code-built hair, hats and beards fit too)
HEAD_S = np.array([0.6, 0.78, 0.72])
def head_shape(x, y, z, f):   # src/game/human-model.js headShape, on arrays
    x = x * (0.9 if f else 0.93); y = y * 1.04
    t = sstep(-0.01, -0.13, y)
    x = x * (1 - (0.3 if f else 0.22) * t)
    z = np.where(z > 0, z * (1 + 0.05 * t), z * (1 - 0.22 * t))
    z = np.where((z < 0) & (y > 0), z * (1 + 0.06 * np.minimum(1, np.maximum(y, 0) / 0.08)), z)
    return x, y, z
def classic_head_ring(f, r=0.14):
    def ring(V, U):
        th = V * math.pi; az = -math.pi + U * TAU
        s = np.sin(th)
        x, y, z = head_shape(r * s * np.sin(az), r * np.cos(th), r * s * np.cos(az), f)
        return np.stack([x * HEAD_S[0], y * HEAD_S[1], z * HEAD_S[2]], -1)
    return ring
def classic_head(f):   # the code-built head the hair and hats were made round, at real size
    ob = to_obj(f"classicHead{f}", loft(60, 96, classic_head_ring(f), False, False)); recalc_out(ob)
    return ob

def eye_at(f):
    return np.array([0.0305 if not f else 0.0298, 0.0125, 0.0])
EYE_R = 0.0118

def almond(dx, dy, f):
    """signed distance (metres, < 0 inside) to the eye opening: dx toward the outer corner, dy up"""
    W = 0.0142 if not f else 0.0145
    u = np.clip(dx / W, -1, 1)
    tilt = 0.0009 * u                                     # the outer corner sits a little higher
    up = (0.0058 if not f else 0.0066) * (1 - u * u) ** 0.75 * (1 - 0.18 * u) + tilt
    lo = -(0.004 if not f else 0.0043) * (1 - u * u) ** 0.9 * (1 + 0.15 * u) + tilt
    return np.maximum.reduce([dy - up, lo - dy, (np.abs(dx) - W) * 0.7])

def build_head(f):
    tag = "true" if f else "false"
    # a dense sphere-mapped sheet on the classic head (98.5%), sculpted, then decimated
    base = classic_head_ring(f, 0.14 * 0.985)
    nv, nu = 260, 380
    m = loft(nv, nu, lambda V, U: base(V * 0.985 + 0.0075, U), True, True)
    m.V[:, 1] = np.where(m.V[:, 1] < -0.055, -0.055 + (m.V[:, 1] + 0.055) * 0.86, m.V[:, 1])   # a shorter lower face than the code-built head's
    P = m.V.copy()
    x, y, z = P[:, 0], P[:, 1], P[:, 2]
    ax = np.abs(x)
    front = sstep(0.02, 0.06, z)
    d = np.zeros(len(P))
    E = eye_at(f)
    # forehead flatter and the brow ridge (more for him); temples; the bridge of the nose sits back between the eyes
    d += (0.0016 if not f else 0.0008) * gauss(y, 0.03, 0.008) * gauss(ax, 0.026, 0.02) * front
    d -= 0.0055 * gauss(y, 0.03, 0.025) * gauss(ax, 0.066, 0.012) * sstep(-0.03, 0.03, z)
    d -= 0.0028 * gauss(y, 0.014, 0.01) * gauss(x, 0, 0.009) * front
    # eye sockets
    d -= 0.0035 * gauss(ax, E[0], 0.016) * gauss(y, E[1] + 0.001, 0.011) * front
    # cheekbones forward and out, the hollow under them, the soft fold from the nose to the mouth's corners
    d += 0.0015 * gauss(ax, 0.045, 0.012) * gauss(y, -0.016, 0.01) * front
    d -= (0.004 if not f else 0.0025) * gauss(ax, 0.058, 0.012) * gauss(y, -0.05, 0.018) * sstep(-0.01, 0.04, z)
    nl = gauss(ax - (0.018 + (-0.024 - y) * 0.35), 0, 0.0035) * sstep(-0.016, -0.026, y) * sstep(-0.062, -0.052, y)
    d -= 0.0018 * nl * front
    # the mouth sits in: the lips are their own part, pressed into the face here; a groove under the lower lip; the chin
    d -= 0.0035 * gauss(ax, 0, 0.022) * gauss(y, -0.051, 0.008) * front
    d -= 0.0016 * gauss(ax, 0, 0.012) * gauss(y, -0.067, 0.005) * front
    d += 0.001 * gauss(ax, 0, 0.012) * gauss(y, -0.08, 0.008) * front
    # under the nose (the philtrum's groove)
    d -= 0.001 * gauss(ax, 0.0, 0.003) * gauss(y, -0.041, 0.005) * front
    # a stronger jaw line and corner for him
    if not f:
        d += 0.0012 * gauss(y, -0.075, 0.012) * gauss(ax, 0.055, 0.012) * sstep(-0.04, 0.0, z)
    # move along the outward normal of the base (approximately radial from the centre, scaled)
    nrm = P / (HEAD_S ** 2); nrm /= np.linalg.norm(nrm, axis=1)[:, None]
    P = P + nrm * d[:, None]
    # eyelids: near each eye, the skin wraps the eyeball: below it inside the opening (the eye shows), over it outside
    PZ = P[:, 2].copy()
    eyes = {}
    for s_ in (-1, 1):
        ex, ey = s_ * E[0], E[1]
        # the eyeball sits in the socket with its front just proud of the skin there; the skin then opens over it
        # inside the eye's opening (an almond) and wraps it as lids outside, with the crease above the upper lid
        sel = (np.abs(P[:, 0] - ex) < 0.003) & (np.abs(P[:, 1] - ey) < 0.003) & (P[:, 2] > 0)
        zf = PZ[sel].max() if np.any(sel) else 0.085
        ez = zf - EYE_R + 0.0008
        eyes[s_] = (ex, ey, ez)
        dx = (P[:, 0] - ex) * s_; dy = P[:, 1] - ey
        rr = (dx / 0.019) ** 2 + (dy / 0.0145) ** 2
        w = sstep(1.6, 0.7, rr) * (P[:, 2] > 0)
        q = EYE_R ** 2 - (P[:, 0] - ex) ** 2 - (P[:, 1] - ey) ** 2
        ball = np.where(q > 0, ez + np.sqrt(np.maximum(q, 0)), -1.0)
        a = almond(dx, dy, f)
        t = sstep(-0.0005, 0.0007, a)
        inside = np.minimum(PZ, ball - 0.0013)
        lids = np.maximum(PZ, ball + 0.0008 + 0.0005 * gauss(a, 0.0009, 0.0008))
        tgt = np.where(q > 0, (1 - t) * inside + t * lids, PZ)
        crease = -0.0008 * gauss(dy - (0.0095 + 0.002 * (1 - (dx / 0.016) ** 2)), 0, 0.0012) * sstep(0.02, 0.008, np.abs(dx))
        PZ = PZ * (1 - w) + (tgt + crease) * w
    P[:, 2] = PZ
    m.V = P
    ob = to_obj(f"head{tag}", m)
    recalc_out(ob)
    return ob, eyes

def build_eyes(f, eyes):
    wh, ir = Mesh(), Mesh()
    for s in (-1, 1):
        ex, ey, ez = eyes[s]
        wh.add(ellipsoid((ex, ey, ez), (EYE_R, EYE_R, EYE_R), 20, 24))
        # the iris: a shallow cap on the front of the eye, 0.25 mm proud (the pupil darkened in its vertex colours)
        def ring(V, U):
            r = 0.0059 * V; th = U * TAU
            xx = ex + r * np.sin(th); yy = ey + r * np.cos(th)
            zz = ez + np.sqrt(np.maximum((EYE_R + 0.0003) ** 2 - (xx - ex) ** 2 - (yy - ey) ** 2, 0)) + 0.0007 * (1 - (r / 0.0059) ** 2)
            return np.stack([xx, yy, zz], -1)
        ir.add(loft(8, 24, ring, False, False))
    w = to_obj(f"face{'true' if f else 'false'}.whites", wh); recalc_out(w)
    i = to_obj(f"face{'true' if f else 'false'}.irises", ir)
    orient_out(i, lambda C: np.array([[0, 0, 0]] * len(C)) + np.stack([np.sign(C[:, 0]) * eyes[1][0], np.full(len(C), eyes[1][1]), np.full(len(C), eyes[1][2])], -1))
    return w, i

def surface_z(T, x, y):
    o = Vector(g2b(np.array([[x, y, 0.3]]))[0]); d = Vector(g2b(np.array([[0, 0, -1.0]]))[0])
    h = T.ray_cast(o, d, 1.0)
    return b2g(np.array([tuple(h[0])]))[0][2] if h[0] else None

def build_nose(f, T):
    k = 0.92 if f else 1.0
    ys = [0.015, 0.004, -0.007, -0.017, -0.024, -0.029, -0.033, -0.036]
    face = [surface_z(T, 0.0, yy) for yy in ys]
    # (front z above the face, half width, back depth into the face, roundness)
    prof = [(-0.001, 0.005, 0.006, 1.9), (0.003, 0.0054, 0.006, 1.9), (0.0072, 0.006, 0.006, 2.0), (0.0115, 0.0072, 0.006, 2.2),
            (0.0148, 0.0095, 0.006, 2.5), (0.015, 0.014, 0.006, 2.7), (0.0128, 0.0152, 0.006, 2.7), (0.0085, 0.0118, 0.006, 2.5)]
    def ring(V, U):
        yy = spline([(ys[-1 - i], ys[-1 - i]) for i in range(len(ys))], 0) if False else None
        Y = np.interp(V, np.linspace(0, 1, len(ys)), ys)
        fz = np.interp(V, np.linspace(0, 1, len(ys)), [face[i] + prof[i][0] * k for i in range(len(ys))])
        hw = np.interp(V, np.linspace(0, 1, len(ys)), [prof[i][1] * k for i in range(len(ys))])
        bz = np.interp(V, np.linspace(0, 1, len(ys)), [face[i] - prof[i][2] for i in range(len(ys))])
        n = np.interp(V, np.linspace(0, 1, len(ys)), [prof[i][3] for i in range(len(ys))])
        th = U * TAU
        sx, sz = superellipse(th, n)
        zc = bz + (fz - bz) * 0.55
        zz = np.where(sz > 0, zc + (fz - zc) * sz, zc + (zc - bz) * sz)
        return np.stack([hw * sx, Y, zz], -1)
    m = loft(40, 32, ring, True, True)
    ob = to_obj(f"face{'true' if f else 'false'}.nose", m); recalc_out(ob); subdivide(ob, 1)
    # nostrils: two dents under the tip, and the wings' crease
    def dent(P, N):
        r = 0.0
        out = np.zeros(len(P))
        for s in (-1, 1):
            out -= 0.0024 * gauss(P[:, 0] - s * 0.0062, 0, 0.0028) * gauss(P[:, 1] + 0.031, 0, 0.0035) * (N[:, 1] < -0.2)
            out -= 0.0008 * gauss(np.abs(P[:, 0]) - 0.0135, 0, 0.0012) * gauss(P[:, 1] + 0.024, 0, 0.006)
        return out
    displace(ob, dent)
    return ob

def build_lips(f, T):
    W = 0.0225 if not f else 0.0215
    pts_up, pts_lo = [], []
    xs = np.linspace(-W, W, 33)
    zs = [surface_z(T, xx, -0.051) for xx in xs]
    def lip(upper):
        def ring(V, U):
            X = -W + 2 * W * U          # across the mouth (rows run across, a closed loop round each section)
            return None
        return ring
    # each lip: a loft across the mouth; its section a rounded wedge (the upper lip's cupid's bow, the fuller lower lip)
    def section(xx, upper, n=14):
        u = xx / W
        zf = np.interp(xx, xs, zs) + (0.0046 if upper else 0.005) * (1 - u * u) ** 0.6 * (1.15 if f else 1.0) - 0.0012
        if upper:
            top = -0.0445 + 0.0016 * gauss(u, 0.18, 0.12) + 0.0016 * gauss(u, -0.18, 0.12) - 0.0012 * gauss(u, 0, 0.08) - 0.003 * u * u
            bot = -0.0512 - 0.0004 * gauss(u, 0, 0.1) + 0.0004 * u * u
        else:
            top = -0.0512 + 0.0004 * u * u
            bot = -0.0585 + (0.0022 if f else 0.0016) * u * u - (0.0006 if f else 0)
        th = np.linspace(0, TAU, n, endpoint=False)
        yc = (top + bot) / 2; hy = (top - bot) / 2
        zc = zf - 0.004
        sy, sz = np.cos(th), np.sin(th)
        zz = np.where(sz > 0, zc + (zf - zc) * sz ** 0.7, zc + 0.004 * sz)
        bias = (-1 if upper else 1) * 0.0012 * np.clip(sz, 0, 1)        # the front rolls toward the meeting line
        return np.stack([np.full(n, xx), yc + hy * sy + bias * (1 - np.abs(sy)), zz], -1)
    out = Mesh()
    for upper in (True, False):
        rows = np.array([section(xx * (1 - 1e-3), upper) for xx in xs])
        out.add(loft(len(xs), rows.shape[1], lambda V, U: rows, True, True))
    ob = to_obj(f"face{'true' if f else 'false'}.lips", out); recalc_out(ob); subdivide(ob, 1)
    return ob

def build_brows(f, T):
    m = Mesh()
    for s in (-1, 1):
        xs = np.linspace(0.012, 0.047 if not f else 0.045, 14)
        pts, rad = [], []
        for xx in xs:
            u = (xx - 0.012) / (xs[-1] - 0.012)
            yy = 0.0275 + (0.003 if f else 0.0015) * math.sin(u * math.pi * 0.9) - 0.002 * u + (0.0 if not f else 0.001 * u)
            zz = surface_z(T, s * xx, yy)
            pts.append([s * xx, yy, (zz or 0.08) + 0.0002])
            rad.append((0.0026 if not f else 0.0019) * (1 - 0.6 * u * u) + 0.0006)
        m.add(sweep(pts, rad, nu=10, flat=0.2, up=(0, 0, 1)))
    ob = to_obj(f"face{'true' if f else 'false'}.brows", m); recalc_out(ob)
    return ob

def build_lashes(T, eyes):
    m = Mesh()
    for s in (-1, 1):
        ex, ey, ez = eyes[s]
        pts, rad = [], []
        for u in np.linspace(-0.95, 1.0, 16):
            dx = u * 0.0145
            up = 0.0066 * (1 - u * u) ** 0.75 * (1 - 0.18 * u) + 0.0009 * u
            q = EYE_R ** 2 - dx ** 2 - up ** 2
            zz = ez + math.sqrt(max(q, 0)) + 0.0016
            pts.append([ex + s * dx, ey + up + 0.0006 + 0.0012 * max(u, 0) ** 2, zz + 0.0006])
            rad.append(0.0011 + 0.0005 * max(u, 0))
        m.add(sweep(pts, rad, nu=8, flat=0.5, up=(0, 1, 0)))
    ob = to_obj("facetrue.lids", m); recalc_out(ob)
    return ob

def build_ears(f):
    m = Mesh()
    for s in (-1, 1):
        def ring(V, U):
            th = V * math.pi; ph = U * TAU
            # a thin shell: the outline of an ear (wider at the top), the helix's rim, the bowl in the middle
            sy, sz = np.cos(th), np.sin(th) * np.cos(ph)
            lat = np.sin(th) * np.sin(ph)
            h, dpt = 0.03, 0.0175 * (1 + 0.25 * np.clip(sy, 0, 1)) * (1 - 0.35 * np.clip(-sy, 0, 1))
            rim = np.sqrt(np.clip(sy ** 2 + sz ** 2, 0, 1))
            bowl = np.where(lat > 0, -0.55 * gauss(rim, 0.25, 0.35), 0.0)
            thick = 0.0042 * (1 + bowl) + 0.0016 * gauss(rim, 0.95, 0.1)
            xx = s * (0.0715 + 0.0055 + lat * thick * 1.0)
            return np.stack([xx, -0.004 + h * sy, -0.012 + dpt * sz - 0.004 * sy], -1)
        m.add(loft(22, 28, ring, False, False))
    ob = to_obj(f"ears{'true' if f else 'false'}", m)
    recalc_out(ob)
    return ob

# ------------------------------------------------------------------ hoodie: the pocket and strings, the hood lying behind the neck
def torso_ray(T, x, y, back=False):
    o = Vector(g2b(np.array([[x, y, -0.5 if back else 0.5]]))[0]); d = Vector(g2b(np.array([[0, 0, 1.0 if back else -1.0]]))[0])
    h = T.ray_cast(o, d, 1.0)
    return b2g(np.array([tuple(h[0])]))[0][2] if h[0] else None

def build_pocket(f, torso):
    T = bvh(torso)
    nx, ny = 24, 12
    V, F = [], []
    y0, y1 = -0.225, -0.115
    for j in range(ny + 1):
        yy = y0 + (y1 - y0) * j / ny
        hw = 0.112 - 0.024 * (j / ny)                         # wider at the bottom, the sides slant in
        for i in range(nx + 1):
            u = i / nx * 2 - 1
            xx = u * hw
            z = torso_ray(T, xx, yy) or 0.1
            puff = 0.0045 * (1 - u * u) ** 0.5 * math.sin(math.pi * j / ny) ** 0.5
            V.append([xx, yy, z + 0.0015 + puff])
    for j in range(ny):
        for i in range(nx):
            a = j * (nx + 1) + i
            F.append([a, a + 1, a + nx + 2, a + nx + 1])
    m = Mesh(V, F)
    # strings from the neckline down the chest, with tips
    for s in (-1, 1):
        pts = []
        for yy in np.linspace(0.252, 0.13, 10):
            xx = s * (0.03 + 0.004 * (0.252 - yy))
            pts.append([xx, yy, (torso_ray(T, xx, yy) or 0.1) + 0.0032])
        m.add(sweep(pts, [0.0028] * 9 + [0.0034], nu=8))
    ob = to_obj(f"pocket{'true' if f else 'false'}", m)
    orient_out(ob, lambda C: np.stack([np.zeros(len(C)), C[:, 1], np.full(len(C), -0.2)], -1))
    sol = ob.modifiers.new("thick", "SOLIDIFY"); sol.thickness = 0.002; sol.offset = -1.0
    apply_mods(ob)
    return ob

def build_hood(torso_m):
    T = bvh(torso_m)
    th0 = 1.35
    nv, nu = 18, 40
    V = []
    for j in range(nv):
        yy = 0.13 + (0.285 - 0.13) * j / (nv - 1)
        for i in range(nu):
            th = th0 + (TAU - 2 * th0) * i / (nu - 1)
            dirx, dirz = math.sin(th), math.cos(th)
            o = Vector(g2b(np.array([[dirx * 0.4, yy, dirz * 0.4]]))[0]); d = Vector(g2b(np.array([[-dirx, 0, -dirz]]))[0])
            h = T.ray_cast(o, d, 1.0)
            r = 0.4 - h[3] if h[0] else 0.0
            r = max(r, 0.075 if not False else 0.07)
            back = max(0.0, -dirz)
            v = j / (nv - 1)
            bulk = (0.012 + 0.03 * back) * math.sin(math.pi * min(1, v * 1.15)) ** 0.7 + 0.004
            fold = 0.004 * math.sin(th * 9 + yy * 40) * back
            # the opening rolls over at the top edge
            r2 = r + bulk + fold
            yo = yy - 0.03 * back * v ** 2
            V.append([dirx * r2, yo, dirz * r2 - 0.006 * back])
    F = [[j * nu + i, j * nu + i + 1, (j + 1) * nu + i + 1, (j + 1) * nu + i] for j in range(nv - 1) for i in range(nu - 1)]
    ob = to_obj("hood", Mesh(V, F))
    orient_out(ob, lambda C: np.stack([np.zeros(len(C)), C[:, 1], np.zeros(len(C))], -1))
    sol = ob.modifiers.new("thick", "SOLIDIFY"); sol.thickness = 0.008; sol.offset = -1.0; sol.use_rim = True
    apply_mods(ob); subdivide(ob, 1)
    return ob

# ------------------------------------------------------------------ helpers for the final pass
def shift(ob, dy):
    P = verts_g(ob); P[:, 1] += dy; set_verts_g(ob, P)

def bake_ao(group, dist=0.05, samples=48):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"; sc.cycles.samples = samples; sc.cycles.device = "CPU"; sc.render.bake.target = "VERTEX_COLORS"
    if sc.world is None: sc.world = bpy.data.worlds.new("w")
    sc.world.light_settings.distance = dist
    names = {o.name for o in group}
    for o in COLL.objects: o.hide_render = o.name not in names
    for o in bpy.context.selected_objects: o.select_set(False)
    mat = bpy.data.materials.get("bakeMat") or bpy.data.materials.new("bakeMat")
    for o in group:
        me = o.data
        if not me.materials: me.materials.append(mat)
        for a in list(me.color_attributes): me.color_attributes.remove(a)
        a = me.color_attributes.new("ao", "FLOAT_COLOR", "POINT")
        me.color_attributes.active_color = a
        i = list(me.color_attributes).index(a)
        me.color_attributes.render_color_index = i; me.color_attributes.active_color_index = i   # (the bake writes zeros without these)
        o.select_set(True)
    bpy.context.view_layer.objects.active = group[0]
    bpy.ops.object.bake(type="AO", target="VERTEX_COLORS")
    for o in COLL.objects: o.hide_render = False

def colours(ob):
    me = ob.data
    a = me.color_attributes.get("ao")
    if a is None: return np.ones((len(me.vertices), 3))
    c = np.empty(len(me.vertices) * 4); a.data.foreach_get("color", c)
    return c.reshape(-1, 4)[:, :3]

def set_colours(ob, C):
    me = ob.data; a = me.color_attributes.get("ao")
    c4 = np.ones((len(C), 4)); c4[:, :3] = C
    a.data.foreach_set("color", c4.reshape(-1))

def tris_of(ob):
    me = ob.data
    me.calc_loop_triangles()
    I = np.empty(len(me.loop_triangles) * 3, dtype=np.int64); me.loop_triangles.foreach_get("vertices", I)
    return I

def write_glb(path, items, meta):
    """items: [(name, P (n,3) float, N (n,3), C (n,3) or None, I (m,) int)] -> a plain float glb (pack-players.mjs quantizes it)"""
    js = {"asset": {"version": "2.0", "generator": "Drift District tools/blender/players.py"}, "scene": 0, "scenes": [{"nodes": []}],
          "nodes": [], "meshes": [], "accessors": [], "bufferViews": [], "buffers": [], "extras": meta}
    blob = bytearray()
    def view(data, target):
        while len(blob) % 4: blob.append(0)
        js["bufferViews"].append({"buffer": 0, "byteOffset": len(blob), "byteLength": len(data), "target": target})
        blob.extend(data); return len(js["bufferViews"]) - 1
    def acc(arr, ctype, typ, target, mm=False):
        a = {"bufferView": view(arr.tobytes(), target), "componentType": ctype, "count": int(len(arr) if typ == "SCALAR" else len(arr)), "type": typ}
        if mm: a["min"] = arr.min(0).tolist(); a["max"] = arr.max(0).tolist()
        js["accessors"].append(a); return len(js["accessors"]) - 1
    for name, P, N, C, I in items:
        attrs = {"POSITION": acc(P.astype(np.float32), 5126, "VEC3", 34962, True), "NORMAL": acc(N.astype(np.float32), 5126, "VEC3", 34962)}
        if C is not None: attrs["COLOR_0"] = acc(C.astype(np.float32), 5126, "VEC3", 34962)
        pr = {"attributes": attrs, "indices": acc(I.astype(np.uint32), 5125, "SCALAR", 34963)}
        js["meshes"].append({"name": name, "primitives": [pr]})
        js["nodes"].append({"name": name, "mesh": len(js["meshes"]) - 1})
        js["scenes"][0]["nodes"].append(len(js["nodes"]) - 1)
    while len(blob) % 4: blob.append(0)
    js["buffers"].append({"byteLength": len(blob)})
    jb = json.dumps(js).encode()
    jb += b" " * ((4 - len(jb) % 4) % 4)
    out = struct.pack("<III", 0x46546C67, 2, 12 + 8 + len(jb) + 8 + len(blob)) + struct.pack("<II", len(jb), 0x4E4F534A) + jb + struct.pack("<II", len(blob), 0x004E4942) + bytes(blob)
    open(path, "wb").write(out)
    return len(out)

# ================================================================== build everything
BUDGET = dict(torso=2600, jacket=2400, pelvis=1300, neck=320, deltoid=420, upperArm=700, sleeveShort=520, sleeveLong=720, elbow=180, elbowSleeve=180,
              fore=640, sleeveFore=560, cuff=160, hand=1100, legSkin=1300, legPants=1300, legJoggers=1600, legShorts=700, knee=160, sneaker=1300,
              boot=1600, sole=520, head=5600, ears=420, whites=520, irises=200, nose=520, lips=640, brows=200, lids=120, pocket=420, hood=900)
def budget_of(name):
    base = name.split(".")[-1] if "." in name else name
    for k in sorted(BUDGET, key=len, reverse=True):
        if base.startswith(k): return BUDGET[k]
    return 1000

objs = {}
for f in (False, True):
    t = build_torso(f); objs[t.name] = t
    objs[f"jacket{'true' if f else 'false'}"] = build_jacket(f, t)
    objs[f"pelvis{'true' if f else 'false'}"] = build_pelvis(f)
    objs[f"pocket{'true' if f else 'false'}"] = build_pocket(f, t)
objs["hood"] = build_hood(objs["torsofalse0"])
objs["neck"] = build_neck()
objs.update(build_arms())
objs["hand"] = build_hand()
objs.update(build_legs())
objs.update(build_shoes())
log("body built", len(objs))
head_groups, meta = {}, {"headS": HEAD_S.tolist(), "face": {}}
for f in (False, True):
    tag = "true" if f else "false"
    h, eyes = build_head(f)
    ch = classic_head(f)
    # the cranium stays inside the code-built head the hair, hats and beards were made round (the face is free)
    P = verts_g(h)
    log("head", tag, len(P), "verts")
    objs[f"head{tag}"] = h
    subdivide_later = []
    T = bvh(h)
    w, i = build_eyes(f, eyes)
    grp = [h, w, i, build_nose(f, T), build_lips(f, T), build_brows(f, T), build_ears(f)]
    if f: grp.append(build_lashes(T, eyes))
    for o in grp: objs[o.name] = o
    head_groups[f] = (grp, ch)
    E = eyes[1]
    meta["face"][tag] = {"eye": [float(E[0]), float(E[1]), float(E[2] + EYE_R)], "nose": [0.0, -0.021, float(surface_z(bvh(grp[3]), 0, -0.021) or 0.1) - 0.002],
                         "lip": [0.0, -0.053, float(surface_z(bvh(grp[4]), 0, -0.053) or 0.09) - 0.001]}
log("heads built")

# triangulate and decimate to each part's budget
for name, ob in objs.items():
    triangulate(ob); decimate(ob, budget_of(name))
log("decimated")

# fits the game checks (scripts/check-characters.mjs): rays out from the limb's axis / the head's centre
def clamp(inner, outer, **kw):
    n = keep_inside(objs[inner], objs[outer], (0, 0, 0), **kw)
    if n: log(f"  {inner} kept inside {outer}: {n} points")
for f in ("false", "true"):
    clamp(f"torso{f}0", f"jacket{f}", margin=0.0035)
    shift(objs[f"pelvis{f}"], -0.35); clamp(f"pelvis{f}", f"jacket{f}", margin=0.0035); shift(objs[f"pelvis{f}"], 0.35)
for inner in ("upperArm", "deltoid"):
    for outer in ("sleeveShort", "sleeveLong"): clamp(inner, outer, margin=0.003)
for inner in ("fore", "elbow"):
    for outer in ("sleeveFore", "elbowSleeve"): clamp(inner, outer, margin=0.003)
clamp("legSkin", "legShorts", margin=0.003)
clamp("legSkin", "legJoggers", margin=0.003, ymax=-0.42)
for k in ("kneeskin", "kneejoggers"):
    shift(objs[k], KNEE_Y_ := -0.43); clamp("legSkin", k, margin=0.003, ymin=-0.46, ymax=-0.4); shift(objs[k], 0.43)
for shoe in ("sneaker", "boot"): clamp(shoe, "legPants", margin=0.003, ymin=-0.79)
for f in (False, True):
    grp, ch = head_groups[f]
    h = grp[0]
    P = verts_g(h)
    face = (np.abs(P[:, 0]) < 0.052) & (P[:, 1] < 0.03) & (P[:, 1] > -0.1) & (P[:, 2] > 0.03)
    T = bvh(ch); n = 0
    for k in np.where(~face)[0]:
        d = P[k] / max(np.linalg.norm(P[k]), 1e-6)
        start = Vector((0, 0, 0)); dirb = Vector(g2b(d[None])[0])
        hit = T.ray_cast(start, dirb, 1.0)
        if hit[0] is not None and np.linalg.norm(P[k]) > hit[3] - 0.0022:
            P[k] = d * (hit[3] - 0.0022); n += 1
    set_verts_g(h, P); log(f"  head{f}: {n} points kept inside the classic head")
    bpy.data.objects.remove(ch)
log("fitted")

# shading: ambient occlusion baked into vertex colours (each part alone; a head with its face so the lids shade the eyes)
for name, ob in objs.items():
    if name.startswith(("head", "face", "ears")): continue
    recalc_out(ob) if not name.startswith(("sleeve", "leg", "jacket", "hood", "pocket", "cuff")) else None
    bake_ao([ob], dist=0.035 if name in ("hand",) else 0.05, samples=32)
for f in (False, True):
    bake_ao(head_groups[f][0], dist=0.02, samples=48)
log("baked")

def tone(name, C):
    ao = C.mean(1)
    lo = 0.62 if name.startswith(("head", "ears", "face")) else 0.45 if name.startswith(("neck", "hand", "upperArm", "fore", "elbow", "legSkin", "kneeskin")) else 0.3
    if name.endswith(".whites"): lo = 0.45
    v = lo + (1 - lo) * ao
    return np.stack([v, v, v], -1)

items, stats = [], {}
for name, ob in objs.items():
    me = ob.data; me.update()
    P = verts_g(ob); N = normals_g(ob); C = tone(name, colours(ob)); I = tris_of(ob)
    if name.endswith(".irises"):
        # the pupil and a darker ring at the iris's edge, fine streaks between
        for s in (-1, 1):
            E = np.array(meta["face"]["true" if "true" in name else "false"]["eye"]) * np.array([s, 1, 1])
            r = np.hypot(P[:, 0] - E[0], P[:, 1] - E[1])
            ang = np.arctan2(P[:, 1] - E[1], P[:, 0] - E[0])
            mine = np.sign(P[:, 0]) == s
            k = np.where(r < 0.0024, 0.05, 1.0) * (1 - 0.45 * sstep(0.0045, 0.0059, r)) * (1 + 0.12 * np.sin(ang * 23) * sstep(0.0026, 0.004, r))
            C[mine] *= k[mine, None]
    if name.startswith(("head", "face", "ears")):
        P = P / HEAD_S; N = N * HEAD_S; N /= np.linalg.norm(N, axis=1)[:, None]
    items.append((name, P, N, C, I)); stats[name] = len(I) // 3
meta["tris"] = stats
for f in ("false", "true"):
    for k in ("eye", "nose", "lip"): meta["face"][f][k] = (np.array(meta["face"][f][k]) / HEAD_S).round(5).tolist()
n = write_glb(os.path.join(OUT, "players-raw.glb"), items, meta)
log("wrote", n, "bytes,", sum(stats.values()), "triangles in", len(items), "parts")
for k, v in stats.items(): print(f"  {k:24s} {v}")

# ================================================================== preview: two people put together on the rig's joints, rendered in Cycles
if PREVIEW:
    from mathutils import Matrix
    for o in list(bpy.data.objects):
        if not any(c in (COLL,) for c in o.users_collection): bpy.data.objects.remove(o)   # the startup cube, camera and lamp
    C = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
    def Tg(x, y, z): return Matrix.Translation((x, y, z))
    def Rz(a): return Matrix.Rotation(a, 4, "Z")
    def Rx(a): return Matrix.Rotation(a, 4, "X")
    def Sx(s): return Matrix.Diagonal((s, 1, 1, 1))
    def srgb(h):
        c = [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255]
        return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c] + [1]
    MATS = {}
    def mat(name, hexc, rough=0.7):
        if name in MATS: return MATS[name]
        m = bpy.data.materials.new(name); m.use_nodes = True
        nt = m.node_tree; b = nt.nodes["Principled BSDF"]
        b.inputs["Roughness"].default_value = rough
        at = nt.nodes.new("ShaderNodeAttribute"); at.attribute_name = "ao"
        mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"; mix.inputs["Factor"].default_value = 1
        mix.inputs[6].default_value = srgb(hexc)
        nt.links.new(at.outputs["Color"], mix.inputs[7]); nt.links.new(mix.outputs[2], b.inputs["Base Color"])
        if name.startswith("skin"):
            b.inputs["Subsurface Weight"].default_value = 0.15; b.inputs["Subsurface Radius"].default_value = (0.01, 0.004, 0.002)
        MATS[name] = m; return m
    PCOLL = bpy.data.collections.new("preview"); bpy.context.scene.collection.children.link(PCOLL)
    def place(key, M, m):
        src = objs[key]
        o = bpy.data.objects.new(key + "_pv", src.data.copy())
        o.data.materials.clear(); o.data.materials.append(m)
        o.matrix_world = C @ M @ C.inverted()
        PCOLL.objects.link(o)
    def person(x0, f, top, bot, shoe, skin, colors):
        t = "true" if f else "false"
        armX = 0.195 if f else 0.215
        H = Tg(x0, 0.94, 0)
        sk, tp, bt, sh = mat(f"skin{skin}", skin, 0.55), mat(f"top{colors['top']}", colors["top"], 0.9), mat(f"bot{colors['bot']}", colors["bot"], 0.85), mat(f"shoe{colors['shoe']}", colors["shoe"], 0.5)
        place(f"torso{t}0", H @ Tg(0, 0.3, 0), tp)
        if top == "jacket": place(f"jacket{t}", H @ Tg(0, 0.3, 0), mat("jk", 0x2f2f34, 0.5))
        if top == "hoodie": place("hood", H @ Tg(0, 0.3, 0), tp); place(f"pocket{t}", H @ Tg(0, 0.3, 0), tp)
        place(f"pelvis{t}", H @ Tg(0, -0.05, 0), bt); place("neck", H @ Tg(0, 0.51, 0), sk)
        hd = H @ Tg(0, 0.7, 0)
        place(f"head{t}", hd, sk); place(f"ears{t}", hd, sk); place(f"face{t}.nose", hd, sk)
        place(f"face{t}.whites", hd, mat("white", 0xf4f1ea, 0.3)); place(f"face{t}.irises", hd, mat("iris" + t, colors["eye"], 0.2))
        place(f"face{t}.lips", hd, mat("lip" + t, colors["lip"], 0.45)); place(f"face{t}.brows", hd, mat("brow", 0x2a1d14, 0.8))
        if f: place("facetrue.lids", hd, mat("lash", 0x121214, 0.6))
        longS = top in ("jacket", "hoodie", "long")
        slm = mat("jk", 0x2f2f34, 0.5) if top == "jacket" else tp
        for s in (-1, 1):
            A = H @ Tg(s * armX, 0.5, 0) @ Rz(s * 0.1)
            Fm = A @ Tg(0, -0.27, 0) @ Rx(-0.15)
            mir = Sx(s)
            place("deltoid", A @ mir, slm)
            if longS: place("sleeveLong", A @ mir, slm); place("elbowSleeve", Fm @ mir, slm); place("sleeveFore", Fm @ mir, slm)
            else: place("upperArm", A @ mir, sk); place("sleeveShort", A @ mir, tp); place("elbow", Fm @ mir, sk); place("fore", Fm @ mir, sk)
            if top in ("jacket", "long"): place("cuff", Fm @ mir, slm)
            place("hand", Fm @ mir, sk)
            Lg = H @ Tg(s * 0.13, -0.05, 0)
            place({"pants": "legPants", "joggers": "legJoggers", "shorts": "legShorts"}[bot], Lg @ mir, bt)
            if bot == "shorts": place("legSkin", Lg @ mir, sk)
            place(shoe, Lg @ mir, sh); place("sole", Lg @ mir, mat("sole" + shoe, 0xeeeeea if shoe == "sneaker" else 0x26231f, 0.8))
    person(-0.45, False, "tee", "pants", "sneaker", 0xc68c62, dict(top=0xeeeeea, bot=0x2e4a78, shoe=0xf2f2f0, eye=0x3b2a1a, lip=0x9a5a4a))
    person(0.45, True, "jacket", "pants", "boot", 0xe0b08c, dict(top=0x2b2b30, bot=0x1e2a44, shoe=0x202022, eye=0x4a6a3a, lip=0xa45a52))
    person(1.35, False, "hoodie", "joggers", "sneaker", 0x8d5a3b, dict(top=0x7a1f1f, bot=0x2a2a2a, shoe=0x222222, eye=0x2a1a10, lip=0x7a4434))
    COLL.hide_render = True
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"; sc.cycles.samples = 48; sc.cycles.use_denoising = False
    sc.world.use_nodes = True; sc.world.node_tree.nodes["Background"].inputs[0].default_value = (0.75, 0.82, 0.95, 1); sc.world.node_tree.nodes["Background"].inputs[1].default_value = 0.9
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN")); sun.data.energy = 3.2; sun.rotation_euler = (0.9, 0.25, 0.6); PCOLL.objects.link(sun)
    gnd = bpy.data.meshes.new("gnd"); gnd.from_pydata([(-5, -5, 0), (5, -5, 0), (5, 5, 0), (-5, 5, 0)], [], [(0, 1, 2, 3)])
    go = bpy.data.objects.new("gnd", gnd); go.data.materials.append(mat("ground", 0x9a9a98, 0.9)); PCOLL.objects.link(go)
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam")); PCOLL.objects.link(cam); sc.camera = cam
    def shoot(name, eye, at, lens, w, h):
        sc.render.resolution_x, sc.render.resolution_y = w, h
        cam.data.lens = lens
        e = Vector(g2b(np.array([eye]))[0]); a = Vector(g2b(np.array([at]))[0])
        cam.location = e; cam.rotation_euler = (a - e).to_track_quat("-Z", "Y").to_euler()
        sc.render.filepath = os.path.join(OUT, f"preview-{name}.png"); bpy.ops.render.render(write_still=True)
        log("preview", name)
    for o in PCOLL.objects:
        if o.type == "MESH" and max(o.dimensions) > 1.2 and o.name != "gnd": log("big preview object", o.name, tuple(o.dimensions))
    shoot("bodies", [0.45, 1.05, 4.6], [0.45, 0.92, 0], 40, 1200, 900)
    shoot("bodies34", [3.0, 1.2, 3.6], [0.45, 0.92, 0], 40, 1200, 900)
    for i, x0 in enumerate((-0.45, 0.45, 1.35)):
        shoot(f"face{i}", [x0 + 0.12, 1.66, 0.5], [x0, 1.62, 0], 70, 600, 700)
