import {
  Engine,
  Scene,
  Vector3,
  HemisphericLight,
  DirectionalLight,
  MeshBuilder,
  StandardMaterial,
  Color3,
  Color4,
  ArcRotateCamera,
  HavokPlugin,
  PhysicsAggregate,
  PhysicsShapeType,
  ShadowGenerator,
  VertexBuffer,
  Mesh
} from '@babylonjs/core';
import HavokPhysics from '@babylonjs/havok';
import { TankEntity } from './TankEntity';
import { AIController } from './AIController';
import { CaptureZoneState, HudState, ShellType, Team } from './types';
import { SoundManager } from './SoundManager';
import { TextureFactory } from './TextureFactory';

interface ZoneObject {
  id: 'A' | 'B' | 'C';
  pos: Vector3;
  radius: number;
  ringMesh: Mesh;
  ringMat: StandardMaterial;
  progress: number;
  owner: Team | 'NEUTRAL';
}

export class GameEngine {
  private engine: Engine;
  private scene: Scene;
  private sound = new SoundManager();
  private onHudUpdate: (state: Partial<HudState>) => void;
  private player!: TankEntity;
  private aiControllers: AIController[] = [];
  private allTanks: TankEntity[] = [];
  private zones: ZoneObject[] = [];
  private blueTickets = 1000;
  private redTickets = 1000;
  private camera!: ArcRotateCamera;
  private keys: Record<string, boolean> = {};
  private isSniper = false;
  private activeShell: ShellType = 'AP';

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (state: Partial<HudState>) => void) {
    this.engine = new Engine(canvas, true);
    this.scene = new Scene(this.engine);
    this.onHudUpdate = onHudUpdate;
  }

  public static getTerrainHeight(x: number, z: number): number {
    const dA = Math.hypot(x + 110, z);
    const dB = Math.hypot(x, z);
    const dC = Math.hypot(x - 110, z);
    const dBlue = Math.hypot(x, z + 155);
    const dRed = Math.hypot(x, z - 155);
    const minFlat = Math.min(dA, dB, dC, dBlue, dRed);
    const flatMask = Math.min(1, Math.max(0, (minFlat - 16) / 28));

    const h1 = Math.sin(x * 0.022) * Math.cos(z * 0.022) * 9.5;
    const h2 = Math.sin(x * 0.055 + z * 0.045) * 3.0;
    return (h1 + h2) * flatMask;
  }

  private async reportProgress(progress: number, stage: string) {
    this.onHudUpdate({ loadProgress: progress, loadStage: stage });
    await new Promise((resolve) => setTimeout(resolve, 30));
  }

  async init() {
    await this.reportProgress(15, 'Loading Havok Physics WASM...');
    this.scene.clearColor = new Color4(0.56, 0.74, 0.9, 1);
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogColor = new Color3(0.64, 0.76, 0.85);
    this.scene.fogDensity = 0.0028;

    const havokInstance = await HavokPhysics();
    const havokPlugin = new HavokPlugin(true, havokInstance);
    this.scene.enablePhysics(new Vector3(0, -9.81, 0), havokPlugin);

    await this.reportProgress(35, 'Generating PBR Terrain & Camo Textures...');
    const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), this.scene);
    hemi.intensity = 0.72;
    hemi.groundColor = new Color3(0.25, 0.28, 0.18);

    const dirLight = new DirectionalLight('sun', new Vector3(-0.6, -1, -0.4), this.scene);
    dirLight.position = new Vector3(120, 160, 120);
    dirLight.intensity = 1.3;
    const shadows = new ShadowGenerator(1024, dirLight);
    shadows.useBlurExponentialShadowMap = true;

    this.buildEnvironment(shadows);
    this.buildCaptureZones();

    await this.reportProgress(70, 'Deploying Blue vs. Red 4v4 BT-5 Divisions...');
    const pY = GameEngine.getTerrainHeight(0, -155) + 2.2;
    this.player = new TankEntity(
      this.scene,
      'Player BT-5',
      'BLUE',
      new Vector3(0, pY, -155),
      shadows,
      this.sound,
      (msg) => this.onHudUpdate({ combatLog: msg })
    );
    this.allTanks.push(this.player);

    const blueSpawns = [
      { x: -45, z: -150, zone: this.zones[0].pos },
      { x: 0, z: -168, zone: this.zones[1].pos },
      { x: 45, z: -150, zone: this.zones[2].pos }
    ];
    blueSpawns.forEach((s, idx) => {
      const y = GameEngine.getTerrainHeight(s.x, s.z) + 2.2;
      const ally = new TankEntity(
        this.scene,
        `Blue BT-5 #${idx + 1}`,
        'BLUE',
        new Vector3(s.x, y, s.z),
        shadows,
        this.sound,
        (msg) => this.onHudUpdate({ combatLog: msg })
      );
      this.allTanks.push(ally);
      this.aiControllers.push(new AIController(ally, s.zone));
    });

    const redSpawns = [
      { x: -65, z: 150, zone: this.zones[0].pos },
      { x: -20, z: 162, zone: this.zones[1].pos },
      { x: 20, z: 162, zone: this.zones[1].pos },
      { x: 65, z: 150, zone: this.zones[2].pos }
    ];
    redSpawns.forEach((s, idx) => {
      const y = GameEngine.getTerrainHeight(s.x, s.z) + 2.2;
      const enemy = new TankEntity(
        this.scene,
        `Red BT-5 #${idx + 1}`,
        'RED',
        new Vector3(s.x, y, s.z),
        shadows,
        this.sound,
        (msg) => this.onHudUpdate({ combatLog: msg })
      );
      this.allTanks.push(enemy);
      this.aiControllers.push(new AIController(enemy, s.zone));
    });

    this.camera = new ArcRotateCamera(
      'cam',
      -Math.PI / 2,
      Math.PI / 2.6,
      12,
      this.player.hull.position.clone(),
      this.scene
    );
    this.camera.inputs.clear();
    this.camera.minZ = 0.1;

    this.setupInputs();

    await this.reportProgress(95, 'Compiling Shaders...');
    await this.scene.whenReadyAsync();

    this.scene.onBeforeRenderObservable.add(() => {
      const dt = Math.min(0.05, this.engine.getDeltaTime() / 1000);
      this.update(dt);
    });

    this.engine.runRenderLoop(() => {
      this.scene.render();
    });

    window.addEventListener('resize', () => this.engine.resize());

    await this.reportProgress(100, 'Battle Ready!');
    this.onHudUpdate({ isLoading: false });
  }
  private buildCaptureZones() {
    const zoneDefs: { id: 'A' | 'B' | 'C'; x: number; z: number }[] = [
      { id: 'A', x: -110, z: 0 },
      { id: 'B', x: 0, z: 0 },
      { id: 'C', x: 110, z: 0 }
    ];

    zoneDefs.forEach((zd) => {
      const y = GameEngine.getTerrainHeight(zd.x, zd.z) + 0.25;
      const pos = new Vector3(zd.x, y, zd.z);
      const radius = 18;

      const ring = MeshBuilder.CreateTorus(
        `zone_${zd.id}`,
        { diameter: radius * 2, thickness: 0.75, tessellation: 48 },
        this.scene
      );
      ring.position = pos;

      const mat = new StandardMaterial(`zoneMat_${zd.id}`, this.scene);
      mat.emissiveColor = new Color3(0.85, 0.85, 0.85);
      mat.alpha = 0.85;
      ring.material = mat;

      this.zones.push({
        id: zd.id,
        pos,
        radius,
        ringMesh: ring,
        ringMat: mat,
        progress: 0,
        owner: 'NEUTRAL'
      });
    });
  }

  private buildEnvironment(shadows: ShadowGenerator) {
    const size = 450;
    const subdivisions = 95;
    const ground = MeshBuilder.CreateGround('terrain', { width: size, height: size, subdivisions, updatable: true }, this.scene);

    const positions = ground.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i];
      const z = positions[i + 2];
      positions[i + 1] = GameEngine.getTerrainHeight(x, z);
    }
    ground.updateVerticesData(VertexBuffer.PositionKind, positions);
    ground.createNormals(true);

    ground.material = TextureFactory.createTerrainMaterial(this.scene);
    ground.receiveShadows = true;
    new PhysicsAggregate(ground, PhysicsShapeType.MESH, { mass: 0, friction: 0.7 }, this.scene);

    const brickMat = TextureFactory.createBrickMaterial(this.scene);
    const ruins = [
      { x: -102, z: -12, w: 8, h: 4.5, d: 6 },
      { x: -118, z: 14, w: 7, h: 4.0, d: 8 },
      { x: -14, z: -15, w: 9, h: 4.8, d: 6 },
      { x: 16, z: 14, w: 8, h: 4.2, d: 7 },
      { x: 100, z: 12, w: 8, h: 4.5, d: 6 },
      { x: 120, z: -14, w: 7, h: 4.0, d: 8 },
      { x: -55, z: -65, w: 10, h: 5.0, d: 6 },
      { x: 55, z: 65, w: 10, h: 5.0, d: 6 }
    ];

    ruins.forEach((r, i) => {
      const wall = MeshBuilder.CreateBox(`ruin_${i}`, { width: r.w, height: r.h, depth: r.d }, this.scene);
      const y = GameEngine.getTerrainHeight(r.x, r.z) + r.h / 2 - 0.3;
      wall.position = new Vector3(r.x, y, r.z);
      wall.material = brickMat;
      wall.receiveShadows = true;
      shadows.addShadowCaster(wall);
      new PhysicsAggregate(wall, PhysicsShapeType.BOX, { mass: 0 }, this.scene);
    });

    const trunkMat = new StandardMaterial('trunkMat', this.scene);
    trunkMat.diffuseColor = new Color3(0.28, 0.19, 0.12);
    const leafMat = new StandardMaterial('leafMat', this.scene);
    leafMat.diffuseColor = new Color3(0.13, 0.25, 0.11);

    for (let i = 0; i < 42; i++) {
      const tx = Math.sin(i * 73.1) * 185;
      const tz = Math.cos(i * 41.7) * 185;
      if (Math.hypot(tx + 110, tz) < 24 || Math.hypot(tx, tz) < 24 || Math.hypot(tx - 110, tz) < 24) continue;

      const ty = GameEngine.getTerrainHeight(tx, tz);
      const trunk = MeshBuilder.CreateCylinder(`trunk_${i}`, { diameter: 0.6, height: 3.5 }, this.scene);
      trunk.position = new Vector3(tx, ty + 1.6, tz);
      trunk.material = trunkMat;

      const crown = MeshBuilder.CreateCylinder(`crown_${i}`, { diameterTop: 0.2, diameterBottom: 4.2, height: 7.2, tessellation: 8 }, this.scene);
      crown.position = new Vector3(tx, ty + 5.6, tz);
      crown.material = leafMat;
      shadows.addShadowCaster(crown);
    }
  }

  private setupInputs() {
    window.addEventListener('keydown', (e) => {
      this.sound.unlock();
      this.keys[e.code] = true;
      if (e.code === 'Digit1') {
        this.activeShell = 'AP';
        this.onHudUpdate({ shellType: 'AP' });
      }
      if (e.code === 'Digit2') {
        this.activeShell = 'HE';
        this.onHudUpdate({ shellType: 'HE' });
      }
      if (e.code === 'ShiftLeft') {
        this.isSniper = !this.isSniper;
        this.camera.radius = this.isSniper ? 0.2 : 12;
        this.camera.fov = this.isSniper ? 0.32 : 0.8;
        this.onHudUpdate({ isSniper: this.isSniper });
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    const canvas = this.engine.getRenderingCanvas()!;
    canvas.addEventListener('click', () => {
      this.sound.unlock();
      if (document.pointerLockElement !== canvas) {
        canvas.requestPointerLock();
      } else if (this.player && !this.player.isDestroyed) {
        this.player.fire(this.activeShell, this.allTanks);
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === canvas) {
        this.camera.alpha -= e.movementX * 0.0028;
        this.camera.beta = Math.max(0.25, Math.min(Math.PI / 2.02, this.camera.beta - e.movementY * 0.0028));
      }
    });
  }

  private updateZones(dt: number) {
    let blueOwned = 0;
    let redOwned = 0;

    for (const z of this.zones) {
      let blueInZone = 0;
      let redInZone = 0;

      for (const t of this.allTanks) {
        if (t.isDestroyed) continue;
        const d = Math.hypot(t.hull.position.x - z.pos.x, t.hull.position.z - z.pos.z);
        if (d <= z.radius) {
          if (t.team === 'BLUE') blueInZone++;
          else redInZone++;
        }
      }

      if (blueInZone > 0 && redInZone === 0) {
        z.progress = Math.min(100, z.progress + dt * 14 * blueInZone);
      } else if (redInZone > 0 && blueInZone === 0) {
        z.progress = Math.max(-100, z.progress - dt * 14 * redInZone);
      }

      if (z.progress >= 100 && z.owner !== 'BLUE') {
        z.owner = 'BLUE';
        z.ringMat.emissiveColor = new Color3(0.2, 0.55, 1.0);
        this.onHudUpdate({ combatLog: `BLUE TEAM CAPTURED ZONE ${z.id}!` });
      } else if (z.progress <= -100 && z.owner !== 'RED') {
        z.owner = 'RED';
        z.ringMat.emissiveColor = new Color3(1.0, 0.2, 0.2);
        this.onHudUpdate({ combatLog: `RED TEAM CAPTURED ZONE ${z.id}!` });
      }

      if (z.owner === 'BLUE') blueOwned++;
      if (z.owner === 'RED') redOwned++;
    }

    if (blueOwned > redOwned) {
      this.redTickets = Math.max(0, this.redTickets - dt * 12 * (blueOwned - redOwned));
    } else if (redOwned > blueOwned) {
      this.blueTickets = Math.max(0, this.blueTickets - dt * 12 * (redOwned - blueOwned));
    }
  }

  private update(dt: number) {
    if (!this.player) return;

    if (!this.player.isDestroyed) {
      const throttle = (this.keys['KeyW'] ? 1 : 0) - (this.keys['KeyS'] ? 1 : 0);
      const steer = (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0);
      this.player.drive(throttle, steer);

      const speed = this.player.physics.body.getLinearVelocity().length();
      this.sound.updateEnginePitch(speed / 18.0);

      const tankPos = this.player.hull.getAbsolutePosition();
      const pivotHeight = this.isSniper ? 1.55 : 2.1;
      const desiredTarget = tankPos.add(new Vector3(0, pivotHeight, 0));
      Vector3.LerpToRef(this.camera.target, desiredTarget, 0.35, this.camera.target);

      const forwardDir = this.camera.target.subtract(this.camera.position).normalize();
      const aimTarget = this.camera.target.add(forwardDir.scale(140));
      this.player.aimAt(aimTarget, dt);
      this.player.update(dt);
    }

    this.aiControllers.forEach((ai) => ai.update(dt, this.allTanks));
    this.updateZones(dt);

    const blueAlive = this.allTanks.filter((t) => t.team === 'BLUE' && !t.isDestroyed).length;
    const redAlive = this.allTanks.filter((t) => t.team === 'RED' && !t.isDestroyed).length;
    const barrelScreen = this.player.getBarrelScreenPos();

    const zoneStates: CaptureZoneState[] = this.zones.map((z) => ({
      id: z.id,
      owner: z.owner,
      progress: z.progress
    }));

    const isVictory = (redAlive === 0 || this.redTickets <= 0) && !this.player.isDestroyed && this.blueTickets > 0;
    const isLoss = this.player.isDestroyed || this.blueTickets <= 0;

    this.onHudUpdate({
      hp: this.player.hp,
      reloadProgress: this.player.getReloadProgress(),
      blueTickets: Math.round(this.blueTickets),
      redTickets: Math.round(this.redTickets),
      zones: zoneStates,
      blueAlive,
      redAlive,
      barrelScreenX: barrelScreen.x,
      barrelScreenY: barrelScreen.y,
      gameOver: isLoss,
      victory: isVictory
    });
  }

  dispose() {
    this.sound.dispose();
    this.engine.dispose();
  }
}
