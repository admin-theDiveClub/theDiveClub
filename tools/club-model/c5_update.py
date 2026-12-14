# One-off: organised the converted scene and applied the 14 Dec 2026 site changes.
# Usage: python3 c5_update.py -- <raw.blend> <out.blend>
"""Organise the converted scene and bring it to the Dec 2026 site state."""
import sys, bpy, bmesh
from mathutils import Vector
src, out = sys.argv[sys.argv.index('--') + 1:][:2]
bpy.ops.wm.open_mainfile(filepath=src)
sc = bpy.context.scene
root = sc.collection

def coll(name, hidden=False, parent=None):
	c = bpy.data.collections.get(name) or bpy.data.collections.new(name)
	if c.name not in [x.name for x in (parent or root).children]:
		(parent or root).children.link(c)
	c.hide_render = hidden
	return c

def move(ob, c):
	for u in list(ob.users_collection): u.objects.unlink(ob)
	c.objects.link(ob)

def split_by_material(ob, matname, newname):
	"""Move faces using matname into a new object; return it (or None)."""
	me = ob.data
	idx = [i for i, m in enumerate(me.materials) if m and m.name == matname]
	if not idx: return None
	new = ob.copy(); new.data = me.copy(); new.name = newname; new.data.name = newname
	root.objects.link(new)
	for target, keep in ((ob, False), (new, True)):
		bm = bmesh.new(); bm.from_mesh(target.data)
		kill = [f for f in bm.faces if (f.material_index in idx) != keep]
		bmesh.ops.delete(bm, geom=kill, context='FACES')
		bm.to_mesh(target.data); bm.free()
	return new

building = coll('Building')
structure = coll('Structure (red)', parent=building)
shell = coll('Shell', parent=building)
glazing = coll('Windows and glass', parent=building)
stairs = coll('Stairs', parent=building)
removed = coll('Removed Dec 2026', hidden=True)
parked = coll('Parked: mezzanine', hidden=True)
fitout = coll('Fit-out')
for sub in ('Pool tables', 'Racing rigs', 'Gaming', 'Shop', 'Screens and projectors', 'Furniture', 'Railings'):
	coll(sub, parent=fitout)

objs = {o.name: o for o in root.objects}

# 1. split mixed objects
cyan_part = split_by_material(objs['polySurface24'], 'lambert3', 'drywall_gallery_edge')
purple_part = split_by_material(objs['polySurface23'], 'lambert4', 'wall_purple')

# 2. removed on site (Dec 2026): top-floor drywall + the glass/aluminium doors in it
for o in (objs['pCube1_1M_Ref4'], cyan_part):
	if o: o.name = o.name if o.name.startswith('drywall') else 'drywall_corner'; move(o, removed)
for n, new in (('polySurface22', 'door_glass_1'), ('polySurface55', 'door_glass_2'),
			   ('polySurface50', 'door_frame_1'), ('polySurface59', 'door_frame_2')):
	objs[n].name = new; move(objs[n], removed)

# 3. parked
objs['pCube3'].name = 'mezzanine_floor'; move(objs['pCube3'], parked)
for o in list(bpy.data.collections['Hidden in Maya (approx)'].objects):
	move(o, parked)
bpy.data.collections.remove(bpy.data.collections['Hidden in Maya (approx)'])

if purple_part: purple_part.name = 'drywall_gallery_edge_2'; move(purple_part, removed)  # open on site (photos 2, 6)

# 4. sort the rest
for o in list(root.objects):
	me = o.data
	mats = {me.materials[p.material_index].name for p in me.polygons if me.materials}
	ws = [o.matrix_world @ v.co for v in me.vertices]
	zmin = min(w.z for w in ws); zmax = max(w.z for w in ws)
	if mats == {'lambert2'}: move(o, structure)
	elif 'M_Glass' in mats: move(o, glazing)
	elif o.name.startswith('polySurface') and len(me.polygons) == 15 and zmax - zmin < 0.1: move(o, stairs)
	else: move(o, shell)
# objects mixing red structure into the shell stay in Shell; note it
for name in ('polySurface46', 'polySurface24'):
	o = bpy.data.objects.get(name)
	if o and 'lambert2' in {m.name for m in o.data.materials if m}:
		o['note'] = 'has red (structural) faces'

# nicer material names
ren = {'lambert1': 'Wall white', 'lambert2': 'Structure red', 'lambert3': 'Drywall cyan',
	   'lambert4': 'Wall purple', 'lambert5': 'Mezzanine yellow', 'M_Glass': 'Glass'}
for a, b in ren.items():
	if a in bpy.data.materials: bpy.data.materials[a].name = b

# hide removed/parked in the viewport too
lc = bpy.context.view_layer.layer_collection
for c in (removed, parked):
	lc.children[c.name].hide_viewport = True

# 5. reference marks: floor levels
for name, z in (('LEVEL upper floor 0.00', 0.0), ('LEVEL ground floor -2.57', -2.57)):
	e = bpy.data.objects.new(name, None); e.empty_display_type = 'PLAIN_AXES'; e.empty_display_size = 0.5
	e.location = (9.6, 2.5, z); building.objects.link(e)

sc.unit_settings.system = 'METRIC'; sc.unit_settings.length_unit = 'METERS'
for c in bpy.data.collections:
	print('COLL', c.name, len(c.objects), [o.name for o in c.objects][:8])
bpy.ops.wm.save_as_mainfile(filepath=out)
