"""Модели и текстуры Poly Haven (CC0) для сцены стола: python scripts/desk3d/fetch.py. Кладёт в work/desk3d/ph, готовое пропускает."""
import concurrent.futures as cf, json, os, urllib.request
ROOT = os.path.abspath(f'{os.path.dirname(os.path.abspath(__file__))}/../../work/desk3d/ph')
UA = {'User-Agent': 'portfolio-build/1.0'}
MODELS = {'chess_set': '1k', 'desk_lamp_arm_01': '1k', 'potted_plant_04': '1k', 'book_encyclopedia_set_01': '1k', 'binder_notebook': '1k', 'stationery_supplies': '1k'}
TEXTURES = {'walnut_veneer_02': '2k', 'walnut_veneer': '2k', 'painted_plaster_wall': '1k', 'european_walnut_veneer_04': '1k'}

def get(url):
    return urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read()

def save(url, path):
    if os.path.exists(path): return 0
    os.makedirs(os.path.dirname(path), exist_ok=True); data = get(url)
    with open(path, 'wb') as f: f.write(data)
    return len(data)

jobs = []
for name, res in MODELS.items():
    b = json.loads(get(f'https://api.polyhaven.com/files/{name}'))['blend'][res]['blend']
    jobs.append((b['url'], f'{ROOT}/{name}/{name}.blend'))
    jobs += [(v['url'], f'{ROOT}/{name}/{k}') for k, v in b['include'].items()]
for name, res in TEXTURES.items():
    f = json.loads(get(f'https://api.polyhaven.com/files/{name}'))
    jobs += [(f[k][res]['jpg']['url'], f'{ROOT}/{name}/{k}.jpg') for k in ('Diffuse', 'Rough', 'nor_gl')]
with cf.ThreadPoolExecutor(8) as ex: print(len(jobs), 'файлов,', sum(ex.map(lambda j: save(*j), jobs)) // 1024, 'КБ')
