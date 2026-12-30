import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { VillageScene } from './scenes/VillageScene';
import { BankScene } from './scenes/BankScene';
import { ClubScene } from './scenes/ClubScene';
import { CafeScene } from './scenes/CafeScene';
import { ArenaScene } from './scenes/ArenaScene';
import { WorldScene } from './scenes/WorldScene';
import { bindControls } from './Controls';
import { EventBus } from './EventBus';
import { cycleForcedPhase } from './DayNight';

export function createGame(parent: HTMLElement): Phaser.Game {
  const unbindControls = bindControls();
  const offTime = EventBus.on('ui:cycle-time', () => cycleForcedPhase());
  let game: Phaser.Game | null = null;
  let pendingOff: (() => void) | null = null;
  const offPlaza = EventBus.on('game:enter-plaza', () => {
    pendingOff?.();
    pendingOff = null;
    if (!game) return;
    const current = game.scene.getScenes(true).find((s): s is WorldScene => s instanceof WorldScene);
    // игра ещё загружает ассеты (Boot) — она сама откроет площадь на точке появления
    if (!current) return;
    const p = current?.heroPosition();
    // уже стоим на точке появления — кадр совпадает, ничего не перезапускаем
    if (current.scene.key === 'Village' && p && Math.hypot(p.x - 320, p.y - 264) < 2 && !current.isTransitioning) {
      // кадр уже совпадает; ждём, пока игра проснётся и отрисует его с текущим светом
      const offActive = EventBus.on('game:active', ({ active }) => {
        if (!active) return;
        offActive();
        pendingOff = null;
        window.setTimeout(() => EventBus.emit('game:plaza-ready'), 120);
      });
      pendingOff = offActive;
      return;
    }
    const off = EventBus.on('game:scene', ({ key }) => {
      if (key !== 'Village') return;
      off();
      pendingOff = null;
      // ждём, пока камера Phaser проявит кадр (fadeIn 260 мс)
      window.setTimeout(() => EventBus.emit('game:plaza-ready'), 320);
    });
    pendingOff = off;
    try {
      current.scene.start('Village', { spawn: 'start' });
    } catch (e) {
      // сбой в игре не должен ломать лендинг: слой входа снимется по таймауту
      off();
      console.warn('Не удалось вернуть героя на площадь:', e);
    }
  });
  const unbind = () => {
    unbindControls();
    offTime();
    offPlaza();
    pendingOff?.();
  };
  game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    backgroundColor: '#1d140e',
    pixelArt: true,
    roundPixels: true,
    scale: {
      mode: Phaser.Scale.RESIZE,
      width: Math.max(parent.clientWidth, 320),
      height: Math.max(parent.clientHeight, 240),
    },
    physics: {
      default: 'arcade',
      arcade: { gravity: { x: 0, y: 0 }, debug: new URLSearchParams(window.location.search).has('hitboxes') },
    },
    input: { keyboard: { target: window } },
    banner: false,
    scene: [BootScene, VillageScene, BankScene, ClubScene, CafeScene, ArenaScene],
  });
  game.events.once(Phaser.Core.Events.DESTROY, unbind);
  return game;
}
