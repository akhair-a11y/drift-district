import bpy, json, sys, os, math
from mathutils import Vector
slot = os.environ["SLOT"]
S = json.load(open("/tmp/ddtools/thumbs/%s.json" % slot))
TEX = "/home/claude/drift-district/public/chars/tex/"
OUT = "/tmp/ddtools/thumbs/png/"; os.makedirs(OUT, exist_ok=True)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
sc = bpy.context.scene
GAP = 3.0
mats = {}
def mat_for(s):
    key = (s["tex"], tuple(round(c, 3) for c in s["col"]), s["alpha"])
    if key in mats: return mats[key]
    m = bpy.data.materials.new("m%d" % len(mats)); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes["Principled BSDF"]
    b.inputs["Roughness"].default_value = 0.6
    rgb = nt.nodes.new("ShaderNodeRGB"); rgb.outputs[0].default_value = (*s["col"], 1)
    mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"; mix.blend_type = "MULTIPLY"; mix.inputs[0].default_value = 1
    if s["tex"] and os.path.exists(TEX + s["tex"]):
        im = nt.nodes.new("ShaderNodeTexImage"); im.image = bpy.data.images.load(TEX + s["tex"])
        nt.links.new(im.outputs["Color"], mix.inputs[6])
        if s["alpha"] != "opaque":
            nt.links.new(im.outputs["Alpha"], b.inputs["Alpha"]); m.blend_method = "CLIP" if s["alpha"] == "mask" else "BLEND"
    else:
        mix.inputs[6].default_value = (1, 1, 1, 1)
    nt.links.new(rgb.outputs[0], mix.inputs[7]); nt.links.new(mix.outputs[2], b.inputs["Base Color"])
    mats[key] = m; return m
looks = {}
for s in S:
    bpy.ops.wm.obj_import(filepath=s["obj"], forward_axis="NEGATIVE_Z", up_axis="Y")
    ob = bpy.context.selected_objects[0]
    ob.location.x += s["li"] * GAP
    ob.data.materials.clear(); ob.data.materials.append(mat_for(s))
    for p in ob.data.polygons: p.use_smooth = True
    looks.setdefault(s["li"], {"id": s["id"], "hl": []})
    if s["hl"]: looks[s["li"]]["hl"].append(ob)
w_ = bpy.data.worlds.new("w"); sc.world = w_; w_.use_nodes = True
w_.node_tree.nodes["Background"].inputs["Color"].default_value = (0.5, 0.5, 0.55, 1)
w_.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.9
def light(name, rot, e):
    L = bpy.data.lights.new(name, "SUN"); L.energy = e; o = bpy.data.objects.new(name, L); o.rotation_euler = rot; sc.collection.objects.link(o)
light("key", (0.9, 0.2, 0.5), 3.2); light("rim", (1.2, 0, 3.0), 1.6)
cam = bpy.data.cameras.new("c"); cam.type = "ORTHO"; co = bpy.data.objects.new("c", cam); sc.collection.objects.link(co); sc.camera = co
sc.render.engine = "CYCLES"; sc.cycles.samples = 24; sc.cycles.use_denoising = False; sc.cycles.device = "CPU"; sc.cycles.max_bounces = 4; sc.cycles.transparent_max_bounces = 16
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = 176
MINS = {"hair": 0.34, "hat": 0.34, "glasses": 0.22, "ears": 0.3, "brows": 0.18, "outfit": 1.0, "shoes": 0.3, "neck": 0.3, "wrist": 0.22, "ankle": 0.25, "bag": 0.5}
ANG = {"shoes": 40, "bag": 150, "ears": 55, "wrist": 30, "ankle": 35}
a = math.radians(ANG.get(slot, 22))
dirv = Vector((math.sin(a), -math.cos(a), 0))
right = Vector((math.cos(a), math.sin(a), 0))
bpy.context.view_layer.update()
for li, L in sorted(looks.items()):
    pts = []
    for ob in L["hl"]:
        for v in ob.data.vertices: pts.append(ob.matrix_world @ v.co)
    if not pts: continue
    # project onto the camera plane: horizontal = right, vertical = z
    hs = [p.dot(right) for p in pts]; zs = [p.z for p in pts]
    if slot == "outfit": zs = [z for z in zs if z > 0.12]
    hc = (min(hs) + max(hs)) / 2; zc = (min(zs) + max(zs)) / 2
    size = max(max(hs) - min(hs), max(zs) - min(zs)) * 1.18
    size = max(size, MINS.get(slot, 0.3))
    c = sum(pts, Vector()) / len(pts)
    depth_c = c.dot(dirv)
    pos = right * hc + dirv * (depth_c + 6); pos.z = zc
    co.location = pos
    co.rotation_euler = (math.pi / 2, 0, a)
    cam.ortho_scale = size
    sc.render.filepath = OUT + "%s__%s.png" % (slot, L["id"])
    bpy.ops.render.render(write_still=True)
print("done", slot)
