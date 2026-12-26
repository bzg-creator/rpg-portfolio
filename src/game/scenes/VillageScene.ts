import Phaser from 'phaser';
import { saveRecord } from '../../games/games';
import { EventBus } from '../EventBus';
import { WorldScene } from './WorldScene';
import { buildVillage } from '../world/maps';

/** Где прячутся сбежавшие куры: дорожки и лужайки, куда герой может дойти. */
export const HEN_SPOTS: Array<[number, number]> = [[168, 254], [206, 340], [300, 226], [470, 250], [544, 196], [464, 206], [372, 412]];
const HENS_SECONDS = 60;
const CATCH_RADIUS = 13;
const FLEE_RADIUS = 34;
/** Курица не убегает дальше этого от своего места, поэтому не застревает в домах. */
const LEASH = 18;
const FLEE_SPEED = 46;

interface Hen { sprite: Phaser.GameObjects.Sprite; home: [number, number] }

export class VillageScene extends WorldScene {
  private hens: Hen[] = [];
  private left = 0;
  private clock?: Phaser.Time.TimerEvent;

  constructor() {
    super('Village');
  }

  protected buildMap() {
    return buildVillage();
  }

  protected override onCreate(): void {
    this.hens = [];
    this.clock = undefined;
    this.listen(() => EventBus.emit('hens:hud', null));
  }

  protected override onHens(): void {
    if (this.clock) return this.say(`Ещё гуляют: ${this.hens.length}. Ищите у дорожек.`);
    this.left = HENS_SECONDS;
    this.hens = HEN_SPOTS.map((home) => {
      const sprite = this.add.sprite(home[0], home[1], 'characters/chicken', 0).setOrigin(0.5, 15 / 16).setDepth(home[1]);
      sprite.play(`chicken-idle-${Math.random() < 0.5 ? 'left' : 'right'}`);
      return { sprite, home };
    });
    this.say(`Их ${HEN_SPOTS.length}. Подойдите к курице вплотную.`);
    this.hud();
    this.clock = this.time.addEvent({
      delay: 1000,
      loop: true,
      callback: () => {
        if (this.controls.locked) return; // открыто окно: время не идёт
        this.left--;
        if (this.left <= 0) this.finish();
        else this.hud();
      },
    });
  }

  protected override afterMove(): void {
    if (!this.clock) return;
    const { x, y } = this.player.feet;
    const step = (FLEE_SPEED * this.game.loop.delta) / 1000;
    for (const hen of [...this.hens]) {
      const { sprite, home } = hen;
      const dx = sprite.x - x;
      const dy = sprite.y - 3 - y;
      const dist = Math.hypot(dx, dy);
      if (dist < CATCH_RADIUS) {
        this.caught(hen);
      } else if (dist < FLEE_RADIUS) {
        const nx = sprite.x + (dx / dist) * step;
        const ny = sprite.y + (dy / dist) * step;
        if (Math.hypot(nx - home[0], ny - home[1]) < LEASH) sprite.setPosition(nx, ny).setDepth(ny);
        sprite.play(`chicken-walk-${dx < 0 ? 'left' : 'right'}`, true);
      } else if (sprite.anims.currentAnim?.key.includes('walk')) {
        sprite.play(`chicken-idle-${dx < 0 ? 'left' : 'right'}`);
      }
    }
  }

  private caught(hen: Hen): void {
    this.hens = this.hens.filter((h) => h !== hen);
    this.tweens.add({
      targets: hen.sprite,
      y: hen.sprite.y - 18,
      alpha: 0,
      duration: 320,
      ease: 'Quad.easeOut',
      onComplete: () => hen.sprite.destroy(),
    });
    if (this.hens.length === 0) this.finish();
    else this.hud();
  }

  private finish(): void {
    this.clock?.remove();
    this.clock = undefined;
    const spent = HENS_SECONDS - this.left;
    const missed = this.hens.length;
    this.hens.forEach((h) => h.sprite.destroy());
    this.hens = [];
    EventBus.emit('hens:hud', null);
    if (missed) this.say(`Время вышло, осталось кур: ${missed}. Фермер ждёт у огорода.`);
    else this.say(`Все куры дома за ${spent} с.${saveRecord('hens', spent, 'less') ? ' Это ваш рекорд.' : ''}`);
  }

  private hud(): void {
    EventBus.emit('hens:hud', { caught: HEN_SPOTS.length - this.hens.length, total: HEN_SPOTS.length, left: this.left });
  }

  private say(text: string): void {
    EventBus.emit('hens:say', { text });
  }
}
