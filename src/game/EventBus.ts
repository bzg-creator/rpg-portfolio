import Phaser from 'phaser';
import type { Phase } from './DayNight';

/** Ключи сцен Phaser. */
export type SceneKey = 'Village' | 'Bank' | 'Club' | 'Arena';

export type Direction = 'up' | 'down' | 'left' | 'right';
export type VirtualAction = 'interact' | 'attack';

/**
 * Карта событий между Phaser и React.
 * Phaser → React: game:*, arena:hud, arena:result, ui:open-projects.
 * React → Phaser: ui:dialog, input:*, arena:retry, arena:leave.
 */
export interface EventsMap {
  /** Сцена готова: название локации для HUD. */
  'game:scene': { key: SceneKey; title: string };
  /** Подсказка взаимодействия рядом с объектом; null — скрыть. */
  'game:prompt': { text: string; action: string } | null;
  /** Фаза суток сменилась (или её закрепили/открепили). */
  'game:time': { phase: Phase; label: string; forced: boolean };
  /** Кнопка в HUD: Авто → День → Закат → Ночь → Рассвет → Авто. */
  'ui:cycle-time': undefined;
  /** Открыть карточку проектов (из здания — с его id). */
  'ui:open-projects': { buildingId?: string };
  /** Открыть мини-игру из деревни; id «all» — список. */
  'ui:open-game': { id: string };
  /** Сбор кур: сколько поймано и сколько секунд осталось; null — игра не идёт. */
  'hens:hud': { caught: number; total: number; left: number } | null;
  /** Реплика в игре о курах: показывается несколько секунд. */
  'hens:say': { text: string };
  /** React сообщает, открыт ли модальный слой (блокирует ввод в игре). */
  'ui:dialog': { open: boolean };
  /** Вход через ноутбук: вернуть героя на площадь (кадр совпадёт с экраном ноутбука). */
  'game:enter-plaza': undefined;
  /** Герой на площади, кадр отрисован — можно растворять экран ноутбука. */
  'game:plaza-ready': undefined;
  /** Игра видна и принимает ввод (false — посетитель на лендинге). */
  'game:active': { active: boolean };
  /** Сенсорный D-pad: нажатие/отпускание направления. */
  'input:direction': { direction: Direction; pressed: boolean };
  /** Сенсорные кнопки действия. */
  'input:action': { action: VirtualAction };
  'arena:hud': { playerHp: number; playerMaxHp: number; slimeHp: number; slimeMaxHp: number };
  'arena:result': { won: boolean };
  'arena:retry': undefined;
  'arena:leave': undefined;
}

type EventKey = keyof EventsMap;
type Handler<K extends EventKey> = (payload: EventsMap[K]) => void;

const emitter = new Phaser.Events.EventEmitter();

/** Типизированная обёртка над EventEmitter Phaser. `on` возвращает функцию отписки. */
export const EventBus = {
  on<K extends EventKey>(event: K, handler: Handler<K>): () => void {
    emitter.on(event, handler);
    return () => {
      emitter.off(event, handler);
    };
  },
  emit<K extends EventKey>(event: K, ...payload: [EventsMap[K]] extends [undefined] ? [] : [EventsMap[K]]): void {
    emitter.emit(event, ...payload);
  },
};
