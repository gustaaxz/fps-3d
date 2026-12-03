/**
 * Builds the playable arena from the shared box list, so the geometry the
 * player collides with is exactly the geometry the server raycasts against.
 */

import * as THREE from 'three';
import { STATIC_BOXES, SPAWN_POINTS, ARENA } from '../../../shared/arena.js';
import {
  floorTexture,
  wallTexture,
  deckTexture,
  metalTexture,
  crateTexture,
  concreteTexture,
  softDotTexture,
} from './textures.js';

/**
 * @param {THREE.Scene} scene
 * @param {Array<{p:number[],s:number[],m:string}>} [boxes]
 */
export function buildArena(scene, boxes = STATIC_BOXES) {
  const group = new THREE.Group();
  group.name = 'arena';

  const materials = createMaterials();
  /** @type {Array<{min:number[],max:number[]}>} */
  const colliders = [];

  for (const box of boxes) {
    const [x, y, z] = box.p;
    const [w, h, d] = box.s;
    const material = materials[box.m] ?? materials.concrete;

    const geometry = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = box.m !== 'floor' && box.m !== 'neon';
    mesh.receiveShadow = true;
    mesh.userData.surface = box.m;
    group.add(mesh);

    colliders.push({
      min: [x - w / 2, y - h / 2, z - d / 2],
      max: [x + w / 2, y + h / 2, z + d / 2],
    });
  }

  group.add(buildSpawnPads());
  group.add(buildDust());
  group.add(buildCeilingRig());

  scene.add(group);
  return { group, colliders };
}

function createMaterials() {
  const floor = new THREE.MeshStandardMaterial({
    map: floorTexture(),
    color: 0x9aa8b4,
    roughness: 0.94,
    metalness: 0.06,
  });

  const wall = new THREE.MeshStandardMaterial({
    map: wallTexture(),
    color: 0x9fb3c2,
    roughness: 0.7,
    metalness: 0.38,
  });

  const deck = new THREE.MeshStandardMaterial({
    map: deckTexture(),
    color: 0xa8bccb,
    roughness: 0.62,
    metalness: 0.44,
  });

  const metal = new THREE.MeshStandardMaterial({
    map: metalTexture(),
    color: 0x93a6b5,
    roughness: 0.55,
    metalness: 0.6,
  });

  const crate = new THREE.MeshStandardMaterial({
    map: crateTexture(),
    color: 0xc7a878,
    roughness: 0.78,
    metalness: 0.24,
  });

  const concrete = new THREE.MeshStandardMaterial({
    map: concreteTexture(),
    color: 0xa9b4bd,
    roughness: 0.9,
    metalness: 0.1,
  });

  const neon = new THREE.MeshStandardMaterial({
    color: 0x0d4a47,
    emissive: new THREE.Color(0x2ee6d6),
    emissiveIntensity: 4.2,
    roughness: 0.35,
    metalness: 0,
    toneMapped: false,
  });

  return { floor, wall, deck, stair: deck, metal, crate, concrete, neon };
}

/** Glowing landing rings so spawn points read instantly. */
function buildSpawnPads() {
  const group = new THREE.Group();
  const ringGeo = new THREE.RingGeometry(0.62, 0.82, 32);
  const coreGeo = new THREE.CircleGeometry(0.58, 24);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0x2ee6d6,
    transparent: true,
    opacity: 0.5,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  const coreMat = new THREE.MeshBasicMaterial({
    color: 0x0f4d4a,
    transparent: true,
    opacity: 0.35,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });

  for (const [x, y, z] of SPAWN_POINTS) {
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(x, y + 0.02, z);
    group.add(ring);

    const core = new THREE.Mesh(coreGeo, coreMat);
    core.rotation.x = -Math.PI / 2;
    core.position.set(x, y + 0.015, z);
    group.add(core);
  }

  group.name = 'spawn-pads';
  return group;
}

/** Slow drifting motes — cheap atmosphere that also sells the scale. */
function buildDust() {
  const count = 520;
  const positions = new Float32Array(count * 3);
  const extent = ARENA.halfExtent - 2;

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() * 2 - 1) * extent;
    positions[i * 3 + 1] = Math.random() * 7 + 0.2;
    positions[i * 3 + 2] = (Math.random() * 2 - 1) * extent;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const material = new THREE.PointsMaterial({
    map: softDotTexture(),
    color: 0x9fe8ff,
    size: 0.09,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'dust';
  points.frustumCulled = false;
  return points;
}

/** Overhead light strips: geometry only, the lights themselves live in renderer. */
function buildCeilingRig() {
  const group = new THREE.Group();
  const barGeo = new THREE.BoxGeometry(9, 0.16, 0.5);
  const barMat = new THREE.MeshStandardMaterial({
    color: 0x0b1a1e,
    emissive: new THREE.Color(0x8fe9ff),
    emissiveIntensity: 2.4,
    roughness: 0.4,
    toneMapped: false,
  });

  const placements = [
    [0, 7.4, -12, 0],
    [0, 7.4, 12, 0],
    [-12, 7.4, 0, Math.PI / 2],
    [12, 7.4, 0, Math.PI / 2],
  ];

  for (const [x, y, z, rot] of placements) {
    const bar = new THREE.Mesh(barGeo, barMat);
    bar.position.set(x, y, z);
    bar.rotation.y = rot;
    group.add(bar);
  }

  group.name = 'ceiling-rig';
  return group;
}

/** Animated dust drift; call once per frame. */
export function updateArenaEffects(group, elapsed) {
  const dust = group.getObjectByName('dust');
  if (dust) {
    dust.rotation.y = elapsed * 0.008;
    dust.position.y = Math.sin(elapsed * 0.18) * 0.25;
  }
}
