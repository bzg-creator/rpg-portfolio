"""Рисованные карты для сцены стола (системный Python с Pillow и NumPy): подписи клавиш, рисунок на кофе, глазурь.
python scripts/desk3d/textures.py → work/desk3d/tex"""
import json, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont
W = os.path.abspath(f'{os.path.dirname(os.path.abspath(__file__))}/../../work/desk3d'); T = f'{W}/tex'; os.makedirs(T, exist_ok=True)

# ---------- клавиатура: раскладка в шагах клавиш, 14,5 шага на ряд ----------
RU = dict(zip("QWERTYUIOP[]ASDFGHJKL;'ZXCVBNM,.", 'ЙЦУКЕНГШЩЗХЪФЫВАПРОЛДЖЭЯЧСМИТЬБЮ'))
def row(items): return [(i if isinstance(i, tuple) else (i, 1)) for i in items]
ROWS = [row([('esc', 1.5)] + [f'F{i}' for i in range(1, 13)] + [('power', 1)]),
        row(['`~', '1!', '2@', '3#', '4$', '5%', '6^', '7&', '8*', '9(', '0)', '-_', '=+', ('delete', 1.5)]),
        row([('tab', 1.5)] + list('QWERTYUIOP') + ['[', ']', '\\|']),
        row([('caps lock', 1.75)] + list('ASDFGHJKL') + [';', "'", ('return', 1.75)]),
        row([('shift', 2.25)] + list('ZXCVBNM') + [',', '.', '/?', ('shift', 2.25)]),
        row(['ctrl', 'fn', 'alt', ('cmd', 1.25), ('', 5), ('cmd', 1.25), 'alt', '←', '↕', '→'])]
PITCH, KW, KH, ROWH = 19.05, 16.6, 16.2, 18.7          # мм
KB_W, KB_H = 14.5*PITCH - (PITCH-KW), 5*ROWH + KH
json.dump(dict(rows=[[w for _, w in r] for r in ROWS], names=[[n for n, _ in r] for r in ROWS], pitch=PITCH, kw=KW, kh=KH, rowh=ROWH, w=KB_W, h=KB_H), open(f'{T}/keys.json', 'w', encoding='utf8'), ensure_ascii=False)

def font(size, wght=450, name='Inter'):
    f = ImageFont.truetype(f'{W}/fonts/{name}.ttf', size)
    try: f.set_variation_by_axes([14, wght] if name == 'Inter' else [wght])
    except Exception: pass
    return f
def legends():
    PX = 14.0; im = Image.new('L', (round(KB_W*PX), round(KB_H*PX)), 0); d = ImageDraw.Draw(im)
    big, small, mid = font(66, 420), font(38, 430), font(46, 420)
    for r, items in enumerate(ROWS):
        x = 0.0; y0 = r*ROWH*PX
        for name, w in items:
            x0, x1 = x*PITCH*PX, (x*PITCH + w*PITCH - (PITCH-KW))*PX; y1 = y0 + KH*PX; cx, cy = (x0+x1)/2, (y0+y1)/2; m = 2.3*PX
            if name in RU:
                d.text((x0+m, y0+5.6*PX), name, font=big, fill=255, anchor='ls'); d.text((x1-m, y1-2.4*PX), RU[name], font=mid, fill=205, anchor='rs')
            elif name == 'power': d.ellipse((cx-3.6*PX, cy-3.6*PX, cx+3.6*PX, cy+3.6*PX), outline=120, width=4)
            elif name in ('←', '→'):
                s = -1 if name == '←' else 1; d.polygon([(cx+s*1.7*PX, cy), (cx-s*1.1*PX, cy-1.6*PX), (cx-s*1.1*PX, cy+1.6*PX)], fill=230)
            elif name == '↕':
                for s in (-1, 1): c = cy+s*4.1*PX; d.polygon([(cx, c+s*1.2*PX), (cx-1.6*PX, c-s*1.0*PX), (cx+1.6*PX, c-s*1.0*PX)], fill=230)
            elif len(name) == 2 and name[0] != 'F' and name not in ('fn',):
                d.text((cx, y0+5.4*PX), name[1], font=mid, fill=235, anchor='ms'); d.text((cx, y1-2.8*PX), name[0], font=mid, fill=255, anchor='ms')
            elif name:
                right = r and x > 7 and w > 1
                f = small if len(name) > 1 else big
                if len(name) == 1: d.text((cx, cy), name, font=big, fill=255, anchor='mm')
                elif w == 1: d.text((cx, y1-2.8*PX), name, font=small, fill=235, anchor='ms')
                else: d.text((x1-m if right else x0+m, y1-2.8*PX), name, font=small, fill=235, anchor='rs' if right else 'ls')
            x += w
    im.save(f'{T}/legends.png'); print('клавиши', im.size)

# ---------- латте-арт: «мраморирование» — капли молока и одно движение кувшином ----------
def latte(N=1024):
    y, x = np.mgrid[0:N, 0:N].astype(np.float64); x = (x+.5)/N*2-1; y = 1-(y+.5)/N*2      # y вверх, радиус чашки = 1
    S = .64; x0, y0 = x, y; x, y = x/S, (y-.03)/S; ops = []
    for cy, r, white in [(-.52, .46, 1), (-.44, .25, 0), (-.40, .40, 1), (-.31, .225, 0), (-.27, .36, 1), (-.17, .205, 0), (-.13, .33, 1), (-.02, .19, 0), (.02, .30, 1), (.14, .165, 0), (.18, .28, 1)]: ops.append(('drop', cy, r, white))
    ops.append(('tine', .34, .10))
    X, Y = x.copy(), y.copy(); x, y = x0, y0; rng = np.random.default_rng(4)
    def wob(s, a): # плавное дрожание руки
        g = np.zeros((N, N)); 
        for k in range(1, 5): p = rng.uniform(0, 6.28, 4); g += np.sin(X*k*s+p[0])*np.cos(Y*k*s+p[1])/k
        return g*a
    X, Y = X + wob(2.2, .012), Y + wob(2.2, .012)
    # сжать узор книзу: лепестки тюльпана уже к хвостику
    white = np.zeros((N, N)); done = np.zeros((N, N), bool)
    for op in ops[::-1]:
        if op[0] == 'tine': _, a, l = op; Y = Y - a*l/(np.abs(X)+l)*np.clip((Y+1.15)/1.0, 0, 1)
        else:
            _, cy, r, w = op; dx, dy = X, Y-cy; d2 = dx*dx+dy*dy; ins = (d2 < r*r) & ~done
            white[ins] = w; done |= ins; k = np.sqrt(np.maximum(d2-r*r, 1e-9)/np.maximum(d2, 1e-9)); X = np.where(done, X, dx*k); Y = np.where(done, Y, cy+dy*k)
    m = Image.fromarray((white*255).astype('uint8')).filter(ImageFilter.GaussianBlur(N/420)); m = np.asarray(m)/255.
    R = np.sqrt(x*x+y*y); n1 = np.asarray(Image.fromarray((rng.random((N//8, N//8))*255).astype('uint8')).resize((N, N), Image.BICUBIC).filter(ImageFilter.GaussianBlur(5)))/255.-.5
    n2 = np.asarray(Image.fromarray((rng.random((N//2, N//2))*255).astype('uint8')).resize((N, N), Image.BICUBIC))/255.-.5
    crema = np.array([.42, .205, .078])*(1+.26*n1[..., None]+.16*n2[..., None]); dark = np.array([.235, .098, .034]); k = np.clip((R-.80)/.2, 0, 1)[..., None]**1.6
    crema = crema*(1-k)+dark*k; milk = np.array([.93, .845, .72])*(1+.05*n1[..., None]); c = crema*(1-m[..., None])+milk*m[..., None]
    # пузырьки у края
    b = Image.new('L', (N, N), 0); d = ImageDraw.Draw(b)
    for _ in range(420):
        a = rng.uniform(0, 6.283); rr = 1-abs(rng.normal(0, .045)); s = rng.uniform(.6, 3.4)*N/1024; px, py = (rr*np.cos(a)+1)*N/2, (rr*np.sin(a)+1)*N/2; d.ellipse((px-s, py-s, px+s, py+s), outline=int(rng.uniform(90, 200)), width=1)
    b = np.asarray(b.filter(ImageFilter.GaussianBlur(.6)))/255.; c = c*(1-.35*b[..., None])+np.array([.75, .52, .32])*.35*b[..., None]
    s = np.where(c <= .0031308, c*12.92, 1.055*np.clip(c, 1e-6, None)**(1/2.4)-.055); Image.fromarray((np.clip(s, 0, 1)*255).astype('uint8')).save(f'{T}/latte.png'); print('латте', N)

legends(); latte()
