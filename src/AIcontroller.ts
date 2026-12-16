import { Vector3 } from '@babylonjs/core';
import { TankEntity } from './TankEntity';

export class AIController {
  public tank: TankEntity;
  private target: TankEntity;
  private strafeDir = 1;
  private switchTimer = 0;

  constructor(tank: TankEntity, target: TankEntity) {
    this.tank = tank;
    this.target = target;
  }

  public update(dt: number, allTanks: TankEntity[]) {
    if (this.tank.isDestroyed || this.target.isDestroyed) return;

    this.tank.update(dt);
    this.switchTimer += dt;
    if (this.switchTimer > 4) {
      this.strafeDir *= -1;
      this.switchTimer = 0;
    }

    const toTarget = this.target.hull.position.subtract(this.tank.hull.position);
    const dist = toTarget.length();
    const dir = toTarget.normalize();

    // Turn hull toward player & maintain combat distance
    const forward = this.tank.hull.forward;
    const crossY = Vector3.Cross(forward, dir).y;
    const steer = Math.abs(crossY) > 0.1 ? Math.sign(crossY) : this.strafeDir * 0.4;
    const throttle = dist > 45 ? 0.8 : dist < 25 ? -0.5 : 0.3;

    this.tank.drive(throttle, steer);

    // Lead aim slightly for gravity drop & fire when ready
    const aimPos = this.target.hull.position.add(new Vector3(0, 0.8 + dist * 0.015, 0));
    this.tank.aimAt(aimPos, dt);

    if (this.tank.getReloadProgress() >= 1 && dist < 110) {
      this.tank.fire('AP', allTanks);
    }
  }
}
