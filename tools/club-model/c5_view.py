"""Render views from inside the model (Workbench).
Usage: python3 c5_view.py -- <file.blend> <out_#.png> x,y,z,tx,ty,tz,lens [...]
(camera position, look-at point, lens mm; metres, upper floor z=0)"""
import sys, bpy, math
from mathutils import Vector
args=sys.argv[sys.argv.index('--')+1:]
blend,out=args[0],args[1]; views=[a.split(',') for a in args[2:]]
bpy.ops.wm.open_mainfile(filepath=blend)
sc=bpy.context.scene
sc.render.engine='BLENDER_WORKBENCH'
sh=sc.display.shading; sh.light='STUDIO'; sh.color_type='MATERIAL'; sh.show_object_outline=True; sh.show_backface_culling=False
sc.render.resolution_x=760; sc.render.resolution_y=570
sc.world=bpy.data.worlds.new('w')
cd=bpy.data.cameras.new('v'); cd.sensor_width=36; cd.clip_start=0.05
co=bpy.data.objects.new('v',cd); sc.collection.objects.link(co); sc.camera=co
for i,v in enumerate(views):
	x,y,z,tx,ty,tz,lens=map(float,v)
	co.location=(x,y,z); co.rotation_euler=(Vector((tx,ty,tz))-co.location).to_track_quat('-Z','Y').to_euler()
	cd.lens=lens
	sc.render.filepath=out.replace('#',str(i)); bpy.ops.render.render(write_still=True)
