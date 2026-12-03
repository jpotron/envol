# Générateur de personnages Envol : MPFB (corps) + robe, chapeau, barbe, écharpe modélisés
# usage : blender -b --python perso.py -- <sortie_sans_ext> <id>
import bpy, bmesh, math, sys
import numpy as np
from mathutils import Vector
from bl_ext.user_default.mpfb.services.humanservice import HumanService

OUT, PID = sys.argv[sys.argv.index('--') + 1:][:2]

PERSOS = {
 'alberik': dict(gender=1.0, age=0.95, muscle=0.4, weight=0.45, height=0.6, skin='old_caucasian_male', hair='long01',
                 brows='eyebrow001', hairWhite=True, robe=(0.16, 0.05, 0.30), hat=(0.12, 0.04, 0.24), beard=True,
                 sleeve=0.09, belt=True),
 'harry':   dict(gender=1.0, age=0.30, muscle=0.5, weight=0.42, height=0.42, skin='young_caucasian_male', hair='short02',
                 brows='eyebrow010', robe=(0.025, 0.025, 0.03), lining=(0.05, 0.28, 0.3), scarf=((0.04, 0.32, 0.34), (0.7, 0.72, 0.75)),
                 sleeve=0.06),
}
P = PERSOS[PID]

bpy.ops.wm.read_factory_settings(use_empty=True)
info = HumanService._create_default_human_info_dict()
info['phenotype'].update({k: P[k] for k in ('gender', 'age', 'muscle', 'weight', 'height')})
info['phenotype']['race'] = {'caucasian': 1.0, 'asian': 0.0, 'african': 0.0}
info.update(eyes='high-poly/high-poly.mhclo', eyebrows=f"{P['brows']}/{P['brows']}.mhclo", eyelashes='eyelashes01/eyelashes01.mhclo',
            teeth='teeth_base/teeth_base.mhclo', hair=f"{P['hair']}/{P['hair']}.mhclo",
            skin_mhmat=f"{P['skin']}/{P['skin']}.mhmat", skin_material_type='ENHANCED', rig='game_engine',
            clothes=['shoes02/shoes02.mhclo'], alternative_materials={})
st = HumanService.get_default_deserialization_settings(); st['subdiv_levels'] = 0
HumanService.deserialize_from_dict(info, st)

ob = bpy.data.objects
human = ob['Human']; rig = ob['Human.rig']
for o in ob:
    for m in list(o.modifiers):
        if m.type == 'SUBSURF': o.modifiers.remove(m)

def bone(n):
    b = rig.data.bones[n]; return rig.matrix_world @ b.head_local, rig.matrix_world @ b.tail_local

def mat(name, col, rough=.85, metal=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = (*col, 1); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    return m

def new_obj(name, bm, material):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o)
    me.materials.append(material)
    for p in me.polygons: p.use_smooth = True
    return o

def apply_mod(o, m):
    bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier=m.name)

def solidify(o, t):
    m = o.modifiers.new('sol', 'SOLIDIFY'); m.thickness = t; m.use_rim = True; apply_mod(o, m)

def skin_to(o, fn):
    groups = {}
    for v in o.data.vertices:
        for b, w in fn(v.co).items():
            if w <= 0: continue
            g = groups.get(b) or o.vertex_groups.new(name=b); groups[b] = g
            g.add([v.index], w, 'REPLACE')
    o.parent = rig; o.modifiers.new('Armature', 'ARMATURE').object = rig

def transfer_weights(o):
    o.parent = rig
    dt = o.modifiers.new('dt', 'DATA_TRANSFER'); dt.object = human
    dt.use_vert_data = True; dt.data_types_verts = {'VGROUP_WEIGHTS'}
    dt.vert_mapping = 'POLYINTERP_NEAREST'; dt.layers_vgroup_select_src = 'ALL'; dt.layers_vgroup_select_dst = 'NAME'
    bpy.context.view_layer.objects.active = o
    bpy.ops.object.datalayout_transfer(modifier='dt'); apply_mod(o, dt)
    for g in list(o.vertex_groups):
        if g.name not in rig.data.bones: o.vertex_groups.remove(g)
    o.modifiers.new('Armature', 'ARMATURE').object = rig

def tube(name, rings_pts, material, cap_end=False):
    bm = bmesh.new(); R = [[bm.verts.new(p) for p in ring] for ring in rings_pts]; N = len(R[0])
    for i in range(len(R) - 1):
        for j in range(N):
            bm.faces.new((R[i][j], R[i][(j + 1) % N], R[i + 1][(j + 1) % N], R[i + 1][j]))
    if cap_end: bm.faces.new(R[-1][::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return new_obj(name, bm, material)

# --- mesures du corps par tranche ---
dg = bpy.context.evaluated_depsgraph_get()
me = bpy.data.meshes.new_from_object(human.evaluated_get(dg), preserve_all_data_layers=True, depsgraph=dg)
helpers = {g.index for g in human.vertex_groups if 'helper' in g.name.lower() or 'joint' in g.name.lower()}
bm = bmesh.new(); bm.from_mesh(me); dl = bm.verts.layers.deform.active
if dl: bmesh.ops.delete(bm, geom=[v for v in bm.verts if any(k in helpers and w > 0.5 for k, w in v[dl].items())], context='VERTS')
bm.transform(human.matrix_world); bm.to_mesh(me); bm.free()
body = bpy.data.objects.new('CorpsNu', me); bpy.context.collection.objects.link(body); body.hide_render = True
V = np.array([v.co[:] for v in me.vertices])
# cible du buste : sans bras ni tête
import re
armg = {g.index for g in human.vertex_groups if re.match(r'(upperarm|lowerarm|hand|thumb|index|middle|ring|pinky|head)', g.name)}
me2 = me.copy(); bm = bmesh.new(); bm.from_mesh(me2); dl = bm.verts.layers.deform.active
bmesh.ops.delete(bm, geom=[v for v in bm.verts if sum(w for k, w in v[dl].items() if k in armg) > 0.3], context='VERTS')
bm.to_mesh(me2); bm.free()
torso = bpy.data.objects.new('Tronc', me2); bpy.context.collection.objects.link(torso); torso.hide_render = True
print('BORNES', V.min(0).round(3), V.max(0).round(3), 'hanches', [round(float(x),3) for x in extent_dbg(V)] if False else '')
print('VERTS CORPS', len(V), 'helpers', len(helpers), [g.name for g in human.vertex_groups if 'helper' in g.name.lower()][:8])
def extent(z0, z1, xmax=0.3):
    s = V[(V[:, 2] > z0) & (V[:, 2] < z1) & (np.abs(V[:, 0]) < xmax)]
    return np.abs(s[:, 0]).max(), s[:, 1].min(), s[:, 1].max()
pel, _ = bone('pelvis'); sp3, sp3t = bone('spine_03'); neck, _ = bone('neck_01')
us, ue = bone('upperarm_l'); ls_, le = bone('lowerarm_l'); th, kn = bone('thigh_l')

for zz in (0.6, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3):
    try: print('TRANCHE', zz, [round(float(x), 3) for x in extent(zz - 0.02, zz + 0.02)])
    except ValueError: pass
ROBE = mat('Robe', P['robe'])
# --- buste : tube recalé sur le corps (shrinkwrap) ---
N = 64; zb = pel.z - 0.1; zt = neck.z + 0.02; rings = []
for i in range(25):
    t = i / 24; z = zb + (zt - zb) * t
    rings.append([Vector((math.sin(a) * 0.5, -math.cos(a) * 0.4, z)) for a in (j / N * 6.2832 for j in range(N))])
top = tube('Robe_haut', rings, ROBE)
sw = top.modifiers.new('sw', 'SHRINKWRAP'); sw.target = torso; sw.wrap_method = 'NEAREST_SURFACEPOINT'; sw.offset = 0.022
apply_mod(top, sw)
sm = top.modifiers.new('sm', 'SMOOTH'); sm.factor = 0.6; sm.iterations = 6; apply_mod(top, sm)
# col net : les 6 derniers anneaux convergent vers un ovale régulier autour du cou
try: nx, ny0, ny1 = extent(neck.z - 0.02, neck.z + 0.02, 0.12)
except ValueError: nx, ny0, ny1 = 0.06, neck.y - 0.06, neck.y + 0.06
sk = (ht.z if 'ht' in dir() else bone('head')[1].z) / 1.85
ncy = neck.y + 0.005; nrx = 0.085 * sk + 0.01; nry = 0.08 * sk + 0.01
for v in top.data.vertices:
    i, j = divmod(v.index, N)
    if i < 19: continue
    w = ((i - 18) / 6) ** 1.5
    a = j / N * 6.2832
    tgt_ = Vector((math.sin(a) * nrx, ncy - math.cos(a) * nry, neck.z - 0.025 - 0.035 * max(0, math.cos(a))))
    # garder la hauteur suivie par les épaules, mais lisser le contour
    v.co = v.co.lerp(tgt_, min(1, w))
solidify(top, 0.006); transfer_weights(top)

# --- empiècement d'épaules : anneau autour du cou plaqué sur les épaules ---
rings = []
for i in range(10):
    t = i / 9
    rx_ = nrx + t * (abs(us.x) + 0.06 - nrx); ry_ = nry + t * 0.08
    rings.append([Vector((math.sin(a) * rx_, ncy - math.cos(a) * ry_, neck.z + 0.05)) for a in (j / N * 6.2832 for j in range(N))])
yoke = tube('Empiecement', rings, ROBE)
for v in yoke.data.vertices:   # bord intérieur = col
    i, j = divmod(v.index, N)
    if i == 0: a = j / N * 6.2832; v.co.z = neck.z - 0.025 - 0.035 * max(0, math.cos(a))
from mathutils.bvhtree import BVHTree
bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
for v in yoke.data.vertices:
    if v.index < N: continue
    hit = bvh.ray_cast(Vector((v.co.x, v.co.y, neck.z + 0.3)), Vector((0, 0, -1)))
    if hit[0] is not None and hit[0].z < neck.z + 0.01: v.co.z = hit[0].z + 0.024
    else: v.co.z = neck.z - 0.12   # hors du corps : le tissu tombe
sm = yoke.modifiers.new('sm', 'SMOOTH'); sm.factor = 0.5; sm.iterations = 3; apply_mod(yoke, sm)
solidify(yoke, 0.006); transfer_weights(yoke)

# --- manches évasées le long des os du bras ---
for side in (1, -1):
    pts = [Vector((side * x, y, z)) for (x, y, z) in (us, ls_, le)]
    pts[0] = pts[0] + Vector((-side * 0.08, 0, 0.0))
    d_end = (pts[2] - pts[1]).normalized(); pts.append(pts[2] + d_end * 0.03)
    rings = []; M = 32; K = 22
    seglen = [(pts[i + 1] - pts[i]).length for i in range(3)]; L = sum(seglen)
    for k in range(K + 1):
        s = k / K * L; i = 0
        while i < 2 and s > seglen[i]: s -= seglen[i]; i += 1
        c = pts[i] + (pts[i + 1] - pts[i]).normalized() * s; t = k / K
        d = (pts[i + 1] - pts[i]).normalized()
        u = d.cross(Vector((0, 1, 0))).normalized(); w = d.cross(u).normalized()
        r = 0.075 + P['sleeve'] * t ** 2.2
        ring = []
        for j in range(M):
            a = j / M * 6.2832
            off = u * math.cos(a) * r + w * math.sin(a) * r
            if off.z < 0: off.z *= 1 + 1.3 * t ** 2   # le tissu pend
            ring.append(c + off)
        rings.append(ring)
    sl = tube('Manche_' + ('g' if side > 0 else 'd'), rings, ROBE)
    if 'lining' in P:
        sl.data.materials.append(mat('Doublure', P['lining']))
    solidify(sl, 0.006)
    if 'lining' in P:   # intérieur de la manche coloré
        for f in sl.data.polygons:
            n = f.normal; c = f.center
            f.material_index = 0
        sl.data.update()
    sfx = '_l' if side > 0 else '_r'; S0, S1, S2 = pts[0], pts[1], pts[2]
    def sleeve_w(co, S0=S0, S1=S1, S2=S2, sfx=sfx):
        a = (co - S0).dot(S1 - S0) / (S1 - S0).length_squared
        b = (co - S1).dot(S2 - S1) / (S2 - S1).length_squared
        if a < 1: k = 1 - max(0, min(1, (a - 0.85) / 0.3))   # part du haut du bras
        else: k = max(0, min(1, 0.5 - b / 0.3))
        w = {'upperarm' + sfx: k, 'lowerarm' + sfx: 1 - k}
        if a < 0.25: w['clavicle' + sfx] = (0.25 - a) * 3; w['upperarm' + sfx] = k * (1 - (0.25 - a) * 3)
        return w
    skin_to(sl, sleeve_w)

# --- jupe : ajustée au corps en haut, évasée en bas, plis ---
zs = pel.z + 0.02; R = 40; rings = []
hx, hy0, hy1 = extent(zs - 0.06, zs + 0.02)
for i in range(R + 1):
    t = i / R; z = zs - t * (zs - 0.015)
    try: bx, by0, by1 = extent(z - 0.03, z + 0.03, 0.32)
    except ValueError: bx, by0, by1 = hx, hy0, hy1
    rx = max(hx + 0.01, bx + 0.035) + 0.13 * t ** 1.4
    ry = max((hy1 - hy0) / 2 + 0.01, (by1 - by0) / 2 + 0.035) + 0.1 * t ** 1.4
    cy = (hy0 + hy1) / 2
    ring = []
    for j in range(64):
        a = j / 64 * 6.2832
        fold = 1 + (0.008 + 0.06 * t) * math.sin(10 * a + 1.3 * math.sin(3 * a))
        ring.append(Vector((math.sin(a) * rx * fold, cy - math.cos(a) * ry * fold, z)))
    rings.append(ring)
# rayons monotones (pas d'étranglement)
for i in range(1, len(rings)):
    for j in range(64):
        p, q = rings[i][j], rings[i - 1][j]
        cy = rings[0][0].y
        rp = Vector((p.x, p.y - cy, 0)); rq = Vector((q.x, q.y - cy, 0))
        if rp.length < rq.length: rp = rp.normalized() * rq.length; p.x, p.y = rp.x, rp.y + cy
skirt = tube('Robe_bas', rings, ROBE); solidify(skirt, 0.006)
def skirt_w(co):
    t = max(0, min(1, (zs - co.z) / zs)); side = max(-1, min(1, co.x / 0.12))
    k = min(1, 1.6 * t) * 0.85
    return {'pelvis': 1 - k, 'thigh_l': k * (0.5 + 0.5 * side), 'thigh_r': k * (0.5 - 0.5 * side)}
skin_to(skirt, skirt_w)

hh, ht = bone('head')
if P.get('belt'):
    bpy.ops.mesh.primitive_torus_add(major_radius=1, minor_radius=0.06, location=(0, (hy0 + hy1) / 2, zs - 0.02))
    b = bpy.context.active_object; b.name = 'Ceinture'; b.scale = (hx + 0.03, (hy1 - hy0) / 2 + 0.03, 0.25)
    bpy.ops.object.transform_apply(scale=True); b.data.materials.append(mat('Or', (0.75, 0.6, 0.25), .35, 1))
    skin_to(b, lambda co: {'pelvis': 1})

if P.get('hat'):
    HAT = mat('Chapeau', P['hat'], .9); N = 40; rings = []; topz = ht.z - 0.045
    for i in range(25):
        t = i / 24; r = 0.115 * (1 - t) ** 1.1 + 0.004
        c = Vector((0, hh.y + 0.01 + 0.16 * t ** 2.4, topz + 0.40 * t - 0.12 * t ** 3))
        rings.append([c + Vector((math.sin(j / N * 6.2832) * r, -math.cos(j / N * 6.2832) * r * 1.05, 0)) for j in range(N)])
    brim = [Vector((math.sin(j / N * 6.2832) * 0.27, hh.y + 0.01 - math.cos(j / N * 6.2832) * 0.28, topz - 0.012 - 0.02 * abs(math.sin(j / N * 6.2832)))) for j in range(N)]
    hat = tube('Chapeau', [brim] + rings, HAT); solidify(hat, 0.008)
    skin_to(hat, lambda co: {'head': 1})

if P.get('beard'):
    rings = []
    for i in range(21):
        t = i / 20
        w = 0.075 * math.sin(math.pi * (0.25 + 0.75 * t)) ** 0.6 * (1 - 0.85 * t ** 2) + 0.006
        d = 0.045 * (1 - t) + 0.01; c = Vector((0, hh.y - 0.075 - 0.02 * t, hh.z - 0.025 - 0.36 * t))
        rings.append([c + Vector((math.sin(a) * w * (1 + 0.08 * math.sin(7 * a + 5 * t)), -math.cos(a) * d + 0.03 * (1 - t), 0)) for a in (j / 28 * 6.2832 for j in range(28))])
    beard = tube('Barbe', rings, mat('Barbe', (0.82, 0.8, 0.76), .95), cap_end=True)
    skin_to(beard, lambda co: {'head': max(0, min(1, (co.z - hh.z + 0.24) / 0.2)), 'neck_01': 1 - max(0, min(1, (co.z - hh.z + 0.24) / 0.2))})

if P.get('scarf'):
    c1, c2 = P['scarf']; SC = mat('Echarpe', c1, .95); SC2 = mat('Echarpe2', c2, .95)
    def sweep(name, path, rw, rd, closed=False, stripes=0.0):
        """tube à section ovale (largeur rw, épaisseur rd) le long d'un chemin ; rayures tous les `stripes` m"""
        rings = []; M = 14; n = len(path)
        for i, c in enumerate(path):
            d = (path[(i + 1) % n] - path[i - 1]) if (closed or 0 < i < n - 1) else ((path[1] - path[0]) if i == 0 else (path[-1] - path[-2]))
            d.normalize()
            side = d.cross(Vector((0, 0, 1)));
            if side.length < 1e-3: side = Vector((1, 0, 0))
            side.normalize(); up = side.cross(d).normalized()
            w_ = rw(i / (n - 1)) if callable(rw) else rw
            rings.append([c + side * math.cos(a) * w_ + up * math.sin(a) * rd for a in (k / M * 6.2832 for k in range(M))])
        if closed: rings.append(rings[0])
        bm = bmesh.new(); R = [[bm.verts.new(p) for p in r] for r in (rings[:-1] if closed else rings)]
        L = len(R); acc = [0.0]
        for i in range(1, L): acc.append(acc[-1] + (path[i % n] - path[i - 1]).length)
        for i in range(L if closed else L - 1):
            i2 = (i + 1) % L
            for j in range(M):
                f = bm.faces.new((R[i][j], R[i][(j + 1) % M], R[i2][(j + 1) % M], R[i2][j]))
                f.material_index = int(acc[i] / stripes) % 2 if stripes else 0
        if not closed:
            bm.faces.new(R[0][::-1]); bm.faces.new(R[-1])
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        o = new_obj(name, bm, SC); o.data.materials.append(SC2); return o
    # tour de cou : ovale un peu plus bas devant
    loop = [Vector((math.sin(a) * (nrx - 0.005), ncy - math.cos(a) * (nry - 0.005), neck.z + 0.01 - 0.035 * max(0, math.cos(a)))) for a in (k / 48 * 6.2832 for k in range(48))]
    collar = sweep('Echarpe', loop, 0.016, 0.022, closed=True)
    skin_to(collar, lambda co: {'neck_01': 0.6, 'spine_03': 0.4})
    # deux pans rayés qui tombent sur la poitrine en suivant le buste
    for k, x0 in enumerate((0.035, -0.025)):
        path = []
        for i in range(18):
            t = i / 17; z = neck.z - 0.04 - t * (0.30 - 0.04 * k) * sk
            if t < 0.15: fy = ncy - nry + 0.01
            else:
                try: _, fy, _ = extent(z - 0.015, z + 0.015, 0.1)
                except ValueError: fy = ncy - nry
            y = fy - 0.03 - 0.01 * k
            path.append(Vector((x0 + 0.015 * math.sin(t * 2.5) * (1 - 2 * k), y, z)))
        pan = sweep('Echarpe_pan%d' % k, path, lambda t: 0.034 + 0.006 * t, 0.007, stripes=0.045)
        skin_to(pan, lambda co: {'spine_03': 1})

# --- matériaux exportables ---
def find_img(nt, key=None, d=0):
    for n in nt.nodes:
        if n.type == 'TEX_IMAGE' and n.image and (key is None or key in n.image.name.lower()): return n.image
        if n.type == 'GROUP' and n.node_tree and d < 4:
            r = find_img(n.node_tree, key, d + 1)
            if r: return r
    return None
def whiten(img):
    img = img.copy(); px = np.array(img.pixels[:]).reshape(-1, 4)
    l = px[:, :3].mean(1, keepdims=True); px[:, :3] = np.clip(0.35 + l * 1.4, 0, 1) * np.array([0.93, 0.92, 0.9])
    img.pixels = px.ravel().tolist(); img.pack(); return img
for o in [h for h in ob if h.type == 'MESH' and h.parent == rig and h.name.startswith('Human')]:
    for slot in o.material_slots:
        m = slot.material
        if not m: continue
        img = find_img(m.node_tree, 'diffuse') or find_img(m.node_tree)
        nrm = find_img(m.node_tree, 'normal')
        nm = bpy.data.materials.new(o.name.replace('Human.', '') + '_mat'); nm.use_nodes = True
        nt = nm.node_tree; p = nt.nodes['Principled BSDF']
        p.inputs['Roughness'].default_value = 0.55 if o.name == 'Human' else 0.75
        hairy = any(k in o.name for k in ('.' + P['hair'], 'eyebrow', 'eyelash', 'high-poly'))
        if img:
            if P.get('hairWhite') and any(k in o.name for k in (P['hair'], 'eyebrow')): img = whiten(img)
            t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
            nt.links.new(t.outputs['Color'], p.inputs['Base Color'])
            if hairy:
                nt.links.new(t.outputs['Alpha'], p.inputs['Alpha']); nm.blend_method = 'CLIP'; nm.alpha_threshold = 0.4
        if nrm:
            t2 = nt.nodes.new('ShaderNodeTexImage'); t2.image = nrm; nrm.colorspace_settings.name = 'Non-Color'
            nn = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t2.outputs['Color'], nn.inputs['Color'])
            nt.links.new(nn.outputs['Normal'], p.inputs['Normal'])
        slot.material = nm
for im in bpy.data.images:
    if im.size[0] > 1024: im.scale(1024, int(im.size[1] * 1024 / im.size[0]))

# --- rendus de contrôle ---
bpy.ops.object.light_add(type='SUN'); s = bpy.context.active_object; s.data.energy = 3.5; s.rotation_euler = (math.radians(50), 0, math.radians(30))
bpy.ops.object.light_add(type='AREA', location=(-2, -1.5, 2)); bpy.context.active_object.data.energy = 150
w = bpy.data.worlds.new('w'); w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (0.35, 0.4, 0.5, 1); bpy.context.scene.world = w
sc_ = bpy.context.scene; sc_.render.engine = 'BLENDER_EEVEE_NEXT'; sc_.render.resolution_x = 720; sc_.render.resolution_y = 900
H = ht.z
def shot(name, loc, target):
    bpy.ops.object.camera_add(location=loc); cam = bpy.context.active_object
    e = bpy.data.objects.new('cible', None); bpy.context.collection.objects.link(e); e.location = target
    cam.constraints.new('TRACK_TO').target = e; sc_.camera = cam
    sc_.render.filepath = OUT + name; bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam); bpy.data.objects.remove(e)
shot('_corps.png', (1.0 * H / 1.85, -3.4 * H / 1.85, 1.1 * H / 1.85), (0, 0, 0.55 * H))
shot('_visage.png', (0.3, -1.0, hh.z + 0.08), (0, 0, hh.z + 0.03))
shot('_dos.png', (-1.0, 3.2, 1.2 * H / 1.85), (0, 0, 0.55 * H))

# --- export ---
bpy.ops.object.select_all(action='DESELECT')
for o in ob:
    if o == rig or (o.type == 'MESH' and o.parent == rig and o not in (body, torso)): o.select_set(True)
bpy.ops.wm.save_as_mainfile(filepath=OUT + '.blend')
bpy.ops.export_scene.gltf(filepath=OUT + '.glb', use_selection=True, export_apply=True, export_format='GLB',
                          export_image_format='JPEG', export_jpeg_quality=85, export_animations=False, export_morph=False)
tri = 0
for o in ob:
    if o.select_get() and o.type == 'MESH':
        e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); m = e.to_mesh(); m.calc_loop_triangles(); tri += len(m.loop_triangles); e.to_mesh_clear()
print('TRIANGLES', tri, 'HAUTEUR', round(H, 3))
