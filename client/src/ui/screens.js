/**
 * Shell screens: boot splash, main menu and the pause overlay.
 *
 * This module knows nothing about the game loop — it turns DOM interactions
 * into callbacks (`onPlay`, `onResume`, `onLeave`) and exposes small setters the
 * orchestrator uses to keep the shell in sync with the connection state.
 */

import { MATCH } from '../../../shared/config.js';

const NAME_STORAGE_KEY = 'neon-breach.callsign';
const HEALTH_POLL_MS = 4000;
const SENSITIVITY_BASELINE = 0.0022;

export class Screens {
  /**
   * @param {{onPlay: (name: string) => void, onResume: () => void, onLeave: () => void}} handlers
   */
  constructor(handlers) {
    this.handlers = handlers;
    this.trainingMode = Boolean(handlers.trainingMode);
    const byId = (id) => document.getElementById(id);

    this.boot = byId('boot');
    this.menu = byId('menu');
    this.pause = byId('pause');

    this.form = byId('join-form');
    this.nameInput = byId('name-input');
    this.playButton = byId('play-button');
    this.menuStatus = byId('menu-status');
    this.menuPlayerCount = byId('menu-player-count');
    this.menuScoreLimit = byId('menu-score-limit');

    this.connDot = byId('conn-dot');
    this.connLabel = byId('conn-label');

    this.resumeButton = byId('resume-button');
    this.leaveButton = byId('leave-button');
    this.sensValue = byId('sens-value');
    this.volValue = byId('vol-value');

    if (this.menuScoreLimit) this.menuScoreLimit.textContent = String(MATCH.scoreLimit);

    this.sensitivity = SENSITIVITY_BASELINE;
    this.volume = 0.7;
    this.healthPollTimer = 0;
    this.healthPollActive = false;

    this.bind();
  }

  bind() {
    this.form?.addEventListener('submit', (event) => {
      event.preventDefault();
      this.submitJoin();
    });

    this.resumeButton?.addEventListener('click', () => this.handlers.onResume());
    this.leaveButton?.addEventListener('click', () => this.handlers.onLeave());

    // Enter on the name field should join, Escape should return to the menu.
    this.nameInput?.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        event.preventDefault();
        this.submitJoin();
      }
    });

    const stored = safeRead(NAME_STORAGE_KEY);
    if (stored && this.nameInput) this.nameInput.value = stored;
  }

  submitJoin() {
    const raw = (this.nameInput?.value ?? '').trim();
    if (raw.length < 2) {
      this.setStatus('CODINOME PRECISA DE 2+ CARACTERES', true);
      this.nameInput?.focus();
      return;
    }
    const name = raw.slice(0, 14);
    safeWrite(NAME_STORAGE_KEY, name);
    this.setStatus('CONECTANDO…', false);
    this.setPlayEnabled(false);
    this.handlers.onPlay(name);
  }

  /* ---------------------------------------------------------------- screens */

  fadeBoot() {
    if (!this.boot) return;
    this.boot.classList.add('fade-out');
    window.setTimeout(() => this.boot?.classList.add('hidden'), 460);
  }

  showMenu() {
    this.menu?.classList.remove('hidden');
    if (this.trainingMode) {
      this.setConnection(true, 'treino local · 3 bots');
      this.setPlayerCount(4);
      return;
    }
    this.startHealthPolling();
  }

  hideMenu() {
    this.menu?.classList.add('hidden');
    this.stopHealthPolling();
  }

  showPause() {
    this.pause?.classList.remove('hidden');
    this.updateStatsLabels();
  }

  hidePause() {
    this.pause?.classList.add('hidden');
  }

  get pauseVisible() {
    return Boolean(this.pause) && !this.pause.classList.contains('hidden');
  }

  /* ------------------------------------------------------------- connection */

  /**
   * @param {boolean} online
   * @param {string} [label]
   */
  setConnection(online, label) {
    this.connDot?.classList.toggle('ok', online);
    this.connDot?.classList.toggle('bad', !online);
    if (this.connLabel && label) this.connLabel.textContent = label;
  }

  setStatus(message, isError = false) {
    if (!this.menuStatus) return;
    this.menuStatus.textContent = message;
    this.menuStatus.classList.toggle('error', isError);
  }

  setPlayEnabled(enabled) {
    if (this.playButton) this.playButton.disabled = !enabled;
  }

  setPlayerCount(count) {
    if (this.menuPlayerCount) this.menuPlayerCount.textContent = String(Math.max(0, count));
  }

  /* ------------------------------------------------------------------ stats */

  setSensitivity(sensitivity) {
    this.sensitivity = sensitivity;
    this.updateStatsLabels();
  }

  setVolume(volume) {
    this.volume = volume;
    this.updateStatsLabels();
  }

  updateStatsLabels() {
    if (this.sensValue) {
      const ratio = (this.sensitivity ?? SENSITIVITY_BASELINE) / SENSITIVITY_BASELINE;
      this.sensValue.textContent = ratio.toFixed(1);
    }
    if (this.volValue) {
      this.volValue.textContent = `${Math.round((this.volume ?? 0.7) * 100)}%`;
    }
  }

  /* --------------------------------------------------------- lobby polling */

  /**
   * The server already exposes /health, so the menu can show a real player
   * count before the user has joined the room.
   */
  startHealthPolling() {
    if (this.healthPollActive) return;
    this.healthPollActive = true;
    const poll = async () => {
      if (!this.healthPollActive) return;
      try {
        const response = await fetch('/health', { cache: 'no-store' });
        if (response.ok) {
          const data = await response.json();
          this.setPlayerCount(data.players ?? 0);
          this.setConnection(true, `servidor online · ${data.phase ?? 'live'}`);
        } else {
          this.setConnection(false, 'servidor indisponível');
        }
      } catch {
        this.setConnection(false, 'servidor indisponível');
      }
      if (this.healthPollActive) this.healthPollTimer = window.setTimeout(poll, HEALTH_POLL_MS);
    };
    poll();
  }

  stopHealthPolling() {
    this.healthPollActive = false;
    window.clearTimeout(this.healthPollTimer);
    this.healthPollTimer = 0;
  }
}

function safeRead(key) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWrite(key, value) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* private mode: the call sign just will not be remembered */
  }
}
