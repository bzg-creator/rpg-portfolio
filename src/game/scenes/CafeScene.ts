import { EventBus } from '../EventBus';
import { WorldScene } from './WorldScene';
import { buildCafe, CAFE_GUEST } from '../world/maps';

/** Кофейня: бариста за стойкой, гостья за столиком, глобус на подставке. */
export class CafeScene extends WorldScene {
  constructor() {
    super('Cafe');
  }

  protected buildMap() {
    return buildCafe();
  }

  protected override onCreate(): void {
    // сидит: ноги срезаны, как у игроков в шахматном клубе
    const guest = this.add.sprite(CAFE_GUEST.x, CAFE_GUEST.y, 'characters/guest', 0).setOrigin(0.5, 30 / 32);
    guest.setCrop(0, 0, 24, 25).setDepth(CAFE_GUEST.y + 2).play('guest-idle-right');
    this.addTalkBubble(guest, 'guest');
    this.listen(EventBus.on('ui:talk', ({ talkId }) => {
      if (talkId === 'guest') guest.play('guest-idle-down', true);
    }));
    this.listen(EventBus.on('ui:talk-end', () => guest.play('guest-idle-right', true)));
  }
}
