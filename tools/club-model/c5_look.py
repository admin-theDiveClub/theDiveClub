"""Texture the model and light it with a real sky.
Usage: blender -b --factory-startup --python c5_look.py -- <in.blend from c5_site.py> <textures folder> <out.blend> [<month> <day> <hour>]
Every face gets its place on a texture at true size: the big surfaces on a tiling texture, everything small on its
strip of the trim sheet (c5_trim.py). The sky is a skybox: the sun stands where it does over Lonehill at that date and time
(default 14 December, 16:30). In Blender: World tab, Sky Texture, Sun Elevation and Sun Rotation move it."""
import bpy, sys, math, os
from mathutils import Vector, Matrix
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from c5_trim import STRIPS, TILES

SRC, TEX, OUT, *when = sys.argv[sys.argv.index('--') + 1:]
SRC, TEX, OUT = map(os.path.abspath, (SRC, TEX, OUT))
MONTH, DAY, HOUR = [float(v) for v in when] if when else (12, 14, 16.5)
LAT, LON = -26.0236, 28.0183
NORTH_WALL = 115.6		# compass bearing the model's +y (the lane side) faces, from the satellite view
SKY = .25				# brightness of the sky
DAYLIGHT = (.40, .385, .36)	# the quick view's daylight

# material -> (texture or trim strip, roughness, bump, metallic)
LOOK = {
	'Wall white': ('plaster', .85, .5, 0), 'Ceiling': ('=#D9D6CC', .9, 0, 0), 'Floor tile': ('floor', .35, .05, 0), 'Brick': ('brick', .85, .6, 0), 'Terracotta tile': ('terracotta', .6, .2, 0),
	'Paving': ('paving', .85, .4, 0), 'Parking paving': ('road', .9, .4, 0), 'Charcoal paint': ('charcoal', .6, .4, 0), 'Black tile': ('tile_black', .12, .3, 0), 'Grey wall tile': ('tile_grey', .4, .1, 0),
	'Timber cladding': ('cladding', .6, .3, 0), 'Tread plate': ('tread_plate', .38, .5, .8),
	'Steel dark': ('|steel_black', .45, 0, .2), 'Frame black': ('|graphite', .4, 0, .2), 'Table graphite': ('|graphite', .4, 0, 0), 'Table foot': ('|metal', .4, 0, .8), 'Panel black': ('|laminate', .45, 0, 0),
	'Granite black': ('|granite', .12, 0, 0), 'Dark panel': ('|dark_panel', .7, .2, 0), 'Concrete': ('|concrete', .9, .3, 0), 'White plastic': ('|white', .35, 0, 0), 'Patio slats': ('|cream_steel', .5, 0, 0),
	'Roof sheet': ('|roof_sheet', .6, 0, 0), 'Chrome': ('|metal', .18, 0, 1), 'Brass': ('=#9A6C2E', .3, 0, 1), 'Cloth green': ('|cloth', .95, 0, 0), 'Timber': ('|pine', .55, .1, 0), 'Pine': ('|pine', .55, .1, 0),
	'Road paint': ('|white', .8, 0, 0), 'Safety red': ('=#8E1414', .4, 0, 0), 'Mirror': ('=#E6E8E8', .02, 0, 1), 'Window steel': ('=#8C8D86', .5, 0, 0)}
CLEAR = {'Glass': ((.93, .97, .96), .06), 'Amber glass': ((.95, .62, .25), .12)}		# colour, how much it reflects face on

bpy.ops.wm.open_mainfile(filepath=SRC)
scene = bpy.context.scene
lin = lambda h: tuple(((c / 12.92) if c <= .04045 else ((c + .055) / 1.055) ** 2.4) for c in (int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)))
img = {}
for n in ['trim', *TILES]:
	f = os.path.join(TEX, n + ('.png' if n == 'trim' else '.jpg')); i = bpy.data.images.load(f); i.name = 'c5_' + n; i.pack(); img[n] = i

# ---------------------------------------------------------------- materials
if 'Tread plate' not in bpy.data.materials: bpy.data.materials.new('Tread plate').diffuse_color = (.12, .14, .15, 1)
for m in bpy.data.materials:
	if m.name not in LOOK and m.name not in CLEAR: continue
	m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N, K = nt.nodes.new, nt.links.new
	out = N('ShaderNodeOutputMaterial'); out.location = (600, 0)
	if m.name in CLEAR:		# clear glass that lets the sun through
		rgb, r = CLEAR[m.name]; a, b, mix, fr, mx = N('ShaderNodeBsdfTransparent'), N('ShaderNodeBsdfGlossy'), N('ShaderNodeMixShader'), N('ShaderNodeLayerWeight'), N('ShaderNodeMath')
		a.inputs[0].default_value = (*rgb, 1); b.inputs['Roughness'].default_value = .02; fr.inputs['Blend'].default_value = .12; mx.operation = 'MAXIMUM'; mx.inputs[1].default_value = r
		K(fr.outputs['Fresnel'], mx.inputs[0]); K(mx.outputs[0], mix.inputs[0]); K(a.outputs[0], mix.inputs[1]); K(b.outputs[0], mix.inputs[2]); K(mix.outputs[0], out.inputs[0])
		m.surface_render_method = 'BLENDED'; m.use_transparent_shadow = True; continue
	t, rough, bump, metal = LOOK[m.name]; p = N('ShaderNodeBsdfPrincipled'); p.location = (250, 0); K(p.outputs[0], out.inputs[0])
	p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
	if t[0] == '=': p.inputs['Base Color'].default_value = (*lin(t[1:]), 1); continue
	n = N('ShaderNodeTexImage'); n.image = img['trim' if t[0] == '|' else t]; n.location = (-250, 0); K(n.outputs[0], p.inputs['Base Color']); nt.nodes.active = n
	if bump: b = N('ShaderNodeBump'); b.location = (30, -250); b.inputs['Strength'].default_value = bump; b.inputs['Distance'].default_value = .01; K(n.outputs[0], b.inputs['Height']); K(b.outputs[0], p.inputs['Normal'])

# ---------------------------------------------------------------- UVs, in metres
WID = sum(h for _, h in STRIPS); Y = {}; y = 0
for n, h in STRIPS: Y[n] = (y, h); y += h
done = set()
for o in bpy.data.objects:
	if o.type != 'MESH' or o.data.name in done: continue
	me = o.data; done.add(me.name); M = o.matrix_world if me.users == 1 else Matrix()
	mats = [m.name if m else '' for m in me.materials]
	if 'stairs' in o.name:		# treads and landings are tread plate, the rest of the stairs painted steel
		me.materials.append(bpy.data.materials['Tread plate']); mats.append('Tread plate')
		for p in me.polygons:
			vs = [M @ me.vertices[i].co for i in p.vertices]
			if abs(p.normal.z) > .9 and all(max(v[a] for v in vs) - min(v[a] for v in vs) > .2 for a in (0, 1)): p.material_index = len(mats) - 1
	while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
	uv = me.uv_layers.new(name='UVMap').data; R = M.to_3x3()
	for k, p in enumerate(me.polygons):
		name = mats[p.material_index] if mats else ''; t = LOOK.get(name, ('',))[0]; vs = [M @ me.vertices[i].co for i in p.vertices]; n = (R @ p.normal).normalized(); a = [abs(c) for c in n]
		if t and t[0] not in '|=':
			s = TILES[t]
			if a[2] >= max(a[0], a[1]): q = [(v.x, v.y) for v in vs]
			else:			# upright: level along the wall, up is up
				h = Vector((-n.y, n.x, 0)).normalized(); q = [(v.dot(h), v.z) for v in vs]
			for li, (u, w) in zip(p.loop_indices, q): uv[li].uv = (u / s, w / s)
			continue
		# the trim sheet: the face's long side runs along the strip, from a different place each time
		e = max(((vs[i] - vs[i - 1]) for i in range(len(vs))), key=lambda d: d.length).normalized(); f = n.cross(e); c = sum(vs, Vector()) / len(vs)
		q = [((v - c).dot(e), (v - c).dot(f)) for v in vs]; span = max(w for _, w in q) - min(w for _, w in q)
		top, h = Y[t[1:]] if t and t[0] == '|' else Y['white']; room = h * .88; g = min(1, room / span) if span > 1e-6 else 1
		slack = (room - span * g) / 2; mid = top + h / 2 + slack * math.sin(k * 2.399); shift = (k * .618 + c.x * .37 + c.y * .21) % 1
		for li, (u, w) in zip(p.loop_indices, q): uv[li].uv = (u / 4 + shift, 1 - (mid - w * g) / 4)

# ---------------------------------------------------------------- the sky
doy = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][int(MONTH) - 1] + DAY; B = math.radians(360 / 365 * (doy - 81))
eot = 9.87 * math.sin(2 * B) - 7.53 * math.cos(B) - 1.5 * math.sin(B); dec = math.radians(23.45) * math.sin(B); H = math.radians(15 * (HOUR - 12 + (4 * (LON - 30) + eot) / 60)); la = math.radians(LAT)
el = math.asin(math.sin(la) * math.sin(dec) + math.cos(la) * math.cos(dec) * math.cos(H))
az = math.degrees(math.atan2(-math.cos(dec) * math.sin(H), math.sin(dec) * math.cos(la) - math.cos(dec) * math.sin(la) * math.cos(H))) % 360
turn = math.radians(az - NORTH_WALL)		# clockwise from the model's +y
print(f'[Club model] sun: bearing {az:.0f}, height {math.degrees(el):.0f} degrees; in the model towards x {math.sin(turn) * math.cos(el):.2f}, y {math.cos(turn) * math.cos(el):.2f}, z {math.sin(el):.2f}')
w = bpy.data.worlds.new('Lonehill sky'); scene.world = w; w.use_nodes = True; nt = w.node_tree; nt.nodes.clear()
sky, bg, out = nt.nodes.new('ShaderNodeTexSky'), nt.nodes.new('ShaderNodeBackground'), nt.nodes.new('ShaderNodeOutputWorld')
sky.sky_type = 'MULTIPLE_SCATTERING'; sky.sun_elevation = el; sky.sun_rotation = turn; sky.altitude = 1500; sky.sun_disc = True; sky.sun_size = math.radians(1.2)
bg.inputs['Strength'].default_value = SKY; nt.links.new(sky.outputs[0], bg.inputs[0]); nt.links.new(bg.outputs[0], out.inputs[0]); sky.location = (-300, 0); out.location = (250, 0)
# Blender's quick view (EEVEE) lets the sky's colour in through the walls, and all blue it turned charcoal into navy (UV, 14 Dec):
# there the sky is still drawn as it is, but lights everything in plain daylight. Full renders (Cycles) keep the real sky.
out.target = 'CYCLES'; N, K = nt.nodes.new, nt.links.new; path, hs, warm, mix, bg2, out2 = N('ShaderNodeLightPath'), N('ShaderNodeHueSaturation'), N('ShaderNodeMix'), N('ShaderNodeMix'), N('ShaderNodeBackground'), N('ShaderNodeOutputWorld')
hs.inputs['Saturation'].default_value = 0; warm.data_type = mix.data_type = 'RGBA'; warm.blend_type = 'MULTIPLY'; warm.inputs[0].default_value = 1; warm.inputs[7].default_value = (*DAYLIGHT, 1)
K(sky.outputs[0], hs.inputs['Color']); K(hs.outputs[0], warm.inputs[6]); K(path.outputs['Is Camera Ray'], mix.inputs[0]); K(warm.outputs[2], mix.inputs[6]); K(sky.outputs[0], mix.inputs[7]); K(mix.outputs[2], bg2.inputs[0]); K(bg2.outputs[0], out2.inputs[0])
bg2.inputs['Strength'].default_value = SKY; out2.target = 'EEVEE'
for k, n in enumerate((path, hs, warm, mix, bg2, out2)): n.location = (-300 + k * 180, -350)
w['note'] = f'sun for {int(DAY)}/{int(MONTH)} at {HOUR}; north is bearing 0, the lane side faces {NORTH_WALL}'
e = bpy.data.objects.new('NORTH', None); e.empty_display_type = 'SINGLE_ARROW'; e.empty_display_size = 3; e.location = (-8, 8, -6.5)
nd = math.radians(-NORTH_WALL); e.rotation_euler = Vector((math.sin(nd), math.cos(nd), 0)).to_track_quat('Z', 'Y').to_euler(); bpy.data.collections['Building'].objects.link(e)

# ---------------------------------------------------------------- how it opens and renders
scene.render.engine = 'CYCLES'; c = scene.cycles; c.device = 'GPU'; c.samples = 256; c.preview_samples = 64; c.use_denoising = True; c.use_preview_denoising = True; c.max_bounces = 10; c.diffuse_bounces = 6; c.transparent_max_bounces = 16; c.sample_clamp_indirect = 6
scene.view_settings.view_transform = 'AgX'; scene.view_settings.exposure = 1.3
scene.eevee.use_raytracing = True; w.sun_threshold = 2; w.use_sun_shadow = True
for s in bpy.data.screens:
	for a in s.areas:
		for v in a.spaces:
			if v.type == 'VIEW_3D': v.shading.type = 'MATERIAL'; v.shading.use_scene_world = True; v.shading.use_scene_lights = True; v.clip_start = .05
bpy.ops.wm.save_as_mainfile(filepath=OUT, compress=True)
print('[Club model] saved', OUT, round(os.path.getsize(OUT) / 1e6, 1), 'MB')
