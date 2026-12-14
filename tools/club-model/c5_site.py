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
	pergola=(2.09, 2.28, 2.45, -2.42),	# the patio's slatted roof: under the front beam, under the rafters, under the slats; its front edge, x
	post=(-2.10, 4.97),		# the patio's corner posts: x, y (the south one mirrors it)
	stair=dict(y=(-2.15, -1.05), top=8.20, going=0.28, upper=12, lower=5),
	entrance=-6.20,			# entrance floor = the pavement, from the street photos
	door_x=-2.10,			# entrance glazing
	well=(-4.96, -1.72),	# the entrance stairwell, y
	# the outside, from the agent's street photos (brick courses 85 mm there too)
	out=dict(north=5.21, east=12.63, west=-2.26),	# outer faces of the brick
	band=(-1.55, .012),		# the dark panel band between the storeys, up to the patio's tiles
	shop=(-6.03, -3.60, -3.17, -2.81, -2.18, -1.55),	# shopfront glazing: sill, bars, head
	low_n=(-6.03, -3.09),	# the lower windows on the lane: sill and head
	pier_n=.65,				# west edge of the brick pier on the lane
	pier_w=(-1.76, 1.57),	# the brick pier on the front, y
	street=-6.60, walk=-4.35,	# parking level, edge of the walkway
	# kitchen and toilets under the raised room, from the video
	kit=9.25, lobby=10.35, ceil_low=-.27,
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
	ny = Y(y) if y > -5 else S['south']	# the floor stops at the south wall
	if x < 4.6 and -2.3 < y < -1: ny = S['well'][1] + (y + 2.25) * .02 if y < -2 else Y(y)
	return X(x), ny, top(X(x), z)


warp('polySurface46', room)
bpy.data.objects.remove(ob['polySurface24'], do_unlink=True)	# the column: a plain box, further down
for n in (43, 44, 45, 47, 48): bpy.data.objects.remove(ob[f'polySurface{n}'], do_unlink=True)	# the steel windows: rebuilt further down
warp('pPlane2', lambda x, y, z: (X(x), y, ceil(X(x)) if z > 2.37 else G if z < -2 else S['platform'] if z > .05 else z))
warp('polySurface2', lambda x, y, z: (x, y, S['slab'] if z < -.1 else z))

# ---------------------------------------------------------------- 2. upstairs: ceiling line, window bars, patio roof
bpy.data.objects.remove(ob['polySurface62'], do_unlink=True)	# an exact copy of 23, left over from Maya
for n in ('polySurface23',):
	me, M = ob[n].data, ob[n].matrix_world
	bm = bmesh.new(); bm.from_mesh(me)
	bmesh.ops.delete(bm, geom=[f for f in bm.faces if (M @ f.calc_center_median()).x < 2], context='FACES')	# the patio's side: brick, further down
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
for n in ('pCube1_1M_Ref5', 'pCube1_1M_Ref6'): bpy.data.objects.remove(ob[n], do_unlink=True)	# the patio roof: rebuilt with the outside
warp('pPlane1', lambda x, y, z: (max(x, -2.20), y, z))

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
CHAR = mat('Charcoal paint', (.035, .037, .042)); GRAN = mat('Granite black', (.012, .012, .014)); BTILE = mat('Black tile', (.015, .015, .018))
GTILE = mat('Grey wall tile', (.36, .33, .29)); PINE = mat('Pine', (.62, .38, .17)); CLAD = mat('Timber cladding', (.36, .19, .08)); MIRROR = mat('Mirror', (.75, .78, .80))
CONC = mat('Concrete', (.42, .37, .30)); DARK = mat('Dark panel', (.045, .045, .055)); PAVE = mat('Paving', (.34, .15, .10)); ROAD = mat('Parking paving', (.30, .20, .15))
TERRA = mat('Terracotta tile', (.55, .26, .16)); SHEET = mat('Roof sheet', (.30, .28, .25)); SLAT = mat('Patio slats', (.72, .66, .52)); LINE = mat('Road paint', (.8, .8, .78)); CHROME = mat('Chrome', (.7, .7, .7))
TILE = mat('Floor tile', (.62, .58, .52)); BRICK = mat('Brick', (.50, .20, .11)); RED = mat('Safety red', (.55, .02, .02)); WSTEEL = mat('Window steel', (.28, .28, .26))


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
	def beam(s, p, q, w, h, m, roll=0):
		p, q = Vector(p), Vector(q); d = q - p
		ref = Vector((0, 0, 1)) if abs(d.normalized().z) < .99 else Vector((1, 0, 0))
		side = d.cross(ref).normalized(); up = side.cross(d).normalized()
		if roll: side, up = side * math.cos(roll) + up * math.sin(roll), up * math.cos(roll) - side * math.sin(roll)
		R = Matrix((d.normalized(), side, up)).transposed().to_4x4(); R.translation = (p + q) / 2
		r = bmesh.ops.create_cube(s.bm, size=1, matrix=R @ Matrix.Diagonal((d.length, w, h, 1)))
		s._m({f for v in r['verts'] for f in v.link_faces}, m); return s
	def ball(s, c, r, m):
		k = bmesh.ops.create_uvsphere(s.bm, u_segments=20, v_segments=12, radius=r, matrix=Matrix.Translation(c))
		fs = {f for v in k['verts'] for f in v.link_faces}
		for f in fs: f.smooth = True
		s._m(fs, m); return s
	def disc(s, c, r, h, m, axis='Z'):
		R = Matrix.Rotation(math.pi / 2, 4, 'X') if axis == 'Y' else Matrix.Rotation(math.pi / 2, 4, 'Y') if axis == 'X' else Matrix()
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
		e = (q - p).normalized() * .025; part.beam(p + up * height - e, q + up * height + e, .05, .05, STEEL)
		for k in range(1, wires + 1): part.beam(p + up * height * k / (wires + 1), q + up * height * k / (wires + 1), .012, .012, STEEL)
	if posts:
		for p in pts: part.beam(p + up * base, p + up * height, .05, .05, STEEL)


building, fit = bpy.data.collections['Building'], bpy.data.collections['Fit-out']
stairs, railc = bpy.data.collections['Stairs'], bpy.data.collections['Railings']
ceilings, fixtures = coll('Ceilings', building), coll('Fixtures', building)
entrance = coll('Entrance level (approximate)', building)

# the black frames, the floors
for n in ('polySurface8', 'polySurface52', 'polySurface49', 'polySurface53', 'polySurface58', 'polySurface9'):
	me = ob[n].data; me.materials.clear(); me.materials.append(FRAME)
for n in ('polySurface12', 'polySurface2'):
	me = ob[n].data; me.materials.clear(); me.materials.append(TILE)
	if n == 'polySurface2': me.materials.append(WHITE); [setattr(p, 'material_index', 0 if p.normal.z > .9 else 1) for p in me.polygons]
for n, m in (('pPlane1', TERRA),):
	me = ob[n].data; me.materials.clear(); me.materials.append(m)
me = ob['pPlane2'].data; me.materials.append(TILE)
for p in me.polygons:
	if abs(p.normal.z) > .9 and (ob['pPlane2'].matrix_world @ p.center).z < 1: p.material_index = 1
# the walls: one colour, and the faces that only marked out beams and pillars joined back together
o = ob['polySurface46']; me = o.data
red = [i for i, m in enumerate(me.materials) if m.name == 'Structure red'][0]
for p in me.polygons:
	if p.material_index == red: p.material_index = 0
me.materials.pop(index=red)
me.materials.append(TILE); k = len(me.materials) - 1
for p in me.polygons:
	if all(abs((ob['polySurface46'].matrix_world @ me.vertices[i].co).z - G) < .02 for i in p.vertices): p.material_index = k
bm = bmesh.new(); bm.from_mesh(me)
bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.002)
bmesh.ops.dissolve_limit(bm, angle_limit=.01, verts=bm.verts[:], edges=bm.edges[:], delimit={'MATERIAL'})
bm.to_mesh(me); bm.free()
bpy.data.objects.remove(ob['pCube1_1M_Ref1'], do_unlink=True)	# the patio's brick wall is the top of the front pier
c = bpy.data.collections.get('Structure (red)')
if c: bpy.data.collections.remove(c)
shell = bpy.data.collections['Shell']
Part().box((7.31, S['col'][0], G), (S['gallery'], S['col'][1], S['ceiling'][1][1]), WHITE).put('column', shell)
# where the drywall met the north wall
Part().poly([(7.40, S['north'] - .002, S['slab']), (7.60, S['north'] - .002, S['slab']), (7.60, S['north'] - .002, 2.54), (7.40, S['north'] - .002, 2.54)], WHITE).put('wall_north_closed', shell)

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
yr = y1 - .02; dn = lambda t: (st['top'] + (xl - st['top']) * t, yr, zl * t); ye = y1 + (nL - 1) * g
railing(pt, [(7.50, S['col'][0] - .10, 0), (7.50, yr, 0), dn(0), dn(1 / 3), dn(2 / 3), dn(1)])
pt.beam((7.50, S['col'][0] - .10, 1), (7.50, S['col'][0], 1), .05, .05, STEEL)	# the handrail runs on to the column
railing(pt, [(xl, yr, zl), (xl, (yr + ye) / 2, (zl + G + rise * .3) / 2), (xl, ye, G + rise * .3)])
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
pt = Part(); qx, qy = S['post']; w0, w1 = S['pier_w']
railing(pt, [(qx, w1 - .02, 0), (qx, 3.2, 0), (qx, qy, 0)], .95, 5); railing(pt, [(qx, -qy, 0), (qx, -3.3, 0), (qx, w0 + .02, 0)], .95, 5)
railing(pt, [(qx, qy, 0), (-.75, qy, 0), (S['pier_n'] + .02, qy, 0)], .95, 5); pt.put('railing_patio', railc)

# ---------------------------------------------------------------- 6. the entrance level (video only)
E = S['entrance']; ws, wn = S['well']; dx = S['door_x']; note = 'from the 10 Nov video and the street photos: approximate'
pt = Part(); wl = S['slab']
pt.poly([(dx, ws, E), (xw, ws, E), (xw, wn, E), (dx, wn, E)], TILE)
pt.put('entrance_floor', entrance, note)
pt = Part()
for q in (ws, wn): pt.poly([(dx, q, E), (xw, q, E), (xw, q, wl), (dx, q, wl)], WHITE)
pt.poly([(xw, ws, E), (xw, wn, E), (xw, wn, G), (xw, ws, G)], WHITE)
pt.box((dx - .05, ws, S['shop'][-1]), (dx, wn, wl), WHITE); pt.put('entrance_walls', entrance, note)
Part().poly([(dx, ws, wl), (xw, ws, wl), (xw, wn, wl), (dx, wn, wl)], CEIL).put('entrance_ceiling', ceilings, note)
n = 18; r = (G - E) / n; px = xw - 1.20; py = -3.00; zl = G - 4 * r; yl = py - 3 * .28; nE = n - 4; xe = px - (nE - 1) * .28; pt = Part()
pt.box((px, py, G - T), (xw, wn, G), STEEL)
for k in range(1, 4): pt.box((px, py - k * .28, G - k * r - T), (xw, py - (k - 1) * .28, G - k * r), STEEL)
pt.box((px, ws, zl - T), (xw, yl, zl), STEEL)
for k in range(1, nE): pt.box((px - k * .28, ws + .05, zl - k * r - T), (px - (k - 1) * .28, yl - .05, zl - k * r), STEEL)
pt.beam((px, yl, zl - .05), (xe, yl, E + .1), .04, .2, STEEL); pt.beam((px, ws + .03, zl - .05), (xe, ws + .03, E + .1), .04, .2, STEEL)
pt.beam((px, py, G - .05), (px, yl, zl - .05), .04, .2, STEEL); pt.put('entrance_stairs', entrance, note)
pt = Part(); railing(pt, [(px, wn - .05, G), (px, py, G), (px, yl, zl)]); railing(pt, [(px, yl, zl), (xe, yl, E + r * .3)])
railing(pt, [(xw, py, G), (xw, yl, zl)]); pt.put('railing_entrance', railc, note)
pt = Part(); side = [(wn, E), (wn, G + .01), (py, G + .01), (yl + .02, zl + .03), (yl + .02, E)]		# the timber wall: its top follows the steps down
for x in (px - .05, px - .022): pt.poly([(x, q, z) for q, z in side], CLAD)
for (a, za), (b, zb) in zip(side, side[1:]): pt.poly([(px - .05, a, za), (px - .022, a, za), (px - .022, b, zb), (px - .05, b, zb)], CLAD)
pt.poly([(px + .022, q, z - (.06 if z > E else 0)) for q, z in side], WHITE); pt.put('entrance_cladding', entrance, note)
pt = Part(); u0 = G - r - T - .01; u1 = zl - T - .01		# the white ceiling under the landings and the short flight
for a, za, b, zb in ((wn, u0, py, u0), (py, u0, yl, u1), (yl, u1, ws, u1)): pt.poly([(px + .022, a, za), (xw, a, za), (xw, b, zb), (px + .022, b, zb)], WHITE)
pt.put('entrance_soffit', entrance, note)
qx0, qy0 = px + .55, yl - .16
Part().box((qx0 - .05, qy0 - .05, E), (qx0 + .05, qy0 + .05, u1), UNIT).box((qx0 - .09, qy0 - .09, E), (qx0 + .09, qy0 + .09, E + .012), UNIT).put('entrance_pole', entrance, note)
Part().box((dx + .10, wn - .015, E + .05), (.30, wn - .005, E + 2.25), MIRROR).put('entrance_mirror', entrance, note)


def glazing(frame, glass, ax, pos, us, zs, w=.055):
	"""A steel and glass front: uprights at us, bars at zs, along x (ax 0) or y (ax 1)."""
	P = (lambda u, z: (u, pos, z)) if ax == 0 else (lambda u, z: (pos, u, z))
	for u in us: frame.beam(P(u, zs[0]), P(u, zs[-1]), w, w, FRAME)
	for z in zs: frame.beam(P(us[0], z), P(us[-1], z), w, w, FRAME)
	glass.poly([P(us[0], zs[0]), P(us[-1], zs[0]), P(us[-1], zs[-1]), P(us[0], zs[-1])], GLASS)


def steel_window(frame, glass, ax, pos, out, u0, u1, z0, z1, rows, vents):
	"""An old steel window, four panes wide: bars black outside and grey inside, and opening panes (two wide, two high)
	with small bars across them, starting at the rows 'vents' from the top. out: +1 when outside is the larger x or y."""
	def bar(a, za, b, zb, t, d=.016):
		for k, m in ((0, FRAME), (-1, WSTEEL)):
			p, q = sorted((pos + out * d * k, pos + out * d * (k + 1))); lo, hi = (a - t / 2 if a == b else a, za - t / 2 if za == zb else za), (b + t / 2 if a == b else b, zb + t / 2 if za == zb else zb)
			frame.box((lo[0], p, lo[1]) if ax == 0 else (p, lo[0], lo[1]), (hi[0], q, hi[1]) if ax == 0 else (q, hi[0], hi[1]), m)
	q, h = (u1 - u0) / 4, (z1 - z0) / rows
	for i in range(5): bar(u0 + i * q, z0, u0 + i * q, z1, .045 if i in (0, 4) else .018)
	for i in range(rows + 1): bar(u0, z0 + i * h, u1, z0 + i * h, .045 if i in (0, rows) else .018)
	for v in vents:
		a, b, t, e = u0 + q, u1 - q, z1 - v * h, z1 - (v + 2) * h
		for x in (a, b): bar(x, e, x, t, .042, .024)
		for z in (e, t): bar(a, z, b, z, .042, .024)
		for f in (.21, .41, .59, .79): bar(a, e + (t - e) * f, b, e + (t - e) * f, .014)
	P = (lambda u, z: (u, pos, z)) if ax == 0 else (lambda u, z: (pos, u, z))
	glass.poly([P(u0, z0), P(u1, z0), P(u1, z1), P(u0, z1)], GLASS)


fr, gl = Part(), Part(); rv = Part()		# upstairs and down, the five windows of the double-height room
for ax, wall, out_, wins, (lo, hi), rows, vents in ((0, S['north'], 1, (S['win_n1'], S['win_n2']), S['win_n'], 7, (1, 4)), (1, S['east'], 1, S['win_e'], S['win_es'], 5, (1,))):
	for a, b in wins:
		d0, d1, t = wall - .003, wall + .105, .012; P = (lambda u, d, z: (u, d, z)) if ax == 0 else (lambda u, d, z: (d, u, z))
		steel_window(fr, gl, ax, wall + .10, out_, a + t, b - t, lo + .03, hi - t, rows, vents)
		for p, q in ((P(a - .002, d0, lo), P(a + t, d1, hi)), (P(b - t, d0, lo), P(b + .002, d1, hi)), (P(a, d0, hi - t), P(b, d1, hi + .002)), (P(a - .01, d0 - .022, lo - .012), P(b + .01, d1, lo + .03))): rv.box(p, q, UNIT)	# white reveals and sill
fr.put('window_frames', bpy.data.collections['Windows and glass']); gl.put('window_glass', bpy.data.collections['Windows and glass']); rv.put('window_reveals', bpy.data.collections['Windows and glass'])

sh = S['shop']; ym = -3.35; fr, gl = Part(), Part()
glazing(fr, gl, 1, dx, (ws + .03, ym, wn - .03), (E + .03, *sh[1:]))
fr.beam((dx, (ws + ym) / 2, E), (dx, (ws + ym) / 2, sh[1]), .09, .055, FRAME)	# where the two doors meet
fr.box((dx - .03, ws, sh[1]), (dx + .03, wn, sh[2]), DARK)
for q in (-.06, .06):
	for e in (-.05, .05): fr.beam((dx + e, (ws + ym) / 2 + q, E + .85), (dx + e, (ws + ym) / 2 + q, E + 1.25), .025, .025, FRAME)
fr.put('entrance_glazing_frame', entrance, note); gl.put('entrance_glass', entrance, note)
# what stands at the head of those stairs: the open shelves and the kitchen counter
pt = Part()
for q in (ws + .05, (ws + py) / 2 - .05, py - .10): pt.beam((xw + .10, q, G), (xw + .10, q, G + 2.45), .05, .05, BLACK)
pt.box((xw, ws + .02, G), (xw + .25, py - .07, G + .16), BLACK); pt.beam((xw + .10, ws + .05, G + 2.45), (xw + .10, py - .10, G + 2.45), .05, .05, BLACK)
for k in range(5): pt.box((xw, ws + .05, G + .55 + k * .38), (xw + .24, py - .10, G + .58 + k * .38), WOOD)
pt.put('open_shelves', entrance, note)

# ---------------------------------------------------------------- 6b. kitchen and toilets, under the raised room
kt = coll('Kitchen and toilets (from video, approximate)', building); note = 'from the 10 Nov video: the arrangement is right, the sizes are approximate'
so, no, K, LB, C, ea = S['south'], -2.256, S['kit'], S['lobby'], S['ceil_low'], S['east']
so2, xj = so + .08, 7.50	# behind the sink the wall stands a little further out, from x
I = .004	# how far a tiled or painted face stands off its wall
pt = Part()		# walls
pt.poly([(xw, so, G), (K, so, G), (K, so, 0), (xw, so, 0)], CHAR).poly([(K, so, G), (ea, so, G), (ea, so, 0), (K, so, 0)], WHITE).poly([(ea, so, G), (ea, no + .02, G), (ea, no + .02, .23), (ea, so, .23)], WHITE)
e = G + .002; pt.poly([(7.50, so, e), (ea, so, e), (ea, no + .02, e), (7.50, no + .02, e)], TILE)
pt.box((xj, so, G), (K, so2, C), CHAR)
d1, d2, d3 = (-3.20, -2.40), (-3.28, -2.48), (-4.78, -3.98)		# openings: to the lobby, first toilet, ladies; y
H = G + 2.05
pt.box((K, so, G), (K + .1, d1[0], C), WHITE).box((K, d1[0], H), (K + .1, no, C), WHITE).box((K, d1[1], G), (K + .1, no, H), WHITE)
pt.box((LB, so, G), (LB + .1, d3[0], H), WHITE).box((LB, d3[1], G), (LB + .1, d2[0], H), WHITE).box((LB, d2[1], G), (LB + .1, no, H), WHITE).box((LB, so, H), (LB + .1, no, C), WHITE)
mid = -3.66; pt.box((LB + .1, mid - .05, G), (ea, mid + .05, C), WHITE)
pt.poly([(K - I, d1[0], G), (K - I, so, G), (K - I, so, C), (K - I, d1[0], C)], CHAR).poly([(K - I, no, H), (K - I, d1[0], H), (K - I, d1[0], C), (K - I, no, C)], WHITE)
pt.poly([(K - 2 * I, -3.60, G + .90), (K - 2 * I, so, G + .90), (K - 2 * I, so, C), (K - 2 * I, -3.60, C)], BTILE)
pt.box((K + .12, so, G + 1.12), (LB - .02, so + .02, G + 1.20), UNIT)
for a, b in (((xw, so), (xj, so + .05)), ((xj, so2), (K, so2 + .05)), ((K - .05, so2), (K, no))): pt.box((*a, C - .07), (*b, C - .001), UNIT)	# cornice
pt.put('kitchen_toilet_walls', kt, note)
Part().poly([(xw, so, C - .004), (7.50, so, C - .004), (7.50, S['north'], C - .004), (xw, S['north'], C - .004)], CEIL).put('ceiling_under_gallery', ceilings)
e = C - .003; Part().poly([(7.50, so, e), (ea, so, e), (ea, no + .02, e), (7.50, no + .02, e)], CEIL).put('ceiling_kitchen_toilets', ceilings, note)
pt = Part()		# door frames and doors
for x, (a0, a1) in ((K, d1), (LB, d2), (LB, d3)):
	for e in (x - .012, x + .112):
		for q in (a0 - .03, a1 + .03): pt.box((e - .012, q - .035, G), (e + .012, q + .035, H), UNIT)
		pt.box((e - .012, a0 - .065, H), (e + .012, a1 + .065, H + .065), UNIT)
pt.box((LB + .04, d3[0] + .01, G + .01), (LB + .08, d3[1] - .01, H - .005), UNIT)
pt.box((LB + .12, d2[0] + .01, G + .01), (LB + .90, d2[0] + .05, H - .005), UNIT)
fx = LB + .035; fy = -4.38
pt.disc((fx, fy, G + 1.62), .085, .008, BLACK).bm.verts.ensure_lookup_table()
bmesh.ops.rotate(pt.bm, verts=pt.bm.verts[-56:], cent=(fx, fy, G + 1.62), matrix=Matrix.Rotation(math.pi / 2, 3, 'Y'))
for pts in (((-.07, 1.50), (.07, 1.50), (.19, .98), (-.19, .98)), ((-.075, .98), (-.02, .98), (-.02, .62), (-.075, .62)), ((.02, .98), (.075, .98), (.075, .62), (.02, .62)), ((-.10, 1.50), (-.07, 1.50), (-.19, 1.10), (-.225, 1.11)), ((.07, 1.50), (.10, 1.50), (.225, 1.11), (.19, 1.10))):
	pt.poly([(fx, fy + a, G + z) for a, z in pts], BLACK)
pt.put('toilet_doors', kt, note)


def cupboards(pt, a, b, n, face, dark=()):
	"""Base units between floor points a and b: n fronts on the side 'face' ('-x', '+x', '-y', '+y')."""
	(ax, ay), (bx, by) = a, b; t = .018; z0, z1 = G + .10, G + .86
	pt.box((ax, ay, G + .02), (bx, by, z1), UNIT)
	along = 0 if face[1] == 'y' else 1; sg = 1 if face[0] == '+' else -1
	lo, hi = (ax, bx) if along == 0 else (ay, by); f = (by if sg > 0 else ay) if along == 0 else (bx if sg > 0 else ax)
	def b2(u0, u1, v0, v1, d0, d1, m):
		p, q = (f + sg * d0, f + sg * d1); pt.box((u0, p, v0) if along == 0 else (p, u0, v0), (u1, q, v1) if along == 0 else (q, u1, v1), m)
	w = (hi - lo) / n
	for i in range(n):
		u0, u1 = lo + i * w + .003, lo + (i + 1) * w - .003
		if i in dark:
			h = (z1 - z0) / 4
			for k in range(4): b2(u0, u1, z0 + k * h + .003, z0 + (k + 1) * h - .003, 0, t, CHAR); b2(u0 + w * .25, u1 - w * .25, z0 + (k + 1) * h - .06, z0 + (k + 1) * h - .05, t, t + .02, CHROME)
		else: b2(u0, u1, z0, z1 - .003, 0, t, UNIT); b2(u0 + w * .3, u1 - w * .3, z1 - .02, z1 - .012, t, t + .015, CHROME)


pt = Part(); tz0, tz1 = G + .86, G + .90
cupboards(pt, (7.65, so2 + .01), (8.65, so2 + .58), 2, '+y', dark=(0,)); cupboards(pt, (8.67, so2 + .01), (K - .01, -3.62), 2, '-x')
pt.box((7.62, so2 + .01, tz0), (K - .01, so2 + .62, tz1), GRAN).box((8.62, so2 + .62, tz0), (K - .01, -3.60, tz1), GRAN).box((7.62, so2, tz1), (K - .01, so2 + .02, tz1 + .09), GRAN)
pt.box((8.74, -4.25, tz1 - .001), (9.08, -3.85, tz1 + .002), CHROME).box((8.765, -4.225, tz1), (9.055, -3.875, tz1 + .004), CHAR)
tap = [(9.15, -4.05, tz1), (9.15, -4.05, tz1 + .38), (9.11, -4.05, tz1 + .47), (9.03, -4.05, tz1 + .50), (8.95, -4.05, tz1 + .46), (8.92, -4.05, tz1 + .38), (8.92, -4.05, tz1 + .22)]
for p, q in zip(tap, tap[1:]): pt.beam(p, q, .022, .022, CHROME)
pt.beam((9.15, -4.05, tz1 + .24), (8.92, -4.05, tz1 + .24), .012, .012, CHROME)
pt.box((K - .02, -3.48, G + 1.10), (K - .005, -3.40, G + 1.23), UNIT).box((7.36, so + .005, G + 1.12), (7.46, so + .02, G + 1.22), UNIT)
# the counter against the wall and the island, joined along the shelves by the same worktop
xs = 4.90; xl2 = 5.42; yi = -3.76
pt.box((xs + .05, so + .01, G + .02), (xl2, so + .54, tz0), UNIT); cupboards(pt, (xl2, so + .01), (6.72, so + .54), 3, '+y'); cupboards(pt, (xs + .05, so + .54), (xl2 - .02, yi + .04), 2, '+x')
pt.box((xs, so + .01, G), (xs + .05, yi + .04, tz0), BLACK).box((6.72, so + .01, G), (6.77, so + .58, tz0), BLACK).box((xs, so, tz1), (6.77, so + .02, tz1 + .09), GRAN)
pt.box((xs, so + .01, tz0), (6.77, so + .60, tz1), GRAN).box((xs, so + .60, tz0), (xl2 + .04, yi, tz1), GRAN).box((xs, yi, tz0), (6.65, -3.10, tz1), GRAN)
pt.box((4.98, -3.72, G + .05), (6.62, -3.14, tz0), PINE).box((5.02, -3.68, G), (6.58, -3.18, G + .05), BLACK)
pt.put('kitchen_units', kt, note)
pt = Part()		# lamps
for x in (5.35, 6.20):
	z0 = G + 1.95; pt.beam((x, -3.43, z0 + .32), (x, -3.43, C), .012, .012, BLACK)
	rim = lambda a, t: (x + (.17 - .09 * t) * math.cos(a), -3.43 + (.17 - .09 * t) * math.sin(a), z0 + .34 * t)
	for i in range(14): pt.beam(rim(i * math.tau / 14, 0), rim(i * math.tau / 14, 1), .012, .008, PINE)
	for t in (.06, .22, .38, .54, .70, .86, 1):
		for i in range(14): pt.beam(rim(i * math.tau / 14, t), rim((i + 1) * math.tau / 14, t), .006, .012, PINE)
	pt.ball((x, -3.43, z0 + .16), .04, UNIT)
k = bmesh.ops.create_cone(pt.bm, cap_ends=False, segments=32, radius1=.19, radius2=.05, depth=.15, matrix=Matrix.Translation((8.35, -4.05, G + 1.88))); pt._m({f for v in k['verts'] for f in v.link_faces}, STEEL)
pt.ball((8.35, -4.05, G + 1.84), .04, UNIT).beam((8.35, -4.05, G + 1.95), (8.35, -4.05, C), .012, .012, BLACK)
pt.put('kitchen_lamps', kt, note)
pt = Part()		# the two toilets. Only the first was filmed: the ladies is drawn the same
for y0, y1 in ((mid + .05, no), (so, mid - .05)):
	x0, x1, h = LB + .1, ea, G + 1.20
	for q, sg in ((y0, 1), (y1, -1)): pt.poly([(x0, q + sg * I, G), (x1, q + sg * I, G), (x1, q + sg * I, h), (x0, q + sg * I, h)], GTILE)
	pt.poly([(x1 - I, y0, G), (x1 - I, y1, G), (x1 - I, y1, h), (x1 - I, y0, h)], GTILE)
	b = x0 + .75; pt.box((b, y1 - .36, G + .74), (b + .50, y1 - I, G + .86), UNIT).beam((b + .25, y1 - .18, G + .74), (b + .25, y1 - .18, G + .45), .04, .04, BLACK).beam((b + .25, y1 - .18, G + .45), (b + .25, y1 - .02, G + .45), .04, .04, BLACK)
	pt.beam((b + .25, y1 - .07, G + .86), (b + .25, y1 - .07, G + .95), .025, .025, CHROME).beam((b + .25, y1 - .07, G + .95), (b + .25, y1 - .17, G + .95), .02, .02, CHROME)
	pt.box((b - .10, y1 - .03, G + 1.22), (b + .60, y1 - .012, G + 2.02), BLACK).box((b - .01, y1 - .034, G + 1.31), (b + .51, y1 - .03, G + 1.93), MIRROR)
	t = y0 + .36; pt.box((x1 - .19, t - .18, G + .40), (x1 - I, t + .18, G + .78), UNIT).box((x1 - .20, t - .19, G + .78), (x1 - I, t + .19, G + .81), UNIT).box((x1 - .30, t - .11, G), (x1 - .05, t + .11, G + .40), UNIT)
	for z, rx, ry, h2, m in ((G + .30, .20, .16, .20, UNIT), (G + .41, .235, .185, .03, UNIT), (G + .427, .17, .125, .006, CHROME)):
		k = bmesh.ops.create_cone(pt.bm, cap_ends=True, segments=32, radius1=1, radius2=1, depth=1, matrix=Matrix.Translation((x1 - .42, t, z)) @ Matrix.Diagonal((rx, ry, h2, 1))); pt._m({f for v in k['verts'] for f in v.link_faces}, m)
	k = bmesh.ops.create_cone(pt.bm, cap_ends=True, segments=32, radius1=.10, radius2=.17, depth=.32, matrix=Matrix.Translation((x1 - .40, t, G + .16))); pt._m({f for v in k['verts'] for f in v.link_faces}, UNIT)
	v = (y0 + y1) / 2 - .05; pt.box((x1 - .03, v - .11, G + 2.20), (x1 - I, v + .11, G + 2.46), UNIT)
	for i in range(7): pt.box((x1 - .036, v - .085, G + 2.235 + i * .03), (x1 - .03, v + .085, G + 2.247 + i * .03), CHAR)
pt.put('toilet_fittings', kt, note)

# ---------------------------------------------------------------- 6c. the outside: the lane side, the front, the window side
front = coll('Outside (from street photos)', building); note = "from the letting agent's street photos"
ON, OE, OW = S['out']['north'], S['out']['east'], S['out']['west']; st, wk = S['street'], S['walk']; bd = S['band']
rf = lambda x: (S['ceiling'][0][1] + .38 * (S['ceiling'][0][0] - x) if x < S['ceiling'][0][0] else ceil(x)) + .30		# underside of the roof


def facade(pt, ax, out, inn, u0, u1, z0, top, holes, m, breaks=()):
	"""A brick face with its openings cut and their sides returned to the inner face. holes: (u0, u1, z0, z1 or None = to the top)."""
	P = (lambda u, d, z: (u, d, z)) if ax == 0 else (lambda u, d, z: (d, u, z))
	us = sorted({u0, u1, *[v for h in holes for v in h[:2]], *breaks}); us = [u for u in us if u0 <= u <= u1]
	for a, b in zip(us, us[1:]):
		hs = sorted([h for h in holes if h[0] <= a and h[1] >= b], key=lambda h: h[2]); z = z0
		for h in hs:
			if h[2] > z: pt.poly([P(a, out, z), P(b, out, z), P(b, out, h[2]), P(a, out, h[2])], m)
			z = h[3]
			if z is None: break
		if z is not None: pt.poly([P(a, out, z), P(b, out, z), P(b, out, top(b)), P(a, out, top(a))], m); pt.poly([P(a, out, top(a)), P(b, out, top(b)), P(b, inn, top(b)), P(a, inn, top(a))], m)
	for a, b, lo, hi in holes:
		ha, hb = (top(a), top(b)) if hi is None else (hi, hi)
		for u, h in ((a, ha), (b, hb)): pt.poly([P(u, out, lo), P(u, inn, lo), P(u, inn, h), P(u, out, h)], m)
		pt.poly([P(a, out, lo), P(b, out, lo), P(b, inn, lo), P(a, inn, lo)], m)
		if hi is not None: pt.poly([P(a, out, hi), P(b, out, hi), P(b, inn, hi), P(a, inn, hi)], m)


gx0, gx1 = S['glaze_n']; pn = S['pier_n']; gnd = st; w1, w2 = S['win_n1'], S['win_n2']; lo, hi = S['win_n']; NI = S['north'] + .08
pt = Part()
facade(pt, 0, ON, NI, 1.96, OE, gnd, rf, [(*w1, lo, hi), (*w2, lo, hi), (*w1, *S['low_n']), (*w2, *S['low_n']), (gx0, gx1, sh[0], None)], BRICK, [S['ceiling'][0][0], S['ceiling'][1][0], S['ceiling'][2][0]])
pt.box((pn, S['north'] - .02, gnd), (1.96, ON, 1.14), BRICK)
pt.box((OW + .28, NI - .1, gnd), (pn, ON, sh[0]), BRICK)
facade(pt, 1, OE, S['east'] + .08, S['south'], ON, gnd, lambda u: rf(OE), [(*w, *S['win_es']) for w in S['win_e']], BRICK)
pt.box((OW, S['pier_w'][0], gnd), (OW + .23, S['pier_w'][1], 1.14), BRICK)
pt.box((S['post'][0] + .07, S['south'] - .11, 0), (2.18, S['south'] + .11, 2.45), BRICK)	# between this patio and the next
pt.put('brick_outside', front, note)
o = ob['polySurface20']; me = o.data; me.materials.append(BRICK)		# the pier's own outer sides
for p in me.polygons:
	if (o.matrix_world @ p.center).x < 2.2: p.material_index = len(me.materials) - 1
warp('polySurface20', lambda x, y, z: (x, min(y, ON - .01), z + .28 if z > 4 else z))
pt = Part()		# concrete: corner post, lintel, sills
pt.box((OW, ON - .28, gnd), (OW + .28, ON, bd[0]), CONC).box((w1[0], ON - .05, S['low_n'][1] - .006), (OE + .004, ON + .004, S['low_n'][1] + .28), CONC)
pt.box((w1[0] - .05, ON - .05, hi - .006), (w2[1] + .05, ON + .004, hi + .08), CONC)
for w in (w1, w2): pt.box((w[0], NI, lo - .08), (w[1], ON + .03, lo + .006), CONC).box((w[0], NI, sh[0] - .09), (w[1], ON + .03, sh[0] + .006), CONC)
pt.put('concrete_outside', front, note)
Part().box((-2.20, S['north'] - .005, -.06), (pn, ON - .09, -.0005), TERRA).put('patio_floor_edge', front, note)	# the tiles run out to the dark band
fr, gl = Part(), Part(); dy = ON - .15		# the shopfronts round the corner, the dark bands above them
glazing(fr, gl, 0, dy, (gx0 + .03, (gx0 + gx1) / 2, gx1 - .03), sh); glazing(fr, gl, 0, dy, (OW + .31, (OW + .28 + pn) / 2, pn - .03), sh)
glazing(fr, gl, 1, dx, (S['pier_w'][1] + .03, 3.08, ON - .31), (E + .03, *sh[1:])); fr.beam((dx, 3.85, E), (dx, 3.85, sh[1]), .09, .055, FRAME)
fr.box((gx0, dy - .04, bd[0]), (gx1, ON - .06, 0), DARK).box((OW, ON - .12, bd[0]), (pn, ON - .02, bd[1]), DARK)
for a, b in ((S['south'], S['pier_w'][0]), (S['pier_w'][1], ON - .121)): fr.box((OW + .02, a, bd[0]), (OW + .12, b, bd[1]), DARK)
for w in (w1, w2):		# the shop's windows on the lane, made like the ones above
	a, b = w; z0, z1 = S['low_n']; steel_window(fr, gl, 0, dy, 1, a, b, z0, z1, 6, (0, 3)); fr.poly([(a, dy - .12, z0), (b, dy - .12, z0), (b, dy - .12, z1), (a, dy - .12, z1)], CEIL)
fr.put('shopfront_frames', front, note); gl.put('shopfront_glass', front, note)
pt = Part()		# the shop on the corner (a nail salon now): an empty shell, so the glass has something behind it
pt.poly([(dx, wn, E), (xw, wn, E), (xw, ON - .2, E), (dx, ON - .2, E)], TILE).poly([(dx, wn, -1.30), (xw, wn, -1.30), (xw, ON - .2, -1.30), (dx, ON - .2, -1.30)], WHITE).poly([(xw, wn, E), (xw, ON - .2, E), (xw, ON - .2, -1.30), (xw, wn, -1.30)], WHITE)
pt.poly([(dx, wn + .02, E), (xw, wn + .02, E), (xw, wn + .02, -1.30), (dx, wn + .02, -1.30)], WHITE); pt.put('corner_shop_shell', front, 'inside not seen: an empty shell')


def corrugated(pt, x0, z0, x1, z1, y0, y1, m, pitch=.19, amp=.018):
	n = round((y1 - y0) / pitch * 4); row = []
	for i in range(n + 1):
		y = y0 + (y1 - y0) * i / n; h = amp * (1, 1, -1, -1)[i % 4]
		row.append((pt.bm.verts.new((x0, y, z0 + h)), pt.bm.verts.new((x1, y, z1 + h))))
	pt._m([pt.bm.faces.new((a[0], a[1], b[1], b[0])) for a, b in zip(row, row[1:])], m)


roofc = coll('Roof', building); pt = Part(); ov = ON + .75; ys = S['south']
X3 = [(.85, rf(.85)), (7.40, rf(7.40)), (13.35, rf(OE) - .10)]
for (a, za), (b, zb) in zip(X3, X3[1:]): corrugated(pt, a, za + .14, b, zb + .14, ys, ov, SHEET)
for (a, za), (b, zb) in zip(X3, X3[1:]):
	for y in (ov - .05,): pt.beam((a, y, za + .10), (b, y, zb + .10), .05, .16, DARK)
for x in (.90, 2.35, 4.0, 5.6, 7.35, 9.2, 11.0, 13.3): pt.beam((x, ys, rf(min(x, OE)) + .04), (x, ov, rf(min(x, OE)) + .04), .06, .12, DARK)
pt.put('roof', roofc, note)
pt = Part(); cz0, cz1 = -1.98, -2.38; y0, y1 = -6.4, ON + .55; pf = -4.12		# the canopy over the walkway, its posts and sign frames
corrugated(pt, OW, cz0, -4.65, cz1, y0, y1, SHEET)
for x in (OW - .05, -3.2, pf): pt.beam((x, y0, cz0 + (x - OW) / (-4.65 - OW) * (cz1 - cz0) - .10), (x, y1, cz0 + (x - OW) / (-4.65 - OW) * (cz1 - cz0) - .10), .07, .15, FRAME)
qx, qy = S['post']; b0, b1, b2, xf = S['pergola']; HP = 2.24
for y, tall in ((qy, True), (.04, False), (-qy, True)):
	pt.box((pf - .075, y - .075, -6.05), (pf + .075, y + .075, HP if tall else cz1 + .05), FRAME).box((pf - .16, y - .16, st), (pf + .16, y + .16, -6.05), CONC)
	if tall: pt.box((pf + .07, y - .05, HP - .12), (qx, y + .05, HP - .003), FRAME).box((qx - .07, y - .07, 0), (qx + .07, y + .07, b1 - .013), FRAME).box(	# the arm, and the patio's corner post it runs to
		(pf + .12, y - .06, -1.62), (pf + 1.22, y + .06, 2.02), DARK)
for y in (.97, -1.13): pt.disc((OW - .04, y, -3.72), .13, .08, FRAME, 'X')
pt.put('canopy_posts_signs', front, note + '; the sign boards are left blank')
pt = Part(); ya, yb, xe2 = S['south'] + .11, ON, 2.14		# the patio's slatted roof: posts, front beam, rafters, slats, black edge
for y in (-.97, .74): pt.box((qx - .09, y - .05, 1.14), (qx + .01, y + .05, b0), FRAME).box((qx - .13, y - .09, 1.14), (qx + .05, y + .09, 1.15), FRAME)
pt.box((-.45, qy + .05, 0), (-.39, qy + .11, b1), SLAT)
pt.box((qx - .035, ya, b0), (qx + .035, yb, b1 - .01), SLAT).box((xe2 - .05, ya, b1), (xe2, S['north'] - .1, b2 - .01), SLAT).box((-.02, ya, b1 + .02), (.02, yb, b2 - .01), SLAT)
for y in (-3.75, -2.5, -1.25, 1.25, 2.5, 3.75): pt.box((xf + .03, y - .025, b1), (xe2, y + .025, b2 - .012), SLAT)
pt.box((xf + .03, -.06, b1 - .05), (xe2, .06, b2 - .012), SLAT).box((xf + .03, yb - .05, b1), (1.95, yb, b2), SLAT).box((xf + .03, ya, b1), (xf + .08, yb, b2), SLAT)
n = 36
for i in range(n): x = xf + .09 + (xe2 - .05 - xf - .09) * i / (n - 1); pt.beam((x, ya, b2 + .045), (x, yb if x < 1.9 else S['north'] - .1, b2 + .045), .105, .012, SLAT, roll=math.radians(-50))
pt.box((xf, S['south'], b1 + .07), (xf + .03, yb + .04, b2 + .14), FRAME).box((xf, yb, b1 + .07), (1.95, yb + .04, b2 + .14), FRAME)
pt.put('patio_roof', roofc, 'from the 10 Nov video and the street photos')
pt = Part()		# the ground
pt.poly([(wk, y0, E), (xw, y0, E), (xw, wn - .0, E - .004), (wk, wn, E - .004)], PAVE).poly([(wk, wn, E - .004), (dx, wn, E - .004), (dx, ON + .0, E - .004), (wk, ON, E - .004)], PAVE)
pt.poly([(wk, ON, E - .004), (OE + .6, ON, E - .04), (OE + .6, ON + 1.15, E - .10), (wk, ON + 1.15, E - .10)], PAVE)
pt.box((wk - .18, y0, st), (wk, ON + 1.15, E + .02), CONC).box((wk, ON + 1.15, st), (OE + .6, ON + 1.30, E - .09), CONC)
pt.poly([(-400, -400, st), (400, -400, st), (400, 400, st), (-400, 400, st)], ROAD)
for k in range(-2, 4): pt.box((wk - 5.2, k * 2.55 - .05, st), (wk - .2, k * 2.55 + .05, st + .004), LINE)
pt.put('ground_outside', front, note)
# the buildings across the lane and behind: blocks only, placed from the satellite view, because they shade the windows
nb = coll('Neighbours (blocks only)', building)
pt = Part().box((-2.4, 15, st), (45, 36, 4.4), BRICK).box((-2.4, 13.9, st), (45, 15, -5.9), BRICK).box((21, 14.97, -5.9), (33.3, 15, 2.4), UNIT)
for z in (-2.9, -4.2): pt.box((-2.4, 14.96, z), (21, 15, z + .12), CONC)
pt.put('neighbour_across_lane', nb, 'placed from the photos taken through the windows; its white stretch is what the corner window looks at')
Part().box((19.4, -45, st), (34, 5.0, 2.2), BRICK).put('neighbour_behind', nb, 'height approximate')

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
