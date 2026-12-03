/**
 * HUD controller.
 *
 * Owns every readout layered over the 3D view: vitals, ammo, crosshair, kill
 * feed, scoreboard, damage indicators and the end-of-match screens. All writes
 * go through cached element references and are diffed, so the render loop can
 * call `setHealth` every frame without touching the DOM needlessly.
 */

import { PLAYER_COLORS, MATCH } from '../../../shared/config.js';

const KILLFEED_LIMIT = 5;
const LOW_HEALTH = 32;

export class Hud {
  constructor() {
    const byId = (id) => document.getElementById(id);

    this.root = byId('hud');
    this.timer = byId('match-timer');
    this.clock = this.timer?.closest('.match-clock') ?? null;

    this.scoreStrip = byId('score-strip');
    this.killfeed = byId('killfeed');

    this.crosshair = byId('crosshair');
    this.hitmarker = byId('hitmarker');

    this.healthValue = byId('health-value');
    this.healthFill = byId('health-fill');
    this.healthBlock = this.healthValue?.closest('.health-block') ?? null;

    this.weaponName = byId('weapon-name');
    this.ammoMag = byId('ammo-mag');
    this.ammoReserve = byId('ammo-reserve');
    this.reloadFill = byId('reload-fill');
    this.reloadBar = this.reloadFill?.parentElement ?? null;
    this.weaponSlots = byId('weapon-slots');

    this.damageIndicators = byId('damage-indicators');
    this.damageFlash = byId('damage-flash');

    this.respawnOverlay = byId('respawn-overlay');
    this.killerName = byId('killer-name');
    this.respawnCounter = byId('respawn-counter');

    this.scoreboard = byId('scoreboard');
    this.scoreboardBody = byId('scoreboard-body');
    this.scoreboardPlayers = byId('scoreboard-players');
    this.scoreboardMeta = byId('scoreboard-meta');
    this.pingValue = byId('ping-value');

    this.matchOver = byId('match-over');
    this.matchOverTitle = byId('match-over-title');
    this.matchOverSub = byId('match-over-sub');
    this.restartCounter = byId('restart-counter');

    this.hintLine = byId('hint-line');
    this.toastEl = byId('toast');
    this.toastTimer = 0;

    this.lastHealth = -1;
    this.lastMag = -1;
    this.lastReserve = -1;
    this.lastSpreadDeg = -1;
    this.lastTimerText = '';
    this.slotButtons = new Map();
    this.feedRows = [];
  }

  /* ------------------------------------------------------------- visibility */

  show() {
    this.root?.classList.remove('hidden');
    this.root?.setAttribute('aria-hidden', 'false');
  }

  hide() {
    this.root?.classList.add('hidden');
    this.root?.setAttribute('aria-hidden', 'true');
  }

  /* ----------------------------------------------------------------- vitals */

  /** @param {number} hp */
  setHealth(hp) {
    const value = Math.max(0, Math.round(hp));
    if (value === this.lastHealth) return;
    this.lastHealth = value;

    if (this.healthValue) this.healthValue.textContent = String(value);
    if (this.healthFill) this.healthFill.style.width = `${Math.min(100, value)}%`;
    this.healthBlock?.classList.toggle('low', value > 0 && value <= LOW_HEALTH);
  }

  /* ------------------------------------------------------------------- ammo */

  /**
   * @param {{weapon: string, name: string, mag: number, reserve: number}} state
   */
  setAmmo(state) {
    if (this.weaponName && this.weaponName.textContent !== state.name) {
      this.weaponName.textContent = state.name;
    }

    if (state.mag !== this.lastMag) {
      this.lastMag = state.mag;
      if (this.ammoMag) {
        this.ammoMag.textContent = String(state.mag);
        this.ammoMag.classList.toggle('empty', state.mag <= 0);
      }
    }

    if (state.reserve !== this.lastReserve) {
      this.lastReserve = state.reserve;
      if (this.ammoReserve) this.ammoReserve.textContent = String(state.reserve);
    }
  }

  /** Builds the 1 / 2 slot chips once the weapon table is known. */
  setLoadout(order, activeId) {
    if (!this.weaponSlots) return;
    this.weaponSlots.textContent = '';
    this.slotButtons.clear();

    order.forEach((id, index) => {
      const slot = document.createElement('span');
      slot.className = 'slot';
      slot.textContent = `${index + 1} ${id.toUpperCase()}`;
      this.weaponSlots.appendChild(slot);
      this.slotButtons.set(id, slot);
    });

    this.setActiveWeapon(activeId);
  }

  setActiveWeapon(activeId) {
    for (const [id, slot] of this.slotButtons) {
      slot.classList.toggle('active', id === activeId);
    }
  }

  /**
   * @param {number | null} progress 0..1 while reloading, null when idle
   */
  setReload(progress) {
    const active = progress !== null;
    this.reloadBar?.classList.toggle('active', active);
    if (this.reloadFill) {
      this.reloadFill.style.width = active ? `${Math.round(progress * 100)}%` : '0%';
    }
  }

  /* -------------------------------------------------------------- crosshair */

  /** @param {number} spreadRadians cone half-angle from the weapon system */
  setSpread(spreadRadians) {
    const degrees = Math.min(46, 4 + ((spreadRadians * 180) / Math.PI) * 9);
    const rounded = Math.round(degrees * 10) / 10;
    if (rounded === this.lastSpreadDeg || !this.crosshair) return;
    this.lastSpreadDeg = rounded;
    this.crosshair.style.setProperty('--spread', `${rounded}px`);
  }

  /** @param {boolean} headshot */
  flashHitmarker(headshot = false) {
    if (!this.hitmarker) return;
    this.hitmarker.classList.remove('show', 'head');
    // force a reflow so the animation can restart on rapid hits
    void this.hitmarker.offsetWidth;
    this.hitmarker.classList.toggle('head', headshot);
    this.hitmarker.classList.add('show');
    this.crosshair?.classList.add('hit');
    window.setTimeout(() => this.crosshair?.classList.remove('hit'), 120);
  }

  /* ----------------------------------------------------------------- damage */

  /**
   * Directional damage marker.
   * @param {number} amount damage taken
   * @param {number[]} fromPos world position the shot came from
   * @param {number[]} cameraPos local eye position
   * @param {number} yaw local camera yaw in radians
   */
  showDamage(amount, fromPos, cameraPos, yaw) {
    if (this.damageFlash) {
      this.damageFlash.classList.add('hit');
      window.setTimeout(() => this.damageFlash?.classList.remove('hit'), 90);
    }

    if (!this.damageIndicators || !fromPos) return;

    const dx = fromPos[0] - cameraPos[0];
    const dz = fromPos[2] - cameraPos[2];
    const sourceYaw = Math.atan2(-dx, -dz);
    let relative = sourceYaw - yaw;
    while (relative > Math.PI) relative -= Math.PI * 2;
    while (relative < -Math.PI) relative += Math.PI * 2;

    const arrow = document.createElement('span');
    arrow.className = 'dmg-arrow';
    arrow.style.transform = `rotate(${-relative}rad)`;
    if (amount >= 30) arrow.style.opacity = '1';
    this.damageIndicators.appendChild(arrow);

    window.setTimeout(() => arrow.remove(), 1200);
  }

  /* ------------------------------------------------------------------ timer */

  /** @param {number} millisecondsLeft */
  setTimer(millisecondsLeft) {
    const totalSeconds = Math.max(0, Math.ceil(millisecondsLeft / 1000));
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    const text = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
    if (text === this.lastTimerText) return;
    this.lastTimerText = text;
    if (this.timer) this.timer.textContent = text;
    this.clock?.classList.toggle('urgent', totalSeconds <= 30);
  }

  /* ------------------------------------------------------------------ toast */

  toast(message, duration = 2200) {
    if (!this.toastEl) return;
    this.toastEl.textContent = message;
    this.toastEl.classList.remove('hidden');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl?.classList.add('hidden'), duration);
  }

  /* --------------------------------------------------------------- killfeed */

  /**
   * @param {{killerName?: string|null, victimName: string, weapon: string, head: boolean}} entry
   */
  pushKill(entry) {
    if (!this.killfeed) return;

    const row = document.createElement('li');

    if (entry.killerName) {
      const killer = document.createElement('span');
      killer.className = 'feed-name';
      killer.textContent = entry.killerName;
      row.appendChild(killer);
    }

    const weapon = document.createElement('span');
    weapon.className = 'feed-weapon';
    weapon.textContent = weaponLabel(entry.weapon);
    row.appendChild(weapon);

    const victim = document.createElement('span');
    victim.className = 'feed-name';
    victim.textContent = entry.victimName;
    row.appendChild(victim);

    if (entry.head) {
      const head = document.createElement('span');
      head.className = 'feed-head';
      head.textContent = 'HS';
      row.appendChild(head);
    }

    this.killfeed.prepend(row);
    this.feedRows.push(row);

    while (this.feedRows.length > KILLFEED_LIMIT) {
      const oldest = this.feedRows.shift();
      oldest?.remove();
    }

    window.setTimeout(() => {
      row.classList.add('leaving');
      window.setTimeout(() => {
        row.remove();
        this.feedRows = this.feedRows.filter((r) => r !== row);
      }, 360);
    }, MATCH.killFeedTtl * 1000);
  }

  clearFeed() {
    for (const row of this.feedRows) row.remove();
    this.feedRows = [];
  }
/* ------------------------------------------------------------ scoreboard */

  /**
   * Rebuilds the TAB scoreboard and the compact score strip above the crosshair.
   * @param {Array<{id: string, name: string, colorIndex: number, kills: number, deaths: number, alive: boolean}>} entries
   * @param {string} localId
   * @param {string} [phase]
   */
  setScores(entries, localId, phase = 'live') {
    const sorted = [...entries].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);

    if (this.scoreboardBody) {
      this.scoreboardBody.textContent = '';
      sorted.forEach((entry, index) => {
        const row = document.createElement('tr');
        if (entry.id === localId) row.classList.add('is-you');
        if (!entry.alive) row.classList.add('is-dead');

        row.appendChild(cell('sb-rank', String(index + 1)));

        const nameCell = document.createElement('td');
        const nameWrap = document.createElement('span');
        nameWrap.className = 'sb-name';

        const swatch = document.createElement('span');
        swatch.className = 'sb-swatch';
        swatch.style.background = colorHex(entry.colorIndex);
        nameWrap.appendChild(swatch);
        nameWrap.appendChild(textNode('span', entry.name));

        if (entry.id === localId) {
          const you = textNode('span', 'VOCÊ');
          you.className = 'sb-you';
          nameWrap.appendChild(you);
        }

        nameCell.appendChild(nameWrap);
        row.appendChild(nameCell);

        row.appendChild(cell('sb-kills', String(entry.kills)));
        row.appendChild(cell('sb-deaths', String(entry.deaths)));

        const kd = entry.deaths === 0 ? entry.kills.toFixed(1) : (entry.kills / entry.deaths).toFixed(2);
        row.appendChild(cell('sb-kd', kd));

        this.scoreboardBody.appendChild(row);
      });
    }

    if (this.scoreboardPlayers) {
      this.scoreboardPlayers.textContent = `${sorted.length} ${sorted.length === 1 ? 'operador' : 'operadores'}`;
    }
    if (this.scoreboardMeta) {
      this.scoreboardMeta.textContent =
        phase === 'over' ? 'FIM DA PARTIDA' : `DEATHMATCH · ${MATCH.scoreLimit} ABATES`;
    }

    this.renderScoreStrip(sorted, localId);
  }

  /**
   * @param {Array<{id: string, name: string, colorIndex: number, kills: number, alive: boolean}>} sorted
   * @param {string} localId
   */
  renderScoreStrip(sorted, localId) {
    if (!this.scoreStrip) return;
    this.scoreStrip.textContent = '';

    for (const entry of sorted.slice(0, 8)) {
      const chip = document.createElement('span');
      chip.className = 'score-chip';
      if (entry.id === localId) chip.classList.add('is-you');
      if (!entry.alive) chip.classList.add('is-dead');
      chip.style.setProperty('--chip-color', colorHex(entry.colorIndex));

      const name = textNode('span', entry.name);
      name.className = 'chip-name';
      chip.appendChild(name);

      const kills = textNode('span', String(entry.kills));
      kills.className = 'chip-kills';
      chip.appendChild(kills);

      this.scoreStrip.appendChild(chip);
    }
  }

  setScoreboardVisible(visible) {
    this.scoreboard?.classList.toggle('hidden', !visible);
  }

  get scoreboardVisible() {
    return Boolean(this.scoreboard) && !this.scoreboard.classList.contains('hidden');
  }

  /** @param {number} ms */
  setPing(ms) {
    if (this.pingValue) this.pingValue.textContent = ms > 0 ? String(Math.round(ms)) : '—';
  }
/* --------------------------------------------------------------- respawn */

  /**
   * @param {string | null} killerName
   * @param {number} seconds
   */
  showRespawn(killerName, seconds = 3) {
    if (this.killerName) this.killerName.textContent = killerName ? killerName.toUpperCase() : 'O VAZIO';
    if (this.respawnCounter) this.respawnCounter.textContent = String(Math.max(0, Math.ceil(seconds)));
    this.respawnOverlay?.classList.add('visible');
  }

  setRespawnCountdown(seconds) {
    if (this.respawnCounter) this.respawnCounter.textContent = String(Math.max(0, Math.ceil(seconds)));
  }

  hideRespawn() {
    this.respawnOverlay?.classList.remove('visible');
  }

  /* ------------------------------------------------------------- match over */

  /**
   * @param {{won: boolean, title: string, subtitle: string, restartIn: number}} state
   */
  showMatchOver(state) {
    if (this.matchOverTitle) this.matchOverTitle.textContent = state.title;
    if (this.matchOverSub) this.matchOverSub.textContent = state.subtitle;
    if (this.restartCounter) this.restartCounter.textContent = String(Math.max(0, Math.ceil(state.restartIn)));
    this.matchOver?.classList.toggle('lost', !state.won);
    this.matchOver?.classList.remove('hidden');
  }

  setRestartCountdown(seconds) {
    if (this.restartCounter) this.restartCounter.textContent = String(Math.max(0, Math.ceil(seconds)));
  }

  hideMatchOver() {
    this.matchOver?.classList.add('hidden');
    this.matchOver?.classList.remove('lost');
  }

  /** Clears every transient readout — used on respawn and between matches. */
  resetForMatch() {
    this.hideMatchOver();
    this.hideRespawn();
    this.setScoreboardVisible(false);
    this.setReload(null);
    this.clearFeed();
    this.lastHealth = -1;
    this.lastMag = -1;
    this.lastReserve = -1;
  }
}

/** @param {string} className @param {string} text */
function cell(className, text) {
  const td = document.createElement('td');
  td.className = className;
  td.textContent = text;
  return td;
}

/** @param {string} tag @param {string} text */
function textNode(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

/** @param {number} index */
function colorHex(index) {
  const palette = PLAYER_COLORS[index % PLAYER_COLORS.length] ?? PLAYER_COLORS[0];
  return `#${palette.body.toString(16).padStart(6, '0')}`;
}

/** Short weapon tag used in the kill feed. @param {string} id */
function weaponLabel(id) {
  switch (id) {
    case 'rifle':
      return 'VK-9';
    case 'shotgun':
      return 'BR-12';
    case 'void':
      return 'QUEDA';
    default:
      return String(id ?? '').toUpperCase();
  }
}
