"""Собирает игровые ассеты из asset-packs/ в public/assets/.

Запуск из корня My_road:  python scripts/build_assets.py

- Копирует нужные листы StarterVillage (TheTogi) и слизня Top-Down Monsters LITE (Tiny Tileset)
  под понятными именами, сгруппированными по назначению.
- Дорисовывает в палитре StarterVillage: банк, анимацию его двери, стойку банкира,
  шахматный клуб (фасад, столики с доской, фигура, табурет, доска на стене, шахматная дорожка),
  ворота арены, погашенный кадр фонаря и костра, мягкий ореол света,
  кадры покачивания травы, кустов и деревьев.
Повторный запуск полностью пересобирает public/assets/.
"""
from __future__ import annotations

import json
import shutil
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SV = ROOT / "asset-packs" / "starter-village" / "16x16"
MON = ROOT / "asset-packs" / "top-down-monsters-lite" / "spritesheets"
OUT = ROOT / "public" / "assets"
MANIFEST_PATH = ROOT / "src" / "game" / "asset-manifest.json"
# ключ текстуры -> {url, fw?, fh?}; Boot загружает всё по этому списку
MANIFEST: dict[str, dict] = {}

# Палитра StarterVillage (снята с листов набора)
OUTLINE = (36, 26, 38, 255)
STONE_D = (95, 98, 120, 255)
STONE_M = (134, 138, 160, 255)
STONE_L = (178, 180, 196, 255)
STONE_XL = (214, 214, 222, 255)
CREAM = (232, 220, 192, 255)
CREAM_D = (200, 184, 150, 255)
WOOD_D = (84, 50, 34, 255)
WOOD = (122, 74, 44, 255)
WOOD_L = (160, 104, 62, 255)
ROOF_D = (44, 62, 104, 255)
ROOF = (66, 96, 150, 255)
ROOF_L = (98, 132, 186, 255)
GOLD_D = (176, 112, 36, 255)
GOLD = (248, 200, 96, 255)
GOLD_L = (254, 243, 204, 255)
GLASS = (52, 70, 112, 255)
GLASS_L = (96, 122, 170, 255)
WARM = (248, 217, 104, 255)
SHADOW = (20, 14, 24, 70)


def load(path: Path) -> Image.Image:
    return Image.open(path).convert("RGBA")


def register(rel: str, fw: int | None, fh: int | None) -> None:
    if not rel.endswith(".png"):
        return
    entry: dict = {"url": f"assets/{rel}"}
    if fw:
        entry["fw"] = fw
        entry["fh"] = fh
    MANIFEST[rel[:-4]] = entry


def save(img: Image.Image, rel: str, fw: int | None = None, fh: int | None = None) -> None:
    dst = OUT / rel
    dst.parent.mkdir(parents=True, exist_ok=True)
    img.save(dst)
    register(rel, fw, fh or (img.height if fw else None))


def copy(src: Path, rel: str, fw: int | None = None, fh: int | None = None) -> None:
    dst = OUT / rel
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copyfile(src, dst)
    register(rel, fw, fh or (Image.open(src).height if fw else None))


def strip(frames: list[Image.Image]) -> Image.Image:
    w, h = frames[0].size
    out = Image.new("RGBA", (w * len(frames), h), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        out.alpha_composite(f, (i * w, 0))
    return out


def frames_of(img: Image.Image, fw: int) -> list[Image.Image]:
    return [img.crop((i * fw, 0, i * fw + fw, img.height)) for i in range(img.width // fw)]


# ---------------------------------------------------------------- генерация

def sway_frames(img: Image.Image, top_ratio: float, amp: int = 1) -> Image.Image:
    """4 кадра покачивания: верхняя часть смещается на ±amp пикселей, низ стоит."""
    w, h = img.size
    pad = amp
    base = Image.new("RGBA", (w + pad * 2, h), (0, 0, 0, 0))
    base.alpha_composite(img, (pad, 0))
    cut = int(h * top_ratio)
    out = []
    for dx in (0, amp, 0, -amp):
        f = Image.new("RGBA", base.size, (0, 0, 0, 0))
        f.alpha_composite(base.crop((0, cut, base.width, h)), (0, cut))
        top = base.crop((0, 0, base.width, cut))
        # верхняя треть качается сильнее, средняя — на полшага
        mid = cut // 2
        f.alpha_composite(top.crop((0, mid, base.width, cut)), (dx // 2 if abs(dx) > 1 else 0, mid))
        f.alpha_composite(top.crop((0, 0, base.width, mid)), (dx, 0))
        out.append(f)
    return strip(out)


def lamp_strip() -> Image.Image:
    """Кадр 0 — фонарь погашен (днём), 1–4 — пламя из набора."""
    src = load(SV / "animations" / "lamp_post.png")
    lit = frames_of(src, 12)
    off = lit[1].copy()
    px = off.load()
    for y in range(off.height):
        for x in range(off.width):
            r, g, b, a = px[x, y]
            if a and r > 230 and g > 150:  # стекло и свет
                px[x, y] = GLASS_L if (x + y) % 3 else GLASS
            elif a and a < 255:  # ореол из набора
                px[x, y] = (0, 0, 0, 0)
    return strip([off, *lit])


def campfire_strip() -> Image.Image:
    """Кадр 0 — потухший костёр (угли), 1–6 — горящий."""
    src = load(SV / "animations" / "campfire.png")
    lit = frames_of(src, 24)
    off = lit[0].copy()
    px = off.load()
    for y in range(off.height):
        for x in range(off.width):
            r, g, b, a = px[x, y]
            if y < 15 or (a and a < 255):
                px[x, y] = (0, 0, 0, 0)
            elif a and r > 170 and g > 70 and b < 160:
                px[x, y] = (70, 58, 60, 255)
    return strip([off, *lit])


def glow() -> Image.Image:
    """Мягкий ореол 64×64, цвет задаётся в игре."""
    size = 64
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    px = img.load()
    c = (size - 1) / 2
    for y in range(size):
        for x in range(size):
            d = ((x - c) ** 2 + (y - c) ** 2) ** 0.5 / c
            if d < 1:
                a = (1 - d) ** 1.8
                # ступени по 8 уровней — мягко, но в пиксельной манере
                a = round(a * 8) / 8
                px[x, y] = (255, 255, 255, int(a * 255))
    return img


def bank() -> Image.Image:
    """Банк: колонны, фронтон с золотой монетой, широкое крыльцо. 96×88."""
    W, H = 96, 88
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    # тень
    d.ellipse((4, H - 10, W - 4, H - 1), fill=SHADOW)
    # цоколь и крыльцо
    d.rectangle((6, 66, W - 7, 78), fill=STONE_M, outline=OUTLINE)
    for y in (70, 74):
        d.line((7, y, W - 8, y), fill=STONE_D)
    for i, x in enumerate(range(10, W - 8, 8)):
        d.line((x + (4 if i % 2 else 0), 67, x + (4 if i % 2 else 0), 69), fill=STONE_D)
    for step, (x0, x1) in enumerate(((32, 63), (29, 66), (26, 69))):
        y0 = 76 + step * 3
        d.rectangle((x0, y0, x1, y0 + 3), fill=STONE_XL if step % 2 == 0 else STONE_L, outline=OUTLINE)
    # фасад из светлого камня
    d.rectangle((10, 34, W - 11, 66), fill=CREAM, outline=OUTLINE)
    for y in range(38, 66, 5):
        d.line((11, y, W - 12, y), fill=CREAM_D)
        off = 0 if (y // 5) % 2 else 6
        for x in range(12 + off, W - 12, 12):
            d.line((x, y - 4, x, y), fill=CREAM_D)
    # окна (днём стекло, ночью подсвечиваются ореолом из игры)
    for x0 in (20, 64):
        d.rectangle((x0, 42, x0 + 11, 60), fill=GLASS, outline=OUTLINE)
        d.rectangle((x0 + 1, 43, x0 + 10, 47), fill=GLASS_L)
        d.line((x0 + 6, 43, x0 + 6, 59), fill=WOOD_D)
        d.line((x0 + 1, 51, x0 + 10, 51), fill=WOOD_D)
        d.rectangle((x0 - 1, 61, x0 + 12, 62), fill=STONE_L, outline=OUTLINE)
    # дверной проём (сама дверь — отдельный анимированный спрайт)
    d.rectangle((38, 44, 57, 66), fill=(30, 20, 26, 255), outline=OUTLINE)
    d.arc((38, 38, 57, 52), 180, 360, fill=OUTLINE)
    d.rectangle((39, 45, 56, 45), fill=STONE_L)
    # колонны
    for cx in (14, 34, 60, 80):
        d.rectangle((cx - 1, 36, cx + 3, 65), fill=STONE_XL, outline=OUTLINE)
        d.line((cx + 2, 37, cx + 2, 64), fill=STONE_L)
        d.rectangle((cx - 2, 34, cx + 4, 36), fill=STONE_L, outline=OUTLINE)
        d.rectangle((cx - 2, 64, cx + 4, 66), fill=STONE_L, outline=OUTLINE)
    # антаблемент с надписью-табличкой
    d.rectangle((4, 27, W - 5, 34), fill=STONE_L, outline=OUTLINE)
    d.line((5, 33, W - 6, 33), fill=STONE_M)
    d.rectangle((30, 28, 65, 33), fill=WOOD_D, outline=OUTLINE)
    for x in range(33, 63, 4):
        d.rectangle((x, 30, x + 1, 31), fill=GOLD)
    # фронтон — треугольная крыша
    d.polygon([(2, 27), (W // 2, 4), (W - 3, 27)], fill=ROOF, outline=OUTLINE)
    for k in range(1, 6):
        y = 27 - k * 4
        half = int((W // 2 - 2) * (27 - y) / 23)
        x0, x1 = W // 2 - (W // 2 - 2) + half + 1, W // 2 + (W // 2 - 3) - half - 1
        if x1 > x0:
            d.line((x0, y, x1, y), fill=ROOF_D)
            d.line((x0, y - 1, x1, y - 1), fill=ROOF_L)
    d.line((2, 27, W - 3, 27), fill=OUTLINE)
    # монета-эмблема
    cx, cy, r = W // 2, 18, 6
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=GOLD, outline=OUTLINE)
    d.ellipse((cx - r + 2, cy - r + 2, cx + r - 2, cy + r - 2), outline=GOLD_D)
    d.line((cx, cy - 3, cx, cy + 3), fill=GOLD_D)
    d.point((cx - 2, cy - 3), fill=GOLD_L)
    d.point((cx - 3, cy - 2), fill=GOLD_L)
    # фонари-бра у входа
    for x in (31, 62):
        d.rectangle((x, 46, x + 2, 50), fill=GOLD, outline=OUTLINE)
    return img


def bank_door() -> Image.Image:
    """4 кадра двери 18×22: закрыта → открыта (створки уходят внутрь)."""
    frames = []
    for k in range(4):
        f = Image.new("RGBA", (18, 22), (0, 0, 0, 0))
        d = ImageDraw.Draw(f)
        d.rectangle((0, 0, 17, 21), fill=(30, 20, 26, 255))
        # тёплый свет изнутри появляется при открытии
        if k:
            d.rectangle((2, 2, 15, 21), fill=(120, 76, 40, 255))
            d.rectangle((5, 6, 12, 21), fill=(200, 140, 70, 255) if k > 1 else (150, 96, 50, 255))
        leaf = [9, 6, 3, 1][k]
        for side in (0, 1):
            x0 = 0 if side == 0 else 18 - leaf
            if leaf <= 0:
                continue
            d.rectangle((x0, 0, x0 + leaf - 1, 21), fill=WOOD, outline=OUTLINE)
            if leaf > 3:
                d.rectangle((x0 + 2, 3, x0 + leaf - 3, 9), outline=WOOD_D)
                d.rectangle((x0 + 2, 12, x0 + leaf - 3, 18), outline=WOOD_D)
                hx = x0 + leaf - 2 if side == 0 else x0 + 1
                d.point((hx, 11), fill=GOLD)
            else:
                d.line((x0, 1, x0, 20), fill=WOOD_L)
        frames.append(f)
    return strip(frames)


def counter() -> Image.Image:
    """Стойка банкира 80×22."""
    W, H = 80, 22
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((2, H - 6, W - 3, H - 1), fill=SHADOW)
    d.rectangle((1, 0, W - 2, 5), fill=WOOD_L, outline=OUTLINE)
    d.line((2, 1, W - 3, 1), fill=(196, 140, 86, 255))
    d.rectangle((3, 5, W - 4, H - 3), fill=WOOD, outline=OUTLINE)
    for x in range(8, W - 6, 12):
        d.rectangle((x, 8, x + 7, H - 6), outline=WOOD_D)
    # стопки монет на стойке
    for x in (10, 62):
        for k in range(3):
            d.rectangle((x, 2 - k, x + 5, 3 - k), fill=GOLD, outline=GOLD_D)
    return img


def arena_gate() -> Image.Image:
    """Деревянная арка с красными флажками, 56×48."""
    W, H = 56, 48
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for x in (4, W - 10):
        d.ellipse((x - 2, H - 5, x + 8, H - 1), fill=SHADOW)
        d.rectangle((x, 8, x + 5, H - 3), fill=WOOD, outline=OUTLINE)
        d.line((x + 1, 9, x + 1, H - 4), fill=WOOD_L)
        d.rectangle((x - 1, 6, x + 6, 9), fill=WOOD_D, outline=OUTLINE)
    d.rectangle((0, 4, W - 1, 10), fill=WOOD_L, outline=OUTLINE)
    d.line((1, 9, W - 2, 9), fill=WOOD_D)
    # вымпелы
    for i, x in enumerate(range(12, W - 14, 8)):
        col = (186, 52, 52, 255) if i % 2 == 0 else (230, 200, 120, 255)
        d.polygon([(x, 11), (x + 6, 11), (x + 3, 17)], fill=col, outline=OUTLINE)
    # скрещённые мечи на перекладине
    d.line((22, 2, 33, 12), fill=STONE_XL, width=1)
    d.line((33, 2, 22, 12), fill=STONE_XL, width=1)
    d.point((22, 2), fill=OUTLINE)
    d.point((33, 2), fill=OUTLINE)
    return img


def wall_torch() -> Image.Image:
    """Настенный факел 8×16: кадр 0 погашен, 1–3 — пламя."""
    frames = []
    flames = [None, [(3, 2), (4, 1), (3, 3), (4, 3), (2, 4), (5, 4)], [(4, 1), (3, 2), (4, 2), (3, 3), (5, 3), (2, 4)], [(3, 1), (4, 2), (3, 2), (4, 3), (2, 3), (5, 4)]]
    for fl in flames:
        f = Image.new("RGBA", (8, 16), (0, 0, 0, 0))
        d = ImageDraw.Draw(f)
        d.rectangle((2, 9, 5, 15), fill=WOOD, outline=OUTLINE)
        d.rectangle((1, 6, 6, 8), fill=STONE_D, outline=OUTLINE)
        if fl:
            for x, y in fl:
                d.point((x, y), fill=GOLD)
            d.point((3, 5), fill=WARM)
            d.point((4, 5), fill=(248, 166, 56, 255))
            d.point((3, 4), fill=GOLD_L)
        else:
            d.point((3, 5), fill=(70, 58, 60, 255))
            d.point((4, 5), fill=(70, 58, 60, 255))
        frames.append(f)
    return strip(frames)


def rug() -> Image.Image:
    """Ковёр к стойке банкира 48×72: бордовый с золотой каймой."""
    W, H = 48, 72
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, W - 1, H - 1), fill=(120, 40, 44, 255), outline=OUTLINE)
    d.rectangle((3, 3, W - 4, H - 4), outline=GOLD_D)
    d.rectangle((5, 5, W - 6, H - 6), outline=(150, 58, 56, 255))
    for y in range(12, H - 10, 12):
        cx = W // 2
        d.polygon([(cx, y - 3), (cx + 3, y), (cx, y + 3), (cx - 3, y)], fill=GOLD_D)
    for x in range(2, W - 2, 4):
        d.point((x, 0), fill=GOLD)
        d.point((x, H - 1), fill=GOLD)
    return img



# ---------------------------------------------------------------- шахматный клуб

ROOF_P_D = (54, 42, 70, 255)
ROOF_P = (82, 64, 100, 255)
ROOF_P_L = (114, 92, 136, 255)
CHECK_D = (58, 40, 34, 255)
KNIGHT = [
    "....XX...",
    "...XWWX..",
    "..XWWWWX.",
    ".XWWEWWX.",
    "XWWWWWWWX",
    "XWWXXWWWX",
    ".XX.XWWWX",
    "...XWWWX.",
    "..XWWWWX.",
    ".XWWWWWWX",
    ".XXXXXXXX",
]


def draw_knight(d: ImageDraw.ImageDraw, x0: int, y0: int, body=CREAM) -> None:
    """Силуэт коня 9×11 (смотрит влево): эмблема клуба."""
    for y, row in enumerate(KNIGHT):
        for x, ch in enumerate(row):
            if ch == "X":
                d.point((x0 + x, y0 + y), fill=OUTLINE)
            elif ch == "W":
                d.point((x0 + x, y0 + y), fill=body)
            elif ch == "E":
                d.point((x0 + x, y0 + y), fill=OUTLINE)


def checker(d: ImageDraw.ImageDraw, x0: int, y0: int, cols: int, rows: int, cw: int, ch: int, light=CREAM, dark=CHECK_D) -> None:
    for r in range(rows):
        for c in range(cols):
            col = light if (r + c) % 2 == 0 else dark
            d.rectangle((x0 + c * cw, y0 + r * ch, x0 + (c + 1) * cw - 1, y0 + (r + 1) * ch - 1), fill=col)


def chess_club() -> Image.Image:
    """Шахматный клуб 72×84: фахверк, шахматный фриз под крышей, медальон с конём, вход по центру."""
    W, H = 72, 84
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((4, H - 10, W - 4, H - 1), fill=SHADOW)
    # каменный цоколь и ступени к двери
    d.rectangle((5, 66, W - 6, 76), fill=STONE_M, outline=OUTLINE)
    d.line((6, 71, W - 7, 71), fill=STONE_D)
    for i, x in enumerate(range(9, W - 12, 8)):
        d.line((x + (4 if i % 2 else 0), 67, x + (4 if i % 2 else 0), 70), fill=STONE_D)
    for step, (x0, x1) in enumerate(((25, 46), (23, 48))):
        y0 = 76 + step * 3
        d.rectangle((x0, y0, x1, y0 + 3), fill=STONE_XL if step == 0 else STONE_L, outline=OUTLINE)
    # стены: светлая штукатурка в тёмном брусе
    d.rectangle((7, 36, W - 8, 66), fill=CREAM, outline=OUTLINE)
    for x in (7, 22, 49, W - 8):
        d.rectangle((x, 36, x + 2, 66), fill=WOOD_D)
    d.rectangle((7, 52, W - 8, 53), fill=WOOD_D)
    for x0, x1 in ((10, 21), (52, 61)):
        d.line((x0, 55, x1, 64), fill=WOOD_D)
        d.line((x1, 55, x0, 64), fill=WOOD_D)
    # окна в свинцовых переплётах (ночью светятся ореолом из игры)
    for x0 in (11, 52):
        d.rectangle((x0, 39, x0 + 9, 50), fill=GLASS, outline=OUTLINE)
        d.rectangle((x0 + 1, 40, x0 + 8, 43), fill=GLASS_L)
        d.line((x0 + 5, 40, x0 + 5, 49), fill=WOOD_D)
        d.line((x0 + 1, 45, x0 + 8, 45), fill=WOOD_D)
        d.rectangle((x0 - 1, 50, x0 + 10, 51), fill=WOOD_L, outline=OUTLINE)
    # дверной проём (дверь — общий анимированный спрайт, как у банка)
    d.rectangle((26, 44, 45, 66), fill=(30, 20, 26, 255), outline=OUTLINE)
    d.arc((26, 38, 45, 52), 180, 360, fill=OUTLINE)
    d.rectangle((27, 45, 44, 45), fill=WOOD_L)
    # фонари у входа
    for x in (23, 47):
        d.rectangle((x, 46, x + 2, 50), fill=GOLD, outline=OUTLINE)
        d.point((x + 1, 45), fill=OUTLINE)
    # шахматный фриз под карнизом
    d.rectangle((3, 30, W - 4, 36), fill=OUTLINE)
    checker(d, 4, 31, (W - 8) // 3, 2, 3, 2)
    # вывеска над дверью: маленькая шахматная доска поверх фриза
    d.rectangle((29, 30, 42, 37), fill=WOOD, outline=OUTLINE)
    checker(d, 31, 32, 5, 2, 2, 2)
    # крыша-фронтон
    d.polygon([(1, 30), (W // 2, 3), (W - 2, 30)], fill=ROOF_P, outline=OUTLINE)
    for k in range(1, 7):
        y = 30 - k * 4
        half = int((W // 2 - 1) * (30 - y) / 27)
        x0, x1 = 1 + half + 1, W - 2 - half - 1
        if x1 > x0:
            d.line((x0, y, x1, y), fill=ROOF_P_D)
            d.line((x0, y - 1, x1, y - 1), fill=ROOF_P_L)
    d.line((1, 30, W - 2, 30), fill=OUTLINE)
    # медальон с конём на фронтоне
    cx, cy, r = W // 2, 19, 8
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=GOLD, outline=OUTLINE)
    d.ellipse((cx - r + 2, cy - r + 2, cx + r - 2, cy + r - 2), fill=CHECK_D)
    draw_knight(d, cx - 4, cy - 5)
    # конёк крыши
    d.rectangle((cx - 1, 1, cx + 1, 4), fill=GOLD, outline=OUTLINE)
    return img


def chess_table() -> Image.Image:
    """Столик с доской 32×24 (вид сверху-спереди), фигуры расставлены."""
    W, H = 32, 24
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((3, H - 5, W - 4, H - 1), fill=SHADOW)
    for x in (4, W - 7):
        d.rectangle((x, 12, x + 2, H - 3), fill=WOOD_D, outline=OUTLINE)
    d.rectangle((1, 2, W - 2, 13), fill=WOOD_L, outline=OUTLINE)
    d.line((2, 12, W - 3, 12), fill=WOOD)
    d.rectangle((7, 3, 24, 11), fill=OUTLINE)
    checker(d, 8, 4, 8, 4, 2, 2)
    # фигуры: светлые снизу, тёмные сверху
    for x in (9, 13, 19, 23):
        d.point((x, 10), fill=(250, 244, 226, 255))
        d.point((x, 9), fill=(250, 244, 226, 255))
    for x in (9, 15, 21, 23):
        d.point((x, 4), fill=(40, 26, 30, 255))
        d.point((x, 5), fill=(40, 26, 30, 255))
    return img


def chess_piece() -> Image.Image:
    """Фигура, которую игроки передвигают: кадр 0 светлая, кадр 1 тёмная (4×6)."""
    frames = []
    for col in ((250, 244, 226, 255), (40, 26, 30, 255)):
        f = Image.new("RGBA", (4, 6), (0, 0, 0, 0))
        d = ImageDraw.Draw(f)
        d.rectangle((1, 0, 2, 1), fill=col)
        d.rectangle((1, 2, 2, 3), fill=col)
        d.rectangle((0, 4, 3, 5), fill=col)
        d.point((0, 5), fill=OUTLINE)
        d.point((3, 5), fill=OUTLINE)
        frames.append(f)
    return strip(frames)


def stool() -> Image.Image:
    """Табурет 12×9."""
    img = Image.new("RGBA", (12, 9), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((1, 6, 10, 8), fill=SHADOW)
    d.rectangle((2, 3, 3, 8), fill=WOOD_D)
    d.rectangle((8, 3, 9, 8), fill=WOOD_D)
    d.rectangle((0, 0, 11, 3), fill=WOOD_L, outline=OUTLINE)
    return img


def wall_board() -> Image.Image:
    """Демонстрационная доска на стене за тренером, 34×30: доска и конь на табличке."""
    W, H = 34, 30
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, W - 1, H - 1), fill=WOOD, outline=OUTLINE)
    d.rectangle((2, 2, W - 3, H - 3), fill=WOOD_D)
    d.rectangle((3, 3, 26, 26), fill=OUTLINE)
    checker(d, 4, 4, 8, 8, 3, 3)
    draw_knight(d, 13, 9, body=(250, 244, 226, 255))
    for y in (6, 12, 18):
        d.rectangle((28, y, 31, y + 3), fill=GOLD, outline=OUTLINE)
    return img


def checker_rug() -> Image.Image:
    """Шахматная дорожка от входа к тренеру 32×74."""
    W, H = 32, 74
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, W - 1, H - 1), fill=GOLD_D, outline=OUTLINE)
    checker(d, 2, 2, 4, 10, 7, 7, light=(222, 204, 168, 255), dark=(92, 58, 42, 255))
    return img


def rows_sheet(paths: list[Path]) -> Image.Image:
    ims = [load(p) for p in paths]
    w = max(i.width for i in ims)
    out = Image.new("RGBA", (w, sum(i.height for i in ims)), (0, 0, 0, 0))
    y = 0
    for i in ims:
        out.alpha_composite(i, (0, y))
        y += i.height
    return out


def landing_assets() -> None:
    """3D-сцена лендинга: модель ноутбука (CC0, Innerscene) и шпон ореха (CC0, Poly Haven).
    Пишется в public/landing/, не трогая снимки деревни, которые делает capture-previews.mjs."""
    packs = ROOT / "asset-packs"
    out = ROOT / "public" / "landing"
    (out / "models").mkdir(parents=True, exist_ok=True)
    (out / "textures").mkdir(parents=True, exist_ok=True)
    shutil.copyfile(packs / "innerscene-laptop" / "laptop.glb", out / "models" / "laptop.glb")
    wal = packs / "polyhaven-american-walnut-veneer"
    for name, quality in (("walnut_diff", 84), ("walnut_nor_gl", 92), ("walnut_rough", 80)):
        Image.open(wal / f"{name}.jpg").save(out / "textures" / f"{name}.jpg", quality=quality, optimize=True)


# ---------------------------------------------------------------- сборка

def main() -> None:
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)

    # Тайлы
    copy(SV / "tilesets" / "ground_tileset.png", "tiles/ground.png", 16, 16)
    copy(SV / "tilesets" / "water_tileset_animated.png", "tiles/water.png", 16, 16)

    # Персонажи (24×32, ряды: down/up/left/right × idle/walk[/attack])
    copy(SV / "characters" / "hero" / "hero_sheet.png", "characters/hero.png", 24, 32)
    copy(SV / "characters" / "merchant" / "merchant_sheet.png", "characters/banker.png", 24, 32)
    copy(SV / "characters" / "villager" / "villager_sheet.png", "characters/villager.png", 24, 32)
    copy(SV / "characters" / "elder" / "elder_sheet.png", "characters/elder.png", 24, 32)
    # шахматный клуб: тренер (кузнец с бородой) и двое игроков
    copy(SV / "characters" / "blacksmith" / "blacksmith_sheet.png", "characters/coach.png", 24, 32)
    copy(SV / "characters" / "farmer" / "farmer_sheet.png", "characters/farmer.png", 24, 32)
    copy(SV / "characters" / "child" / "child_sheet.png", "characters/child.png", 24, 32)
    a = SV / "animals"
    save(rows_sheet([a / "cat_idle_left.png", a / "cat_idle_right.png", a / "cat_walk_left.png", a / "cat_walk_right.png"]), "characters/cat.png", 16, 16)
    save(rows_sheet([a / "chicken_idle_left.png", a / "chicken_idle_right.png", a / "chicken_walk_left.png", a / "chicken_walk_right.png"]), "characters/chicken.png", 16, 16)
    save(rows_sheet([a / "butterfly_blue.png", a / "butterfly_pink.png"]), "characters/butterflies.png", 8, 8)

    # Монстр (32×32, ряд на каждый тег из slime.json)
    copy(MON / "slime.png", "monsters/slime.png", 32, 32)

    # Здания
    save(bank(), "buildings/bank.png")
    save(bank_door(), "buildings/bank-door.png", 18, 22)
    b = SV / "buildings"
    copy(b / "shop_smithy_sign.png", "buildings/workshop.png")
    copy(b / "house_large_blue.png", "buildings/library.png")
    copy(b / "house_small_red.png", "buildings/house-red.png")
    copy(b / "house_small_green.png", "buildings/house-green.png")
    copy(b / "market_stall_fruit.png", "buildings/market-stall.png")
    copy(b / "well.png", "buildings/well.png")
    save(arena_gate(), "buildings/arena-gate.png")
    save(counter(), "props/counter.png")
    save(rug(), "props/rug.png")
    save(chess_club(), "buildings/chess-club.png")
    save(chess_table(), "props/chess-table.png")
    save(chess_piece(), "props/chess-piece.png", 4, 6)
    save(stool(), "props/stool.png")
    save(wall_board(), "props/wall-board.png")
    save(checker_rug(), "props/checker-rug.png")

    # Природа: качающиеся растения — листы по 4 кадра
    n = SV / "nature"
    for name, ratio in [("tall_grass_a", 0.6), ("tall_grass_b", 0.6), ("reeds", 0.6), ("bush_green", 0.5),
                        ("bush_flowers_pink", 0.5), ("bush_flowers_yellow", 0.5), ("bush_berries", 0.5),
                        ("flowers_mixed", 0.6), ("flowers_blue", 0.6)]:
        src = load(n / f"{name}.png")
        save(sway_frames(src, ratio), f"nature/{name.replace('_', '-')}.png", src.width + 2, src.height)
    for name in ["tree_oak", "tree_oak_large", "tree_pine", "tree_pine_large", "tree_round_autumn", "tree_round_blossom", "tree_apple"]:
        src = load(n / f"{name}.png")
        save(sway_frames(src, 0.55), f"nature/{name.replace('_', '-')}.png", src.width + 2, src.height)
    for name in ["rock_large", "rock_mossy", "stump", "log_pile", "lily_pad", "lily_pad_flower", "mushrooms_red"]:
        copy(n / f"{name}.png", f"nature/{name.replace('_', '-')}.png")

    # Предметы
    p = SV / "props"
    for name in ["barrel", "barrel_apples", "crate", "bench", "signpost", "notice_board", "fence_h", "fence_v",
                 "fence_post", "scarecrow", "hay_bale", "cart", "woodpile", "flower_pot_red", "sack_grain"]:
        copy(p / f"{name}.png", f"props/{name.replace('_', '-')}.png")
    copy(SV / "animations" / "chest_open.png", "props/chest-open.png", 18, 18)

    # Эффекты и свет
    save(lamp_strip(), "fx/lamp-post.png", 12, 34)
    save(campfire_strip(), "fx/campfire.png", 24, 26)
    save(wall_torch(), "fx/wall-torch.png", 8, 16)
    copy(SV / "animations" / "chimney_smoke.png", "fx/chimney-smoke.png", 14, 24)
    save(glow(), "fx/glow.png")

    # Лицензии используемых наборов
    copy(ROOT / "asset-packs" / "starter-village" / "LICENSE.txt", "LICENSE-starter-village.txt")
    landing_assets()
    MANIFEST_PATH.write_text(json.dumps(dict(sorted(MANIFEST.items())), indent=2) + "\n", encoding="utf-8")
    print(f"{len(MANIFEST)} textures -> public/assets, manifest -> src/game/asset-manifest.json")


if __name__ == "__main__":
    main()
