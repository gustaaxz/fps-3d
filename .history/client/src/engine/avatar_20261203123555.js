/**
 * Remote player avatar: a stylised armoured operative built from primitives,
 * with a floating nameplate, walk cycle and smooth snapshot interpolation.
 */

import * as THREE from 'three';
import { PLAYER, PLAYER_COLORS } from '../../../shared/config.js';

const INTERP_RATE = 16;

export class PlayerAvatar {
  /**
   * @param {THREE.Scene} scene
   * @param {{id: string, name: string, colorIndex: number}} profile
   */
  constructor(scene, profile) {
    this.id = profile.id;
    this.name = profile.name;
    this.colorIndex = profile.colorIndex;
    this.palette = PLAYER_COLORS[profile.colorIndex % PLAYER_COLORS.length];

    this.targetPos = [0, 0, 0];
    this.currentPos = [0, 0, 0];
    this.targetYaw = 0;
    this.currentYaw = 0;
    this.targetPitch = 0;
    this.currentPitch = 0;
    this.crouch = false;
    this.alive = true;
    this.health = PLAYER.maxHealth;
    this.walkPhase = 0;
    this.initialised = false;
    this.flashUntil = 0;

    this.root = new THREE.Group();
    this.root.name = `avatar-${profile.id}`;

    this.body = new THREE.Group();
    this.root.add(this.body);

    this.materials = [];
    this.buildModel();
    this.buildNameplate();
    this.buildMuzzlePoint();

    scene.add(this.root);
  }

  /* ----------------------------------------------------------------- build */

  buildModel() {
    const bodyMat = new THREE.MeshStandardMaterial({
      color: this.palette.body,
      roughness: 0.62,
      metalness: 0.28,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x1b232b,
      roughness: 0.72,
      metalness: 0.35,
    });
    const trimMat = new THREE.MeshStandardMaterial({
      color: 0x10171d,
      emissive: new THREE.Color(this.palette.trim),
      emissiveIntensity: 2.1,
      roughness: 0.3,
      toneMapped: false,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x08131a,
      emissive: new THREE.Color(0x9ff4ff),
      emissiveIntensity: 2.6,
      roughness: 0.14,
      metalness: 0.7,
      toneMapped: false,
    });

    this.materials.push(bodyMat, darkMat, trimMat, visorMat);
    this.hitMaterials = [bodyMat, darkMat, trimMat];

    const add = (geo, mat, x, y, z, parent = this.body) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    };

    // hips + torso
    this.hips = new THREE.Group();
    this.hips.position.y = 0.92;
    this.body.add(this.hips);

    add(new THREE.BoxGeometry(0.46, 0.2, 0.28), darkMat, 0, 0, 0, this.hips);

    this.torso = new THREE.Group();
    this.torso.position.y = 0.16;
    this.hips.add(this.torso);

    add(new THREE.BoxGeometry(0.56, 0.56, 0.32), bodyMat, 0, 0.26, 0, this.torso);
    // chest plate highlight
    add(new THREE.BoxGeometry(0.3, 0.12, 0.04), trimMat, 0, 0.34, 0.17, this.torso);
    // shoulder pads
    add(new THREE.BoxGeometry(0.18, 0.16, 0.26), darkMat, -0.34, 0.46, 0, this.torso);
    add(new THREE.BoxGeometry(0.18, 0.16, 0.26), darkMat, 0.34, 0.46, 0, this.torso);
    // backpack
    add(new THREE.BoxGeometry(0.34, 0.34, 0.16), darkMat, 0, 0.26, -0.22, this.torso);
    add(new THREE.BoxGeometry(0.1, 0.1, 0.03), trimMat, 0, 0.26, -0.31, this.torso);

    // head
    this.head = new THREE.Group();
    this.head.position.y = 0.62;
    this.torso.add(this.head);
    add(new THREE.BoxGeometry(0.3, 0.3, 0.3), bodyMat, 0, 0.14, 0, this.head);
    add(new THREE.BoxGeometry(0.26, 0.09, 0.03), visorMat, 0, 0.16, 0.16, this.head);
    add(new THREE.BoxGeometry(0.34, 0.06, 0.34), darkMat, 0, 0.02, 0, this.head);

    // arms (pivot at shoulders so they swing)
    this.leftArm = new THREE.Group();
    this.leftArm.position.set(-0.34, 0.44, 0);
    this.torso.add(this.leftArm);
    add(new THREE.BoxGeometry(0.15, 0.44, 0.16), bodyMat, 0, -0.2, 0, this.leftArm);
    add(new THREE.BoxGeometry(0.16, 0.14, 0.18), darkMat, 0, -0.42, 0.02, this.leftArm);

    this.rightArm = new THREE.Group();
    this.rightArm.position.set(0.34, 0.44, 0);
    this.torso.add(this.rightArm);
    add(new THREE.BoxGeometry(0.15, 0.44, 0.16), bodyMat, 0, -0.2, 0, this.rightArm);
    add(new THREE.BoxGeometry(0.16, 0.14, 0.18), darkMat, 0, -0.42, 0.02, this.rightArm);

    // legs
    this.leftLeg = new THREE.Group();
    this.leftLeg.position.set(-0.14, 0.9, 0);
    this.body.add(this.leftLeg);
    add(new THREE.BoxGeometry(0.19, 0.5, 0.2), darkMat, 0, -0.28, 0, this.leftLeg);
    add(new THREE.BoxGeometry(0.2, 0.3, 0.22), bodyMat, 0, -0.68, 0.01, this.leftLeg);
    add(new THREE.BoxGeometry(0.22, 0.09, 0.3), darkMat, 0, -0.85, 0.03, this.leftLeg);

    this.rightLeg = new THREE.Group();
    this.rightLeg.position.set(0.14, 0.9, 0);
    this.body.add(this.rightLeg);
    add(new THREE.BoxGeometry(0.19, 0.5, 0.2), darkMat, 0, -0.28, 0, this.rightLeg);
    add(new THREE.BoxGeometry(0.2, 0.3, 0.22), bodyMat, 0, -0.68, 0.01, this.rightLeg);
    add(new THREE.BoxGeometry(0.22, 0.09, 0.3), darkMat, 0, -0.85, 0.03, this.rightLeg);

    // held rifle
    const gun = new THREE.Group();
    gun.position.set(0.02, -0.44, 0.18);
    this.rightArm.add(gun);
    add(new THREE.BoxGeometry(0.1, 0.12, 0.62), darkMat, 0, 0, 0.12, gun);
    add(new THREE.BoxGeometry(0.06, 0.06, 0.26), darkMat, 0, 0.02, -0.22, gun);
    add(new THREE.BoxGeometry(0.08, 0.16, 0.1), bodyMat, 0, -0.12, -0.04, gun);
    add(new THREE.BoxGeometry(0.04, 0.04, 0.2), trimMat, 0, 0.08, 0.1, gun);
  }

  buildNameplate() {
    this.nameCanvas = document.createElement('canvas');
    this.nameCanvas.width = 256;
    this.nameCanvas.height = 64;
    this.nameTexture = new THREE.CanvasTexture(this.nameCanvas);
    this.nameTexture.colorSpace = THREE.SRGBColorSpace;

    const mat = new THREE.SpriteMaterial({
      map: this.nameTexture,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.nameplate = new THREE.Sprite(mat);
    this.nameplate.scale.set(1.5, 0.375, 1);
    this.nameplate.position.y = 2.16;
    this.nameplate.renderOrder = 5;
    this.root.add(this.nameplate);

    this.drawNameplate();
  }

  drawNameplate() {
    const ctx = this.nameCanvas.getContext('2d');
    const w = this.nameCanvas.width;
    const h = this.nameCanvas.height;
    ctx.clearRect(0, 0, w, h);

    const rgb = `#${this.palette.body.toString(16).padStart(6, '0')}`;

    ctx.font = 'bold 27px "Bahnschrift", "Arial Narrow", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fillRect(10, 6, w - 20, 32);
    ctx.fillStyle = rgb;
    ctx.fillRect(10, 6, 3, 32);

    ctx.fillStyle = '#eaf5fa';
    ctx.fillText(this.name.toUpperCase(), w / 2, 23);

    // health bar
    const ratio = Math.max(0, Math.min(1, this.health / PLAYER.maxHealth));
    ctx.fillStyle = 'rgba(0,0,0,0.62)';
    ctx.fillRect(10, 42, w - 20, 8);
    ctx.fillStyle = ratio > 0.5 ? '#2ee6d6' : ratio > 0.25 ? '#ffa62b' : '#ff3b5c';
    ctx.fillRect(10, 42, (w - 20) * ratio, 8);

    this.nameTexture.needsUpdate = true;
  }

  buildMuzzlePoint() {
    this.muzzle = new THREE.Object3D();
    this.muzzle.position.set(0, 0.02, 0.46);
    this.rightArm.children[this.rightArm.children.length - 1].add(this.muzzle);
  }

  /* ----------------------------------------------------------- snapshot io */

  applySnapshot(x, y, z, yaw, pitch, crouch, health, alive, weapon) {
    this.targetPos = [x, y, z];
    this.targetYaw = yaw;
    this.targetPitch = pitch;
    this.crouch = Boolean(crouch);
    this.weapon = weapon;

    if (!this.initialised) {
      this.currentPos = [x, y, z];
      this.currentYaw = yaw;
      this.currentPitch = pitch;
      this.initialised = true;
      this.root.position.set(x, y, z);
      this.root.rotation.y = yaw;
    }

    if (alive && !this.alive) this.setAlive(true);
    if (!alive && this.alive) this.setAlive(false);

    const rounded = Math.round(health);
    if (rounded !== this.health) {
      this.health = rounded;
      this.drawNameplate();
    }
  }

  setAlive(alive) {
    this.alive = alive;
    this.body.visible = alive;
    this.nameplate.visible = alive;
    if (alive) this.health = PLAYER.maxHealth;
  }

  /** Short white flash when this player takes damage. */
  flash() {
    this.flashUntil = performance.now() + 110;
    for (const mat of this.hitMaterials) {
      mat.emissive = mat.emissive ?? new THREE.Color();
      mat.emissiveIntensity = 1.1;
    }
  }

  /* ---------------------------------------------------------------- update */

  update(dt) {
    if (!this.initialised) return;

    const k = 1 - Math.exp(-INTERP_RATE * dt);
    this.currentPos[0] += (this.targetPos[0] - this.currentPos[0]) * k;
    this.currentPos[1] += (this.targetPos[1] - this.currentPos[1]) * k;
    this.currentPos[2] += (this.targetPos[2] - this.currentPos[2]) * k;

    let dYaw = this.targetYaw - this.currentYaw;
    while (dYaw > Math.PI) dYaw -= Math.PI * 2;
    while (dYaw < -Math.PI) dYaw += Math.PI * 2;
    this.currentYaw += dYaw * k;
    this.currentPitch += (this.targetPitch - this.currentPitch) * k;

    this.root.position.set(this.currentPos[0], this.currentPos[1], this.currentPos[2]);
    this.root.rotation.y = this.currentYaw;

    // Walk cycle from actual interpolation speed.
    const speed = Math.hypot(
      this.targetPos[0] - this.currentPos[0],
      this.targetPos[2] - this.currentPos[2]
    );
    const moving = speed > 0.004 && this.alive;
    this.walkPhase += dt * (moving ? 11 : 2.4);
    const swing = moving ? Math.sin(this.walkPhase) * 0.72 : Math.sin(this.walkPhase) * 0.03;

    this.leftLeg.rotation.x = swing;
    this.rightLeg.rotation.x = -swing;
    this.leftArm.rotation.x = -swing * 0.6;
    this.rightArm.rotation.x = -Math.PI / 2 + this.currentPitch * 0.85 + swing * 0.12;

    // body lean + crouch
    const crouchOffset = this.crouch ? -0.34 : 0;
    this.hips.position.y += (0.92 + crouchOffset - this.hips.position.y) * Math.min(1, dt * 12);
    this.torso.rotation.x = moving ? -0.06 : 0;
    this.head.rotation.x = -this.currentPitch * 0.35;

    if (this.flashUntil && performance.now() > this.flashUntil) {
      this.flashUntil = 0;
      for (const mat of this.hitMaterials) mat.emissiveIntensity = 0;
    }

    this.body.position.y = moving ? Math.abs(Math.sin(this.walkPhase)) * 0.045 : 0;
  }

  /** World-space muzzle position, for tracers fired by this player. */
  muzzleWorldPosition(out = new THREE.Vector3()) {
    return this.muzzle.getWorldPosition(out);
  }

  dispose(scene) {
    scene.remove(this.root);
    this.root.traverse((child) => {
      if (child.geometry) child.geometry.dispose();
    });
    for (const mat of this.materials) mat.dispose();
    this.nameTexture.dispose();
    this.nameplate.material.dispose();
  }
}
