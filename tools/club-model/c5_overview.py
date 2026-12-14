"""Render an outside overview of the whole model.
Usage: python3 c5_overview.py -- <file.blend> <out.png> <azimuth deg> <elevation deg>"""
import sys, bpy, math
from mathutils import Vector
blend,out,az,el=sys.argv[sys.argv.index('--')+1:]
bpy.ops.wm.open_mainfile(filepath=blend)
sc=bpy.context.scene
pts=[o.matrix_world@Vector(c) for o in sc.objects if o.type=='MESH' and not o.hide_render for c in o.bound_box]
mn=Vector((min(p.x for p in pts),min(p.y for p in pts),min(p.z for p in pts)))
mx=Vector((max(p.x for p in pts),max(p.y for p in pts),max(p.z for p in pts)))
print('BBOX',tuple(round(v,2) for v in mn),tuple(round(v,2) for v in mx))
c=(mn+mx)/2; r=(mx-mn).length/2
az,el=math.radians(float(az)),math.radians(float(el))
d=Vector((math.cos(el)*math.cos(az),math.cos(el)*math.sin(az),math.sin(el)))
cd=bpy.data.cameras.new('c'); cd.lens=35; cd.sensor_width=36
co=bpy.data.objects.new('c',cd); sc.collection.objects.link(co)
co.location=c+d*r*2.6
co.rotation_euler=(c-co.location).to_track_quat('-Z','Y').to_euler()
sc.camera=co
sc.render.engine='BLENDER_WORKBENCH'
sh=sc.display.shading; sh.light='STUDIO'; sh.color_type='MATERIAL'; sh.show_object_outline=True
sc.render.resolution_x=900; sc.render.resolution_y=600
sc.world=bpy.data.worlds.new('w'); sc.render.filepath=out
bpy.ops.render.render(write_still=True)
