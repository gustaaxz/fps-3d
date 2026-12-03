/**
 * Local weapon state.
 *
 * The server owns ammo and the real fire-rate gate, but waiting a network round
 * trip for every bullet feels awful. So the client predicts: it counts rounds,
 * runs the reload timer, grows the crosshair and applies recoil immediately, and
 * reconciles against the authoritative `ammo` / `hitConfirm` messages when they
 * arrive. If the two ever disagree the server's numbers win.
 */

const FIRE_INTERVAL_SAFETY = 1.05;
const RELOAD_GRACE = 0.35;

export class WeaponSystem {
  /** @param {Record<string, any>} table public weapon table from the server */
  constructor(table) {
    this.table = table;
    this.order = Object.keys(table);
    this.weapon = this.order[0];

    /** @type {Record<string, {mag: number, reserve: number}>} */
    this.ammo = {};
    this.reset();

    this.nextFireAt = 0;
    this.spread = 0;
    this.reloading = false;
    this.reloadElapsed = 0;
    this.reloadDuration = 0;
    this.lastFireAt = -1;
  }

  get spec() {
    return this.table[this.weapon];
  }

  get mag() {
    return this.ammo[this.weapon]?.mag ?? 0;
  }

  get reserve() {
    return this.ammo[this.weapon]?.reserve ?? 0;
  }

  get reloadProgress() {
    if (!this.reloading || this.reloadDuration <= 0) return 0;
    return Math.min(1, this.reloadElapsed / this.reloadDuration);
  }

  /** Full magazines, rifle in hand — used on spawn and on match restart. */
  reset() {
    for (const id of this.order) {
      const spec = this.table[id];
      this.ammo[id] = { mag: spec.magSize, reserve: spec.reserve };
    }
    this.weapon = this.order[0];
    this.reloading = false;
    this.reloadElapsed = 0;
    this.reloadDuration = 0;
    this.nextFireAt = 0;
    this.spread = 0;
  }

  /* --------------------------------------------------------------- firing */

  /** @param {number} now seconds */
  canFire(now) {
    if (this.reloading) return false;
    if (now < this.nextFireAt) return false;
    return this.mag > 0;
  }

  /**
   * Consumes a round and takes the local fire-rate gate.
   * @param {number} now seconds
   * @returns {boolean} true when a shot was actually released
   */
  consumeShot(now) {
    if (!this.canFire(now)) return false;
    const spec = this.spec;
    this.ammo[this.weapon].mag -= 1;
    this.nextFireAt = now + spec.fireInterval * FIRE_INTERVAL_SAFETY;
    this.lastFireAt = now;
    this.spread = Math.min(spec.spreadMax, Math.max(this.spread, spec.spreadBase) + spec.spreadPerShot);
    return true;
  }

  /** Current cone half-angle in radians, used for the crosshair and tracers. */
  get currentSpread() {
    return Math.max(this.spec.spreadBase, this.spread);
  }

  /** Recoil impulse for the view, in radians. */
  recoilImpulse() {
    const spec = this.spec;
    const kick = spec.recoilKick * (0.85 + Math.random() * 0.3);
    const yaw = (Math.random() - 0.5) * 2 * spec.recoilYaw;
    return { pitch: kick, yaw };
  }

  /* -------------------------------------------------------------- reloading */

  /** @returns {boolean} true when a reload actually started */
  beginReload() {
    if (this.reloading) return false;
    const spec = this.spec;
    if (this.mag >= spec.magSize) return false;
    if (this.reserve <= 0) return false;
    this.reloading = true;
    this.reloadElapsed = 0;
    this.reloadDuration = spec.reloadTime;
    return true;
  }

  cancelReload() {
    this.reloading = false;
    this.reloadElapsed = 0;
    this.reloadDuration = 0;
  }

  /** @param {string} id @returns {boolean} true when the slot actually changed */
  switchTo(id) {
    if (!this.table[id] || id === this.weapon) return false;
    this.weapon = id;
    this.cancelReload();
    this.spread = this.table[id].spreadBase;
    this.nextFireAt = Math.max(this.nextFireAt, 0);
    return true;
  }

  /** Next weapon in the loadout, for the Q toggle. */
  cycleWeapon() {
    const index = this.order.indexOf(this.weapon);
    return this.order[(index + 1) % this.order.length];
  }

  /* ---------------------------------------------------------------- update */

  /**
   * @param {number} dt seconds
   * @returns {'reloadFinished' | null}
   */
  update(dt) {
    // spread decays back to the resting cone
    const spec = this.spec;
    const recover = spec.spreadRecover * dt;
    if (this.spread > spec.spreadBase) {
      this.spread = Math.max(spec.spreadBase, this.spread - recover);
    } else {
      this.spread = spec.spreadBase;
    }

    if (!this.reloading) return null;
    this.reloadElapsed += dt;
    if (this.reloadElapsed < this.reloadDuration) return null;

    const needed = spec.magSize - this.mag;
    const taken = Math.min(needed, this.reserve);
    this.ammo[this.weapon].mag += taken;
    this.ammo[this.weapon].reserve -= taken;
    this.reloading = false;
    this.reloadElapsed = 0;
    this.reloadDuration = 0;
    return 'reloadFinished';
  }

  /* -------------------------------------------------------------- reconcile */

  /**
   * Applies an authoritative `ammo` payload from the server.
   * @param {{weapon?: string, mag?: number, reserve?: number, reloading?: boolean, all?: Record<string, {mag: number, reserve: number}>}} payload
   */
  syncFromServer(payload) {
    if (payload.all) {
      for (const id of this.order) {
        const entry = payload.all[id];
        if (entry) this.ammo[id] = { mag: entry.mag, reserve: entry.reserve };
      }
    }

    if (payload.weapon && this.table[payload.weapon] && payload.weapon !== this.weapon) {
      this.weapon = payload.weapon;
      this.cancelReload();
    }

    if (typeof payload.mag === 'number' && this.ammo[this.weapon]) {
      this.ammo[this.weapon].mag = payload.mag;
    }
    if (typeof payload.reserve === 'number' && this.ammo[this.weapon]) {
      this.ammo[this.weapon].reserve = payload.reserve;
    }

    // The server finished its reload; drop a local timer that is running long.
    if (payload.reloading === false && this.reloading && this.reloadElapsed > this.reloadDuration - RELOAD_GRACE) {
      this.reloading = false;
      this.reloadElapsed = 0;
      this.reloadDuration = 0;
    }
  }

  /** After a rejected shot the server is the source of truth for this magazine. */
  applyDry(mag) {
    if (typeof mag === 'number' && this.ammo[this.weapon]) {
      this.ammo[this.weapon].mag = Math.min(this.ammo[this.weapon].mag, mag);
    }
    this.nextFireAt = Math.max(this.nextFireAt, 0);
  }
}
