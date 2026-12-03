/**
 * Shared gameplay constants and weapon table.
 * Both the authoritative server and the client use these values.
 */

export const NET = {
  /** server simulation + snapshot broadcast rate (Hz) */
  tickRate: 24,
  /** how often the client pushes its own state to the server (Hz) */
  clientSendRate: 30,
  /** max accepted client movement speed for sanity clamping (m/s) */
  maxSpeed: 26,
};

export const PLAYER = {
  radius: 0.38,
  height: 1.78,
  eyeHeight: 1.62,
  crouchHeight: 1.15,
  crouchEyeHeight: 1.02,
  /** max walk speed without sprinting (m/s) */
  walkSpeed: 6.4,
  sprintSpeed: 9.2,
  crouchSpeed: 3.1,
  airControl: 0.35,
  accel: 62,
  friction: 11,
  gravity: 24,
  jumpVelocity: 8.4,
  /** max height the player can automatically step over (m) */
  stepHeight: 0.46,
  maxHealth: 100,
  respawnDelay: 2.6,
};

export const MATCH = {
  scoreLimit: 25,
  timeLimit: 300,
  /** seconds a kill feed row stays visible */
  killFeedTtl: 6,
};

/**
 * @typedef {Object} WeaponSpec
 * @property {string} id
 * @property {string} name
 * @property {boolean} automatic
 * @property {number} damage        damage of one bullet/pellet at point blank
 * @property {number} minDamage     damage at falloffEnd range
 * @property {number} falloffStart  distance where damage starts to drop
 * @property {number} falloffEnd     distance where damage hits minDamage
 * @property {number} headshotMult
 * @property {number} fireInterval  seconds between shots
 * @property {number} pellets
 * @property {number} magSize
 * @property {number} reserve
 * @property {number} reloadTime
 * @property {number} range         max hitscan distance
 * @property {number} spreadBase    radians of cone half-angle
 * @property {number} spreadPerShot spread added per shot
 * @property {number} spreadMax
 * @property {number} spreadRecover radians per second of recovery
 * @property {number} recoilKick    vertical kick in radians
 * @property {number} recoilYaw     random horizontal kick in radians
 * @property {number} moveSpeedMult movement speed multiplier while equipped
 */

/** @type {Record<string, WeaponSpec>} */
export const WEAPONS = {
  rifle: {
    id: 'rifle',
    name: 'VK-9 VECTOR',
    automatic: true,
    damage: 23,
    minDamage: 13,
    falloffStart: 22,
    falloffEnd: 75,
    headshotMult: 2,
    fireInterval: 0.104,
    pellets: 1,
    magSize: 30,
    reserve: 120,
    reloadTime: 1.95,
    range: 200,
    spreadBase: 0.005,
    spreadPerShot: 0.0075,
    spreadMax: 0.075,
    spreadRecover: 0.16,
    recoilKick: 0.012,
    recoilYaw: 0.005,
    moveSpeedMult: 1,
  },
  shotgun: {
    id: 'shotgun',
    name: 'BREACHER-12',
    automatic: false,
    damage: 13,
    minDamage: 3,
    falloffStart: 7,
    falloffEnd: 26,
    headshotMult: 1.6,
    fireInterval: 0.78,
    pellets: 9,
    magSize: 6,
    reserve: 36,
    reloadTime: 2.6,
    range: 45,
    spreadBase: 0.052,
    spreadPerShot: 0,
    spreadMax: 0.052,
    spreadRecover: 0.3,
    recoilKick: 0.045,
    recoilYaw: 0.018,
    moveSpeedMult: 0.94,
  },
};

export const WEAPON_ORDER = ['rifle', 'shotgun'];

/** Everything the client needs to describe a weapon without importing the server. */
export function publicWeaponTable() {
  /** @type {Record<string, Partial<WeaponSpec>>} */
  const out = {};
  for (const [id, w] of Object.entries(WEAPONS)) {
    out[id] = {
      id: w.id,
      name: w.name,
      automatic: w.automatic,
      damage: w.damage,
      magSize: w.magSize,
      reserve: w.reserve,
      reloadTime: w.reloadTime,
      fireInterval: w.fireInterval,
      pellets: w.pellets,
      spreadBase: w.spreadBase,
      spreadPerShot: w.spreadPerShot,
      spreadMax: w.spreadMax,
      spreadRecover: w.spreadRecover,
      recoilKick: w.recoilKick,
      recoilYaw: w.recoilYaw,
      range: w.range,
      moveSpeedMult: w.moveSpeedMult,
    };
  }
  return out;
}

/** Distance-attenuated damage for a single hit. */
export function damageAtRange(spec, distance) {
  if (distance <= spec.falloffStart) return spec.damage;
  if (distance >= spec.falloffEnd) return spec.minDamage;
  const t = (distance - spec.falloffStart) / (spec.falloffEnd - spec.falloffStart);
  return spec.damage + (spec.minDamage - spec.damage) * t;
}

/** Player colour palette — index picked by join order. */
export const PLAYER_COLORS = [
  { name: 'AMBER', body: 0xffa62b, trim: 0xff5a1f },
  { name: 'CYAN', body: 0x2ee6d6, trim: 0x1f9cff },
  { name: 'VIOLET', body: 0xb06bff, trim: 0x6a3bff },
  { name: 'LIME', body: 0x9dff3d, trim: 0x4fd12b },
  { name: 'CRIMSON', body: 0xff4d6d, trim: 0xc2183f },
  { name: 'STEEL', body: 0xc9d6e5, trim: 0x7f93a8 },
  { name: 'GOLD', body: 0xffe066, trim: 0xd9a11b },
  { name: 'ORCHID', body: 0xff7ad9, trim: 0xc23ea8 },
];
