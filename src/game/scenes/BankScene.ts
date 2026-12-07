import { EventBus } from '../EventBus';
import { WorldScene } from './WorldScene';
import { buildBank } from '../world/maps';

export class BankScene extends WorldScene {
  private vaultOpen = false;

  constructor() {
    super('Bank');
  }

  protected buildMap() {
    return buildBank();
  }

  protected override onCreate(): void {
    this.vaultOpen = false;
    // сундук-хранилище закрывается, когда карточка закрыта
    this.listen(
      EventBus.on('ui:dialog', ({ open }) => {
        const vault = this.objectsById.get('vault');
        if (!vault || open || !this.vaultOpen) return;
        this.vaultOpen = false;
        // закрываем с текущего кадра, без скачка, даже если открытие не доиграло
        const from = vault.anims.currentFrame ? vault.anims.currentFrame.index - 1 : 3;
        vault.playReverse({ key: 'chest-open', startFrame: from });
      }),
    );
  }

  protected override onOpenProjects(): void {
    const vault = this.objectsById.get('vault');
    if (!vault || this.vaultOpen) return;
    this.vaultOpen = true;
    vault.play('chest-open');
  }
}
