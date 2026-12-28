#!/usr/bin/env bash
# Все кадры сцены «Кофе дома»: Blender Cycles на видеокарте, около 15 минут. Готовые кадры пропускаются.
# Один раз: python -m venv work/blender && work/blender/Scripts/pip install bpy==4.5.18
# Текстуры (Poly Haven, CC0) лежат в work/brew3d/tex: wood_table_001 (diffuse, rough, nor_gl), brown_photostudio_02 (hdri).
set -e
cd "$(dirname "$0")/../.."
export PYTHONIOENCODING=utf8
for group in ${@:-plate gear cone server press cup kettle}; do
  work/blender/Scripts/python scripts/brew3d/render.py "$group" --res 1080 --spp 128 | grep --line-buffered -aE 'КАДР|ГОТОВО|Error'
done
python scripts/brew3d/pack.py
