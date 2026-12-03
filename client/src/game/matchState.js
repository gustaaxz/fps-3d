/**
 * Roster and match bookkeeping.
 *
 * The server owns the real scoreboard, but snapshots only carry bulky numbers
 * 24 times a second. This mirrors just enough of it (who is in the room, their
 * kills, deaths and alive flag) to render the TAB scoreboard and the score strip
 * without allocating per frame.
 */

/** Snapshot row indices — mirrors GamePlayer.snapshot() on the server. */
const ROW = Object.freeze({ id: 0, health: 7, alive: 8, kills: 10 });

export class MatchState {
  /** @param {string} localId */
  constructor(localId) {
    this.localId = localId;
    /** @type {Map<string, {id: string, name: string, colorIndex: number, kills: number, deaths: number, alive: boolean}>} */
    this.entries = new Map();
    this.phase = 'live';
    this.health = 100;
    this.alive = true;
  }

  get me() {
    return this.entries.get(this.localId) ?? null;
  }

  /** @param {{id: string, name: string, colorIndex: number, kills?: number, deaths?: number}} profile */
  add(profile) {
    if (!profile || !profile.id) return;
    const existing = this.entries.get(profile.id);
    if (existing) {
      existing.name = profile.name ?? existing.name;
      if (typeof profile.kills === 'number') existing.kills = profile.kills;
      if (typeof profile.deaths === 'number') existing.deaths = profile.deaths;
      return;
    }
    this.entries.set(profile.id, {
      id: profile.id,
      name: profile.name ?? 'OPERADOR',
      colorIndex: profile.colorIndex ?? 0,
      kills: profile.kills ?? 0,
      deaths: profile.deaths ?? 0,
      alive: true,
    });
  }

  remove(id) {
    this.entries.delete(id);
  }

  /** Applies a compact snapshot: kills + alive flag for everyone. */
  applySnapshot(rows) {
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      const id = row[ROW.id];
      const entry = this.entries.get(id);
      if (!entry) continue;
      entry.kills = row[ROW.kills];
      entry.alive = row[ROW.alive] === 1;
      if (id === this.localId) {
        this.health = row[ROW.health];
        this.alive = entry.alive;
      }
    }
  }

  registerDeath(victimId, killerId) {
    const victim = this.entries.get(victimId);
    if (victim) {
      victim.deaths += 1;
      victim.alive = false;
    }
    const killer = killerId ? this.entries.get(killerId) : null;
    if (killer) killer.kills += 1;
  }

  registerKill(killerId) {
    const killer = killerId ? this.entries.get(killerId) : null;
    if (killer) killer.kills += 1;
  }

  /** Replaces the whole table from an authoritative `scores` array. */
  applyScores(scores) {
    if (!Array.isArray(scores)) return;
    for (const score of scores) {
      this.add({ ...score, alive: this.entries.get(score.id)?.alive ?? true });
    }
  }

  /** Zeroes the counters when a fresh match begins. */
  resetForNewMatch() {
    this.phase = 'live';
    this.health = 100;
    this.alive = true;
    for (const entry of this.entries.values()) {
      entry.kills = 0;
      entry.deaths = 0;
      entry.alive = true;
    }
  }

  scores() {
    return [...this.entries.values()];
  }

  get playerCount() {
    return this.entries.size;
  }
}
