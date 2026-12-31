"""Запекание сцены стола: python bake.py [группы…] [--spp 256] → work/desk3d/baked/*.npy, scene.glb, env-*.npy.
Матовое — рассеянный свет вместе с цветом; металл — полная картинка с той точки, откуда на него смотрят (сзади или спереди):
в браузере к ней добавляется только разница отражений, поэтому в покое ноутбук выглядит ровно как в рендере."""
import sys, os, time; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from scene import *
import numpy as np
A = sys.argv[1:]; opt = lambda k, d: type(d)(A[A.index(k)+1]) if k in A else d
SPP = opt('--spp', 256); K = opt('--scale', 1.0); OUT = f'{W}/baked'; os.makedirs(OUT, exist_ok=True); t0 = time.time(); s, bulb = build(); setup(SPP); print(f'СЦЕНА {time.time()-t0:.1f}с', flush=True)
C = HINGE+UP*(SCR_0+SCR_H/2)
def orb(a, r, h): return Vector((math.sin(a)*r, -math.cos(a)*r, h))
CAM = dict(back=orb(math.pi*.807, 1.17, DESK+.242), front=orb(0, -C.y+.74, C.z+.15))
def sel(obs, active=None):
    bpy.ops.object.select_all(action='DESELECT')
    for o in obs: o.select_set(True)
    bpy.context.view_layer.objects.active = active or obs[0]
def split(o, test, name):
    """Грани, прошедшие test(нормаль), — в отдельный объект."""
    n = bpy.data.objects.new(name, o.data.copy()); n.matrix_world = o.matrix_world.copy(); s.collection.objects.link(n)
    for ob, keep in ((n, True), (o, False)):
        bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if test(f.normal, f.calc_center_median()) != keep], context='FACES'); bm.to_mesh(ob.data); bm.free()
    return n
def trim(o, test):
    """Убирает грани, которые никогда не видны (дно на столе): место в карте достаётся видимым."""
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if test(f.normal, f.calc_center_median())], context='FACES'); bm.to_mesh(o.data); bm.free()
for o in G['board']: trim(o, lambda n, c: n.z < -.9)
for o in G['body']:
    if o.name == 'Base': trim(o, lambda n, c: n.z < -.9)
for o in G['mug']:
    if o.name == 'Saucer': trim(o, lambda n, c: n.z < -.3 and math.hypot(c.x, c.y) < .066)
    if o.name == 'MugClay': trim(o, lambda n, c: n.z < -.5 and c.z < .0015)
# ---------- какой объект в какой текстуре ----------
G['body_back'] = [split(o, lambda n, c: n.y > .5 or abs(n.x) > .6 or n.z < -.5, o.name+'_r') for o in G['body'] if o.name == 'Base']
ref = {}                                                   # объект → 'front' | 'back' для металла
for g, v in (('body', 'front'), ('body_back', 'back'), ('lid', 'back'), ('metal', 'front')):
    for o in G[g]: ref[o.name] = v
for o in G['body']:
    if o.name.startswith(('Foot', 'Hinge')): ref.pop(o.name, None)
for o in G['lamp']: ref.pop(o.name, None)
bpy.context.view_layer.update()
ATLAS = {  # имя → (размер, [(группа, вес плотности)])
    'laptop': (2048, [('body', 1), ('body_back', .8), ('lid', .8), ('dark', .9)]), 'keys': (2048, [('keys', 1)]), 'mug': (1536, [('mug', 1), ('metal', 1.4)]),
    'chess': (2048, [('board', 1.15), ('white', 1), ('black', 1), ('pawn', 1.25)]), 'room': (2048, [('room', 1), ('books', 2.2)]), 'props': (1536, [('props', 1), ('lamp', .75)]), 'desk': (2048, [('desk', 1)])}
def weight(o):
    n = o.name
    if n.startswith(('Ceil', 'Floor')): return .22
    if n.startswith(('WRight', 'WFront', 'WLeft', 'WBack')): return .62
    if n.startswith(('Leg', 'Rail', 'CurtainRod')): return .7
    if n.startswith(('Bar', 'Sill', 'Shelf')): return 1.0
    if n.startswith(('P_ground', 'P_dirt')): return .6
    if n.startswith('Tongue') or n.startswith('Port'): return 1.5
    if n.startswith('Logo'): return 1.6
    if n.startswith('Speaker'): return .02
    return 1
def unwrap(name, items):
    obs = []; planar = name in ('keys', 'desk')
    t = time.time()
    for g, w in items:
        for o in G[g]:
            me = o.data; [me.uv_layers.remove(u) for u in list(me.uv_layers) if u.name == 'bake']; me.uv_layers.new(name='bake'); me.uv_layers['bake'].active = True; o['w'] = w*weight(o); obs.append(o)
    if planar:                                             # план сверху: клавиши и столешница
        pts = [o.matrix_world @ v.co for o in obs for v in o.data.vertices]; x0, x1 = min(p.x for p in pts), max(p.x for p in pts); y0, y1 = min(p.y for p in pts), max(p.y for p in pts); pad = .004*(x1-x0)
        for o in obs:
            uv = o.data.uv_layers['bake'].data
            for l in o.data.loops:
                v = o.data.vertices[l.vertex_index]; p = o.matrix_world @ v.co
                if name == 'desk': q = max(0, DESK-p.z-.004); p = p + Vector((v.normal.x, v.normal.y, 0))*0; p.x += math.copysign(q, p.x) if abs(p.x) > DESK_W/2-.004 else 0; p.y += math.copysign(q, p.y) if abs(p.y) > DESK_D/2-.004 else 0
                e = .040 if name == 'desk' else 0; uv[l.index].uv = ((p.x-x0+e+pad)/(x1-x0+2*e+2*pad), (p.y-y0+e+pad)/(y1-y0+2*e+2*pad))
        return obs, (x1-x0+2*(e+pad))/(y1-y0+2*(e+pad))
    sel(obs); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(58), island_margin=0, area_weight=0, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
    for o in obs:                                          # готовые развёртки лучше автоматической: у кружки — своя, у фигур — авторская
        u = o.data.uv_layers; own = u.get('grid') or (u[0] if o.name.startswith(('Piece', 'Pawn')) and u[0].name != 'bake' else None)
        if own: c = np.empty(len(o.data.loops)*2, np.float32); own.data.foreach_get('uv', c); u['bake'].data.foreach_set('uv', c)
    sel(obs); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    for o in obs:
        if o['w'] != 1:
            for d in o.data.uv_layers['bake'].data: d.uv = d.uv*o['w']
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, margin_method='FRACTION', margin=.0022, shape_method='CONCAVE' if name in ('mug', 'laptop') else 'AABB'); bpy.ops.object.mode_set(mode='OBJECT'); print(f'РАЗВЁРТКА {name} {time.time()-t:.1f}с', flush=True); return obs, 1.0
cd = bpy.data.cameras.new('c'); cam = bpy.data.objects.new('c', cd); s.collection.objects.link(cam); s.camera = cam
def joined(obs):
    """Копия группы одним мешем (так запекание не пересобирает сцену на каждый предмет); исходники на это время скрыты."""
    c = []
    for o in obs:
        n = bpy.data.objects.new(o.name+'_b', o.data.copy()); n.matrix_world = o.matrix_world.copy(); s.collection.objects.link(n); o.hide_render = True; c.append(n)
        for u in n.data.uv_layers:
            if u.name not in ('bake', 'keys', 'board', 'grid', 'UVMap'): u.name = 'UVMap'
    sel(c)
    if len(c) > 1: bpy.ops.object.join()
    return bpy.context.view_layer.objects.active
def fix_coords():
    """Координаты объекта → сохранённый атрибут: после склейки рисунок дерева и глазури остаётся на месте."""
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        for n in [n for n in m.node_tree.nodes if n.type == 'TEX_COORD']:
            ls = [l for l in m.node_tree.links if l.from_node == n and l.from_socket.name == 'Object']
            if ls:
                a = m.node_tree.nodes.new('ShaderNodeAttribute'); a.attribute_name = 'oco'
                for t in [l.to_socket for l in ls]: m.node_tree.links.new(a.outputs['Vector'], t)
def bake(name, size, src, tag, kind):
    """kind: diff — цвет × свет, light — только свет, front/back — всё, как видит камера."""
    J = None if name == 'keys' else joined(src); obs = [J] if J else src; im = bpy.data.images.new(f'{name}_{tag}', size[0], size[1], alpha=True, float_buffer=True); im.generated_color = (0, 0, 0, 0); mats = {m for o in obs for m in o.data.materials}; nodes = []
    for m in mats: n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = im; m.node_tree.nodes.active = n; nodes.append((m, n))
    for o in obs: o.data.uv_layers.active = o.data.uv_layers['bake']
    sel(obs); b = s.render.bake; b.use_clear = True; b.margin = 0; b.target = 'IMAGE_TEXTURES'; b.view_from = 'ACTIVE_CAMERA' if kind in CAM else 'ABOVE_SURFACE'
    if kind in CAM: cam.location = CAM[kind]; cam.rotation_euler = (C-CAM[kind]).to_track_quat('-Z', 'Y').to_euler(); bpy.context.view_layer.update()
    b.use_pass_direct = b.use_pass_indirect = True; b.use_pass_emit = kind != 'light'; b.use_pass_glossy = kind in CAM; b.use_pass_diffuse = True; b.use_pass_transmission = kind in CAM; b.use_pass_color = kind != 'light'; t = time.time()
    if kind == 'light': bpy.ops.object.bake(type='DIFFUSE', pass_filter={'DIRECT', 'INDIRECT'}, uv_layer='bake', use_clear=True, margin=0)
    else: bpy.ops.object.bake(type='COMBINED', uv_layer='bake', use_clear=True, margin=0)
    a = np.empty(size[0]*size[1]*4, np.float32); im.pixels.foreach_get(a); a = a.reshape(size[1], size[0], 4)[::-1]; np.save(f'{OUT}/{name}_{tag}.npy', a.astype(np.float16)); bpy.data.images.remove(im)
    for m, n in nodes: m.node_tree.nodes.remove(n)
    if J:      # у клавиш дно и колпачки делят одно место в карте: их запекаем порознь, иначе дно ложится поверх
        me = J.data; bpy.data.objects.remove(J); bpy.data.meshes.remove(me)
        for o in src: o.hide_render = False
    print(f'ЗАПЕЧЕНО {name}_{tag} {size} {time.time()-t:.1f}с, покрытие {float((a[..., 3] > 0).mean()):.2f}, макс {float(a[..., :3].max()):.2f}', flush=True)
for o in {o for g in G.values() for o in g}:      # атрибут нужен и тем, что сейчас не запекаются: они светят цветом на соседей
    at = o.data.attributes.new('oco', 'FLOAT_VECTOR', 'POINT'); co = np.empty(len(o.data.vertices)*3, np.float32); o.data.vertices.foreach_get('co', co); at.data.foreach_set('vector', co)
fix_coords(); s.render.use_persistent_data = False
want = [a for a in A if a in ATLAS] or ([] if '--none' in A else list(ATLAS)); info = {}
for name, (n, items) in ATLAS.items():
    obs, asp = unwrap(name, items); size = (int(n*K), int(round(n*K/asp/4)*4)); info[name] = size; bpy.context.view_layer.update()
    if name not in want: continue
    plain = [o for o in obs if o.name not in ref]
    if name == 'desk': bake(name, size, obs, 'light', 'light'); continue
    if plain: bake(name, size, plain, 'diff', 'diff')
    for v in ('front', 'back'):
        q = [o for o in obs if ref.get(o.name) == v]
        if q: bake(name, size, q, v, v)
# ---------- затенение в углах для бликов: по вершинам ----------
allo = [o for _, it in ATLAS.values() for g, _ in it for o in G[g]]
def rough_f0(m):
    q = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not q: return (.04, .6)
    I = q.inputs; me = I['Metallic'].default_value; r = I['Roughness'].default_value if not I['Roughness'].is_linked else (.34 if m.name.startswith(('Board', 'Chess')) else .55); c = I['Base Color'].default_value; f = .04+(max(c[:3])*.9-.04)*me
    return (0 if r > .8 else f, r)
nospec = {x.name for x in G['room']+G['books']}
def corner_ao(dist=.05, n=20):
    """Доля открытого неба у вершины в пределах dist: лучи по полусфере против BVH всей сцены."""
    from mathutils.bvhtree import BVHTree
    v, f = [], []
    for o in allo:
        if o.name in nospec: continue
        b = len(v); M = o.matrix_world; v += [M @ x.co for x in o.data.vertices]; f += [tuple(b+i for i in p.vertices) for p in o.data.polygons]
    T = BVHTree.FromPolygons(v, f); g = (1+5**.5)/2; dirs = [(math.sqrt((i+.5)/n), TAU*i/g) for i in range(n)]; out = {}
    for o in allo:
        if o.name in nospec: out[o.name] = None; continue
        M = o.matrix_world; R = M.to_3x3(); a = []
        for x in o.data.vertices:
            N0 = (R @ x.normal).normalized(); t = N0.orthogonal().normalized(); b = N0.cross(t); c = M @ x.co + N0*.0004; k = 0
            for r, ph in dirs:
                h = T.ray_cast(c, t*(r*math.cos(ph))+b*(r*math.sin(ph))+N0*math.sqrt(1-r*r), dist); k += 1 if h[3] is None else (h[3]/dist)**.7
            a.append(k/n)
        out[o.name] = a
    return out
t = time.time(); AO = corner_ao(); print(f'УГЛЫ {time.time()-t:.1f}с', flush=True)
for o in allo:
    me = o.data; [me.color_attributes.remove(c) for c in list(me.color_attributes)]; ao = AO[o.name] or [1]*len(me.vertices); lay = me.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER'); rf = [rough_f0(m) for m in me.materials] or [(.04, .5)]; back = ref.get(o.name) == 'back'; isref = o.name in ref
    for p in me.polygons:
        f0, r = rf[min(p.material_index, len(rf)-1)]
        for li in p.loop_indices: lay.data[li].color_srgb = (0 if o.name in nospec else f0, 1 if back else (.5 if isref else 0), ao[me.loops[li].vertex_index], r)
    me.color_attributes.active_color = me.color_attributes['Col']; me.color_attributes.render_color_index = 0
# ---------- отражения: панорамы из четырёх точек ----------
if '--env' in A or not ('--none' in A or [a for a in A if a in ATLAS]):
    s.cycles.samples = 400; s.cycles.use_adaptive_sampling = True; cd.type = 'PANO'; cd.panorama_type = 'EQUIRECTANGULAR'; s.render.resolution_x, s.render.resolution_y = 512, 256; s.render.image_settings.file_format = 'OPEN_EXR'; cam.rotation_euler = (math.pi/2, 0, 0); cd.clip_start = .004
    hide = lambda gs, v: [setattr(o, 'hide_render', v) for g in gs for o in G[g]]
    for nm, at, gs in (('lid', C-N*.09, []), ('deck', Vector((0, -.02, DESK+.075)), ['keys']), ('mug', MUG+Vector((0, 0, .055)), ['mug', 'metal']), ('desk', Vector((.10, .12, DESK+.12)), ['white', 'black', 'pawn', 'lamp', 'body', 'body_back', 'lid', 'dark', 'keys', 'screen', 'mug', 'metal']), ('chess', CHESS+Vector((0, 0, .045)), ['white', 'black', 'pawn'])):
        hide(gs, True); bpy.data.objects['LampBulb'].hide_render = nm == 'desk'; bpy.data.objects['ScreenGlow'].hide_render = nm == 'desk'; cam.location = at; s.render.filepath = f'{OUT}/env-{nm}.exr'; t = time.time(); bpy.ops.render.render(write_still=True); hide(gs, False); i = bpy.data.images.load(s.render.filepath, check_existing=False); i.colorspace_settings.name = 'Non-Color'; a = np.empty(512*256*4, np.float32); i.pixels.foreach_get(a); np.save(f'{OUT}/env-{nm}.npy', a.reshape(256, 512, 4)[::-1, :, :3].astype(np.float16)); bpy.data.images.remove(i); print(f'ПАНОРАМА {nm} {time.time()-t:.1f}с', flush=True)
# ---------- геометрия: один меш на материал ----------
def join(name, gs):
    obs = [o for g in gs for o in G[g]]
    for o in obs:
        me = o.data
        for u in [u.name for u in me.uv_layers if u.name != 'bake' and not (name in ('Desk', 'Screen') and u.name == 'UVMap')]: me.uv_layers.remove(me.uv_layers[u])
        if 'oco' in me.attributes: me.attributes.remove(me.attributes['oco'])
        me.materials.clear(); me.materials.append(EX.setdefault(name, bpy.data.materials.new('m'+name)))
        if name == 'Desk': me.uv_layers['UVMap'].active = True
    sel(obs); bpy.ops.object.join() if len(obs) > 1 else None; o = bpy.context.view_layer.objects.active; o.name = o.data.name = name
    if name != 'Pawn': bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return o
EX = {}; ex = [join(n, g) for n, g in (('Laptop', ['body', 'body_back']), ('Lid', ['lid', 'dark']), ('Keys', ['keys']), ('Screen', ['screen']), ('Mug', ['mug', 'metal']), ('Chess', ['board', 'white', 'black']), ('Pawn', ['pawn']), ('Room', ['room', 'books']), ('Props', ['props', 'lamp']), ('Desk', ['desk']))]
sel(ex); bpy.ops.export_scene.gltf(filepath=f'{OUT}/scene.glb', export_format='GLB', use_selection=True, export_yup=True, export_apply=False, export_materials='PLACEHOLDER', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_tangents=False, export_animations=False)
json.dump(dict(sizes=info, bulb=list(bulb), cams={k: list(v) for k, v in CAM.items()}, screen=dict(o=list(HINGE), up=list(UP), n=list(N), h0=SCR_0, w=SCR_W, h=SCR_H)), open(f'{OUT}/info.json', 'w')); print('ГОТОВО', {o.name: len(o.data.polygons) for o in ex}, os.path.getsize(f'{OUT}/scene.glb')//1024, 'КБ', f'{time.time()-t0:.0f}с', flush=True)
