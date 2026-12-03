/**
 * Owns every remote player avatar in the scene.
 *
 * Snapshot rows arrive as a compact array from the server; this class keeps the
 * id → avatar mapping, feeds rows into the interpolation, and hands the rest of
 * the game typed objects instead of loose tuples.
 */

import { PlayerAvatar } from '../engine/avatar.js';

/** Snapshot row indices — mirrors GamePlayer.snapshot() on the server. */
const ROW = Object.freeze({
  id: 0,
  x: 1,
  y: 2,
  z: 3,
  yaw: 4,
  pitch: 5,
  crouch: 6,
  health: 7,
  alive: 8,
  weapon: 9,
  kills: 10,
});

export class RemotePlayers {
  /**
   * @param {import('three').Scene} scene
   * @param {string} localId
   */
  constructor(scene, localId) {
    this.scene = scene;
    this.localId = localId;

    /** @type {Map<string, PlayerAvatar>} */
    this.avatars = new Map();
    /** @type {Map<string, object>} */
    this.profiles = new Map();
    /** Latest known kill count per player, used by the scoreboard. */
    /** @type {Map<string, number>} */
    this.kills = new Map();
  }

  /** @param {{id: string, name: string, colorIndex: number, kills?: number, deaths?: number}} profile */
  add(profile) {
    if (!profile || !profile.id || profile.id === this.localId) return null;
    if (this.avatars.has(profile.id)) return this.avatars.get(profile.id);

    const avatar = new PlayerAvatar(this.scene, profile);
    this.avatars.set(profile.id, avatar);
    this.profiles.set(profile.id, profile);
    this.kills.set(profile.id, profile.kills ?? 0);
    return avatar;
  }

  /** @param {string} id */
  remove(id) {
    const avatar = this.avatars.get(id);
    if (avatar) avatar.dispose(this.scene);
    this.avatars.delete(id);
    this.profiles.delete(id);
    this.kills.delete(id);
  }

  /** @param {string} id */
  get(id) {
    return this.avatars.get(id) ?? null;
  }

  /** Marks one player as hit so their model flashes. */
  flash(id) {
    this.avatars.get(id)?.flash();
  }

  /** Repositions a player after the server respawns them. */
  place(id, pos, yaw) {
    const avatar = this.avatars.get(id);
    if (!avatar) return;
    avatar.targetPos = [pos[0], pos[1], pos[2]];
    avatar.currentPos = [pos[0], pos[1], pos[2]];
    avatar.targetYaw = yaw;
    avatar.currentYaw = yaw;
    avatar.setAlive(true);
    avatar.root.position.set(pos[0], pos[1], pos[2]);
    avatar.root.rotation.y = yaw;
  }

  /**
   * Applies one snapshot to every remote avatar.
   * @param {any[][]} rows
   */
  applySnapshot(rows) {
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      const id = row[ROW.id];
      if (id === this.localId) continue;
      const avatar = this.avatars.get(id);
      if (!avatar) continue;
      avatar.applySnapshot(
        row[ROW.x],
        row[ROW.y],
        row[ROW.z],
        row[ROW.yaw],
        row[ROW.pitch],
        row[ROW.crouch] === 1,
        row[ROW.health],
        row[ROW.alive] === 1,
        row[ROW.weapon]
      );
      this.kills.set(id, row[ROW.kills]);
    }
  }

  /** Highest health value seen for a player — used to spot damage events. */
  healthOf(id) {
    return this.avatars.get(id)?.health ?? 0;
  }

  update(dt) {
    for (const avatar of this.avatars.values()) avatar.update(dt);
  }

  clear() {
    for (const id of [...this.avatars.keys()]) this.remove(id);
  }

  get count() {
    return this.avatars.size;
  }
}
