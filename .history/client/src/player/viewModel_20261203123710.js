/**
 * First-person weapon view model.
 *
 * The gun lives in its own scene rendered on top of the world (with a cleared
 * depth buffer), which is the standard trick that stops it clipping through
 * walls when you stand close to them.
 */

import * as THREE from 'three';

const RIFLE_REST = new THREE.Vector3(0.22, -0.2, -0.46);
const SHOTGUN_REST = new THREE.Vector3(0.24, -0.22, -0.44);

export class ViewModel {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.01, 6);

    this.scene.add(new THREE.HemisphereLight(0xa9d8ff, 0x16202a, 1.5));

    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(0.6, 1, 1);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x2ee6d6, 1.4);
    rim.position.set(-1, 0.4, -0.8);
    this.scene.add(rim);

    this.rig = new THREE.Group();
    this.scene.add(this.rig);

    this.rifle = buildRifle();
    this.shotgun = buildShotgun();
    this.rig.add(this.rifle, this.shotgun);

    this.flash = buildMuzzleFlash();
    this.rifle.add(this.flash);
    this.shotgunFlash = buildMuzzleFlash(0xffa62b);
    this.shotgun.add(this.shotgunFlash);

    this.weapon = 'rifle';
    this.setWeapon('rifle');

    this.recoil = 0;
    this.recoilRot = 0;
    this.reloadT = 0;
    this.sway = { x: 0, y: 0 };
    this.bobPhase = 0;
    this.flashTime = 0;
    this.visible = true;
  }

  setWeapon(id) {
    this.weapon = id;
    this.rifle.visible = id === 'rifle';
    this.shotgun.visible = id === 'shotgun';
  }

  setVisible(visible) {
    this.visible = visible;
    this.rig.visible = visible;
  }

  /** Kick the model and light the muzzle. */
  fire() {
    this.recoil = Math.min(0.16, this.recoil + (this.weapon === 'shotgun' ? 0.15 : 0.055));
    this.recoilRot = Math.min(0.4, this.recoilRot + (this.weapon === 'shotgun' ? 0.32 : 0.09));
    this.flashTime = this.weapon === 'shotgun' ? 0.07 : 0.045;
  }

  /**
   * @param {number} dt
   * @param {{speed: number, lookX: number, lookY: number, crouching: boolean, reloading: boolean, reloadProgress: number}} state
   */
  update(dt, state) {
    const damping = Math.min(1, dt * 10);

    // weapon sway follows the look delta, one step behind
    const targetSwayX = THREE.MathUtils.clamp(-state.lookX * 9, -0.06, 0.06);
    const targetSwayY = THREE.MathUtils.clamp(state.lookY * 9, -0.05, 0.05);
    this.sway.x += (targetSwayX - this.sway.x) * damping;
    this.sway.y += (targetSwayY - this.sway.y) * damping;

    // bob from locomotion
    const speedRatio = Math.min(1, state.speed / 9.2);
    this.bobPhase += dt * (5 + speedRatio * 8);
    const bobX = Math.cos(this.bobPhase) * 0.014 * speedRatio;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * 0.012 * speedRatio;

    // recoil decay
    this.recoil *= Math.max(0, 1 - dt * 11);
    this.recoilRot *= Math.max(0, 1 - dt * 9);

    if (this.flashTime > 0) {
      this.flashTime -= dt;
      const on = this.flashTime > 0;
      this.flash.visible = on && this.weapon === 'rifle';
      this.shotgunFlash.visible = on && this.weapon === 'shotgun';
    } else {
      this.flash.visible = false;
      this.shotgunFlash.visible = false;
    }

    // reload dips the gun out of frame
    const reloadTarget = state.reloading ? 1 : 0;
    this.reloadT += (reloadTarget - this.reloadT) * Math.min(1, dt * 8);

    const rest = this.weapon === 'shotgun' ? SHOTGUN_REST : RIFLE_REST;
    const crouchDrop = state.crouching ? -0.02 : 0;

    const model = this.weapon === 'shotgun' ? this.shotgun : this.rifle;
    model.position.set(
      rest.x + this.sway.x + bobX,
      rest.y + this.sway.y + bobY + crouchDrop - this.reloadT * 0.13,
      rest.z + this.recoil
    );
    model.rotation.set(
      -this.recoilRot + this.reloadT * 0.55,
      this.sway.x * 2.4 + this.reloadT * 0.22,
      this.sway.x * 1.6 + this.reloadT * 0.3
    );
  }

  /** Called on resize so the view model keeps the right aspect ratio. */
  setAspect(aspect) {
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
  }

  render(renderer, worldCamera) {
    if (!this.visible) return;
    this.setAspect(worldCamera.aspect);
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }
}

/* --------------------------------------------------------------- models */

const GUNMETAL = 0x232b33;
const GUNMETAL_DARK = 0x161c22;
const POLYMER = 0x2c3841;

function gunMaterial(color) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.46, metalness: 0.72 });
}

function accentMaterial(color) {
  return new THREE.MeshStandardMaterial({
    color: 0x0d1419,
    emissive: new THREE.Color(color),
    emissiveIntensity: 2.6,
    roughness: 0.3,
    toneMapped: false,
  });
}

function box(w, h, d, mat, x, y, z, parent) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function cylinder(radius, length, mat, x, y, z, parent, axis = 'z') {
  const geo = new THREE.CylinderGeometry(radius, radius, length, 10);
  const mesh = new THREE.Mesh(geo, mat);
  if (axis === 'z') mesh.rotation.x = Math.PI / 2;
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}

function buildRifle() {
  const group = new THREE.Group();
  const metal = gunMaterial(GUNMETAL);
  const dark = gunMaterial(GUNMETAL_DARK);
  const polymer = gunMaterial(POLYMER);
  const glow = accentMaterial(0x2ee6d6);

  box(0.07, 0.1, 0.34, metal, 0, 0, -0.02, group); // receiver
  box(0.05, 0.05, 0.3, dark, 0, 0.035, -0.24, group); // upper rail
  cylinder(0.019, 0.42, dark, 0, 0.012, -0.35, group); // barrel
  cylinder(0.03, 0.1, metal, 0, 0.012, -0.54, group); // muzzle brake
  box(0.055, 0.085, 0.16, polymer, 0, -0.045, -0.16, group); // handguard
  box(0.05, 0.16, 0.07, polymer, 0, -0.12, 0.02, group); // magazine
  box(0.045, 0.11, 0.05, dark, 0, -0.1, 0.13, group); // grip
  box(0.06, 0.08, 0.16, polymer, 0, -0.01, 0.24, group); // stock
  box(0.065, 0.02, 0.2, glow, 0, 0.062, -0.16, group); // accent strip
  box(0.02, 0.03, 0.03, glow, 0.038, 0.03, -0.3, group); // side dot
  box(0.045, 0.03, 0.03, dark, 0, 0.075, -0.02, group); // rear sight
  box(0.028, 0.045, 0.022, dark, 0, 0.08, -0.44, group); // front sight

  return group;
}

function buildShotgun() {
  const group = new THREE.Group();
  const metal = gunMaterial(0x1d242b);
  const dark = gunMaterial(GUNMETAL_DARK);
  const wood = gunMaterial(0x4a3626);
  const glow = accentMaterial(0xffa62b);

  box(0.095, 0.12, 0.3, metal, 0, 0, -0.02, group); // receiver
  cylinder(0.036, 0.52, dark, 0, 0.028, -0.34, group); // heavy barrel
  cylinder(0.026, 0.44, dark, 0, -0.022, -0.32, group); // tube magazine
  box(0.088, 0.075, 0.14, wood, 0, -0.01, -0.26, group); // pump
  box(0.075, 0.12, 0.2, wood, 0, -0.02, 0.22, group); // stock
  box(0.05, 0.1, 0.05, dark, 0, -0.09, 0.1, group); // grip
  box(0.1, 0.018, 0.16, glow, 0, 0.062, -0.06, group); // accent
  cylinder(0.042, 0.05, metal, 0, 0.028, -0.6, group); // choke

  return group;
}

function buildMuzzleFlash(color = 0x9ff4ff) {
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
  });
  const group = new THREE.Group();

  // star-shaped cross made out of two quads
  const quad = new THREE.PlaneGeometry(0.3, 0.3);
  const a = new THREE.Mesh(quad, material);
  group.add(a);

  const b = new THREE.Mesh(quad, material);
  b.rotation.z = Math.PI / 2;
  group.add(b);

  const c = new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.1), material);
  group.add(c);

  group.position.set(0, 0.012, -0.62);
  group.visible = false;
  return group;
}
