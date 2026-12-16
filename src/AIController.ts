import { Vector3 } from '@babylonjs/core';
import { TankEntity } from './TankEntity';

export class AIController {
  public tank: TankEntity;
  private target: TankEntity;
  private flankAngle: number;
  private switchTimer = 0;

  constructor(tank: TankEntity, target: TankEntity) {
    this.tank = tank;
    this.target = target;
    // Give each AI tank a unique flanking offset so they spread out instead of clumping
    this.flankAngle = (Math.random() - 0.5) * 1.4;
  }

  public update(dt: number, allTanks: TankEntity[]) {
    if (this.tank.isDestroyed || this.target.isDestroyed) return;

    this.tank.update(dt);
    this.switchTimer += dt;
    if (this.switchTimer > 5.5) {
      this.flankAngle = (Math.random() > 0.5 ? 1 : -1) * (0.4 + Math.random() * 0.7);
      this.switchTimer = 0;
    }

    const toTarget = this.target.hull.position.subtract(this.tank.hull.position);
    const flatToTarget = new Vector3(toTarget.x, 0, toTarget.z);
    const dist = flatToTarget.length();
    const dir = flatToTarget.normalize();

    // Rotate desired movement vector by flankAngle so AI circles/flanks around hills
    const cos = Math.cos(this.flankAngle);
    const sin = Math.sin(this.flankAngle);
    const desiredDir = new Vector3(dir.x * cos - dir.z * sin, 0, dir.x * sin + dir.z * cos);

    const forward = new Vector3(this.tank.hull.forward.x, 0, this.tank.hull.forward.z).normalize();
    const crossY = Vector3.Cross(forward, desiredDir).y;
    const dot = Vector3.Dot(forward, desiredDir);

    const steer = Math.abs(crossY) > 0.08 ? Math.sign(crossY) : 0;
    // Drive briskly like a real BT-5 until within close combat range (~32m), then circle-strafe
    const throttle = dot < 0.2 ? 0.35 : dist > 32 ? 0.95 : 0.55;

    this.tank.drive(throttle, steer);

    // Ballistic arc compensation for distance
    const gravityDrop = (dist * dist) * 0.00032;
    const aimPos = this.target.hull.position.add(new Vector3(0, 0.75 + gravityDrop, 0));
    this.tank.aimAt(aimPos, dt);

    if (this.tank.getReloadProgress() >= 1 && dist < 135) {
      this.tank.fire('AP', allTanks);
    }
  }
}
