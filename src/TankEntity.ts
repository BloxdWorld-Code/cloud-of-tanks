import {
  Scene,
  Vector3,
  MeshBuilder,
  StandardMaterial,
  Color3,
  Mesh,
  PhysicsAggregate,
  PhysicsShapeType,
  ShadowGenerator,
  TransformNode
} from '@babylonjs/core';
import { ShellType } from './types';

export class TankEntity {
  public name: string;
  public hull: Mesh;
  public turretPivot: TransformNode;
  public barrelPivot: TransformNode;
  public physics: PhysicsAggregate;
  public hp = 100;
  public isDestroyed = false;

  private scene: Scene;
  private reloadTime = 3.2;
  private currentCooldown = 0;
  private onLog: (msg: string) => void;

  constructor(
    scene: Scene,
    name: string,
    position: Vector3,
    color: Color3,
    shadows: ShadowGenerator,
    onLog: (msg: string) => void
  ) {
    this.scene = scene;
    this.name = name;
    this.onLog = onLog;

    const mat = new StandardMaterial(`${name}_mat`, scene);
    mat.diffuseColor = color;

    // Hull
    this.hull = MeshBuilder.CreateBox(`${name}_hull`, { width: 3.2, height: 1.2, depth: 5.2 }, scene);
    this.hull.position = position;
    this.hull.material = mat;
    shadows.addShadowCaster(this.hull);

    // Realistic Havok Rigid Body
    this.physics = new PhysicsAggregate(
      this.hull,
      PhysicsShapeType.BOX,
      { mass: 35000, friction: 0.85, restitution: 0.05 },
      scene
    );
    this.physics.body.setAngularDamping(4.0);
    this.physics.body.setLinearDamping(1.2);

    // Turret
    this.turretPivot = new TransformNode(`${name}_turretPivot`, scene);
    this.turretPivot.parent = this.hull;
    this.turretPivot.position = new Vector3(0, 0.9, -0.2);

    const turretMesh = MeshBuilder.CreateBox(`${name}_turret`, { width: 2.1, height: 0.8, depth: 2.5 }, scene);
    turretMesh.parent = this.turretPivot;
    turretMesh.material = mat;
    shadows.addShadowCaster(turretMesh);

    // Barrel
    this.barrelPivot = new TransformNode(`${name}_barrelPivot`, scene);
    this.barrelPivot.parent = this.turretPivot;
    this.barrelPivot.position = new Vector3(0, 0.05, 1.25);

    const barrelMesh = MeshBuilder.CreateCylinder(`${name}_barrel`, { diameter: 0.22, height: 3.6 }, scene);
    barrelMesh.rotation.x = Math.PI / 2;
    barrelMesh.position.z = 1.8;
    barrelMesh.parent = this.barrelPivot;
    barrelMesh.material = mat;
  }

  public drive(throttle: number, steer: number) {
    if (this.isDestroyed) return;
    const forward = this.hull.forward;
    if (throttle !== 0) {
      this.physics.body.applyForce(forward.scale(throttle * 380000), this.hull.getAbsolutePosition());
    }
    if (steer !== 0) {
      this.physics.body.setAngularVelocity(new Vector3(0, steer * 1.15, 0));
    }
  }

  public aimAt(targetPos: Vector3, dt: number) {
    if (this.isDestroyed) return;
    const localTarget = Vector3.TransformCoordinates(targetPos, this.hull.getWorldMatrix().clone().invert());
    const desiredYaw = Math.atan2(localTarget.x, localTarget.z);
    let diff = desiredYaw - this.turretPivot.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.turretPivot.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt * 1.6);

    const flatDist = Math.hypot(localTarget.x, localTarget.z);
    const desiredPitch = -Math.atan2(localTarget.y - 0.9, flatDist);
    this.barrelPivot.rotation.x = Math.max(-0.35, Math.min(0.18, desiredPitch));
  }

  public update(dt: number) {
    if (this.currentCooldown > 0) {
      this.currentCooldown = Math.max(0, this.currentCooldown - dt);
    }
  }

  public getReloadProgress(): number {
    return 1 - this.currentCooldown / this.reloadTime;
  }

  public fire(shellType: ShellType, targets: TankEntity[]) {
    if (this.isDestroyed || this.currentCooldown > 0) return;
    this.currentCooldown = this.reloadTime;

    // Recoil impulse on hull
    const barrelForward = this.barrelPivot.getDirection(Vector3.Forward());
    this.physics.body.applyImpulse(barrelForward.scale(-18000), this.hull.getAbsolutePosition());

    // Spawn Ballistic Shell
    const shell = MeshBuilder.CreateSphere('shell', { diameter: 0.35 }, this.scene);
    const shellMat = new StandardMaterial('shellMat', this.scene);
    shellMat.emissiveColor = shellType === 'AP' ? new Color3(1, 0.85, 0.2) : new Color3(1, 0.3, 0.1);
    shell.material = shellMat;

    const muzzlePos = this.barrelPivot.getAbsolutePosition().add(barrelForward.scale(3.8));
    shell.position = muzzlePos;

    let velocity = barrelForward.scale(shellType === 'AP' ? 115 : 85);
    let life = 0;

    const obs = this.scene.onBeforeRenderObservable.add(() => {
      const dt = this.scene.getEngine().getDeltaTime() / 1000;
      life += dt;

      // Gravity bullet drop
      velocity.y -= 9.81 * dt;
      const step = velocity.scale(dt);
      shell.position.addInPlace(step);

      // Check Tank Hits & Armor Angling
      for (const target of targets) {
        if (target === this || target.isDestroyed) continue;
        const dist = Vector3.Distance(shell.position, target.hull.position);
        if (dist < 2.8) {
          this.resolveArmorHit(target, velocity.normalize(), shellType);
          shell.dispose();
          this.scene.onBeforeRenderObservable.remove(obs);
          return;
        }
      }

      if (shell.position.y <= 0.1 || life > 3.5) {
        shell.dispose();
        this.scene.onBeforeRenderObservable.remove(obs);
      }
    });
  }

  private resolveArmorHit(target: TankEntity, impactDir: Vector3, shellType: ShellType) {
    // Calculate impact angle relative to target's facing
    const dot = Math.abs(Vector3.Dot(impactDir, target.hull.forward));

    if (shellType === 'AP' && dot < 0.25) {
      this.onLog(`${this.name}: RICOCHET off ${target.name}'s sloped armor!`);
      return;
    }

    const damage = shellType === 'AP' ? 52 : 34;
    target.takeDamage(damage);
    this.onLog(`${this.name} penetrated ${target.name} (${shellType}) for ${damage} DMG!`);
  }

  public takeDamage(amount: number) {
    if (this.isDestroyed) return;
    this.hp -= amount;
    if (this.hp <= 0) {
      this.hp = 0;
      this.isDestroyed = true;
      const deadMat = new StandardMaterial('deadMat', this.scene);
      deadMat.diffuseColor = new Color3(0.12, 0.12, 0.12);
      this.hull.material = deadMat;
      this.onLog(`*** ${this.name} DESTROYED! ***`);
    }
  }
}
