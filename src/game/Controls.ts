import Phaser from 'phaser';
import { EventBus, type Direction } from './EventBus';

type KeyMap = Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'e' | 'enter' | 'space' | 'j', Phaser.Input.Keyboard.Key>;

/** Сенсорный ввод живёт вне сцен, чтобы переживать переходы. */
const touch: Record<Direction, boolean> = { up: false, down: false, left: false, right: false };
const touchActions = { interact: 0, attack: 0 };
let uiLocked = false;
let dialogOpen = false;
let inactive = false;

function relock(): void {
  uiLocked = dialogOpen || inactive;
  if (uiLocked) resetInput();
}

function resetInput(): void {
  touch.up = touch.down = touch.left = touch.right = false;
  touchActions.interact = 0;
  touchActions.attack = 0;
}

/** Подключает ввод к шине событий на время жизни игры. Возвращает отписку. */
export function bindControls(): () => void {
  resetInput();
  uiLocked = false;
  dialogOpen = false;
  inactive = false;
  const offs = [
    EventBus.on('input:direction', ({ direction, pressed }) => {
      touch[direction] = pressed && !uiLocked;
    }),
    EventBus.on('input:action', ({ action }) => {
      if (!uiLocked) touchActions[action] += 1;
    }),
    // блокируем сразу, не дожидаясь рендера React
    EventBus.on('ui:open-projects', () => {
      uiLocked = true;
      resetInput();
    }),
    EventBus.on('ui:dialog', ({ open }) => {
      dialogOpen = open;
      relock();
    }),
    // игра спрятана под лендингом — клавиши страницы не должны двигать героя
    EventBus.on('game:active', ({ active }) => {
      inactive = !active;
      relock();
    }),
  ];
  return () => {
    offs.forEach((off) => off());
    resetInput();
    uiLocked = false;
    dialogOpen = false;
    inactive = false;
  };
}

/** Клавиатура + сенсор. Клавиши без перехвата браузера, чтобы не мешать диалогам. */
export class Controls {
  private readonly keys: KeyMap;
  private wasLocked = false;
  /** Клавиши, нажатые в этом кадре. JustDown теряет нажатие, если отпускание пришло в том же кадре (низкий FPS). */
  private readonly tapped = new Set<Phaser.Input.Keyboard.Key>();

  constructor(private readonly scene: Phaser.Scene) {
    const kb = scene.input.keyboard;
    if (!kb) throw new Error('Клавиатура Phaser недоступна');
    const K = Phaser.Input.Keyboard.KeyCodes;
    const add = (code: number) => kb.addKey(code, false);
    this.keys = {
      up: add(K.UP), down: add(K.DOWN), left: add(K.LEFT), right: add(K.RIGHT),
      w: add(K.W), a: add(K.A), s: add(K.S), d: add(K.D),
      e: add(K.E), enter: add(K.ENTER), space: add(K.SPACE), j: add(K.J),
    };
    for (const key of [this.keys.e, this.keys.enter, this.keys.space, this.keys.j]) key.on('down', () => this.tapped.add(key));
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.tapped.clear, this.tapped);
    scene.events.once(Phaser.Scenes.Events.SHUTDOWN, () => scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.tapped.clear, this.tapped));
    touchActions.interact = 0;
    touchActions.attack = 0;
  }

  get locked(): boolean {
    return uiLocked;
  }

  /** Вызывать в начале update: после закрытия диалога сбрасывает залипшие клавиши. */
  sync(): void {
    if (this.wasLocked && !uiLocked) {
      this.scene.input.keyboard?.resetKeys();
      // клавиша, которой закрыли окно, не должна тут же открыть его снова
      this.tapped.clear();
    }
    this.wasLocked = uiLocked;
  }

  vector(): Phaser.Math.Vector2 {
    const v = new Phaser.Math.Vector2(0, 0);
    if (uiLocked) return v;
    const k = this.keys;
    if (k.left.isDown || k.a.isDown || touch.left) v.x -= 1;
    if (k.right.isDown || k.d.isDown || touch.right) v.x += 1;
    if (k.up.isDown || k.w.isDown || touch.up) v.y -= 1;
    if (k.down.isDown || k.s.isDown || touch.down) v.y += 1;
    return v;
  }

  /** E / Enter (и пробел вне арены) или сенсорная кнопка. */
  interact(spaceInteracts: boolean): boolean {
    if (uiLocked) return false;
    const J = (key: Phaser.Input.Keyboard.Key) => this.tapped.has(key);
    const pressed = J(this.keys.e) || J(this.keys.enter) || (spaceInteracts && J(this.keys.space));
    if (touchActions.interact > 0) {
      touchActions.interact = 0;
      return true;
    }
    return pressed;
  }

  attack(): boolean {
    if (uiLocked) return false;
    const J = (key: Phaser.Input.Keyboard.Key) => this.tapped.has(key);
    const pressed = J(this.keys.space) || J(this.keys.j);
    if (touchActions.attack > 0) {
      touchActions.attack = 0;
      return true;
    }
    return pressed;
  }
}
