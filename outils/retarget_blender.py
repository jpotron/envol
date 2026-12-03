# Import d'un personnage glTF (Mixamo ou Character Creator), os renommés en noms UAL,
# transfert des 8 animations du jeu (Universal Animation Library), export .glb animé.
# usage : blender -b --python retarget.py -- <modele.gltf> <UAL1_Standard.glb> <sortie_sans_ext> [plain=materiau:r,g,b]...
import bpy, sys, re
from mathutils import Matrix, Quaternion, Vector

ARGS = sys.argv[sys.argv.index('--') + 1:]
MODEL, UAL, OUT = ARGS[:3]
OPTS = ARGS[3:]
CLIPS = ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Sitting_Idle_Loop', 'Spell_Simple_Shoot', 'Idle_Talking_Loop', 'Jump_Loop']

for o in list(bpy.data.objects): bpy.data.objects.remove(o)
bpy.ops.import_scene.gltf(filepath=MODEL)
for a in list(bpy.data.actions): bpy.data.actions.remove(a)
for o in list(bpy.data.objects):
    if o.name.startswith('Icosphere'): bpy.data.objects.remove(o)
tgt = [o for o in bpy.data.objects if o.type == 'ARMATURE'][0]
if tgt.animation_data: tgt.animation_data_clear()
mw = tgt.matrix_world.copy(); tgt.parent = None; tgt.matrix_world = mw
bpy.context.view_layer.update()

SIDE = {'Left': 'l', 'Right': 'r', 'L': 'l', 'R': 'r'}
FING = {'Thumb': 'thumb', 'Index': 'index', 'Middle': 'middle', 'Mid': 'middle', 'Ring': 'ring', 'Pinky': 'pinky'}
MIX = {'Hips': 'pelvis', 'Spine': 'spine_01', 'Spine1': 'spine_02', 'Spine2': 'spine_03', 'Neck': 'neck_01', 'Head': 'Head',
       'Shoulder': 'clavicle', 'Arm': 'upperarm', 'ForeArm': 'lowerarm', 'Hand': 'hand', 'UpLeg': 'thigh', 'Leg': 'calf', 'Foot': 'foot', 'ToeBase': 'ball'}
CC = {'Hip': 'pelvis', 'Waist': 'spine_01', 'Spine01': 'spine_02', 'Spine02': 'spine_03', 'NeckTwist01': 'neck_01', 'Head': 'Head',
      'Clavicle': 'clavicle', 'Upperarm': 'upperarm', 'Forearm': 'lowerarm', 'Hand': 'hand', 'Thigh': 'thigh', 'Calf': 'calf', 'Foot': 'foot', 'ToeBase': 'ball'}

def ual(n):
    m = re.match(r'mixamorig:(Left|Right)?(\w+?)_\d+$', n)
    if m:
        s, b = m.groups()
        f = re.match(r'Hand(Thumb|Index|Middle|Ring|Pinky)(\d)$', b)
        if f:
            return '%s_0%s_%s' % (FING[f[1]], f[2], SIDE[s]) if s and int(f[2]) < 4 else None
        if b in MIX: return MIX[b] + ('_' + SIDE[s] if s else '')
        return None
    m = re.match(r'CC_Base_(?:(L|R)_)?(\w+?)_\d+$', n)
    if m:
        s, b = m.groups()
        f = re.match(r'(Thumb|Index|Mid|Ring|Pinky)(\d)$', b)
        if f:
            return '%s_0%s_%s' % (FING[f[1]], f[2], SIDE[s]) if s else None
        if b in CC: return CC[b] + ('_' + SIDE[s] if s else '')
    return None

# la pose importée (pose de liaison) devient la pose de repos : on fige les maillages, puis le squelette
meshes = [o for o in bpy.data.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers)]
for o in meshes:
    if o.data.shape_keys:
        bpy.context.view_layer.objects.active = o; o.shape_key_clear()
    bpy.context.view_layer.objects.active = o
    md = next(m for m in o.modifiers if m.type == 'ARMATURE')
    bpy.ops.object.modifier_apply(modifier=md.name)
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active = tgt; tgt.select_set(True)
bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.select_all(action='SELECT')
bpy.ops.pose.armature_apply(selected=False); bpy.ops.object.mode_set(mode='OBJECT')
for o in meshes:
    md = o.modifiers.new('Armature', 'ARMATURE'); md.object = tgt
print('REPOS FIGE', len(meshes))

ren = 0
for b in tgt.data.bones:
    u = ual(b.name)
    if u: b.name = u; ren += 1
print('RENOMMES', ren)

for op in OPTS:
    if op.startswith('plain='):
        nm, col = op[6:].split(':'); c = [float(x) for x in col.split(',')]
        for m in bpy.data.materials:
            if m.name == nm and m.use_nodes:
                bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
                for l in list(bsdf.inputs['Base Color'].links): m.node_tree.links.remove(l)
                bsdf.inputs['Base Color'].default_value = (*c, 1); print('UNI', nm)

# ---- transfert ----
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=UAL)
src = [o for o in bpy.data.objects if o not in before and o.type == 'ARMATURE'][0]
names = {b.name.lower(): b.name for b in src.data.bones}
pairmap = {tb.name: names[tb.name.lower()] for tb in tgt.data.bones if tb.name.lower() in names}
print('OS APPARIES', len(pairmap))
Ws, Wt = src.matrix_world, tgt.matrix_world
def rest_world(arm, W, n): return W @ arm.data.bones[n].matrix_local
def ydir(M): return (M.to_3x3() @ Vector((0, 1, 0))).normalized()
src_pel_rest = rest_world(src, Ws, 'pelvis').to_translation()
tgt_pel_rest_local = tgt.data.bones['pelvis'].matrix_local.to_translation()
ratio = (Wt @ tgt_pel_rest_local).z / src_pel_rest.z
print('RATIO', ratio)
Wrot = Wt.to_quaternion()
# correction de repos : chaque os cible est d'abord orienté comme l'os source au repos (pose T -> pose A)
CORR = {}
for n, sn in pairmap.items():
    if n == 'pelvis': CORR[n] = Quaternion(); continue
    CORR[n] = ydir(Wt @ tgt.data.bones[n].matrix_local).rotation_difference(ydir(rest_world(src, Ws, sn)))
order = sorted(tgt.data.bones, key=lambda b: len(b.parent_recursive))
tgt.animation_data_create()
src_actions = {a.name: a for a in bpy.data.actions}
made = []
for clip in CLIPS:
    act = next((a for n, a in src_actions.items() if n == clip or n.startswith(clip)), None)
    if not act: print('MANQUE', clip); continue
    src.animation_data.action = act
    if hasattr(src.animation_data, 'action_slot') and act.slots: src.animation_data.action_slot = act.slots[0]
    f0, f1 = map(int, act.frame_range)
    new = bpy.data.actions.new(clip); new.use_fake_user = True
    tgt.animation_data.action = new
    for pb in tgt.pose.bones: pb.rotation_mode = 'QUATERNION'
    for f in range(f0, f1 + 1):
        bpy.context.scene.frame_set(f)
        A = {}
        for b in order:
            n = b.name; Rt = b.matrix_local
            if n in pairmap:
                sp = src.pose.bones[pairmap[n]]
                D = (Ws @ sp.matrix).to_quaternion() @ rest_world(src, Ws, pairmap[n]).to_quaternion().inverted()
                q = Wrot.inverted() @ D @ CORR[n] @ Wrot @ Rt.to_quaternion()
            else:
                q = None
            if b.parent:
                rest_rel = b.parent.matrix_local.inverted() @ Rt
                pos = (A[b.parent.name] @ rest_rel).to_translation()
                if q is None: q = (A[b.parent.name] @ rest_rel).to_quaternion()
            else:
                pos = Rt.to_translation()
                if q is None: q = Rt.to_quaternion()
            if n == 'pelvis':
                d = (Ws @ src.pose.bones[pairmap[n]].matrix).to_translation() - src_pel_rest
                pos = tgt_pel_rest_local + (Wt.inverted().to_3x3() @ d) * ratio
            A[n] = Matrix.Translation(pos) @ q.to_matrix().to_4x4()
        for b in order:
            pb = tgt.pose.bones[b.name]
            if b.parent:
                basis = (b.parent.matrix_local.inverted() @ b.matrix_local).inverted() @ A[b.parent.name].inverted() @ A[b.name]
            else:
                basis = b.matrix_local.inverted() @ A[b.name]
            loc, rot, _ = basis.decompose()
            pb.rotation_quaternion = rot; pb.location = loc
            pb.keyframe_insert('rotation_quaternion', frame=f - f0, group=b.name)
            if b.name == 'pelvis' or b.parent is None: pb.keyframe_insert('location', frame=f - f0, group=b.name)
    made.append(new); print('CLIP', clip)
tgt.animation_data.action = None
for a in made:
    tr = tgt.animation_data.nla_tracks.new(); tr.name = a.name
    st = tr.strips.new(a.name, 0, a); st.name = a.name; tr.mute = True

# ---- rendus de contrôle ----
for o in bpy.data.objects:
    if o not in before: o.hide_render = True
sc = bpy.context.scene; sc.render.engine = 'BLENDER_EEVEE_NEXT'; sc.render.resolution_x = 500; sc.render.resolution_y = 700
sc.world = bpy.data.worlds.new('w'); sc.world.color = (0.5, 0.5, 0.55)
bpy.ops.object.light_add(type='SUN', rotation=(0.8, 0.2, 0.5)); bpy.context.active_object.data.energy = 3
def shot(clip, frame, name):
    tgt.animation_data.action = bpy.data.actions[clip]
    if hasattr(tgt.animation_data, 'action_slot') and bpy.data.actions[clip].slots: tgt.animation_data.action_slot = bpy.data.actions[clip].slots[0]
    sc.frame_set(frame)
    bpy.ops.object.camera_add(location=(2.6, -2.6, 1.3)); cam = bpy.context.active_object
    e = bpy.data.objects.new('cible', None); sc.collection.objects.link(e); e.location = (0, 0, 0.85)
    cam.constraints.new('TRACK_TO').target = e; sc.camera = cam
    sc.render.filepath = OUT + '_' + name + '.png'; bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam); bpy.data.objects.remove(e)
shot('Walk_Loop', 8, 'marche'); shot('Sitting_Idle_Loop', 5, 'assis')
tgt.animation_data.action = None; sc.frame_set(0)

for im in bpy.data.images:
    if im.size[0] > 1024 or im.size[1] > 1024:
        k = 1024 / max(im.size); im.scale(int(im.size[0] * k), int(im.size[1] * k)); im.pack()
bpy.ops.object.select_all(action='DESELECT')
for o in bpy.data.objects:
    if o == tgt or (o.type == 'MESH' and o.parent == tgt): o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT + '.glb', use_selection=True, export_apply=True, export_format='GLB',
                          export_image_format='JPEG', export_jpeg_quality=85, export_animations=True,
                          export_animation_mode='NLA_TRACKS', export_morph=False, export_force_sampling=True)
print('EXPORT OK')
