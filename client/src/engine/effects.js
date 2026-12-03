/**
 * Combat visual effects: bullet tracers, impact sparks and a muzzle light.
 * Everything is pooled so a firefight never allocates during play.
 */

import * as THREE from 'three';
import { softDotTexture } from './textures.js';

const MAX_TRACERS = 64;
const MAX_PARTICLES = 420;
const TRACER_LIFE = 0.085;

export class Effects {
  /** @param {THREE.Scene} scene */
  constructor(scene) {
    this.scene = scene;
    this.tracers = [];
    this.tracerCursor = 0;

    const tracerGeo = new THREE.BoxGeometry(1, 1, 1);
    for (let i = 0; i < MAX_TRACERS; i++) {
      const material = new THREE.MeshBasicMaterial({
        color: 0xbdf7ff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(tracerGeo, material);
      mesh.visible = false;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.tracers.push({ mesh, life: 0, maxLife: TRACER_LIFE });
    }

    this.particlePositions = new Float32Array(MAX_PARTICLES * 3);
    this.particleColors = new Float32Array(MAX_PARTICLES * 3);
    this.particleVelocities = new Float32Array(MAX_PARTICLES * 3);
    this.particleLife = new Float32Array(MAX_PARTICLES);
    this.particleMaxLife = new Float32Array(MAX_PARTICLES);
    this.particleCursor = 0;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particlePositions[i * 3 + 1] = -999;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.particlePositions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.particleColors, 3));

    const mat = new THREE.PointsMaterial({
      map: softDotTexture(),
      size: 0.13,
      transparent: true,
      opacity: 0.95,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      sizeAttenuation: true,
      toneMapped: false,
    });

    this.particles = new THREE.Points(geo, mat);
    this.particles.frustumCulled = false;
    scene.add(this.particles);

    this.muzzleLight = new THREE.PointLight(0xbfefff, 0, 9, 2);
    this.muzzleLight.visible = false;
    scene.add(this.muzzleLight);
    this.muzzleLightTime = 0;

    this._v1 = new THREE.Vector3();
    this._v2 = new THREE.Vector3();
    this._dir = new THREE.Vector3();
  }

  /**
   * Draws a bullet trail between two world points.
   * @param {number[]} from
   * @param {number[]} to
   * @param {number} [color]
   */
  tracer(from, to, color = 0xbdf7ff, thickness = 0.016) {
    this._v1.set(from[0], from[1], from[2]);
    this._v2.set(to[0], to[1], to[2]);
    const length = this._v1.distanceTo(this._v2);
    if (length < 0.01) return;

    const slot = this.tracers[this.tracerCursor];
    this.tracerCursor = (this.tracerCursor + 1) % MAX_TRACERS;

    slot.mesh.visible = true;
    slot.mesh.material.color.setHex(color);
    slot.mesh.material.opacity = 0.95;
    slot.mesh.scale.set(thickness, thickness, length);
    slot.mesh.position.copy(this._v1).add(this._v2).multiplyScalar(0.5);
    slot.mesh.lookAt(this._v2);
    slot.life = TRACER_LIFE;
  }

  /** Sparks + a brief flash where a bullet lands. */
  impact(point, normal = [0, 1, 0], color = 0x9fe8ff, amount = 5) {
    for (let i = 0; i < amount; i++) {
      const index = this.particleCursor;
      this.particleCursor = (this.particleCursor + 1) % MAX_PARTICLES;

      const spread = 2.6;
      const vx = normal[0] + (Math.random() - 0.5) * spread;
      const vy = normal[1] + (Math.random() - 0.2) * spread;
      const vz = normal[2] + (Math.random() - 0.5) * spread;

      this.particlePositions[index * 3] = point[0];
      this.particlePositions[index * 3 + 1] = point[1];
      this.particlePositions[index * 3 + 2] = point[2];

      const speed = 1.6 + Math.random() * 3.4;
      this.particleVelocities[index * 3] = vx * speed;
      this.particleVelocities[index * 3 + 1] = vy * speed;
      this.particleVelocities[index * 3 + 2] = vz * speed;

      const c = new THREE.Color(color);
      this.particleColors[index * 3] = c.r;
      this.particleColors[index * 3 + 1] = c.g;
      this.particleColors[index * 3 + 2] = c.b;

      const life = 0.22 + Math.random() * 0.3;
      this.particleLife[index] = life;
      this.particleMaxLife[index] = life;
    }
    this.particles.geometry.attributes.position.needsUpdate = true;
    this.particles.geometry.attributes.color.needsUpdate = true;
  }

  /** One short flash illuminating the world from the muzzle. */
  muzzleFlash(position) {
    this.muzzleLight.position.set(position[0], position[1], position[2]);
    this.muzzleLight.intensity = 26;
    this.muzzleLight.visible = true;
    this.muzzleLightTime = 0.055;
  }

  update(dt) {
    // tracers fade out quickly
    for (const slot of this.tracers) {
      if (slot.life <= 0) continue;
      slot.life -= dt;
      if (slot.life <= 0) {
        slot.mesh.visible = false;
        continue;
      }
      slot.mesh.material.opacity = Math.max(0, slot.life / slot.maxLife) * 0.95;
    }

    // particles
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (this.particleLife[i] <= 0) continue;
      this.particleLife[i] -= dt;
      dirty = true;

      if (this.particleLife[i] <= 0) {
        this.particlePositions[i * 3 + 1] = -999;
        continue;
      }

      this.particleVelocities[i * 3 + 1] -= 12 * dt;
      this.particlePositions[i * 3] += this.particleVelocities[i * 3] * dt;
      this.particlePositions[i * 3 + 1] += this.particleVelocities[i * 3 + 1] * dt;
      this.particlePositions[i * 3 + 2] += this.particleVelocities[i * 3 + 2] * dt;

      const fade = this.particleLife[i] / this.particleMaxLife[i];
      this.particleColors[i * 3] *= 0.985 + fade * 0.014;
    }

    if (dirty) {
      this.particles.geometry.attributes.position.needsUpdate = true;
      this.particles.geometry.attributes.color.needsUpdate = true;
    }

    if (this.muzzleLightTime > 0) {
      this.muzzleLightTime -= dt;
      this.muzzleLight.intensity = Math.max(0, this.muzzleLight.intensity - dt * 520);
      if (this.muzzleLightTime <= 0) this.muzzleLight.visible = false;
    }
  }
}
