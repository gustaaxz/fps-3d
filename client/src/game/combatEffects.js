/**
 * Combat feedback: tracers, impact sparks, muzzle light and gunfire audio.
 *
 * Your own shots are predicted locally so they appear the instant you click; the
 * server's authoritative tracers are only used for other players, where the
 * one-round-trip delay is invisible.
 */

import { STATIC_BOUNDS } from '../../../shared/arena.js';
import { raySolids, spreadDirection, normalize } from '../../../shared/math.js';

const MAX_LOCAL_PELLETS = 6;
const TRACER_COLORS = {
  rifle: 0xbfefff,
  shotgun: 0xffc46b,
};
const MUZZLE_LIGHT_DISTANCE = 3;

export class CombatEffects {
  /**
   * @param {Object} deps
   * @param {import('../engine/effects.js').Effects} deps.effects
   * @param {import('../audio/sfx.js').Sfx} deps.sfx
   * @param {import('./remotes.js').RemotePlayers} deps.remotes
   */
  constructor({ effects, sfx, remotes }) {
    this.effects = effects;
    this.sfx = sfx;
    this.remotes = remotes;
  }

  /**
   * Draws the shooter's predicted tracers.
   * @param {Object} params
   * @param {number[]} params.origin eye position
   * @param {number[]} params.dir unit aim direction
   * @param {number} params.spread cone half-angle in radians
   * @param {number} params.pellets how many pellets the weapon fires
   * @param {string} params.weapon weapon id
   * @param {number[]} params.muzzleWorld world position of the gun muzzle
   */
  localShot({ origin, dir, spread, pellets, weapon, muzzleWorld }) {
    const color = TRACER_COLORS[weapon] ?? TRACER_COLORS.rifle;
    const shots = Math.min(MAX_LOCAL_PELLETS, Math.max(1, pellets));

    for (let i = 0; i < shots; i++) {
      const ray = spreadDirection(normalize(dir), spread, Math.random);
      const wall = raySolids(origin, ray, STATIC_BOUNDS, 160);
      const distance = wall ? wall.t : 160;
      const end = [
        origin[0] + ray[0] * distance,
        origin[1] + ray[1] * distance,
        origin[2] + ray[2] * distance,
      ];

      // Start the tracer at the muzzle so it reads as coming out of the barrel.
      const start = muzzleWorld
        ? [muzzleWorld[0], muzzleWorld[1], muzzleWorld[2]]
        : origin;

      this.effects.tracer(start, end, color, weapon === 'shotgun' ? 0.012 : 0.008);

      if (wall) {
        const normal = faceNormal(wall.box, origin);
        this.effects.impact(end, normal, 0x9fe8ff, weapon === 'shotgun' ? 3 : 2);
      }
    }

    this.effects.muzzleFlash(muzzleWorld ?? origin);
    this.sfx.shot(weapon, 0);
  }

  /**
   * Replays a shot fired by somebody else.
   * @param {{by: string, w: string, tr: number[][]}} msg
   * @param {number[]} listenerPos local eye position
   * @param {string} localId
   */
  remoteShot(msg, listenerPos, localId) {
    if (msg.by === localId) return; // already predicted locally

    const weapon = msg.w ?? 'rifle';
    const color = TRACER_COLORS[weapon] ?? TRACER_COLORS.rifle;
    const tracers = Array.isArray(msg.tr) ? msg.tr : [];

    let muzzle = null;
    for (const t of tracers) {
      if (!Array.isArray(t) || t.length < 6) continue;
      const from = [t[0], t[1], t[2]];
      const to = [t[3], t[4], t[5]];
      this.effects.tracer(from, to, color, weapon === 'shotgun' ? 0.014 : 0.01);
      if (!muzzle) muzzle = from;
    }

    if (muzzle) this.effects.muzzleFlash(muzzle);

    const origin = tracers[0];
    const distance = origin && listenerPos
      ? Math.hypot(origin[0] - listenerPos[0], origin[1] - listenerPos[1], origin[2] - listenerPos[2])
      : 0;

    this.sfx.shot(weapon, distance);

    if (distance < 60 && this.remotes) {
      const avatar = this.remotes.get(msg.by);
      if (avatar) avatar.flash();
    }
  }

  /** Impact sparks at a world point, used for environment hit feedback. */
  impactAt(point, normal = [0, 1, 0], color = 0x9fe8ff, amount = 4) {
    this.effects.impact(point, normal, color, amount);
  }

  muzzleLightAt(point) {
    if (!point) return;
    const length = Math.hypot(point[0], point[1], point[2]);
    if (length > MUZZLE_LIGHT_DISTANCE * 20) return;
    this.effects.muzzleFlash(point);
  }
}

/**
 * Cheap outward normal for an axis-aligned box the ray entered.
 * @param {{min:number[], max:number[]}} box
 * @param {number[]} origin
 */
function faceNormal(box, origin) {
  let best = 1;
  let axis = 1;
  for (let i = 0; i < 3; i++) {
    const centre = (box.min[i] + box.max[i]) / 2;
    const distance = Math.abs(origin[i] - centre);
    if (distance > best) {
      best = distance;
      axis = i;
    }
  }
  const normal = [0, 0, 0];
  const centre = (box.min[axis] + box.max[axis]) / 2;
  normal[axis] = origin[axis] > centre ? 1 : -1;
  return normal;
}
