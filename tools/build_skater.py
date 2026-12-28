"""Build the rigged, animated skater (assets/skater.glb) in headless Blender.

Run: blender -b -P tools/build_skater.py
Blender axes: +Z up, character faces -Y (-> glTF +Z forward), +X = rider's left.
"""
import bpy, math, os
from mathutils import Vector, Quaternion, Matrix

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets', 'skater.glb')

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 30

# ---------------------------------------------------------------- skeleton
BONES = [
    ('Board', None, (0, 0, 0.07), (0, 0, 0.40)),
    ('Hips', None, (0, 0, 1.00), (0, 0, 1.14)),
    ('Spine', 'Hips', (0, 0, 1.14), (0, 0, 1.30)),
    ('Chest', 'Spine', (0, 0, 1.30), (0, 0, 1.51)),
    ('Neck', 'Chest', (0, 0, 1.51), (0, 0, 1.63)),
    ('Head', 'Neck', (0, 0, 1.63), (0, 0, 1.85)),
    ('UpperArm.L', 'Chest', (0.195, 0, 1.44), (0.20, 0, 1.15)),
    ('Forearm.L', 'UpperArm.L', (0.20, 0, 1.15), (0.20, 0, 0.90)),
    ('Hand.L', 'Forearm.L', (0.20, 0, 0.90), (0.20, 0, 0.80)),
    ('UpperArm.R', 'Chest', (-0.195, 0, 1.44), (-0.20, 0, 1.15)),
    ('Forearm.R', 'UpperArm.R', (-0.20, 0, 1.15), (-0.20, 0, 0.90)),
    ('Hand.R', 'Forearm.R', (-0.20, 0, 0.90), (-0.20, 0, 0.80)),
    ('Thigh.L', 'Hips', (0.10, 0, 0.95), (0.10, 0, 0.52)),
    ('Shin.L', 'Thigh.L', (0.10, 0, 0.52), (0.10, 0, 0.117)),
    ('Foot.L', 'Shin.L', (0.10, 0, 0.117), (0.10, -0.19, 0.06)),
    ('Thigh.R', 'Hips', (-0.10, 0, 0.95), (-0.10, 0, 0.52)),
    ('Shin.R', 'Thigh.R', (-0.10, 0, 0.52), (-0.10, 0, 0.117)),
    ('Foot.R', 'Shin.R', (-0.10, 0, 0.117), (-0.10, -0.19, 0.06)),
]
REST_HEAD = {n: Vector(h) for n, p, h, t in BONES}
REST_TAIL = {n: Vector(t) for n, p, h, t in BONES}
REST_PARENT = {n: p for n, p, h, t in BONES}

arm = bpy.data.armatures.new('SkaterRig')
rig = bpy.data.objects.new('SkaterRig', arm)
scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
for n, p, h, t in BONES:
    eb = arm.edit_bones.new(n)
    eb.head, eb.tail, eb.roll = h, t, 0
    if p:
        eb.parent = arm.edit_bones[p]
        eb.use_connect = False
bpy.ops.object.mode_set(mode='OBJECT')
REST_MAT = {b.name: b.matrix_local.copy() for b in arm.bones}

# ---------------------------------------------------------------- mesh helpers
VERTS, FACES, FMAT, VPART = [], [], [], []
MATS = {}


def material(name, color, rough=0.8, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color, 1)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    m.use_backface_culling = False
    MATS[name] = m
    return name


material('skin', (0.62, 0.40, 0.28), 0.62)
material('tee', (0.84, 0.83, 0.80), 0.88)
material('pants', (0.045, 0.06, 0.085), 0.9)
material('shoe', (0.80, 0.78, 0.74), 0.75)
material('sole', (0.90, 0.88, 0.83), 0.8)
material('glove', (0.025, 0.025, 0.03), 0.8)
material('helmet', (0.82, 0.21, 0.035), 0.32)
material('dark', (0.02, 0.022, 0.028), 0.55)
material('hair', (0.085, 0.05, 0.025), 0.9)
material('deck', (0.82, 0.30, 0.06), 0.55)
material('grip', (0.015, 0.015, 0.018), 0.98)
material('wheel', (0.86, 0.78, 0.55), 0.5)
material('metal', (0.55, 0.58, 0.62), 0.32, 0.9)
MAT_LIST = list(MATS.keys())


def add_part(verts, faces, mat, part):
    base = len(VERTS)
    mi = MAT_LIST.index(mat)
    VERTS.extend([Vector(v) for v in verts])
    VPART.extend([part] * len(verts))
    for f in faces:
        FACES.append(tuple(base + i for i in f))
        FMAT.append(mi)


def loft(rings, mat, part, cap=True):
    n = len(rings[0])
    verts, faces = [], []
    for r in rings:
        verts.extend(r)
    for i in range(len(rings) - 1):
        for k in range(n):
            a, b = i * n + k, i * n + (k + 1) % n
            c, d = (i + 1) * n + (k + 1) % n, (i + 1) * n + k
            faces.append((a, b, c, d))
    if cap:
        c0 = sum(rings[0], Vector()) / n
        c1 = sum(rings[-1], Vector()) / n
        i0, i1 = len(verts), len(verts) + 1
        verts.extend([c0, c1])
        last = (len(rings) - 1) * n
        for k in range(n):
            faces.append((i0, (k + 1) % n, k))
            faces.append((i1, last + k, last + (k + 1) % n))
    add_part(verts, faces, mat, part)


def vring(z, rx, ry, cx=0.0, cy=0.0, n=20):
    return [Vector((cx + rx * math.cos(2 * math.pi * k / n),
                    cy + ry * math.sin(2 * math.pi * k / n), z)) for k in range(n)]


def limb(p0, p1, prof, mat, part, n=14):
    p0, p1 = Vector(p0), Vector(p1)
    axis = (p1 - p0).normalized()
    ref = Vector((0, 1, 0)) if abs(axis.y) < 0.9 else Vector((1, 0, 0))
    u = axis.cross(ref).normalized()
    v = axis.cross(u).normalized()
    rings = []
    for t, rx, ry in prof:
        c = p0.lerp(p1, t)
        rings.append([c + u * (math.cos(2 * math.pi * k / n) * rx) +
                      v * (math.sin(2 * math.pi * k / n) * ry) for k in range(n)])
    loft(rings, mat, part)


def ellipsoid(center, rx, ry, rz, mat, part, n=18, m=9):
    cx, cy, cz = center
    rings = []
    for j in range(1, m):
        phi = math.pi * j / m
        s, c = math.sin(phi), math.cos(phi)
        rings.append([Vector((cx + rx * s * math.cos(2 * math.pi * k / n),
                              cy + ry * s * math.sin(2 * math.pi * k / n),
                              cz + rz * c)) for k in range(n)])
    loft(rings, mat, part)


def box(center, size, mat, part, rot=None):
    cx, cy, cz = center
    hx, hy, hz = size[0] / 2, size[1] / 2, size[2] / 2
    vs = [Vector((x, y, z)) for x in (-hx, hx) for y in (-hy, hy) for z in (-hz, hz)]
    if rot:
        vs = [rot @ v for v in vs]
    vs = [v + Vector((cx, cy, cz)) for v in vs]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    add_part(vs, faces, mat, part)


def cylinder(center, axis, radius, length, mat, part, n=14):
    c = Vector(center)
    a = Vector(axis).normalized()
    ref = Vector((0, 0, 1)) if abs(a.z) < 0.9 else Vector((0, 1, 0))
    u = a.cross(ref).normalized()
    v = a.cross(u).normalized()
    rings = []
    for t in (-length / 2, length / 2):
        rings.append([c + a * t + u * math.cos(2 * math.pi * k / n) * radius +
                      v * math.sin(2 * math.pi * k / n) * radius for k in range(n)])
    loft(rings, mat, part)


# ---------------------------------------------------------------- board
def board_w(y):
    return 0.108 * (1.0 - (abs(y) / 0.47) ** 5)


def board_top(y):
    k = max(0.0, (abs(y) - 0.30) / 0.14)
    return 0.112 + 0.045 * k * k


def build_board():
    stations = [-0.45 + 0.90 * i / 14 for i in range(15)]
    rings = []
    for y in stations:
        w = board_w(y)
        zt = board_top(y)
        zb = zt - 0.018
        e = 0.008
        rings.append([
            Vector((-w, y, zt - e)), Vector((-w + e, y, zt)), Vector((w - e, y, zt)), Vector((w, y, zt - e)),
            Vector((w, y, zb + e)), Vector((w - e, y, zb)), Vector((-w + e, y, zb)), Vector((-w, y, zb + e))
        ])
    loft(rings, 'deck', 'board', True)
    # grip tape on top
    rings = []
    for y in stations:
        w = board_w(y) - 0.014
        zt = board_top(y) + 0.003
        rings.append([Vector((-w, y, zt)), Vector((w, y, zt)), Vector((w, y, zt - 0.004)), Vector((-w, y, zt - 0.004))])
    loft(rings, 'grip', 'board', True)
    for sy in (-0.27, 0.27):
        box((0, sy, 0.072), (0.075, 0.10, 0.035), 'metal', 'board')
        cylinder((0, sy, 0.045), (1, 0, 0), 0.017, 0.20, 'metal', 'board')
        for sx in (-0.104, 0.104):
            cylinder((sx, sy, 0.045), (1, 0, 0), 0.032, 0.032, 'wheel', 'board')


build_board()

# ---------------------------------------------------------------- body
# legs (baggy trousers)
for side, k in (('L', 1), ('R', -1)):
    x = 0.10 * k
    limb((x, 0, 0.94), (x, 0, 0.525),
         [(0, .105, .10), (.35, .10, .098), (.75, .09, .088), (1, .086, .084)], 'pants', 'leg.' + side)
    limb((x, 0, 0.53), (x, 0, 0.15),
         [(0, .086, .084), (.35, .088, .085), (.75, .08, .078), (1, .07, .07)], 'pants', 'leg.' + side)
    ellipsoid((x, 0, 0.525), .084, .084, .07, 'pants', 'leg.' + side, 14, 7)
    # shoe
    rings = []
    for t in [0, .12, .3, .5, .7, .88, 1.0]:
        y = 0.06 - 0.27 * t
        wx = 0.042 + 0.018 * math.sin(math.pi * min(1.0, t * 1.4))
        if t > 0.8:
            wx *= 1 - (t - 0.8) * 2.2
        hz = 0.058 - 0.012 * t
        cz = 0.075 + 0.012 * math.sin(math.pi * t) - 0.03 * max(0, t - .6)
        rings.append([Vector((x + wx * math.cos(2 * math.pi * q / 16), y, cz + hz * math.sin(2 * math.pi * q / 16)))
                      for q in range(16)])
    loft(rings, 'shoe', 'shoe.' + side, True)
    rings = []
    for t in [0, .12, .3, .5, .7, .88, 1.0]:
        y = 0.062 - 0.276 * t
        wx = 0.047 + 0.018 * math.sin(math.pi * min(1.0, t * 1.4))
        if t > 0.8:
            wx *= 1 - (t - 0.8) * 2.2
        rings.append([Vector((x + wx * math.cos(2 * math.pi * q / 16), y, 0.02 + 0.018 * math.sin(2 * math.pi * q / 16)))
                      for q in range(16)])
    loft(rings, 'sole', 'shoe.' + side, True)

# pelvis + tee
loft([vring(0.855, .155, .105), vring(0.92, .17, .115), vring(.99, .175, .118), vring(1.04, .16, .11)], 'pants', 'pelvis')
loft([vring(.985, .195, .13), vring(1.05, .185, .122), vring(1.16, .183, .122), vring(1.28, .195, .126),
      vring(1.39, .205, .126), vring(1.47, .205, .112), vring(1.515, .16, .10), vring(1.545, .078, .082)], 'tee', 'torso')

# neck + head + helmet
limb((0, 0, 1.50), (0, 0, 1.64), [(0, .052, .05), (.5, .048, .048), (1, .05, .05)], 'skin', 'neck')
ellipsoid((0, -0.006, 1.72), .088, .10, .112, 'skin', 'head', 20, 10)
ellipsoid((0, -0.045, 1.652), .063, .072, .06, 'skin', 'head', 16, 8)
ellipsoid((0, -0.102, 1.692), .017, .026, .023, 'skin', 'head', 10, 6)
for k in (-1, 1):
    ellipsoid((0.088 * k, 0.0, 1.71), .014, .024, .032, 'skin', 'head', 10, 6)
ellipsoid((0, 0.035, 1.725), .095, .082, .10, 'hair', 'head', 16, 8)
# helmet dome
hrings = []
for j in range(1, 8):
    phi = (math.pi / 2) * j / 7
    s, c = math.sin(phi), math.cos(phi)
    hrings.append([Vector((.128 * s * math.cos(2 * math.pi * q / 20),
                           0.132 * s * math.sin(2 * math.pi * q / 20),
                           1.755 + .115 * c)) for q in range(20)])
hrings.insert(0, [Vector((.129 * math.cos(2 * math.pi * q / 20), .133 * math.sin(2 * math.pi * q / 20), 1.748)) for q in range(20)])
loft(hrings, 'helmet', 'helmet', True)
loft([[Vector((.13 * math.cos(2 * math.pi * q / 20), .134 * math.sin(2 * math.pi * q / 20), 1.738)),
       Vector((.132 * math.cos(2 * math.pi * q / 20), .136 * math.sin(2 * math.pi * q / 20), 1.762))] for q in range(20)],
     'dark', 'helmet', False)
# visor + vents + strap
box((0, -0.125, 1.772), (0.18, 0.035, 0.03), 'dark', 'helmet')
for sx in (-0.09, 0.09):
    box((sx, 0.04, 1.815), (0.035, 0.11, 0.02), 'dark', 'helmet')
box((0, 0.128, 1.70), (0.10, 0.02, 0.03), 'dark', 'helmet')
for sx in (-0.085, 0.085):
    limb((sx, -0.02, 1.73), (sx * 0.6, -0.075, 1.60), [(0, .012, .018), (1, .01, .014)], 'dark', 'helmet', 8)
box((0, -0.08, 1.60), (0.10, 0.02, 0.015), 'dark', 'helmet')

# arms
for side, k in (('L', 1), ('R', -1)):
    x = 0.195 * k
    limb((x, 0, 1.45), (x + .005 * k, 0, 1.24),
         [(0, .085, .085), (.4, .08, .08), (1, .066, .066)], 'tee', 'sleeve.' + side)
    limb((x + .005 * k, 0, 1.44), (x + .008 * k, 0, 1.15),
         [(0, .05, .05), (.6, .046, .046), (1, .042, .042)], 'skin', 'arm.' + side)
    ellipsoid((x + .008 * k, 0, 1.15), .043, .043, .04, 'skin', 'arm.' + side, 12, 6)
    limb((x + .008 * k, 0, 1.16), (x + .002 * k, 0, 0.905),
         [(0, .042, .042), (.5, .044, .043), (1, .034, .034)], 'skin', 'fore.' + side)
    ellipsoid((x + .002 * k, -0.005, 0.855), .045, .052, .068, 'glove', 'hand.' + side, 14, 7)
    ellipsoid((x + .002 * k, -0.002, 0.895), .038, .04, .03, 'glove', 'hand.' + side, 12, 6)

# ---------------------------------------------------------------- skin weights
PART_BONES = {
    'board': ['Board'],
    'pelvis': ['Hips', 'Spine'],
    'torso': ['Hips', 'Spine', 'Chest'],
    'neck': ['Neck', 'Head'],
    'head': ['Head'],
    'helmet': ['Head'],
}
for side in ('L', 'R'):
    PART_BONES['sleeve.' + side] = ['Chest', 'UpperArm.' + side]
    PART_BONES['arm.' + side] = ['UpperArm.' + side, 'Forearm.' + side]
    PART_BONES['fore.' + side] = ['UpperArm.' + side, 'Forearm.' + side, 'Hand.' + side]
    PART_BONES['hand.' + side] = ['Hand.' + side]
    PART_BONES['leg.' + side] = ['Thigh.' + side, 'Shin.' + side]
    PART_BONES['shoe.' + side] = ['Foot.' + side]


def seg_dist(p, a, b):
    ab = b - a
    t = max(0.0, min(1.0, (p - a).dot(ab) / max(1e-9, ab.length_squared)))
    return (p - (a + ab * t)).length


mesh = bpy.data.meshes.new('Skater')
mesh.from_pydata([tuple(v) for v in VERTS], [], FACES)
mesh.update()
obj = bpy.data.objects.new('Skater', mesh)
scene.collection.objects.link(obj)
for n in MAT_LIST:
    mesh.materials.append(MATS[n])
for i, p in enumerate(mesh.polygons):
    p.material_index = FMAT[i]
    p.use_smooth = True

groups = {n: obj.vertex_groups.new(name=n) for n, p, h, t in BONES}
for vi, p in enumerate(VERTS):
    part = VPART[vi]
    cands = PART_BONES[part]
    if len(cands) == 1:
        groups[cands[0]].add([vi], 1.0, 'REPLACE')
        continue
    ds = []
    for bn in cands:
        d = seg_dist(p, REST_HEAD[bn], REST_TAIL[bn])
        ds.append((bn, d))
    ws = [(bn, 1.0 / (d + 0.02) ** 4) for bn, d in ds]
    tot = sum(w for _, w in ws)
    for bn, w in ws:
        if w / tot > 0.015:
            groups[bn].add([vi], w / tot, 'REPLACE')

mod = obj.modifiers.new('Armature', 'ARMATURE')
mod.object = rig
obj.parent = rig

# ---------------------------------------------------------------- pose solver
REST_ROT = {n: REST_MAT[n].to_3x3() for n in REST_MAT}
REST_ROT4 = {n: REST_ROT[n].to_4x4() for n in REST_MAT}
L_THIGH = (REST_HEAD['Shin.L'] - REST_HEAD['Thigh.L']).length
L_SHIN = (REST_HEAD['Foot.L'] - REST_HEAD['Shin.L']).length
REST_DIR = {n: (REST_TAIL[n] - REST_HEAD[n]).normalized() for n in REST_HEAD}


def qz(a): return Quaternion((0, 0, 1), a)
def qx(a): return Quaternion((1, 0, 0), a)
def qy(a): return Quaternion((0, 1, 0), a)


def euler_q(rx, ry, rz):
    return qz(rz) @ qx(rx) @ qy(ry)


def two_bone_ik(hip, target, l1, l2, pole):
    d = target - hip
    dist = max(0.02, min(d.length, l1 + l2 - 0.005))
    dn = d.normalized()
    t = target if d.length <= l1 + l2 - 0.005 else hip + dn * dist
    a = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist)
    h = math.sqrt(max(0.0, l1 * l1 - a * a))
    p = pole - dn * pole.dot(dn)
    if p.length < 1e-4:
        p = Vector((0, 0, 1))
    p.normalize()
    knee = hip + dn * a + p * h
    return knee, t


def board_xf(local, bp):
    """Board-local armature-space rest point -> posed point."""
    off = bp.get('off', (0, 0, 0))
    rx, ry, rz = bp.get('rot', (0, 0, 0))
    Q = euler_q(rx, ry, rz)
    c = REST_HEAD['Board']
    return Vector(off) + c + Q @ (Vector(local) - c)


def solve(pose):
    """Return {bone: (head, Q_delta)} for a pose dict."""
    out = {}
    bp = pose.get('board', {})
    off = Vector(bp.get('off', (0, 0, 0)))
    bq = euler_q(*bp.get('rot', (0, 0, 0)))
    out['Board'] = (REST_HEAD['Board'] + off, bq)

    hp = pose.get('hips', {})
    hoff = Vector(hp.get('off', (0, 0, 0)))
    hq = euler_q(hp.get('pitch', 0), hp.get('roll', 0), hp.get('yaw', 0))
    hh = REST_HEAD['Hips'] + hoff
    out['Hips'] = (hh, hq)
    for bn, parent in (('Spine', 'Hips'), ('Chest', 'Spine'), ('Neck', 'Chest'), ('Head', 'Neck')):
        r = pose.get(bn.lower(), (0, 0, 0))
        pq = out[parent][1]
        ph = out[parent][0]
        Q = pq @ euler_q(*r)
        head = ph + pq @ (REST_HEAD[bn] - REST_HEAD[parent])
        out[bn] = (head, Q)

    cq = out['Chest'][1]
    ch = out['Chest'][0]
    for side in ('L', 'R'):
        up, fore, hand = pose.get('arm' + side, ((0, 0, 0), (0, 0, 0), (0, 0, 0)))[:3] if isinstance(pose.get('arm' + side, None), (list, tuple)) and len(pose.get('arm' + side, ())) == 3 and isinstance(pose.get('arm' + side)[0], (list, tuple)) else (pose.get('arm' + side, ((0, 0, 0), (0, 0, 0)))[0], pose.get('arm' + side, ((0, 0, 0), (0, 0, 0)))[1], (0, 0, 0))
        Qu = cq @ euler_q(*up)
        Uhead = ch + cq @ (REST_HEAD['UpperArm.' + side] - REST_HEAD['Chest'])
        Ehead = Uhead + Qu @ (REST_HEAD['Forearm.' + side] - REST_HEAD['UpperArm.' + side])
        Qf = Qu @ euler_q(*fore)
        Whead = Ehead + Qf @ (REST_HEAD['Hand.' + side] - REST_HEAD['Forearm.' + side])
        Qh = Qf @ euler_q(*hand)
        out['UpperArm.' + side] = (Uhead, Qu)
        out['Forearm.' + side] = (Ehead, Qf)
        out['Hand.' + side] = (Whead, Qh)

        # legs via IK
        ft = pose.get('foot' + side)
        hipj = hh + hq @ (REST_HEAD['Thigh.' + side] - REST_HEAD['Hips'])
        if ft is None:
            ft = tuple(REST_HEAD['Foot.' + side])
        target = Vector(ft[:3])
        yaw = ft[3] if len(ft) > 3 else 0.0
        pitch = ft[4] if len(ft) > 4 else 0.0
        pole = hq @ Vector((0.35 * (1 if side == 'L' else -1), -1.0, 0.0)).normalized()
        knee, ankle = two_bone_ik(hipj, target, L_THIGH, L_SHIN, pole)
        d_th = (knee - hipj).normalized()
        d_sh = (ankle - knee).normalized()
        qt = REST_DIR['Thigh.' + side].rotation_difference(d_th)
        qs = REST_DIR['Shin.' + side].rotation_difference(d_sh)
        qf = qz(yaw) @ qx(pitch)
        out['Thigh.' + side] = (hipj, qt)
        out['Shin.' + side] = (knee, qs)
        out['Foot.' + side] = (ankle, qf)
    return out


def apply_pose(pose, frame=None):
    solved = solve(pose)
    Ms = {}
    for n, p, h, t in BONES:
        head, Q = solved[n]
        M = Matrix.Translation(head) @ (Q.to_matrix().to_4x4()) @ REST_ROT4[n]
        Ms[n] = M
        pb = rig.pose.bones[n]
        pb.rotation_mode = 'QUATERNION'
        if p:
            rest_local = REST_MAT[p].inverted() @ REST_MAT[n]
            basis = rest_local.inverted() @ Ms[p].inverted() @ M
        else:
            basis = REST_MAT[n].inverted() @ M
        loc, rot, scl = basis.decompose()
        pb.location = loc
        pb.rotation_quaternion = rot
        pb.scale = (1, 1, 1)
        if frame is not None:
            pb.keyframe_insert('location', frame=frame)
            pb.keyframe_insert('rotation_quaternion', frame=frame)


# ---------------------------------------------------------------- pose library
def merge(base, *over):
    import copy
    r = copy.deepcopy(base)
    for o in over:
        for k, v in o.items():
            if isinstance(v, dict) and isinstance(r.get(k), dict):
                r[k] = {**r[k], **v}
            else:
                r[k] = v
    return r


FOOT_L_LOCAL = (0.035, -0.205, 0.105)
FOOT_R_LOCAL = (-0.035, 0.215, 0.105)
FOOT_Z = 0.145


def ride_pose(board=None, hips=None, **kw):
    bp = board or {'off': (0, 0, 0), 'rot': (0, 0, 0)}
    p = {
        'board': bp,
        'hips': {'off': (0, 0.02, -0.13), 'pitch': 0.10, 'yaw': 0.95, 'roll': 0.05},
        'spine': (0.05, 0, -0.12),
        'chest': (0.04, 0, -0.38),
        'neck': (0.04, 0, -0.10),
        'head': (-0.02, 0, -0.16),
        'armL': ((-0.55, -0.42, 0.0), (-0.45, 0, 0), (0, 0, 0)),
        'armR': ((0.30, 0.52, 0.0), (-0.45, 0, 0), (0, 0, 0)),
    }
    if hips:
        p['hips'] = {**p['hips'], **hips}
    # feet follow board unless overridden
    fl = board_xf((FOOT_L_LOCAL[0], FOOT_L_LOCAL[1], FOOT_Z), bp)
    fr = board_xf((FOOT_R_LOCAL[0], FOOT_R_LOCAL[1], FOOT_Z), bp)
    p['footL'] = (fl.x, fl.y, fl.z, 1.35, 0.04)
    p['footR'] = (fr.x, fr.y, fr.z, 1.35, 0.04)
    p.update(kw)
    return p


CLIPS = {}

# ride loop 1.4s
ride = []
for i, t in enumerate([0, .35, .7, 1.05, 1.4]):
    s = math.sin(t / 1.4 * 2 * math.pi)
    c = math.cos(t / 1.4 * 2 * math.pi)
    p = ride_pose(
        board={'off': (0, 0, 0.006 * s), 'rot': (0.012 * c, 0.03 * s, 0)},
        hips={'off': (0, 0.02, -0.13 + 0.012 * c), 'roll': 0.05 + 0.04 * s, 'yaw': 0.95 + 0.02 * s},
        armL=((-0.55 + 0.10 * s, -0.42, 0.0), (-0.45, 0, 0), (0, 0, 0)),
        armR=((0.30 - 0.12 * s, 0.52, 0.0), (-0.45, 0, 0), (0, 0, 0)),
    )
    p['chest'] = (0.04, 0, -0.38 + 0.05 * s)
    p['head'] = (-0.02, 0, -0.16 - 0.03 * s)
    ride.append((t, p))
CLIPS['ride'] = (1.4, ride)

# push loop 1.0s
push = []
gp = ride_pose(hips={'off': (0.02, 0.0, -0.10), 'pitch': 0.20, 'yaw': 0.85})
gp['armL'] = ((-0.2, -0.55, 0), (-0.7, 0, 0), (0, 0, 0))
gp['armR'] = ((0.55, 0.45, 0), (-0.3, 0, 0), (0, 0, 0))
gp['footR'] = (-0.16, 0.30, 0.105, 0.35, 0.25)
gp['chest'] = (0.10, 0, -0.30)
push.append((0.0, gp))
p1 = merge(gp)
p1['footR'] = (-0.22, 0.10, 0.105, 0.15, 0.1)
p1['hips'] = {'off': (0.03, 0.0, -0.12), 'pitch': 0.24, 'yaw': 0.80, 'roll': 0.08}
push.append((0.38, p1))
p2 = ride_pose(hips={'off': (0.0, 0.02, -0.12), 'pitch': 0.18, 'yaw': 0.88})
p2['footR'] = (-0.12, 0.34, 0.20, 0.7, -0.1)
p2['armL'] = ((-0.35, -0.5, 0), (-0.6, 0, 0), (0, 0, 0))
p2['armR'] = ((0.45, 0.45, 0), (-0.35, 0, 0), (0, 0, 0))
push.append((0.70, p2))
p3 = ride_pose()
p3['footR'] = (-0.09, 0.26, 0.20, 1.1, 0.0)
push.append((1.0, p3))
# make loop end match start on board
push.append((1.0, gp))
push = [(0.0, gp), (0.38, p1), (0.70, p2), (1.0, gp)]
CLIPS['push'] = (1.0, push)

# ollie 0.62s
o0 = ride_pose()
o1 = ride_pose(hips={'off': (0, 0.04, -0.26), 'pitch': 0.22}, board={'off': (0, 0, 0), 'rot': (0, 0, 0)})
o1['armL'] = ((-0.2, -0.6, 0), (-0.7, 0, 0), (0, 0, 0))
o1['armR'] = ((0.1, 0.65, 0), (-0.5, 0, 0), (0, 0, 0))
o2 = ride_pose(hips={'off': (0, 0.0, -0.04), 'pitch': 0.16},
               board={'off': (0, 0, 0), 'rot': (0, 0, 0)})
o2['footL'] = (*board_xf((0.04, -0.20, 0.24), {'off': (0, 0, 0), 'rot': (0, 0, 0)}), 1.35, -0.25)
o2['armL'] = ((-0.9, -0.55, 0), (-0.3, 0, 0), (0, 0, 0))
o2['armR'] = ((0.6, 0.6, 0), (-0.4, 0, 0), (0, 0, 0))
o3 = ride_pose(hips={'off': (0, 0.0, 0.03), 'pitch': 0.10},
               board={'off': (0, 0, 0), 'rot': (0, 0, 0)})
o3['footL'] = (*board_xf((0.04, -0.20, 0.32), {'off': (0, 0, 0), 'rot': (0, 0, 0)}), 1.35, 0.0)
o3['footR'] = (*board_xf((-0.03, 0.21, 0.32), {'off': (0, 0, 0), 'rot': (0, 0, 0)}), 1.35, 0.0)
o3['armL'] = ((-1.0, -0.45, 0), (-0.2, 0, 0), (0, 0, 0))
o3['armR'] = ((0.7, 0.5, 0), (-0.3, 0, 0), (0, 0, 0))
o4 = ride_pose(hips={'off': (0, 0.03, -0.20), 'pitch': 0.18})
o5 = ride_pose()
CLIPS['ollie'] = (0.62, [(0, o0), (.14, o1), (.26, o2), (.40, o3), (.52, o4), (.62, o5)])

# kickflip 0.74s: board rolls 360 around Y (long axis)
kf = []
kf.append((0.0, ride_pose()))
kf.append((0.14, o1))
for t, roll, off in [(.26, -0.5, 0.07), (.34, 1.57, 0.12), (.42, 3.14, 0.14), (.50, 4.71, 0.12), (.58, 6.283, 0.07)]:
    bp = {'off': (0, -0.02, 0), 'rot': (-0.12 + 0.15 * (1 if t < .4 else 0), roll, 0)}
    p = ride_pose(hips={'off': (0, 0.0, 0.02 if t < .42 else -0.02), 'pitch': 0.12}, board=bp)
    lift = 0.24 if t < .58 else 0.16
    p['footL'] = (*board_xf((0.06, -0.15, lift + 0.10), {'off': (0, 0, 0), 'rot': (0, 0, 0)}), 1.35, -0.1)
    p['footR'] = (*board_xf((-0.06, 0.16, lift + 0.12), {'off': (0, 0, 0), 'rot': (0, 0, 0)}), 1.35, -0.1)
    p['armL'] = ((-0.85, -0.6, 0), (-0.4, 0, 0), (0, 0, 0))
    p['armR'] = ((0.55, 0.65, 0), (-0.4, 0, 0), (0, 0, 0))
    kf.append((t, p))
kf.append((.66, o4))
kf.append((.74, ride_pose()))
CLIPS['kickflip'] = (0.74, kf)

# grab 0.86s: crouch, back hand to board, then release
g0 = ride_pose()
g1 = ride_pose(hips={'off': (0, 0.03, -0.05), 'pitch': 0.16},
               board={'off': (0, 0, 0), 'rot': (-0.16, 0.12, 0)})
g1['armL'] = ((-0.9, -0.5, 0), (-0.3, 0, 0), (0, 0, 0))
g1['armR'] = ((0.2, 0.3, 0), (-0.2, 0, 0), (0, 0, 0))
g2 = ride_pose(hips={'off': (0.0, 0.05, -0.30), 'pitch': 0.42, 'yaw': 0.80, 'roll': 0.10},
               board={'off': (0, 0, 0), 'rot': (-0.22, 0.22, 0)})
g2['spine'] = (0.28, 0, -0.10)
g2['chest'] = (0.25, 0, -0.28)
g2['neck'] = (-0.2, 0, -0.15)
g2['head'] = (-0.2, 0, -0.2)
g2['armL'] = ((-1.1, -0.7, 0), (-0.25, 0, 0), (0, 0, 0))
g2['armR'] = ((0.34, -0.05, 0.25), (-0.15, 0, 0), (0, 0, 0))
g2['footL'] = (*board_xf((0.035, -0.20, 0.25), {'off': (0, 0, 0), 'rot': (-0.22, 0.22, 0)}), 1.35, 0.04)
g2['footR'] = (*board_xf((-0.035, 0.215, 0.25), {'off': (0, 0, 0), 'rot': (-0.22, 0.22, 0)}), 1.35, 0.04)
g3 = merge(g2)
g3['hips'] = {'off': (0, 0.05, -0.26), 'pitch': 0.38, 'yaw': 0.80, 'roll': 0.06}
g4 = ride_pose(hips={'off': (0, 0.03, -0.17), 'pitch': 0.16})
CLIPS['grab'] = (0.86, [(0, g0), (.18, g1), (.40, g2), (.62, g3), (.76, g4), (.86, g0)])

# manual loop 1.2s: nose up, lean back
def manual_pose(sway=0.0):
    bp = {'off': (0, 0, 0), 'rot': (-0.26 - sway * 0.03, 0, 0)}
    p = ride_pose(hips={'off': (0, 0.08, -0.10), 'pitch': -0.12, 'yaw': 0.95, 'roll': 0.03 + sway * 0.03}, board=bp)
    p['spine'] = (-0.08, 0, -0.10)
    p['chest'] = (-0.06, 0, -0.34)
    p['armL'] = ((-0.25, -0.95, 0), (-0.35, 0, 0), (0, 0, 0))
    p['armR'] = ((0.15, 0.95, 0), (-0.35, 0, 0), (0, 0, 0))
    p['footL'] = (*board_xf((0.035, -0.29, 0.235), bp), 1.35, -0.05)
    p['footR'] = (*board_xf((-0.035, 0.215, 0.22), bp), 1.35, 0.05)
    return p
CLIPS['manual'] = (1.2, [(0, manual_pose(0)), (.3, manual_pose(1)), (.6, manual_pose(0)), (.9, manual_pose(-1)), (1.2, manual_pose(0))])

# boardslide 0.9s
bs0 = ride_pose()
bs_board = {'off': (0, 0, 0.03), 'rot': (0, 0, 1.57)}
bs1 = ride_pose(hips={'off': (0, 0.0, -0.16), 'pitch': 0.08, 'yaw': 0.25, 'roll': 0.0}, board=bs_board)
bs1['spine'] = (0.02, 0, 0.0)
bs1['chest'] = (0.02, 0, 0.0)
bs1['head'] = (0.0, 0, 0.1)
bs1['armL'] = ((-0.2, -1.1, 0), (-0.25, 0, 0), (0, 0, 0))
bs1['armR'] = ((0.1, 1.1, 0), (-0.25, 0, 0), (0, 0, 0))
bs1['footL'] = (*board_xf((0.035, -0.20, 0.225), bs_board), 1.35, 0.04)
bs1['footR'] = (*board_xf((-0.035, 0.215, 0.225), bs_board), 1.35, 0.04)
bs2 = merge(bs1)
bs2['hips'] = {'off': (0, 0.02, -0.19), 'pitch': 0.1, 'yaw': 0.25, 'roll': 0.05}
CLIPS['boardslide'] = (0.9, [(0, bs0), (.18, bs1), (.62, bs2), (.78, bs1), (.9, bs0)])

# wallride 0.9s
wr0 = ride_pose()
wr_b = {'off': (0, 0, 0.02), 'rot': (0, 0.35, 0)}
wr1 = ride_pose(hips={'off': (0, 0.0, -0.22), 'pitch': 0.08, 'yaw': 0.8, 'roll': 0.35}, board=wr_b)
wr1['spine'] = (0.04, 0, -0.1)
wr1['chest'] = (0.04, 0, -0.3)
wr1['armR'] = ((0.0, 1.15, 0), (-0.2, 0, 0), (0, 0, 0))
wr1['armL'] = ((-0.6, -0.6, 0), (-0.4, 0, 0), (0, 0, 0))
wr1['footL'] = (*board_xf((0.035, -0.205, 0.225), wr_b), 1.35, 0.04)
wr1['footR'] = (*board_xf((-0.035, 0.215, 0.225), wr_b), 1.35, 0.04)
CLIPS['wallride'] = (0.9, [(0, wr0), (.16, wr1), (.65, wr1), (.9, wr0)])

# spin 0.8s: tuck
sp0 = ride_pose()
sp_b = {'off': (0, 0, 0.06), 'rot': (0.06, 0, 0)}
sp1 = ride_pose(hips={'off': (0, 0.0, -0.26), 'pitch': 0.22, 'yaw': 0.95, 'roll': 0.0}, board=sp_b)
sp1['spine'] = (0.12, 0, -0.1)
sp1['chest'] = (0.12, 0, -0.32)
sp1['armL'] = ((-0.55, -0.25, 0), (-1.35, 0, 0), (0, 0, 0))
sp1['armR'] = ((0.4, 0.3, 0), (-1.35, 0, 0), (0, 0, 0))
sp1['footL'] = (*board_xf((0.035, -0.205, 0.235), sp_b), 1.35, 0.04)
sp1['footR'] = (*board_xf((-0.035, 0.215, 0.235), sp_b), 1.35, 0.04)
sp2 = merge(sp1)
sp2['hips'] = {'off': (0, 0.0, -0.22), 'pitch': 0.18, 'yaw': 0.95, 'roll': 0.0}
CLIPS['spin540'] = (0.8, [(0, sp0), (.14, sp1), (.60, sp2), (.72, sp1), (.8, sp0)])

# crash 1.1s: fall then lie
cr0 = ride_pose()
cr1 = ride_pose(hips={'off': (0, 0.06, -0.06), 'pitch': 0.5, 'yaw': 0.75, 'roll': 0.25},
                board={'off': (0, -0.1, 0.02), 'rot': (0.15, 0.3, 0.2)})
cr1['armL'] = ((-1.2, -0.8, 0), (-0.2, 0, 0), (0, 0, 0))
cr1['armR'] = ((0.9, 0.9, 0), (-0.2, 0, 0), (0, 0, 0))
cr2 = ride_pose(hips={'off': (0.05, 0.30, -0.52), 'pitch': 1.05, 'yaw': 0.5, 'roll': 0.35},
                board={'off': (0.15, -0.55, 0.05), 'rot': (0.3, 2.6, 0.4)})
cr2['spine'] = (0.25, 0, 0.0)
cr2['chest'] = (0.3, 0, -0.1)
cr2['neck'] = (-0.3, 0, 0)
cr2['head'] = (-0.2, 0, 0)
cr2['armL'] = ((-1.4, -0.7, 0), (-0.3, 0, 0), (0, 0, 0))
cr2['armR'] = ((1.2, 0.8, 0), (-0.3, 0, 0), (0, 0, 0))
cr2['footL'] = (0.18, -0.35, 0.25, 1.0, 0.2)
cr2['footR'] = (-0.12, -0.38, 0.22, 1.2, 0.15)
cr3 = merge(cr2)
cr3['hips'] = {'off': (0.05, 0.32, -0.56), 'pitch': 1.12, 'yaw': 0.5, 'roll': 0.4}
CLIPS['crash'] = (1.1, [(0, cr0), (.16, cr1), (.42, cr2), (.75, cr3), (1.1, cr3)])

# map aliases in glTF? game maps names; export extra aliases as same clips
ALIASES = {'leap': 'ollie', 'melon': 'grab', 'indy': 'grab', 'layback': 'manual', 'nosegrind': 'manual'}

# ---------------------------------------------------------------- bake clips
rig.animation_data_create()
track_root = rig.animation_data


def bake_clip(name, duration, keys):
    act = bpy.data.actions.new(name)
    act.use_fake_user = True
    rig.animation_data.action = act
    for t, pose in keys:
        f = 1 + round(t * 30)
        apply_pose(pose, frame=f)
    # bezier smooth; keep quaternions continuous-ish
    for fc in act.fcurves:
        for kp in fc.keyframe_points:
            kp.interpolation = 'BEZIER'
            kp.handle_left_type = kp.handle_right_type = 'AUTO_CLAMPED'
    act.frame_range = (1, 1 + round(duration * 30))
    # push onto its own NLA track
    rig.animation_data.action = None
    tr = rig.animation_data.nla_tracks.new()
    tr.name = name
    strip = tr.strips.new(name, 1, act)
    strip.name = name
    strip.action_frame_start = 1
    strip.action_frame_end = 1 + round(duration * 30)
    tr.mute = False
    return act


for name, (dur, keys) in CLIPS.items():
    bake_clip(name, dur, keys)
for alias, src in ALIASES.items():
    if src in bpy.data.actions:
        act = bpy.data.actions[src].copy()
        act.name = alias
        act.use_fake_user = True
        tr = rig.animation_data.nla_tracks.new()
        tr.name = alias
        strip = tr.strips.new(alias, 1, act)
        strip.name = alias

# reset pose, select & export
for pb in rig.pose.bones:
    pb.location = (0, 0, 0)
    pb.rotation_quaternion = (1, 0, 0, 0)
    pb.scale = (1, 1, 1)
rig.animation_data.action = None

bpy.ops.object.select_all(action='DESELECT')
rig.select_set(True)
obj.select_set(True)
bpy.context.view_layer.objects.active = rig

os.makedirs(os.path.dirname(OUT), exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=OUT, export_format='GLB', use_selection=True,
    export_animations=True, export_animation_mode='NLA_TRACKS',
    export_yup=True, export_apply=False, export_anim_slide_to_zero=True,
    export_texcoords=True, export_normals=True, export_materials='EXPORT',
)
print('EXPORTED', os.path.abspath(OUT), os.path.getsize(OUT))
