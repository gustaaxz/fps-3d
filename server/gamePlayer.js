/**
 * Authoritative server-side representation of one connected player.
 * Holds the canonical transform, health, weapon state and scoreboard counters.
 */

import { PLAYER, WEAPONS, WEAPON_ORDER } from '../shared/config.js';
import { spawnFor } from '../shared/arena.js';

export class GamePlayer {
  /**
   * @param {string} id
   * @param {string} name
   * @param {number} colorIndex
   */
  constructor(id, name, colorIndex) {
    this.id = id;
    this.name = name;
    this.colorIndex = colorIndex;

    this.pos = [0, 0, 0];
    this.yaw = 0;
    this.pitch = 0;
    this.crouch = false;
    this.height = PLAYER.height;

    this.health = PLAYER.maxHealth;
    this.alive = true;

    this.kills = 0;
    this.deaths = 0;
    this.streak = 0;
    this.bestStreak = 0;

    /** @type {Record<string, {mag: number, reserve: number}>} */
    this.ammo = {};
    for (const id2 of WEAPON_ORDER) {
      this.ammo[id2] = { mag: WEAPONS[id2].magSize, reserve: WEAPONS[id2].reserve };
    }
    this.weapon = WEAPON_ORDER[0];
    this.reloadEndsAt = 0;
    this.nextFireAt = 0;

    this.lastSeenAt = Date.now();
    this.respawnAt = 0;

    this.spawn(0);
  }

  get weaponSpec() {
    return WEAPONS[this.weapon];
  }

  /** Places the player on a spawn pad and restores combat stats. */
  spawn(spawnIndex) {
    const [x, y, z, yaw] = spawnFor(spawnIndex);
    this.pos = [x, y, z];
    this.yaw = yaw;
    this.pitch = 0;
    this.health = PLAYER.maxHealth;
    this.alive = true;
    this.crouch = false;
    this.height = PLAYER.height;
    this.reloadEndsAt = 0;
    this.nextFireAt = 0;
    this.weapon = WEAPON_ORDER[0];
    for (const id of WEAPON_ORDER) {
      this.ammo[id] = { mag: WEAPONS[id].magSize, reserve: WEAPONS[id].reserve };
    }
  }

  /** Eye position used as the ray origin. */
  eyePos() {
    return [this.pos[0], this.pos[1] + (this.crouch ? PLAYER.crouchEyeHeight : PLAYER.eyeHeight), this.pos[2]];
  }

  /** Compact snapshot row: id,x,y,z,yaw,pitch,crouch,health,alive,weapon,kills. */
  snapshot() {
    return [
      this.id,
      round(this.pos[0]),
      round(this.pos[1]),
      round(this.pos[2]),
      round(this.yaw, 3),
      round(this.pitch, 3),
      this.crouch ? 1 : 0,
      this.alive ? Math.round(this.health) : 0,
      this.alive ? 1 : 0,
      this.weapon,
      this.kills,
    ];
  }

  /** Public join payload. */
  profile() {
    return { id: this.id, name: this.name, colorIndex: this.colorIndex, kills: this.kills, deaths: this.deaths };
  }

  /** Ammo payload sent to the owner only. */
  ammoState() {
    const a = this.ammo[this.weapon];
    return {
      weapon: this.weapon,
      mag: a.mag,
      reserve: a.reserve,
      reloading: this.reloadEndsAt > Date.now(),
      all: this.ammo,
    };
  }

  isReloading(now) {
    return this.reloadEndsAt > now;
  }

  /** Starts a reload if it makes sense; returns true when one began. */
  beginReload(now) {
    if (!this.alive || this.isReloading(now)) return false;
    const spec = this.weaponSpec;
    const a = this.ammo[this.weapon];
    if (a.mag >= spec.magSize || a.reserve <= 0) return false;
    this.reloadEndsAt = now + spec.reloadTime * 1000;
    return true;
  }

  /** Called by the tick loop to finish a pending reload. */
  updateReload(now) {
    if (this.reloadEndsAt === 0 || this.reloadEndsAt > now) return false;
    const spec = this.weaponSpec;
    const a = this.ammo[this.weapon];
    const needed = spec.magSize - a.mag;
    const taken = Math.min(needed, a.reserve);
    a.mag += taken;
    a.reserve -= taken;
    this.reloadEndsAt = 0;
    return true;
  }

  /**
   * Attempts to consume one round. Returns false when the shot is not legal
   * (dead, reloading, empty, or firing faster than the weapon allows).
   */
  tryConsumeShot(now) {
    if (!this.alive || this.isReloading(now)) return false;
    if (now < this.nextFireAt) return false;
    const spec = this.weaponSpec;
    const a = this.ammo[this.weapon];
    if (a.mag <= 0) return false;
    a.mag -= 1;
    this.nextFireAt = now + spec.fireInterval * 1000;
    return true;
  }

  switchWeapon(id, now) {
    if (!WEAPONS[id] || id === this.weapon || !this.alive) return false;
    this.weapon = id;
    this.reloadEndsAt = 0;
    this.nextFireAt = Math.max(this.nextFireAt, now + 260);
    return true;
  }

  registerKill() {
    this.kills += 1;
    this.streak += 1;
    if (this.streak > this.bestStreak) this.bestStreak = this.streak;
  }

  registerDeath() {
    this.deaths += 1;
    this.streak = 0;
  }
}

function round(v, decimals = 2) {
  const f = 10 ** decimals;
  return Math.round(v * f) / f;
}
