"""Newton Lanes, a bowling hall at dusk: walnut ribs, panorama windows, neon, booths, the pin decks. Light is baked.
Run:  blender -b --factory-startup --python blender/build_hall.py -- [--preview] [--bake 2048] [--samples 192]
Then: node tools/optimize.mjs blender/cache/hall_raw.glb assets/hall.glb
Coordinates in this file are three.js ones (x right, y up, -z toward the pins); V() turns them into Blender's.
Materials named M_* are recognised by src/world/hall.js, which swaps in canvas textures (lane, carpet, mural…) and glow.
"""
import bpy, bmesh, math, os, sys, random, urllib.request
from mathutils import Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *

A = args(); reset(); random.seed(4)
os.makedirs(CACHE, exist_ok=True)
HX, ZB, ZF, H = 6.6, 8.0, -21.2, 4.2
PITCH, LW, GW, LEN, APP, MASK = 1.8, 1.0541, 0.235, 19.4, 4.6, -18.95
LANES = [k * PITCH for k in range(-3, 4)]
CAPS = [(i - 3.5) * PITCH for i in range(8)]
V = lambda x, y, z: Vector((x, -z, y))
lin = lambda h: tuple((int(h[i:i + 2], 16) / 255) ** 2.2 for i in (1, 3, 5))

# ---------- materials ----------
M = {}
def tex_mat(key, asset, tint=(1, 1, 1), rough=None):
    m = pbr_material('M_' + key, polyhaven_texture(asset, maps=('Diffuse',)), tint)
    m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = rough or 0.5
    M[key] = m
tex_mat('walnut', 'black_walnut_veneer_01', (1.12, 1.0, 0.92), 0.42)
for k, c, r, me in [('wall', '#3b2a55', .8, 0), ('teal', '#14585c', .45, .1), ('cream', '#efe2c8', .35, 0), ('dark', '#15111f', .55, .2), ('gutter', '#2a2b36', .3, .75),
                    ('brass', '#d8a04c', .25, 1), ('chrome', '#cfd6e6', .16, 1), ('pit', '#08060c', .95, 0), ('curtain', '#241238', .9, 0), ('ceiling', '#0a0818', .95, 0),
                    ('gold', '#f0b437', .18, 1), ('red', '#c23a2c', .3, 0), ('blue', '#2c4fc4', .2, 0), ('orange', '#ee8a2c', .2, 0), ('green', '#1f9a86', .2, 0), ('white', '#f4efe6', .4, 0), ('leather', '#b5402c', .36, 0),
                    # drawn at runtime on a canvas; the colours here are only for the bounce light
                    ('lane', '#c79a63', .3, 0), ('approach', '#c0945f', .31, 0), ('carpet', '#1c1740', .95, 0), ('mural', '#6b3560', .7, 0), ('screen', '#0a1430', .4, 0), ('poster', '#8a5a50', .7, 0)]:
    M[k] = mat('M_' + k, lin(c), r, me)
for k, c, s in [('neonPink', '#ff3fa4', 9), ('neonTeal', '#2ff3e0', 6), ('neonAmber', '#ffb43a', 8), ('sign', '#ff5fae', 7), ('lampWarm', '#ffd9a0', 9), ('deckLamp', '#fff0dc', 8)]:
    M[k] = mat('M_' + k, (0, 0, 0), .5, 0, lin(c), s)

ST, GL = [], []                          # static (lightmapped) / glowing (no lightmap)
def put(o, glow=False):
    (GL if glow else ST).append(o); return o
def B(w, h, d, x, y, z, m, bevel=0, seg=2, uv=1.0, glow=False):
    o = box('b', (w, d, h), V(x, y, z), M[m], bevel, seg); bpy.context.view_layer.update(); uv_box_project(o, uv); return put(o, glow)
def L(prof, x, y, z, m, steps=28, glow=False):
    return put(lathe('l', prof, V(x, y, z), M[m], steps), glow)
def S(r, x, y, z, m, seg=20):
    return L([(max(1e-4, r * math.sin(a)), -r * math.cos(a)) for a in [math.pi * i / 12 for i in range(13)]], x, y, z, m, seg)
def mesh(verts, faces, m, uvs=None, glow=False, sm=True):
    me = bpy.data.meshes.new('m'); me.from_pydata([V(*v) for v in verts], [], faces); me.materials.append(M[m])
    if uvs:
        lay = me.uv_layers.new(name='UVMap').data
        for p in me.polygons:
            for li in p.loop_indices: lay[li].uv = uvs[me.loops[li].vertex_index]
    o = link(bpy.data.objects.new('m', me))
    if sm: smooth(o, 45)
    return put(o, glow)
def quad(a, b, c, d, m, uv=((0, 0), (1, 0), (1, 1), (0, 1)), n=1):
    """Corners counter-clockwise from the front; n x n cells so the lightmap islands stay regular."""
    return mesh([a, b, c, d], [(0, 1, 2, 3)], m, list(uv), sm=False)
def sweep(path, r, m, sides=8, glow=False, closed=False, sx=1, sy=1):
    """Tube along points (three coords); sx/sy squash the section."""
    vs, fs, us = [], [], []; n = len(path); up = Vector((0, 1, 0)); run = 0
    for i, p in enumerate(path):
        a = Vector(path[(i - 1) % n] if (i or closed) else path[0]); b = Vector(path[(i + 1) % n] if (i < n - 1 or closed) else path[-1])
        t = (b - a).normalized(); s = t.cross(up); s = s.normalized() if s.length > 1e-4 else Vector((1, 0, 0)); u = s.cross(t)
        if i: run += (Vector(p) - Vector(path[i - 1])).length
        for k in range(sides):
            an = 2 * math.pi * (k + .5) / sides
            q = Vector(p) + s * (math.cos(an) * r * sx) + u * (math.sin(an) * r * sy); vs.append(tuple(q)); us.append((run, k / sides * r * 6))
    for i in range(n if closed else n - 1):
        for k in range(sides):
            j = (i + 1) % n; fs.append((i * sides + k, i * sides + (k + 1) % sides, j * sides + (k + 1) % sides, j * sides + k))
    o = mesh(vs, fs, m, us, glow, sm=sides > 5)
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(o.data); bm.free()
    if not closed: pass
    return o

# ---------- lanes, gutters, cappings, approach (v is flipped: runtime canvases use flipY) ----------
for x in LANES:
    a, b = x - LW / 2, x + LW / 2
    quad((a, 0, 0), (b, 0, 0), (b, 0, -LEN), (a, 0, -LEN), 'lane')
    for s in (-1, 1):
        cx = x + s * (LW / 2 + GW / 2); n = 8; vs = []
        for z in (0, -LEN):
            vs += [(cx + math.cos(math.pi + math.pi * k / n) * GW / 2, math.sin(math.pi + math.pi * k / n) * GW / 2, z) for k in range(n + 1)]
        mesh(vs, [(k, k + 1, n + 2 + k, n + 1 + k) for k in range(n)], 'gutter')
CW = PITCH - LW - 2 * GW
for x in CAPS:
    w = CW if abs(x) < 6 else 0.6
    B(w, 0.13, LEN, x if abs(x) < 6 else math.copysign(HX - .3 - .012, x), -0.03, -LEN / 2, 'dark', .012)
    if abs(x) < 6: B(.09, .012, LEN - 1.6, x, 0.04, -LEN / 2 - .2, 'walnut'); B(0.022, 0.012, LEN - 1.8, x, 0.05, -LEN / 2 - .2, 'neonTeal', glow=True)
r = HX * 2 / LW
quad((-HX, 0, APP), (HX, 0, APP), (HX, 0, 0), (-HX, 0, 0), 'approach', ((0, 1), (r, 1), (r, 0), (0, 0)))
quad((-HX, 0, ZB), (HX, 0, ZB), (HX, 0, APP), (-HX, 0, APP), 'carpet', ((0, 1), (4, 1), (4, 0), (0, 0)))
B(HX * 2, .008, .03, 0, .003, APP, 'brass')

# ---------- side walls: walnut wainscot, a long window with fins, plaster above ----------
WZ0, WZ1, WY0, WY1 = 3.0, -16.4, 1.0, 2.7
for s in (-1, 1):
    X = s * (HX + .1); f = lambda d: s * (HX - d)
    B(.2, WY0 + .6, ZB - ZF, X, (WY0 - .6) / 2, (ZB + ZF) / 2, 'wall')
    B(.2, H - WY1, ZB - ZF, X, (H + WY1) / 2, (ZB + ZF) / 2, 'wall')
    B(.2, WY1 - WY0, ZB - WZ0, X, (WY0 + WY1) / 2, (ZB + WZ0) / 2, 'wall')
    B(.2, WY1 - WY0, WZ1 - ZF, X, (WY0 + WY1) / 2, (WZ1 + ZF) / 2, 'wall')
    z = ZB - .1
    while z > MASK:                                # ribbed wainscot
        B(.035, WY0 - .1, .085, f(.017), WY0 / 2, z, 'walnut', uv=1.4); z -= .14
    B(.12, .05, ZB - MASK, f(.05), WY0, (ZB + MASK) / 2, 'walnut', .012)
    B(.05, .012, ZB - MASK, f(.10), WY0 + .03, (ZB + MASK) / 2, 'brass')
    B(.1, .09, ZB - MASK, f(.04), WY1 + .02, (ZB + MASK) / 2, 'walnut', .012)
    n = 9
    for i in range(n + 1):                         # window fins, leaning like a Googie facade
        z = WZ0 + (WZ1 - WZ0) * i / n
        o = mesh([(f(-.18), WY0, z - .04), (f(-.18), WY0, z + .04), (f(.16), WY0, z + .04), (f(.16), WY0, z - .04),
                  (f(-.18), WY1, z - .04), (f(-.18), WY1, z + .04), (f(.05), WY1, z + .04), (f(.05), WY1, z - .04)],
                 [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], 'walnut', sm=False)
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(o.data); bm.free(); uv_box_project(o, 1)
    sweep([(f(.03), 3.02, ZB - .3), (f(.03), 3.02, MASK + .2)], .02, 'neonPink', 8, True)
    sweep([(f(.03), 3.16, ZB - .3), (f(.03), 3.16, MASK + .2)], .014, 'neonTeal', 8, True)
    B(.05, .26, ZB - MASK - .4, f(.0), 3.09, (ZB + MASK) / 2, 'dark')
    # posters on the solid wall by the lounge: 3 laws, one canvas atlas (u thirds)
    for i, z in enumerate((4.0, 5.35, 6.7)):
        y0, y1, w = 1.2, 2.5, .47; k = i if s > 0 else i
        a, b = (z - w, z + w) if s < 0 else (z + w, z - w)
        B(.03, y1 - y0 + .08, 2 * w + .08, f(.015), (y0 + y1) / 2, z, 'brass', .006)
        x = f(.034)
        # seen from inside the hall the image runs left to right
        quad((x, y0, b), (x, y0, a), (x, y1, a), (x, y1, b), 'poster', ((k / 3, 1), ((k + 1) / 3, 1), ((k + 1) / 3, 0), (k / 3, 0)))

# ---------- ceiling: dark sky behind walnut ribs that dip to the middle; neon arcs ----------
quad((-HX, H, MASK), (HX, H, MASK), (HX, H, ZB), (-HX, H, ZB), 'ceiling', ((0, 0), (3, 0), (3, 6), (0, 6)))
arc = lambda x, lo, hi: lo + (hi - lo) * (1 - math.cos(math.pi * x / HX)) / 2
z = ZB - .35
while z > MASK + .5:
    N = 22; vs, us = [], []
    for i in range(N + 1):
        x = -HX + 2 * HX * i / N; y = arc(x, 3.62, 4.12)
        for dy, dz in ((0, -.03), (0, .03), (.2, .03), (.2, -.03)): vs.append((x, y + dy, z + dz)); us.append((x, dy * 3 + dz))
    fs = [(4 * i + k, 4 * i + (k + 1) % 4, 4 * i + 4 + (k + 1) % 4, 4 * i + 4 + k) for i in range(N) for k in (0, 1, 3)]
    o = mesh(vs, fs, 'walnut', us, sm=False); bm = bmesh.new(); bm.from_mesh(o.data)
    for f_ in bm.faces:                           # outward: away from the rib's own centre line
        c = f_.calc_center_median(); mid = Vector((c.x, -z, arc(c.x, 3.62, 4.12) + .1))
        if (c - mid).dot(f_.normal) < 0: f_.normal_flip()
    bm.to_mesh(o.data); bm.free(); z -= .42
for z, m in ((-1.9, 'neonPink'), (-7.36, 'neonTeal'), (-12.82, 'neonAmber')):
    sweep([(x, arc(x, 3.56, 4.06), z) for x in [-HX + .1 + (2 * HX - .2) * i / 40 for i in range(41)]], .026, m, 8, True)

# ---------- the pin decks ----------
quad((-HX, 1.1, MASK), (HX, 1.1, MASK), (HX, 2.85, MASK), (-HX, 2.85, MASK), 'mural', ((0, 1), (1, 1), (1, 0), (0, 0)))
B(2 * HX, H - 2.85, .1, 0, (H + 2.85) / 2, MASK - .05, 'wall')
B(2 * HX, .1, .2, 0, 2.87, MASK + .06, 'walnut', .015); B(2 * HX, .025, .22, 0, 2.93, MASK + .06, 'brass')
B(2 * HX, .1, .2, 0, 1.08, MASK + .04, 'dark', .015); B(2 * HX, .02, .03, 0, 1.13, MASK + .14, 'brass')
for x in LANES: B(1.3, .03, .09, x, 1.015, MASK + .02, 'deckLamp', glow=True)
for x in CAPS:                                    # kickbacks between the decks
    w = .2 if abs(x) < 6 else .5
    B(w, 1.0, 3.2, x if abs(x) < 6 else math.copysign(HX - .26, x), .52, -19.0 - .1, 'teal', .02)
    if abs(x) < 6: B(.03, .9, .012, x, .52, -17.495, 'brass')
B(2 * HX, .1, 1.9, 0, -.65, -20.3, 'pit')
n = 260                                           # pleated pit curtain
mesh([(-HX + 2 * HX * i / n, y, -20.7 + .035 * math.sin(i * 1.9)) for y in (-.6, 1.3) for i in range(n + 1)],
     [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)], 'curtain')

# ---------- the sign: channel letters ----------
fp = os.path.join(CACHE, 'SecularOne-Regular.ttf')          # SIL OFL
if not os.path.exists(fp): urllib.request.urlretrieve('https://github.com/google/fonts/raw/main/ofl/secularone/SecularOne-Regular.ttf', fp)
font = bpy.data.fonts.load(fp)
def letters(txt, size, x, y, z, m, depth, back=None, grow=0, yaw=0, glow=False):
    cu = bpy.data.curves.new('t', 'FONT'); cu.body = txt[::-1]; cu.font = font; cu.size = size; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'
    cu.extrude = depth; cu.offset = grow; cu.resolution_u = 3
    o = link(bpy.data.objects.new('t', cu)); bpy.context.view_layer.update()
    me = bpy.data.meshes.new_from_object(o); bpy.data.objects.remove(o)
    me.materials.clear(); me.materials.append(M[m]); o = link(bpy.data.objects.new('t', me))
    o.location = V(x, y, z); o.rotation_euler = (math.pi / 2, 0, yaw); smooth(o, 30); return put(o, glow)
letters('נתיבי ניוטון', .98, 0, 3.45, MASK + .10, 'dark', .05, grow=.035)
letters('נתיבי ניוטון', .98, 0, 3.45, MASK + .165, 'sign', .012, glow=True)

# ---------- ball returns ----------
BALLS = ['red', 'blue', 'orange', 'green', 'gold']
for j, x in enumerate((-4.5, 2.7, 4.5)):
    z = 2.5
    B(.5, .42, 1.25, x, .23, z, 'walnut', .06, 3); B(.54, .05, 1.3, x, .46, z, 'cream', .024, 3); B(.44, .05, 1.1, x, .03, z, 'dark')
    B(.5, .36, .42, x, .62, z - .42, 'teal', .13, 5); B(.3, .012, .02, x, .62, z - .20, 'brass')
    for s in (-1, 1): sweep([(x + s * .2, .56, z - .18), (x + s * .2, .56, z + .5), (x + s * .12, .56, z + .6), (x, .56, z + .62)], .016, 'chrome', 8)
    for i in range(4): S(.108, x + (-1) ** i * .092, .6, z - .06 + i * .155, BALLS[(i + j * 2) % 5])

# ---------- lounge ----------
def booth(x, z):
    N = 64
    def ring(prof, m, tuft=0):
        vs, us = [], []
        for i in range(N + 1):
            a = math.pi * i / N; bump = tuft * abs(math.sin(a * 11))
            for k, (r, y) in enumerate(prof):
                rr = r - (bump if 0 < k < len(prof) - 1 else 0); vs.append((x + math.cos(a) * rr, y, z + math.sin(a) * rr * .82)); us.append((a * r * .8, k * .13))
        n = len(prof); o = mesh(vs, [(i * n + k, i * n + k + 1, (i + 1) * n + k + 1, (i + 1) * n + k) for i in range(N) for k in range(n - 1)], m, us)
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); bm.to_mesh(o.data); bm.free()
    ring([(1.42, .1), (.88, .1), (.88, .3)], 'walnut'); ring([(1.36, .3), (.84, .3), (.80, .36), (.82, .44), (.9, .47), (1.3, .46)], 'leather')
    ring([(1.24, .44), (1.22, .5), (1.27, .7), (1.32, .9), (1.38, .96), (1.46, .93), (1.48, .8), (1.48, .1)], 'leather', .045)
    ring([(1.36, .965), (1.42, .985), (1.47, .95)], 'brass')
    L([(0, 0), (.27, 0), (.26, .025), (.07, .07), (.045, .3), (.05, .6), (.14, .69)], x, 0, z - .02, 'chrome')
    L([(0, .69), (.43, .69), (.45, .705), (.45, .725), (.43, .74), (0, .74)], x, 0, z - .02, 'cream'); L([(.445, .697), (.457, .705), (.457, .725), (.445, .733)], x, 0, z - .02, 'brass')
    for dx, dz, m in ((-.17, .06, 'red'), (.14, .13, 'green'), (.08, -.16, 'orange')):
        L([(0, 0), (.032, 0), (.043, .13), (.045, .13), (.0, .125)], x + dx, .74, z + dz, m, 16); sweep([(x + dx, .8, z + dz), (x + dx + .02, .95, z + dz)], .004, 'white', 5)
for x in (-3.9, 0, 3.9): booth(x, 6.05)
# hanging score screens, seen when looking back from the lane
for x in (-3.6, 0, 3.6):
    B(1.52, .88, .09, x, 2.72, 3.2, 'dark', .035, 3); B(1.56, .03, .11, x, 2.25, 3.2, 'brass', .008)
    quad((x + .69, 2.36, 3.15), (x - .69, 2.36, 3.15), (x - .69, 3.08, 3.15), (x + .69, 3.08, 3.15), 'screen', ((0, 1), (1, 1), (1, 0), (0, 0)))
    for s in (-1, 1): B(.025, .75, .025, x + s * .5, 3.5, 3.2, 'chrome')
# pendant lamps over the tables
for x in (-3.9, 3.9):
    L([(.02, .3), (.06, .26), (.1, .16), (.26, .02), (.28, 0), (.255, 0), (.09, .14), (0, .15)], x, 2.02, 6.03, 'brass'); S(.055, x, 2.07, 6.03, 'lampWarm'); ST.pop(); GL.append(bpy.context.scene.collection.objects[-1])
    sweep([(x, 2.32, 6.03), (x, 3.7, 6.03)], .006, 'dark', 5)
# the back wall: shoes, the Newton Cup, house balls
B(2 * HX, H, .2, 0, H / 2, ZB + .1, 'wall')
def shelf(x0, x1, y0, y1, nx, ny, fill):
    w, h = (x1 - x0) / nx, (y1 - y0) / ny
    B(x1 - x0 + .06, y1 - y0 + .06, .02, (x0 + x1) / 2, (y0 + y1) / 2, ZB - .015, 'dark')
    for i in range(nx + 1): B(.03, y1 - y0 + .06, .34, x0 + i * w, (y0 + y1) / 2, ZB - .18, 'walnut')
    for j in range(ny + 1): B(x1 - x0 + .06, .03, .34, (x0 + x1) / 2, y0 + j * h, ZB - .18, 'walnut')
    for i in range(nx):
        for j in range(ny): fill(x0 + (i + .5) * w, y0 + j * h + .015, i, j)
def shoes(x, y, i, j):
    m = ['red', 'blue', 'teal', 'orange'][(i + j) % 4]
    for s in (-1, 1):
        B(.075, .02, .24, x + s * .055, y + .012, ZB - .2, 'cream', .008); B(.07, .06, .23, x + s * .055, y + .05, ZB - .2, m if s > 0 else 'white', .028, 3); B(.066, .05, .1, x + s * .055, y + .09, ZB - .14, m, .02)
shelf(-5.9, -2.2, 1.35, 2.75, 12, 5, lambda x, y, i, j: random.random() < .84 and shoes(x, y, i, j))
shelf(2.2, 5.9, 1.35, 2.75, 12, 4, lambda x, y, i, j: S(.108, x, y + .108, ZB - .19, BALLS[(i * 2 + j * 3) % 5], 16))
B(1.9, 1.75, .06, 0, 2.02, ZB - .03, 'teal', .02); B(1.98, .04, .1, 0, 1.14, ZB - .05, 'brass'); B(1.98, .04, .1, 0, 2.9, ZB - .05, 'brass')
B(.7, .05, .32, 0, 1.4, ZB - .19, 'walnut', .012); B(.34, .12, .24, 0, 1.485, ZB - .19, 'dark', .012)
L([(0, 0), (.1, 0), (.1, .02), (.035, .05), (.025, .13), (.045, .17), (.12, .24), (.165, .36), (.175, .5), (.185, .51), (.17, .51), (.15, .36), (.09, .25), (0, .21)], 0, 1.545, ZB - .19, 'gold', 36)
for s in (-1, 1): sweep([(s * .16, 2.0, ZB - .19), (s * .25, 2.0, ZB - .19), (s * .28, 1.92, ZB - .19), (s * .22, 1.82, ZB - .19), (s * .125, 1.78, ZB - .19)], .012, 'gold', 8)
letters('גביע ניוטון', .3, 0, 2.5, ZB - .08, 'neonAmber', .01, yaw=math.pi, glow=True)
B(HX * 2, .5, .03, 0, .3, ZB - .015, 'walnut')
for i in range(int(2 * HX / .16)): B(.09, WY0 - .1, .035, -HX + .1 + i * .16, WY0 / 2, ZB - .017, 'walnut', uv=1.4)
B(HX * 2, .05, .1, 0, WY0, ZB - .05, 'walnut', .012)

# ---------- light for the bake ----------
def area(x, y, z, sx, sy, watts, col, to):
    l = bpy.data.lights.new('A', 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = sx, sy; l.energy = watts; l.color = lin(col)
    o = link(bpy.data.objects.new('A', l)); o.location = V(x, y, z); o.rotation_euler = (V(*to) - V(x, y, z)).to_track_quat('-Z', 'Y').to_euler(); return o
SKY = {}
for s, w, c in ((-1, 640, '#ffffff'), (1, 640, '#ffffff')):                   # the sky through each side's windows: white, baked apart, tinted at run time
    o = SKY[s] = area(s * (HX + .7), 2.2, (WZ0 + WZ1) / 2, WZ0 - WZ1, 1.7, w, c, (0, .4, (WZ0 + WZ1) / 2)); o.rotation_euler = (math.radians(68), 0, math.radians(90 * s)); 
for s in (-1, 1):                                                               # warm coves washing the ribs
    o = area(s * (HX - .25), 3.3, (ZB + MASK) / 2, ZB - MASK - 1, .12, 230, '#ffb870', (0, 4, 0)); o.rotation_euler = (math.radians(180 - 28), 0, math.radians(90 * s))
for x in LANES: area(x, 1.0, MASK + .02, 1.3, .1, 15, '#fff0dc', (x, 0, -18.4))
for x in LANES: area(x, 3.5, -3.5, .3, 2.5, 17, '#ffdcae', (x, 0, -3.5)); area(x, 3.5, -10, .3, 4, 15, '#ffdcae', (x, 0, -10))
for x in (-4, 0, 4): area(x, 3.5, 1.9, 1.2, .4, 48, '#ffe0b8', (x, 0, 1.8)); area(x, 2.0, 6.03, .4, .4, 26, '#ffd39a', (x, 0, 6.03))
for x in (-4.05, 0, 4.05): area(x, 3.5, 6.6, 2.6, .15, 42, '#ffe2bd', (x, 1.9, ZB))
area(0, 3.3, MASK + 1.6, 12, .2, 110, '#ffcfae', (0, 1.9, MASK))
wd = bpy.data.worlds.new('W'); bpy.context.scene.world = wd; wd.use_nodes = True; wd.node_tree.nodes['Background'].inputs[0].default_value = (.35, .22, .5, 1); wd.node_tree.nodes['Background'].inputs[1].default_value = .14

def tris(objs): return sum(len(p.vertices) - 2 for o in objs for p in o.data.polygons)
print('TRIS static', tris(ST), 'glow', tris(GL))
if A.get('preview'):
    bpy.context.scene.view_settings.view_transform = 'AgX'
    for n_, loc, at, lens in (('start', (0, 1.6, 1.4), (0, 1.75, -8), 19), ('back', (0, 1.7, -2.5), (0, 1.5, 6), 19), ('side', (-4.5, 1.6, 2), (6.6, 1.7, -7), 20)):
        preview_camera(V(*loc), V(*at), lens); render_preview(os.path.join(CACHE, f'hall_{n_}.png'), 640, 360, samples=20)
    sys.exit(0)
hall = join(ST, 'HALL_static'); glow = join(GL, 'HALL_glow')
size, smp = int(A.get('bake', 2048)), int(A.get('samples', 192)); lightmap_uv(hall, margin=0.0012)
import numpy as np
lights = [o for o in bpy.data.objects if o.type == 'LIGHT']
def bake(name, on, n, samples):
    for l in lights: l.hide_render = l not in on
    img = bake_lightmap(hall, n, samples, name); px = np.empty(n * n * 4, dtype=np.float32); img.pixels.foreach_get(px)
    px = px.reshape(n, n, 4)[:, :, :3]; print('LIGHTMAP', name, px.reshape(-1, 3).mean(0), np.percentile(px, 99)); return px
# two maps: the lamps in colour; the daylight as red = left windows, green = right windows (src/world/hall.js adds them up)
# --only daylight: keep the lamp map of the last run (the same script gives the same UVs)
if A.get('only') != 'daylight': np.save(os.path.join(CACHE, 'lightmap.npy'), bake('lamps', [l for l in lights if l not in SKY.values()], size, smp).astype(np.float16))
wd.node_tree.nodes['Background'].inputs[1].default_value = 0
# the neon belongs to the lamps: dark while the daylight is baked, or it would be counted three times
neon = [(i, i.default_value) for m in bpy.data.materials if m.use_nodes for nd in m.node_tree.nodes for i in nd.inputs if (i.name == 'Emission Strength' or (nd.type == 'EMISSION' and i.name == 'Strength')) and not i.is_linked]
for i, _ in neon: i.default_value = 0
left, right = (bake(f'sky{k}', [SKY[k]], size, smp // 3).mean(2) for k in (-1, 1))
np.save(os.path.join(CACHE, 'daylight.npy'), np.dstack([left, right, np.zeros_like(left)]).astype(np.float16))
for i, v in neon: i.default_value = v
export_glb(os.path.join(CACHE, 'hall_raw.glb'), [hall, glow])
print('DONE')
