"""Correct the Maya-sized model to the site photos, and add what it lacked.
Usage: blender -b --factory-startup --python c5_site.py -- <in.blend> <out.blend>
<in.blend> is the 14 Dec backup "... before photo correction": always start from it, never from this
script's own output. A tape measurement later: change the number in SITE, run again.
Metres, upper floor z = 0. x runs from the patio (west) to the window wall (east), y to the north."""
import bpy, bmesh, sys, math
from mathutils import Vector, Matrix

SRC, OUT = sys.argv[sys.argv.index('--') + 1:][:2]

# ---------------------------------------------------------------- dimensions
# Solved from 14 photos together, 14 Dec 2026. Scale: the table's listed size, brick courses (85 mm) and
# the window widths UV measured agree to about 3 %. "Maya" = kept as UV measured it.
SITE = dict(
	ground=-3.00,			# ground floor below the upper floor (Maya -2.57)
	slab=-0.27,				# underside of the gallery slab
	east=12.40,				# window wall (Maya 11.64)
	west_under=4.65,		# back wall under the gallery (Maya 4.47)
	gallery=7.55,			# gallery edge: Maya
	north=4.96, south=-4.96,	# side walls: Maya
	col=(-0.31, 0.15),		# column, south and north faces (Maya -0.50, -0.05)
	win_n1=(8.06, 9.36), win_n2=(10.44, 11.74),		# north windows, x
	win_n=(-2.12, 1.24),							# their sill and head
	win_e=((-2.10, -0.85), (0.68, 1.96), (3.03, 4.31)),	# east windows, y
	win_es=(-1.19, 1.24),
	glaze_n=(2.70, 4.65),	# the tall north window upstairs, x
	bars=(2.06, 2.46, 2.85, 3.23),	# the black frames' cross bars
	platform=0.23,			# raised room beside the stairs (Maya 0.10)
	ceiling=((2.2, 4.40), (7.10, 2.54), (7.70, 2.54), (12.40, 1.97)),	# x, height
	patio_roof=0.50,		# how far the slats move up
	stair=dict(y=(-2.15, -1.05), top=8.20, going=0.28, upper=12, lower=5),
	entrance=-5.20,			# entrance floor, from the video only
	door_x=-2.10,			# entrance glazing
	well=(-4.96, -1.72),	# the entrance stairwell, y
)
# Pool tables: Rasson Ironman 7 ft, listed 2.12 x 1.21 x 0.80, playing area 1.83 x 0.91.
# centre x, y, floor, turn in degrees (0 = long side east-west), where they stood on 14 Dec 2026
TABLES = [(6.04, 3.69, 0, -2), (6.05, 1.79, 0, -2), (4.34, -2.60, 0, 4), (11.08, 2.65, 'ground', 91)]

S = SITE
G = S['ground']
bpy.ops.wm.open_mainfile(filepath=SRC)
scene = bpy.context.scene
root = scene.collection
ob = bpy.data.objects


def lerp_map(pairs):
	pairs = sorted(pairs)
	def f(v):
		if v <= pairs[0][0]: return v + pairs[0][1] - pairs[0][0]
		for (a, A), (b, B) in zip(pairs, pairs[1:]):
			if v <= b: return A + (B - A) * (v - a) / (b - a)
		return v + pairs[-1][1] - pairs[-1][0]
	return f


ceil = lerp_map(S['ceiling'])


def warp(name, fn):
	"""Move every corner of an object in place: fn(x, y, z) -> x, y, z in world metres."""
	o = ob[name]
	if o.data.users > 1: o.data = o.data.copy()
	M, I = o.matrix_world.copy(), o.matrix_world.inverted()
	for v in o.data.vertices:
		v.co = I @ Vector(fn(*(M @ v.co)))
	o.data.update()


# ---------------------------------------------------------------- 1. the double-height room
n1, n2 = S['win_n1'], S['win_n2']
e43, e44, e45 = S['win_e']
X = lerp_map([(4.47, S['west_under']), (7.31, 7.31), (7.55, S['gallery']), (7.97, n1[0]), (9.25, n1[1]), (9.70, n2[0]),
	(10.97, n2[1]), (11.64, S['east']), (11.72, S['east'] + .08)])
Y = lerp_map([(-2.25, -2.25), (-2.22, e43[0]), (-.95, e43[1]), (-.50, S['col'][0]), (-.05, S['col'][1]), (.40, e44[0]),
	(1.67, e44[1]), (3.02, e45[0]), (4.30, e45[1]), (4.96, S['north'])])
ZW = [(-2.57, G), (-1.30, S['win_n'][0]), (-.81, S['win_es'][0]), (-.25, S['slab']), (0, 0), (1.62, S['win_n'][1]), (2.07, 1.65)]
Z = lerp_map(ZW)


def top(x, z): return ceil(x) if z > 2.37 else Z(z)


# the wall under the gallery stops where the entrance stairwell begins: drop its southern faces
me = ob['polySurface46'].data
bm = bmesh.new(); bm.from_mesh(me); M = ob['polySurface46'].matrix_world
bmesh.ops.delete(bm, geom=[f for f in bm.faces if all((M @ v.co).x < 4.6 for v in f.verts)
	and (M @ f.calc_center_median()).y < -2.3], context='FACES')
bm.to_mesh(me); bm.free()


def room(x, y, z):
	ny = Y(y)
	if x < 4.6 and -2.3 < y < -1: ny = S['well'][1] + (y + 2.25) * .02 if y < -2 else Y(y)
	return X(x), ny, top(X(x), z)


warp('polySurface46', room)
warp('polySurface24', lambda x, y, z: (x, Y(y), 2.54 if z > 2.37 else Z(z)))
for n, (lo, hi) in {'polySurface43': S['win_es'], 'polySurface44': S['win_es'], 'polySurface45': S['win_es'],
		'polySurface47': S['win_n'], 'polySurface48': S['win_n']}.items():
	zz = lerp_map([(-.81 if n < 'polySurface46' else -1.30, lo), (1.62, hi)])
	warp(n, lambda x, y, z: (X(x), Y(y), zz(z)))
warp('pPlane2', lambda x, y, z: (X(x), y, ceil(X(x)) if z > 2.37 else G if z < -2 else S['platform'] if z > .05 else z))
warp('polySurface2', lambda x, y, z: (x, y, S['slab'] if z < -.1 else z))

# ---------------------------------------------------------------- 2. upstairs: ceiling line, window bars, patio roof
for n in ('polySurface23', 'polySurface62'):
	me, M = ob[n].data, ob[n].matrix_world
	bm = bmesh.new(); bm.from_mesh(me)
	bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5,
		plane_co=M.inverted() @ Vector((S['ceiling'][2][0], 0, 0)), plane_no=M.to_3x3().inverted() @ Vector((1, 0, 0)))
	bm.to_mesh(me); bm.free()
	xs = lerp_map([(2.37, 2.37), (4.47, S['glaze_n'][1]), (6.43, S['ceiling'][1][0]), (7.47, 7.47), (S['ceiling'][2][0], S['ceiling'][2][0]), (11.56, S['east'] - .08)])
	warp(n, lambda x, y, z: (xs(x), y, ceil(max(xs(x), 2.2)) if z > 2.05 else z))
warp('polySurface20', lambda x, y, z: (S['glaze_n'][0] if x > 2.7 else x, y, ceil(max(x, 2.2)) if z > 4 else z))
warp('polySurface6', lambda x, y, z: (x, y, S['ceiling'][0][1] if z > 4.2 else z))
b = S['bars']
bars = lerp_map([(0, 0), (.02, .02)] + [p for m, t in zip((1.68, 2.0, 2.28, 2.58), b) for p in ((m - .02, t - .02), (m + .02, t + .02))] + [(3.98, 3.98), (4, 4)])
for n in ('polySurface8', 'polySurface52', 'polySurface21', 'polySurface54'): warp(n, lambda x, y, z: (x, y, bars(z)))
leaf = lerp_map([(0, 0), (.05, .05), (1.95, b[1] - .05), (2, b[1])])
for n in (49, 53, 58, 9, 51, 56, 57, 60): warp(f'polySurface{n}', lambda x, y, z: (x, y, leaf(z)))
for n in ('pCube1_1M_Ref5', 'pCube1_1M_Ref6'): warp(n, lambda x, y, z: (x, y, z + S['patio_roof']))

# ---------------------------------------------------------------- helpers for new parts
def mat(name, rgb, alpha=1.0):
	m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
	m.diffuse_color = (*rgb, alpha)
	m.use_nodes = True
	p = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
	if p: p.inputs['Base Color'].default_value = (*rgb, 1); p.inputs['Alpha'].default_value = alpha
	return m


STEEL = mat('Steel dark', (.055, .065, .075)); FRAME = mat('Frame black', (.02, .022, .025)); CEIL = mat('Ceiling', (.80, .79, .76))
WOOD = mat('Timber', (.50, .27, .10)); BLACK = mat('Panel black', (.03, .03, .035)); WHITE = bpy.data.materials['Wall white']
UNIT = mat('White plastic', (.85, .85, .85)); BRASS = mat('Brass', (.55, .36, .10)); AMBER = mat('Amber glass', (.80, .48, .16), .55)
CLOTH = mat('Cloth green', (.02, .33, .10)); CAB = mat('Table graphite', (.045, .045, .05)); GLASS = bpy.data.materials['Glass']
TILE = mat('Floor tile', (.62, .58, .52)); BRICK = mat('Brick', (.50, .20, .11)); RED = mat('Safety red', (.55, .02, .02))


def coll(name, parent, hidden=False):
	c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
	if c.name not in [k.name for k in parent.children]: parent.children.link(c)
	return c


class Part:
	"""Collects boxes, beams and spheres into one object."""
	def __init__(s): s.bm = bmesh.new(); s.mats = []
	def _m(s, faces, m):
		if m not in s.mats: s.mats.append(m)
		for f in faces: f.material_index = s.mats.index(m)
	def box(s, a, b, m):
		lo, hi = [min(p) for p in zip(a, b)], [max(p) for p in zip(a, b)]
		r = bmesh.ops.create_cube(s.bm, size=1, matrix=Matrix.Translation([(i + j) / 2 for i, j in zip(lo, hi)]) @ Matrix.Diagonal([max(j - i, .001) for i, j in zip(lo, hi)] + [1]))
		s._m({f for v in r['verts'] for f in v.link_faces}, m); return s
	def beam(s, p, q, w, h, m):
		p, q = Vector(p), Vector(q); d = q - p
		ref = Vector((0, 0, 1)) if abs(d.normalized().z) < .99 else Vector((1, 0, 0))
		side = d.cross(ref).normalized(); up = side.cross(d).normalized()
		R = Matrix((d.normalized(), side, up)).transposed().to_4x4(); R.translation = (p + q) / 2
		r = bmesh.ops.create_cube(s.bm, size=1, matrix=R @ Matrix.Diagonal((d.length, w, h, 1)))
		s._m({f for v in r['verts'] for f in v.link_faces}, m); return s
	def ball(s, c, r, m):
		k = bmesh.ops.create_uvsphere(s.bm, u_segments=20, v_segments=12, radius=r, matrix=Matrix.Translation(c))
		fs = {f for v in k['verts'] for f in v.link_faces}
		for f in fs: f.smooth = True
		s._m(fs, m); return s
	def disc(s, c, r, h, m, axis='Z'):
		R = Matrix.Rotation(math.pi / 2, 4, 'X') if axis == 'Y' else Matrix()
		k = bmesh.ops.create_cone(s.bm, cap_ends=True, segments=28, radius1=r, radius2=r, depth=h, matrix=Matrix.Translation(c) @ R)
		s._m({f for v in k['verts'] for f in v.link_faces}, m); return s
	def poly(s, pts, m): s._m([s.bm.faces.new([s.bm.verts.new(p) for p in pts])], m); return s
	def mesh(s, name):
		me = bpy.data.meshes.new(name); s.bm.to_mesh(me); s.bm.free()
		for m in s.mats: me.materials.append(m)
		return me
	def put(s, name, c, note=None):
		o = bpy.data.objects.new(name, s.mesh(name)); c.objects.link(o)
		if note: o['note'] = note
		return o


def railing(part, pts, height=1.0, wires=4, posts=True, base=0.0):
	"""Handrail, posts and wires along a line of floor points."""
	pts = [Vector(p) for p in pts]; up = Vector((0, 0, 1))
	for p, q in zip(pts, pts[1:]):
		part.beam(p + up * height, q + up * height, .05, .05, STEEL)
		for k in range(1, wires + 1): part.beam(p + up * height * k / (wires + 1), q + up * height * k / (wires + 1), .012, .012, STEEL)
	if posts:
		for p in pts: part.beam(p + up * base, p + up * height, .05, .05, STEEL)


building, fit = bpy.data.collections['Building'], bpy.data.collections['Fit-out']
stairs, railc = bpy.data.collections['Stairs'], bpy.data.collections['Railings']
ceilings, fixtures = coll('Ceilings', building), coll('Fixtures', building)
entrance = coll('Entrance level (from video, approximate)', building)

# the black frames, the floors
for n in ('polySurface8', 'polySurface52', 'polySurface49', 'polySurface53', 'polySurface58', 'polySurface9'):
	me = ob[n].data; me.materials.clear(); me.materials.append(FRAME)
for n in ('polySurface12', 'polySurface2'):
	me = ob[n].data; me.materials.clear(); me.materials.append(TILE)
	if n == 'polySurface2': me.materials.append(WHITE); [setattr(p, 'material_index', 0 if p.normal.z > .9 else 1) for p in me.polygons]
me = ob['polySurface46'].data; me.materials.append(TILE); k = len(me.materials) - 1
for p in me.polygons:
	if all(abs((ob['polySurface46'].matrix_world @ me.vertices[i].co).z - G) < .02 for i in p.vertices): p.material_index = k
me = ob['pCube1_1M_Ref1'].data; me.materials.clear(); me.materials.append(BRICK)

# the tall north window, rebuilt: its bars follow the same heights as the west ones, cut by the ceiling
for n in ('polySurface17', 'polySurface18'): bpy.data.objects.remove(ob[n], do_unlink=True)
a, c = S['glaze_n']; yn = S['north'] + .04
pt = Part(); mid = (a + c) / 2; hd = lambda x: ceil(x) - .03
for x in (a + .025, mid, c - .025): pt.beam((x, yn, 0), (x, yn, hd(x)), .05, .05, FRAME)
pt.beam((a, yn, hd(a)), (c, yn, hd(c)), .05, .05, FRAME); pt.beam((a, yn, .025), (c, yn, .025), .05, .05, FRAME)
for z in (*b, 3.62, 4.0):
	if z < hd(a): pt.beam((a, yn, z), (min(c, next((a + (c - a) * t / 200 for t in range(201) if hd(a + (c - a) * t / 200) < z), c)), yn, z), .05, .05, FRAME)
pt.put('north_window_frame', bpy.data.collections['Windows and glass'])
Part().poly([(a, yn, 0), (c, yn, 0), (c, yn, hd(c)), (a, yn, hd(a))], GLASS).put('north_window_glass', bpy.data.collections['Windows and glass'])

# ---------------------------------------------------------------- 3. ceilings (their own collection: hide it to look in from above)
prof = [(2.2, S['ceiling'][0][1]), *S['ceiling'][1:]]
for (x0, z0), (x1, z1), n in zip(prof, prof[1:], ('ceiling_slope', 'ceiling_strip', 'ceiling_east')):
	Part().poly([(x0, S['south'], z0), (x0, S['north'], z0), (x1, S['north'], z1), (x1, S['south'], z1)], CEIL).put(n, ceilings)

# ---------------------------------------------------------------- 4. the steel stairs
for o in list(stairs.objects) + [ob['polySurface25']]: bpy.data.objects.remove(o, do_unlink=True)
st = S['stair']; y0, y1 = st['y']; g = st['going']; nU, nL = st['upper'], st['lower']; rise = -G / (nU + nL)
xl = st['top'] + (nU - 1) * g; zl = -nU * rise; w = y1 - y0; T = .035
pt = Part()
pt.box((S['gallery'], y0, -T), (st['top'], y1, 0), STEEL)
for k in range(1, nU): pt.box((st['top'] + (k - 1) * g, y0 + .04, -k * rise - T), (st['top'] + k * g + .02, y1 - .04, -k * rise), STEEL)
pt.box((xl, y0, zl - T), (S['east'], y1, zl), STEEL)
for k in range(1, nL): pt.box((xl + .04, y1 + (k - 1) * g, zl - k * rise - T), (S['east'] - .04, y1 + k * g + .02, zl - k * rise), STEEL)
for y in (y0 + .02, y1 - .02): pt.beam((st['top'] - .1, y, -.04), (xl + .05, y, zl - .04), .04, .20, STEEL)
for x in (xl + .02, S['east'] - .02): pt.beam((x, y1 - .05, zl - .04), (x, y1 + (nL - 1) * g, G + .10), .04, .20, STEEL)
pt.put('stairs_steel', stairs)
pt = Part()
railing(pt, [(7.60, S['col'][0] - .03, 0), (7.60, y1, 0), (st['top'], y1, 0), (xl, y1, zl)])
railing(pt, [(xl, y1, zl), (xl, y1 + (nL - 1) * g, G + rise * .3)])
pt.beam((11.28 - 1.5, y1, zl + (xl - 9.78) / g * rise), (9.78, y1, zl + (xl - 9.78) / g * rise + 1), .05, .05, STEEL)
pt.put('railing_stairs', railc)

# ---------------------------------------------------------------- 5. fixtures seen in the photos
Part().box((S['east'] - .22, -.70, -.34), (S['east'] - .01, .53, -.02), UNIT).put('aircon_window_wall', fixtures)
Part().box((4.40, S['south'] + .01, 2.75), (5.60, S['south'] + .24, 3.07), UNIT).put('aircon_south_wall', fixtures)
Part().disc((5.70, S['south'] + .10, 1.54), .27, .16, RED, 'Y').put('fire_hose_reel', fixtures)
Part().box((6.37, S['south'] + .01, 0), (7.12, S['south'] + .45, .82), WOOD).box((6.34, S['south'] + .01, .82), (7.15, S['south'] + .48, .88), UNIT).put('basin_cabinet', fixtures)
lx, ly = 9.80, 2.30; lz = ceil(lx); pt = Part()
pt.beam((lx, ly, lz), (lx, ly, 1.15), .02, .02, STEEL)
path = [(lx, ly, 1.15), (lx + .05, ly - .10, .80), (lx - .12, ly + .05, .20), (lx + .05, ly - .10, -.10), (lx, ly + .02, -.55), (lx - .10, ly + .10, -.95)]
for p, q in zip(path, path[1:]): pt.beam(p, q, .02, .02, BRASS)
for (p, d) in ((0, (.05, .34, .02)), (1, (-.05, -.34, .05)), (2, (.05, .36, -.08)), (3, (.0, -.36, .05)), (4, (.12, -.22, -.18)), (4, (-.05, .36, -.12)), (5, (.16, -.16, -.14)), (5, (-.14, .16, -.14))):
	q = Vector(path[p]) + Vector(d); pt.beam(path[p], q, .015, .015, BRASS); pt.ball(q, .11, AMBER)
pt.put('hanging_light', fixtures)
Part().box((4.65, .62, -.58), (6.95, 3.83, -.45), WHITE).box((4.65, .82, -.45), (6.55, 3.63, S['slab']), WHITE).put('ceiling_panel_under_gallery', fixtures)

# the built-in shelving under the gallery, against the north wall
pt = Part(); yb = S['north'] - .01; y = yb - .37; zt = -.30; xw = S['west_under']
for x in (xw + .03, 5.68, 6.40, 7.35): pt.box((x - .02, y, G), (x + .02, yb, zt), BLACK)
pt.box((5.68, y, G), (6.40, yb, zt), BLACK).box((xw, y, zt - .12), (7.37, yb, zt), BLACK)
for x0, x1 in ((xw + .05, 5.66), (6.42, 7.33)):
	pt.box((x0, y, G), (x1, yb, G + .68), WOOD)
	for k in range(1, 4): pt.box((x0, y + .05, G + .68 + k * .43), (x1, yb, G + .70 + k * .43), UNIT)
pt.put('shelving_under_gallery', bpy.data.collections['Furniture'])

# patio railings: west front either side of the brick wall, and the north side
pt = Part()
railing(pt, [(-2.20, 1.55, 0), (-2.20, 3.2, 0), (-2.20, 4.90, 0)], .95); railing(pt, [(-2.20, -4.90, 0), (-2.20, -3.3, 0), (-2.20, -1.75, 0)], .95)
railing(pt, [(-2.20, 4.90, 0), (-.60, 4.90, 0), (.95, 4.90, 0)], .95); pt.put('railing_patio', railc)
Part().box((.95, 4.85, 0), (1.96, 5.07, 1.10), BRICK).put('patio_wall_north', bpy.data.collections['Shell'], 'length approximate')

# ---------------------------------------------------------------- 6. the entrance level (video only)
E = S['entrance']; ws, wn = S['well']; dx = S['door_x']; note = 'from the 10 Nov video only: approximate'
pt = Part(); wl = S['slab']
pt.poly([(dx, ws, E), (xw, ws, E), (xw, wn, E), (dx, wn, E)], TILE)
pt.put('entrance_floor', entrance, note)
pt = Part()
for q in (ws, wn): pt.poly([(dx, q, E), (xw, q, E), (xw, q, wl), (dx, q, wl)], WHITE)
pt.poly([(xw, ws, E), (xw, wn, E), (xw, wn, G), (xw, ws, G)], WHITE)
pt.box((dx - .1, ws, -1.30), (dx, wn, wl), WHITE); pt.put('entrance_walls', entrance, note)
Part().poly([(dx, ws, wl), (xw, ws, wl), (xw, wn, wl), (dx, wn, wl)], CEIL).put('entrance_ceiling', ceilings, note)
n = 13; r = (G - E) / n; px = xw - 1.20; py = -3.00; zl = G - 4 * r; yl = py - 3 * .28; pt = Part()
pt.box((px, py, G - T), (xw, wn, G), STEEL)
for k in range(1, 4): pt.box((px, py - k * .28, G - k * r - T), (xw, py - (k - 1) * .28, G - k * r), STEEL)
pt.box((px, ws, zl - T), (xw, yl, zl), STEEL)
for k in range(1, 9): pt.box((px - k * .28, ws + .05, zl - k * r - T), (px - (k - 1) * .28, yl - .05, zl - k * r), STEEL)
pt.beam((px, yl, zl - .05), (px - 8 * .28, yl, E + .1), .04, .2, STEEL); pt.beam((px, ws + .03, zl - .05), (px - 8 * .28, ws + .03, E + .1), .04, .2, STEEL)
pt.beam((px, py, G - .05), (px, yl, zl - .05), .04, .2, STEEL); pt.put('entrance_stairs', entrance, note)
pt = Part(); railing(pt, [(px, wn - .05, G), (px, py, G), (px, yl, zl)]); railing(pt, [(px, yl, zl), (px - 8 * .28, yl, E + r * .3)])
railing(pt, [(xw, py, G), (xw, yl, zl)]); pt.put('railing_entrance', railc, note)
pt = Part(); ym = -3.42
for q in (ws + .03, (ws + ym) / 2, ym, wn - .03): pt.beam((dx, q, E), (dx, q, -3.05), .06, .06, FRAME)
for q in (ws + .03, (ws + wn) / 2, wn - .03): pt.beam((dx, q, -2.75), (dx, q, -1.30), .06, .06, FRAME)
pt.box((dx - .04, ws, -3.05), (dx + .04, wn, -2.75), FRAME)
for z in (E + .03, -2.55, -1.33): pt.beam((dx, ws, z), (dx, wn, z), .06, .06, FRAME)
pt.put('entrance_glazing_frame', entrance, note)
Part().poly([(dx, ws, E), (dx, wn, E), (dx, wn, -1.30), (dx, ws, -1.30)], GLASS).put('entrance_glass', entrance, note)
# what stands at the head of those stairs: the open shelves and the kitchen counter
pt = Part()
for q in (ws + .05, (ws + py) / 2 - .05, py - .10): pt.beam((xw + .10, q, G), (xw + .10, q, G + 2.45), .05, .05, BLACK)
pt.box((xw, ws + .02, G), (xw + .25, py - .07, G + .16), BLACK); pt.beam((xw + .10, ws + .05, G + 2.45), (xw + .10, py - .10, G + 2.45), .05, .05, BLACK)
for k in range(5): pt.box((xw, ws + .05, G + .55 + k * .38), (xw + .24, py - .10, G + .58 + k * .38), WOOD)
pt.put('open_shelves', entrance, note)
Part().box((xw + .35, -4.15, G), (xw + 1.95, -3.55, G + .90), WOOD).box((xw + .30, -4.20, G + .90), (xw + 2.0, -3.50, G + .95), BLACK).put('kitchen_counter', entrance, note)

# ---------------------------------------------------------------- 7. the pool tables
L, W, H, PL, PW = 2.12, 1.21, .80, 1.83, .91; pt = Part(); lx, ly = .15, .14
for sx in (-1, 1):
	for sy in (-1, 1):
		X0, Y0 = sx * (L / 2 - .02), sy * (W / 2 - .02)
		pt.box((X0, Y0, .03), (X0 - sx * lx, Y0 - sy * ly, H - .05), CAB).box((X0 + sx * .004, Y0 + sy * .004, 0), (X0 - sx * (lx + .004), Y0 - sy * (ly + .004), .03), mat('Table foot', (.22, .23, .25)))
	pt.box((sx * (L / 2 - .03), -(W / 2 - .15), .47), (sx * (L / 2 - .07), W / 2 - .15, H - .05), CAB)
	pt.box((sx * L / 2, -W / 2, H - .05), (sx * PL / 2, W / 2, H), CAB)
for sy in (-1, 1):
	pt.box((-(L / 2 - .16), sy * (W / 2 - .03), .47), (L / 2 - .16, sy * (W / 2 - .07), H - .05), CAB)
	pt.box((-PL / 2, sy * W / 2, H - .05), (PL / 2, sy * PW / 2, H), CAB)
pt.box((-PL / 2, -PW / 2, H - .08), (PL / 2, PW / 2, H - .035), CLOTH)
for sx in (-1, 0, 1):
	for sy in (-1, 1): pt.disc((sx * PL / 2, sy * (PW / 2 + (.02 if not sx else 0)), H - .015), .048, .036, BLACK)
me = pt.mesh('rasson_ironman_7ft')
for i, (x, y, f, deg) in enumerate(TABLES, 1):
	o = bpy.data.objects.new(f'pool_table_{i}', me); bpy.data.collections['Pool tables'].objects.link(o)
	o.location = (x, y, G if f == 'ground' else f); o.rotation_euler.z = math.radians(deg)

# ---------------------------------------------------------------- level marks, tidy, save
for o in list(building.objects):
	if o.name.startswith('LEVEL ground'): o.name = f'LEVEL ground floor {G:.2f}'; o.location.z = G
e = bpy.data.objects.new(f'LEVEL entrance floor {E:.2f}', None); e.empty_display_size = .5; e.location = (0, -3.3, E); building.objects.link(e)
bpy.ops.outliner.orphans_purge(do_local_ids=True, do_recursive=True)
bpy.ops.wm.save_as_mainfile(filepath=OUT, compress=True)
print('[Club model] saved', OUT, len(bpy.data.objects), 'objects')
