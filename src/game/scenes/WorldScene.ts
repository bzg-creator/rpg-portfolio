import Phaser from 'phaser';
import { EventBus, type SceneKey } from '../EventBus';
import { Controls } from '../Controls';
import { Player } from '../Player';
import { DEPTH, Lighting } from '../Lighting';
import { Npcs } from '../Npcs';
import { cycleForcedPhase, setForcedPhase, type Phase } from '../DayNight';
import { TALK_NAMES } from '../../data/talks';
import { TILE, type Label, type MapDef, type Rect, type Trigger } from '../world/MapDef';

export interface WorldSceneData {
  spawn?: string;
  /** Дверь, которая закрывается за героем при появлении. */
  arriveDoor?: string;
}

/** ?shot — снимок всей деревни для экрана ноутбука на лендинге (scripts/capture-previews.mjs). */
const SHOT_MODE = typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('shot');

/** Пауза после появления, чтобы не выйти сразу обратно через дверь (идея из RPG Field). */
const DOOR_GRACE_MS = 600;
const FADE_MS = 260;
const FADE_RGB = [24, 16, 22] as const;

const LABEL_TONES: Record<Label['tone'], { bg: number; border: number; text: string }> = {
  gold: { bg: 0x3b2416, border: 0xf8c860, text: '#ffe7a2' },
  stone: { bg: 0x2e2a3a, border: 0xc8cad8, text: '#f1f2f8' },
  wood: { bg: 0x3b2416, border: 0xc98b4f, text: '#f6e7c8' },
};

/** С кем уже поговорили за этот визит. */
const talked = new Set<string>();

/** Общая логика локаций: карта, герой, камера, свет, подсказки и двери. */
export abstract class WorldScene extends Phaser.Scene {
  protected def!: MapDef;
  protected player!: Player;
  protected controls!: Controls;
  protected collisionLayer!: Phaser.Tilemaps.TilemapLayer;
  protected solids!: Phaser.Physics.Arcade.StaticGroup;
  protected lighting!: Lighting;
  protected objectsById = new Map<string, Phaser.GameObjects.Sprite>();
  protected transitioning = false;
  private spawnName = 'start';
  private arriveDoor?: string;
  private graceUntil = 0;
  private activeTrigger: Trigger | null = null;
  private cleanups: Array<() => void> = [];
  private npcs?: Npcs;
  private bubbles: Array<{ sprite: Phaser.GameObjects.Sprite; over: Phaser.GameObjects.Sprite; talk: string }> = [];
  private waterTiles: Array<{ tile: Phaser.Tilemaps.Tile; base: number }> = [];

  protected abstract buildMap(): MapDef;
  /** Пробел работает как «действие» везде, кроме арены. */
  protected spaceInteracts = true;

  constructor(key: SceneKey) {
    super(key);
  }

  init(data: WorldSceneData): void {
    this.spawnName = data.spawn ?? 'start';
    this.arriveDoor = data.arriveDoor;
    this.transitioning = false;
    this.activeTrigger = null;
    this.cleanups = [];
    this.objectsById = new Map();
    this.waterTiles = [];
    this.bubbles = [];
  }

  create(): void {
    this.def = this.buildMap();
    const worldW = this.def.width * TILE;
    const worldH = this.def.height * TILE;
    this.physics.world.setBounds(0, 0, worldW, worldH);
    this.lighting = new Lighting(this, worldW, worldH, this.def.outdoor);
    this.solids = this.physics.add.staticGroup();
    this.createTilemap();
    this.createObjects();
    // в снимке для экрана ноутбука жителей нет — их рисует screen.ts поверх, с анимацией
    this.npcs = SHOT_MODE ? undefined : new Npcs(this, this.def.npcs, this.solids);

    this.npcs?.talkers().forEach(({ sprite, talk }) => this.addTalkBubble(sprite, talk));
    this.listen(EventBus.on('ui:talk-end', () => this.npcs?.release()));

    const spawn = this.def.spawns[this.spawnName] ?? Object.values(this.def.spawns)[0] ?? { x: 64, y: 64 };
    this.player = new Player(this, spawn.x, spawn.y);
    if (SHOT_MODE) this.player.setVisible(false);
    if (this.spawnName === 'bank' || this.spawnName === 'club' || this.spawnName === 'cafe' || this.spawnName === 'arena') this.player.facing = 'down';
    this.physics.add.collider(this.player, this.collisionLayer);
    this.physics.add.collider(this.player, this.solids);
    this.controls = new Controls(this);
    this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.T, false).on('down', () => {
      if (!this.controls.locked) cycleForcedPhase();
    });
    // time.now сцены обновляется только в update — берём время игрового цикла
    this.graceUntil = this.game.loop.time + DOOR_GRACE_MS;

    const cam = this.cameras.main;
    cam.setBackgroundColor('#18101a');
    cam.startFollow(this.player, true, 0.12, 0.12);
    // герой чуть ниже центра — впереди видно больше мира и вывески зданий
    cam.setFollowOffset(0, 28);
    cam.setRoundPixels(true);
    this.applyZoom();
    const onResize = () => {
      if (!SHOT_MODE) this.applyZoom();
    };
    this.scale.on(Phaser.Scale.Events.RESIZE, onResize);
    this.cleanups.push(() => this.scale.off(Phaser.Scale.Events.RESIZE, onResize));
    cam.fadeIn(FADE_MS, ...FADE_RGB);
    if (SHOT_MODE && this.def.key === 'Village') {
      cam.stopFollow();
      cam.setZoom(Math.min(this.scale.width / worldW, this.scale.height / worldH));
      cam.centerOn(worldW / 2, worldH / 2);
    }

    // дверь закрывается за героем, когда он вышел на улицу
    if (this.arriveDoor) {
      const door = this.objectsById.get(this.arriveDoor);
      if (door) {
        door.setFrame(3);
        this.time.delayedCall(320, () => door.play('bank-door-close'));
      }
    }

    // SHUTDOWN — смена сцены; DESTROY — уничтожение всей игры (SHUTDOWN тогда не приходит).
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.runCleanups, this);
    this.events.once(Phaser.Scenes.Events.DESTROY, this.runCleanups, this);

    EventBus.emit('game:scene', { key: this.def.key, title: this.def.title });
    EventBus.emit('game:prompt', null);
    this.onCreate();
    this.lighting.update(this.time.now);
    exposeDebug(this);
  }

  private runCleanups(): void {
    this.events.off(Phaser.Scenes.Events.SHUTDOWN, this.runCleanups, this);
    this.events.off(Phaser.Scenes.Events.DESTROY, this.runCleanups, this);
    this.cleanups.forEach((fn) => fn());
    this.cleanups = [];
    EventBus.emit('game:prompt', null);
  }

  /** Хук для наследников. */
  protected onCreate(): void {}

  /** Положение героя (для стыка с экраном ноутбука). */
  heroPosition(): { x: number; y: number } | null {
    return this.player ? { x: this.player.x, y: this.player.y } : null;
  }

  get isTransitioning(): boolean {
    return this.transitioning;
  }

  /** Облачко над жителем. Гаснет, когда с ним уже поговорили. */
  protected addTalkBubble(over: Phaser.GameObjects.Sprite, talk: string): void {
    const sprite = this.add.sprite(over.x, over.y - 30, 'fx/talk', 0).setOrigin(0.5, 1).setDepth(DEPTH.label - 1).play('talk');
    this.bubbles.push({ sprite, over, talk });
  }

  private updateBubbles(): void {
    for (const b of this.bubbles) {
      b.sprite.setPosition(Math.round(b.over.x), Math.round(b.over.y - 29)).setAlpha(talked.has(b.talk) ? 0 : 1);
    }
  }

  private startTalk(talkId: string): void {
    this.player.halt();
    this.npcs?.hold(talkId, this.player.feet.x, this.player.feet.y);
    talked.add(talkId);
    EventBus.emit('ui:talk', { talkId });
  }

  /** Подписка на EventBus, которая снимается при выключении сцены. */
  protected listen(off: () => void): void {
    this.cleanups.push(off);
  }

  /** Целочисленный зум для чётких пикселей; небольшие карты увеличиваются и центрируются. */
  private applyZoom(): void {
    const { width, height } = this.scale.gameSize;
    const mapW = this.def.width * TILE;
    const mapH = this.def.height * TILE;
    const base = Math.floor(Math.min(width / 400, height / 260));
    const fit = Math.floor(Math.min(width / mapW, height / mapH));
    const zoom = Math.max(2, Math.min(6, Math.max(base, fit)));
    const cam = this.cameras.main;
    cam.setZoom(zoom);
    const viewW = width / zoom;
    const viewH = height / zoom;
    const bx = mapW < viewW ? -(viewW - mapW) / 2 : 0;
    const by = mapH < viewH ? -(viewH - mapH) / 2 : 0;
    cam.setBounds(bx, by, Math.max(mapW, viewW), Math.max(mapH, viewH));
  }

  private createTilemap(): void {
    const { width, height, ground, water, blocked, labels } = this.def;
    const make = (key: string, name: string, depth: number) => {
      const map = this.make.tilemap({ tileWidth: TILE, tileHeight: TILE, width, height });
      const ts = map.addTilesetImage(key, key, TILE, TILE, 0, 0);
      if (!ts) throw new Error(`Тайлсет ${key} не загружен`);
      const layer = map.createBlankLayer(name, ts);
      if (!layer) throw new Error(`Не удалось создать слой ${name}`);
      return layer.setDepth(depth);
    };
    make('tiles/ground', 'ground', -30).putTilesAt(ground, 0, 0);
    const waterLayer = make('tiles/water', 'water', -29);
    const collide = make('tiles/ground', 'collide', -28);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const w = water[y]![x]!;
        if (w >= 0) this.waterTiles.push({ tile: waterLayer.putTileAt(w, x, y), base: w });
        if (blocked[y]![x]) collide.putTileAt(0, x, y);
      }
    }
    collide.setCollision(0).setVisible(false);
    this.collisionLayer = collide;

    // вода течёт: 4 кадра тайлсета, 5 кадров в секунду
    if (this.waterTiles.length) {
      let frame = 0;
      this.time.addEvent({
        delay: 200,
        loop: true,
        callback: () => {
          frame = (frame + 1) % 4;
          for (const w of this.waterTiles) w.tile.index = w.base + frame * 16;
        },
      });
    }
    for (const l of labels) this.addLabel(l);
  }

  private createObjects(): void {
    for (const o of this.def.objects) {
      if (!o.hidden) {
        if (import.meta.env.DEV && !this.textures.exists(o.key)) console.warn(`Нет текстуры ${o.key}`);
        const s = this.add.sprite(o.x, o.y, o.key, o.frame ?? 0).setOrigin(0.5, 1);
        s.setDepth(o.flat ? -10 : o.y + (o.depthBias ?? 0));
        if (o.flipX) s.setFlipX(true);
        if (o.sway) {
          s.play({ key: `${o.key}-sway`, startFrame: Math.floor(Math.random() * 4) });
          s.anims.timeScale = 0.8 + Math.random() * 0.4;
        }
        if (o.anim) s.play({ key: o.anim, startFrame: Math.floor(Math.random() * 4) });
        if (o.lit) this.lighting.addLit(s, o.lit);
        if (o.id) this.objectsById.set(o.id, s);
      }
      if (o.body) {
        const { w, h, dx = 0, dy = 0 } = o.body;
        const zone = this.add.zone(o.x + dx, o.y + dy - h / 2, w, h);
        this.physics.add.existing(zone, true);
        this.solids.add(zone);
      }
      if (o.light) this.lighting.addLight(o.x + o.light.dx, o.y + o.light.dy, o.light);
    }
  }

  private addLabel(l: Label): void {
    const tone = LABEL_TONES[l.tone];
    const text = this.add
      .text(l.x, l.y, l.text, { fontFamily: '"Press Start 2P", monospace', fontSize: '8px', color: tone.text })
      .setDepth(DEPTH.label + 1);
    // по целым пикселям: при нечётной ширине центр попадал на полпикселя, и буквы мылились
    text.setPosition(Math.round(l.x - text.width / 2), Math.round(l.y - text.height / 2));
    const w = Math.ceil(text.width) + 10;
    const h = 13;
    this.add.rectangle(l.x, l.y + 2, w + 2, h + 2, 0x000000, 0.35).setDepth(DEPTH.label);
    this.add.rectangle(l.x, l.y, w + 2, h + 2, tone.border).setDepth(DEPTH.label);
    this.add.rectangle(l.x, l.y, w, h, tone.bg).setDepth(DEPTH.label);
  }

  override update(time: number, delta: number): void {
    this.controls.sync();
    this.lighting.update(time);
    this.npcs?.update(time, delta);
    this.updateBubbles();
    if (this.transitioning) {
      this.player.syncDepth();
      return;
    }
    this.beforeMove(time);
    if (this.controls.locked) {
      if (!this.player.frozen) this.player.halt();
    } else this.player.move(this.controls.vector());
    this.updateTriggers(time);
    this.afterMove(time);
  }

  protected beforeMove(_time: number): void {}
  protected afterMove(_time: number): void {}

  private updateTriggers(time: number): void {
    const f = this.player.feet;
    const within = (r: Rect) => f.x >= r.x && f.x < r.x + r.w && f.y >= r.y && f.y < r.y + r.h;
    const found = this.def.triggers.find((t) => within(t.zone)) ?? this.personTrigger();

    if (found !== this.activeTrigger) {
      this.activeTrigger = found;
      EventBus.emit('game:prompt', found ? { text: found.prompt, action: found.actionLabel } : null);
    }
    if (!found) return;

    if (found.enter && within(found.enter) && time > this.graceUntil && !this.controls.locked) {
      this.activate(found);
      return;
    }
    if (this.controls.interact(this.spaceInteracts) && (found.action.type !== 'door' || time > this.graceUntil)) this.activate(found);
  }

  /** Житель рядом: подсказка появляется там, где он сейчас стоит. */
  private personTrigger(): Trigger | null {
    const f = this.player.feet;
    const talkId = this.npcs?.near(f.x, f.y);
    if (!talkId) return null;
    // тот же объект, пока рядом тот же житель: подсказка не мигает
    if (this.activeTrigger?.id === `talk-${talkId}`) return this.activeTrigger;
    return {
      id: `talk-${talkId}`,
      zone: { x: 0, y: 0, w: 0, h: 0 },
      prompt: TALK_NAMES[talkId] ?? 'Житель',
      actionLabel: 'Поговорить',
      action: { type: 'talk', talkId },
    };
  }

  protected activate(trigger: Trigger): void {
    const a = trigger.action;
    switch (a.type) {
      case 'door':
        this.goTo(a.target, a.spawn, a.door, a.arriveDoor);
        break;
      case 'projects':
        this.player.halt();
        this.onOpenProjects();
        EventBus.emit('ui:open-projects', a.buildingId ? { buildingId: a.buildingId } : {});
        break;
      case 'talk':
        this.startTalk(a.talkId);
        break;
      case 'info':
        EventBus.emit('game:prompt', { text: a.message, action: trigger.actionLabel });
        break;
    }
  }

  /** Хук: реакция мира на открытие карточки (сундук в банке и т. п.). */
  protected onOpenProjects(): void {}

  /**
   * Переход в другую сцену. Если указана дверь — сначала она открывается,
   * герой делает шаг внутрь, и только потом экран гаснет.
   */
  goTo(target: SceneKey, spawn: string, doorId?: string, arriveDoor?: string): void {
    if (this.transitioning) return;
    this.transitioning = true;
    this.player.halt();
    EventBus.emit('game:prompt', null);
    const data: WorldSceneData = arriveDoor ? { spawn, arriveDoor } : { spawn };
    const fade = () => {
      this.cameras.main.fadeOut(FADE_MS, ...FADE_RGB);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => this.scene.start(target, data));
    };
    const door = doorId ? this.objectsById.get(doorId) : undefined;
    if (!door) {
      fade();
      return;
    }
    // дверь открывается → герой шагает в проём → затемнение
    this.player.frozen = true;
    door.play('bank-door-open');
    this.player.facing = 'up';
    this.time.delayedCall(140, () => {
      this.player.play('hero-walk-up', true);
      this.tweens.add({
        targets: this.player,
        x: door.x,
        y: door.y - 2,
        duration: 260,
        onUpdate: () => this.player.syncDepth(),
        onComplete: fade,
      });
    });
  }
}

/** Отладочный доступ для e2e: только в dev или с ?debug в адресе. */
function exposeDebug(scene: WorldScene): void {
  if (!import.meta.env.DEV && !new URLSearchParams(window.location.search).has('debug')) return;
  const w = window as unknown as {
    __portfolio?: { scene: WorldScene; setTime: (p: Phase | null) => void; darkness: () => number };
  };
  w.__portfolio = { scene, setTime: setForcedPhase, darkness: Lighting.darkness };
  scene.events.once(Phaser.Scenes.Events.DESTROY, () => {
    if (w.__portfolio?.scene === scene) delete w.__portfolio;
  });
}
