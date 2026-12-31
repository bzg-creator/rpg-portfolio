"""Сцена рабочего стола лендинга для Blender (bpy). Метры; ось X — вправо, Y — от посетителя, Z — вверх.
В three.js: (x, y, z) → (x, z, −y). Экран, кружка и доска стоят там же, где их ждёт src/landing/DeskWorld.ts."""
import bpy, bmesh, math, os, json, random
from mathutils import Vector, Matrix, noise
ROOT = os.path.abspath(f'{os.path.dirname(os.path.abspath(__file__))}/../..'); W = f'{ROOT}/work/desk3d'; PH = f'{W}/ph'; TEX = f'{W}/tex'
TAU = math.tau; DESK = 0.75
DESK_W, DESK_D = 1.9, 0.92
MUG = Vector((-0.268, 0.150, DESK)); CHESS = Vector((0.345, 0.285, DESK)); CHESS_YAW = -0.42; SQ = 0.0245
# ноутбук 16″: корпус 357×248 мм, экран 344,9×215,6 мм
LW, LD, LH, FEET, LR = 0.3570, 0.2480, 0.0112, 0.0014, 0.0125
HINGE = Vector((0, 0.1185, DESK+FEET+LH-0.0008)); LEAN = math.radians(20)
UP = Vector((0, math.sin(LEAN), math.cos(LEAN))); N = Vector((0, -math.cos(LEAN), math.sin(LEAN)))
SCR_W, SCR_H, SCR_0 = 0.3449, 0.2156, 0.0252
LAMP_AIM = Vector((-0.10, -0.02, DESK))

G = {}                                   # группы запекания: имя → объекты
def grp(name, *obs):
    for o in obs: G.setdefault(name, []).append(o); o['grp'] = name
    return obs[0] if len(obs) == 1 else obs

# ---------- материалы ----------
def pbr(name, color=(.8, .8, .8), rough=.5, metal=0, coat=0, emit=None, spec=.5):
    m = bpy.data.materials.new(name); m.use_nodes = True; I = m.node_tree.nodes['Principled BSDF'].inputs
    I['Base Color'].default_value = (*color, 1); I['Roughness'].default_value = rough; I['Metallic'].default_value = metal; I['Coat Weight'].default_value = coat; I['Coat Roughness'].default_value = .08; I['Specular IOR Level'].default_value = spec
    if emit: I['Emission Color'].default_value = (*emit[:3], 1); I['Emission Strength'].default_value = emit[3]
    return m
def nd(m, t, **kw):
    n = m.node_tree.nodes.new(t)
    for k, v in kw.items():
        if k.startswith('i_'): n.inputs[k[2:].replace('_', ' ')].default_value = v
        else: setattr(n, k, v)
    return n
def ln(m, a, b): m.node_tree.links.new(a, b)
def bs(m): return m.node_tree.nodes['Principled BSDF'].inputs
def img(path, data=False):
    i = bpy.data.images.load(path, check_existing=True); i.colorspace_settings.name = 'Non-Color' if data else 'sRGB'; return i
def srgb(h): return tuple(((c/255+.055)/1.055)**2.4 if c > 10 else c/255/12.92 for c in (int(h[i:i+2], 16) for i in (0, 2, 4)))
def ph_wood(name, tex, scale=(1, 1), rot=0, tint=(1, 1, 1), gain=1.0, rough=(.35, .6), bump=.4, coat=0, coord='Object'):
    """Шпон Poly Haven по координатам объекта (1 плитка = 1 м при scale 1)."""
    m = pbr(name, coat=coat); t = nd(m, 'ShaderNodeTexCoord'); mp = nd(m, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = (*scale, 1); mp.inputs['Rotation'].default_value = (0, 0, rot); ln(m, t.outputs[coord], mp.inputs[0])
    d = nd(m, 'ShaderNodeTexImage', image=img(f'{PH}/{tex}/Diffuse.jpg')); r = nd(m, 'ShaderNodeTexImage', image=img(f'{PH}/{tex}/Rough.jpg', True)); n = nd(m, 'ShaderNodeTexImage', image=img(f'{PH}/{tex}/nor_gl.jpg', True))
    for x in (d, r, n): ln(m, mp.outputs[0], x.inputs[0])
    mul = nd(m, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); mul.inputs[0].default_value = 1; mul.inputs[7].default_value = (*[c*gain for c in tint], 1); ln(m, d.outputs[0], mul.inputs[6]); ln(m, mul.outputs[2], bs(m)['Base Color'])
    mr = nd(m, 'ShaderNodeMapRange'); mr.inputs[3].default_value, mr.inputs[4].default_value = rough; ln(m, r.outputs[0], mr.inputs[0]); ln(m, mr.outputs[0], bs(m)['Roughness'])
    nm = nd(m, 'ShaderNodeNormalMap', i_Strength=bump); ln(m, n.outputs[0], nm.inputs['Color']); ln(m, nm.outputs[0], bs(m)['Normal']); return m

# ---------- геометрия ----------
def mesh(name, v, f, mat=None, smooth=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(p) for p in v], [], f); me.validate(); me.update()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    if smooth: me.polygons.foreach_set('use_smooth', [True]*len(me.polygons))
    if mat: me.materials.append(mat)
    return o
def flat_shade(o, ang=30):
    """Гладкая заливка с жёсткими рёбрами круче ang градусов (нормали уходят в glTF)."""
    bpy.context.view_layer.objects.active = o; bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(ang), keep_sharp_edges=True); return o
def rrect(w, d, r, n=10):
    """Скруглённый прямоугольник против часовой, центр в нуле. Углы чуть «квадратнее» окружности, как у корпусов ноутбуков."""
    p = []
    for sx, sy, a0 in ((1, 1, 0), (-1, 1, 1), (-1, -1, 2), (1, -1, 3)):
        for k in range(n+1):
            a = (a0 + k/n)*math.pi/2; c, s = math.cos(a), math.sin(a); e = 2/2.35
            p.append((sx*(w/2-r) + math.copysign(abs(c)**e, c)*r, sy*(d/2-r) + math.copysign(abs(s)**e, s)*r))
    return p
def loft(name, rings, mat, cap=(True, True), T=None):
    """Поверхность через кольца точек [(x, y, z)…] одинаковой длины; T — матрица."""
    v, f, n = [], [], len(rings[0])
    for r in rings: v += [T @ Vector(p) if T else Vector(p) for p in r]
    for i in range(len(rings)-1):
        for k in range(n): j = (k+1) % n; f.append((i*n+k, i*n+j, (i+1)*n+j, (i+1)*n+k))
    if cap[0]: f.append(tuple(range(n))[::-1])
    if cap[1]: f.append(tuple(range((len(rings)-1)*n, len(rings)*n)))
    return mesh(name, v, f, mat)
def slab(name, w, d, r, prof, mat, T=None, n=10, cap=(True, True)):
    """Плита: prof — [(отступ внутрь, z)] снизу вверх."""
    return loft(name, [[(x, y, z) for x, y in rrect(w-2*i, d-2*i, max(r-i, 1e-4), n)] for i, z in prof], mat, cap, T)
def fillet(z0, z1, rb, rt, n=5):
    """Профиль бортика с радиусами снизу rb и сверху rt."""
    p = [(rb*(1-math.sin(a)), z0+rb*(1-math.cos(a))) for a in (k/n*math.pi/2 for k in range(n+1))]
    return p + [(rt*(1-math.cos(a)), z1-rt*(1-math.sin(a))) for a in (k/n*math.pi/2 for k in range(n+1))]
def lathe(name, prof, mat, seg=96, wob=None):
    v, f, rows = [], [], []
    for r, z in prof:
        if r < 1e-6: rows.append([len(v)]); v.append((0, 0, z)); continue
        rows.append(list(range(len(v), len(v)+seg)))
        for i in range(seg): a = TAU*i/seg; q = r+(wob(a, r, z) if wob else 0); v.append((q*math.cos(a), q*math.sin(a), z))
    for A, B in zip(rows, rows[1:]):
        for i in range(seg):
            j = (i+1) % seg
            if len(A) == 1 and len(B) == 1: break
            if len(A) == 1: f.append((A[0], B[j], B[i]))
            elif len(B) == 1: f.append((A[i], A[j], B[0]))
            else: f.append((A[i], A[j], B[j], B[i]))
    return mesh(name, v, f, mat)
def crom(pts, n=8):
    out = []
    for i in range(len(pts)-1):
        p0, p1, p2, p3 = pts[max(0, i-1)], pts[i], pts[i+1], pts[min(len(pts)-1, i+2)]
        for k in range(n):
            t = k/n; out.append(tuple(.5*((2*b)+(-a+c)*t+(2*a-5*b+4*c-d)*t*t+(-a+3*b-3*c+d)*t**3) for a, b, c, d in zip(p0, p1, p2, p3)))
    return out+[pts[-1]]
def grid_uv(o, rows, seg, width, shift=0):
    """Ровная развёртка тела вращения или трубки одним прямоугольником: rows — [(номера вершин ряда, длина по профилю)], шов у столбца shift."""
    at = {}; uv = o.data.uv_layers.new(name='grid').data
    for ids, l in rows:
        for k, i in enumerate(ids): at[i] = (k if len(ids) > 1 else None, l)
    for p in o.data.polygons:
        ks = [(at[i][0]-shift) % seg for i in p.vertices if at[i][0] is not None]; wrap = max(ks)-min(ks) > seg/2; mid = sum(k+seg if wrap and k < seg/2 else k for k in ks)/len(ks)
        for li, i in zip(p.loop_indices, p.vertices):
            k, l = at[i]; q = mid if k is None else (k-shift) % seg; uv[li].uv = ((q+seg if wrap and k is not None and q < seg/2 else q)/seg*width, l)
def profile_rows(o, seg):
    """Ряды вершин тела вращения (lathe) с длиной по профилю."""
    v = o.data.vertices; i = 0; out = []; l = 0; q = None
    while i < len(v):
        n = 1 if math.hypot(v[i].co.x, v[i].co.y) < 1e-6 else seg; r = sum(math.hypot(v[j].co.x, v[j].co.y) for j in range(i, i+n))/n; z = sum(v[j].co.z for j in range(i, i+n))/n
        l += math.hypot(r-q[0], z-q[1]) if q else 0; q = (r, z); out.append((list(range(i, i+n)), l)); i += n
    return out
def tube(name, pts, rad, mat, seg=20, flat=None, up=(0, 1, 0)):
    """Трубка; rad и flat (сплющивание поперёк) — числа или функции доли длины."""
    v, f, n = [], [], len(pts); P = [Vector(p) for p in pts]; u = Vector(up)
    for i, p in enumerate(P):
        t = (P[min(n-1, i+1)]-P[max(0, i-1)]).normalized(); s = t.cross(u).normalized(); u2 = s.cross(t).normalized(); q = i/(n-1); r = rad(q) if callable(rad) else rad; fl = flat(q) if callable(flat) else (flat or 1)
        for k in range(seg): a = TAU*k/seg; v.append(p + s*math.cos(a)*r + u2*math.sin(a)*r*fl)
    for i in range(n-1):
        for k in range(seg): j = (k+1) % seg; f.append((i*seg+k, (i+1)*seg+k, (i+1)*seg+j, i*seg+j))
    f += [tuple(range(seg)), tuple(range((n-1)*seg, n*seg))[::-1]]; return mesh(name, v, f, mat)
def box(name, sx, sy, sz, at, mat, bevel=.002, seg=2, rot=0):
    o = slab(name, sx, sy, max(bevel, 1e-4), [(bevel, -sz/2), (bevel*.3, -sz/2+bevel*.3), (0, -sz/2+bevel), (0, sz/2-bevel), (bevel*.3, sz/2-bevel*.3), (bevel, sz/2)], mat, n=seg); o.location = at; o.rotation_euler.z = rot; return o
def quad(name, w, h, T, mat):
    o = mesh(name, [T @ Vector(p) for p in ((-w/2, -h/2, 0), (w/2, -h/2, 0), (w/2, h/2, 0), (-w/2, h/2, 0))], [(0, 1, 2, 3)], mat, False)
    uv = o.data.uv_layers.new(name='UVMap'); 
    for l, c in zip(uv.data, ((0, 0), (1, 0), (1, 1), (0, 1))): l.uv = c
    return o
def basis(x, y, z, o): return Matrix(((x.x, y.x, z.x, o.x), (x.y, y.y, z.y, o.y), (x.z, y.z, z.z, o.z), (0, 0, 0, 1)))

# ---------- ноутбук ----------
def laptop():
    K = json.load(open(f'{TEX}/keys.json', encoding='utf8')); z0 = DESK+FEET; top = z0+LH
    alu = pbr('Alu', srgb('c3c6cc'), .40, 1); dark = pbr('Dark', (.012, .012, .013), .5); rub = pbr('Rubber', (.02, .02, .021), .8)
    # корпус: бортик, палуба с вырезом под клавиатуру и канавкой трекпада
    kw, kh = K['w']/1000+.0048, K['h']/1000+.0048; ky = .0385; ty, tw, th = -.0655, .150, .094
    body = slab('Base', LW, LD, LR, fillet(z0, top, .0042, .0009), alu, cap=(True, False)); o1 = [Vector((x, y, top)) for x, y in rrect(LW-.0018, LD-.0018, LR-.0009)]
    well = [Vector((x, y+ky, top)) for x, y in rrect(kw, kh, .0034, 5)]
    bm = bmesh.new()
    def loop(pts): vs = [bm.verts.new(p) for p in pts]; return [bm.edges.new((a, b)) for a, b in zip(vs, vs[1:]+vs[:1])]
    # палуба делится на две полосы: вокруг клавиатуры и ниже, иначе заливка с дырой даёт длинные треугольники
    e = loop(o1)+loop(well); bmesh.ops.triangle_fill(bm, edges=e, use_beauty=True, normal=(0, 0, 1)); me = bpy.data.meshes.new('Deck'); bm.to_mesh(me); bm.free(); deck = bpy.data.objects.new('Deck', me); bpy.context.scene.collection.objects.link(deck); me.materials.append(alu)
    for p in me.polygons:
        if p.normal.z < 0: p.flip()
    wd = .0011; wall = loft('Well', [[(p.x, p.y, top-wd) for p in well], [(p.x, p.y, top) for p in well]], alu, cap=(False, False)); wall.data.flip_normals()
    glow = pbr('WellFloor', (.012, .012, .013), .6, emit=(.86, .93, 1, .012)); floor = mesh('WellFloor', [(p.x, p.y, top-wd) for p in well], [tuple(range(len(well)))], glow, False)
    if floor.data.polygons[0].normal.z < 0: floor.data.flip_normals()
    # клавиши: колпачок чуть сужается кверху, верх с лёгкой фаской
    key = pbr('Key', (.016, .016, .018), .48); L = nd(key, 'ShaderNodeTexImage', image=img(f'{TEX}/legends.png', True)); uvn = nd(key, 'ShaderNodeUVMap', uv_map='keys'); ln(key, uvn.outputs[0], L.inputs[0]); cr = nd(key, 'ShaderNodeMix', data_type='RGBA'); cr.inputs[6].default_value = (.016, .016, .018, 1); cr.inputs[7].default_value = (.75, .77, .8, 1); ln(key, L.outputs[0], cr.inputs[0]); ln(key, cr.outputs[2], bs(key)['Base Color'])
    bs(key)['Emission Color'].default_value = (.82, .91, 1, 1); em = nd(key, 'ShaderNodeMath', operation='MULTIPLY'); em.inputs[1].default_value = .55; ln(key, L.outputs[0], em.inputs[0]); ln(key, em.outputs[0], bs(key)['Emission Strength'])
    v, f = [], []; X0, Y0 = -K['w']/2000, ky+K['h']/2000
    def cap(x0, x1, y0, y1):
        cx, cy, w, h = (x0+x1)/2, (y0+y1)/2, x1-x0, y1-y0; b = len(v); n = 4*4; rings = [(0, top-wd), (.00012, top-.00028), (.00042, top-.00005), (.0011, top)]
        for ins, z in rings:
            for x, y in rrect(w-2*ins, h-2*ins, max(.0016-ins*.6, .0006), 3): v.append((cx+x, cy+y, z))
        for i in range(len(rings)-1):
            for k in range(n): j = (k+1) % n; f.append((b+i*n+k, b+i*n+j, b+(i+1)*n+j, b+(i+1)*n+k))
        f.append(tuple(range(b+(len(rings)-1)*n, b+len(rings)*n)))
    for r, items in enumerate(K['rows']):
        x = 0
        for w, nm in zip(items, K['names'][r]):
            x0 = X0+x*K['pitch']/1000; x1 = x0+(w*K['pitch']-(K['pitch']-K['kw']))/1000; y1 = Y0-r*K['rowh']/1000; y0 = y1-K['kh']/1000
            if nm == '↕': m = (y0+y1)/2; cap(x0, x1, m+.0004, y1); cap(x0, x1, y0, m-.0004)
            elif nm in '←→' and nm: cap(x0, x1, y0, (y0+y1)/2-.0004)
            else: cap(x0, x1, y0, y1)
            x += w
    keys = mesh('Keys', v, f, key); uv = keys.data.uv_layers.new(name='keys')
    for l in keys.data.loops: p = keys.data.vertices[l.vertex_index].co; uv.data[l.index].uv = ((p.x-X0)/(K['w']/1000), 1-(Y0-p.y)/(K['h']/1000))
    flat_shade(keys, 40)
    # трекпад: тёмная канавка и матовое стекло
    T = Matrix.Translation((0, ty, 0)); gr = slab('TrackGroove', tw+.0009, th+.0009, .0046, [(0, top+.00002)], dark, T, 6, (False, True)); pad = slab('Trackpad', tw, th, .0042, [(0, top+.00003), (.0002, top+.00006)], pbr('Pad', srgb('b9bcc2'), .27, .9), T, 6, (False, True))
    # динамики: полосы перфорации по бокам клавиатуры
    sm = pbr('Speaker', srgb('8d9096'), .4, 1); tc = nd(sm, 'ShaderNodeTexCoord'); 
    sp = []
    for s in (-1, 1):
        w, h, p, r = .0215, kh-.004, .00135, .00031; cols, rowsn = int(w/p), int(h/p); vv, ff = [], []; cx = s*(kw/2+(LW/2-kw/2)/2-.0004)
        for i in range(cols):
            for j in range(rowsn):
                a, b2 = cx+(i-(cols-1)/2)*p, ky+(j-(rowsn-1)/2)*p+(p/2 if i % 2 else 0); b = len(vv); vv += [(a+r*math.cos(TAU*k/5), b2+r*math.sin(TAU*k/5), top+.00003) for k in range(5)]; ff.append(tuple(range(b, b+5)))
        sp.append(mesh('Speaker', vv, ff, dark, False))
    # крышка
    T = basis(Vector((1, 0, 0)), UP, N, HINGE); LL, LT = .2480, .0040
    lid = slab('Lid', LW, LL, LR, fillet(-LT, 0, .0020, .0004, 4), alu, T @ Matrix.Translation((0, LL/2, 0))); bez = slab('Bezel', LW-.0022, LL-.0022, LR-.0010, [(0, .00001), (.0001, .0002)], pbr('Bezel', (.004, .004, .005), .12), T @ Matrix.Translation((0, LL/2, 0)), cap=(False, True))
    scr = quad('Screen', SCR_W, SCR_H, T @ Matrix.Translation((0, SCR_0+SCR_H/2, .00032)), pbr('Screen', (0, 0, 0), .1))
    cam = lathe('Webcam', [(0, 0), (.0016, 0)], pbr('Lens', (.01, .012, .03), .05), 16); cam.matrix_world = T @ Matrix.Translation((0, SCR_0+SCR_H+.0033, .0003))
    # шарнир: тёмный цилиндр в прорези между корпусом и крышкой
    hg = tube('Hinge', [(x, HINGE.y+.0012, HINGE.z-.0022) for x in (-.128, .128)], .0044, dark, 20, up=(0, 0, 1)); flat_shade(hg, 40)
    # логотип: полированная вставка заподлицо с крышкой
    cu = bpy.data.curves.new('Logo', 'FONT'); cu.body = 'BZ'; cu.font = bpy.data.fonts.load(f'{W}/fonts/PlayfairLogo.ttf'); cu.size = .050; cu.align_x = 'CENTER'; cu.align_y = 'CENTER'; cu.space_character = .92; cu.resolution_u = 6
    lt = bpy.data.objects.new('Logo', cu); bpy.context.scene.collection.objects.link(lt); bpy.context.view_layer.update(); lm = bpy.data.meshes.new_from_object(lt.evaluated_get(bpy.context.evaluated_depsgraph_get())); bpy.data.objects.remove(lt)
    logo = bpy.data.objects.new('Logo', lm); bpy.context.scene.collection.objects.link(logo); lm.materials.clear(); lm.materials.append(pbr('LogoMat', srgb('f2f3f5'), .16, 1)); xs = [q.co.x for q in lm.vertices]; ys = [q.co.y for q in lm.vertices]
    lm.transform(T @ Matrix.Translation((0, LL*.5, -LT-.00005)) @ Matrix.Rotation(math.pi, 4, 'Y') @ Matrix.Translation((-(min(xs)+max(xs))/2, -(min(ys)+max(ys))/2, 0)))
    # разъёмы и ножки
    ports = []
    def port(side, y, w, h, tongue=True):
        x = side*(LW/2+.00002); z = z0+LH*.52; R = Matrix.Translation((x, y, z)) @ Matrix.Rotation(side*math.pi/2, 4, 'Y') @ Matrix.Rotation(math.pi/2, 4, 'Z')
        a = slab('Port', w, h, min(w, h)/2*.98, [(0, 0)], dark, R, 6, (False, True)); ports.append(a)
        rim = slab('PortRim', w+.0005, h+.0005, min(w, h)/2+.0002, [(0, -.00001)], pbr('PortRim', srgb('b9bcc2'), .2, 1), R, 6, (False, True)); ports.append(rim)
        if tongue: ports.append(slab('Tongue', w*.72, h*.2, h*.08, [(0, .00002)], pbr('Tongue', (.12, .12, .13), .4, .6), R, 2, (False, True)))
    port(1, .088, .0089, .0031); port(1, .070, .0089, .0031); port(1, .046, .0150, .0050); port(1, .022, .0035, .0035, False); port(-1, .088, .0089, .0031); port(-1, .070, .0089, .0031); port(-1, .040, .0240, .0022, False)
    feet = [slab('Foot', .024, .008, .0038, [(.0006, DESK), (0, DESK+.0006), (0, z0+.002)], rub, Matrix.Translation((x, y, 0)), 5) for x in (-.145, .145) for y in (-.106, .106)]
    for o in (body, lid): flat_shade(o, 35)
    grp('body', body, deck, wall, pad, hg, *feet); grp('lid', lid, logo); grp('dark', gr, bez, cam, *sp, *ports); grp('keys', keys, floor); grp('screen', scr)
    return dict(screen=scr)

# ---------- кружка ----------
def glaze():
    """Реактивная глазурь: петроль, у кромки и на рёбрах пробивает бронза, низ — голая глина."""
    m = pbr('Glaze', rough=.16, coat=.35); t = nd(m, 'ShaderNodeTexCoord'); s = nd(m, 'ShaderNodeSeparateXYZ'); ln(m, t.outputs['Object'], s.inputs[0])
    n1 = nd(m, 'ShaderNodeTexNoise', i_Scale=34.0, i_Detail=7.0, i_Roughness=.62); mp = nd(m, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = (1, 1, .42); ln(m, t.outputs['Object'], mp.inputs[0]); ln(m, mp.outputs[0], n1.inputs['Vector'])
    zz = nd(m, 'ShaderNodeMath', operation='MULTIPLY_ADD'); zz.inputs[1].default_value = .030; ln(m, n1.outputs['Fac'], zz.inputs[0]); ln(m, s.outputs['Z'], zz.inputs[2])
    mr = nd(m, 'ShaderNodeMapRange'); mr.inputs[1].default_value = .015; mr.inputs[2].default_value = .107; ln(m, zz.outputs[0], mr.inputs[0]); r = nd(m, 'ShaderNodeValToRGB'); e = r.color_ramp.elements
    e[0].position = 0; e[0].color = (.006, .034, .040, 1); e[1].position = 1; e[1].color = (.33, .145, .040, 1)
    for p, c in ((.30, (.012, .062, .062)), (.62, (.030, .118, .108)), (.84, (.060, .150, .118)), (.93, (.20, .135, .060))): k = e.new(p); k.color = (*c, 1)
    ln(m, mr.outputs[0], r.inputs[0])
    sp = nd(m, 'ShaderNodeTexVoronoi', i_Scale=420.0); ln(m, t.outputs['Object'], sp.inputs['Vector']); th = nd(m, 'ShaderNodeMapRange'); th.inputs[1].default_value = .10; th.inputs[2].default_value = .22; th.inputs[3].default_value = 1; th.inputs[4].default_value = 0; ln(m, sp.outputs['Distance'], th.inputs[0])
    n3 = nd(m, 'ShaderNodeTexNoise', i_Scale=160.0); ln(m, t.outputs['Object'], n3.inputs['Vector']); gate = nd(m, 'ShaderNodeMapRange'); gate.inputs[1].default_value = .55; gate.inputs[2].default_value = .62; ln(m, n3.outputs['Fac'], gate.inputs[0]); mu = nd(m, 'ShaderNodeMath', operation='MULTIPLY'); ln(m, th.outputs[0], mu.inputs[0]); ln(m, gate.outputs[0], mu.inputs[1])
    mx = nd(m, 'ShaderNodeMix', data_type='RGBA'); mx.inputs[7].default_value = (.035, .020, .010, 1); ln(m, mu.outputs[0], mx.inputs[0]); ln(m, r.outputs[0], mx.inputs[6]); ln(m, mx.outputs[2], bs(m)['Base Color'])
    bp = nd(m, 'ShaderNodeBump', i_Strength=.10, i_Distance=.0006); ln(m, n1.outputs['Fac'], bp.inputs['Height']); ln(m, bp.outputs[0], bs(m)['Normal']); return m
def clay():
    m = pbr('Clay', rough=.85); t = nd(m, 'ShaderNodeTexCoord'); n = nd(m, 'ShaderNodeTexNoise', i_Scale=900.0, i_Detail=3.0); ln(m, t.outputs['Object'], n.inputs['Vector']); r = nd(m, 'ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position = .32; e[0].color = (.235, .140, .085, 1); e[1].position = .66; e[1].color = (.37, .245, .155, 1)
    ln(m, n.outputs['Fac'], r.inputs[0]); ln(m, r.outputs[0], bs(m)['Base Color']); b = nd(m, 'ShaderNodeBump', i_Strength=.25, i_Distance=.0004); ln(m, n.outputs['Fac'], b.inputs['Height']); ln(m, b.outputs[0], bs(m)['Normal']); return m
def mug():
    gl, cl = glaze(), clay(); GZ = .0205; SZ = .0072
    hand = lambda a, r, z: r*(.0035*math.sin(a*2+z*40)+.0022*math.sin(a*3+1.3)) + .00016*math.sin(z*1900)*min(1, max(0, (z-.022)*60))*max(0, min(1, (.080-z)*80))   # рука гончара: чуть неровно и следы пальцев
    out = crom([(.0290, .0012), (.0325, .0030), (.0372, .0100), (.0402, .0200), (.0420, .0360), (.0422, .0540), (.0414, .0720), (.0410, .0860), (.0412, .0905)], 8)
    low = [(0, .0030), (.0255, .0030), (.0262, .0006), (.0285, .0004)] + [p for p in out if p[1] <= GZ]; hi = [(r+.00035*min(1, (z-GZ)/.0012), z) for r, z in out if z > GZ]
    rz = lambda a: .0016*math.sin(a*3+.6)+.0009*math.sin(a*7)     # край глазури неровный: где стекла, где не дошла
    lip = [(.0412-.0015*(1-math.cos(t)), .0905+.0016*math.sin(t)) for t in (k/8*math.pi for k in range(1, 9))]
    inner = crom([(.0381, .0900), (.0376, .0800), (.0384, .0560), (.0380, .0360), (.0350, .0160), (.0270, .0085), (.0001, .0078)], 6); inner = inner[1:-1]+[(0, .0078)]
    a = lathe('MugClay', low + [(low[-1][0]+.0002, GZ+.0022)], cl, 84, hand); b = lathe('MugGlaze', [(low[-1][0]-.0004, GZ-.0015), (low[-1][0]+.0004, GZ-.0006)] + hi + lip + inner, gl, 84, hand)
    for v in b.data.vertices:            # волна нижнего края глазури
        k = max(0, 1-(v.co.z-GZ+.002)/.010)
        if math.hypot(v.co.x, v.co.y) > .036 and v.co.z < .04: v.co.z += rz(math.atan2(v.co.y, v.co.x))*k
    ho = crom([(-.0395, 0, .0745), (-.0500, 0, .0775), (-.0610, 0, .0755), (-.0690, 0, .0660), (-.0705, 0, .0530), (-.0655, 0, .0400), (-.0560, 0, .0305), (-.0400, 0, .0260)], 5)
    h = tube('MugHandle', ho, lambda q: .0050+.0024*(abs(q-.5)*2)**2.4, gl, 18, lambda q: .74, up=(0, 1, 0)); h.data.transform(Matrix.Scale(1, 4))
    for o in (a, b): grid_uv(o, profile_rows(o, 84), 84, TAU*.041, 42)          # шов прячется под ручкой
    grid_uv(h, [(list(range(i*18, i*18+18)), i*.0038) for i in range(len(ho))], 18, .040, 9)
    # пенка: чуть выпуклая у стенки, рисунок латте-арт
    lv = .0800; cr = .0382; cof = lathe('Coffee', [(cr*k/14, lv+.0009*max(0, k/14-.9)*10*.9) for k in range(14, -1, -2)], None, 72); cm = pbr('CoffeeMat', rough=.30, coat=.0); uv = cof.data.uv_layers.new(name='UVMap'); L = Matrix.Rotation(math.radians(-20), 2)
    for l in cof.data.loops: p = cof.data.vertices[l.vertex_index].co; q = L @ Vector((p.x, p.y)); uv.data[l.index].uv = (.5+q.x/cr/2*.985, .5+q.y/cr/2*.985)
    tx = nd(cm, 'ShaderNodeTexImage', image=img(f'{TEX}/latte.png')); u = nd(cm, 'ShaderNodeUVMap', uv_map='UVMap'); ln(cm, u.outputs[0], tx.inputs[0]); ln(cm, tx.outputs[0], bs(cm)['Base Color']); cof.data.materials.append(cm)
    if cof.data.polygons[len(cof.data.polygons)//2].normal.z < 0: cof.data.flip_normals()
    # блюдце
    s0 = crom([(.0300, 0), (.0305, .0016), (.0420, .0030), (.0560, .0058), (.0672, .0106), (.0700, .0128)], 6); s1 = crom([(.0694, .0142), (.0655, .0124), (.0550, .0082), (.0420, .0060), (.0340, .0056), (.0315, .0066), (.0290, .0066), (.0001, .0062)], 6)
    sau = lathe('Saucer', [(0, .0016), (.0270, .0016), (.0276, 0)]+s0+s1[:-1]+[(0, .0062)], gl, 84, lambda a, r, z: r*.004*math.sin(a*2+.4))
    R = Matrix.Translation(MUG) @ Matrix.Rotation(math.radians(-8), 4, 'Z')
    for o in (a, b, h, cof): o.matrix_world = R @ Matrix.Translation((0, 0, SZ-.0008))
    sau.matrix_world = R; so = spoon(); so.matrix_world = R @ so.matrix_world
    grp('mug', a, b, h, cof, sau); grp('metal', so); return cof
def spoon():
    """Чайная ложка на блюдце: чаша и ручка одной лентой."""
    st = pbr('Steel', srgb('cfcac2'), .16, 1); P = []; n = 34
    for i in range(n+1):
        q = i/n; y = -.036+.122*q; wdt = (.0112*math.sqrt(max(0, 1-((q-.13)/.135)**2)) if q < .235 else 0); hw = max(wdt, .0019+.0030*max(0, (q-.55)/.45)**1.3)*(math.sqrt(max(.02, 1-((q-.93)/.07)**2)) if q > .93 else 1) if i else .0012
        e = min(1, max(0, (q-.2)/.3)); dip = -.0044*max(0, 1-((q-.13)/.13)**2); z = .0143+.0016*e*e*(3-2*e)+.0016*math.sin(min(1, max(0, (q-.2)/.47))*math.pi)+.010*max(0, q-.67)**1.5; P.append((y, hw, z, dip))
    v, f, m = [], [], 9
    for y, hw, z, dip in P:
        for k in range(m): u = k/(m-1)*2-1; v.append((u*hw, y, z+dip*(1-u*u)+.0004*(1-u*u)))
    for y, hw, z, dip in P:
        for k in range(m): u = k/(m-1)*2-1; v.append((u*hw*.96, y, z+dip*(1-u*u)-.0009*(1-.5*u*u)))
    o2 = (n+1)*m
    for i in range(n):
        for k in range(m-1): a = i*m+k; f += [(a, a+1, a+m+1, a+m), (o2+a, o2+a+m, o2+a+m+1, o2+a+1)]
        a = i*m; f += [(a, a+m, o2+a+m, o2+a), (a+m-1, o2+a+m-1, o2+a+2*m-1, a+2*m-1)]
    f += [(*range(0, m), *range(o2+m-1, o2-1, -1))[::-1], (*range(n*m, n*m+m), *range(o2+n*m+m-1, o2+n*m-1, -1))]
    o = mesh('Spoon', v, f, st); flat_shade(o, 50); o.data.transform(Matrix.Rotation(math.radians(-100), 4, 'Z') @ Matrix.Translation((.0535, 0, .0002)) @ Matrix.Scale(-1, 4, (0, 1, 0))); o.data.flip_normals(); return o

# ---------- модели Poly Haven ----------
def append(name, objs=None):
    with bpy.data.libraries.load(f'{PH}/{name}/{name}.blend') as (src, dst): dst.objects = [o for o in src.objects if objs is None or o in objs]
    for o in dst.objects:
        if o: bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.update(); return {o.name: o for o in dst.objects if o}
def bake_mesh(o, T=None, ratio=1.0, name=None, drop=('NODES',)):
    """Готовый меш с применёнными модификаторами в мировых координатах, при ratio < 1 упрощённый."""
    for m in list(o.modifiers):
        if m.type in drop: o.modifiers.remove(m)
    bpy.context.view_layer.update(); me = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get()), preserve_all_data_layers=True, depsgraph=bpy.context.evaluated_depsgraph_get()); me.transform((T or Matrix()) @ o.matrix_world); n = bpy.data.objects.new(name or o.name+'_m', me); bpy.context.scene.collection.objects.link(n)
    if ratio < 1:
        d = n.modifiers.new('d', 'DECIMATE'); d.ratio = ratio; bpy.context.view_layer.objects.active = n; bpy.ops.object.select_all(action='DESELECT'); n.select_set(True); bpy.ops.object.modifier_apply(modifier='d')
    return n
def wipe(obs):
    for o in list(obs):
        try: bpy.data.objects.remove(o)
        except ReferenceError: pass

FEN = 'rnbqkb1r/ppp2ppp/4pn2/3p4/2PP4/2N5/PP2PPPP/R1BQKBNR'
def chess():
    """Набор Poly Haven, перекрашенный в клён и орех; позиция — как в уроке тренера. Пешка e2 отдельно: она ходит на e3."""
    A = append('chess_set'); k = SQ/.058; T = Matrix.Translation(CHESS) @ Matrix.Rotation(CHESS_YAW, 4, 'Z')
    light = ph_wood('ChessLight', 'european_walnut_veneer_04', (9, 9), 0, (1.5, 1.28, .95), 1.0, (.30, .5), .1, .25); dark = ph_wood('ChessDark', 'walnut_veneer_02', (9, 9), 0, (.34, .24, .19), 1.0, (.28, .5), .1, .25)
    src = {q: A[f'piece_{n}_white{s}'] for q, n, s in (('p', 'pawn', '_01'), ('n', 'knight', '_01'), ('b', 'bishop', '_01'), ('r', 'rook', '_01'), ('q', 'queen', ''), ('k', 'king', ''))}
    top = CHESS.z+.0170*k; base = {}
    for q, o in src.items(): o.location = (0, 0, 0); o.rotation_euler = (0, 0, 0); base[q] = bake_mesh(o, Matrix.Scale(k, 4), .42 if q != 'n' else .75, 'base_'+q)
    bd = A['board']; b = bake_mesh(bd, T @ Matrix.Scale(k, 4), 1, 'Board'); out = {'w': [], 'b': []}; pawn = None
    for r, line in enumerate(FEN.split('/')):
        f = 0
        for ch in line:
            if ch.isdigit(): f += int(ch); continue
            q = ch.lower(); white = ch.isupper(); o = bpy.data.objects.new(f'Piece_{ch}{f}{r}', base[q].data.copy()); bpy.context.scene.collection.objects.link(o); yaw = ((f*7+r*3) % 5)*.3 if q != 'n' else (math.pi if white else 0)+.35*(1 if f > 3 else -1)
            loc = Vector(((f-3.5)*SQ, (3.5-r)*SQ, .0170*k)); o.matrix_world = T @ Matrix.Translation(loc) @ Matrix.Rotation(yaw, 4, 'Z'); o.data.materials.clear(); o.data.materials.append(light if white else dark)
            if ch == 'P' and f == 4: pawn = o; o.name = 'Pawn'
            else: out['w' if white else 'b'].append(o)
            f += 1
    # доска: клетки из шпона, рамка — орех, тонкая светлая жилка
    m = pbr('BoardMat', rough=.32, coat=.3); t = nd(m, 'ShaderNodeUVMap', uv_map='board'); uv = b.data.uv_layers.new(name='board'); Ti = (T @ Matrix.Scale(k, 4)).inverted()
    for l in b.data.loops: p = Ti @ b.data.vertices[l.vertex_index].co; uv.data[l.index].uv = (p.x/.058+4, p.y/.058+4)
    def tx(n, sc, tint):
        mp = nd(m, 'ShaderNodeMapping'); mp.inputs['Scale'].default_value = (*sc, 1); ln(m, t.outputs[0], mp.inputs[0]); i = nd(m, 'ShaderNodeTexImage', image=img(f'{PH}/{n}/Diffuse.jpg')); ln(m, mp.outputs[0], i.inputs[0]); x = nd(m, 'ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); x.inputs[0].default_value = 1; x.inputs[7].default_value = (*tint, 1); ln(m, i.outputs[0], x.inputs[6]); return x.outputs[2]
    L, D, F = tx('european_walnut_veneer_04', (.11, .163), (1.25, 1.08, .82)), tx('walnut_veneer_02', (.137, .19), (.42, .30, .24)), tx('walnut_veneer_02', (.05, .21), (.26, .18, .145))
    ck = nd(m, 'ShaderNodeTexChecker', i_Scale=1.0); ln(m, t.outputs[0], ck.inputs['Vector']); a = nd(m, 'ShaderNodeMix', data_type='RGBA'); ln(m, ck.outputs['Fac'], a.inputs[0]); ln(m, D, a.inputs[6]); ln(m, L, a.inputs[7])
    s = nd(m, 'ShaderNodeSeparateXYZ'); ln(m, t.outputs[0], s.inputs[0]); d = []
    for ax in 'XY': z = nd(m, 'ShaderNodeMath', operation='SUBTRACT'); z.inputs[1].default_value = 4; ln(m, s.outputs[ax], z.inputs[0]); q = nd(m, 'ShaderNodeMath', operation='ABSOLUTE'); ln(m, z.outputs[0], q.inputs[0]); d.append(q)
    mxx = nd(m, 'ShaderNodeMath', operation='MAXIMUM'); ln(m, d[0].outputs[0], mxx.inputs[0]); ln(m, d[1].outputs[0], mxx.inputs[1])
    def gt(v): g = nd(m, 'ShaderNodeMath', operation='GREATER_THAN'); g.inputs[1].default_value = v; ln(m, mxx.outputs[0], g.inputs[0]); return g.outputs[0]
    c1 = nd(m, 'ShaderNodeMix', data_type='RGBA'); ln(m, gt(4.0), c1.inputs[0]); ln(m, a.outputs[2], c1.inputs[6]); c1.inputs[7].default_value = (.42, .27, .13, 1); c2 = nd(m, 'ShaderNodeMix', data_type='RGBA'); ln(m, gt(4.07), c2.inputs[0]); ln(m, c1.outputs[2], c2.inputs[6]); ln(m, F, c2.inputs[7]); ln(m, c2.outputs[2], bs(m)['Base Color'])
    b.data.materials.clear(); b.data.materials.append(m); wipe(A.values()); wipe(base.values())
    grp('board', b); grp('white', *out['w']); grp('black', *out['b']); grp('pawn', pawn); return pawn

def lamp():
    """Настольная лампа Poly Haven: чёрный лак и латунь, струбцина на левом краю стола, голова над ноутбуком."""
    A = append('desk_lamp_arm_01'); rig = A['rig_lamp']; pb = rig.pose.bones
    clamp = Vector((-.925, .10, DESK+.020)); K = .77
    b = pb['ctrl_top-position']; m = b.matrix.copy(); m.translation = Vector((-.480, -.224, .452)); b.matrix = m; bpy.context.view_layer.update()
    b = pb['ctrl_top_rotation_A']; b.rotation_mode = 'XYZ'; b.rotation_euler = (0, 0, 0); bpy.context.view_layer.update()
    T = Matrix.Translation(clamp) @ Matrix.Rotation(math.radians(180-25-12), 4, 'Z') @ Matrix.Scale(K, 4); obs = [o for n, o in A.items() if o.type == 'MESH' and n.startswith('geo_')]; out = []
    blk = pbr('LampBlack', (.018, .018, .020), .30, 0, .5); brs = pbr('Brass', srgb('b88a45'), .28, 1); wht = pbr('LampInner', (.82, .74, .62), .45); blb = pbr('Bulb', (1, .8, .5), .3, emit=(1, .62, .30, 60))
    for o in obs:
        n = bake_mesh(o, T, .55 if 'head' in o.name else 1, 'L_'+o.name[4:], drop=('NODES', 'WEIGHTED_NORMAL')); out.append(n)
    wipe(A.values()); head = next(o for o in out if o.name == 'L_lamp-head'); me = head.data; c0 = Vector((-.42, -.01, 1.14))
    for o in out:
        old = [p.material_index for p in o.data.polygons]; o.data.materials.clear()
        for m in (blk, brs, wht, blb): o.data.materials.append(m)
        mi = 1 if any(k in o.name for k in ('spring', 'pivot', 'button', 'hook')) and 'base' not in o.name and 'holder' not in o.name else 0
        for p, w in zip(o.data.polygons, old): p.material_index = mi
        if o is head: idx = old
    # голова: острова сетки — колба, цоколь и плафон; внутренняя сторона плафона белая
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); seen = set(); isl = []
    for v in bm.verts:
        if v in seen: continue
        st = [v]; seen.add(v); c = []
        while st:
            x = st.pop(); c.append(x)
            for e in x.link_edges:
                y = e.other_vert(x)
                if y not in seen: seen.add(y); st.append(y)
        isl.append(c)
    isl.sort(key=len, reverse=True); shade, bulb = isl[0], isl[1]; bc = sum((v.co for v in bulb), Vector())/len(bulb); ax = (LAMP_AIM-bc).normalized()
    for f in {f for v in shade for f in v.link_faces}:
        c = f.calc_center_median(); r = c-bc; r -= ax*r.dot(ax)
        if f.normal.dot(r) < 0 and (c-bc).dot(ax) > -.05: f.material_index = 2
    for f in {f for v in bulb for f in v.link_faces}: f.material_index = 3 if idx[f.index] == 1 else 1
    bm.to_mesh(me); bm.free()
    for o in out: grp('lamp', o)
    return bc

# ---------- комната ----------
def emis_photo(name, at, scale, w, h, k):
    """Ночная Астана за стеклом: та же часть снимка, что в nightWindow.ts, как источник холодного света."""
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); o = nt.nodes.new('ShaderNodeOutputMaterial'); e = nt.nodes.new('ShaderNodeEmission'); e.inputs[1].default_value = k; t = nt.nodes.new('ShaderNodeTexImage'); t.image = img(f'{ROOT}/scripts/desk3d/src/astana-night.jpg'); t.extension = 'MIRROR'
    u = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping'); mp.inputs['Scale'].default_value = (w*scale, h*scale*2816/1436, 1); mp.inputs['Location'].default_value = (at[0]-w*scale/2, at[1]-h*scale*2816/1436/2, 0)
    nt.links.new(u.outputs['UV'], mp.inputs[0]); nt.links.new(mp.outputs[0], t.inputs[0]); nt.links.new(t.outputs[0], e.inputs[0]); nt.links.new(e.outputs[0], o.inputs[0]); return m
WINDOWS = [  # x, y, z, поворот, ширина, высота, точка снимка, масштаб, перекладины — те же числа в DeskWorld.ts
    (-1.84, -2.38, 1.47, 180, 1.5, 1.75, (.755, .66), .27, 1), (-2.58, -.88, 1.47, 90, 3.0, 1.75, (.33, .66), .24, 2), (.25, 1.48, 1.27, 0, 3.0, 1.35, (.56, .62), .26, 3)]
def room():
    wall = ph_wood('Wall', 'painted_plaster_wall', (.8, .8), 0, (.155, .175, .235), 1, (.8, .95), .5, 0, 'UV'); warm = ph_wood('WallWarm', 'painted_plaster_wall', (.8, .8), 0, (.20, .165, .135), 1, (.8, .95), .5, 0, 'UV'); fr = pbr('Frame', (.022, .019, .018), .5); wood = ph_wood('ShelfWood', 'walnut_veneer', (1, 1), 0, (.42, .30, .22), 1, (.4, .6), .3)
    def pl(name, w, h, T, m):
        o = quad(name, w, h, T, m)
        for l in o.data.uv_layers[0].data: l.uv = (l.uv[0]*w, l.uv[1]*h)
        return grp('room', o)
    R = lambda x, y, z, rz: Matrix.Translation((x, y, z)) @ Matrix.Rotation(math.radians(rz), 4, 'Z') @ Matrix.Rotation(math.pi/2, 4, 'X')
    # плоскости смотрят внутрь комнаты
    def walled(name, T, w, h, m, hole=None):
        if not hole: return pl(name, w, h, T, m)
        cx, cy, hw, hh = hole; parts = [(-w/2, cx-hw/2, -h/2, h/2), (cx+hw/2, w/2, -h/2, h/2), (cx-hw/2, cx+hw/2, -h/2, cy-hh/2), (cx-hw/2, cx+hw/2, cy+hh/2, h/2)]
        for i, (a, b, c, d) in enumerate(parts):
            if b-a > .01 and d-c > .01: pl(f'{name}{i}', b-a, d-c, T @ Matrix.Translation(((a+b)/2, (c+d)/2, 0)), m)
    walled('WBack', R(0, 1.5, 1.5, 0), 5.2, 3.0, wall, (.25, -.23, 3.0, 1.35)); walled('WFront', R(0, -2.4, 1.5, 180), 5.2, 3.0, warm, (1.84, -.03, 1.5, 1.75)); walled('WLeft', R(-2.6, -.45, 1.5, 90), 3.9, 3.0, wall, (-.43, -.03, 3.0, 1.75)); walled('WRight', R(2.6, -.45, 1.5, -90), 3.9, 3.0, wall)
    pl('Ceil', 5.2, 3.9, Matrix.Translation((0, -.45, 3.0)) @ Matrix.Rotation(math.pi, 4, 'X'), warm); pl('Floor', 5.2, 3.9, Matrix.Translation((0, -.45, 0)), ph_wood('FloorWood', 'walnut_veneer_02', (.7, .7), 0, (.22, .16, .12), 1, (.4, .6), .3, 0, 'UV'))
    for x, y, z, rz, w, h, at, sc, bars in WINDOWS:
        T = R(x, y, z, rz); q = quad('Glass', w, h, T @ Matrix.Translation((0, 0, -.012)), emis_photo('City', at, sc, w, h, 2.6)); q['win'] = 1
        def bar(bw, bh, px, py, d=.05): o = box('Bar', bw, bh, d, (0, 0, 0), fr, .004); o.matrix_world = T @ Matrix.Translation((px, py, d/2-.01)); grp('room', o)
        bar(w+.08, .045, 0, h/2); bar(.045, h, -w/2, 0); bar(.045, h, w/2, 0)
        for i in range(1, bars+1): bar(.026, h, -w/2+w*i/(bars+1), 0, .036)
        s = box('Sill', w+.12, .20, .034, (0, 0, 0), wood, .006, 3); s.matrix_world = T @ Matrix.Translation((0, -h/2-.012, .09)) @ Matrix.Rotation(-math.pi/2, 4, 'X'); grp('room', s)
    # льняная штора слева от окна за ноутбуком
    v, f, nx, nz = [], [], 90, 14; random.seed(3); ph = [random.uniform(0, 6) for _ in range(4)]
    for j in range(nz+1):
        z = .10+2.35*j/nz
        for i in range(nx+1):
            u = i/nx; sq = 1-.10*(1-j/nz); x = -1.62+.62*(u-.5)*sq+.31; a = u*TAU*6.5; y = 1.385+.040*math.sin(a+.4*math.sin(z*1.3+ph[0]))+.014*math.sin(a*2.1+ph[1]+z)+.010*math.sin(u*9+ph[2]); v.append((x, y, z))
    for j in range(nz):
        for i in range(nx): a = j*(nx+1)+i; f.append((a, a+1, a+nx+2, a+nx+1))
    cu = mesh('Curtain', v, f, pbr('Linen', (.33, .29, .235), .95)); tl = nd(cu.data.materials[0], 'ShaderNodeBsdfTranslucent'); tl.inputs[0].default_value = (.30, .26, .21, 1); mxs = nd(cu.data.materials[0], 'ShaderNodeMixShader'); mxs.inputs[0].default_value = .25; m = cu.data.materials[0]
    ln(m, m.node_tree.nodes['Principled BSDF'].outputs[0], mxs.inputs[1]); ln(m, tl.outputs[0], mxs.inputs[2]); ln(m, mxs.outputs[0], m.node_tree.nodes['Material Output'].inputs['Surface']); grp('room', cu); rodm = pbr('Rod', srgb('b88a45'), .3, 1); rd = tube('CurtainRod', [(x, 1.385, 2.47) for x in (-1.8, 1.9)], .011, rodm, 12, up=(0, 0, 1)); grp('room', rd)
    # полка с книгами и мягкой подсветкой снизу
    sh = box('Shelf', 1.30, .24, .034, (-.30, -2.27, 1.545), wood, .004); grp('room', sh); led = pbr('Led', (1, .7, .4), .5, emit=(1, .56, .24, 26)); q = quad('LedStrip', 1.16, .012, Matrix.Translation((-.30, -2.30, 1.526)) @ Matrix.Rotation(math.pi, 4, 'X'), led); grp('room', q)
    A = append('book_encyclopedia_set_01'); T = Matrix.Translation((-.86, -2.36, 1.562)) @ Matrix.Rotation(math.pi, 4, 'Z') @ Matrix.Translation((-.62, 0, 0)); i = 0
    for n, o in sorted(A.items()):
        if o.type != 'MESH' or 'book' not in n or 'Sphere' in n: continue
        if i < 15: b = bake_mesh(o, T, .16, 'Book'); grp('books', b)
        i += 1
    wipe(A.values())
def desk():
    m = ph_wood('DeskWood', 'walnut_veneer_02', (1.0, 1.0), 0, (.80, .56, .42), .80, (.26, .50), .35, .0, 'UV'); T = Matrix.Translation((0, 0, DESK)); o = slab('DeskTop', DESK_W, DESK_D, .022, [(.006, -.036), (.002, -.0345), (0, -.031), (0, -.007), (.0012, -.0030), (.0040, -.0008), (.0075, 0)], m, T, 8); flat_shade(o, 50)
    uv = o.data.uv_layers.new(name='UVMap')
    for p in o.data.polygons:
        for li in p.loop_indices: q = o.data.vertices[o.data.loops[li].vertex_index].co; uv.data[li].uv = (q.x+.95, q.y+.46) if abs(p.normal.z) > .5 else ((q.x+.95, q.y+.46+(DESK-q.z)) if abs(p.normal.y) > abs(p.normal.x) else (q.x+(DESK-q.z), q.y+.46))
    grp('desk', o); st = pbr('LegSteel', (.02, .019, .018), .45, .6)
    for x in (-.80, .80):
        for y in (-.36, .36): l = tube('Leg', [(x, y, DESK-.036), (x*1.06, y*1.06, 0)], lambda q: .021-.007*q, wood_leg(), 20, up=(1, 0, 0)); grp('room', l)
        b = box('Rail', .03, .74, .045, (x, 0, DESK-.062), st, .003); grp('room', b)
_leg = []
def wood_leg():
    if not _leg: _leg.append(ph_wood('LegWood', 'walnut_veneer', (4, 4), 0, (.45, .32, .23), 1, (.4, .6), .2))
    return _leg[0]
def props():
    A = append('potted_plant_04'); T = Matrix.Translation((-.560, .315, DESK)) @ Matrix.Rotation(1.9, 4, 'Z') @ Matrix.Scale(.62, 4)
    for n, o in A.items():
        if o.type == 'MESH': grp('props', bake_mesh(o, T, dict(plant=.9, pot=.35, dirt=1, ground=.5).get(n.split('_')[-1], 1), 'P_'+n[16:]))
    wipe(A.values()); B = append('binder_notebook', ['binder_notebook_closed']); o = B['binder_notebook_closed']; o.location = (0, 0, 0); bpy.context.view_layer.update(); n = bake_mesh(o, Matrix(), .5, 'Notebook'); xs = [v.co for v in n.data.vertices]; c = Vector(((min(p.x for p in xs)+max(p.x for p in xs))/2, (min(p.y for p in xs)+max(p.y for p in xs))/2, min(p.z for p in xs)))
    NB = Matrix.Translation((-.455, -.105, DESK)) @ Matrix.Rotation(math.radians(14), 4, 'Z'); n.data.transform(NB @ Matrix.Translation(-c)); grp('props', n); wipe(B.values()); topz = max(v.co.z for v in n.data.vertices)
    C = append('stationery_supplies', ['stationery_supplies_pen_fancy']); o = C['stationery_supplies_pen_fancy']; o.location = (0, 0, 0); bpy.context.view_layer.update(); p = bake_mesh(o, Matrix(), 1, 'Pen'); ps = [v.co for v in p.data.vertices]; c = sum(((max(q[i] for q in ps)+min(q[i] for q in ps))/2*Vector([1 if j == i else 0 for j in range(3)]) for i in range(3)), Vector()); lo = min(q.z for q in ps)
    p.data.transform(Matrix.Translation((-.440, -.100, topz-.0012-(lo-c.z))) @ Matrix.Rotation(math.radians(74), 4, 'Z') @ Matrix.Translation(-c)); grp('props', p); wipe(C.values())

def lights(bulb):
    s = bpy.context.scene; s.world = bpy.data.worlds.new('w'); s.world.use_nodes = True; bg = s.world.node_tree.nodes['Background']; bg.inputs[0].default_value = (.10, .13, .22, 1); bg.inputs[1].default_value = .0
    def area(name, at, aim, w, h, col, e, vis=False):
        l = bpy.data.lights.new(name, 'AREA'); l.shape = 'RECTANGLE'; l.size, l.size_y = w, h; l.color, l.energy = col, e; o = bpy.data.objects.new(name, l); s.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector(aim)-Vector(at)).to_track_quat('-Z', 'Y').to_euler(); o.visible_camera = vis; o.visible_glossy = False; return o
    l = bpy.data.lights.new('LampBulb', 'POINT'); l.energy = 175; l.color = (1, .62, .33); l.shadow_soft_size = .021; o = bpy.data.objects.new('LampBulb', l); s.collection.objects.link(o); o.location = bulb+(LAMP_AIM-bulb).normalized()*.016
    for x, y, z, rz, w, h, *_ in WINDOWS:   # холодный свет города усиливаем: сам снимок даёт мало
        n = Vector((math.sin(math.radians(rz)), -math.cos(math.radians(rz)), 0)); area('WinLight', Vector((x, y, z))+n*.06, Vector((x, y, z))+n, w*.94, h*.94, (.46, .59, 1), (30.0 if rz == 0 else 16.0)*w*h/4)
    area('RoomFill', (.9, -1.9, 2.5), (0, 0, .8), 1.2, 1.2, (1, .66, .38), 16.0)
    # экран: светит картинкой деревни
    T = basis(Vector((1, 0, 0)), UP, N, HINGE+UP*(SCR_0+SCR_H/2)+N*.0012); q = quad('ScreenGlow', SCR_W, SCR_H, T, None); m = bpy.data.materials.new('ScreenGlow'); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF'].inputs; b['Base Color'].default_value = (0, 0, 0, 1); b['Emission Strength'].default_value = 1.15; t = nd(m, 'ShaderNodeTexImage', image=img(f'{TEX}/screen.png')); ln(m, t.outputs[0], b['Emission Color']); q.data.materials.append(m); q['win'] = 1

def setup(spp=96, denoise=True):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'CUDA'; p.get_devices()
    for d in p.devices: d.use = d.type != 'CPU'
    c = s.cycles; c.device = 'GPU'; c.samples = spp; c.use_adaptive_sampling = True; c.adaptive_threshold = .02; c.use_denoising = denoise; c.denoiser = 'OPENIMAGEDENOISE'; c.denoising_use_gpu = True; c.max_bounces = 8; c.diffuse_bounces = 5; c.glossy_bounces = 4; c.caustics_reflective = False; c.caustics_refractive = False; c.sample_clamp_indirect = 4; c.blur_glossy = 1; c.seed = 3; s.render.use_persistent_data = True
    s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'; s.view_settings.exposure = 0; return s
def build():
    bpy.ops.wm.read_factory_settings(use_empty=True); s = setup(); room(); desk(); laptop(); mug(); chess(); b = lamp(); props(); lights(b); bpy.context.view_layer.update(); return s, b
