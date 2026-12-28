import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { SURFACES, type Surface } from '../worldgen/surface.ts';
import { SEA_LEVEL } from '../worldgen/Terrain.ts';
import { CELL_SIZE, CHUNK_SIZE, CHUNK_VERTS } from '../worldgen/WorldGenerator.ts';
import type { World } from './World.ts';

/** 3×3 チャンクの一辺の格子点の数 */
const N = (CHUNK_VERTS - 1) * 3 + 1;

/** 地表ごとの草の密度 (0..1) */
const DENSITY: Partial<Record<Surface, number>> = { grass: 1, forest: 0.45, dirt: 0.12 };

/**
 * プレイヤー周辺の草。草 1 本ごとの位置は GPU で決める:
 * - 各草は 2R 四方の格子内の固定オフセットを持ち、フォーカス点の周囲 R に来るよう周期的に折り返す（ワールドに固定され、動いても滑らない）
 * - 地形の高さテクスチャから接地させ、密度（地表・傾斜・水中から CPU で計算）で間引き、気候の色味を付ける
 * - 半径の縁でフェードアウト、風で揺れる、ごく一部は花
 */
export class Grass {
  private readonly uniforms = {
    uCenter: { value: new THREE.Vector2() },
    uTime: { value: 0 },
  };

  private readonly mesh: THREE.Mesh;
  /** 視点のいるチャンクを中心にした 3×3 チャンクぶんの、高さと「草の色味 + 密度」 */
  private readonly heights = new Float32Array(N * N);
  private readonly ground = new Uint8Array(N * N * 4);
  private readonly heightTex = new THREE.DataTexture(this.heights, N, N, THREE.RedFormat, THREE.FloatType);
  private readonly groundTex = new THREE.DataTexture(this.ground, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  private center = '';
  private version = -1;

  constructor(
    scene: THREE.Scene,
    private readonly world: World,
    count: number = CONFIG.grass.count,
  ) {
    this.groundTex.magFilter = this.groundTex.minFilter = THREE.LinearFilter;
    const { radius } = CONFIG.grass;
    // 草 1 本: 幅 1、高さ 1 の 3 段の細い三角帯（先端で 1 点）。y が 0..1
    const blade = new THREE.BufferGeometry();
    const w = 0.045;
    blade.setAttribute(
      'position',
      new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, -w * 0.8, 0.35, 0, w * 0.8, 0.35, 0, -w * 0.5, 0.7, 0, w * 0.5, 0.7, 0, 0, 1, 0], 3),
    );
    blade.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(21).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    blade.setIndex([0, 1, 2, 1, 3, 2, 2, 3, 4, 3, 5, 4, 4, 5, 6]);
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = blade.index;
    geo.attributes.position = blade.attributes.position;
    geo.attributes.normal = blade.attributes.normal;
    const offsets = new Float32Array(count * 3);
    let seed = 12345;
    const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < count; i++) {
      offsets[i * 3] = rand() * radius * 2;
      offsets[i * 3 + 1] = rand() * radius * 2;
      offsets[i * 3 + 2] = rand();
    }
    geo.setAttribute('aOffset', new THREE.InstancedBufferAttribute(offsets, 3));
    geo.instanceCount = count;

    const mat = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
    const u = this.uniforms;
    mat.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u, {
        uHeight: { value: this.heightTex },
        uGround: { value: this.groundTex },
        uRadius: { value: radius },
        uCell: { value: CELL_SIZE },
        uGridN: { value: N },
      });
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute vec3 aOffset;
uniform highp sampler2D uHeight;
uniform sampler2D uGround;
uniform vec2 uCenter;
uniform float uRadius;
uniform float uTime;
uniform float uCell;
uniform float uGridN;
varying float vTip;
varying float vRnd;
varying vec3 vGrassTint;
float grassGround(vec2 p) {
  vec2 g = clamp(p / uCell, vec2(0.0), vec2(uGridN - 1.001));
  ivec2 i = ivec2(floor(g));
  vec2 f = g - vec2(i);
  float a = texelFetch(uHeight, i, 0).r;
  float b = texelFetch(uHeight, i + ivec2(1, 0), 0).r;
  float c = texelFetch(uHeight, i + ivec2(0, 1), 0).r;
  float d = texelFetch(uHeight, i + ivec2(1, 1), 0).r;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`,
        )
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace(
          '#include <begin_vertex>',
          `float span = 2.0 * uRadius;
// p は 3×3 チャンクの角からの相対座標、wp はワールド座標（格子の折り返しをワールドに固定するため位相を合わせる）
vec2 origin = modelMatrix[3].xz;
vec2 slot = aOffset.xy - mod(origin, span);
vec2 p = slot + span * floor((uCenter - slot) / span + 0.5);
vec2 wp = mod(p + origin, 1000.0);
float rnd = aOffset.z;
vec4 ground = texture(uGround, (p / uCell + 0.5) / uGridN);
float dens = ground.a;
vGrassTint = ground.rgb * 2.0;
float fade = 1.0 - smoothstep(uRadius * 0.55, uRadius, distance(p, uCenter));
float keep = step(rnd, dens);
float hgt = (0.22 + 0.4 * fract(rnd * 7.13)) * keep * fade * (0.55 + 0.45 * dens);
float ang = fract(rnd * 13.7) * 6.2831;
vec3 local = position;
local.y *= hgt;
local.x *= 0.8 + 0.5 * fract(rnd * 3.7);
local = vec3(local.x * cos(ang), local.y, local.x * sin(ang));
vec2 wind = vec2(sin(uTime * 1.4 + wp.x * 0.21 + wp.y * 0.13), cos(uTime * 1.1 + wp.x * 0.17 - wp.y * 0.19)) * 0.22 + vec2(0.16, 0.06);
local.xz += wind * position.y * position.y * hgt;
vec3 transformed = vec3(p.x, grassGround(p), p.y) + local;
vTip = position.y;
vRnd = rnd;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vTip;\nvarying float vRnd;\nvarying vec3 vGrassTint;')
        // 両面描画でも裏面の法線を反転させない（草は上向きの法線で照らす）
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
{
  vec3 base = vec3(0.09, 0.15, 0.04);
  vec3 tip = mix(vec3(0.26, 0.34, 0.11), vec3(0.38, 0.38, 0.15), fract(vRnd * 5.3));
  vec3 col = mix(base, tip, vTip) * (0.8 + 0.4 * fract(vRnd * 17.1)) * vGrassTint;
  float flower = step(0.985, fract(vRnd * 41.7)) * step(0.82, vTip);
  vec3 petal = fract(vRnd * 91.3) < 0.4 ? vec3(0.9, 0.85, 0.3) : fract(vRnd * 91.3) < 0.7 ? vec3(0.85, 0.85, 0.9) : vec3(0.55, 0.35, 0.8);
  diffuseColor.rgb = mix(col, petal, flower);
}`,
        );
    };
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.name = 'grass';
    scene.add(this.mesh);
  }

  /** 周囲 3×3 チャンクの地形をテクスチャに写す。まだ読み込まれていないチャンクには草を生やさない */
  private refill(cx: number, cz: number): void {
    const cells = CHUNK_VERTS - 1;
    this.ground.fill(0);
    for (let dz = 0; dz < 3; dz++) {
      for (let dx = 0; dx < 3; dx++) {
        const tile = this.world.loadedChunk(cx + dx - 1, cz + dz - 1);
        if (!tile) continue;
        for (let iz = 0; iz < CHUNK_VERTS; iz++) {
          for (let ix = 0; ix < CHUNK_VERTS; ix++) {
            const s = iz * CHUNK_VERTS + ix;
            const d = (dz * cells + iz) * N + dx * cells + ix;
            const h = tile.heights[s];
            let density = DENSITY[SURFACES[tile.surface[s]]] ?? 0;
            const ny = tile.normals[s * 3 + 1];
            const slope = Math.sqrt(1 / (ny * ny) - 1);
            density *= 1 - THREE.MathUtils.smoothstep(slope, 0.5, 0.8);
            if (h < SEA_LEVEL + 0.15) density = 0;
            this.heights[d] = h;
            for (let k = 0; k < 3; k++) this.ground[d * 4 + k] = Math.min(255, tile.tint[s * 3 + k] * 127.5);
            this.ground[d * 4 + 3] = density * 255;
          }
        }
      }
    }
    this.heightTex.needsUpdate = true;
    this.groundTex.needsUpdate = true;
  }

  update(dt: number, focus: THREE.Vector3): void {
    this.uniforms.uTime.value += dt;
    const cx = Math.floor(focus.x / CHUNK_SIZE);
    const cz = Math.floor(focus.z / CHUNK_SIZE);
    const center = `${cx},${cz}`;
    if (center !== this.center || this.version !== this.world.version) {
      this.center = center;
      this.version = this.world.version;
      this.refill(cx, cz);
      this.mesh.position.set((cx - 1) * CHUNK_SIZE, 0, (cz - 1) * CHUNK_SIZE);
    }
    this.uniforms.uCenter.value.set(focus.x - this.mesh.position.x, focus.z - this.mesh.position.z);
  }
}
