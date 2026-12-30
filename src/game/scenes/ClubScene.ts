import Phaser from 'phaser';
import { WorldScene } from './WorldScene';
import { buildClub, CLUB_PLAYERS, CLUB_TABLE } from '../world/maps';

/** Клетки доски на столике (в пикселях от основания стола): светлые снизу, тёмные сверху. */
const SQUARE = 2;
const BOARD_X = -8; // левый край доски относительно центра стола
const BOARD_Y = -20; // верх доски относительно основания стола
/** Ходы по кругу: [откуда, куда] в клетках (столбец, ряд от верха). Последний ход возвращает позицию. */
const MOVES: Array<{ side: 0 | 1; from: [number, number]; to: [number, number] }> = [
  { side: 0, from: [3, 3], to: [3, 2] },
  { side: 1, from: [4, 0], to: [4, 1] },
  { side: 0, from: [6, 3], to: [5, 2] },
  { side: 1, from: [1, 0], to: [2, 1] },
  { side: 0, from: [3, 2], to: [3, 3] },
  { side: 1, from: [4, 1], to: [4, 0] },
  { side: 0, from: [5, 2], to: [6, 3] },
  { side: 1, from: [2, 1], to: [1, 0] },
];

interface Seated {
  sprite: Phaser.GameObjects.Sprite;
  kind: string;
  facing: 'left' | 'right';
  x: number;
}

/**
 * Шахматный клуб. Двое за столиком сидят (ноги скрыты табуретом и обрезкой кадра) и играют:
 * по очереди наклоняются к доске и переставляют фигуру, иногда поднимают голову к залу.
 * Короткие циклы на таймере сцены: при выходе из клуба Phaser снимает их сам.
 */
export class ClubScene extends WorldScene {
  private seated: Seated[] = [];
  private pieces: Phaser.GameObjects.Sprite[] = [];
  /** Сколько ходов сыграно с момента входа (для e2e). */
  movesPlayed = 0;

  constructor() {
    super('Club');
  }

  protected buildMap() {
    return buildClub();
  }

  protected override onCreate(): void {
    this.movesPlayed = 0;
    this.seated = CLUB_PLAYERS.map((p) => {
      const sprite = this.add.sprite(p.x, p.y, `characters/${p.kind}`, 0).setOrigin(0.5, 30 / 32);
      // сидит: нижние ряды кадра (ноги) срезаны, тело опущено на табурет
      sprite.setCrop(0, 0, 24, 25);
      sprite.y += 4;
      sprite.setDepth(CLUB_TABLE.y + 6);
      sprite.play({ key: `${p.kind}-idle-${p.facing}`, startFrame: Math.floor(Math.random() * 3) });
      return { sprite, kind: p.kind, facing: p.facing, x: sprite.x };
    });
    this.addTalkBubble(this.seated[1]!.sprite, 'players');
    // по одной фигуре каждого цвета, которой игроки ходят туда и обратно
    this.pieces = [0, 1].map((side) => {
      const first = MOVES.find((m) => m.side === side)!;
      const p = this.square(first.from);
      return this.add.sprite(p.x, p.y, 'props/chess-piece', side).setOrigin(0.5, 1).setDepth(CLUB_TABLE.y + 1);
    });
    let turn = 0;
    const next = () => {
      this.playMove(MOVES[turn % MOVES.length]!);
      turn++;
      this.time.delayedCall(2200 + Math.random() * 1400, next);
    };
    this.time.delayedCall(900, next);
    // тот, кто не ходит, иногда поднимает голову к залу
    this.time.addEvent({
      delay: 3700,
      loop: true,
      callback: () => {
        const who = this.seated[Math.random() < 0.5 ? 0 : 1];
        if (!who || this.tweens.isTweening(who.sprite)) return;
        who.sprite.play(`${who.kind}-idle-down`, true);
        this.time.delayedCall(1300, () => who.sprite.play(`${who.kind}-idle-${who.facing}`, true));
      },
    });
  }

  private square([c, r]: [number, number]): { x: number; y: number } {
    return { x: CLUB_TABLE.x + BOARD_X + c * SQUARE + 1, y: CLUB_TABLE.y + BOARD_Y + r * SQUARE + 2 };
  }

  /** Игрок наклоняется к доске, фигура переезжает на соседнюю клетку, игрок садится ровно. */
  private playMove(m: (typeof MOVES)[number]): void {
    const who = this.seated[m.side];
    const piece = this.pieces[m.side];
    if (!who || !piece) return;
    const lean = who.facing === 'right' ? 2 : -2;
    who.sprite.play(`${who.kind}-idle-${who.facing}`, true);
    this.tweens.add({ targets: who.sprite, x: who.x + lean, duration: 260, ease: 'Sine.easeOut' });
    const from = this.square(m.from);
    const to = this.square(m.to);
    piece.setPosition(from.x, from.y);
    this.tweens.add({
      targets: piece,
      x: to.x,
      y: to.y,
      delay: 300,
      duration: 320,
      ease: 'Sine.easeInOut',
      onComplete: () => {
        this.movesPlayed++;
        this.tweens.add({ targets: who.sprite, x: who.x, delay: 250, duration: 300, ease: 'Sine.easeInOut' });
      },
    });
  }
}
