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
  TransformNode,
  Matrix
} from '@babylonjs/core';
import { ShellType, Team } from './types';
import { GameEngine } from './GameEngine';
import { SoundManager } from './SoundManager';
import { TextureFactory } from './TextureFactory';

export class TankEntity {
  public name: string;
  public team: Team;
  public hull: Mesh;
  public turretPivot: TransformNode;
  public barrelPivot: TransformNode;
  public physics: PhysicsAggregate;
  public hp = 100;
  public isDestroyed = false;

  private scene: Scene;
  private sound: SoundManager;
  private reloadTime = 3.0;
  private currentCooldown = 0;
  private onLog: (msg: string) => void;
  private wheels: Mesh[] = [];
  private beacon: Mesh;

  constructor(
    scene: Scene,
    name: string,
    team: Team,
    position: Vector3,
    shadows: ShadowGenerator,
    sound: SoundManager,
    onLog: (msg: string) => void
  ) {
    this.scene = scene;
    this.name = name;
    this.team = team;
    this.sound = sound;
    this.onLog = onLog;

    const armorMat = TextureFactory.createTankCamoMaterial(scene, name, team === 'BLUE');

    const darkMetalMat = new StandardMaterial(`${name}_metal`, scene);
    darkMetalMat.diffuseColor = new Color3(0.14, 0.14, 0.15);

    const rubberMat = new StandardMaterial(`${name}_rubber`, scene);
    rubberMat.diffuseColor = new Color3(0.08, 0.08, 0.08);

    this.hull = MeshBuilder.CreateBox(`${name}_hull`, { width: 2.25, height: 0.72, depth: 5.1 }, scene);
    this.hull.position = position;
    this.hull.material = armorMat;
    shadows.addShadowCaster(this.hull);

    const frontSlope = MeshBuilder.CreateBox(`${name}_slope`, { width: 1.55, height: 0.55, depth: 1.45 }, scene);
    frontSlope.parent = this.hull;
    frontSlope.position = new Vector3(0, 0.18, 2.25);
    frontSlope.rotation.x = Math.PI / 5.2;
    frontSlope.material = armorMat;
    shadows.addShadowCaster(frontSlope);

    const upperHull = MeshBuilder.CreateBox(`${name}_upper`, { width: 1.65, height: 0.35, depth: 3.4 }, scene);
    upperHull.parent = this.hull;
    upperHull.position = new Vector3(0, 0.42, -0.2);
    upperHull.material = armorMat;
    shadows.addShadowCaster(upperHull);

    [-0.98, 0.98].forEach((xOffset, idx) => {
      const fender = MeshBuilder.CreateBox(`${name}_fender_${idx}`, { width: 0.42, height: 0.08, depth: 5.25 }, scene);
      fender.parent = this.hull;
      fender.position = new Vector3(xOffset, 0.32, 0);
      fender.material = armorMat;

      const track = MeshBuilder.CreateBox(`${name}_track_${idx}`, { width: 0.36, height: 0.68, depth: 5.15 }, scene);
      track.parent = this.hull;
      track.position = new Vector3(xOffset, -0.18, 0);
      track.material = darkMetalMat;
      shadows.addShadowCaster(track);

      const zPositions = [-2.25, -1.35, -0.45, 0.45, 1.35, 2.25];
      zPositions.forEach((zPos, wIdx) => {
        const isSmall = wIdx === 0 || wIdx === 5;
        const wheel = MeshBuilder.CreateCylinder(
          `${name}_wheel_${idx}_${wIdx}`,
          { diameter: isSmall ? 0.56 : 0.74, height: 0.4, tessellation: 14 },
          scene
        );
        wheel.rotation.z = Math.PI / 2;
        wheel.parent = this.hull;
        wheel.position = new Vector3(xOffset, isSmall ? -0.12 : -0.22, zPos);
        wheel.material = rubberMat;
        this.wheels.push(wheel);
      });
    });

    this.physics = new PhysicsAggregate(
      this.hull,
      PhysicsShapeType.BOX,
      { mass: 11500, friction: 0.35, restitution: 0.02 },
      scene
    );
    this.physics.body.setAngularDamping(6.0);
    this.physics.body.setLinearDamping(1.5);

    this.turretPivot = new TransformNode(`${name}_turretPivot`, scene);
    this.turretPivot.parent = this.hull;
    this.turretPivot.position = new Vector3(0, 0.62, 0.35);

    const turretDrum = MeshBuilder.CreateCylinder(
      `${name}_turretDrum`,
      { diameterTop: 1.32, diameterBottom: 1.48, height: 0.68, tessellation: 18 },
      scene
    );
    turretDrum.parent = this.turretPivot;
    turretDrum.position = new Vector3(0, 0.32, 0);
    turretDrum.material = armorMat;
    shadows.addShadowCaster(turretDrum);

    const bustle = MeshBuilder.CreateBox(`${name}_bustle`, { width: 1.05, height: 0.56, depth: 0.9 }, scene);
    bustle.parent = this.turretPivot;
    bustle.position = new Vector3(0, 0.32, -0.75);
    bustle.material = armorMat;
    shadows.addShadowCaster(bustle);

    this.beacon = MeshBuilder.CreatePolyhedron(`${name}_beacon`, { type: 1, size: 0.32 }, scene);
    this.beacon.parent = this.turretPivot;
    this.beacon.position = new Vector3(0, 1.55, 0);
    const beaconMat = new StandardMaterial(`${name}_beaconMat`, scene);
    beaconMat.emissiveColor = team === 'BLUE' ? new Color3(0.2, 0.6, 1) : new Color3(1, 0.2, 0.2);
    this.beacon.material = beaconMat;

    this.barrelPivot = new TransformNode(`${name}_barrelPivot`, scene);
    this.barrelPivot.parent = this.turretPivot;
    this.barrelPivot.position = new Vector3(0, 0.32, 0.72);

    const mantlet = MeshBuilder.CreateBox(`${name}_mantlet`, { width: 0.52, height: 0.36, depth: 0.35 }, scene);
    mantlet.parent = this.barrelPivot;
    mantlet.material = armorMat;

    const barrel = MeshBuilder.CreateCylinder(
      `${name}_barrel`,
      { diameterTop: 0.09, diameterBottom: 0.13, height: 2.35, tessellation: 12 },
      scene
    );
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 1.25;
    barrel.parent = this.barrelPivot;
    barrel.material = darkMetalMat;
    shadows.addShadowCaster(barrel);
  }
  public drive(throttle: number, steer: number) {
    if (this.isDestroyed) return;
    const currentVel = this.physics.body.getLinearVelocity();
    const forward = this.hull.forward;

    if (throttle !== 0) {
      const targetSpeed = throttle > 0 ? 18.0 : -9.0;
      const desiredHoriz = forward.scale(targetSpeed * Math.abs(throttle));
      const nextVel = new Vector3(
        currentVel.x + (desiredHoriz.x - currentVel.x) * 0.12,
        currentVel.y,
        currentVel.z + (desiredHoriz.z - currentVel.z) * 0.12
      );
      this.physics.body.setLinearVelocity(nextVel);
      this.wheels.forEach((w) => {
        w.rotation.x += throttle * 0.18;
      });
    }

    if (steer !== 0) {
      const currentAng = this.physics.body.getAngularVelocity();
      this.physics.body.setAngularVelocity(new Vector3(currentAng.x, steer * 1.45, currentAng.z));
    }
  }

  public aimAt(targetPos: Vector3, dt: number) {
    if (this.isDestroyed) return;
    const localTarget = Vector3.TransformCoordinates(targetPos, this.hull.getWorldMatrix().clone().invert());
    const desiredYaw = Math.atan2(localTarget.x, localTarget.z);
    const rawDiff = desiredYaw - this.turretPivot.rotation.y;
    const diff = Math.atan2(Math.sin(rawDiff), Math.cos(rawDiff));
    this.turretPivot.rotation.y += Math.sign(diff) * Math.min(Math.abs(diff), dt * 1.9);

    const flatDist = Math.hypot(localTarget.x, localTarget.z);
    const desiredPitch = -Math.atan2(localTarget.y - 0.9, flatDist);
    this.barrelPivot.rotation.x = Math.max(-0.42, Math.min(0.14, desiredPitch));
  }

  public getBarrelScreenPos(): { x: number; y: number } {
    const barrelForward = this.barrelPivot.getDirection(Vector3.Forward());
    const aimPoint = this.barrelPivot.getAbsolutePosition().add(barrelForward.scale(140));
    const engine = this.scene.getEngine();
    const cam = this.scene.activeCamera!;
    const projected = Vector3.Project(
      aimPoint,
      Matrix.Identity(),
      this.scene.getTransformMatrix(),
      cam.viewport.toGlobal(engine.getRenderWidth(), engine.getRenderHeight())
    );
    return { x: projected.x, y: projected.y };
  }

  public update(dt: number) {
    if (this.currentCooldown > 0) {
      this.currentCooldown = Math.max(0, this.currentCooldown - dt);
    }
    this.beacon.rotation.y += dt * 2;
  }

  public getReloadProgress(): number {
    return 1 - this.currentCooldown / this.reloadTime;
  }

  private spawnExplosion(pos: Vector3, scale: number, playAudio: boolean) {
    if (playAudio) this.sound.playExplosion();
    const boom = MeshBuilder.CreateSphere('boom', { diameter: scale }, this.scene);
    boom.position = pos.clone();
    const mat = new StandardMaterial('boomMat', this.scene);
    mat.emissiveColor = new Color3(1, 0.45, 0.08);
    mat.alpha = 0.92;
    boom.material = mat;

    let t = 0;
    const obs = this.scene.onBeforeRenderObservable.add(() => {
      t += 0.06;
      boom.scaling.addInPlace(new Vector3(0.22, 0.22, 0.22));
      mat.alpha = Math.max(0, 0.92 - t * 1.5);
      if (mat.alpha <= 0) {
        boom.dispose();
        this.scene.onBeforeRenderObservable.remove(obs);
      }
    });
  }

  public fire(shellType: ShellType, allTanks: TankEntity[]) {
    if (this.isDestroyed || this.currentCooldown > 0) return;
    this.currentCooldown = this.reloadTime;

    const barrelForward = this.barrelPivot.getDirection(Vector3.Forward());
    const muzzlePos = this.barrelPivot.getAbsolutePosition().add(barrelForward.scale(2.55));

    this.physics.body.applyImpulse(barrelForward.scale(-9500), this.hull.getAbsolutePosition());
    this.spawnExplosion(muzzlePos, 0.85, false);
    if (this.name === 'Player BT-5') this.sound.playCannonFire();

    const shell = MeshBuilder.CreateSphere('shell', { diameter: 0.28 }, this.scene);
    const shellMat = new StandardMaterial('shellMat', this.scene);
    shellMat.emissiveColor = shellType === 'AP' ? new Color3(1, 0.85, 0.2) : new Color3(1, 0.3, 0.1);
    shell.material = shellMat;
    shell.position = muzzlePos;

    let velocity = barrelForward.scale(shellType === 'AP' ? 130 : 95);
    let life = 0;

    const obs = this.scene.onBeforeRenderObservable.add(() => {
      const dt = Math.min(0.05, this.scene.getEngine().getDeltaTime() / 1000);
      life += dt;

      velocity.y -= 9.81 * dt;
      shell.position.addInPlace(velocity.scale(dt));

      for (const target of allTanks) {
        if (target === this || target.isDestroyed || target.team === this.team) continue;
        const dist = Vector3.Distance(shell.position, target.hull.position);
        if (dist < 2.6) {
          this.resolveArmorHit(target, velocity.normalize(), shellType, shell.position.clone());
          shell.dispose();
          this.scene.onBeforeRenderObservable.remove(obs);
          return;
        }
      }

      const groundY = GameEngine.getTerrainHeight(shell.position.x, shell.position.z);
      if (shell.position.y <= groundY || life > 3.8) {
        this.spawnExplosion(shell.position, 1.3, false);
        shell.dispose();
        this.scene.onBeforeRenderObservable.remove(obs);
      }
    });
  }

  private resolveArmorHit(target: TankEntity, impactDir: Vector3, shellType: ShellType, hitPos: Vector3) {
    const dot = Math.abs(Vector3.Dot(impactDir, target.hull.forward));
    if (shellType === 'AP' && dot < 0.25) {
      this.sound.playRicochet();
      this.onLog(`${this.name}: RICOCHET off ${target.name}!`);
      return;
    }
    const damage = shellType === 'AP' ? 55 : 38;
    this.spawnExplosion(hitPos, 1.8, true);
    target.takeDamage(damage);
    this.onLog(`${this.name} hit ${target.name} (${shellType}) for ${damage} DMG!`);
  }

  public takeDamage(amount: number) {
    if (this.isDestroyed) return;
    this.hp -= amount;
    if (this.hp <= 0) {
      this.hp = 0;
      this.isDestroyed = true;
      this.beacon.setEnabled(false);
      this.spawnExplosion(this.hull.position.add(new Vector3(0, 1, 0)), 4.5, true);

      const deadMat = new StandardMaterial('deadMat', this.scene);
      deadMat.diffuseColor = new Color3(0.1, 0.1, 0.1);
      this.hull.material = deadMat;
      this.onLog(`*** ${this.name} DESTROYED! ***`);
    }
  }
}
