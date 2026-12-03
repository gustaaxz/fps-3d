/**
 * Authoritative shot resolution.
 *
 * The server never trusts a client's claim that it hit something: it rebuilds
 * every pellet ray from the shooter's own server-side eye position, checks the
 * static geometry for occlusion and only then tests player hitboxes.
 */

import { WEAPONS, damageAtRange } from '../shared/config.js';
import { STATIC_BOUNDS } from '../shared/arena.js';
import {
  rayBox,
  raySolids,
  playerBounds,
  playerHeadBounds,
  spreadDirection,
  normalize,
} from '../shared/math.js';
import { PLAYER } from '../shared/config.js';

/** Hard cap on tracers broadcast per shot so a shotgun blast stays cheap. */
const MAX_TRACERS = 6;

/**
 * @param {Object} params
 * @param {import('./gamePlayer.js').GamePlayer} params.shooter
 * @param {number[]} params.dir unit aim direction supplied by the client
 * @param {Iterable<import('./gamePlayer.js').GamePlayer>} params.players
 * @returns {{tracers: number[][], hits: Array<{victim: object, damage: number, head: boolean, distance: number}>}}
 */
export function resolveShot({ shooter, dir, players }) {
  const spec = WEAPONS[shooter.weapon];
  const origin = shooter.eyePos();
  const aim = normalize(dir);
  const targets = [];
  for (const p of players) {
    if (p === shooter || !p.alive) continue;
    const height = p.crouch ? PLAYER.crouchHeight : PLAYER.height;
    targets.push({
      player: p,
      body: playerBounds(p.pos, PLAYER.radius, height),
      head: playerHeadBounds(p.pos, PLAYER.radius, height),
    });
  }

  /** @type {number[][]} */
  const tracers = [];
  /** @type {Map<object, {victim: object, damage: number, head: boolean, distance: number}>} */
  const hits = new Map();

  for (let pellet = 0; pellet < spec.pellets; pellet++) {
    const ray = spreadDirection(aim, pellet === 0 ? spec.spreadBase : spec.spreadBase, Math.random);
    const wall = raySolids(origin, ray, STATIC_BOUNDS, spec.range);
    const limit = wall ? wall.t : spec.range;

    let bestT = limit;
    let bestTarget = null;
    let bestHead = false;

    for (const target of targets) {
      const tBody = rayBox(origin, ray, target.body);
      if (tBody === null || tBody >= bestT) continue;
      bestT = tBody;
      bestTarget = target.player;
      const tHead = rayBox(origin, ray, target.head);
      bestHead = tHead !== null && Math.abs(tHead - tBody) < 0.45;
    }

    const end = [
      origin[0] + ray[0] * bestT,
      origin[1] + ray[1] * bestT,
      origin[2] + ray[2] * bestT,
    ];

    if (tracers.length < MAX_TRACERS) {
      tracers.push([
        round(origin[0]), round(origin[1]), round(origin[2]),
        round(end[0]), round(end[1]), round(end[2]),
      ]);
    }

    if (bestTarget) {
      const base = damageAtRange(spec, bestT);
      const dmg = base * (bestHead ? spec.headshotMult : 1);
      const existing = hits.get(bestTarget);
      if (existing) {
        existing.damage += dmg;
        existing.head = existing.head || bestHead;
        existing.distance = Math.min(existing.distance, bestT);
      } else {
        hits.set(bestTarget, {
          victim: bestTarget,
          damage: dmg,
          head: bestHead,
          distance: bestT,
        });
      }
    }
  }

  return { tracers, hits: [...hits.values()] };
}

function round(v) {
  return Math.round(v * 100) / 100;
}
