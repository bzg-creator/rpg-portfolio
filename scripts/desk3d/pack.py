"""Сборка запечённого в public/landing/desk (системный Python: NumPy, SciPy, Pillow): python scripts/desk3d/pack.py
Карты света: sRGB WebP, яркость делится на range (desk.json). Отражения: 5 панорам × 4 уровня шероховатости в одной картинке."""
import json, math, os, struct, subprocess, sys
import numpy as np
from PIL import Image
from scipy import ndimage as nd
ROOT = os.path.abspath(f'{os.path.dirname(os.path.abspath(__file__))}/../..'); W = f'{ROOT}/work/desk3d'; B = f'{W}/baked'; OUT = f'{ROOT}/public/landing/desk'; os.makedirs(OUT, exist_ok=True)
info = json.load(open(f'{B}/info.json')); meta = {'range': {}}; rng = np.random.default_rng(1); SQUARED = ('room', 'props')
enc = lambda x: np.where(x <= .0031308, x*12.92, 1.055*np.power(np.clip(x, 1e-7, None), 1/2.4)-.055)
def denoise(a, m, k):
    """Мягкий билатеральный фильтр: убирает остаточный шум выборки, края не трогает. k — допуск по яркости; список — проходы с шагом 1, 2, 4…"""
    if not k: return a
    y, x = np.nonzero(m); a = a.copy()
    for i, q0 in enumerate(k if isinstance(k, list) else [k]):
        st = 2**i; r = 2*st; P = lambda q: np.pad(q, ((r, r), (r, r))+((0, 0),)*(q.ndim-2)); L = np.log(np.maximum(a, 1e-4)); LP, MP = P(L), P(m); c = L[y, x]; o = np.zeros_like(c); w = np.zeros(len(y), np.float32)
        for dy in range(0, 2*r+1, st):
            for dx in range(0, 2*r+1, st): q = LP[y+dy, x+dx]; g = np.exp(-((dx-r)**2+(dy-r)**2)/(4.5*st*st)-((q-c)**2).mean(-1)/(2*q0*q0))*MP[y+dy, x+dx]; o += q*g[:, None]; w += g
        a[y, x] = np.exp(o/w[:, None])
    return a
def clean_edges(a, m):
    """Крайние точки островов наполовину сняты мимо поверхности и темнят швы: берём цвет соседа изнутри, если остров шире двух точек."""
    i = nd.binary_erosion(m); d, j = nd.distance_transform_edt(~i, return_indices=True); e = m & ~i & (d < 2.3); a = a.copy(); a[e] = a[j[0][e], j[1][e]]; return a
def dilate(a, m):
    i = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); return a[i[0], i[1]]
def atlas(name, tags, quality, k, cap=None, size=None):
    a = m = None
    for t in tags:
        q = np.load(f'{B}/{name}_{t}.npy').astype(np.float32); c = q[..., :3]; mm = q[..., 3] > .01; c = np.nan_to_num(c); c = nd.median_filter(c, (3, 3, 1)) if name == 'desk' else c; c = clean_edges(c, mm) if name not in ('keys', 'desk') else c; c = denoise(c, mm.astype(np.float32), k)
        a = c if a is None else np.where(mm[..., None] & ~m[..., None], c, a); m = mm if m is None else m | mm
    if name == 'desk': L = a.sum(-1); far = nd.uniform_filter(L, 41); m = m & ~((L < .35*far) & ~nd.binary_opening(L < .35*far, np.ones((9, 9))))
    if name == 'props': t = np.maximum(a.max(-1, keepdims=True), 1e-6); a = np.where(t > .6, a/t*(.6+.16*np.log2(np.maximum(t, .6)/.6)), a)      # плафон и колба: свет в 100 раз ярче комнаты сжимаем, переливы внутри плафона остаются
    R = float(np.percentile(a[m].max(-1), 99.95)); R = min(R, cap or R); a = a*np.minimum(1, R/np.maximum(a.max(-1, keepdims=True), 1e-6)); a = dilate(np.clip(a/R, 0, 1), m); im = enc(np.sqrt(a) if name in SQUARED else a); im = Image.fromarray((np.clip(im+(rng.random(im.shape)-.5)/255*(.9 if name in ('laptop', 'mug', 'room') else 0), 0, 1)*255+.5).astype('uint8'))
    if size: im = im.resize((size, round(size*im.height/im.width/4)*4), Image.LANCZOS)
    im.save(f'{OUT}/{name}.webp', quality=quality, method=6, use_sharp_yuv=True); meta['range'][name] = round(R, 4); print(f'{name}: {im.size}, range {R:.2f}, {os.path.getsize(f"{OUT}/{name}.webp")//1024} КБ', flush=True)
# ---------- отражения ----------
ENV = ['lid', 'deck', 'mug', 'desk', 'chess']; ROUGH = [.10, .25, .42, .60]; EW, EH, PAD = 256, 128, 4
def dirs(w, h): u = (np.arange(w)+.5)/w*2*math.pi-math.pi; v = math.pi/2-(np.arange(h)+.5)/h*math.pi; U, V = np.meshgrid(u, v); return np.stack([np.sin(U)*np.cos(V), np.cos(U)*np.cos(V), np.sin(V)], -1).reshape(-1, 3).astype(np.float32), np.cos(V).ravel().astype(np.float32)
def shrink(a, w, h): return a.reshape(h, a.shape[0]//h, w, a.shape[1]//w, 3).mean((1, 3))
def prefilter(srcs, r):
    """GGX при N = V = R: вес max(n·l, 0) · D(h). Веса одни на все панорамы."""
    w, h, sw, sh = (192, 96, 192, 96) if r < .2 else (96, 48, 128, 64); f = np.stack([nd.zoom(q, (sh/256, sw/512, 1), order=1, grid_mode=True, mode='nearest') if sw == 192 else shrink(q, sw, sh) for q in srcs], 2).reshape(sw*sh, -1)
    Ld, cw = dirs(sw, sh); Od, _ = dirs(w, h); a2 = np.float32((r*r)**2); out = np.empty((len(Od), f.shape[1]), np.float32)
    for i in range(0, len(Od), 768):
        c = Od[i:i+768] @ Ld.T; D = np.maximum(c, 0)*cw/((1+c)*np.float32(.5)*(a2-1)+1)**2; out[i:i+768] = D @ f/D.sum(1, keepdims=True)
    return out.reshape(h, w, len(srcs), 3)
def environments():
    sheet = np.zeros((EH*len(ROUGH), EW*len(ENV), 3), np.float32); srcs = [np.minimum(np.nan_to_num(np.load(f'{B}/env-{n}.npy').astype(np.float32)), 14) for n in ENV]; iw = EW-2*PAD; ih = EH-2*PAD
    for l, r in enumerate(ROUGH):
        p = prefilter(srcs, r)
        for e in range(len(ENV)):
            t = np.stack([nd.zoom(p[:, :, e, c], (ih/p.shape[0], iw/p.shape[1]), order=1, grid_mode=True, mode='grid-wrap') for c in range(3)], -1)
            t = np.pad(t, ((0, 0), (PAD, PAD), (0, 0)), mode='wrap'); sheet[l*EH:(l+1)*EH, e*EW:(e+1)*EW] = np.pad(t, ((PAD, PAD), (0, 0), (0, 0)), mode='edge')
    R = float(np.percentile(sheet, 99.97)); im = Image.fromarray((enc(np.clip(sheet/R, 0, 1))*255+.5).astype('uint8')); im.save(f'{OUT}/env.webp', quality=92, method=6); meta['env'] = dict(names=ENV, rough=ROUGH, pad=[PAD/EW, PAD/EH], range=round(R, 3)); print('отражения', im.size, f'range {R:.2f}', os.path.getsize(f'{OUT}/env.webp')//1024, 'КБ', flush=True)
def wood():
    """Шпон столешницы: цвет уже с тоном из scene.py, плитка 1 м; в альфа-канал не прячем ничего — шероховатость и рельеф отдельно."""
    P = f'{W}/ph/walnut_veneer_02'; dec = lambda x: np.where(x <= .04045, x/12.92, ((x+.055)/1.055)**2.4)
    d = dec(np.asarray(Image.open(f'{P}/Diffuse.jpg').convert('RGB').resize((1536, 1536), Image.LANCZOS))/255.)*np.array([.80, .56, .42])*.80; m = d.max(); Image.fromarray((enc(d/m)*255+.5).astype('uint8')).save(f'{OUT}/wood.webp', quality=82, method=6)
    r = np.asarray(Image.open(f'{P}/Rough.jpg').convert('L').resize((768, 768), Image.LANCZOS))/255.; n = np.asarray(Image.open(f'{P}/nor_gl.jpg').convert('RGB').resize((768, 768), Image.LANCZOS)); s = np.stack([n[..., 0], n[..., 1], (r*255).astype('uint8')], -1); Image.fromarray(s).save(f'{OUT}/wood-surface.webp', quality=80, method=6); meta['wood'] = round(float(m), 4); print('шпон', os.path.getsize(f'{OUT}/wood.webp')//1024, os.path.getsize(f'{OUT}/wood-surface.webp')//1024, 'КБ', flush=True)
def colors(src, dst):
    """В цвете вершин лежат параметры отражения, а не цвет: Blender перевёл их в линейные, возвращаем как было (иначе F0 = 0,04 теряется в 8 битах)."""
    b = bytearray(open(src, 'rb').read()); n = struct.unpack('<I', b[12:16])[0]; j = json.loads(b[20:20+n])
    for m in j['meshes']:
        i = m['primitives'][0]['attributes'].get('COLOR_0')
        if i is None: continue
        a = j['accessors'][i]; assert (a['type'], a['componentType']) == ('VEC4', 5123); o = 28+n+j['bufferViews'][a['bufferView']].get('byteOffset', 0)+a.get('byteOffset', 0); c = np.frombuffer(b, '<u2', a['count']*4, o).reshape(-1, 4).copy(); c[:, :3] = np.round(np.clip(enc(c[:, :3]/65535), 0, 1)*65535); b[o:o+c.nbytes] = c.tobytes()
    open(dst, 'wb').write(b)
JOBS = dict(laptop=(['diff', 'front', 'back'], 90, .10), keys=(['diff'], 86, 0), mug=(['diff', 'front'], 90, .05), chess=(['diff'], 80, .05), room=(['diff'], 95, [.30, .12], .35), props=(['diff'], 88, .05, 1.6), desk=(['light'], 88, [.35, .16, .09, .06], None, 1536))
def glb():
    colors(f'{B}/scene.glb', f'{B}/scene-srgb.glb')
    subprocess.run(f'npx --yes @gltf-transform/cli@4.5.1 optimize "{B}/scene-srgb.glb" "{OUT}/desk.glb" --compress meshopt --join false --flatten false --palette false --instance false --simplify false --prune-attributes false --texture-compress false', shell=True, check=True, cwd=ROOT, stdout=subprocess.DEVNULL); print('модели', os.path.getsize(f'{B}/scene.glb')//1024, '→', os.path.getsize(f'{OUT}/desk.glb')//1024, 'КБ', flush=True)
def job(n):
    if n in JOBS: t, q, k, *cap = JOBS[n]; atlas(n, t, q, k, *cap)
    else: dict(env=environments, wood=wood, glb=glb)[n]()
    return meta
if __name__ == '__main__':
    from multiprocessing import Pool
    todo = sys.argv[1:] or [*JOBS, 'env', 'wood', 'glb']; F = f'{OUT}/desk.json'; meta = json.load(open(F)) if os.path.exists(F) else {'range': {}}
    with Pool(4) as pool:
        for part in pool.imap_unordered(job, todo): meta['range'].update(part['range']); meta.update({k: v for k, v in part.items() if k != 'range'})
    meta['squared'] = list(SQUARED); meta['bulb'] = [round(v, 4) for v in info['bulb']]; meta['cams'] = {k: [round(c, 4) for c in v] for k, v in info['cams'].items()}; json.dump(meta, open(f'{OUT}/desk.json', 'w'), indent=1); print('итого', sum(os.path.getsize(f'{OUT}/{f}') for f in os.listdir(OUT))//1024, 'КБ', flush=True)
