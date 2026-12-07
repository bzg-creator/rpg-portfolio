import { useEffect, useRef } from 'react';
import type Phaser from 'phaser';
import { createGame } from './main';

/**
 * Монтирует Phaser один раз. В StrictMode эффект вызывается дважды:
 * первая игра уничтожается в cleanup, вторая создаётся заново.
 */
interface Props {
  /** Вызывается с готовым экземпляром игры (и null при уничтожении). */
  onGame?: (game: Phaser.Game | null) => void;
}

export function PhaserGame({ onGame }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const onGameRef = useRef(onGame);
  onGameRef.current = onGame;

  useEffect(() => {
    let game: Phaser.Game | null = null;
    let cancelled = false;
    // Пиксельный шрифт нужен до отрисовки табличек в Phaser.
    const fontReady = Promise.all([
      document.fonts.load('8px "Press Start 2P"', 'ABC'),
      document.fonts.load('8px "Press Start 2P"', 'БАНКАРЕНА'),
    ]).catch(() => undefined);
    // не ждём шрифт дольше 1,5 с на медленной сети
    const timeout = new Promise<void>((resolve) => window.setTimeout(resolve, 1500));
    void Promise.race([fontReady, timeout]).then(() => {
      if (cancelled || !containerRef.current) return;
      game = createGame(containerRef.current);
      onGameRef.current?.(game);
    });
    return () => {
      cancelled = true;
      game?.destroy(true);
      game = null;
      onGameRef.current?.(null);
    };
  }, []);

  return <div ref={containerRef} className="game-canvas" aria-hidden="true" />;
}
