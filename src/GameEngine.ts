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
  VertexBuffer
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

  public static getTerrainHeight(x: number, z: number): number {
    const distFromCenter = Math.hypot(x, z);
    const valleyMask = Math.min(1, distFromCenter / 35);
    const h1 = Math.sin(x * 0.035) * Math.cos(z * 0.035) * 6.5;
    const h2 = Math.sin(x * 0.08 + z * 0.06) * 2.2;
    return (h1 + h2) * valleyMask;
  }

  private async reportProgress(progress: number, stage: string) {
    this.onHudUpdate({ loadProgress: progress, loadStage: stage });
    // Yield 1 frame so React paints the updated progress bar before heavy CPU work
    await new Promise((resolve) => setTimeout(resolve, 30));
  }

  async init() {
    await this.reportProgress(15, 'Loading Havok Physics WASM...');
    this.scene.clearColor = new Color4(0.58, 0.75, 0.9, 1);
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogColor = new Color3(0.65, 0.76, 0.85);
    this.scene.fogDensity = 0.0045;

    const havokInstance = await HavokPhysics();
    const havokPlugin = new HavokPlugin(true, havokInstance);
    this.scene.enablePhysics(new Vector3(0, -9.81, 0), havokPlugin);

    await this.reportProgress(40, 'Setting up Sun Lighting & Shadows...');
    const hemi = new HemisphericLight('hemi', new Vector3(0, 1, 0), this.scene);
    hemi.intensity = 0.7;
    hemi.groundColor = new Color3(0.25, 0.28, 0.18);

    const dirLight = new DirectionalLight('sun', new Vector3(-0.6, -1, -0.4), this.scene);
    dirLight.position = new Vector3(80, 120, 80);
    dirLight.intensity = 1.3;
    const shadows = new ShadowGenerator(1024, dirLight);
    shadows.useBlurExponentialShadowMap = true;

    await this.reportProgress(60, 'Sculpting 3D Terrain & Collision Mesh...');
    this.buildTerrain(shadows);

    await this.reportProgress(80, 'Deploying BT-5 Platoons...');
    const pY = GameEngine.getTerrainHeight(0, -55) + 2.2;
    this.player = new TankEntity(
      this.scene,
      'Player BT-5',
      new Vector3(0, pY, -55),
      new Color3(0.24, 0.34, 0.17),
      shadows,
      (msg) => this.onHudUpdate({ combatLog: msg })
    );
    this.allTanks.push(this.player);

    const spawnCoords = [
      { x: -42, z: 50 },
      { x: 5, z: 65 },
      { x: 45, z: 48 }
    ];

    spawnCoords.forEach((coord, idx) => {
      const y = GameEngine.getTerrainHeight(coord.x, coord.z) + 2.2;
      const enemyTank = new TankEntity(
        this.scene,
        `Enemy BT-5 #${idx + 1}`,
        new Vector3(coord.x, y, coord.z),
        new Color3(0.42, 0.32, 0.22),
        shadows,
        (msg) => this.onHudUpdate({ combatLog: msg })
      );
      this.allTanks.push(enemyTank);
      this.enemies.push(new AIController(enemyTank, this.player));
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

    await this.reportProgress(95, 'Compiling WebGL Shaders...');
    await this.scene.whenReadyAsync();

    this.scene.onBeforeRenderObservable.add(() => {
      const dt = Math.min(0.05, this.engine.getDeltaTime() / 1000);
      this.update(dt);
    });

    this.engine.runRenderLoop(() => {
      this.scene.render();
    });

    window.addEventListener('resize', () => this.engine.resize());

    await this.reportProgress(100, 'Ready for Battle!');
    this.onHudUpdate({ isLoading: false });
  }

  private buildTerrain(shadows: ShadowGenerator) {
    const size = 280;
    const subdivisions = 75;
    const ground = MeshBuilder.CreateGround('terrain', { width: size, height: size, subdivisions, updatable: true }, this.scene);

    const positions = ground.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < positions.length; i += 3) {
      const x = positions[i];
      const z = positions[i + 2];
      positions[i + 1] = GameEngine.getTerrainHeight(x, z);
    }
    ground.updateVerticesData(VertexBuffer.PositionKind, positions);
    ground.createNormals(true);

    const groundMat = new StandardMaterial('groundMat', this.scene);
    groundMat.diffuseColor = new Color3(0.31, 0.37, 0.21);
    groundMat.specularColor = new Color3(0.05, 0.05, 0.05);
    ground.material = groundMat;
    ground.receiveShadows = true;

    new PhysicsAggregate(ground, PhysicsShapeType.MESH, { mass: 0, friction: 0.7 }, this.scene);

    const rockMat = new StandardMaterial('rockMat', this.scene);
    rockMat.diffuseColor = new Color3(0.42, 0.4, 0.37);

    const boulders = [
      { x: -16, z: -12, s: 4.5 },
      { x: 22, z: -5, s: 5.5 },
      { x: -8, z: 24, s: 5.0 },
      { x: 28, z: 28, s: 6.0 },
      { x: -34, z: 15, s: 4.8 }
    ];

    boulders.forEach((b, i) => {
      const rock = MeshBuilder.CreatePolyhedron(`rock_${i}`, { type: 1, size: b.s * 0.5 }, this.scene);
      const y = GameEngine.getTerrainHeight(b.x, b.z) + b.s * 0.25;
      rock.position = new Vector3(b.x, y, b.z);
      rock.scaling = new Vector3(1.4, 0.85, 1.2);
      rock.material = rockMat;
      rock.receiveShadows = true;
      shadows.addShadowCaster(rock);
      new PhysicsAggregate(rock, PhysicsShapeType.CONVEX_HULL, { mass: 0 }, this.scene);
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

  private update(dt: number) {
    if (!this.player) return;

    if (!this.player.isDestroyed) {
      const throttle = (this.keys['KeyW'] ? 1 : 0) - (this.keys['KeyS'] ? 1 : 0);
      const steer = (this.keys['KeyD'] ? 1 : 0) - (this.keys['KeyA'] ? 1 : 0);
      this.player.drive(throttle, steer);

      const tankPos = this.player.hull.getAbsolutePosition();
      const pivotHeight = this.isSniper ? 1.55 : 2.1;
      const desiredTarget = tankPos.add(new Vector3(0, pivotHeight, 0));
      Vector3.LerpToRef(this.camera.target, desiredTarget, 0.35, this.camera.target);

      const forwardDir = this.camera.target.subtract(this.camera.position).normalize();
      const aimTarget = this.camera.target.add(forwardDir.scale(140));
      this.player.aimAt(aimTarget, dt);
      this.player.update(dt);
    }

    let aliveCount = 0;
    this.enemies.forEach((ai) => {
      if (!ai.tank.isDestroyed) {
        aliveCount++;
        ai.update(dt, this.allTanks);
      }
    });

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
