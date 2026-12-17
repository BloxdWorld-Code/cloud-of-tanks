import { Scene, DynamicTexture, StandardMaterial, Color3 } from '@babylonjs/core';

export class TextureFactory {
  public static createTerrainMaterial(scene: Scene): StandardMaterial {
    const tex = new DynamicTexture('terrainTex', 512, scene, true);
    const ctx = tex.getContext();

    // Base meadow green
    ctx.fillStyle = '#3d4f28';
    ctx.fillRect(0, 0, 512, 512);

    // Organic grass, dirt, and gravel grain
    for (let i = 0; i < 14000; i++) {
      const x = Math.random() * 512;
      const y = Math.random() * 512;
      const r = Math.random();
      if (r < 0.45) ctx.fillStyle = 'rgba(42, 58, 24, 0.45)';
      else if (r < 0.8) ctx.fillStyle = 'rgba(84, 102, 48, 0.35)';
      else ctx.fillStyle = 'rgba(92, 78, 54, 0.35)';
      ctx.fillRect(x, y, 3, 3);
    }
    tex.update();
    tex.uScale = 28;
    tex.vScale = 28;

    const mat = new StandardMaterial('terrainMat', scene);
    mat.diffuseTexture = tex;
    mat.specularColor = new Color3(0.04, 0.04, 0.04);
    return mat;
  }

  public static createTankCamoMaterial(scene: Scene, name: string, isBlueTeam: boolean): StandardMaterial {
    const tex = new DynamicTexture(`${name}_camoTex`, 256, scene, true);
    const ctx = tex.getContext();

    // Base coat: Steel Blue-Olive for Allies vs Crimson-Rust for Enemies
    ctx.fillStyle = isBlueTeam ? '#25486b' : '#6e2622';
    ctx.fillRect(0, 0, 256, 256);

    // Camouflage blotches
    const blotchColors = isBlueTeam
      ? ['#1a334d', '#345e85', '#2d4739']
      : ['#4a1815', '#8a382d', '#4d3327'];

    for (let i = 0; i < 45; i++) {
      ctx.fillStyle = blotchColors[i % blotchColors.length];
      ctx.beginPath();
      ctx.arc(Math.random() * 256, Math.random() * 256, 14 + Math.random() * 24, 0, Math.PI * 2);
      ctx.fill();
    }

    // Steel panel seams & rivets
    ctx.strokeStyle = 'rgba(0,0,0,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(4, 4, 248, 248);
    ctx.beginPath();
    ctx.moveTo(0, 128);
    ctx.lineTo(256, 128);
    ctx.stroke();

    tex.update();

    const mat = new StandardMaterial(`${name}_armorMat`, scene);
    mat.diffuseTexture = tex;
    mat.specularColor = new Color3(0.22, 0.22, 0.22);
    return mat;
  }

  public static createBrickMaterial(scene: Scene): StandardMaterial {
    const tex = new DynamicTexture('brickTex', 256, scene, true);
    const ctx = tex.getContext();

    ctx.fillStyle = '#5c5550'; // Mortar
    ctx.fillRect(0, 0, 256, 256);

    const rows = 16;
    const cols = 8;
    const rowH = 256 / rows;
    const colW = 256 / cols;

    for (let r = 0; r < rows; r++) {
      const offset = (r % 2) * (colW / 2);
      for (let c = -1; c <= cols; c++) {
        ctx.fillStyle = (r + c) % 3 === 0 ? '#783b2c' : '#693224';
        ctx.fillRect(c * colW + offset + 2, r * rowH + 2, colW - 4, rowH - 4);
      }
    }
    tex.update();
    tex.uScale = 2;
    tex.vScale = 2;

    const mat = new StandardMaterial('brickMat', scene);
    mat.diffuseTexture = tex;
    return mat;
  }
}

