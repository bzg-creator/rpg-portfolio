import Phaser from 'phaser';
import { createAnimations, preloadAll } from '../assets';

/** Загрузка ассетов по манифесту (scripts/build_assets.py) и создание анимаций. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload(): void {
    preloadAll(this);
  }

  create(): void {
    createAnimations(this);
    this.scene.start('Village', { spawn: 'start' });
  }
}
