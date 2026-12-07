import Phaser from 'phaser';
import type { Dir } from './assets';

export const PLAYER_SPEED = 74;
/**
 * Кадр атаки, на котором меч достигает цели (0-based, из 4 кадров).
 * Должен быть ≥ 1: в Phaser 3.90 ANIMATION_UPDATE не приходит на первом кадре.
 */
export const STRIKE_FRAME = 2;
if (STRIKE_FRAME < 1) throw new Error('STRIKE_FRAME должен быть ≥ 1');

/** Кадр героя 24×32: ноги на строке 30. */
const FOOT_Y = 30;
const BODY_W = 10;
const BODY_H = 6;

type State = 'idle' | 'walk' | 'attack';

/**
 * Герой: ожидание, ходьба и атака в четырёх направлениях.
 * Физическое тело — прямоугольник у ног, поэтому герой проходит перед и за объектами.
 */
export class Player extends Phaser.Physics.Arcade.Sprite {
  facing: Dir = 'down';
  /** Внешняя блокировка движения (отбрасывание, переход, поражение). */
  frozen = false;
  private mode: State = 'idle';
  /** Номер взмаха — чтобы один удар не засчитывался дважды. */
  swing = 0;
  private onStrike?: (swing: number) => void;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    super(scene, x, y, 'characters/hero', 0);
    scene.add.existing(this);
    scene.physics.add.existing(this);
    this.setOrigin(0.5, FOOT_Y / 32);
    const body = this.body as Phaser.Physics.Arcade.Body;
    body.setSize(BODY_W, BODY_H).setOffset((24 - BODY_W) / 2, FOOT_Y - BODY_H);
    this.setCollideWorldBounds(true);
    this.play(`hero-idle-${this.facing}`);
    this.on(Phaser.Animations.Events.ANIMATION_UPDATE, (anim: Phaser.Animations.Animation, frame: Phaser.Animations.AnimationFrame) => {
      if (anim.key.startsWith('hero-attack') && frame.index - 1 === STRIKE_FRAME) this.onStrike?.(this.swing);
    });
    this.on(Phaser.Animations.Events.ANIMATION_COMPLETE, (anim: Phaser.Animations.Animation) => {
      if (anim.key.startsWith('hero-attack')) {
        this.mode = 'idle';
        this.play(`hero-idle-${this.facing}`, true);
      }
    });
    this.syncDepth();
  }

  get body2(): Phaser.Physics.Arcade.Body {
    return this.body as Phaser.Physics.Arcade.Body;
  }

  /** Центр ног — для триггеров и атаки. */
  get feet(): Phaser.Math.Vector2 {
    return new Phaser.Math.Vector2(this.body2.center.x, this.body2.center.y);
  }

  get attacking(): boolean {
    return this.mode === 'attack';
  }

  setStrikeHandler(fn: (swing: number) => void): void {
    this.onStrike = fn;
  }

  syncDepth(): void {
    this.setDepth(this.y);
  }

  /** Движение с нормализацией диагонали; при остановке сохраняется направление взгляда. */
  move(input: Phaser.Math.Vector2): void {
    if (this.frozen || this.mode === 'attack') {
      if (this.mode === 'attack') this.setVelocity(0, 0);
      this.syncDepth();
      return;
    }
    if (input.lengthSq() === 0) {
      this.setVelocity(0, 0);
      this.enter('idle');
      this.syncDepth();
      return;
    }
    this.facing = pickFacing(input, this.facing);
    const v = input.clone().normalize().scale(PLAYER_SPEED);
    this.setVelocity(v.x, v.y);
    this.enter('walk');
    this.syncDepth();
  }

  /** Удар в сторону взгляда. Возвращает false, если герой уже бьёт или скован. */
  attack(): boolean {
    if (this.frozen || this.mode === 'attack') return false;
    this.swing += 1;
    this.mode = 'attack';
    this.setVelocity(0, 0);
    this.play(`hero-attack-${this.facing}`);
    return true;
  }

  halt(): void {
    this.setVelocity(0, 0);
    if (this.mode !== 'attack') this.enter('idle');
  }

  /** Сбросить атаку (например, при получении урона). */
  cancelAttack(): void {
    if (this.mode === 'attack') {
      this.mode = 'idle';
      this.play(`hero-idle-${this.facing}`, true);
    }
  }

  private enter(next: 'idle' | 'walk'): void {
    const key = `hero-${next}-${this.facing}`;
    if (this.mode !== next || this.anims.currentAnim?.key !== key) {
      this.mode = next;
      this.play(key, true);
    }
  }

  facingVector(): Phaser.Math.Vector2 {
    switch (this.facing) {
      case 'up':
        return new Phaser.Math.Vector2(0, -1);
      case 'down':
        return new Phaser.Math.Vector2(0, 1);
      case 'left':
        return new Phaser.Math.Vector2(-1, 0);
      case 'right':
        return new Phaser.Math.Vector2(1, 0);
    }
  }
}

/** По диагонали сохраняем прежнюю ось взгляда — так анимация не дёргается. */
export function pickFacing(input: Phaser.Math.Vector2, prev: Dir): Dir {
  const horiz: Dir = input.x < 0 ? 'left' : 'right';
  const vert: Dir = input.y < 0 ? 'up' : 'down';
  if (input.y === 0) return horiz;
  if (input.x === 0) return vert;
  return prev === 'left' || prev === 'right' ? horiz : vert;
}
