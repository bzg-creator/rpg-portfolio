import Phaser from 'phaser';
import { EventBus } from '../EventBus';
import { WorldScene } from './WorldScene';
import { buildArena } from '../world/maps';
import { DEPTH } from '../Lighting';
import type { Dir } from '../assets';

const PLAYER_MAX_HP = 5;
const SLIME_MAX_HP = 6;
const PLAYER_IFRAMES_MS = 850;
const CHASE_SPEED = 30;
const ATTACK_RANGE = 34;
const WINDUP_MS = 520;
const LUNGE_SPEED = 150;
const KNOCKBACK = 200;
/** Кадры атаки слизня (0-based из 6): прыжок и приземление — в них он опасен. */
const SLAM_ACTIVE = [3, 4];

type SlimeState = 'waiting' | 'chasing' | 'windup' | 'attacking' | 'recover' | 'hurt' | 'dead';

/** Тренировочный бой: один слизень, ближняя атака, здоровье и реакция на попадание. */
export class ArenaScene extends WorldScene {
  slime!: Phaser.Physics.Arcade.Sprite;
  slimeState: SlimeState = 'waiting';
  playerHp = PLAYER_MAX_HP;
  slimeHp = SLIME_MAX_HP;
  ended = false;
  private slimeDir: Dir = 'down';
  private playerVulnerableAt = 0;
  private nextAttackAt = 0;
  /** Номер атаки слизня и номер взмаха героя: одна атака — максимум один урон. */
  private slimeAttackId = 0;
  private slimeAttackHit = -1;
  private lastSwingHit = -1;
  private slamActive = false;
  private warn?: Phaser.GameObjects.Text;

  constructor() {
    super('Arena');
    this.spaceInteracts = false;
  }

  protected buildMap() {
    return buildArena();
  }

  protected override onCreate(): void {
    this.playerHp = PLAYER_MAX_HP;
    this.slimeHp = SLIME_MAX_HP;
    this.ended = false;
    this.slimeState = 'waiting';
    this.playerVulnerableAt = 0;
    this.slimeAttackId = 0;
    this.slimeAttackHit = -1;
    this.lastSwingHit = -1;
    this.slamActive = false;
    this.slimeDir = 'down';
    this.warn = undefined;
    this.player.facing = 'up';
    this.player.play('hero-idle-up');

    const s = this.def.spawns.slime ?? { x: 208, y: 128 };
    this.slime = this.physics.add.sprite(s.x, s.y, 'monsters/slime', 0).setOrigin(0.5, 29 / 32);
    const body = this.slime.body as Phaser.Physics.Arcade.Body;
    body.setSize(14, 8).setOffset(9, 21);
    this.slime.setCollideWorldBounds(true);
    this.physics.add.collider(this.slime, this.collisionLayer);
    this.physics.add.collider(this.slime, this.solids);
    this.slime.play('slime-idle-down');
    this.slime.on(Phaser.Animations.Events.ANIMATION_UPDATE, (anim: Phaser.Animations.Animation, frame: Phaser.Animations.AnimationFrame) => {
      if (!anim.key.startsWith('slime-attack-')) return;
      const i = frame.index - 1;
      if (i === SLAM_ACTIVE[0]) this.lunge();
      this.slamActive = SLAM_ACTIVE.includes(i);
    });
    this.slime.on(Phaser.Animations.Events.ANIMATION_COMPLETE, (anim: Phaser.Animations.Animation) => {
      if (anim.key.startsWith('slime-attack-') && this.slimeState === 'attacking') this.recover();
      if (anim.key.startsWith('slime-hurt-') && this.slimeState === 'hurt') this.slimeState = 'chasing';
    });

    this.player.setStrikeHandler((swing) => this.strike(swing));

    // короткая пауза перед боем
    this.time.delayedCall(900, () => {
      if (this.slimeState === 'waiting' && !this.ended) {
        this.slimeState = 'chasing';
        this.nextAttackAt = this.time.now + 600;
        this.floatText(this.slime.x, this.slime.y - 26, 'БОЙ!', '#ffe7a2');
      }
    });

    this.listen(
      EventBus.on('arena:retry', () => {
        if (this.transitioning || !this.ended) return;
        this.transitioning = true;
        this.scene.restart({ spawn: 'entry' });
      }),
    );
    this.listen(EventBus.on('arena:leave', () => this.goTo('Village', 'arena')));
    this.emitHud();
  }

  private emitHud(): void {
    EventBus.emit('arena:hud', {
      playerHp: this.playerHp,
      playerMaxHp: PLAYER_MAX_HP,
      slimeHp: this.slimeHp,
      slimeMaxHp: SLIME_MAX_HP,
    });
  }

  protected override beforeMove(): void {
    if (!this.ended && this.controls.attack()) this.player.attack();
  }

  protected override afterMove(time: number): void {
    this.slime.setDepth(this.slime.y);
    this.warn?.setPosition(this.slime.x, this.slime.y - 30);
    if (this.ended) return;

    if (this.slimeState === 'chasing') {
      const to = new Phaser.Math.Vector2(this.player.x - this.slime.x, this.player.y - this.slime.y);
      const dist = to.length();
      this.slimeDir = dirOf(to);
      if (dist < ATTACK_RANGE && time >= this.nextAttackAt) {
        this.windup();
      } else if (dist > 14) {
        to.normalize().scale(CHASE_SPEED);
        this.slime.setVelocity(to.x, to.y);
        this.slime.play(`slime-move-${this.slimeDir}`, true);
      } else {
        this.slime.setVelocity(0, 0);
        this.slime.play(`slime-idle-${this.slimeDir}`, true);
      }
    }

    // урон только в активных кадрах прыжка и не чаще одного раза за атаку
    if (this.slimeState === 'attacking' && this.slamActive && this.slimeAttackHit !== this.slimeAttackId) {
      const pb = this.player.body2;
      const sb = this.slime.body as Phaser.Physics.Arcade.Body;
      // запас покрывает «дыхание» тела во время подготовки (масштаб ±15%)
      const hit = new Phaser.Geom.Rectangle(sb.x - 4, sb.y - 5, sb.width + 8, sb.height + 8);
      if (Phaser.Geom.Intersects.RectangleToRectangle(hit, new Phaser.Geom.Rectangle(pb.x, pb.y, pb.width, pb.height))) {
        this.slimeAttackHit = this.slimeAttackId;
        this.hurtPlayer();
      }
    }
  }

  /** Подготовка к атаке: остановка, вспышки и «!» над слизнем. */
  private windup(): void {
    this.slimeState = 'windup';
    this.slime.setVelocity(0, 0);
    this.slime.play(`slime-idle-${this.slimeDir}`, true);
    this.slime.anims.timeScale = 2.2;
    this.warn = this.add
      .text(this.slime.x, this.slime.y - 30, '!', { fontFamily: '"Press Start 2P", monospace', fontSize: '8px', color: '#ff6b4a', stroke: '#2b1d14', strokeThickness: 3 })
      .setOrigin(0.5)
      .setDepth(DEPTH.fx);
    this.tweens.add({ targets: this.warn, scale: { from: 0.6, to: 1.2 }, yoyo: true, repeat: 1, duration: WINDUP_MS / 4 });
    this.tweens.add({ targets: this.slime, scaleX: 1.15, scaleY: 0.85, duration: WINDUP_MS / 2, yoyo: true, ease: 'Sine.InOut' });
    const blink = this.time.addEvent({
      delay: 90,
      repeat: Math.floor(WINDUP_MS / 90) - 1,
      callback: () => {
        if (this.slimeState !== 'windup') return;
        if (this.slime.isTinted) this.slime.clearTint();
        else this.slime.setTint(0xff8a7a);
      },
    });
    this.time.delayedCall(WINDUP_MS, () => {
      // сначала снимаем телеграф, потом решаем, атаковать ли
      blink.remove();
      this.clearWarn();
      this.slime.clearTint();
      this.slime.anims.timeScale = 1;
      if (this.slimeState !== 'windup' || this.ended) return;
      this.slimeState = 'attacking';
      this.slimeAttackId += 1;
      // направление прыжка фиксируется в конце подготовки
      this.slimeDir = dirOf(new Phaser.Math.Vector2(this.player.x - this.slime.x, this.player.y - this.slime.y));
      this.slime.play(`slime-attack-${this.slimeDir}`);
    });
  }

  private lunge(): void {
    if (this.slimeState !== 'attacking') return;
    const to = new Phaser.Math.Vector2(this.player.x - this.slime.x, this.player.y - this.slime.y);
    if (to.lengthSq() === 0) to.set(0, 1);
    to.normalize().scale(LUNGE_SPEED);
    this.slime.setVelocity(to.x, to.y);
    this.time.delayedCall(170, () => {
      if (this.slimeState === 'attacking') this.slime.setVelocity(0, 0);
    });
  }

  private recover(): void {
    this.slimeState = 'recover';
    this.slamActive = false;
    this.slime.setVelocity(0, 0);
    this.slime.play(`slime-idle-${this.slimeDir}`, true);
    this.time.delayedCall(480, () => {
      if (this.slimeState === 'recover') {
        this.slimeState = 'chasing';
        this.nextAttackAt = this.time.now + 700;
      }
    });
  }

  private clearWarn(): void {
    this.warn?.destroy();
    this.warn = undefined;
  }

  /** Кадр удара героя: проверка попадания перед ним, один урон за взмах. */
  private strike(swing: number): void {
    if (this.ended || this.slimeState === 'dead' || this.slimeState === 'waiting' || swing === this.lastSwingHit) return;
    const f = this.player.feet;
    const dir = this.player.facingVector();
    const cx = f.x + dir.x * 13;
    const cy = f.y - 6 + dir.y * 12;
    this.slashFx(cx, cy, dir);
    const hitbox = new Phaser.Geom.Rectangle(cx - 11, cy - 10, 22, 20);
    const sb = this.slime.body as Phaser.Physics.Arcade.Body;
    const slimeRect = new Phaser.Geom.Rectangle(sb.x, sb.y - 8, sb.width, sb.height + 8);
    if (!Phaser.Geom.Intersects.RectangleToRectangle(hitbox, slimeRect)) return;
    this.lastSwingHit = swing;
    this.hitSlime(dir);
  }

  private slashFx(x: number, y: number, dir: Phaser.Math.Vector2): void {
    const g = this.add.graphics().setDepth(DEPTH.fx);
    const angle = Math.atan2(dir.y, dir.x);
    g.lineStyle(2, 0xffffff, 0.9);
    g.beginPath();
    g.arc(x - dir.x * 6, y - dir.y * 6, 11, angle - 1.0, angle + 1.0);
    g.strokePath();
    this.tweens.add({ targets: g, alpha: 0, duration: 130, onComplete: () => g.destroy() });
  }

  private hitSlime(dir: Phaser.Math.Vector2): void {
    this.slimeHp = Math.max(0, this.slimeHp - 1);
    this.emitHud();
    this.clearWarn();
    this.floatText(this.slime.x, this.slime.y - 22, '-1', '#ffffff');
    this.splash(this.slime.x, this.slime.y - 8);
    this.cameras.main.shake(80, 0.004);
    // короткая вспышка белым и микропауза на попадании
    this.slime.setTintFill(0xffffff);
    this.time.delayedCall(70, () => this.slime.clearTint());
    this.slime.anims.timeScale = 1;
    this.tweens.killTweensOf(this.slime);
    this.slime.setScale(1);

    if (this.slimeHp <= 0) {
      this.killSlime();
      return;
    }
    this.slimeState = 'hurt';
    this.slamActive = false;
    this.slime.play(`slime-hurt-${this.slimeDir}`);
    this.slime.setVelocity(dir.x * KNOCKBACK, dir.y * KNOCKBACK);
    this.time.delayedCall(140, () => {
      if (this.slimeState !== 'dead') this.slime.setVelocity(0, 0);
    });
    this.nextAttackAt = this.time.now + 650;
  }

  private killSlime(): void {
    this.slimeState = 'dead';
    this.slamActive = false;
    this.slime.setVelocity(0, 0);
    (this.slime.body as Phaser.Physics.Arcade.Body).enable = false;
    this.slime.play(`slime-death-${this.slimeDir}`); // последний кадр — лужица, остаётся на месте
    this.finish(true);
  }

  private hurtPlayer(): void {
    if (this.ended || this.time.now < this.playerVulnerableAt) return;
    this.playerHp = Math.max(0, this.playerHp - 1);
    this.playerVulnerableAt = this.time.now + PLAYER_IFRAMES_MS;
    this.emitHud();
    this.cameras.main.shake(120, 0.006);
    this.floatText(this.player.x, this.player.y - 30, '-1', '#ff8a7a');

    const away = new Phaser.Math.Vector2(this.player.x - this.slime.x, this.player.y - this.slime.y);
    if (away.lengthSq() === 0) away.set(0, 1);
    away.normalize().scale(KNOCKBACK);
    this.player.cancelAttack();
    this.player.frozen = true;
    this.player.setVelocity(away.x, away.y);
    this.player.setTint(0xff6b5a);
    this.time.delayedCall(160, () => {
      this.player.clearTint();
      this.player.setVelocity(0, 0);
      if (this.playerHp > 0) this.player.frozen = false;
    });
    this.tweens.add({ targets: this.player, alpha: 0.35, duration: 90, yoyo: true, repeat: 4, onComplete: () => this.player.setAlpha(1) });

    if (this.playerHp <= 0) {
      this.slime.setVelocity(0, 0);
      this.slimeState = 'recover';
      this.slime.play(`slime-idle-${this.slimeDir}`, true);
      this.time.delayedCall(180, () => {
        this.player.setTint(0x8a8a8a);
        this.player.anims.stop();
        this.tweens.add({ targets: this.player, angle: 90, duration: 260 });
      });
      this.finish(false);
    }
  }

  private finish(won: boolean): void {
    if (this.ended) return;
    this.ended = true;
    this.clearWarn();
    this.time.delayedCall(won ? 900 : 650, () => {
      // игрок уже уходит с арены — итог не показываем
      if (!this.transitioning) EventBus.emit('arena:result', { won });
    });
  }

  private floatText(x: number, y: number, text: string, color: string): void {
    const t = this.add
      .text(x, y, text, { fontFamily: '"Press Start 2P", monospace', fontSize: '8px', color, stroke: '#2b1d14', strokeThickness: 3 })
      .setOrigin(0.5)
      .setDepth(DEPTH.fx);
    this.tweens.add({ targets: t, y: y - 12, alpha: 0, duration: 650, ease: 'Quad.Out', onComplete: () => t.destroy() });
  }

  private splash(x: number, y: number): void {
    for (let i = 0; i < 8; i++) {
      const p = this.add.rectangle(x, y, 2, 2, i % 2 ? 0x5fbf4a : 0xd8ffb0).setDepth(DEPTH.fx);
      const a = (Math.PI * 2 * i) / 8 + Phaser.Math.FloatBetween(-0.3, 0.3);
      this.tweens.add({
        targets: p,
        x: x + Math.cos(a) * 14,
        y: y + Math.sin(a) * 10 - 4,
        alpha: 0,
        duration: 340,
        ease: 'Quad.Out',
        onComplete: () => p.destroy(),
      });
    }
  }
}

function dirOf(v: Phaser.Math.Vector2): Dir {
  if (Math.abs(v.x) > Math.abs(v.y)) return v.x < 0 ? 'left' : 'right';
  return v.y < 0 ? 'up' : 'down';
}
