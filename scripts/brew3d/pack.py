"""Кадры рендера -> webp для сайта и brewFrames.json. python scripts/brew3d/pack.py [папка кадров]"""
import json, os, re, sys
from PIL import Image, ImageDraw, ImageFilter, ImageChops
ROOT = os.path.abspath(f'{os.path.dirname(os.path.abspath(__file__))}/../..')
SRC = sys.argv[1] if len(sys.argv) > 1 else f'{ROOT}/work/brew3d/out/r1080'
OUT = f'{ROOT}/public/coffee/brew'; GEAR = f'{ROOT}/public/coffee/gear'
os.makedirs(OUT, exist_ok=True); os.makedirs(GEAR, exist_ok=True)
REGION = dict(drop='top', filt='top', dose='top', lift='top', wet='cone', srv='srv', drip='drip', ket='ket', pdose='press', pfill='press', psteep='press', plid='lid', plod='lid', pstir='press', plunge='press', cdose='cup', cfill='cup', csteep='cup', cstir='cup', csettle='cup')
m = json.load(open(f'{SRC}/meta.json')); count = {}

def feather(im, px):
    """Мягкие края: кадр ложится на пластину без шва. Там, где серия упирается в край кадра, растушёвка не нужна."""
    a = Image.new('L', im.size, 0); ImageDraw.Draw(a).rectangle([px, px, im.width-px-1, im.height-px-1], fill=255)
    a = a.filter(ImageFilter.GaussianBlur(px/2.2)); im = im.convert('RGBA'); im.putalpha(ImageChops.multiply(im.getchannel('A'), a)); return im

total = 0
for f in sorted(os.listdir(SRC)):
    n = f[:-4]
    if not f.endswith('.png'): continue
    im = Image.open(f'{SRC}/{f}')
    if n.startswith('g-'): p = f'{GEAR}/{n[2:]}.webp'; im.convert('RGB').resize((640, 640), Image.LANCZOS).save(p, quality=84, method=6); continue
    p = f'{OUT}/{n}.webp'; s = re.match(r'([a-z]+)(\d\d)$', n)
    if n.startswith('plate'):
        if n == 'plate': continue
        im.convert('RGB').save(p, quality=86, method=6)
    elif n == 'idle': feather(im, 10).save(p, quality=84, method=6, alpha_quality=80)
    elif s and s[1] in REGION:
        count[s[1]] = max(count.get(s[1], 0), int(s[2])+1)
        (im if s[1] == 'ket' else feather(im, 4 if s[1] == 'drip' else 10)).save(p, quality=78, method=6, alpha_quality=80)
    else: continue
    total += os.path.getsize(p)
m['safe'] = dict(x0=0.055, x1=0.925, y0=0, y1=1)  # от пакета до ручки чайника
for k in ('safeL', 'safeR', 'res'): m.pop(k, None)
m['regions'] = {k: v for k, v in m['regions'].items() if k in set(REGION.values()) | {'idle'}}
m['series'] = {k: dict(region=REGION[k], count=c) for k, c in count.items()}
json.dump(m, open(f'{ROOT}/src/coffee/brewFrames.json', 'w', encoding='utf8'), indent=1)
print(len(count), 'серий,', sum(count.values()), 'кадров,', round(total/1e6, 1), 'МБ', count, m['safe'])
