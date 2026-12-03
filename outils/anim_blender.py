# Transfert des animations Quaternius (UAL) sur le squelette MPFB, puis export .glb animé
# usage : blender -b perso.blend --python anim.py -- <UAL1_Standard.glb> <sortie_sans_ext>
import bpy, sys, math
from mathutils import Matrix, Quaternion, Vector

UAL, OUT = sys.argv[sys.argv.index('--') + 1:][:2]
CLIPS = ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Sitting_Idle_Loop', 'Spell_Simple_Shoot', 'Idle_Talking_Loop', 'Jump_Loop']

tgt = bpy.data.objects['Human.rig']
for o in list(bpy.data.objects):
    if o.name in ('CorpsNu', 'Tronc'): bpy.data.objects.remove(o)
before = set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=UAL)
src = [o for o in bpy.data.objects if o not in before and o.type == 'ARMATURE'][0]
for o in [o for o in bpy.data.objects if o not in before and o.type == 'MESH']: o.hide_render = True

names = {b.name.lower(): b.name for b in src.data.bones}
pairs = [(tb.name, names[tb.name.lower()]) for tb in tgt.data.bones if tb.name.lower() in names]
print('OS APPARIES', len(pairs), '/', len(tgt.data.bones), [b.name for b in tgt.data.bones if b.name.lower() not in names])
pairmap = dict(pairs)

Ws, Wt = src.matrix_world, tgt.matrix_world
def rest_world(arm, W, n): return (W @ arm.data.bones[n].matrix_local)
src_pel_rest = rest_world(src, Ws, 'pelvis').to_translation()
tgt_pel_rest_local = tgt.data.bones['pelvis'].matrix_local.to_translation()
ratio = (Wt @ tgt_pel_rest_local).z / src_pel_rest.z
order = [b for b in tgt.data.bones]  # bones are listed parent before child
order.sort(key=lambda b: len(b.parent_recursive))

tgt.animation_data_create()
src_actions = {a.name: a for a in bpy.data.actions}
print('ACTIONS SOURCE', [a for a in src_actions][:60])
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
            n = b.name
            Rt = b.matrix_local  # armature space
            if n in pairmap:
                sp = src.pose.bones[pairmap[n]]
                Ms = Ws @ sp.matrix; Rs = rest_world(src, Ws, pairmap[n])
                D = Ms.to_quaternion() @ Rs.to_quaternion().inverted()          # rotation monde
                Wrot = Wt.to_quaternion()
                q = Wrot.inverted() @ D @ Wrot @ Rt.to_quaternion()            # rotation espace armature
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
    made.append(new)
    print('CLIP', clip, f1 - f0 + 1, 'images')

# NLA : une piste par animation (export de toutes)
tgt.animation_data.action = None
for a in made:
    tr = tgt.animation_data.nla_tracks.new(); tr.name = a.name
    st = tr.strips.new(a.name, 0, a); st.name = a.name
    tr.mute = True

# rendus de contrôle : marche et assis
for o in list(bpy.data.objects):
    if o.type == 'CAMERA': bpy.data.objects.remove(o)
sc = bpy.context.scene
def shot(clip, frame, name):
    tgt.animation_data.action = bpy.data.actions[clip]
    if hasattr(tgt.animation_data, 'action_slot') and bpy.data.actions[clip].slots: tgt.animation_data.action_slot = bpy.data.actions[clip].slots[0]
    sc.frame_set(frame)
    bpy.ops.object.camera_add(location=(2.6, -2.6, 1.3)); cam = bpy.context.active_object
    e = bpy.data.objects.new('cible', None); sc.collection.objects.link(e); e.location = (0, 0, 0.8)
    cam.constraints.new('TRACK_TO').target = e; sc.camera = cam
    sc.render.filepath = OUT + '_' + name + '.png'; bpy.ops.render.render(write_still=True)
    bpy.data.objects.remove(cam); bpy.data.objects.remove(e)
shot('Walk_Loop', 8, 'marche'); shot('Sitting_Idle_Loop', 5, 'assis'); shot('Spell_Simple_Shoot', 12, 'sort')
tgt.animation_data.action = None
sc.frame_set(0)

bpy.ops.object.select_all(action='DESELECT')
for o in bpy.data.objects:
    if o == tgt or (o.type == 'MESH' and o.parent == tgt): o.select_set(True)
bpy.ops.export_scene.gltf(filepath=OUT + '.glb', use_selection=True, export_apply=True, export_format='GLB',
                          export_image_format='JPEG', export_jpeg_quality=85, export_animations=True,
                          export_animation_mode='NLA_TRACKS', export_morph=False, export_force_sampling=True)
print('EXPORT OK')
