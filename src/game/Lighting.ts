import Phaser from 'phaser';
import { EventBus } from './EventBus';
import { forcedPhase, lightingAt, PHASE_LABEL, timeOfDay, type Phase } from './DayNight';
import type { LightDef, ObjDef } from './world/MapDef';

/** Слои поверх мира: затемнение (MULTIPLY), ореолы (ADD), таблички — выше всего. */
export const DEPTH = { overlay: 100_000, glow: 100_001, label: 100_002, fx: 100_003 } as const;

interface Glow {
  img: Phaser.GameObjects.Image;
  def: LightDef;
  seed: number;
  baseScale: number;
}

/**
 * Освещение сцены по общим часам: плавный оттенок окружения,
 * огни, которые зажигаются в темноте, и мягкие ореолы.
 */
export class Lighting {
  private readonly overlay: Phaser.GameObjects.Rectangle;
  private readonly glows: Glow[] = [];
  private readonly lit: Array<{ sprite: Phaser.GameObjects.Sprite; lit: NonNullable<ObjDef['lit']>; on: boolean }> = [];
  private lastKey = '';
  /** Последняя применённая темнота — днём ничего не пересчитываем. */
  private appliedDark = -1;

  constructor(private readonly scene: Phaser.Scene, worldW: number, worldH: number, private readonly outdoor: number) {
    const m = 400;
    this.overlay = scene.add
      .rectangle(-m, -m, worldW + m * 2, worldH + m * 2, 0xffffff)
      .setOrigin(0)
      .setDepth(DEPTH.overlay)
      .setBlendMode(Phaser.BlendModes.MULTIPLY);
  }

  addLight(x: number, y: number, def: LightDef): void {
    const img = this.scene.add
      .image(x, y, 'fx/glow')
      .setDepth(DEPTH.glow)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(def.color)
      .setAlpha(0);
    const baseScale = (def.radius * 2) / 64;
    img.setScale(baseScale);
    this.glows.push({ img, def, seed: Math.random() * 1000, baseScale });
  }

  /** Спрайт, который «горит» только в темноте (фонарь, костёр, факел). */
  addLit(sprite: Phaser.GameObjects.Sprite, lit: NonNullable<ObjDef['lit']>): void {
    sprite.setFrame(lit.off);
    this.lit.push({ sprite, lit, on: false });
  }

  update(time: number): void {
    const t = timeOfDay();
    const L = lightingAt(t);
    // в помещении ночь мягче: смешиваем цвет с белым
    const k = this.outdoor;
    const r = 255 + (((L.tint >> 16) & 0xff) - 255) * k;
    const g = 255 + (((L.tint >> 8) & 0xff) - 255) * k;
    const b = 255 + ((L.tint & 0xff) - 255) * k;
    this.overlay.setFillStyle((Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b));
    this.overlay.setVisible(k > 0 && L.dark > 0.001);

    const dark = L.dark;
    this.emitIfChanged(L.phase);
    if (dark === 0 && this.appliedDark === 0) return;
    this.appliedDark = dark;
    // ореол разгорается вместе с пламенем, а не раньше него
    const ramp = Math.min(1, Math.max(0, (dark - 0.1) / 0.25));
    const glowLevel = ramp * ramp * (3 - 2 * ramp);
    for (const gl of this.glows) {
      const kindAlpha = gl.def.kind === 'window' ? 0.55 : gl.def.kind === 'lamp' ? 0.8 : 0.9;
      let flicker = 1;
      if (gl.def.kind === 'fire') flicker = 0.86 + 0.14 * Math.sin(time * 0.013 + gl.seed) * Math.sin(time * 0.007 + gl.seed * 2);
      else if (gl.def.kind === 'lamp') flicker = 0.95 + 0.05 * Math.sin(time * 0.004 + gl.seed);
      gl.img.setAlpha(glowLevel * kindAlpha * flicker);
      gl.img.setScale(gl.baseScale * (0.96 + 0.04 * flicker));
    }

    const on = dark > 0.15;
    for (const l of this.lit) {
      if (on === l.on) continue;
      l.on = on;
      if (on) l.sprite.play({ key: l.lit.anim, startFrame: Math.floor(Math.random() * 3) });
      else {
        l.sprite.stop();
        l.sprite.setFrame(l.lit.off);
      }
    }
  }

  private emitIfChanged(phase: Phase): void {
    const forced = forcedPhase();
    const key = `${phase}:${forced ?? 'auto'}`;
    if (key === this.lastKey) return;
    this.lastKey = key;
    EventBus.emit('game:time', { phase, label: PHASE_LABEL[phase], forced: forced !== null });
  }

  /** Текущая темнота 0..1 — для HUD и проверок. */
  static darkness(): number {
    return lightingAt(timeOfDay()).dark;
  }
}
