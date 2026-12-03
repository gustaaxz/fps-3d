/**
 * Shared arena definition.
 * Used by the Node server (raycasts, occlusion) and the browser client
 * (rendering + collision) so both sides always agree on the geometry.
 *
 * Every solid is an axis-aligned box:
 *   p = centre [x, y, z]
 *   s = size   [width, height, depth]
 *   m = material key used by the client renderer
 */

export const ARENA = {
  halfExtent: 22,
  wallHeight: 8,
  killPlaneY: -12,
  fogColor: 0x0a1016,
  skyTop: 0x141b26,
  skyBottom: 0x05070a,
};

/** Yaw that makes a player standing at (fx,fz) look towards (tx,tz). */
export function yawTowards(fx, fz, tx, tz) {
  return Math.atan2(-(tx - fx), -(tz - fz));
}

/** @type {Array<{p: number[], s: number[], m: string}>} */
export const STATIC_BOXES = [];

function add(p, s, m) {
  STATIC_BOXES.push({ p, s, m });
}

/* ---------------------------------------------------------------- ground */
add([0, -0.5, 0], [45, 1, 45], 'floor');

/* ----------------------------------------------------------------- walls */
add([0, ARENA.wallHeight / 2, -21.5], [45, ARENA.wallHeight, 1], 'wall');
add([0, ARENA.wallHeight / 2, 21.5], [45, ARENA.wallHeight, 1], 'wall');
add([-21.5, ARENA.wallHeight / 2, 0], [1, ARENA.wallHeight, 45], 'wall');
add([21.5, ARENA.wallHeight / 2, 0], [1, ARENA.wallHeight, 45], 'wall');

/**
 * Emits a run of stair steps climbing along one axis.
 * `from` is the coordinate of the step nearest the deck (the highest one).
 */
function addStairs(from, fixed, dir, steps, rise, run, width, alongX) {
  for (let k = 0; k < steps; k++) {
    const top = rise * (steps - k);
    const travel = from + (k + 0.5) * run * dir;
    const y = top / 2;
    if (alongX) add([travel, y, fixed], [run, top, width], 'stair');
    else add([fixed, y, travel], [width, top, run], 'stair');
  }
}

/* -------------------------------------------------- central raised plate */
add([0, 0.6, 0], [11, 1.2, 11], 'deck');
addStairs(5.9, 0, 1, 4, 0.3, 0.8, 4, false);
addStairs(-5.9, 0, -1, 4, 0.3, 0.8, 4, false);

/* --------------------------------------------------------------- pillars */
for (const [x, z] of [
  [11, 11],
  [-11, 11],
  [11, -11],
  [-11, -11],
]) {
  add([x, 3, z], [2.5, 6, 2.5], 'metal');
}

/* ---------------------------------------------------- crates & stack cover */
add([6, 0.6, 14], [2.4, 1.2, 2.4], 'crate');
add([6, 1.8, 14], [1.5, 1.2, 1.5], 'crate');
add([-6, 0.6, -14], [2.4, 1.2, 2.4], 'crate');
add([-6, 1.8, -14], [1.5, 1.2, 1.5], 'crate');
add([-6, 0.6, 14], [2.4, 1.2, 2.4], 'crate');
add([6, 0.6, -14], [2.4, 1.2, 2.4], 'crate');
add([15, 0.9, 8], [3, 1.8, 3], 'metal');
add([-15, 0.9, -8], [3, 1.8, 3], 'metal');
add([15, 0.9, -16], [3, 1.8, 3], 'metal');
add([-15, 0.9, 16], [3, 1.8, 3], 'metal');

/* ------------------------------------------------------------- low walls */
add([-16, 0.6, 14], [8, 1.2, 0.6], 'concrete');
add([16, 0.6, -14], [8, 1.2, 0.6], 'concrete');
add([14, 0.6, 16], [0.6, 1.2, 8], 'concrete');
add([-14, 0.6, -16], [0.6, 1.2, 8], 'concrete');

/* ------------------------------------------------- elevated side platforms */
add([-17, 1.2, 2], [8, 2.4, 10], 'deck');
add([17, 1.2, -2], [8, 2.4, 10], 'deck');
addStairs(-12.6, 2, 1, 6, 0.4, 0.7, 3.6, true);
addStairs(12.6, -2, -1, 6, 0.4, 0.7, 3.6, true);

/* ----------------------------------------------------------- neon trim bars */
add([0, 2.62, -5.4], [11, 0.12, 0.12], 'neon');
add([0, 2.62, 5.4], [11, 0.12, 0.12], 'neon');
add([-5.4, 2.62, 0], [0.12, 0.12, 11], 'neon');
add([5.4, 2.62, 0], [0.12, 0.12, 11], 'neon');
add([-17, 2.56, 7], [8, 0.1, 0.1], 'neon');
add([-17, 2.56, -3], [8, 0.1, 0.1], 'neon');
add([17, 2.56, 3], [8, 0.1, 0.1], 'neon');
add([17, 2.56, -7], [8, 0.1, 0.1], 'neon');

/* ----------------------------------------------------------------- spawns */
/** @type {Array<[number, number, number, number]>} x, y, z, yaw */
export const SPAWN_POINTS = [
  [0, 0, 18, yawTowards(0, 18, 0, 0)],
  [0, 0, -18, yawTowards(0, -18, 0, 0)],
  [18, 0, 8, yawTowards(18, 8, 0, 0)],
  [-18, 0, -8, yawTowards(-18, -8, 0, 0)],
  [11, 0, 18, yawTowards(11, 18, 0, 0)],
  [-11, 0, -18, yawTowards(-11, -18, 0, 0)],
  [18, 0, -14, yawTowards(18, -14, 0, 0)],
  [-18, 0, 14, yawTowards(-18, 14, 0, 0)],
  [8.5, 0, 9.5, yawTowards(8.5, 9.5, 0, 0)],
  [-8.5, 0, -9.5, yawTowards(-8.5, -9.5, 0, 0)],
];

export function spawnFor(index) {
  return SPAWN_POINTS[index % SPAWN_POINTS.length];
}

/** Flat list of {min, max} bounds for fast server-side ray tests. */
export const STATIC_BOUNDS = STATIC_BOXES.map(({ p, s, m }) => ({
  min: [p[0] - s[0] / 2, p[1] - s[1] / 2, p[2] - s[2] / 2],
  max: [p[0] + s[0] / 2, p[1] + s[1] / 2, p[2] + s[2] / 2],
  m,
}));
