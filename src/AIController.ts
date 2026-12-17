import { Vector3 } from '@babylonjs/core';
import { TankEntity } from './TankEntity';

export class AIController {
  public tank: TankEntity;
  private assignedZonePos: Vector3;
  private flankAngle: number;
  private switchTimer = 0;

  constructor(tank: TankEntity, assignedZonePos: Vector3) {
    this.tank = tank;
    this.assignedZonePos = assignedZonePos;
    this.flankAngle = (Math.random() - 0.5) * 1.1;
  }

  private findNearestEnemy(allTanks: TankEntity[]): TankEntity | null {
    let best: TankEntity | null = null;
    let bestDist = Infinity;

    for (const candidate of allTanks) {
      if (candidate.isDestroyed || candidate.team === this.tank.team) continue;
      const d = Vector3.Distance(this.tank.hull.position, candidate.hull.position);
      if (d < bestDist) {
        bestDist = d;
        best = candidate;
      }
    }
    return best;
  }
  public update(dt: number, allTanks: TankEntity[]) {
    if (this.tank.isDestroyed) return;
    this.tank.update(dt);

    const enemy = this.findNearestEnemy(allTanks);
    const enemyDist = enemy ? Vector3.Distance(this.tank.hull.position, enemy.hull.position) : Infinity;

    this.switchTimer += dt;
    if (this.switchTimer > 5.0) {
      this.flankAngle = (Math.random() > 0.5 ? 1 : -1) * (0.35 + Math.random() * 0.65);
      this.switchTimer = 0;
    }

    const navGoal = enemy && enemyDist < 130 ? enemy.hull.position : this.assignedZonePos;
    const toGoal = navGoal.subtract(this.tank.hull.position);
    const flatToGoal = new Vector3(toGoal.x, 0, toGoal.z);
    const goalDist = flatToGoal.length();
    const dir = flatToGoal.normalize();

    const cos = Math.cos(this.flankAngle);
    const sin = Math.sin(this.flankAngle);
    const desiredDir =
      enemyDist < 85
        ? new Vector3(dir.x * cos - dir.z * sin, 0, dir.x * sin + dir.z * cos)
        : dir;

    const forward = new Vector3(this.tank.hull.forward.x, 0, this.tank.hull.forward.z).normalize();
    const crossY = Vector3.Cross(forward, desiredDir).y;
    const dot = Vector3.Dot(forward, desiredDir);

    const steer = Math.abs(crossY) > 0.08 ? Math.sign(crossY) : 0;
    const throttle = goalDist < 8 ? 0 : dot < 0.2 ? 0.35 : 0.95;

    this.tank.drive(throttle, steer);

    if (enemy && enemyDist < 165) {
      const gravityDrop = enemyDist * enemyDist * 0.00032;
      const aimPos = enemy.hull.position.add(new Vector3(0, 0.75 + gravityDrop, 0));
      this.tank.aimAt(aimPos, dt);

      if (this.tank.getReloadProgress() >= 1) {
        this.tank.fire('AP', allTanks);
      }
    }
  }
}
