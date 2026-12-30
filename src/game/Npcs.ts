import Phaser from 'phaser';
import type { Dir } from './assets';
import type { NpcDef } from './world/MapDef';

const ANIMALS: ReadonlySet<NpcDef['kind']> = new Set(['cat', 'chicken', 'butterfly']);
const isHuman = (kind: NpcDef['kind']) => !ANIMALS.has(kind);
/** С какого расстояния (до ног героя) можно заговорить. */
const TALK_REACH = 26;

interface Walker {
  def: NpcDef;
  sprite: Phaser.GameObjects.Sprite;
  target?: Phaser.Math.Vector2;
  waitUntil: number;
  leg: number;
  speed: number;
  /** Разговаривает: стоит лицом к герою. */
  held?: boolean;
}

/** Жители и животные: прогулки по маршруту, блуждание, порхание бабочек. */
export class Npcs {
  private readonly walkers: Walker[] = [];

  constructor(private readonly scene: Phaser.Scene, defs: NpcDef[], solids: Phaser.Physics.Arcade.StaticGroup) {
    for (const def of defs) {
      if (def.kind === 'butterfly') {
        this.butterfly(def);
        continue;
      }
      const human = isHuman(def.kind);
      const sprite = scene.add.sprite(def.x, def.y, `characters/${def.kind}`, 0).setOrigin(0.5, human ? 30 / 32 : 15 / 16);
      sprite.setDepth(def.y);
      const facing = def.facing ?? 'down';
      if (human) sprite.play({ key: `${def.kind}-idle-${facing}`, startFrame: Math.floor(Math.random() * 3) });
      else sprite.play(`${def.kind}-idle-${Math.random() < 0.5 ? 'left' : 'right'}`);
      // стоящие жители — твёрдые, чтобы герой их обходил
      if (!def.path && !def.wander) {
        const zone = scene.add.zone(def.x, def.y - 3, 10, 6);
        scene.physics.add.existing(zone, true);
        solids.add(zone);
      }
      this.walkers.push({ def, sprite, waitUntil: scene.time.now + 800 + Math.random() * 1500, leg: 0, speed: human ? 22 : def.kind === 'cat' ? 18 : 14 });
    }
  }

  /** Ближайший житель, с которым можно заговорить. */
  near(x: number, y: number): string | null {
    let best: string | null = null;
    let min = TALK_REACH;
    for (const { def, sprite } of this.walkers) {
      const d = Math.hypot(sprite.x - x, sprite.y - y);
      if (def.talk && d < min) [best, min] = [def.talk, d];
    }
    return best;
  }

  /** Все, у кого есть разговор: над ними висит облачко. */
  talkers(): Array<{ sprite: Phaser.GameObjects.Sprite; talk: string }> {
    return this.walkers.flatMap(({ def, sprite }) => (def.talk ? [{ sprite, talk: def.talk }] : []));
  }

  /** Житель останавливается и поворачивается к герою. */
  hold(talk: string, x: number, y: number): void {
    const w = this.walkers.find((n) => n.def.talk === talk);
    if (!w) return;
    w.held = true;
    w.sprite.play(`${w.def.kind}-idle-${facingOf(x - w.sprite.x, y - w.sprite.y, w.def.kind)}`, true);
  }

  release(): void {
    for (const w of this.walkers) {
      if (!w.held) continue;
      w.held = false;
      if (!w.def.path && !w.def.wander) w.sprite.play(`${w.def.kind}-idle-${w.def.facing ?? 'down'}`, true);
    }
  }

  private butterfly(def: NpcDef): void {
    const s = this.scene.add.sprite(def.x, def.y, 'characters/butterflies').setDepth(def.y + 60);
    s.play(`butterfly-${def.variant ?? 'blue'}`);
    const path = { t: 0 };
    this.scene.tweens.add({
      targets: path,
      t: Math.PI * 2,
      duration: 9000 + Math.random() * 4000,
      repeat: -1,
      onUpdate: () => {
        s.x = def.x + Math.sin(path.t) * 34 + Math.sin(path.t * 3) * 6;
        s.y = def.y - 18 + Math.sin(path.t * 2) * 14 + Math.cos(path.t * 5) * 3;
        s.setDepth(s.y + 60);
      },
    });
  }

  update(time: number, dt: number): void {
    for (const w of this.walkers) {
      const { def, sprite } = w;
      if (w.held || (!def.path && !def.wander)) continue;
      if (!w.target) {
        if (time < w.waitUntil) continue;
        w.target = this.nextTarget(w);
      }
      const to = w.target;
      const dx = to.x - sprite.x;
      const dy = to.y - sprite.y;
      const dist = Math.hypot(dx, dy);
      const step = (w.speed * dt) / 1000;
      const dir = facingOf(dx, dy, def.kind);
      const human = isHuman(def.kind);
      if (dist <= step) {
        sprite.setPosition(to.x, to.y);
        w.target = undefined;
        w.waitUntil = time + (human ? 1600 : 1200) + Math.random() * 2400;
        sprite.play(human ? `${def.kind}-idle-${dir}` : `${def.kind}-idle-${dir === 'left' ? 'left' : 'right'}`, true);
      } else {
        sprite.x += (dx / dist) * step;
        sprite.y += (dy / dist) * step;
        sprite.play(human ? `${def.kind}-walk-${dir}` : `${def.kind}-walk-${dir === 'left' ? 'left' : 'right'}`, true);
      }
      sprite.setDepth(sprite.y);
    }
  }

  private nextTarget(w: Walker): Phaser.Math.Vector2 {
    const { def } = w;
    if (def.path && def.path.length > 0) {
      w.leg = (w.leg + 1) % def.path.length;
      const p = def.path[w.leg]!;
      return new Phaser.Math.Vector2(p.x, p.y);
    }
    const r = def.wander ?? 16;
    const a = Math.random() * Math.PI * 2;
    return new Phaser.Math.Vector2(def.x + Math.cos(a) * r * Math.random(), def.y + Math.sin(a) * r * 0.6 * Math.random());
  }
}

function facingOf(dx: number, dy: number, kind: NpcDef['kind']): Dir {
  if (kind === 'cat' || kind === 'chicken') return dx < 0 ? 'left' : 'right';
  if (Math.abs(dx) >= Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'up' : 'down';
}
