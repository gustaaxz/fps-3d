/**
 * WebSocket link to the authoritative game room.
 *
 * The client is deliberately thin: it sends its own transform, its aim and
 * "I pulled the trigger" intents, and renders whatever the server confirms.
 * All gameplay truth (damage, kills, ammo, respawns) arrives as events here.
 */

import { NET } from '../../../shared/config.js';

const PING_INTERVAL_MS = 2000;
const RECONNECT_MIN_MS = 1200;
const RECONNECT_MAX_MS = 8000;

export class NetClient {
  constructor(url = defaultUrl()) {
    this.url = url;
    this.ws = null;
    this.connected = false;
    this.joined = false;
    this.latency = 0;

    /** @type {Map<string, Set<(payload: any) => void>>} */
    this.listeners = new Map();
    /** @type {Set<(state: {connected: boolean, reason?: string}) => void>} */
    this.statusListeners = new Set();

    this.lastStateSentAt = 0;
    this.lastPingAt = 0;
    this.pendingPingTs = 0;
    this.reconnectDelay = RECONNECT_MIN_MS;
    this.reconnectTimer = 0;
    this.shouldReconnect = true;
    this.playerName = '';
  }

  /* ------------------------------------------------------------- lifecycle */

  connect() {
    if (this.ws && (this.ws.readyState === 0 || this.ws.readyState === 1)) return;
    this.clearReconnect();

    let socket;
    try {
      socket = new WebSocket(this.url);
    } catch {
      this.scheduleReconnect();
      return;
    }
    this.ws = socket;

    socket.addEventListener('open', () => {
      this.connected = true;
      this.reconnectDelay = RECONNECT_MIN_MS;
      this.emitStatus({ connected: true });
      if (this.playerName) this.send({ t: 'join', name: this.playerName });
    });

    socket.addEventListener('message', (event) => {
      let payload;
      try {
        payload = JSON.parse(event.data);
      } catch {
        return;
      }
      this.handleMessage(payload);
    });

    socket.addEventListener('close', () => {
      this.connected = false;
      this.joined = false;
      this.emitStatus({ connected: false, reason: 'connection lost' });
      this.scheduleReconnect();
    });

    socket.addEventListener('error', () => {
      if (!this.connected) this.emitStatus({ connected: false, reason: 'cannot reach server' });
    });
  }

  /** Stops reconnection attempts and closes the socket (leave the match). */
  close() {
    this.shouldReconnect = false;
    this.clearReconnect();
    this.joined = false;
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connected = false;
  }

  scheduleReconnect() {
    if (!this.shouldReconnect || this.reconnectTimer) return;
    this.reconnectTimer = window.setTimeout(() => {
      this.reconnectTimer = 0;
      this.reconnectDelay = Math.min(RECONNECT_MAX_MS, this.reconnectDelay * 1.7);
      this.connect();
    }, this.reconnectDelay);
  }

  clearReconnect() {
    if (this.reconnectTimer) window.clearTimeout(this.reconnectTimer);
    this.reconnectTimer = 0;
  }

  /* ------------------------------------------------------------------ send */

  send(payload) {
    if (!this.ws || this.ws.readyState !== 1) return false;
    this.ws.send(JSON.stringify(payload));
    return true;
  }

  join(name) {
    this.playerName = name;
    this.shouldReconnect = true;
    if (!this.connected) {
      this.connect();
      return;
    }
    this.send({ t: 'join', name });
  }

  /**
   * Pushes the local transform, rate limited to the configured send rate.
   * @param {number[]} pos
   * @param {number} yaw
   * @param {number} pitch
   * @param {boolean} crouch
   * @param {number} now performance.now()
   */
  sendState(pos, yaw, pitch, crouch, now) {
    const minGap = 1000 / NET.clientSendRate;
    if (now - this.lastStateSentAt < minGap) return;
    this.lastStateSentAt = now;
    this.send({
      t: 'state',
      p: [round(pos[0]), round(pos[1]), round(pos[2])],
      yaw: round(yaw, 3),
      pitch: round(pitch, 3),
      crouch: crouch ? 1 : 0,
    });
  }

  sendShoot(dir) {
    this.send({ t: 'shoot', d: [round(dir[0], 4), round(dir[1], 4), round(dir[2], 4)] });
  }

  sendReload() {
    this.send({ t: 'reload' });
  }

  sendSwitch(weaponId) {
    this.send({ t: 'switch', w: weaponId });
  }

  /** Round-trip measurement, called from the render loop. */
  tickPing(now) {
    if (!this.connected) return;
    if (now - this.lastPingAt < PING_INTERVAL_MS) return;
    this.lastPingAt = now;
    this.pendingPingTs = now;
    this.send({ t: 'ping', ts: round(now, 0) });
  }

  /* --------------------------------------------------------------- receive */

  handleMessage(msg) {
    if (!msg || typeof msg !== 'object') return;

    if (msg.t === 'welcome') {
      this.joined = true;
      this.emitStatus({ connected: true, joined: true });
    } else if (msg.t === 'pong') {
      this.latency = Math.max(0, round(performance.now() - msg.ts, 0));
      this.emit('latency', { ms: this.latency });
      return;
    }

    this.emit(msg.t, msg);
  }

  /* ---------------------------------------------------------------- events */

  /** @param {string} type message type, or a synthetic event such as 'close' */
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
    const set = this.listeners.get(type);
    if (!set) return;
    for (const handler of set) {
      try {
        handler(payload);
      } catch (err) {
        console.error(`[net] handler for "${type}" failed`, err);
      }
    }
  }

  onStatus(handler) {
    this.statusListeners.add(handler);
    return () => this.statusListeners.delete(handler);
  }

  emitStatus(status) {
    for (const handler of this.statusListeners) {
      try {
        handler(status);
      } catch {
        /* status listeners must never break the loop */
      }
    }
  }
}

function defaultUrl() {
  const scheme = location.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${location.host}/ws`;
}

function round(value, decimals = 2) {
  const f = 10 ** decimals;
  return Math.round(value * f) / f;
}
