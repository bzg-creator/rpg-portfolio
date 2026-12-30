"""Собирает игровые ассеты из asset-packs/ в public/assets/.

Запуск из корня My_road:  python scripts/build_assets.py

- Копирует нужные листы StarterVillage (TheTogi) и слизня Top-Down Monsters LITE (Tiny Tileset)
  под понятными именами, сгруппированными по назначению.
- Дорисовывает в палитре StarterVillage: банк, анимацию его двери, стойку банкира,
  шахматный клуб (фасад, столики с доской, фигура, табурет, доска на стене, шахматная дорожка),
  кофейню (фасад, стойка, меню, полка, столик, глобус), костюмы баристы, гостьи и таксиста, облачко разговора,
  ворота арены, погашенный кадр фонаря и костра, мягкий ореол света,
  кадры покачивания травы, кустов и деревьев.
Повторный запуск полностью пересобирает public/assets/.
"""
from __future__ import annotations

import colorsys
import json
import math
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


# ---------------------------------------------------------------- кофейня

TEAL_D = (28, 78, 82, 255)
TEAL = (44, 116, 112, 255)
TEAL_L = (84, 160, 146, 255)
RED = (186, 58, 50, 255)
RED_D = (140, 40, 42, 255)
MILK = (250, 244, 226, 255)
COFFEE = (74, 42, 30, 255)
CHALK = (44, 54, 52, 255)
CUP = [
    ".XXXXXXX...",
    "XCCCCCCCXX.",
    "XWWWWWWWX.X",
    "XWWWWWWWX.X",
    "XWWWWWWSXX.",
    ".XWWWWSX...",
    "..XXXXX....",
]


def draw_cup(d: ImageDraw.ImageDraw, x0: int, y0: int) -> None:
    """Чашка кофе 11×7: вывеска кофейни."""
    colors = {"X": OUTLINE, "C": COFFEE, "W": MILK, "S": CREAM_D}
    for y, row in enumerate(CUP):
        for x, ch in enumerate(row):
            if ch in colors:
                d.point((x0 + x, y0 + y), fill=colors[ch])


def awning(d: ImageDraw.ImageDraw, x0: int, x1: int, y: int) -> None:
    """Полосатый навес с фестонами, 9 px высотой."""
    d.rectangle((x0, y, x1, y + 6), fill=MILK, outline=OUTLINE)
    for i, x in enumerate(range(x0 + 1, x1, 6)):
        col, low = (RED, RED_D) if i % 2 == 0 else (MILK, CREAM_D)
        e = min(x + 5, x1 - 1)
        d.rectangle((x, y + 1, e, y + 5), fill=col)
        d.line((x, y + 6, e, y + 6), fill=low)
        d.line((x + 1, y + 7, e - 1, y + 7), fill=low)
        d.line((x + 1, y + 8, e - 1, y + 8), fill=OUTLINE)
        d.point((x, y + 7), fill=OUTLINE)
        d.point((e, y + 7), fill=OUTLINE)


def cafe() -> Image.Image:
    """Кофейня 64×80: черепица, полосатый навес, витрины по бокам двери и вывеска-чашка."""
    W, H = 64, 80
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle((4, H - 8, W - 3, H - 3), fill=SHADOW)
    # труба
    d.rectangle((48, 6, 56, 22), fill=STONE_M, outline=OUTLINE)
    d.rectangle((47, 5, 57, 9), fill=STONE_L, outline=OUTLINE)
    for y in (13, 17):
        d.line((49, y, 55, y), fill=STONE_D)
    # крыша рядами, как у домов набора
    d.rectangle((0, 14, W - 1, 38), fill=TEAL, outline=OUTLINE)
    for k, y in enumerate(range(15, 38, 5)):
        d.line((1, y, W - 2, y), fill=TEAL_L)
        d.line((1, y + 4, W - 2, y + 4), fill=TEAL_D)
        for x in range(4 + (k % 2) * 4, W - 2, 8):
            d.line((x, y + 1, x, y + 3), fill=TEAL_D)
    # стены в деревянном каркасе
    d.rectangle((3, 38, W - 4, 66), fill=CREAM, outline=OUTLINE)
    d.line((4, 39, W - 5, 39), fill=CREAM_D)
    for x in (4, 20, 42, W - 6):
        d.rectangle((x, 39, x + 1, 65), fill=WOOD_D)
    # витрины: слева выпечка, справа банки с зерном
    for x0 in (7, 46):
        d.rectangle((x0, 48, x0 + 11, 60), fill=GLASS, outline=OUTLINE)
        d.rectangle((x0 + 1, 49, x0 + 10, 51), fill=GLASS_L)
        d.rectangle((x0 - 1, 61, x0 + 12, 62), fill=WOOD_L, outline=OUTLINE)
    for x in (9, 13):
        d.rectangle((x, 57, x + 2, 59), fill=GOLD)
        d.line((x, 59, x + 2, 59), fill=GOLD_D)
    for x in (48, 52):
        d.rectangle((x, 54, x + 2, 59), fill=COFFEE)
        d.line((x, 54, x + 2, 54), fill=STONE_XL)
    # проём двери (сама дверь: общий анимированный спрайт)
    d.rectangle((22, 45, 41, 68), fill=(30, 20, 26, 255), outline=OUTLINE)
    # цоколь и ступень
    d.rectangle((2, 66, W - 3, 73), fill=STONE_M, outline=OUTLINE)
    d.line((3, 70, W - 4, 70), fill=STONE_D)
    for i, x in enumerate(range(7, W - 6, 8)):
        d.line((x, 67 if i % 2 else 71, x, 69 if i % 2 else 72), fill=STONE_D)
    d.rectangle((22, 66, 41, 73), fill=(30, 20, 26, 255))
    for step, (x0, x1) in enumerate(((21, 42), (19, 44))):
        y0 = 71 + step * 3
        d.rectangle((x0, y0, x1, y0 + 3), fill=STONE_XL if step == 0 else STONE_L, outline=OUTLINE)
    awning(d, 1, W - 2, 37)
    # круглая вывеска с чашкой над навесом
    d.ellipse((21, 13, 42, 34), fill=GOLD, outline=OUTLINE)
    d.ellipse((23, 15, 40, 32), fill=WOOD_D)
    draw_cup(d, 26, 22)
    for x in (28, 31, 34):
        d.point((x, 19), fill=CREAM)
        d.point((x + 1, 18), fill=CREAM)
        d.point((x, 17), fill=CREAM_D)
    return img


def cafe_board() -> Image.Image:
    """Меловая доска-раскладушка у входа 14×18."""
    img = Image.new("RGBA", (14, 18), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((1, 14, 12, 17), fill=SHADOW)
    d.rectangle((1, 0, 12, 14), fill=WOOD_L, outline=OUTLINE)
    d.rectangle((3, 2, 10, 11), fill=CHALK)
    d.line((4, 4, 8, 4), fill=MILK)
    d.line((4, 6, 9, 6), fill=TEAL_L)
    d.line((4, 8, 7, 8), fill=GOLD)
    for x in (2, 11):
        d.line((x, 14, x, 16), fill=OUTLINE)
    return img


def cafe_wall() -> Image.Image:
    """Стена зала 224×48: светлая штукатурка, рейки снизу, окно в сад."""
    W, H = 224, 48
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, W - 1, H - 1), fill=(214, 186, 140, 255))
    for x in range(0, W, 28):
        d.line((x, 0, x, 30), fill=(202, 172, 126, 255))
    d.rectangle((0, 0, W - 1, 3), fill=WOOD_D)
    d.line((0, 4, W - 1, 4), fill=(168, 138, 98, 255))
    d.rectangle((0, 31, W - 1, H - 1), fill=WOOD)
    for x in range(0, W, 8):
        d.line((x, 33, x, H - 2), fill=WOOD_D)
        d.line((x + 1, 33, x + 1, H - 2), fill=WOOD_L)
    d.rectangle((0, 30, W - 1, 32), fill=WOOD_L)
    d.line((0, 30, W - 1, 30), fill=OUTLINE)
    d.line((0, 33, W - 1, 33), fill=WOOD_D)
    d.line((0, H - 1, W - 1, H - 1), fill=OUTLINE)
    return img


def cafe_window() -> Image.Image:
    """Окно зала 34×24 с видом на деревню."""
    img = Image.new("RGBA", (34, 24), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, 33, 21), fill=WOOD, outline=OUTLINE)
    d.rectangle((2, 2, 31, 19), fill=(132, 186, 214, 255))
    d.rectangle((2, 14, 31, 19), fill=(74, 132, 66, 255))
    for x, r in ((8, 4), (22, 5), (29, 3)):
        d.ellipse((x - r, 13 - r, x + r, 13 + r), fill=(54, 110, 58, 255))
    d.line((4, 5, 9, 5), fill=MILK)
    d.line((18, 4, 25, 4), fill=MILK)
    d.rectangle((16, 2, 17, 19), fill=WOOD_D)
    d.line((2, 10, 31, 10), fill=WOOD_D)
    d.rectangle((0, 20, 33, 23), fill=WOOD_L, outline=OUTLINE)
    return img


def cafe_menu() -> Image.Image:
    """Меловое меню над стойкой 44×26."""
    img = Image.new("RGBA", (44, 26), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle((0, 0, 43, 25), fill=WOOD, outline=OUTLINE)
    d.rectangle((2, 2, 41, 23), fill=CHALK)
    draw_cup(d, 5, 4)
    for i, y in enumerate((5, 8, 14, 17, 20)):
        x0 = 19 if y < 12 else 5
        d.line((x0, y, 32 - (i * 5) % 7, y), fill=MILK if i % 2 == 0 else CREAM_D)
        d.line((36, y, 39, y), fill=GOLD)
    return img


def cafe_shelf() -> Image.Image:
    """Полка с банками зерна 46×24."""
    img = Image.new("RGBA", (46, 24), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    for y in (10, 22):
        d.rectangle((0, y, 45, y + 1), fill=WOOD_L, outline=OUTLINE)
    beans = [(74, 42, 30, 255), (122, 74, 44, 255), (150, 164, 96, 255), (98, 54, 36, 255), (176, 112, 60, 255)]
    for i in range(5):
        for y in (2, 14):
            x = 2 + i * 9
            c = beans[(i + (y > 5) * 2) % 5]
            d.rectangle((x, y, x + 6, y + 7), fill=(196, 220, 226, 255), outline=OUTLINE)
            d.rectangle((x + 1, y + 3, x + 5, y + 6), fill=c)
            d.rectangle((x + 1, y, x + 5, y), fill=GOLD_D)
    return img


def cafe_counter() -> Image.Image:
    """Стойка баристы 112×40: эспрессо-машина, мельница, чашки и витрина с выпечкой."""
    W, H = 112, 40
    img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rectangle((3, H - 5, W - 3, H - 1), fill=SHADOW)
    # корпус
    d.rectangle((2, 22, W - 3, H - 3), fill=WOOD, outline=OUTLINE)
    for x in range(8, W - 10, 14):
        d.rectangle((x, 26, x + 9, H - 6), fill=TEAL, outline=OUTLINE)
        d.line((x + 1, 27, x + 8, 27), fill=TEAL_L)
    d.rectangle((0, 16, W - 1, 22), fill=(196, 140, 86, 255), outline=OUTLINE)
    d.line((1, 17, W - 2, 17), fill=(222, 172, 112, 255))
    # эспрессо-машина
    d.rectangle((8, 2, 33, 17), fill=STONE_L, outline=OUTLINE)
    d.rectangle((9, 3, 32, 6), fill=RED)
    d.line((9, 3, 32, 3), fill=(224, 106, 84, 255))
    d.rectangle((11, 10, 30, 15), fill=(46, 40, 50, 255))
    for x in (14, 24):
        d.rectangle((x, 9, x + 3, 11), fill=STONE_D, outline=OUTLINE)
        d.rectangle((x, 13, x + 3, 15), fill=MILK)
        d.line((x, 13, x + 3, 13), fill=COFFEE)
    d.point((29, 8), fill=GOLD)
    # мельница
    d.polygon([(38, 2), (47, 2), (45, 7), (40, 7)], fill=(196, 220, 226, 255), outline=OUTLINE)
    d.rectangle((40, 4, 45, 6), fill=COFFEE)
    d.rectangle((39, 8, 46, 17), fill=(58, 52, 62, 255), outline=OUTLINE)
    d.point((43, 11), fill=GOLD)
    # стопка чашек
    for k in range(3):
        d.rectangle((69, 13 - k * 3, 75, 15 - k * 3), fill=MILK, outline=OUTLINE)
    # витрина с выпечкой
    d.rectangle((78, 5, 105, 17), fill=(176, 206, 214, 255), outline=OUTLINE)
    d.line((79, 6, 104, 6), fill=MILK)
    d.line((79, 11, 104, 11), fill=WOOD_L)
    for x in (81, 88, 95):
        d.rectangle((x, 8, x + 4, 10), fill=GOLD)
        d.line((x, 10, x + 4, 10), fill=GOLD_D)
        d.rectangle((x + 2, 13, x + 6, 15), fill=(150, 84, 48, 255))
        d.line((x + 2, 13, x + 6, 13), fill=MILK)
    return img


def cafe_table() -> Image.Image:
    """Круглый столик 28×22 с двумя чашками."""
    img = Image.new("RGBA", (28, 22), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((4, 16, 23, 21), fill=SHADOW)
    d.rectangle((12, 10, 15, 19), fill=WOOD_D, outline=OUTLINE)
    d.rectangle((8, 18, 19, 19), fill=OUTLINE)
    d.ellipse((1, 2, 26, 14), fill=WOOD, outline=OUTLINE)
    d.ellipse((1, 0, 26, 12), fill=(196, 140, 86, 255), outline=OUTLINE)
    d.arc((3, 2, 24, 10), 190, 300, fill=(222, 172, 112, 255))
    for x in (6, 17):
        d.rectangle((x, 4, x + 4, 7), fill=MILK, outline=OUTLINE)
        d.line((x + 1, 5, x + 3, 5), fill=COFFEE)
    return img


# материки 32×12, карта замыкается по кругу
CONTINENTS = [
    "..####..........####.######.....",
    ".#######.......############.....",
    ".######.#......#############....",
    "..####..........##.########.....",
    "...###.........#####.####.#.....",
    "....##........#######.##..#.....",
    ".....###......#######.#...##....",
    ".....####.......####......#.#...",
    ".....####.......####.......##...",
    ".....###........###.#.....####..",
    ".....##.........##........###...",
    ".....#....................#.....",
]


def globe() -> Image.Image:
    """Глобус на подставке, 16 кадров 24×32: поворот на две клетки карты за кадр."""
    frames = []
    cx, cy, r = 11.5, 11.5, 9.6
    sea, sea_d, sea_l = (52, 104, 158, 255), (34, 70, 118, 255), (92, 150, 196, 255)
    land, land_d = (196, 152, 82, 255), (142, 102, 56, 255)
    for k in range(16):
        f = Image.new("RGBA", (24, 32), (0, 0, 0, 0))
        d = ImageDraw.Draw(f)
        d.ellipse((4, 27, 19, 31), fill=SHADOW)
        d.rectangle((10, 21, 13, 28), fill=GOLD_D, outline=OUTLINE)
        d.rectangle((6, 27, 17, 29), fill=WOOD, outline=OUTLINE)
        d.arc((0, 0, 23, 23), 60, 260, fill=GOLD_D)
        for y in range(24):
            for x in range(24):
                dx, dy = (x - cx) / r, (y - cy) / r
                q = dx * dx + dy * dy
                if q > 1.18:
                    continue
                if q > 1:
                    f.putpixel((x, y), OUTLINE)
                    continue
                lat = math.asin(dy)
                lon = math.asin(max(-1, min(1, dx / max(0.05, math.cos(lat)))))
                row = min(11, int((lat / math.pi + 0.5) * 12))
                col = int((lon / math.pi) * 16 + 32 + 8 + k * 2) % 32
                on = CONTINENTS[row][col] == "#"
                shade = dx * 0.6 + dy * 0.7
                f.putpixel((x, y), (land_d if shade > 0.45 else land) if on else (sea_d if shade > 0.45 else sea_l if shade < -0.62 else sea))
        frames.append(f)
    return strip(frames)


def steam() -> Image.Image:
    """Пар над чашкой, 4 кадра 8×12."""
    frames = []
    for k in range(4):
        f = Image.new("RGBA", (8, 12), (0, 0, 0, 0))
        for i in range(9):
            y = 11 - i
            x = 3 + round(math.sin((i + k * 2) * math.pi / 4))
            a = int(190 * (1 - i / 9))
            f.putpixel((x, y), (255, 250, 238, a))
            if i % 3 == k % 3:
                f.putpixel((x + 1, y), (255, 250, 238, a // 2))
        frames.append(f)
    return strip(frames)


def cafe_rug() -> Image.Image:
    """Овальный ковёр зала 88×44."""
    img = Image.new("RGBA", (88, 44), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.ellipse((0, 0, 87, 43), fill=TEAL_D, outline=OUTLINE)
    d.ellipse((3, 2, 84, 41), fill=CREAM_D)
    d.ellipse((5, 4, 82, 39), fill=TEAL)
    d.ellipse((14, 9, 73, 34), outline=TEAL_L)
    return img


def talk_bubble() -> Image.Image:
    """Облачко над жителем, с которым можно поговорить: 3 кадра 13×12."""
    frames = []
    for k in range(3):
        f = Image.new("RGBA", (13, 12), (0, 0, 0, 0))
        d = ImageDraw.Draw(f)
        d.rectangle((1, 0, 11, 8), fill=OUTLINE)
        d.rectangle((0, 1, 12, 7), fill=OUTLINE)
        d.rectangle((1, 1, 11, 7), fill=MILK)
        d.polygon([(4, 8), (8, 8), (6, 11)], fill=OUTLINE)
        d.line((5, 8, 7, 8), fill=MILK)
        d.point((6, 9), fill=MILK)
        for i, x in enumerate((2, 6, 9)):
            y = 3 if i == k else 4
            d.rectangle((x, y, x + 1, y + 1), fill=RED if i == k else WOOD_D)
        frames.append(f)
    return strip(frames)


def recolor(src: Path, rules: list[tuple[tuple[float, float, float], tuple[float, float, float]]]) -> Image.Image:
    """Другой костюм на той же фигуре. Правило: (оттенок от, до, мин. насыщенность) -> (новый оттенок, ×насыщенность, ×яркость)."""
    img = load(src)
    px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if a < 255:
                continue
            h, s_, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            for (h0, h1, s0), (nh, ks, kv) in rules:
                if h0 <= h * 360 < h1 and s_ >= s0 and v > 0.2:
                    c = colorsys.hsv_to_rgb(nh / 360, min(1, s_ * ks), min(1, v * kv))
                    px[x, y] = (*(round(q * 255) for q in c), a)
                    break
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
    # перекрашенные костюмы: бариста, посетительница кофейни, таксист
    ch = SV / "characters"
    save(recolor(ch / "villager" / "villager_sheet.png", [((260, 330, 0.25), (165, 0.95, 0.8)), ((19, 34, 0.6), (18, 0.75, 0.5))]), "characters/barista.png", 24, 32)
    save(recolor(ch / "villager" / "villager_sheet.png", [((260, 330, 0.25), (215, 1.0, 0.95)), ((19, 34, 0.6), (260, 0.35, 0.36))]), "characters/guest.png", 24, 32)
    save(recolor(ch / "child" / "child_sheet.png", [((0, 16, 0.58), (43, 1.05, 1.1)), ((345, 361, 0.55), (43, 1.05, 1.1)), ((30, 40, 0.65), (22, 0.7, 0.45))]), "characters/driver.png", 24, 32)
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

    save(cafe(), "buildings/cafe.png")
    save(cafe_board(), "props/cafe-board.png")
    save(cafe_wall(), "props/cafe-wall.png")
    save(cafe_window(), "props/cafe-window.png")
    save(cafe_menu(), "props/cafe-menu.png")
    save(cafe_shelf(), "props/cafe-shelf.png")
    save(cafe_counter(), "props/cafe-counter.png")
    save(cafe_table(), "props/cafe-table.png")
    save(cafe_rug(), "props/cafe-rug.png")
    save(globe(), "props/globe.png", 24, 32)
    save(steam(), "fx/steam.png", 8, 12)
    save(talk_bubble(), "fx/talk.png", 13, 12)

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
