/**
 * The game room: owns every connected player, runs the fixed tick loop,
 * resolves shots authoritatively and drives the match state machine.
 */

import { NET, MATCH, PLAYER, WEAPONS, WEAPON_ORDER, PLAYER_COLORS, publicWeaponTable } from '../shared/config.js';
import { STATIC_BOXES, SPAWN_POINTS, ARENA } from '../shared/arena.js';
import { GamePlayer } from './gamePlayer.js';
import { resolveShot } from './combat.js';

const MAX_MESSAGES_PER_SECOND = 400;
const MOVE_TOLERANCE = 8;

export class Room {
  constructor() {
    /** @type {Map<string, GamePlayer>} */
    this.players = new Map();
    this.nextId = 1;
    this.timer = null;
    this.phase = 'live';
    this.endsAt = Date.now() + MATCH.timeLimit * 1000;
    this.restartAt = 0;
    this.lastSnapshotAt = 0;
  }

  /* ------------------------------------------------------------- lifecycle */

  start() {
    if (this.timer) return;
    const interval = Math.round(1000 / NET.tickRate);
    this.timer = setInterval(() => this.tick(), interval);
    this.timer.unref?.();
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /* --------------------------------------------------------------- players */

  addPlayer(ws, rawName) {
    const id = `p${this.nextId++}`;
    const name = sanitizeName(rawName, id);
    const colorIndex = this.freeColorIndex();
    const player = new GamePlayer(id, name, colorIndex);
    player.spawn(this.pickSpawn());
    player.ws = ws;
    player.budget = { count: 0, since: Date.now() };
    this.players.set(id, player);

    this.send(player, {
      t: 'welcome',
      id,
      name,
      serverTime: Date.now(),
      tickRate: NET.tickRate,
      arena: { boxes: STATIC_BOXES, spawns: SPAWN_POINTS, meta: ARENA },
      match: { scoreLimit: MATCH.scoreLimit, timeLimit: MATCH.timeLimit, endsAt: this.endsAt, phase: this.phase },
      weapons: publicWeaponTable(),
      player: { id, name, colorIndex, pos: player.pos, yaw: player.yaw, color: PLAYER_COLORS[colorIndex] },
      roster: [...this.players.values()].filter((p) => p !== player).map((p) => p.profile()),
    });

    this.broadcast({ t: 'join', player: player.profile() }, id);
    this.send(player, { t: 'ammo', ...player.ammoState() });
    return player;
  }

  removePlayer(id) {
    const player = this.players.get(id);
    if (!player) return;
    this.players.delete(id);
    this.broadcast({ t: 'leave', id, name: player.name });
  }

  freeColorIndex() {
    const used = new Set([...this.players.values()].map((p) => p.colorIndex));
    for (let i = 0; i < PLAYER_COLORS.length; i++) if (!used.has(i)) return i;
    return this.players.size % PLAYER_COLORS.length;
  }

  /** Picks the spawn pad furthest from any living player. */
  pickSpawn() {
    const alive = [...this.players.values()].filter((p) => p.alive);
    let bestIndex = Math.floor(Math.random() * SPAWN_POINTS.length);
    let bestScore = -1;
    for (let i = 0; i < SPAWN_POINTS.length; i++) {
      const [x, , z] = SPAWN_POINTS[i];
      let nearest = Infinity;
      for (const p of alive) {
        const d = Math.hypot(p.pos[0] - x, p.pos[2] - z);
        if (d < nearest) nearest = d;
      }
      const score = nearest === Infinity ? 100 : nearest;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }
    return bestIndex;
  }

  /* ------------------------------------------------------------ messaging */

  send(player, payload) {
    if (!player.ws || player.ws.readyState !== 1) return;
    player.ws.send(JSON.stringify(payload));
  }

  broadcast(payload, exceptId = null) {
    const data = JSON.stringify(payload);
    for (const player of this.players.values()) {
      if (player.id === exceptId) continue;
      if (player.ws && player.ws.readyState === 1) player.ws.send(data);
    }
  }

  /* ------------------------------------------------------- message intake */

  handleMessage(player, msg) {
    if (!msg || typeof msg !== 'object') return;
    const now = Date.now();
    if (!this.allowMessage(player, now)) return;

    switch (msg.t) {
      case 'state':
        this.handleState(player, msg, now);
        break;
      case 'shoot':
        this.handleShoot(player, msg, now);
        break;
      case 'reload':
        if (player.beginReload(now)) this.send(player, { t: 'ammo', ...player.ammoState() });
        break;
      case 'switch':
        if (player.switchWeapon(msg.w, now)) {
          this.send(player, { t: 'ammo', ...player.ammoState() });
          this.broadcast({ t: 'weapon', id: player.id, w: player.weapon }, player.id);
        }
        break;
      case 'ping':
        this.send(player, { t: 'pong', ts: msg.ts, st: now });
        break;
      default:
        break;
    }
  }

  allowMessage(player, now) {
    const b = player.budget;
    if (now - b.since >= 1000) {
      b.since = now;
      b.count = 0;
    }
    b.count += 1;
    return b.count <= MAX_MESSAGES_PER_SECOND;
  }

  /** Applies a client-reported transform after basic sanity clamping. */
  handleState(player, msg, now) {
    const p = msg.p;
    if (!Array.isArray(p) || p.length !== 3) return;
    const next = p.map(Number);
    if (!next.every(Number.isFinite)) return;

    const dt = Math.max(0.008, (now - player.lastSeenAt) / 1000);
    const dx = next[0] - player.pos[0];
    const dy = next[1] - player.pos[1];
    const dz = next[2] - player.pos[2];
    const moved = Math.hypot(dx, dy, dz);
    const maxMove = Math.max(MOVE_TOLERANCE, NET.maxSpeed * dt * 3);

    if (moved > maxMove) {
      const k = maxMove / moved;
      next[0] = player.pos[0] + dx * k;
      next[1] = player.pos[1] + dy * k;
      next[2] = player.pos[2] + dz * k;
    }

    const limit = ARENA.halfExtent - 0.4;
    player.pos = [
      clamp(next[0], -limit, limit),
      clamp(next[1], ARENA.killPlaneY, 40),
      clamp(next[2], -limit, limit),
    ];
    player.yaw = Number(msg.yaw) || 0;
    player.pitch = clamp(Number(msg.pitch) || 0, -1.55, 1.55);
    player.crouch = Boolean(msg.crouch);
    player.height = player.crouch ? PLAYER.crouchHeight : PLAYER.height;
    player.lastSeenAt = now;
  }

  /* --------------------------------------------------------------- combat */

  handleShoot(player, msg, now) {
    if (this.phase !== 'live') return;
    if (!player.tryConsumeShot(now)) {
      this.send(player, { t: 'dry', mag: player.ammo[player.weapon].mag, weapon: player.weapon });
      return;
    }

    const dir = msg.d;
    if (!Array.isArray(dir) || dir.length !== 3 || !dir.every(Number.isFinite)) return;

    const { tracers, hits } = resolveShot({
      shooter: player,
      dir,
      players: this.players.values(),
    });

    this.broadcast({
      t: 'shot',
      by: player.id,
      w: player.weapon,
      tr: tracers,
    });

    let totalDamage = 0;
    let hitHead = false;

    for (const hit of hits) {
      const victim = hit.victim;
      if (!victim.alive) continue;
      const damage = Math.round(hit.damage);
      if (damage <= 0) continue;
      victim.health -= damage;
      totalDamage += damage;
      if (hit.head) hitHead = true;

      this.send(victim, {
        t: 'damaged',
        by: player.id,
        byName: player.name,
        amount: damage,
        from: player.pos,
        head: hit.head,
        health: Math.max(0, Math.round(victim.health)),
      });

      if (victim.health <= 0) {
        this.killPlayer(victim, player, player.weapon, hit.head);
      } else {
        this.send(victim, { t: 'health', hp: Math.round(victim.health) });
      }
    }

    this.send(player, {
      t: 'hitConfirm',
      hits: hits.length,
      damage: totalDamage,
      head: hitHead,
      mag: player.ammo[player.weapon].mag,
      weapon: player.weapon,
    });
  }

  killPlayer(victim, killer, weapon, head) {
    victim.alive = false;
    victim.health = 0;
    victim.registerDeath();
    victim.respawnAt = Date.now() + PLAYER.respawnDelay * 1000;

    if (killer && killer !== victim) killer.registerKill();

    this.broadcast({
      t: 'death',
      victim: { id: victim.id, name: victim.name, colorIndex: victim.colorIndex },
      killer: killer ? { id: killer.id, name: killer.name, colorIndex: killer.colorIndex } : null,
      weapon,
      head: Boolean(head),
      respawnIn: PLAYER.respawnDelay,
    });

    this.send(victim, { t: 'youDied', respawnIn: PLAYER.respawnDelay, killer: killer ? killer.name : null });

    if (killer && killer.kills >= MATCH.scoreLimit) this.endMatch(killer);
  }

  respawnPlayer(player) {
    if (player.alive) return;
    player.spawn(this.pickSpawn());
    this.broadcast({
      t: 'respawn',
      id: player.id,
      p: player.pos,
      yaw: player.yaw,
      hp: PLAYER.maxHealth,
    });
    this.send(player, { t: 'ammo', ...player.ammoState() });
    this.send(player, { t: 'youRespawned' });
  }

  /* ----------------------------------------------------------- match flow */

  scores() {
    return [...this.players.values()]
      .map((p) => ({ id: p.id, name: p.name, colorIndex: p.colorIndex, kills: p.kills, deaths: p.deaths }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  }

  endMatch(winner) {
    if (this.phase === 'over') return;
    this.phase = 'over';
    this.restartAt = Date.now() + 10000;
    this.broadcast({
      t: 'matchOver',
      winner: winner ? { id: winner.id, name: winner.name, kills: winner.kills } : null,
      scores: this.scores(),
      restartIn: 10,
    });
  }

  restartMatch() {
    this.phase = 'live';
    this.endsAt = Date.now() + MATCH.timeLimit * 1000;
    this.restartAt = 0;
    for (const player of this.players.values()) {
      player.kills = 0;
      player.deaths = 0;
      player.streak = 0;
      player.bestStreak = 0;
      player.spawn(this.pickSpawn());
      this.send(player, { t: 'ammo', ...player.ammoState() });
    }
    this.broadcast({
      t: 'matchStart',
      endsAt: this.endsAt,
      scores: this.scores(),
    });
    this.broadcast({ t: 'snap', ts: Date.now(), ps: this.snapshotRows() });
  }

  /* ------------------------------------------------------------ tick loop */

  tick() {
    const now = Date.now();

    for (const player of this.players.values()) {
      const reloaded = player.updateReload(now);
      if (reloaded) this.send(player, { t: 'ammo', ...player.ammoState() });

      if (!player.alive && player.respawnAt && now >= player.respawnAt) {
        this.respawnPlayer(player);
      }
      if (player.alive && player.pos[1] < ARENA.killPlaneY + 1) {
        this.killPlayer(player, null, 'void', false);
      }
    }

    if (this.phase === 'live' && now >= this.endsAt) {
      const leader = this.scores()[0];
      const winner = leader ? this.players.get(leader.id) : null;
      this.endMatch(winner ?? null);
    }
    if (this.phase === 'over' && this.restartAt && now >= this.restartAt) {
      this.restartMatch();
    }

    this.broadcast({ t: 'snap', ts: now, ps: this.snapshotRows(), left: Math.max(0, this.endsAt - now) });
  }

  snapshotRows() {
    const rows = [];
    for (const player of this.players.values()) rows.push(player.snapshot());
    return rows;
  }
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function sanitizeName(raw, fallback) {
  if (typeof raw !== 'string') return fallback.toUpperCase();
  const cleaned = raw.replace(/[^\p{L}\p{N}_\- ]/gu, '').trim().slice(0, 14);
  return cleaned.length >= 2 ? cleaned : fallback.toUpperCase();
}
