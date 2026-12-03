/**
 * First-person controller: acceleration-based ground movement, air control,
 * jumping, crouching, camera orientation and head bob. Position is
 * client-authoritative and reported to the server each send tick.
 */

import * as THREE from 'three';
import { PLAYER } from '../../../shared/config.js';
import { CollisionWorld } from './collision.js';

export class PlayerController {
  /**
   * @param {THREE.Camera} camera
   * @param {Array<{min: number[], max: number[]}>} colliders
   */
  constructor(camera, colliders) {
    this.camera = camera;
    this.world = new CollisionWorld(colliders);

    this.pos = [0, 0, 0];
    this.vel = [0, 0, 0];
    this.yaw = 0;
    this.pitch = 0;
    this.grounded = false;
    this.crouching = false;
    this.currentHeight = PLAYER.height;

    this.bobPhase = 0;
    this.bobAmount = 0;
    this.landKick = 0;
    this.viewKick = { pitch: 0, yaw: 0 };
    this.alive = true;

    this._tmp = new THREE.Vector3();
  }

  spawnAt(x, y, z, yaw) {
    this.pos = [x, y, z];
    this.vel = [0, 0, 0];
    this.yaw = yaw;
    this.pitch = 0;
    this.grounded = true;
    this.alive = true;
    this.applyToCamera();
  }

  /** Called when the local player dies; movement freezes until respawn. */
  setAlive(alive) {
    this.alive = alive;
    if (!alive) {
      this.vel = [0, 0, 0];
      this.pitch = Math.min(this.pitch, -0.12);
    }
  }

  /**
   * @param {number} dt seconds
   * @param {{forward:boolean,back:boolean,left:boolean,right:boolean,jump:boolean,sprint:boolean,crouch:boolean}} intent
   * @param {{dx:number,dy:number}} look mouse delta already scaled
   * @param {number} speedMult weapon movement multiplier
   */
  update(dt, intent, look, speedMult = 1) {
    // ---- look ----------------------------------------------------------
    if (this.alive) {
      this.yaw -= look.dx;
      this.pitch -= look.dy;
      const limit = Math.PI / 2 - 0.02;
      if (this.pitch > limit) this.pitch = limit;
      if (this.pitch < -limit) this.pitch = -limit;
    }

    // ---- crouch height --------------------------------------------------
    this.crouching = Boolean(intent.crouch) && this.alive;
    const targetHeight = this.crouching ? PLAYER.crouchHeight : PLAYER.height;
    this.currentHeight += (targetHeight - this.currentHeight) * Math.min(1, dt * 14);

    // ---- desired direction ---------------------------------------------
    let wishX = 0;
    let wishZ = 0;
    if (this.alive) {
      if (intent.forward) wishZ -= 1;
      if (intent.back) wishZ += 1;
      if (intent.left) wishX -= 1;
      if (intent.right) wishX += 1;
    }
    const wishLen = Math.hypot(wishX, wishZ);
    if (wishLen > 0) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }

    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    // forward = (-sin, -cos), right = (cos, -sin)
    const dirX = wishX * cos + wishZ * sin;
    const dirZ = -wishX * sin + wishZ * cos;

    const sprinting = intent.sprint && !this.crouching && wishLen > 0;
    let maxSpeed = this.crouching
      ? PLAYER.crouchSpeed
      : sprinting
        ? PLAYER.sprintSpeed
        : PLAYER.walkSpeed;
    maxSpeed *= speedMult;

    const control = this.grounded ? 1 : PLAYER.airControl;
    const accel = PLAYER.accel * control * dt;

    if (wishLen > 0) {
      this.vel[0] += dirX * accel;
      this.vel[2] += dirZ * accel;
    }

    // ---- friction -------------------------------------------------------
    if (this.grounded && wishLen === 0) {
      const speed = Math.hypot(this.vel[0], this.vel[2]);
      if (speed > 0) {
        const drop = Math.min(speed, PLAYER.friction * dt * Math.max(speed, 2));
        const k = (speed - drop) / speed;
        this.vel[0] *= k;
        this.vel[2] *= k;
      }
    }

    // ---- clamp horizontal speed ----------------------------------------
    const hs = Math.hypot(this.vel[0], this.vel[2]);
    if (hs > maxSpeed) {
      const k = maxSpeed / hs;
      this.vel[0] *= k;
      this.vel[2] *= k;
    }

    // ---- jump / gravity -------------------------------------------------
    if (intent.jump && this.grounded && this.alive && !this.crouching) {
      this.vel[1] = PLAYER.jumpVelocity;
      this.grounded = false;
    }
    this.vel[1] -= PLAYER.gravity * dt;
    if (this.vel[1] < -46) this.vel[1] = -46;

    // ---- integrate + resolve --------------------------------------------
    const wasGrounded = this.grounded;
    const fallSpeed = this.vel[1];
    const delta = [this.vel[0] * dt, this.vel[1] * dt, this.vel[2] * dt];
    const result = this.world.move(this.pos, delta, this.currentHeight);
    this.grounded = result.grounded;

    if (this.grounded) {
      if (this.vel[1] < 0) this.vel[1] = 0;
      if (!wasGrounded && fallSpeed < -6) {
        this.landKick = Math.min(0.16, Math.abs(fallSpeed) * 0.008);
      }
    }
    if (result.hitWall) {
      this.vel[0] *= 0.5;
      this.vel[2] *= 0.5;
    }

    // ---- head bob -------------------------------------------------------
    const speedRatio = Math.min(1, Math.hypot(this.vel[0], this.vel[2]) / PLAYER.sprintSpeed);
    if (this.grounded && speedRatio > 0.05) {
      this.bobPhase += dt * (7 + speedRatio * 7);
      this.bobAmount += (speedRatio - this.bobAmount) * Math.min(1, dt * 8);
    } else {
      this.bobAmount += (0 - this.bobAmount) * Math.min(1, dt * 8);
    }

    this.landKick *= Math.max(0, 1 - dt * 6);
    this.applyToCamera();
  }

  /** Recoil applied by the weapon system; decays on its own. */
  addViewKick(pitch, yaw) {
    this.viewKick.pitch += pitch;
    this.viewKick.yaw += yaw;
  }

  applyToCamera() {
    const eye = this.crouching ? PLAYER.crouchEyeHeight : PLAYER.eyeHeight;
    const bobY = Math.sin(this.bobPhase * 2) * 0.028 * this.bobAmount;
    const bobX = Math.cos(this.bobPhase) * 0.022 * this.bobAmount;
    const crouchDelta = (this.currentHeight - PLAYER.height) * 0.62;

    this.camera.position.set(
      this.pos[0] + bobX,
      this.pos[1] + eye + crouchDelta + bobY - this.landKick,
      this.pos[2]
    );
    this.camera.rotation.set(
      this.pitch + this.viewKick.pitch,
      this.yaw + this.viewKick.yaw,
      Math.cos(this.bobPhase) * 0.012 * this.bobAmount
    );
  }

  /** Unit forward vector for shooting. */
  forward() {
    const cp = Math.cos(this.pitch + this.viewKick.pitch);
    return [
      -Math.sin(this.yaw + this.viewKick.yaw) * cp,
      Math.sin(this.pitch + this.viewKick.pitch),
      -Math.cos(this.yaw + this.viewKick.yaw) * cp,
    ];
  }

  eyePosition() {
    return [this.camera.position.x, this.camera.position.y, this.camera.position.z];
  }

  /** Decays recoil kick each frame; call with the render delta. */
  decayKick(dt) {
    const k = Math.max(0, 1 - dt * 9);
    this.viewKick.pitch *= k;
    this.viewKick.yaw *= k;
  }

  get horizontalSpeed() {
    return Math.hypot(this.vel[0], this.vel[2]);
  }
}
