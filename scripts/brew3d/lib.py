"""Сцена заваривания для Cycles. 1 единица = 1 см, стол z = 0, камера смотрит вдоль +Y."""
import bpy, math, os, random
from mathutils import Vector, Matrix, noise
# текстуры и кадры лежат в work/, в репозиторий не идут
HERE = os.path.abspath(f'{os.path.dirname(os.path.abspath(__file__))}/../../work/brew3d')
TAU = math.tau

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = os.environ.get('CY', 'CUDA'); p.get_devices()
    for d in p.devices: d.use = d.type != 'CPU'
    s = bpy.context.scene; s.render.engine = 'CYCLES'; c = s.cycles
    c.device = 'GPU'; c.samples = 96; c.use_adaptive_sampling = True; c.adaptive_threshold = 0.03
    c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_use_gpu = True
    c.max_bounces = 16; c.transmission_bounces = 16; c.glossy_bounces = 6; c.diffuse_bounces = 3; c.volume_bounces = 0; c.transparent_max_bounces = 16
    c.caustics_reflective = False; c.caustics_refractive = True; c.blur_glossy = 1.0; c.sample_clamp_indirect = 6; c.seed = 7
    s.render.use_persistent_data = True
    s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'; s.view_settings.exposure = 0
    return s

def crom(pts, n=8):
    out = []
    for i in range(len(pts) - 1):
        p0, p1, p2, p3 = pts[max(0, i-1)], pts[i], pts[i+1], pts[min(len(pts)-1, i+2)]
        for k in range(n):
            t = k / n
            out.append(tuple(0.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3) for a, b, c, d in zip(p0, p1, p2, p3)))
    return out + [pts[-1]]

def mesh(name, v, f, mat=None, smooth=True, col=None):
    m = bpy.data.meshes.new(name); m.from_pydata(v, [], f); m.validate(); m.update()
    if smooth: m.polygons.foreach_set('use_smooth', [True]*len(m.polygons))
    o = bpy.data.objects.new(name, m); bpy.context.scene.collection.objects.link(o)
    if mat: m.materials.append(mat)
    return o

def lathe(name, prof, mat, seg=128, closed=False, wob=None):
    """prof — (r, z) снаружи против часовой: снизу вверх. closed — замкнутый контур (стенка)."""
    v, f, rows = [], [], []
    for r, z in prof:
        if r < 1e-4: rows.append([len(v)]); v.append((0, 0, z)); continue
        rows.append(list(range(len(v), len(v)+seg)))
        for i in range(seg):
            a = TAU*i/seg; rr = r + (wob(a, r, z) if wob else 0); v.append((rr*math.cos(a), rr*math.sin(a), z))
    pairs = list(zip(rows, rows[1:])) + ([(rows[-1], rows[0])] if closed else [])
    for A, B in pairs:
        for i in range(seg):
            j = (i+1) % seg
            if len(A) == 1 and len(B) == 1: break
            if len(A) == 1: f.append((A[0], B[j], B[i]))
            elif len(B) == 1: f.append((A[i], A[j], B[0]))
            else: f.append((A[i], A[j], B[j], B[i]))
    return mesh(name, v, f, mat)

def wall(prof, t):
    """Стенка толщиной t внутрь по нормали: наружный профиль + внутренний обратно."""
    inner = []
    for i, (r, z) in enumerate(prof):
        a, b = prof[max(0, i-1)], prof[min(len(prof)-1, i+1)]
        dx, dz = b[0]-a[0], b[1]-a[1]; l = math.hypot(dx, dz) or 1
        inner.append((max(0, r - dz/l*t), z + dx/l*t))
    return prof, inner

def vessel(name, prof, t, mat):
    out, inn = wall(prof, t)
    lip = ((out[-1][0]+inn[-1][0])/2, out[-1][1]+t*0.45)
    return lathe(name, out + [lip] + inn[::-1], mat), inn

def at(prof, z):
    for (r0, z0), (r1, z1) in zip(prof, prof[1:]):
        if z0 <= z <= z1 and z1 > z0: return r0 + (r1-r0)*(z-z0)/(z1-z0)
    return prof[-1][0]

def tube(name, pts, rad, mat, seg=20, flat=1.0):
    """Трубка вдоль кривой; rad — число или функция доли длины; flat — сплющить поперёк."""
    v, f, n = [], [], len(pts); P = [Vector(p) for p in pts]; up = None
    for i, p in enumerate(P):
        t = (P[min(n-1, i+1)]-P[max(0, i-1)]).normalized()
        if up is None: up = Vector((0, 1, 0)) if abs(t.y) < .9 else Vector((1, 0, 0))
        side = t.cross(up).normalized(); up = side.cross(t).normalized()
        r = rad(i/(n-1)) if callable(rad) else rad
        for k in range(seg):
            a = TAU*k/seg; v.append(p + side*math.cos(a)*r*flat + up*math.sin(a)*r)
    for i in range(n-1):
        for k in range(seg):
            j = (k+1) % seg; f.append((i*seg+k, (i+1)*seg+k, (i+1)*seg+j, i*seg+j))
    f += [tuple(range(seg)), tuple(range((n-1)*seg, n*seg))[::-1]]
    return mesh(name, v, f, mat)

def box(name, sx, sy, sz, mat, bevel=0.3, seg=6):
    bpy.ops.mesh.primitive_cube_add(size=1); o = bpy.context.object; o.name = name; o.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(scale=True)
    b = o.modifiers.new('b', 'BEVEL'); b.width = bevel; b.segments = seg; b.limit_method = 'NONE'
    o.data.materials.append(mat); o.data.polygons.foreach_set('use_smooth', [True]*len(o.data.polygons)); return o

# ---------- материалы ----------
def pbr(name, color=(.8, .8, .8), rough=.5, metal=0, trans=0, ior=1.45, coat=0, sub=0, emit=None):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    I = b.inputs; I['Base Color'].default_value = (*color, 1); I['Roughness'].default_value = rough; I['Metallic'].default_value = metal
    I['Transmission Weight'].default_value = trans; I['IOR'].default_value = ior; I['Coat Weight'].default_value = coat
    if sub: I['Subsurface Weight'].default_value = sub; I['Subsurface Radius'].default_value = (.4, .25, .15)
    if emit: I['Emission Color'].default_value = (*emit[:3], 1); I['Emission Strength'].default_value = emit[3]
    return m

def nd(m, t, **kw):
    n = m.node_tree.nodes.new(t)
    for k, v in kw.items():
        if k.startswith('i_'): n.inputs[k[2:].replace('_', ' ')].default_value = v
        else: setattr(n, k, v)
    return n
def ln(m, a, b): m.node_tree.links.new(a, b)

def liquid(name, tint, density):
    m = pbr(name, (1, 1, 1), 0, 0, 1, 1.33); v = nd(m, 'ShaderNodeVolumeAbsorption'); v.inputs['Color'].default_value = (*tint, 1); v.inputs['Density'].default_value = density
    ln(m, v.outputs[0], m.node_tree.nodes['Material Output'].inputs['Volume']); return m

def grounds(name, wet):
    m = pbr(name, (.05, .02, .008), .75 - .45*wet, coat=.0); b = m.node_tree.nodes['Principled BSDF']
    t = nd(m, 'ShaderNodeTexCoord'); w = nd(m, 'ShaderNodeTexVoronoi', i_Scale=11.0); r = nd(m, 'ShaderNodeValToRGB')
    d, l = ((.055, .022, .009), (.26, .125, .055)) if not wet else ((.012, .005, .002), (.085, .034, .013))
    r.color_ramp.elements[0].color = (*d, 1); r.color_ramp.elements[1].color = (*l, 1); r.color_ramp.elements[1].position = .9
    bp = nd(m, 'ShaderNodeBump', i_Strength=.9, i_Distance=.09)
    ln(m, t.outputs['Object'], w.inputs['Vector']); ln(m, w.outputs['Color'], r.inputs['Fac']); ln(m, r.outputs[0], b.inputs['Base Color'])
    ln(m, w.outputs['Distance'], bp.inputs['Height']); ln(m, bp.outputs[0], b.inputs['Normal']); return m

def slurry():
    """Мокрая каша с пеной: светло-коричневые пузыри и тёмные крупинки."""
    m = pbr('slurry', (.2, .09, .035), .28); b = m.node_tree.nodes['Principled BSDF']; t = nd(m, 'ShaderNodeTexCoord')
    n = nd(m, 'ShaderNodeTexNoise', i_Scale=1.1, i_Detail=8.0, i_Roughness=.7); r = nd(m, 'ShaderNodeValToRGB')
    e = r.color_ramp.elements; e[0].position = .32; e[0].color = (.03, .011, .004, 1); e[1].position = .72; e[1].color = (.42, .21, .085, 1); k = e.new(.5); k.color = (.17, .07, .024, 1)
    v = nd(m, 'ShaderNodeTexVoronoi', i_Scale=7.0); bp = nd(m, 'ShaderNodeBump', i_Strength=.35, i_Distance=.05)
    ln(m, t.outputs['Object'], n.inputs['Vector']); ln(m, t.outputs['Object'], v.inputs['Vector']); ln(m, n.outputs['Fac'], r.inputs['Fac']); ln(m, r.outputs[0], b.inputs['Base Color'])
    ln(m, v.outputs['Distance'], bp.inputs['Height']); ln(m, bp.outputs[0], b.inputs['Normal']); return m

WETZ = []
def paper(wet=0):
    m = pbr('paper', (.86, .80, .70), .9); b = m.node_tree.nodes['Principled BSDF']; tr = nd(m, 'ShaderNodeBsdfTranslucent'); tr.inputs['Color'].default_value = (.9, .8, .66, 1)
    tp = nd(m, 'ShaderNodeBsdfTransparent'); mx = nd(m, 'ShaderNodeMixShader'); mx.inputs[0].default_value = .5; m2 = nd(m, 'ShaderNodeMixShader'); m2.inputs[0].default_value = .2
    n = nd(m, 'ShaderNodeTexNoise', i_Scale=9.0, i_Detail=6.0); bp = nd(m, 'ShaderNodeBump', i_Strength=.18, i_Distance=.05); ln(m, n.outputs['Fac'], bp.inputs['Height']); ln(m, bp.outputs[0], b.inputs['Normal'])
    t = nd(m, 'ShaderNodeTexCoord'); sx = nd(m, 'ShaderNodeSeparateXYZ'); mr = nd(m, 'ShaderNodeMapRange'); mr.inputs[1].default_value = -.35; mr.inputs[2].default_value = .25
    sub = nd(m, 'ShaderNodeMath', operation='SUBTRACT'); sub.inputs[1].default_value = 0; WETZ.append(sub.inputs[1]); ln(m, t.outputs['Object'], sx.inputs[0]); ln(m, sx.outputs['Z'], sub.inputs[0]); ln(m, sub.outputs[0], mr.inputs[0])
    for sock, dry, wetc in ((b.inputs['Base Color'], (.86, .80, .70, 1), (.40, .25, .135, 1)), (tr.inputs['Color'], (.9, .8, .66, 1), (.50, .32, .17, 1))):
        c = nd(m, 'ShaderNodeMix', data_type='RGBA'); c.inputs[6].default_value = wetc; c.inputs[7].default_value = dry; ln(m, mr.outputs[0], c.inputs[0]); ln(m, c.outputs[2], sock)
    ln(m, b.outputs[0], mx.inputs[1]); ln(m, tr.outputs[0], mx.inputs[2]); ln(m, mx.outputs[0], m2.inputs[1]); ln(m, tp.outputs[0], m2.inputs[2]); ln(m, m2.outputs[0], m.node_tree.nodes['Material Output'].inputs['Surface']); return m

def steel(name='steel', rough=.16, color=(.78, .74, .70)):
    m = pbr(name, color, rough, 1); return m

M = {}
def mats():
    M.update(glass=pbr('glass', (.97, .985, .98), 0, 0, 1, 1.47), plastic=pbr('plastic', (.97, .97, .96), .03, 0, 1, 1.49), black=pbr('black', (.012, .011, .011), .38), gloss=pbr('gloss', (.008, .008, .009), .06, coat=.6),
             steel=steel(), brushed=steel('brushed', .3, (.7, .66, .62)), dry=grounds('dry', 0), wet=grounds('wet', 1), slurry=slurry(), paper=paper(), coffee=liquid('coffee', (.70, .20, .035), .52), weak=liquid('weak', (.86, .52, .17), .30),
             kraft=pbr('kraft', (.36, .215, .115), .82), bean=pbr('bean', (.075, .030, .013), .34), foam=pbr('foam', (.45, .24, .105), .4))
    M['frame'] = pbr('frame', (.060, .036, .026), .42); M['brew'] = liquid('brew', (.9, .58, .2), .22); M['water'] = pbr('water', (1, 1, 1), 0, 0, 1, 1.33)
    b = M['kraft'].node_tree.nodes['Principled BSDF']; n = nd(M['kraft'], 'ShaderNodeTexNoise', i_Scale=.9, i_Detail=5.0, i_Distortion=.8); bp = nd(M['kraft'], 'ShaderNodeBump', i_Strength=.5, i_Distance=.35); ln(M['kraft'], n.outputs[0], bp.inputs['Height']); ln(M['kraft'], bp.outputs[0], b.inputs['Normal'])
    return M

# ---------- предметы ----------
SCALE_H = 2.5
SERVER = crom([(0, 0), (3.6, 0), (5.1, .12), (5.95, .85), (6.0, 1.7), (5.55, 2.75), (5.42, 3.2), (5.5, 3.75), (5.3, 4.5), (4.85, 5.35), (4.75, 5.7), (4.82, 6.2), (4.6, 6.95), (4.2, 7.7), (4.12, 8.0), (4.18, 8.5), (4.0, 9.2), (3.85, 9.8), (3.85, 10.4), (4.05, 11.0)], 6)
DRIP_Z = SCALE_H + 11.1
CUP = crom([(0, 0), (2.6, 0), (3.3, .2), (3.75, 1.1), (4.05, 3), (4.2, 6), (4.25, 9.4)], 8)
PRESS = [(0, 0), (4.1, 0), (4.3, .15), (4.35, .5)] + [(4.35, z) for z in (2, 4, 8, 12, 15)]

def table(s):
    m = pbr('wood', (.2, .1, .05), .45); b = m.node_tree.nodes['Principled BSDF']; t = nd(m, 'ShaderNodeTexCoord'); mp = nd(m, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1/62, 1/62, 1); mp.inputs['Location'].default_value = (.18, .37, 0)
    ln(m, t.outputs['Object'], mp.inputs[0])
    def img(k, nc):
        n = nd(m, 'ShaderNodeTexImage'); n.image = bpy.data.images.load(f'{HERE}/tex/wood_table_001_{k}.jpg'); n.image.colorspace_settings.name = 'Non-Color' if nc else 'sRGB'; ln(m, mp.outputs[0], n.inputs[0]); return n
    hs = nd(m, 'ShaderNodeHueSaturation', i_Value=.62, i_Saturation=.78); ln(m, img('diffuse', 0).outputs[0], hs.inputs['Color']); ln(m, hs.outputs[0], b.inputs['Base Color'])
    r = nd(m, 'ShaderNodeMath', operation='MULTIPLY'); r.inputs[1].default_value = 1.05; ln(m, img('rough', 1).outputs[0], r.inputs[0]); ln(m, r.outputs[0], b.inputs['Roughness'])
    nm = nd(m, 'ShaderNodeNormalMap', i_Strength=.7); ln(m, img('nor_gl', 1).outputs[0], nm.inputs['Color']); ln(m, nm.outputs[0], b.inputs['Normal'])
    return mesh('table', [(-90, -60, 0), (90, -60, 0), (90, 40, 0), (-90, 40, 0)], [(0, 1, 2, 3)], m, False)

def scale_obj():
    o = [box('scale', 15.2, 13, 2.1, M['black'], .7), box('plate', 14.9, 12.7, .3, M['gloss'], .13)]
    o[0].location = (0, -1.6, 1.3); o[1].location = (0, -1.6, 2.37); return o

def server():
    g, inn = vessel('server', SERVER, .2, M['glass']); g.location.z = SCALE_H
    a = math.radians(-14)
    pts = crom([(3.95, 0, 9.4), (5.6, 0, 10.2), (7.9, 0, 9.6), (8.9, 0, 7.6), (8.3, 0, 5.4), (6.9, 0, 4.2), (5.35, 0, 4.1)], 10)
    h = tube('shandle', pts, lambda t: .42 + .12*abs(t-.5), M['glass'], 24); h.location.z = SCALE_H; h.rotation_euler.z = a
    return [g, h], inn

def fill(name, inn, z0, level, mat, eps=.02):
    """Жидкость чуть заходит в стекло — так Cycles верно считает границу."""
    p = [(r+eps if r else 0, z) for r, z in inn if z < level and z >= z0 - 1e-3]
    if not p or p[0][0] > 0: p = [(0, z0)] + [(at(inn, z0)+eps, z0)] + p
    r = at(inn, level)+eps
    p += [(r, level+.06), (r-.12, level+.012), (r-.35, level), (0, level)]
    return lathe(name, p, mat)

def dripper():
    z0, z1, r0, r1 = .5, 8.3, 1.15, 5.75
    out = [(r0, z0-.9), (r0, z0)] + [(r0+(r1-r0)*k/12, z0+(z1-z0)*k/12) for k in range(1, 13)] + [(r1+.12, z1+.18)]
    _, inn = wall(out, .22); o = [lathe('cone', out + [(r1-.05, z1+.3)] + inn[::-1], M['plastic'], 160, True)]
    o.append(lathe('foot', [(1.2, .2), (5.2, .05), (5.7, -.12), (5.75, 0), (5.25, .32), (1.25, .5)], M['plastic'], 128, True))
    o.append(lathe('skirt', [(3.7, -.75), (3.85, -.75), (3.85, .15), (3.7, .15)], M['plastic'], 96, True))
    for i in range(16):   # спиральные рёбра
        pts = []
        for k in range(22):
            t = k/21; r = r0 + (r1-r0)*(.12+.86*t) - .27; a = TAU*i/16 + 1.25*t; pts.append((r*math.cos(a), r*math.sin(a), z0+(z1-z0)*(.12+.86*t)))
        o.append(tube('rib', pts, .085, M['plastic'], 8))
    a = math.radians(-14)
    h = tube('dhandle', crom([(4.7, 0, 7.0), (6.6, 0, 7.5), (8.3, 0, 6.5), (8.3, 0, 4.6), (6.6, 0, 3.3), (3.0, 0, 3.0)], 10), .36, M['plastic'], 20); h.rotation_euler.z = a; o.append(h)
    return o

FILT = [(.15, .75), (5.62, 8.55), (6.15, 9.35)]
def filt():
    v, f = [], []; S = 144
    for k in range(26):
        t = k/25; r = .12 + 6.0*t; z = .72 + 8.65*t
        for i in range(S):
            a = TAU*i/S; rr = r*(1 + .008*math.sin(3*a+1) + .006*math.sin(7*a)*t); v.append((rr*math.cos(a), rr*math.sin(a), z + .05*math.sin(2*a)*t))
    for k in range(25):
        for i in range(S): j = (i+1) % S; f.append((k*S+i, k*S+j, (k+1)*S+j, (k+1)*S+i))
    o = mesh('filter', v, f, M['paper']); m = o.modifiers.new('s', 'SOLIDIFY'); m.thickness = .03
    a = 2.5; seam = tube('seam', [((.2+6.0*t)*math.cos(a), (.2+6.0*t)*math.sin(a), .72+8.65*t) for t in [i/20 for i in range(1, 21)]], .06, M['paper'], 6, 4)
    return [o, seam]
def cone_r(z): return max(.05, .12 + 6.0*(z-.72)/8.65) - .05

def bed(z, mat, water=0, bump=.10, name='bed', dome=0.0, body=None):
    """Верх кофейной постели: неровная поверхность в конусе."""
    R = cone_r(z); v, f = [(0, 0, z+dome)], []; N, S = 34, 96
    for k in range(1, N+1):
        for i in range(S):
            a = TAU*i/S; r = R*k/N; x, y = r*math.cos(a), r*math.sin(a); e = 1-(k/N)**6
            v.append((x, y, z + dome*(1-(k/N)**2) + e*bump*(noise.noise(Vector((x*1.3, y*1.3, z))) + .5*noise.noise(Vector((x*4, y*4, 2))))))
    for i in range(S): f.append((0, 1+i, 1+(i+1) % S))
    for k in range(N-1):
        for i in range(S): j = (i+1) % S; f.append((1+k*S+i, 1+(k+1)*S+i, 1+(k+1)*S+j, 1+k*S+j))
    o = mesh(name, v, f, mat)
    body = lathe(name+'body', [(0, .8), (cone_r(.85), .85), (R, z)], body or mat, 96); return [o, body]

def kettle():
    """Hario Buono: ребристый купол, лебединый носик, чёрная ручка. Начало координат — кончик носика."""
    st = M['steel']; b = [(0, 0), (6.6, 0), (7.15, .18), (7.35, .7)]
    zs = [(7.35, 1.4), (6.95, 3.6), (6.35, 5.7), (5.6, 7.6), (4.9, 9.2)]
    for (r0, z0), (r1, z1) in zip(zs, zs[1:]):  # пояса с канавками
        b += [(r0, z0), (r0+.06, z0+.25), (r0+(r1-r0)*.5+.16, (z0+z1)/2), (r1+.1, z1-.32), (r1-.1, z1-.1)]
    b += [(4.75, 9.35), (4.7, 9.75), (4.85, 9.95), (4.6, 10.05)]
    o = [lathe('kbody', b, st, 160)]
    o.append(lathe('lid', crom([(4.7, 9.95), (4.72, 10.15), (4.3, 10.4), (2.8, 10.85), (1.1, 11.05), (0, 11.08)], 6), st, 128))
    o.append(lathe('knob', crom([(.45, 11.0), (.42, 11.5), (.95, 11.9), (1.1, 12.4), (.8, 12.85), (0, 12.95)], 6), M['black'], 48))
    sp = crom([(-6.6, 0, 2.2), (-8.6, 0, 2.5), (-10.3, 0, 4.3), (-10.9, 0, 6.6), (-11.7, 0, 8.7), (-13.2, 0, 9.9), (-14.9, 0, 9.9), (-15.9, 0, 9.35)], 12)
    o.append(tube('spout', sp, lambda t: .95 - .52*min(1, t*1.25)**.8, st, 28)); o.append(tube('collar', [(-6.3, 0, 2.15), (-7.4, 0, 2.25)], lambda t: 1.35-.3*t, st, 28))
    hd = crom([(3.6, 0, 9.6), (5.2, 0, 12.2), (7.6, 0, 13.4), (10.2, 0, 12.6), (11.3, 0, 10.2), (11.0, 0, 7.0), (10.5, 0, 4.9)], 12)
    o.append(tube('grip', hd[14:], .62, M['black'], 24, 1.5)); o.append(tube('strap', hd[:20], .26, st, 16, 3))
    e = bpy.data.objects.new('kettle', None); bpy.context.scene.collection.objects.link(e)
    for x in o: x.parent = e; x.location = (15.9, 0, -9.35)
    return e, o

def bag_and_beans(n=46):
    random.seed(5); o = []
    v, f = [], []; W, D, H = 4.7, 2.7, 15; NX, NZ = 64, 40     # крафтовый пакет: супер-эллипс, заминается к верху
    for k in range(NZ):
        t = k/(NZ-1); d = D*(1-max(0, (t-.55)/.45)**1.5*.93); w = W*(1+.03*math.sin(t*5))
        for i in range(NX):
            a = TAU*i/NX; c, s = math.cos(a), math.sin(a); x = w*math.copysign(abs(c)**.38, c); y = d*math.copysign(abs(s)**.5, s)
            q = noise.noise(Vector((x*.5, y*.5+k*.05, t*4)))*.22 + noise.noise(Vector((x*1.6, y*1.4, t*11)))*.07
            v.append((x*(1+q*.05), y+q*(1 if s > 0 else -1)*(.3+t), H*t))
    for k in range(NZ-1):
        for i in range(NX): j = (i+1) % NX; f.append((k*NX+i, k*NX+j, (k+1)*NX+j, (k+1)*NX+i))
    b = mesh('bag', v, f, M['kraft']); o.append(b)
    fold = box('fold', 9.7, .9, 1.5, M['kraft'], .25); fold.location = (0, -.35, H-.5); fold.parent = b; o.append(fold)
    tin = box('tin', 9.0, .25, .35, M['black'], .1); tin.location = (0, -.95, H-.45); tin.parent = b; o.append(tin)
    b.location = (-14.6, 10.5, 0); b.rotation_euler.z = .32
    # зерно: половинка эллипсоида с бороздкой
    v, f = [], []; A, B = 24, 14
    for k in range(B+1):
        p = math.pi*k/B
        for i in range(A):
            a = TAU*i/A; x, y, z = .58*math.cos(p), .40*math.sin(p)*math.cos(a), .30*math.sin(p)*math.sin(a)
            if z < 0: z *= .55; z += .16*math.exp(-(y/.055)**2)*math.sin(p)
            v.append((x, y, z))
    for k in range(B):
        for i in range(A): j = (i+1) % A; f.append((k*A+i, k*A+j, (k+1)*A+j, (k+1)*A+i))
    bean = mesh('bean', v, f, M['bean']); bean.location = (0, 0, -50); pos = []
    for i in range(n):
        for _ in range(60):
            a, r = random.uniform(0, TAU), abs(random.gauss(0, 3.4)); x, y = -12.0 + r*math.cos(a)*1.25, -1.5 + r*math.sin(a)
            if all((x-p)**2+(y-q)**2 > 1.0 for p, q in pos) and not (x > -8.4 and y > -7.5): break
        else: continue
        pos.append((x, y)); q = bpy.data.objects.new('b', bean.data); bpy.context.scene.collection.objects.link(q)
        up = random.random() > .45; q.location = (x, y, .18 if up else .31); q.rotation_euler = ((math.pi if up else 0)+random.uniform(-.2, .2), random.uniform(-.15, .15), random.uniform(0, TAU)); q.scale = [random.uniform(.88, 1.1)]*3; o.append(q)
    return o

def area(name, loc, look, size, power, color, sy=None, spread=180):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = power; l.color = color; l.size = size
    l.spread = math.radians(spread)
    if sy: l.shape = 'RECTANGLE'; l.size_y = sy
    o = bpy.data.objects.new(name, l); bpy.context.scene.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(look)-Vector(loc)).to_track_quat('-Z', 'Y').to_euler(); return o

def stage(s, res=1080):
    w = bpy.data.worlds.new('w'); s.world = w; w.use_nodes = True; n = w.node_tree.nodes; bg = n['Background']; bg.inputs[1].default_value = .26
    e = n.new('ShaderNodeTexEnvironment'); e.image = bpy.data.images.load(f'{HERE}/tex/brown_photostudio_02_hdri.hdr'); w.node_tree.links.new(e.outputs[0], bg.inputs[0])
    # камера видит тёмную стену, а не студию
    wall_m = pbr('wall', (.055, .030, .018), .95); wl = mesh('wall', [(-140, 40, -20), (140, 40, -20), (140, 40, 120), (-140, 40, 120)], [(0, 1, 2, 3)], wall_m, False)
    area('key', (-34, -6, 46), (0, 0, 12), 16, 30000, (1, .74, .48)); area('back', (20, 34, 34), (2, 0, 12), 22, 17000, (1, .70, .44), 12, 100)
    area('strip', (-24, -34, 24), (0, 0, 14), 5, 5200, (1, .86, .72), 34); area('halo', (-4, 24, 24), (-4, 40, 21), 16, 7000, (1, .56, .27))
    c = bpy.data.cameras.new('c'); o = bpy.data.objects.new('cam', c); s.collection.objects.link(o); s.camera = o
    el = math.radians(20); d = 118; tgt = Vector((4.4, 0, 18.6)); o.location = tgt + Vector((0, -d*math.cos(el), d*math.sin(el))); o.rotation_euler = (tgt-o.location).to_track_quat('-Z', 'Y').to_euler()
    c.lens = 85; c.sensor_width = 36*50*85/(118*36); c.dof.use_dof = True; c.dof.focus_distance = d-1; c.dof.aperture_fstop = .09
    s.render.resolution_x = s.render.resolution_y = res; return o

def show(objs, on):
    for o in objs: o.hide_render = not on
def drop(objs):
    for o in objs:
        me = o.data; bpy.data.objects.remove(o, do_unlink=True)
        if isinstance(me, bpy.types.Mesh) and me.users == 0: bpy.data.meshes.remove(me)
def shot(s, path, samples=None, region=None, fmt='PNG', alpha=False):
    if samples: s.cycles.samples = samples
    s.render.film_transparent = alpha; s.render.image_settings.file_format = fmt; s.render.image_settings.color_mode = 'RGBA' if alpha else 'RGB'
    s.render.use_border = s.render.use_crop_to_border = bool(region)
    if region: s.render.border_min_x, s.render.border_min_y, s.render.border_max_x, s.render.border_max_y = region
    s.render.filepath = path; bpy.ops.render.render(write_still=True)

def volume_level(inn, z0, ml):
    v, z = 0, z0
    while v < ml and z < 30: z += .02; v += math.pi*at(inn, z)**2*.02
    return z
def set_liquid(m, tint, dens):
    for n in m.node_tree.nodes:
        if n.type == 'VOLUME_ABSORPTION': n.inputs['Color'].default_value = (*tint, 1); n.inputs['Density'].default_value = dens
WEAK, STRONG = ((.90, .58, .20), .22), ((.70, .20, .035), .52)
def brew_tone(k): set_liquid(M['brew'], [a+(b-a)*k for a, b in zip(WEAK[0], STRONG[0])], WEAK[1]+(STRONG[1]-WEAK[1])*k)

def puck(name, r, z0, z1, mat, bump=.12, seed=0):
    """Слой гущи в цилиндре: бугристый верх, ровные бока."""
    N, S = 30, 96; v, f = [(0, 0, z1+bump*noise.noise(Vector((0, 0, seed))))], []
    for k in range(1, N+1):
        for i in range(S):
            a = TAU*i/S; q = r*k/N; x, y = q*math.cos(a), q*math.sin(a); v.append((x, y, z1+bump*(noise.noise(Vector((x*1.2, y*1.2, seed)))+.5*noise.noise(Vector((x*3.5, y*3.5, seed+4))))))
    for i in range(S): f.append((0, 1+i, 1+(i+1) % S))
    for k in range(N-1):
        for i in range(S): j = (i+1) % S; f.append((1+k*S+i, 1+(k+1)*S+i, 1+(k+1)*S+j, 1+k*S+j))
    b = len(v); v += [(r*math.cos(TAU*i/S), r*math.sin(TAU*i/S), z0) for i in range(S)]; l = 1+(N-1)*S
    for i in range(S): j = (i+1) % S; f.append((l+i, b+i, b+j, l+j))
    f.append(tuple(range(b, b+S))[::-1]); return mesh(name, v, f, mat)

def doser():
    """Стальной стаканчик с молотым кофе."""
    p = [(0, 0), (2.4, 0), (2.7, .3), (2.9, 5.6)]; g, _ = vessel('doser', crom(p, 6), .12, M['brushed']); c = puck('dg', 2.55, .3, 4.4, M['dry']); c.parent = g; return [g, c]

def crumbs(n, x0, z0, z1, seed, spread=1.0):
    random.seed(seed); v, f = [], []
    for i in range(n):
        q = random.random()**.8; z = z0+(z1-z0)*q; c = Vector((x0 + (1.5-x0*.0)*q*.9 + random.gauss(0, .22+.5*q*spread), random.gauss(0, .25+.5*q*spread), z)); s = random.uniform(.045, .12); b = len(v)
        R = Matrix.Rotation(random.uniform(0, 6), 3, Vector((random.random(), random.random(), 1)).normalized())
        v += [c+R@Vector(p)*s for p in ((1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1.2), (0, 0, -1.2))]
        f += [tuple(b+k for k in t) for t in ((0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4), (2, 0, 5), (1, 2, 5), (3, 1, 5), (0, 3, 5))]
    return mesh('crumbs', v, f, M['dry'], False)

def spoon():
    h = tube('sh', crom([(0, 0, 1.6), (.1, 0, 5), (.25, 0, 11), (.7, 0, 17)], 10), lambda t: .13+.10*t, M['steel'], 14, 2.0); v, f = [], []; A, B = 28, 12
    for k in range(B+1):
        p = math.pi/2*k/B
        for i in range(A): a = TAU*i/A; v.append((1.25*math.cos(p)*math.cos(a)*(1), -.55*math.sin(p)+.1, 1.75*math.cos(p)*math.sin(a)))
    for k in range(B):
        for i in range(A): j = (i+1) % A; f.append((k*A+i, k*A+j, (k+1)*A+j, (k+1)*A+i))
    b = mesh('sb', v, f, M['steel']); b.modifiers.new('s', 'SOLIDIFY').thickness = .06; b.parent = h; return [h, b]

PR = 4.35
def press():
    """Rondell RDS-1296: стекло в коричневой раме, стальная крышка."""
    fr = M['frame']; prof = crom([(0, .5), (3.9, .5), (4.25, .75), (PR, 1.4)], 6) + [(PR, z) for z in (4, 8, 12, 16, 17.0)] + [(PR+.12, 17.4)]
    g, inn = vessel('pglass', prof, .2, M['glass']); o = [g]; R = PR+.32
    ring = lambda n, z0, z1: lathe(n, [(R-.3, z0), (R-.06, z0-.05), (R, z0+.1), (R, z1-.1), (R-.06, z1+.05), (R-.3, z1)], fr, 128, True)
    o += [ring('r1', .25, 2.0), ring('r2', 13.2, 14.9), lathe('pbase', [(0, .1), (R-.4, .0), (R, .35), (R-.1, .5), (0, .45)], fr, 128)]
    for a0 in (-52, 52, 128, 232):
        a0 = math.radians(a0-90); v, f = [], []; w = .19
        for k in range(2):
            z = (1.8, 13.4)[k]
            for rr in (R, R-.28):
                for i in range(7): a = a0-w+2*w*i/6; v.append((rr*math.cos(a), rr*math.sin(a), z))
        for i in range(6): f += [(i, i+1, 14+i+1, 14+i), (7+i+1, 7+i, 21+i, 21+i+1)]
        f += [(7, 0, 14, 21), (6, 13, 27, 20)]; o.append(mesh('strap', v, f, fr, False))
    h = tube('phandle', crom([(R-.1, 0, 14.0), (6.4, 0, 14.6), (8.3, 0, 14.4), (8.7, 0, 13.4), (8.4, 0, 9.5), (7.7, 0, 6.2), (6.6, 0, 5.6), (R-.1, 0, 5.4)], 10), .55, fr, 20, 1.5); h.rotation_euler.z = math.radians(-14); o.append(h)
    return o, inn
def plunger():
    """Крышка, шток и ситечко — отдельно, чтобы двигать. Начало координат — край стекла."""
    st = M['steel']; lid = [lathe('plid', crom([(PR+.25, .0), (PR+.32, .1), (PR+.32, .9), (PR+.1, 1.15), (2.5, 1.45), (.5, 1.6), (0, 1.6)], 5), st, 128), lathe('pgask', [(PR-.35, -1.3), (PR-.22, -1.25), (PR-.22, .1), (PR-.35, .1)], M['black'], 96, True)]
    rod = [tube('prod', [(0, 0, -15.1), (0, 0, 4)], .19, st, 16), lathe('pknob', crom([(0, 1.7), (.75, 1.7), (.8, 2.1), (1.05, 3.1), (1.25, 3.6), (.9, 3.8), (0, 3.8)], 5), M['frame'], 8), lathe('pmesh', [(0, -15.1), (PR-.27, -15.15), (PR-.22, -15.0), (PR-.27, -14.85), (0, -14.9)], M['brushed'], 128)]
    c = tube('pcoil', [((PR-.38)*math.cos(TAU*i/400)+.0, (PR-.38)*math.sin(TAU*i/400), -14.65+.13*math.sin(i*1.4)) for i in range(400)], .05, st, 6); rod.append(c); return lid, rod

def glass_cup():
    """Стакан с двойными стенками."""
    out = crom([(0, 0), (2.6, 0), (3.0, .2), (3.25, 1.3), (3.85, 3.6), (4.35, 6.4), (4.4, 8.4), (4.2, 10.6), (4.15, 11.8)], 7); a, _ = vessel('cupo', out, .12, M['glass'])
    ino = crom([(0, 1.9), (1.6, 2.0), (2.9, 2.7), (3.6, 4.4), (4.02, 6.6), (4.12, 8.4), (3.98, 10.6), (4.0, 11.7)], 7); b, inn = vessel('cupi', ino, .12, M['glass']); return [a, b], inn
