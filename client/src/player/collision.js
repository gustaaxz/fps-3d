/**
 * Player-vs-arena collision.
 *
 * The player is an axis-aligned box (radius around x/z, feet at pos.y).
 * Movement is resolved one axis at a time; horizontal moves that get blocked
 * retry with a small vertical lift so stairs and low ledges are climbable
 * without any special ramp geometry.
 */

import { PLAYER } from '../../../shared/config.js';

const EPS = 0.0015;

export class CollisionWorld {
  /** @param {Array<{min: number[], max: number[]}>} boxes */
  constructor(boxes) {
    this.boxes = boxes;
  }

  /** True when the player box at `pos` overlaps any solid. */
  overlaps(pos, height) {
    const r = PLAYER.radius;
    const minX = pos[0] - r + EPS;
    const maxX = pos[0] + r - EPS;
    const minY = pos[1] + EPS;
    const maxY = pos[1] + height - EPS;
    const minZ = pos[2] - r + EPS;
    const maxZ = pos[2] + r - EPS;

    for (const b of this.boxes) {
      if (
        maxX > b.min[0] &&
        minX < b.max[0] &&
        maxY > b.min[1] &&
        minY < b.max[1] &&
        maxZ > b.min[2] &&
        minZ < b.max[2]
      ) {
        return true;
      }
    }
    return false;
  }

  /** Highest solid top under the player's footprint, at or below `maxY`. */
  groundHeight(pos, maxY) {
    const r = PLAYER.radius;
    const minX = pos[0] - r;
    const maxX = pos[0] + r;
    const minZ = pos[2] - r;
    const maxZ = pos[2] + r;
    let best = -Infinity;

    for (const b of this.boxes) {
      if (maxX <= b.min[0] || minX >= b.max[0]) continue;
      if (maxZ <= b.min[2] || minZ >= b.max[2]) continue;
      if (b.max[1] > maxY + 0.0001) continue;
      if (b.max[1] > best) best = b.max[1];
    }
    return best;
  }

  /**
   * Moves `pos` by `delta`, mutating the position in place.
   * @returns {{grounded: boolean, hitWall: boolean}}
   */
  move(pos, delta, height) {
    let hitWall = false;

    // Horizontal axes, one at a time, with a step-up retry on contact.
    for (const axis of [0, 2]) {
      const amount = delta[axis];
      if (amount === 0) continue;

      const before = pos[axis];
      pos[axis] = before + amount;

      if (this.overlaps(pos, height)) {
        const liftedY = pos[1] + PLAYER.stepHeight;
        const lifted = [pos[0], liftedY, pos[2]];
        if (!this.overlaps(lifted, height)) {
          pos[1] = liftedY;
        } else {
          pos[axis] = before;
          hitWall = true;
        }
      }
    }

    // Vertical axis.
    let grounded = false;
    const vertical = delta[1];
    pos[1] += vertical;

    if (vertical <= 0) {
      if (this.overlaps(pos, height)) {
        const floor = this.groundHeight(pos, pos[1] + 0.45);
        if (floor > -Infinity) {
          pos[1] = floor;
          grounded = true;
        } else {
          pos[1] -= vertical;
        }
      }
    } else if (this.overlaps(pos, height)) {
      // head bump
      pos[1] -= vertical;
    }

    if (!grounded) {
      const floor = this.groundHeight(pos, pos[1] + 0.08);
      if (floor > -Infinity && pos[1] - floor <= 0.08) {
        pos[1] = floor;
        grounded = true;
      }
    }

    return { grounded, hitWall };
  }
}
