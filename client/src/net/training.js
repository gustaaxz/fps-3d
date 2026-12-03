/**
 * Browser-only training room used by the GitHub Pages build.
 *
 * It runs the same room, weapon, damage, and respawn rules as the Node server,
 * then adds a few stationary bots so the static-hosted game remains playable.
 */

import { Room } from '../../../server/room.js';
import { NET } from '../../../shared/config.js';

const BOT_NAMES = ['BOT-01', 'BOT-02', 'BOT-03'];
const BOT_THINK_MS = 120;
const BOT_SHOT_INTERVAL_MS = 2300;

export class TrainingClient {
  constructor() {
    this.listeners = new Map();
    this.statusListeners = new Set();
    this.room = null;
    this.localPlayer = null;
    this.localSocket = null;
    this.bots = [];
    this.botTimer = 0;
    this.lastStateSentAt = 0;
  }

  join(name) {
    this.close();

    this.room = new Room();
    this.emitStatus({ connected: true, local: true });

    this.localSocket = {
      readyState: 1,
      send: (raw) => {
        let message;
        try {
          message = JSON.parse(raw);
        } catch {
          return;
        }
        if (message.t === 'welcome') message.local = true;
        this.emit(message.t, message);
      },
    };

    this.localPlayer = this.room.addPlayer(this.localSocket, name);

    for (const [index, botName] of BOT_NAMES.entries()) {
      const socket = { readyState: 1, send() {} };
      const player = this.room.addPlayer(socket, botName);
      this.bots.push({ player, nextShotAt: Date.now() + 1200 + index * 700 });
    }

    this.room.start();
    this.botTimer = window.setInterval(() => this.updateBots(), BOT_THINK_MS);
  }

  close() {
    if (this.botTimer) window.clearInterval(this.botTimer);
    this.botTimer = 0;
    this.room?.stop();
    if (this.localSocket) this.localSocket.readyState = 3;
    this.room = null;
    this.localPlayer = null;
    this.localSocket = null;
    this.bots = [];
    this.lastStateSentAt = 0;
  }

  sendState(pos, yaw, pitch, crouch, now) {
    if (!this.room || !this.localPlayer) return;
    if (now - this.lastStateSentAt < 1000 / NET.clientSendRate) return;
    this.lastStateSentAt = now;
    this.room.handleMessage(this.localPlayer, {
      t: 'state',
      p: pos,
      yaw,
      pitch,
      crouch: crouch ? 1 : 0,
    });
  }

  sendShoot(dir) {
    this.send({ t: 'shoot', d: dir });
  }

  sendReload() {
    this.send({ t: 'reload' });
  }

  sendSwitch(weaponId) {
    this.send({ t: 'switch', w: weaponId });
  }

  tickPing() {}

  send(message) {
    if (this.room && this.localPlayer) this.room.handleMessage(this.localPlayer, message);
  }

  updateBots() {
    if (!this.room || !this.localPlayer?.alive) return;
    const now = Date.now();
    const target = this.localPlayer;

    for (const bot of this.bots) {
      const player = bot.player;
      if (!player.alive) continue;

      const dx = target.pos[0] - player.pos[0];
      const dy = target.pos[1] - player.pos[1];
      const dz = target.pos[2] - player.pos[2];
      const horizontal = Math.hypot(dx, dz);
      const distance = Math.hypot(dx, dy, dz);
      if (distance < 0.001) continue;

      const yaw = Math.atan2(-dx, -dz);
      const pitch = Math.atan2(dy, horizontal);
      this.room.handleMessage(player, {
        t: 'state',
        p: player.pos,
        yaw,
        pitch,
        crouch: 0,
      });

      if (player.ammo[player.weapon].mag <= 0 && !player.isReloading(now)) {
        this.room.handleMessage(player, { t: 'reload' });
      }

      if (now < bot.nextShotAt || player.isReloading(now)) continue;
      const length = Math.hypot(dx, dy, dz) || 1;
      this.room.handleMessage(player, {
        t: 'shoot',
        d: [dx / length, dy / length, dz / length],
      });
      bot.nextShotAt = now + BOT_SHOT_INTERVAL_MS + Math.random() * 900;
    }
  }

  on(type, handler) {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(handler);
    return () => set.delete(handler);
  }

  emit(type, payload) {
    const handlers = this.listeners.get(type);
    if (!handlers) return;
    for (const handler of handlers) {
      try {
        handler(payload);
      } catch (error) {
        console.error(`[training] handler for "${type}" failed`, error);
      }
    }
  }

  onStatus(handler) {
    this.statusListeners.add(handler);
    return () => this.statusListeners.delete(handler);
  }

  emitStatus(status) {
    for (const handler of this.statusListeners) handler(status);
  }
}
