"""Clean the baked lightmap with Blender's denoiser (OIDN): blender/cache/<map>.npy -> assets/hall_<map>.webp
Run after build_hall.py, once per map:  blender -b --factory-startup --python blender/denoise_lightmap.py -- --map lightmap   (and --map daylight)"""
import bpy, os, sys, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from common import *
MAP = args().get('map', 'lightmap'); sc = reset(); px = np.load(os.path.join(CACHE, MAP + '.npy')).astype(np.float32); n = px.shape[0]
img = bpy.data.images.new('lm', n, n, float_buffer=True)
img.pixels.foreach_set(np.dstack([px * 0.5, np.ones((n, n, 1), np.float32)]).ravel()); img.update()     # 0.5 = headroom, see hall.js TUNE
exr = os.path.join(CACHE, MAP + '_in.exr'); img.filepath_raw = exr; img.file_format = 'OPEN_EXR'; img.save()
nt = bpy.data.node_groups.new('C', 'CompositorNodeTree'); sc.compositing_node_group = nt
nt.interface.new_socket('Image', in_out='OUTPUT', socket_type='NodeSocketColor')
i, d, o = nt.nodes.new('CompositorNodeImage'), nt.nodes.new('CompositorNodeDenoise'), nt.nodes.new('NodeGroupOutput')
i.image = bpy.data.images.load(exr); nt.links.new(i.outputs[0], d.inputs[0]); nt.links.new(d.outputs[0], o.inputs[0])
sc.render.resolution_x = sc.render.resolution_y = n; sc.render.resolution_percentage = 100
sc.render.engine = 'BLENDER_WORKBENCH'; link(bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))); sc.camera = bpy.data.objects['cam']
sc.view_settings.view_transform = 'Standard'; s = sc.render.image_settings; s.file_format = 'WEBP'; s.quality = 90; s.color_mode = 'RGB'
sc.render.filepath = os.path.join(HERE, '..', 'assets', f'hall_{MAP}.webp'); sc.render.use_file_extension = False
bpy.ops.render.render(write_still=True); print('DONE')
