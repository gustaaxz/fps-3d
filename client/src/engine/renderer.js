/**
 * Renderer bootstrap: WebGL context, camera, sky dome, fog and arena lighting.
 * Kept deliberately framework-free so the rest of the client just asks for
 * `{ renderer, scene, camera }` and draws.
 */

import * as THREE from 'three';
import { ARENA } from '../../../shared/arena.js';

const FOV = 88;
const NEAR = 0.06;
const FAR = 260;

export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    stencil: false,
  });

  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(ARENA.fogColor, 34, 96);

  const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, NEAR, FAR);
  camera.rotation.order = 'YXZ';

  scene.add(buildSky());
  addLighting(scene);

  return { renderer, scene, camera };
}

/** Large inverted sphere with a vertical gradient — cheap and offline-safe. */
function buildSky() {
  const geometry = new THREE.SphereGeometry(150, 32, 16);
  const material = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(ARENA.skyTop) },
      bottomColor: { value: new THREE.Color(ARENA.skyBottom) },
      horizon: { value: new THREE.Color(0x2ee6d6) },
      offset: { value: 12.0 },
      exponent: { value: 0.72 },
    },
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldPos = worldPos.xyz;
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 bottomColor;
      uniform vec3 horizon;
      uniform float offset;
      uniform float exponent;
      varying vec3 vWorldPos;

      void main() {
        float h = normalize(vWorldPos + vec3(0.0, offset, 0.0)).y;
        float t = pow(max(h, 0.0), exponent);
        vec3 col = mix(bottomColor, topColor, t);
        // thin neon haze right at the horizon line
        float band = smoothstep(0.22, 0.0, abs(h + 0.02));
        col += horizon * band * 0.16;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });

  const sky = new THREE.Mesh(geometry, material);
  sky.frustumCulled = false;
  sky.renderOrder = -1;
  return sky;
}

function addLighting(scene) {
  const hemi = new THREE.HemisphereLight(0x8fd8ff, 0x0a1218, 0.62);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xdfefff, 1.55);
  key.position.set(16, 30, 12);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 90;
  key.shadow.camera.left = -32;
  key.shadow.camera.right = 32;
  key.shadow.camera.top = 32;
  key.shadow.camera.bottom = -32;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.022;
  scene.add(key);

  const fill = new THREE.DirectionalLight(0x3355ff, 0.32);
  fill.position.set(-20, 12, -18);
  scene.add(fill);

  // Neon pools of light: cyan on one side, amber on the other.
  const cyan = new THREE.PointLight(0x2ee6d6, 26, 26, 2);
  cyan.position.set(-17, 3.4, 2);
  scene.add(cyan);

  const amber = new THREE.PointLight(0xffa62b, 26, 26, 2);
  amber.position.set(17, 3.4, -2);
  scene.add(amber);

  const centre = new THREE.PointLight(0x9fe8ff, 18, 22, 2);
  centre.position.set(0, 5.5, 0);
  scene.add(centre);

  return { hemi, key, fill };
}

/** Resizes the viewport; returns true when a change was applied. */
export function resize(renderer, camera) {
  const width = window.innerWidth;
  const height = window.innerHeight;
  const size = renderer.getSize(new THREE.Vector2());
  if (size.x === width && size.y === height) return false;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  return true;
}
