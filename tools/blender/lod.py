# A far-away version of a car model, for parked cars seen from a distance (src/game/24-parked.js): the whole car
# (wheels, dashboard and plates left out) joined into one mesh, its materials folded into five (paint, glass, trim,
# lamp_head, lamp_tail), then decimated to a few hundred triangles.
#
#   blender -b --factory-startup -P tools/blender/lod.py -- IN.glb OUT.glb [TARGET_TRIANGLES]
import bpy, sys

argv = sys.argv[sys.argv.index("--") + 1:]
IN, OUT = argv[0], argv[1]
TARGET = int(argv[2]) if len(argv) > 2 else 600
SKIP = {"Rim", "Tyre", "Dash", "Plates"}
FOLD = {"paint": "paint", "stripe": "paint", "cargo": "paint", "glass": "glass", "lamp_head": "lamp_head",
        "lamp_tail": "lamp_tail", "lamp_glow": "lamp_tail"}   # everything else (trim, chrome, cabin, housing...) is trim
SLOTS = ["paint", "glass", "trim", "lamp_head", "lamp_tail"]

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=IN)
import bmesh
from mathutils import Vector
KEEP = {"Body": 0.55, "Cabin": 0.25, "DoorFL": 0.05, "DoorFR": 0.05, "DoorRL": 0.035, "DoorRR": 0.035}   # share of TARGET
BOXES = {"LampL", "LampR", "Tail"}   # lamps: one box per lamp cluster (their colour is what shows from afar)
mats = {n: bpy.data.materials.new("lod_" + n) for n in SLOTS}
parts = []
for o in list(bpy.context.scene.objects):
    base = o.name.split(".")[0]
    if o.type != "MESH" or (base not in KEEP and base not in BOXES):
        bpy.data.objects.remove(o, do_unlink=True)
        continue
    bpy.ops.object.select_all(action="DESELECT")
    o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    me = o.data
    old = [m.name.split(".")[0] if m else "trim" for m in me.materials]
    if base in BOXES:   # replace with the bounding box of each connected piece
        bm = bmesh.new(); bm.from_mesh(me)
        slot = SLOTS.index(FOLD.get(old[0], "trim")) if old else 2
        side = {}
        for v in bm.verts:   # one box per side of the car
            side.setdefault(v.co.x > 0, []).append(v.co.copy())
        islands = list(side.values())
        bm.free()
        nb = bmesh.new()
        for isl in islands:
            lo = Vector((min(p.x for p in isl), min(p.y for p in isl), min(p.z for p in isl)))
            hi = Vector((max(p.x for p in isl), max(p.y for p in isl), max(p.z for p in isl)))
            r = bmesh.ops.create_cube(nb, size=1.0)
            for v in r["verts"]:
                v.co = Vector(((lo.x + hi.x) / 2 + v.co.x * (hi.x - lo.x), (lo.y + hi.y) / 2 + v.co.y * (hi.y - lo.y), (lo.z + hi.z) / 2 + v.co.z * (hi.z - lo.z)))
        for f in nb.faces: f.material_index = slot
        nb.to_mesh(me); nb.free()
        idx = [slot] * len(me.polygons)
    else:
        idx = [SLOTS.index(FOLD.get(old[p.material_index] if p.material_index < len(old) else "trim", "trim")) for p in me.polygons]
    me.materials.clear()
    for n in SLOTS: me.materials.append(mats[n])
    for p, i in zip(me.polygons, idx): p.material_index = i
    if base in KEEP:
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.004)
        bmesh.ops.triangulate(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free()
        dec = o.modifiers.new("dec", "DECIMATE")
        dec.ratio = min(1.0, KEEP[base] * TARGET / max(1, len(me.polygons)))
        dec.use_symmetry = base in ("Body", "Cabin"); dec.symmetry_axis = "X"
        bpy.ops.object.modifier_apply(modifier="dec")
    parts.append(o)
bpy.ops.object.select_all(action="DESELECT")
for o in parts: o.select_set(True)
bpy.context.view_layer.objects.active = parts[0]
bpy.ops.object.join()
lod = bpy.context.view_layer.objects.active
lod.name = lod.data.name = "Lod"
me = lod.data
bm = bmesh.new(); bm.from_mesh(me)   # tidy what the decimation left: no zero-area faces, no loose bits
bmesh.ops.dissolve_degenerate(bm, edges=bm.edges, dist=0.0005)
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not v.link_faces], context="VERTS")
bmesh.ops.triangulate(bm, faces=bm.faces)
bm.to_mesh(me); bm.free()
me.validate(clean_customdata=True); me.update()
tris = sum(len(p.vertices) - 2 for p in me.polygons)
print(f"LOD {tris} triangles")
for p in me.polygons:
    p.use_smooth = True
lod.select_set(True)
kw = dict(filepath=OUT, export_format="GLB", use_selection=True, export_apply=True, export_texcoords=False, export_normals=True,
          export_materials="EXPORT", export_yup=True, export_cameras=False, export_lights=False, export_extras=False,
          export_animations=False, export_skins=False, export_morph=False)
try:
    bpy.ops.export_scene.gltf(**kw, export_colors=False)
except TypeError:
    bpy.ops.export_scene.gltf(**kw)
print("LOD wrote", OUT)
