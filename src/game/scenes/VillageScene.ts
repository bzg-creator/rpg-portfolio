import { WorldScene } from './WorldScene';
import { buildVillage } from '../world/maps';

export class VillageScene extends WorldScene {
  constructor() {
    super('Village');
  }

  protected buildMap() {
    return buildVillage();
  }
}
