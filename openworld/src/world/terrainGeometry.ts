import * as THREE from 'three';
import type { TerrainTile } from '../worldgen/WorldGenerator.ts';

/** 三角形のつなぎ方は格子の大きさだけで決まるので、同じ大きさのタイルで共有する */
const indices = new Map<number, THREE.BufferAttribute>();

function gridIndex(verts: number): THREE.BufferAttribute {
  let attr = indices.get(verts);
  if (!attr) {
    const idx = new Uint16Array((verts - 1) * (verts - 1) * 6);
    let t = 0;
    for (let z = 0; z < verts - 1; z++) {
      for (let x = 0; x < verts - 1; x++) {
        const a = z * verts + x;
        const c = a + verts;
        idx.set([a, c, a + 1, a + 1, c, c + 1], t);
        t += 6;
      }
    }
    indices.set(verts, (attr = new THREE.BufferAttribute(idx, 1)));
  }
  return attr;
}

/** 地形のタイルからメッシュの形を作る。座標はタイルの角からの相対（原点から遠くても精度が落ちない） */
export function buildTerrainGeometry(tile: TerrainTile): THREE.BufferGeometry {
  const { verts, step, heights } = tile;
  const pos = new Float32Array(verts * verts * 3);
  for (let z = 0, k = 0; z < verts; z++) {
    for (let x = 0; x < verts; x++, k++) {
      pos[k * 3] = x * step;
      pos[k * 3 + 1] = heights[k];
      pos[k * 3 + 2] = z * step;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(tile.normals, 3));
  geo.setAttribute('splatA', new THREE.BufferAttribute(tile.splatA, 4));
  geo.setAttribute('splatB', new THREE.BufferAttribute(tile.splatB, 4));
  geo.setAttribute('tint', new THREE.BufferAttribute(tile.tint, 3));
  geo.setIndex(gridIndex(verts));
  geo.computeBoundingSphere();
  return geo;
}
