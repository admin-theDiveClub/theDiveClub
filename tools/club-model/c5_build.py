"""Convert a Maya ASCII scene into Blender (metres, Z-up).
Usage: python3 c5_build.py -- <scene.ma> <out.blend>   (needs: pip install bpy==5.3.1)"""
import sys, math, re
import os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
import bpy
from mathutils import Matrix
from c5_maparse import parse, mesh_data

SRC = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else '/home/claude/repo/project_PropertyModel/C5_2_Planning.ma'
OUT = sys.argv[sys.argv.index('--') + 2] if '--' in sys.argv else '/home/claude/conv/C5_raw.blend'

order, conns, resolve = parse(SRC)
by_path = {n.path: n for n in order}

# ---- Maya transform matrix (column-vector convention) ----
def T(v):
	m = np.eye(4); m[:3, 3] = v; return m
def S(v):
	return np.diag([v[0], v[1], v[2], 1.0])
def Rx(a):
	c, s = math.cos(a), math.sin(a); m = np.eye(4); m[1, 1] = c; m[1, 2] = -s; m[2, 1] = s; m[2, 2] = c; return m
def Ry(a):
	c, s = math.cos(a), math.sin(a); m = np.eye(4); m[0, 0] = c; m[0, 2] = s; m[2, 0] = -s; m[2, 2] = c; return m
def Rz(a):
	c, s = math.cos(a), math.sin(a); m = np.eye(4); m[0, 0] = c; m[0, 1] = -s; m[1, 0] = s; m[1, 1] = c; return m
ORDERS = ['xyz', 'yzx', 'zxy', 'xzy', 'yxz', 'zyx']
def R(rot, ro):
	rad = [math.radians(a) for a in rot]
	f = {'x': Rx(rad[0]), 'y': Ry(rad[1]), 'z': Rz(rad[2])}
	m = np.eye(4)
	for ax in ORDERS[ro]:          # first axis applied first
		m = f[ax] @ m
	return m
def SH(sh):
	m = np.eye(4); m[0, 1] = sh[0]; m[0, 2] = sh[1]; m[1, 2] = sh[2]; return m

def local_matrix(n):
	g = lambda a, d: (n.nums(a) or d)[:3]
	t = g('.t', [0, 0, 0]); r = g('.r', [0, 0, 0]); s = g('.s', [1, 1, 1])
	rp = g('.rp', [0, 0, 0]); sp = g('.sp', [0, 0, 0]); rpt = g('.rpt', [0, 0, 0]); spt = g('.spt', [0, 0, 0])
	ra = g('.ra', [0, 0, 0]); sh = g('.sh', [0, 0, 0])
	ro = int((n.nums('.ro') or [0])[0])
	return (T(t) @ T(rpt) @ T(rp) @ R(r, ro) @ R(ra, 0) @ T(-np.array(rp)) @
			T(spt) @ T(sp) @ SH(sh) @ S(s) @ T(-np.array(sp)))

def world_matrix(n):
	m = np.eye(4)
	while n is not None:
		if n.type == 'transform': m = local_matrix(n) @ m
		n = n.parent_node
	return m

# Maya Y-up cm  ->  Blender Z-up m
A = np.array([[1, 0, 0, 0], [0, 0, -1, 0], [0, 1, 0, 0], [0, 0, 0, 1]], float) * 1.0
A[:3, :3] *= 0.01
Ainv = np.linalg.inv(A)

# ---- shading ----
mat_of_sg = {}
for a, b in conns:
	if b.endswith('.ss'):
		mat_of_sg[b[:-3].lstrip(':')] = a.rsplit('.', 1)[0]
def sg_short(x): return x.split('.')[0].lstrip(':')
assign = {}   # shape path-ish -> {og_index or None: sg}
for a, b in conns:
	if b.endswith('.dsm'):
		m = re.match(r'(.+?)\.iog(?:\[0\])?(?:\.og\[(\d+)\])?$', a)
		if not m: continue
		shape = m.group(1); og = int(m.group(2)) if m.group(2) else None
		assign.setdefault(shape, {})[og] = sg_short(b)
def shape_assign(n):
	for key in (n.path, n.name):
		if key in assign: return assign[key]
	for k, v in assign.items():
		if n.path.endswith(k if k.startswith('|') else '|' + k): return v
	return {}

COLORS = {'lambert1': (0.5, 0.5, 0.5, 1)}
mat_nodes = {n.name: n for n in order if n.type in ('lambert', 'blinn', 'phong', 'aiStandardSurface')}
bl_mats = {}
def bl_mat(sg):
	mname = mat_of_sg.get(sg, 'lambert1') if sg != 'initialShadingGroup' else 'lambert1'
	if mname in bl_mats: return bl_mats[mname]
	mn = mat_nodes.get(mname)
	col = (mn.nums('.c') if mn else None) or [0.5, 0.5, 0.5]
	m = bpy.data.materials.new(mname)
	m.use_nodes = True
	bsdf = m.node_tree.nodes.get('Principled BSDF')
	if mname == 'M_Glass':
		bsdf.inputs['Base Color'].default_value = (0.8, 0.9, 0.95, 1)
		bsdf.inputs['Transmission Weight'].default_value = 1.0
		bsdf.inputs['Roughness'].default_value = 0.02
		m.diffuse_color = (0.6, 0.75, 0.85, 0.35)
	else:
		rgba = (col[0], col[1], col[2], 1)
		bsdf.inputs['Base Color'].default_value = rgba
		m.diffuse_color = rgba
	bl_mats[mname] = m
	return m

def comp_faces(n, og):
	g = n.get('.iog[0].og[%d].gcl' % og)
	if not g: return []
	out = []
	for t in g[1]:
		m = re.match(r'f\[(\d+)(?::(\d+))?\]', t[1])
		if m:
			a = int(m.group(1)); b = int(m.group(2)) if m.group(2) else a
			out.extend(range(a, b + 1))
	return out

# ---- build ----
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
root = scene.collection
missing = []
for n in order:
	if n.type != 'mesh': continue
	if n.flag('.io') in ('yes', '1'): continue
	xf = n.parent_node
	d, pt = mesh_data(n)
	if d is None:
		missing.append(xf.path); continue
	verts, edges, loops = d
	me = bpy.data.meshes.new(xf.name)
	vb = [tuple((A[:3, :3] @ np.array(v)).tolist()) for v in verts]
	me.from_pydata(vb, [], loops)
	me.validate(clean_customdata=False)
	ob = bpy.data.objects.new(xf.name, me)
	M = A @ world_matrix(xf) @ Ainv
	ob.matrix_world = Matrix(M.tolist())
	ob['maya_path'] = xf.path
	root.objects.link(ob)
	# materials
	sa = shape_assign(n)
	if None in sa or not sa:
		sg = sa.get(None, 'initialShadingGroup') if sa else 'initialShadingGroup'
		me.materials.append(bl_mat(sg))
	else:
		slots = {}
		for og, sg in sorted(sa.items()):
			m = bl_mat(sg)
			if m.name not in slots:
				me.materials.append(m); slots[m.name] = len(me.materials) - 1
			for fi in comp_faces(n, og):
				if fi < len(me.polygons): me.polygons[fi].material_index = slots[m.name]
# ---- the three history-built objects (all hidden in Maya): approximations ----
hid = bpy.data.collections.new('Hidden in Maya (approx)')
root.children.link(hid)
def box_world(name, mn, mx, mat):
	"""Axis-aligned box from Maya world-space cm bounds."""
	mn = np.array(mn, float); mx = np.array(mx, float)
	corners = [(x, y, z) for x in (mn[0], mx[0]) for y in (mn[1], mx[1]) for z in (mn[2], mx[2])]
	vb = [tuple((A[:3, :3] @ np.array(c)).tolist()) + () for c in corners]
	vb = [(v[0], v[1], v[2]) for v in vb]
	# A has no translation, so these are world positions in metres
	faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
	me = bpy.data.meshes.new(name); me.from_pydata(vb, [], faces); me.validate()
	ob = bpy.data.objects.new(name, me); hid.objects.link(ob)
	me.materials.append(bl_mat(mat)); ob['approx_of_maya'] = name
	return ob
# pCube2: polyCube 100^3 + shape tweaks; built exactly from its own data
cube_xf = next(n for n in order if n.name == 'pCube2')
cube_sh = next(n for n in order if n.name == 'pCubeShape1')
cv = [[x, y, z] for (y, z) in ((-50, 50), (50, 50), (50, -50), (-50, -50)) for x in (-50, 50)]
# Maya polyCube vertex order: 0(-,-,+) 1(+,-,+) 2(-,+,+) 3(+,+,+) 4(-,+,-) 5(+,+,-) 6(-,-,-) 7(+,-,-)
cv = [[-50, -50, 50], [50, -50, 50], [-50, 50, 50], [50, 50, 50], [-50, 50, -50], [50, 50, -50], [-50, -50, -50], [50, -50, -50]]
for a, f, v in cube_sh.attrs:
	m = re.match(r'\.pt\[(\d+)\]$', a)
	if m:
		d = [float(t[1]) for t in v if t[0] == 'w']
		i = int(m.group(1)); cv[i] = [cv[i][k] + d[k] for k in range(3)]
cf = [(0, 1, 3, 2), (2, 3, 5, 4), (4, 5, 7, 6), (6, 7, 1, 0), (1, 7, 5, 3), (6, 0, 2, 4)]
me = bpy.data.meshes.new('pCube2'); me.from_pydata([tuple((A[:3, :3] @ np.array(p)).tolist()) for p in cv], [], cf); me.validate()
ob = bpy.data.objects.new('pCube2', me); hid.objects.link(ob)
ob.matrix_world = Matrix((A @ world_matrix(cube_xf) @ Ainv).tolist())
me.materials.append(bl_mat('lambert2SG'))
# polySurface61: base mesh + 5 m beam (extrude f[20] then tweak -501 in z); world-space bounds from the extrude nodes
base = next(n for n in order if n.name == 'polySurfaceShape95')
xf61 = next(n for n in order if n.name == 'polySurface61')
d, _ = mesh_data(base)
me = bpy.data.meshes.new('polySurface61_base'); me.from_pydata([tuple((A[:3, :3] @ np.array(v)).tolist()) for v in d[0]], [], d[2]); me.validate()
ob = bpy.data.objects.new('polySurface61_base', me); hid.objects.link(ob)
ob.matrix_world = Matrix((A @ world_matrix(xf61) @ Ainv).tolist()); me.materials.append(bl_mat('lambert2SG'))
box_world('polySurface61_beam', (739.401, 199.9995, -496), (755.5, 240, 5), 'lambert2SG')
# pPlane3: glass sheet, bounds from polyExtrudeFace3/4
box_world('pPlane3_glass', (643.5, 239, -496), (1163.5, 240, 496), 'blinn1SG')
hid.hide_render = True
bpy.context.view_layer.layer_collection.children[hid.name].hide_viewport = True

print('MISSING (history):', missing)
for ob in sorted(root.objects, key=lambda o: o.name):
	me = ob.data
	ws = [ob.matrix_world @ v.co for v in me.vertices]
	mn = [round(min(w[k] for w in ws), 2) for k in range(3)]; mx = [round(max(w[k] for w in ws), 2) for k in range(3)]
	mats = sorted({me.materials[p.material_index].name for p in me.polygons}) if me.materials else []
	print('OBJ', ob.name, mats, mn, mx, len(me.polygons))
print('objects:', len(bpy.data.objects))
bpy.ops.wm.save_as_mainfile(filepath=OUT)
