/**
 * NEON BREACH — client entry point.
 *
 * Brings together the renderer, the arena, the first-person controller, the
 * network link and the HUD. The local player is client-authoritative for its own
 * transform, everything else (damage, kills, ammo, respawns) is decided by the
 * server and reflected here.
 */

import { PLAYER, publicWeaponTable } from '../../shared/config.js';

import { createRenderer, resize } from './engine/renderer.js';
import { buildArena, updateArenaEffects } from './engine/arena.js';
import { Effects } from './engine/effects.js';
import { ViewModel } from './player/viewModel.js';
import { InputManager } from './player/input.js';
import { PlayerController } from './player/controller.js';
import { NetClient } from './net/connection.js';
import { TrainingClient } from './net/training.js';
import { Sfx } from './audio/sfx.js';
import { WeaponSystem } from './game/weaponSystem.js';
import { RemotePlayers } from './game/remotes.js';
import { MatchState } from './game/matchState.js';
import { CombatEffects } from './game/combatEffects.js';
import { Hud } from './ui/hud.js';
import { Screens } from './ui/screens.js';

const MAX_DELTA = 0.05;
const MENU_ORBIT_RADIUS = 15;
const MENU_ORBIT_HEIGHT = 4.6;
const MENU_ORBIT_SPEED = 0.07;
const MUZZLE_FORWARD = 0.52;
const MUZZLE_RIGHT = 0.2;
const MUZZLE_DOWN = 0.14;
const VOLUME_STEP = 0.1;
const pageParams = new URLSearchParams(location.search);
const pageServerUrl = pageParams.get('server');
const TRAINING_MODE = !pageServerUrl && (
  document.querySelector('meta[name="neon-breach-mode"]')?.content === 'training'
  || pageParams.get('mode') === 'training'
);

/* ------------------------------------------------------------- boot pieces */

const canvas = document.getElementById('game');
const { renderer, scene, camera } = createRenderer(canvas);
const arena = buildArena(scene);
const effects = new Effects(scene);
const viewModel = new ViewModel();
const input = new InputManager(canvas);
const controller = new PlayerController(camera, arena.colliders);
const sfx = new Sfx();
const hud = new Hud();
const weapons = new WeaponSystem(publicWeaponTable());

/** @type {NetClient | null} */
let net = null;
/** @type {RemotePlayers | null} */
let remotes = null;
/** @type {MatchState | null} */
let match = null;
/** @type {CombatEffects | null} */
let combat = null;

let localId = null;
let localName = '';
let state = 'boot';
let alive = true;
let health = PLAYER.maxHealth;
let respawnDeadline = 0;
let lastFrame = performance.now();
let menuClock = 0;
let wasFiring = false;

const screens = new Screens({
  onPlay: startJoin,
  onResume: resumeMatch,
  onLeave: leaveMatch,
  trainingMode: TRAINING_MODE,
});

/* ------------------------------------------------------------------- join */

function startJoin(name) {
  localName = name;
  sfx.unlock();
  screens.setVolume(sfx.volume);
  screens.setSensitivity(input.sensitivity);
  screens.setPlayEnabled(false);
  screens.setStatus(TRAINING_MODE ? 'INICIANDO TREINO LOCAL…' : 'ENTRANDO NA ARENA…', false);

  if (!net) {
    net = TRAINING_MODE ? new TrainingClient() : new NetClient(pageServerUrl || undefined);
    wireNetwork(net);
  }
  net.join(name);
}
/* --------------------------------------------------------------- network */

function wireNetwork(client) {
  client.onStatus((update) => {
    if (update.local) {
      screens.setConnection(true, 'treino local · bots ativos');
      return;
    }
    if (!update.connected) {
      screens.setPlayEnabled(true);
      screens.setStatus(update.reason ? `SEM CONEXÃO · ${update.reason.toUpperCase()}` : 'SEM CONEXÃO', true);
      if (state === 'playing') {
        pauseMatch();
        hud.toast('CONEXÃO PERDIDA — RECONECTANDO');
      }
      return;
    }
    if (update.joined) return;
    screens.setStatus('SERVIDOR ENCONTRADO', false);
  });

  client.on('welcome', handleWelcome);
  client.on('join', handleJoin);
  client.on('leave', handleLeave);
  client.on('snap', handleSnapshot);
  client.on('shot', handleShot);
  client.on('damaged', handleDamaged);
  client.on('hitConfirm', handleHitConfirm);
  client.on('health', handleHealth);
  client.on('death', handleDeath);
  client.on('youDied', handleYouDied);
  client.on('respawn', handleRespawn);
  client.on('youRespawned', handleYouRespawned);
  client.on('ammo', handleAmmo);
  client.on('dry', handleDry);
  client.on('matchOver', handleMatchOver);
  client.on('matchStart', handleMatchStart);
  client.on('latency', (payload) => hud.setPing(payload.ms));
}

function handleWelcome(msg) {
  // A reconnect delivers a second welcome: drop the previous avatars first so
  // they do not stack up in the scene.
  remotes?.clear();
  localId = msg.id;
  localName = msg.name ?? localName;

  remotes = new RemotePlayers(scene, localId);
  match = new MatchState(localId);
  combat = new CombatEffects({ effects, sfx, remotes });

  match.add({ id: msg.id, name: localName, colorIndex: msg.player?.colorIndex ?? 0 });
  for (const profile of msg.roster ?? []) {
    match.add(profile);
    remotes.add(profile);
  }

  const spawn = msg.player?.pos ?? [0, 0, 0];
  controller.spawnAt(spawn[0], spawn[1], spawn[2], msg.player?.yaw ?? 0);

  weapons.reset();
  health = PLAYER.maxHealth;
  alive = true;
  respawnDeadline = 0;

  hud.resetForMatch();
  hud.setLoadout(weapons.order, weapons.weapon);
  hud.setScores(match.scores(), localId, match.phase);
  hud.setHealth(health);
  hud.show();
  viewModel.setWeapon(weapons.weapon);
  viewModel.setVisible(true);

  screens.hideMenu();
  screens.hidePause();
  screens.setPlayEnabled(true);
  screens.setStatus('', false);

  if (msg.match?.endsAt) hud.setTimer(Math.max(0, msg.match.endsAt - Date.now()));

  state = 'playing';
  input.requestLock();
  // Pointer lock needs a user gesture. If the handshake outlived the browser's
  // activation window, fall back to the pause card so one click resumes play.
  window.setTimeout(() => {
    if (state === 'playing' && !input.locked) pauseMatch();
  }, 900);
  hud.toast(msg.local ? 'TREINO LOCAL · BOTS ATIVOS' : `BEM-VINDO, ${localName.toUpperCase()}`, 2600);
}

function handleJoin(msg) {
  if (!msg?.player) return;
  match?.add(msg.player);
  remotes?.add(msg.player);
  hud.toast(`${msg.player.name} ENTROU`, 1800);
}

function handleLeave(msg) {
  if (!msg?.id) return;
  match?.remove(msg.id);
  remotes?.remove(msg.id);
  if (msg.name) hud.toast(`${msg.name} SAIU`, 1800);
}

function handleSnapshot(msg) {
  if (!remotes || !match) return;

  remotes.applySnapshot(msg.ps);
  match.applySnapshot(msg.ps);

  if (typeof msg.left === 'number') hud.setTimer(msg.left);

  // The server moved us (match restart); adopt its spawn point.
  if (awaitServerSpawn) {
    for (const row of msg.ps ?? []) {
      if (row[0] !== localId) continue;
      controller.spawnAt(row[1], row[2], row[3], row[4]);
      awaitServerSpawn = false;
      break;
    }
  }

  const signature = scoreSignature();
  if (signature !== lastScoreSignature) {
    lastScoreSignature = signature;
    hud.setScores(match.scores(), localId, match.phase);
  }
}

function handleShot(msg) {
  combat?.remoteShot(msg, controller.eyePosition(), localId);
}

function handleDamaged(msg) {
  health = typeof msg.health === 'number' ? msg.health : Math.max(0, health - (msg.amount ?? 0));
  hud.setHealth(health);
  hud.showDamage(msg.amount ?? 0, msg.from, controller.eyePosition(), controller.yaw);
  sfx.hurt(msg.amount ?? 8);
}

function handleHitConfirm(msg) {
  if (msg.hits > 0) {
    hud.flashHitmarker(Boolean(msg.head));
    sfx.hitmarker(Boolean(msg.head));
  }
  if (typeof msg.mag === 'number' && msg.weapon === weapons.weapon) {
    weapons.syncFromServer({ mag: msg.mag });
  }
}

function handleHealth(msg) {
  if (typeof msg.hp !== 'number') return;
  health = msg.hp;
  hud.setHealth(health);
}

function handleDeath(msg) {
  const victim = msg.victim ?? {};
  const killer = msg.killer ?? null;
  match?.registerDeath(victim.id, killer?.id ?? null);
  hud.pushKill({
    killerName: killer?.name ?? null,
    victimName: victim.name ?? 'OPERADOR',
    weapon: msg.weapon ?? 'rifle',
    head: Boolean(msg.head),
  });
  if (killer?.id === localId && victim.id !== localId) sfx.hitmarker(true);
}

function handleYouDied(msg) {
  alive = false;
  health = 0;
  controller.setAlive(false);
  viewModel.setVisible(false);
  hud.setHealth(0);
  hud.showRespawn(msg.killer ?? null, msg.respawnIn ?? PLAYER.respawnDelay);
  respawnDeadline = performance.now() + (msg.respawnIn ?? PLAYER.respawnDelay) * 1000;
  sfx.death();
}

function handleRespawn(msg) {
  remotes?.place(msg.id, msg.p, msg.yaw ?? 0);
  if (msg.id !== localId) return;
  alive = true;
  health = msg.hp ?? PLAYER.maxHealth;
  controller.spawnAt(msg.p[0], msg.p[1], msg.p[2], msg.yaw ?? 0);
  controller.setAlive(true);
  hud.setHealth(health);
}

function handleYouRespawned() {
  alive = true;
  health = PLAYER.maxHealth;
  respawnDeadline = 0;
  controller.setAlive(true);
  viewModel.setVisible(true);
  weapons.reset();
  hud.hideRespawn();
  hud.setHealth(health);
  hud.setActiveWeapon(weapons.weapon);
  viewModel.setWeapon(weapons.weapon);
  sfx.spawn();
}

function handleAmmo(msg) {
  weapons.syncFromServer(msg);
  hud.setActiveWeapon(weapons.weapon);
  viewModel.setWeapon(weapons.weapon);
}

function handleDry(msg) {
  weapons.applyDry(msg.mag);
  if (msg.weapon && msg.weapon !== weapons.weapon) return;
  if (weapons.mag <= 0 && !weapons.reloading && weapons.reserve > 0) startReload();
}

function handleMatchOver(msg) {
  if (match) match.phase = 'over';
  const won = msg.winner?.id === localId;
  const title = won ? 'VITÓRIA' : msg.winner ? 'DERROTA' : 'EMPATE';
  const subtitle = msg.winner
    ? `${msg.winner.name} venceu com ${msg.winner.kills} abates`
    : 'ninguém atingiu a meta de abates';

  hud.showMatchOver({ won, title, subtitle, restartIn: msg.restartIn ?? 10 });
  match?.applyScores(msg.scores);
  hud.setScores(match ? match.scores() : [], localId, 'over');
  restartDeadline = performance.now() + (msg.restartIn ?? 10) * 1000;
  sfx.matchEnd(won);
}

function handleMatchStart(msg) {
  match?.resetForNewMatch();
  hud.resetForMatch();
  weapons.reset();
  alive = true;
  health = PLAYER.maxHealth;
  controller.setAlive(true);
  viewModel.setVisible(true);
  viewModel.setWeapon(weapons.weapon);
  hud.setHealth(health);
  hud.setActiveWeapon(weapons.weapon);
  awaitServerSpawn = true;
  restartDeadline = 0;

  if (msg?.endsAt) hud.setTimer(Math.max(0, msg.endsAt - Date.now()));
  hud.toast('NOVA PARTIDA', 2400);
  sfx.matchStart();
}
/* ------------------------------------------------------------------ loop */

function frame(now) {
  requestAnimationFrame(frame);

  const dt = Math.min(MAX_DELTA, Math.max(0.0001, (now - lastFrame) / 1000));
  lastFrame = now;

  resize(renderer, camera);

  if (state === 'playing') {
    updatePlaying(dt, now);
  } else if (state === 'menu' || state === 'boot') {
    updateMenu(dt);
  } else {
    effects.update(dt);
    updateArenaEffects(arena.group, now / 1000);
  }

  input.endFrame();
  render();
}

function updateMenu(dt) {
  menuClock += dt;
  const angle = menuClock * MENU_ORBIT_SPEED;
  camera.position.set(
    Math.cos(angle) * MENU_ORBIT_RADIUS,
    MENU_ORBIT_HEIGHT + Math.sin(menuClock * 0.3) * 0.5,
    Math.sin(angle) * MENU_ORBIT_RADIUS
  );
  camera.lookAt(0, 1.4, 0);

  effects.update(dt);
  updateArenaEffects(arena.group, menuClock);
}

function updatePlaying(dt, now) {
  const look = input.takeLook();

  const intent = {
    forward: input.down('KeyW') || input.down('ArrowUp'),
    back: input.down('KeyS') || input.down('ArrowDown'),
    left: input.down('KeyA') || input.down('ArrowLeft'),
    right: input.down('KeyD') || input.down('ArrowRight'),
    jump: input.down('Space'),
    sprint: input.down('ShiftLeft') || input.down('ShiftRight'),
    crouch: input.down('ControlLeft') || input.down('ControlRight'),
  };

  controller.update(dt, intent, look, weapons.spec.moveSpeedMult);
  controller.decayKick(dt);

  if (weapons.update(dt) === 'reloadFinished') sfx.click(0.32, 1600);

  if (input.hit('Digit1')) switchWeapon(weapons.order[0]);
  if (input.hit('Digit2')) switchWeapon(weapons.order[1]);
  if (input.hit('KeyQ')) switchWeapon(weapons.cycleWeapon());
  if (input.hit('KeyR')) startReload();
  if (input.hit('Minus')) setVolume(sfx.volume - VOLUME_STEP);
  if (input.hit('Equal')) setVolume(sfx.volume + VOLUME_STEP);

  const nowSeconds = now / 1000;
  const wantsFire = Boolean(input.firing) && input.locked && alive;
  if (wantsFire && (weapons.spec.automatic || !wasFiring)) tryFire(nowSeconds);
  wasFiring = wantsFire;

  updateFootsteps(dt);

  net?.sendState(controller.pos, controller.yaw, controller.pitch, controller.crouching, now);
  net?.tickPing(now);

  remotes?.update(dt);
  effects.update(dt);
  updateArenaEffects(arena.group, now / 1000);

  viewModel.update(dt, {
    speed: controller.horizontalSpeed,
    lookX: look.dx,
    lookY: look.dy,
    crouching: controller.crouching,
    reloading: weapons.reloading,
    reloadProgress: weapons.reloadProgress,
  });

  hud.setHealth(health);
  hud.setAmmo({
    weapon: weapons.weapon,
    name: weapons.spec.name,
    mag: weapons.mag,
    reserve: weapons.reserve,
  });
  hud.setReload(weapons.reloading ? weapons.reloadProgress : null);
  hud.setSpread(weapons.currentSpread);
  hud.setScoreboardVisible(input.down('Tab'));

  if (!alive && respawnDeadline) {
    hud.setRespawnCountdown(Math.max(0, (respawnDeadline - now) / 1000));
  }
  if (restartDeadline) {
    hud.setRestartCountdown(Math.max(0, (restartDeadline - now) / 1000));
  }
}

let footstepClock = 0;

function updateFootsteps(dt) {
  if (!controller.grounded || controller.horizontalSpeed < 3) {
    footstepClock = 1.4;
    return;
  }
  footstepClock += dt * controller.horizontalSpeed;
  if (footstepClock < 2.4) return;
  footstepClock = 0;
  sfx.footstep(controller.crouching ? 0.5 : 1);
}

/* ----------------------------------------------------------------- combat */

function tryFire(nowSeconds) {
  if (!alive || !combat || !net) return;

  if (!weapons.consumeShot(nowSeconds)) {
    if (weapons.mag <= 0 && !weapons.reloading && weapons.reserve > 0) startReload();
    return;
  }

  const dir = controller.forward();
  const origin = controller.eyePosition();
  const muzzleWorld = muzzlePosition(origin, dir);

  net.sendShoot(dir);
  combat.localShot({
    origin,
    dir,
    spread: weapons.currentSpread,
    pellets: weapons.spec.pellets,
    weapon: weapons.weapon,
    muzzleWorld,
  });

  viewModel.fire();
  const kick = weapons.recoilImpulse();
  controller.addViewKick(kick.pitch, kick.yaw);
}

/** Approximate world-space muzzle point so tracers leave the barrel. */
function muzzlePosition(origin, dir) {
  const rightX = -dir[2];
  const rightZ = dir[0];
  const length = Math.hypot(rightX, rightZ) || 1;
  return [
    origin[0] + dir[0] * MUZZLE_FORWARD + (rightX / length) * MUZZLE_RIGHT,
    origin[1] + dir[1] * MUZZLE_FORWARD - MUZZLE_DOWN,
    origin[2] + dir[2] * MUZZLE_FORWARD + (rightZ / length) * MUZZLE_RIGHT,
  ];
}

function startReload() {
  if (!weapons.beginReload()) return;
  net?.sendReload();
  sfx.reload(weapons.spec.reloadTime);
}

function switchWeapon(id) {
  if (!weapons.switchTo(id)) return;
  net?.sendSwitch(id);
  viewModel.setWeapon(id);
  hud.setActiveWeapon(id);
  hud.setReload(null);
  sfx.click(0.26, 900);
}

function setVolume(value) {
  const next = Math.max(0, Math.min(1, value));
  sfx.setVolume(next);
  screens.setVolume(next);
}

/* --------------------------------------------------------------- lifecycle */

function pauseMatch() {
  if (state !== 'playing') return;
  state = 'paused';
  screens.showPause();
  hud.setScoreboardVisible(false);
  wasFiring = false;
}

function resumeMatch() {
  if (state !== 'paused') return;
  screens.hidePause();
  state = 'playing';
  input.requestLock();
}

function leaveMatch() {
  net?.close();
  net = null;

  remotes?.clear();
  remotes = null;
  match = null;
  combat = null;
  localId = null;

  health = PLAYER.maxHealth;
  alive = false;
  respawnDeadline = 0;
  restartDeadline = 0;

  state = 'menu';
  input.releaseLock();
  viewModel.setVisible(false);
  hud.resetForMatch();
  hud.hide();

  screens.hidePause();
  screens.showMenu();
  screens.setPlayEnabled(true);
  screens.setStatus('', false);
}

function scoreSignature() {
  if (!match) return '';
  let signature = match.phase;
  for (const entry of match.entries.values()) {
    signature += `|${entry.id}:${entry.kills}:${entry.deaths}:${entry.alive ? 1 : 0}`;
  }
  return signature;
}

/* ----------------------------------------------------------------- render */

function render() {
  renderer.render(scene, camera);
  if (state === 'playing' || state === 'paused') viewModel.render(renderer, camera);
}

/* ------------------------------------------------------------------- boot */

let awaitServerSpawn = false;
let restartDeadline = 0;
let lastScoreSignature = '';

input.onLockChange((locked) => {
  if (locked) {
    screens.hidePause();
    if (state === 'paused') state = 'playing';
  } else if (state === 'playing') {
    pauseMatch();
  }
});

canvas.addEventListener('click', () => {
  if (state === 'playing' && !input.locked) input.requestLock();
});

window.addEventListener('beforeunload', () => {
  net?.close();
});

screens.setSensitivity(input.sensitivity);
screens.setVolume(sfx.volume);
screens.setConnection(TRAINING_MODE, TRAINING_MODE ? 'treino local · bots ativos' : 'procurando servidor…');

state = 'menu';
screens.showMenu();
screens.fadeBoot();
viewModel.setVisible(false);

requestAnimationFrame((time) => {
  lastFrame = time;
  frame(time);
});
