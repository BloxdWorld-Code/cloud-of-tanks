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
  ShadowGenerator
} from '@babylonjs/core';
import HavokPhysics from '@babylonjs/havok';
import { TankEntity } from './TankEntity';
import { AIController } from './AIController';
import { HudState, ShellType } from './types';

export class GameEngine {
  private engine: Engine;
  private scene: Scene;
  private onHudUpdate: (state: Partial<HudState>) => void;
  private player!: TankEntity;
  private enemies: AIController[] = [];
  private allTanks: TankEntity[] = [];
  private camera!: ArcRotateCamera;
  private keys: Record<string, boolean> = {};
  private isSniper = false;
  private activeShell: ShellType = 'AP';

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (state: Partial<HudState>) => void) {
    this.engine = new Engine(canvas, true);
    this.scene = new Scene(this.engine);
    this.onHudUpdate = onHudUpdate;
  }

  async init() {
    this.scene.clearColor = new Color4(0.53, 0.72, 0.92, 1);

    // Initialize Havok Physics
    const havokInstance = await HavokPhysics();
    const havokPlugin = new HavokPlugin(true, havokInstance);
    this.scene.enablePhysics(new Vector3(0, -9.81, 0), havokPlugin);

    // Lighting & Shadows
    const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), this.scene);
    hemi.intensity = 0.65;

    const dirLight = new DirectionalLight('sun', new Vector3(-0.5, -1, -0.5), this.scene);
    dirLight.position = new Vector3(50, 80, 50);
    dirLight.intensity = 1.2;
    const shadows = new ShadowGenerator(1024, dirLight);

    // Ground & Cover Obstacles
    this.buildEnvironment(shadows);

    // Spawn Player Tank
    this.player = new TankEntity(
      this.scene,
      'Player',
      new Vector3(0, 2, -45),
      new Color3(0.22, 0.35, 0.18),
      shadows,
      (msg) => this.onHudUpdate({ combatLog: msg })
    );
    this.allTanks.push(this.player);

    // Spawn 3 AI Enemy Tanks
    const spawnPoints = [
      new Vector3(-35, 2, 45),
      new Vector3(0, 2, 55),
      new Vector3(35, 2, 45)
    ];

    spawnPoints.forEach((pos, idx) => {
      const enemyTank = new TankEntity(
        this.scene,
        `Enemy-${idx + 1}`,
        pos,
        new Color3(0.45, 0.25, 0.2),
        shadows,
        (msg) => this.onHudUpdate({ combatLog: msg })
      );
      this.allTanks.push(enemyTank);
      this.enemies.push(new AIController(enemyTank, this.player));
    });

    // Camera Setup
    this.camera = new ArcRotateCamera('cam', -Math.PI / 2, Math.PI / 2.6, 14, this.player.hull.position, this.scene);
    this.camera.lowerBetaLimit = 0.2;
    this.camera.upperBetaLimit = Math.PI / 2.05;

    this.setupInputs();

    // Main 60FPS Game Loop
    this.scene.onBeforeRenderObservable.add(() => {
      const dt = this.engine.getDeltaTime() / 1000;
      this.update(dt);
    });

    this.engine.runRenderLoop(() => {
      this.scene.render();
    });

    window.addEventListener('resize', () => this.engine.resize());
  }

  private buildEnvironment(shadows: ShadowGenerator) {
    const ground = MeshBuilder.CreateGround('ground', { width: 220, height: 220 }, this.scene);
    const groundMat = new StandardMaterial('groundMat', this.scene);
    groundMat.diffuseColor = new Color3(0.32, 0.36, 0.24);
    groundMat.specularColor = Color3.Black();
    ground.material = groundMat;
    ground.receiveShadows = true;
    new PhysicsAggregate(ground, PhysicsShapeType.BOX, { mass: 0, friction: 0.9 }, this.scene);

    // Tactical Bunkers / Hills
    const blockMat = new StandardMaterial('blockMat', this.scene);
    blockMat.diffuseColor = new Color3(0.45, 0.43, 0.4);

    const obstacles = [
      { x: -18, z: 0, w: 12, h: 4, d: 6 },
      { x: 20, z: 10, w: 10, h: 5, d: 10 },
      { x: 0, z: 22, w: 16, h: 3.5, d: 5 },
      { x: -25, z: -20, w: 8, h: 4, d: 8 }
    ];

    obstacles.forEach((o, i) => {
      const box = MeshBuilder.CreateBox(`obs_${i}`, { width: o.w, height: o.h, depth: o.d }, this.scene);
      box.position = new Vector3(o.x, o.h / 2, o.z);
      box.material = blockMat;
      box.receiveShadows = true;
      shadows.addShadowCaster(box);
      new PhysicsAggregate(box, PhysicsShapeType.BOX, { mass: 0 }, this.scene);
    });
  }

  private setupInputs() {
    window.addEventListener('keydown', (e) => {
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
        this.camera.radius = this.isSniper ? 1.2 : 14;
        this.camera.fov = this.isSniper ? 0.35 : 0.8;
        this.onHudUpdate({ isSniper: this.isSniper });
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys[e.code] = false;
    });

    const canvas = this.engine.getRenderingCanvas()!;
    canvas.addEventListener('click', () => {
      if (document.pointerLockElement !== canvas) {
        canvas.requestPointerLock();
      } else if (this.player && !this.player.isDestroyed) {
        this.player.fire(this.activeShell, this.allTanks);
      }
    });

    window.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement === canvas) {
        this.camera.alpha -= e.movementX * 0.0025;
        this.camera.beta = Math.max(0.25, Math.min(Math.PI / 2.05, this.camera.beta - e.movementY * 0.0025));
      }
    });
  }

  private update(dt: number) {
    if (!this.player) return;

    // Player Movement
    if (!this.player.isDestroyed) {
      const throttle = (this.keys['KeyW'] ? 1 : 0) - (this.keys['KeyS'] ? 1 : 0);
      const steer = (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0);
      this.player.drive(throttle, steer);

      // Aim Turret toward camera look direction
      const aimTarget = this.camera.position.add(this.camera.getForwardRay(120).direction.scale(120));
      this.player.aimAt(aimTarget, dt);
      this.player.update(dt);

      // Camera tracks turret/hull
      const offset = this.isSniper ? new Vector3(0, 2.3, 0) : new Vector3(0, 1.8, 0);
      this.camera.target = this.player.hull.position.add(offset);
    }

    // Update AI Tanks
    let aliveCount = 0;
    this.enemies.forEach((ai) => {
      if (!ai.tank.isDestroyed) {
        aliveCount++;
        ai.update(dt, this.allTanks);
      }
    });

    // Update React HUD
    this.onHudUpdate({
      hp: this.player.hp,
      reloadProgress: this.player.getReloadProgress(),
      enemiesAlive: aliveCount,
      gameOver: this.player.isDestroyed,
      victory: aliveCount === 0 && !this.player.isDestroyed
    });
  }

  dispose() {
    this.engine.dispose();
  }
}
