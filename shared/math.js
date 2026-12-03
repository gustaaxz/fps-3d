/**
 * Shared vector / raycast helpers used by the server for authoritative hit
 * detection and by the client for local prediction of bullet impacts.
 *
 * Vectors are plain [x, y, z] tuples so the same code runs in Node and in the
 * browser without any dependency on three.js.
 */

/** @param {number[]} o @param {number[]} d @param {{min:number[],max:number[]}} box */
export function rayBox(o, d, box) {
  let tmin = 0;
  let tmax = Infinity;
  const { min, max } = box;

  for (let i = 0; i < 3; i++) {
    const od = d[i];
    const oo = o[i];
    if (Math.abs(od) < 1e-8) {
      if (oo < min[i] || oo > max[i]) return null;
      continue;
    }
    const inv = 1 / od;
    let t1 = (min[i] - oo) * inv;
    let t2 = (max[i] - oo) * inv;
    if (t1 > t2) {
      const tmp = t1;
      t1 = t2;
      t2 = tmp;
    }
    if (t1 > tmin) tmin = t1;
    if (t2 < tmax) tmax = t2;
    if (tmin > tmax) return null;
  }
  return tmin > 0 ? tmin : null;
}

/** Nearest intersection distance against a list of {min,max} boxes. */
export function raySolids(o, d, boxes, maxT = Infinity) {
  let best = maxT;
  let hitBox = null;
  for (let i = 0; i < boxes.length; i++) {
    const t = rayBox(o, d, boxes[i]);
    if (t !== null && t < best) {
      best = t;
      hitBox = boxes[i];
    }
  }
  return hitBox ? { t: best, box: hitBox } : null;
}

/**
 * Hitbox bounds for a player standing at `pos` (feet at pos[1]).
 * @param {number[]} pos
 * @param {number} radius
 * @param {number} height
 */
export function playerBounds(pos, radius, height) {
  return {
    min: [pos[0] - radius, pos[1], pos[2] - radius],
    max: [pos[0] + radius, pos[1] + height, pos[2] + radius],
  };
}

/** Narrow upper box used to score headshots. */
export function playerHeadBounds(pos, radius, height) {
  const headHeight = Math.min(0.34, height * 0.28);
  const shrink = radius * 0.28;
  const top = pos[1] + height;
  return {
    min: [pos[0] - radius + shrink, top - headHeight, pos[2] - radius + shrink],
    max: [pos[0] + radius - shrink, top, pos[2] + radius],
  };
}

/** Unit forward vector for a yaw/pitch pair (radians). */
export function lookDirection(yaw, pitch) {
  const cp = Math.cos(pitch);
  return [-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp];
}

/** Two unit vectors spanning the plane perpendicular to `dir`. */
export function basis(dir) {
  const up = Math.abs(dir[1]) > 0.98 ? [0, 0, 1] : [0, 1, 0];
  const right = normalize(cross(dir, up));
  const trueUp = cross(right, dir);
  return { right, up: trueUp };
}

export function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

export function normalize(v) {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
}

export function add3(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}

export function scale3(a, k) {
  return [a[0] * k, a[1] * k, a[2] * k];
}

export function dist3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}

/**
 * Samples a direction inside a cone of half-angle `spread` around `dir`.
 * @param {number[]} dir unit vector
 * @param {number} spread radians
 * @param {() => number} rand RNG returning [0,1)
 */
export function spreadDirection(dir, spread, rand = Math.random) {
  if (spread <= 0) return dir;
  const { right, up } = basis(dir);
  const radius = Math.tan(spread) * Math.sqrt(rand());
  const theta = rand() * Math.PI * 2;
  const ox = Math.cos(theta) * radius;
  const oy = Math.sin(theta) * radius;
  return normalize([
    dir[0] + right[0] * ox + up[0] * oy,
    dir[1] + right[1] * ox + up[1] * oy,
    dir[2] + right[2] * ox + up[2] * oy,
  ]);
}

export function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
