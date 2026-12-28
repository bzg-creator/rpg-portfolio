"""Рендер слоёв. python render.py <группа…> [--res 1080] [--spp 64] [--only имя]. Готовые файлы пропускаются."""
import sys, os, time, json, re; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from lib import *
from bpy_extras.object_utils import world_to_camera_view as wcv
A = sys.argv[1:]; opt = lambda k, d: type(d)(A[A.index(k)+1]) if k in A else d
RES, SPP, ONLY = opt('--res', 1080), opt('--spp', 64), opt('--only', ''); G = [a for a in A if not a.startswith('--') and not a.replace('.', '').isdigit() and a != ONLY]
OUT = f'{HERE}/out/r{RES}'; os.makedirs(OUT, exist_ok=True)
s = reset(); mats(); cam = stage(s, RES); tab = table(s); sc = scale_obj(); bag = bag_and_beans(); bpy.context.view_layer.update()
P = lambda x, y, z: (lambda q: (round(q.x, 5), round(1-q.y, 5)))(wcv(s, cam, Vector((x, y, z))))
def roi(pts, pad=.012):
    q = [P(*p) for p in pts]; x0, x1 = min(a for a, _ in q)-pad, max(a for a, _ in q)+pad; y0, y1 = min(b for _, b in q)-pad, max(b for _, b in q)+pad
    c = lambda v: min(1, max(0, round(v*RES/4)*4/RES)); return c(x0), c(y0), c(x1), c(y1)
B = SCALE_H; D = DRIP_Z; W = 9.6
R = dict(top=roi([(-6.6, 0, D-1), (W, -2, D-1), (0, 0, D+21)]), cone=roi([(-6.6, 0, D-1), (W, -2, D-1), (0, 6.5, D+9.6)]), srv=roi([(-6.6, -6, B), (W, -2, B), (0, 6, D+.6)]),
         press=roi([(-6, -5, B), (W+.4, -2, B), (0, 0, B+34)]), lid=(lambda q: (q[0], 0, q[2], q[3]))(roi([(-6, -5, B), (W+.4, -2, B), (0, 0, B+34)])), cup=roi([(-5.6, -5, B), (5.8, 0, B), (0, 0, B+30)]), idle=roi([(9.3, 21, 11), (10.6, 0, 0), (30, 0, 0), (12, 8, 24)]), ket=(0.28, 0.0, 1.0, 0.92), drip=roi([(-.6, 0, B), (.6, 0, D+.3)], .004))
R['ket'] = tuple(round(v*RES/4)*4/RES for v in R['ket'])
t0 = time.time(); cnt = 0
def job(name, reg, alpha=False, spp=None):
    global cnt
    p = f'{OUT}/{name}.png'
    if os.path.exists(p) or (ONLY and not re.search(ONLY, name)): return False
    x0, y0, x1, y1 = R[reg] if reg else (0, 0, 1, 1); t = time.time(); shot(s, p, spp or SPP, (x0, 1-y1, x1, 1-y0) if reg else None, alpha=alpha); cnt += 1
    print(f'КАДР {name} {time.time()-t:.1f}с, всего {cnt} за {(time.time()-t0)/60:.1f} мин', flush=True); return True
def need(name): return not os.path.exists(f'{OUT}/{name}.png') and not (ONLY and not re.search(ONLY, name))
ez = lambda t: 1-(1-t)**3
io = lambda t: t*t*(3-2*t)
def lift(objs, z):
    for o in objs:
        if not o.parent: o.location.z = z
def dose_pose(d, t, top):
    """Стаканчик подъезжает, наклоняется, сыплет и уходит. t 0..1."""
    a = io(min(1, t/.2))*(1-io(max(0, (t-.8)/.2))); d[0].location = (-3.4-9*(1-a), 0, top+3.0+3*(1-a)); d[0].rotation_euler.y = math.radians(20+82*a)
    d[1].scale.z = 1-.8*io(min(1, max(0, (t-.2)/.55))); d[1].hide_render = t > .7; return .2 < t < .82

meta = dict(res=RES, regions=R, display=[P(-6.6, -7.75, 2.53), P(6.6, -7.75, 2.53), P(-6.6, -6.35, 2.53)], tip=P(.6, 0, 26.2), rim=[P(0, 0, D+9.35), P(6.12, 0, D+9.35), P(0, -6.12, D+9.35)], slurry=P(0, 0, D+6.4), coneTop=P(0, 0, D+9.35), srvTop=P(0, 0, B+11), pressTop=P(0, 0, B+17), cupTop=P(0, 0, B+11.8), safeL=P(-19.5, 10, 8)[0], safeR=P(29, 21, 6)[0],
            pressBand=[P(0, 0, B+14.9), P(PR+.32, 0, B+14.9), P(0, -PR-.32, B+14.9)], pressBandEnd=P(0, -PR-.32, B+13.2)[1], press=[P(0, 0, B+.9), P(0, 0, B+9.6)], cup=[P(0, 0, B+2.2), P(0, 0, B+9.0)], unit=round(P(1, 0, 10)[0]-P(0, 0, 10)[0], 5))

if 'plate' in G:
    if need('plate'): job('plate', None, spp=SPP*2)
if 'cone' in G or 'server' in G or 'plate' in G:
    sv, inn = server()
    if need('plate-cone'): job('plate-cone', None, spp=SPP*2)
    if 'cone' in G:
        dr = dripper(); fl = filt(); dz = doser(); show(fl+dz, False); lift(fl, D)
        for i in range(32): n = f'drop{i:02d}'; need(n) and (lift(dr, D+12*(1-ez((i+1)/32))), job(n, 'top'))
        lift(dr, D); show(fl, True)
        for i in range(30): n = f'filt{i:02d}'; need(n) and (lift(fl, D+10*(1-ez((i+1)/30))), job(n, 'top'))
        lift(fl, D); show(dz, True)
        for i in range(40):
            n = f'dose{i:02d}'
            if not need(n): continue
            t = (i+1)/40; on = dose_pose(dz, t, D+9.4); g = io(min(1, max(0, (t-.26)/.56))); ex = []
            if g > .03: ex += bed(1.2+4.4*g**.45, M['dry'], bump=.16, dome=.5*(1-g)+.12)
            lift(ex, D)
            if on: ex.append(crumbs(260, -.9, D+11.6, D+1.4+4.4*g**.45, i))
            job(n, 'top'); drop(ex)
        show(dz, False)
        for i in range(16):      # 0 — сухой, 1–5 — намокает и вспухает, 6–14 — вода прибывает, 15 — вода ушла
            n = f'wet{i:02d}'
            if not need(n): continue
            if i <= 5: k = i/5; ex = bed(5.6+.75*k, M['dry'] if i == 0 else M['slurry'], bump=.16, dome=.12+.35*k, body=M['wet'] if i else None); w = 5.6+.75*k if i else -5
            elif i < 15: z = 6.35+(i-5)*.2; ex = bed(z, M['slurry'], bump=.05, body=M['slurry']); w = z+.1
            else: ex = bed(5.3, M['wet'], bump=.14, dome=-.9, body=M['wet']); w = 8.0
            WETZ[0].default_value = w; lift(ex, D); job(n, 'cone'); drop(ex)
        ex = bed(5.3, M['wet'], bump=.14, dome=-.9, body=M['wet']); WETZ[0].default_value = 8.0
        for i in range(30): n = f'lift{i:02d}'; need(n) and (lift(dr+fl+ex, D+15*io((i+1)/30)), job(n, 'top'))
        lift(dr+fl, D); drop(ex); WETZ[0].default_value = 0
    if 'server' in G:
        if 'cone' not in G: dr = dripper(); fl = filt()
        ex = bed(5.6, M['wet'], body=M['wet']); lift(dr+fl+ex, D); show(dr+fl, True); WETZ[0].default_value = 6
        for i in range(26):
            for st in (0, 1):
                n = f'{("srv", "drip")[st]}{i:02d}'
                if not need(n) or (i == 25 and st): continue
                o = []; z = .2
                if i: z = volume_level(inn, .2, i*20); q = fill('cof', inn, .2, z, M['coffee']); q.location.z = B; o.append(q)
                if st: o.append(tube('drip', [(.05*math.sin(k*.9), 0, D-.3-(D-.3-B-z)*k/24) for k in range(25)], lambda t: .15-.06*t+.015*math.sin(t*30), M['coffee'], 14))
                job(n, 'drip' if st else 'srv'); drop(o)
        drop(ex)
    if 'cone' in G or 'server' in G: drop(dr+fl)
    drop(sv)
if 'press' in G or 'plate' in G:
    pr, inn = press(); lift(pr, B)
    if need('plate-press'): job('plate-press', None, spp=SPP*2)
    if 'press' in G:
        lid, rod = plunger(); show(lid+rod, False); dz = doser(); r = PR-.215; FL = 9.4; TOP = B+17.4
        for i in range(48):
            n = f'pdose{i:02d}'
            if not need(n): continue
            t = (i+1)/48; on = dose_pose(dz, t, TOP); g = io(min(1, max(0, (t-.26)/.56))); ex = []
            if g > .03: ex.append(puck('g', r, .72, .8+1.5*g, M['dry'], .25, 3)); lift(ex, B)
            if on: ex.append(crumbs(300, -.9, TOP+2.4, B+.8+1.5*g, i, .7))
            job(n, 'press'); drop(ex)
        show(dz, False)
        def brew(level, crust, sunk, k, fol=None):
            """Напиток до level, корочка crust см сверху, осадок sunk см на дне."""
            brew_tone(k); o = []
            if level > 1.2: o.append(fill('b', inn, .72, level, M['brew']))
            if crust > .05: o.append(puck('cr', r-.03, level-crust*.55, level+crust*.45, M['wet'] if k > .4 else M['slurry'], .14, 3))
            if sunk > .05: o.append(puck('sk', r-.03, .76, .8+sunk, M['wet'], .10, 9))
            lift(o, B); return o
        for i in range(16):
            n = f'pfill{i:02d}'
            if need(n): t = (i+1)/16; ex = brew(1.9+(FL-1.9)*t, 1.5, .5*(1-t), .05+.25*t); job(n, 'press'); drop(ex)
        for i in range(3):
            n = f'psteep{i:02d}'
            if need(n): ex = brew(FL, 1.5, 0, .5+.25*i); job(n, 'press'); drop(ex)
        def lidat(z): lift(lid+rod, TOP+z)
        for nm, cr, sk in (('plid', 1.5, 0), ('plod', .25, 1.1)):
            if any(need(f'{nm}{i:02d}') for i in range(24)):
                ex = brew(FL, cr, sk, 1); show(lid+rod, True)
                for i in range(24): n = f'{nm}{i:02d}'; need(n) and (lidat(20*(1-ez((i+1)/24))), lift(rod, TOP+7.6+20*(1-ez((i+1)/24))), job(n, 'lid'))
                drop(ex); show(lid+rod, False)
        sp = spoon()
        for i in range(72):
            n = f'pstir{i:02d}'
            if not need(n): continue
            t = i/71; a = TAU*2*t; q = min(1, t*1.3); ex = brew(FL, 1.5-1.25*q, 1.1*max(0, t-.3)/.7, 1); e = io(min(1, t/.18))*(1-io(max(0, (t-.84)/.16)))
            sp[0].location = (1.7*math.cos(a), 1.5*math.sin(a), B+FL-2.6+26*(1-e)); sp[0].rotation_euler = (math.radians(6*math.sin(a)), math.radians(8+6*math.cos(a)), a); show(sp, True); job(n, 'press'); drop(ex)
        show(sp, False)
        if any(need(f'plunge{i:02d}') for i in range(44)):
            show(lid+rod, True); lift(lid, TOP)
            for i in range(44):
                n = f'plunge{i:02d}'
                if not need(n): continue
                t = io((i+1)/44); top = 7.6*(1-t); lift(rod, TOP+top); mz = TOP+top-15.1-B; ex = brew(FL, .25*(1-t), max(.5, min(1.35, mz-.8-.05)), 1); job(n, 'press'); drop(ex)
        show(lid+rod, False); drop(lid+rod+dz[::-1]+sp[::-1])
    drop(pr)
if 'cup' in G or 'plate' in G:
    cu, inn = glass_cup(); lift(cu, B)
    if need('plate-cup'): job('plate-cup', None, spp=SPP*2)
    if 'cup' in G:
        dz = doser(); TOP = B+11.8; Z0 = 2.05; FL = 9.2
        def cbrew(level, crust, sunk, k):
            brew_tone(k); o = []
            if level > 2.6: o.append(fill('b', inn, Z0, level, M['brew']))
            if crust > .05: o.append(puck('cr', at(inn, level)-.02, level-crust*.5, level+crust*.5, M['wet'] if k > .4 else M['slurry'], .13, 3))
            if sunk > .05: z = Z0+.25+sunk; o.append(fill('sk', inn, Z0, z, M['wet'], -.03)); o.append(puck('st', at(inn, z)-.05, z-.05, z+.03, M['wet'], .1, 9))
            lift(o, B); return o
        for i in range(48):
            n = f'cdose{i:02d}'
            if not need(n): continue
            t = (i+1)/48; on = dose_pose(dz, t, TOP); g = io(min(1, max(0, (t-.26)/.56))); ex = []
            if g > .03: z = Z0+.2+1.3*g; ex += [fill('sk', inn, Z0, z, M['dry'], -.03), puck('st', at(inn, z)-.05, z-.05, z+.05, M['dry'], .22, 3)]; lift(ex, B)
            if on: ex.append(crumbs(260, -.9, TOP+2.4, B+Z0+.3+1.3*g, i, .6))
            job(n, 'cup'); drop(ex)
        show(dz, False)
        for i in range(16):
            n = f'cfill{i:02d}'
            if need(n): t = (i+1)/16; ex = cbrew(3.5+(FL-3.5)*t, 1.0, .7*(1-t), .05+.25*t); job(n, 'cup'); drop(ex)
        for i in range(3):
            n = f'csteep{i:02d}'
            if need(n): ex = cbrew(FL, 1.0, 0, .5+.25*i); job(n, 'cup'); drop(ex)
        sp = spoon()
        for i in range(72):
            n = f'cstir{i:02d}'
            if not need(n): continue
            t = i/71; a = TAU*2*t; q = min(1, t*1.2); ex = cbrew(FL, 1.0*(1-q), .5*max(0, t-.3)/.7, 1); e = io(min(1, t/.18))*(1-io(max(0, (t-.84)/.16)))
            sp[0].location = (1.5*math.cos(a), 1.3*math.sin(a), B+FL-2.4+26*(1-e)); sp[0].rotation_euler = (math.radians(6*math.sin(a)), math.radians(8+6*math.cos(a)), a); show(sp, True); job(n, 'cup'); drop(ex)
        show(sp, False)
        for i in range(4):
            n = f'csettle{i:02d}'
            if need(n): ex = cbrew(FL, 0, .5+.12*(i+1), 1); job(n, 'cup'); drop(ex)
        drop(dz[::-1]+sp[::-1])
    drop(cu)
IDLE = ((10.4, 21.2, 9.35), -62, 0); POUR = ((.6, 0, 26.2), 0, -32)
if 'kettle' in G:
    k, ko = kettle()
    def pose(t):
        up, ov, tl = io(min(1, t/.62)), io(min(1, max(0, (t-.18)/.62))), io(max(0, (t-.7)/.3)); a, b = IDLE, POUR
        k.location = (a[0][0]+(b[0][0]-a[0][0])*ov, a[0][1]+(b[0][1]-a[0][1])*ov, a[0][2]+(b[0][2]+2.4-a[0][2])*up-2.4*tl); k.rotation_euler = (0, math.radians(b[2]*tl), math.radians(a[1]*(1-ov)))
    pose(0); job('idle', 'idle', spp=SPP*2)
    hid = [o for o in s.objects if o.type == 'MESH' and o not in ko and o.name != 'wall']
    for o in hid: o.visible_camera = False
    [o for o in s.objects if o.name == 'wall'][0].visible_camera = False
    for i in range(48): n = f'ket{i:02d}'; need(n) and (pose(i/47), job(n, 'ket', True))
    show(ko, False)
if 'gear' in G:
    show(sc+bag, False)
    def port(name, objs, c, size, keep=False):
        if need(name):
            d = 118; el = math.radians(17); t = Vector(c); cam.location = t+Vector((0, -d*math.cos(el), d*math.sin(el))); cam.rotation_euler = (t-cam.location).to_track_quat('-Z', 'Y').to_euler(); cam.data.sensor_width = size*85/118; cam.data.dof.focus_distance = d; show(objs, True); job(name, None, spp=SPP*2)
        if not keep: drop([o for o in objs if o.parent]+[o for o in objs if not o.parent])
    o, _ = server(); [setattr(x.location, 'z', 0) for x in o]; port('g-server', o, (1.6, 0, 5.2), 19)
    o = dripper(); lift(o, .75); port('g-dripper', o, (1.2, 0, 4.2), 18)
    fs = []
    for i in range(3): f = filt(); [setattr(x, 'location', (0, 0, -.5+i*.35)) for x in f]; fs += f
    for x in fs: x.rotation_euler = (math.pi, 0, .3); x.location.z = 9.5+x.location.z*.8
    port('g-filter', fs, (0, 0, 4.4), 18)
    sc2 = scale_obj(); led = pbr('led', (0, 0, 0), .5, emit=(1, .86, .68, 5))
    for txt, x in (('0:00', -5.6), ('0.0', 2.9)):
        cu = bpy.data.curves.new('t', 'FONT'); cu.body = txt; cu.size = 1.5; cu.materials.append(led); q = bpy.data.objects.new('t', cu); s.collection.objects.link(q)
        q.location = (x, -7.4, 2.54); q.parent = sc2[1]; q.matrix_parent_inverse = Matrix.Translation(-sc2[1].location); sc2.append(q)
    for x in sc2[:2]: x.rotation_euler.z = -.35
    port('g-scale', sc2, (0, -1.6, .8), 23)
    k, ko = kettle(); k.location = (-13, 4, 9.35); k.rotation_euler.z = math.radians(-18); port('g-kettle', ko, (3.2, 0, 8.6), 36)
    p, inn = press(); l, ro = plunger(); lift(l, 17.4); lift(ro, 21.4); port('g-press', p+l+ro, (1.6, 0, 11), 30)
    c, inn = glass_cup(); q = fill('q', inn, 2.05, 8.8, M['coffee']); port('g-cup', c+[q], (0, 0, 5.6), 18)
    show(bag, True); port('g-beans', bag, (-13.4, 2, 6.6), 25)
if not ONLY: json.dump(meta, open(f'{OUT}/meta.json', 'w'), indent=1)
print('ГОТОВО', cnt, flush=True)
