import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { RAPIER, type Physics } from '../physics/Physics.ts';
import { CATALOG } from '../worldgen/catalog.ts';
import type { PlacedObject } from '../worldgen/settlements.ts';
import { CHUNK_SIZE, CHUNK_VERTS, type TerrainTile } from '../worldgen/WorldGenerator.ts';
import type { Streamer } from './Streamer.ts';
import { buildTerrainGeometry } from './terrainGeometry.ts';
import { createTerrainMaterial } from './terrainMaterial.ts';
import type { TextureSet } from './textureSet.ts';
import { chunkKey, type World } from './World.ts';

/**
 * 地形の表示と当たり判定。
 * - 詳細: 視点の周辺の細かいチャンク（Streamer が Worker に作らせる）
 * - 遠景: 霧で見えなくなる距離までの、粗く大きなタイル（同上）
 * - 当たり判定: プレイヤーのすぐ周りのチャンクだけ、heightfield と配置物のコライダーを置く（同期）
 */
export class ChunkManager {
  private readonly meshes = new Map<string, THREE.Mesh>();
  private readonly far = new Map<string, THREE.Mesh>();
  private readonly colliders = new Map<string, { cx: number; cz: number; list: RAPIER.Collider[] }>();
  /** 遠景に空ける穴。詳細チャンクが敷き詰まっている半径の内側は遠景を捨て、重ならないようにする */
  private readonly farUniforms = {
    uFocus: { value: new THREE.Vector2() },
    uHoleRadius: { value: 0 },
  };
  private readonly material: THREE.Material;
  private readonly farMaterial: THREE.Material;
  private readonly group = new THREE.Group();

  constructor(
    scene: THREE.Scene,
    private readonly physics: Physics,
    private readonly world: World,
    textures: TextureSet,
    streamer: Streamer,
  ) {
    this.material = createTerrainMaterial(textures, null);
    this.farMaterial = createTerrainMaterial(textures, this.farUniforms);
    scene.add(this.group);
    const { renderRadius, farTile, farStep, farRadius } = CONFIG.chunk;
    streamer.addLayer({
      kind: 'chunk',
      size: CHUNK_SIZE,
      radius: renderRadius * CHUNK_SIZE,
      weight: 1,
      job: (tx, tz) => ({ kind: 'chunk', tx, tz }),
      load: (tx, tz, tile) => {
        this.world.addChunk(tx, tz, tile);
        this.meshes.set(chunkKey(tx, tz), this.addMesh(tile, tx * CHUNK_SIZE, tz * CHUNK_SIZE, this.material));
      },
      unload: (tx, tz) => {
        this.world.removeChunk(tx, tz);
        this.removeMesh(this.meshes, chunkKey(tx, tz));
      },
    });
    streamer.addLayer({
      kind: 'far',
      size: farTile,
      radius: farRadius,
      weight: 0.35,
      job: (tx, tz) => ({ kind: 'far', tx, tz, size: farTile, step: farStep }),
      load: (tx, tz, tile) => void this.far.set(chunkKey(tx, tz), this.addMesh(tile, tx * farTile, tz * farTile, this.farMaterial)),
      unload: (tx, tz) => this.removeMesh(this.far, chunkKey(tx, tz)),
    });
  }

  get loadedMeshes(): number {
    return this.meshes.size;
  }

  get loadedFar(): number {
    return this.far.size;
  }

  get loadedColliders(): number {
    return this.colliders.size;
  }

  private addMesh(tile: TerrainTile, x: number, z: number, material: THREE.Material): THREE.Mesh {
    const mesh = new THREE.Mesh(buildTerrainGeometry(tile), material);
    mesh.position.set(x, 0, z);
    mesh.receiveShadow = true;
    this.group.add(mesh);
    return mesh;
  }

  private removeMesh(from: Map<string, THREE.Mesh>, key: string): void {
    const mesh = from.get(key);
    if (!mesh) return;
    this.group.remove(mesh);
    // 三角形の index は全タイルで共有しているので、外してから捨てる
    mesh.geometry.setIndex(null);
    mesh.geometry.dispose();
    from.delete(key);
  }

  /** 遠景の穴を、いま敷き詰まっている詳細チャンクの範囲に合わせる（Streamer の更新の後に呼ぶ） */
  updateHole(x: number, z: number): void {
    const R = CONFIG.chunk.renderRadius * CHUNK_SIZE;
    let nearest = R;
    for (let cz = Math.floor((z - R) / CHUNK_SIZE); cz * CHUNK_SIZE <= z + R; cz++) {
      for (let cx = Math.floor((x - R) / CHUNK_SIZE); cx * CHUNK_SIZE <= x + R; cx++) {
        const d = Math.hypot((cx + 0.5) * CHUNK_SIZE - x, (cz + 0.5) * CHUNK_SIZE - z);
        if (d < nearest && !this.meshes.has(chunkKey(cx, cz))) nearest = d;
      }
    }
    this.farUniforms.uHoleRadius.value = Math.max(0, nearest - CHUNK_SIZE * 0.75);
    this.farUniforms.uFocus.value.set(x, z);
  }

  /** 当たり判定の生成/破棄。プレイヤーが移動する前に毎ステップ呼ぶ（同期） */
  updatePhysics(x: number, z: number): void {
    const R = CONFIG.chunk.physicsRadius;
    const pcx = Math.floor(x / CHUNK_SIZE);
    const pcz = Math.floor(z / CHUNK_SIZE);
    for (const [key, { cx, cz, list }] of this.colliders) {
      if (Math.abs(cx - pcx) > R + 1 || Math.abs(cz - pcz) > R + 1) {
        list.forEach((col) => this.physics.remove(col));
        this.colliders.delete(key);
      }
    }
    for (let cz = pcz - R; cz <= pcz + R; cz++) {
      for (let cx = pcx - R; cx <= pcx + R; cx++) {
        const key = chunkKey(cx, cz);
        if (!this.colliders.has(key)) this.colliders.set(key, { cx, cz, list: this.buildColliders(cx, cz) });
      }
    }
  }

  private buildColliders(cx: number, cz: number): RAPIER.Collider[] {
    const tile = this.world.requireChunk(cx, cz);
    const n = CHUNK_VERTS;
    // Rapier の heightfield は z 方向の添字が最も速く変わる並び（列優先）
    const heights = new Float32Array(n * n);
    for (let ix = 0; ix < n; ix++) {
      for (let iz = 0; iz < n; iz++) heights[ix * n + iz] = tile.heights[iz * n + ix];
    }
    const list = [
      this.physics.addFixed(
        RAPIER.ColliderDesc.heightfield(n - 1, n - 1, heights, { x: CHUNK_SIZE, y: 1, z: CHUNK_SIZE }).setTranslation(
          (cx + 0.5) * CHUNK_SIZE,
          0,
          (cz + 0.5) * CHUNK_SIZE,
        ),
      ),
    ];
    for (const o of this.world.objectsIn(cx, cz)) {
      const desc = objectCollider(o);
      if (desc) list.push(this.physics.addFixed(desc));
    }
    return list;
  }
}

function objectCollider(o: PlacedObject): RAPIER.ColliderDesc | null {
  const shape = CATALOG[o.type].collider;
  const s = o.scale;
  const q = { x: 0, y: Math.sin(o.rotation / 2), z: 0, w: Math.cos(o.rotation / 2) };
  switch (shape.kind) {
    case 'none':
      return null;
    case 'cylinder':
      return RAPIER.ColliderDesc.cylinder((shape.height * s) / 2, shape.radius * s).setTranslation(o.x, o.y + (shape.height * s) / 2, o.z);
    case 'ball':
      return RAPIER.ColliderDesc.ball(shape.radius * s).setTranslation(o.x, o.y + shape.radius * s * 0.5, o.z);
    case 'box': {
      const [w, h, d] = shape.size;
      return RAPIER.ColliderDesc.cuboid((w * s) / 2, (h * s) / 2, (d * s) / 2)
        .setTranslation(o.x, o.y + (shape.offsetY ?? h / 2) * s, o.z)
        .setRotation(q);
    }
  }
}
