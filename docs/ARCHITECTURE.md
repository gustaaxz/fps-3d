# Architecture

## 1. Runtime topology

```
browser (client/)                       node (server/)
┌───────────────────────────┐   HTTP    ┌──────────────────────────┐
│ index.html + styles.css   │◄─────────►│ static.js (files)        │
│ main.js (orchestrator)    │           │ /health (JSON)           │
│ three.js scene            │           │ /vendor/three.module.js  │
│                           │   WS /ws  │                          │
│ predicts own movement     │◄─────────►│ room.js  (24 Hz tick)    │
│ predicts own tracers      │           │ combat.js (ray resolution)│
└───────────────────────────┘           └──────────────────────────┘
                shared/  (config.js, arena.js, math.js)  both sides
```

One process, one port, one room. There is no lobby, no database and no session
storage: a player is a WebSocket connection with an id (`p1`, `p2`, …).

## 2. Authority model

| Concern | Authority | Notes |
| --- | --- | --- |
| Own position / yaw / pitch / crouch | **Client** | Server sanity-clamps distance per message and to arena bounds. |
| Damage, headshots, kills | **Server** | Rebuilds every pellet ray from its own copy of the shooter eye position. |
| Ammo and reload timing | **Server** | Client predicts for responsiveness, reconciles on `ammo` / `hitConfirm` / `dry`. |
| Health, respawn timer | **Server** | Client mirrors it for the HUD. |
| Match phase, timer, score limit | **Server** | `matchOver` → 10 s → `matchStart`. |
| Visual effects, audio, HUD | **Client** | Pure cosmetics, never feed back into the simulation. |

The split is deliberate: movement is latency-sensitive so the client owns it;
everything that decides a winner is server-side so a modified client cannot win
by lying about hits.

## 3. Client frame loop

`main.js` runs one `requestAnimationFrame` loop. Delta is clamped to 50 ms so a
tab that was backgrounded does not teleport the player.

```
frame(now):
  dt = min(0.05, (now - last)/1000)
  resize(renderer, camera)                    // no-op unless the window changed
  state === 'playing' ? updatePlaying(dt, now)
  state === 'menu'    ? updateMenu(dt)        // slow orbit camera over the arena
  state === 'paused'  ? effects.update(dt)    // world keeps animating, input frozen
  input.endFrame()                            // clears edge-triggered keys
  render()                                    // world, then view model on top
```

`updatePlaying` order matters:

1. `input.takeLook()` consumes and clears the mouse delta.
2. `controller.update(...)` integrates movement + collision, writes the camera.
3. `controller.decayKick(dt)` relaxes recoil.
4. `weapons.update(dt)` advances spread recovery and the reload timer.
5. Discrete actions: weapon switch, reload, volume (edge-triggered keys).
6. `tryFire()` when the trigger is held and the weapon rate gate allows it.
7. `net.sendState(...)` (rate-limited to 30 Hz) and `net.tickPing(...)` (2 s).
8. Remote avatars interpolate, particles/tracers age, arena dust animates.
9. HUD sync (every setter is diffed, so this is cheap).

The view model is rendered by a **second scene with its own camera** after
`renderer.clearDepth()`, which is why the gun never clips into walls.

## 4. Server tick loop

`Room.start()` schedules `tick()` at `NET.tickRate` (24 Hz):

```
tick():
  for each player:
    finish pending reload -> send `ammo`
    if dead and respawnAt reached -> respawnPlayer() -> broadcast `respawn`
    if alive and pos.y < killPlaneY + 1 -> killPlayer(victim, null, 'void')
  if live and now >= endsAt -> endMatch(leader)
  if over and now >= restartAt -> restartMatch()
  broadcast `snap` (compact rows + ms left)
```

Messages are handled on arrival, not on the tick: `state`, `shoot`, `reload`,
`switch`, `ping`, each rate-limited to 400 messages/second per player.

## 5. Movement and physics (client)

`PlayerController` + `CollisionWorld` implement a simple, predictable character
controller. All tuning lives in `shared/config.js#PLAYER`.

* **Shape** — the player is an axis-aligned box: `PLAYER.radius` on x/z, feet at
  `pos[1]`, height `PLAYER.height` (1.78 m) or `PLAYER.crouchHeight` (1.15 m).
  The height lerps, the eye height follows it.
* **Acceleration** — wish direction in local space, rotated by yaw, integrated
  with `PLAYER.accel`; `PLAYER.airControl` scales it while airborne.
* **Friction** — only on the ground with no input, proportional to current speed.
* **Speed cap** — walk 6.4, sprint 9.2, crouch 3.1 m/s, multiplied by the
  equipped weapon's `moveSpeedMult`.
* **Gravity / jump** — `gravity` 24 m/s², `jumpVelocity` 8.4 m/s, terminal fall
  speed clamped to 46 m/s.
* **Resolution** — axes are moved one at a time. A blocked horizontal move
  retries lifted by `PLAYER.stepHeight` (0.46 m); if that is clear the player
  steps up, which is what makes the stairs work without ramp geometry. Vertical
  movement snaps to the highest solid top under the footprint, so landing is
  exact rather than oscillating.
* **Feed the camera** — position + eye height + head bob + landing kick, then
  rotation from yaw/pitch/recoil/roll.

The server does **not** simulate this. It clamps what the client reports:
per-message displacement, arena extent, `y ∈ [killPlaneY, 40]`, pitch ±1.55.
See [BUGS.md](BUGS.md) for the consequences (a modified client can still walk
through walls).

## 6. Combat pipeline — one click, end to end

```
click
 └─ weapons.consumeShot(now)               local rate gate + ammo prediction
 └─ net.sendShoot(dir)                     { t:'shoot', d:[x,y,z] }
 └─ combat.localShot(...)                  predicted tracers, sparks, muzzle light, sfx
 └─ viewModel.fire() + addViewKick()       feedback

server (room.handleShoot)
 └─ phase check, tryConsumeShot(now)       authoritative rate gate + ammo
 └─ resolveShot({shooter, dir, players})
     ├─ origin = shooter.eyePos()          NOT the client's camera position
     ├─ for each pellet: spreadDirection(spec.spreadBase)
     ├─ raySolids(STATIC_BOUNDS)           wall occlusion cut-off
     ├─ playerBounds hitbox test           nearest target wins
     ├─ head sub-box test                  headshot multiplier
     └─ damageAtRange(spec, distance)      falloff interpolation
 └─ broadcast `shot` (tracers, max 6)
 └─ per victim: subtract health, send `damaged`, then `health` or killPlayer
 └─ send `hitConfirm` to the shooter

client
 └─ `shot`   → remote tracers (own shots ignored, already predicted)
 └─ `damaged`→ HUD flash + directional arrow + hurt sfx
 └─ `hitConfirm`→ hitmarker + ammo reconcile
 └─ `death`  → kill feed; `youDied` → respawn overlay + countdown
```

## 7. Rendering and presentation

* `engine/renderer.js` — WebGL renderer (ACES tone mapping, PCF soft shadows),
  gradient sky dome, hemisphere + key + fill lights, two point-light "neon pools".
* `engine/arena.js` — builds one `BoxGeometry` mesh per `STATIC_BOXES` entry and
  emits the matching AABB colliders, so visuals and collision are the same list.
* `engine/textures.js` — every texture is drawn into a canvas at runtime (no
  image files, no network requests).
* `engine/avatar.js` — remote operatives assembled from primitives, nameplate +
  health bar drawn to a `CanvasTexture`, exponential smoothing toward the last
  snapshot, procedural walk cycle.
* `engine/effects.js` — pooled tracers and 420 pooled particles; zero allocation
  per shot.
* `audio/sfx.js` — all sound synthesised with WebAudio; `unlock()` must be called
  from a user gesture (the Play button does it).

## 8. Failure behaviour

| Failure | Behaviour |
| --- | --- |
| Port busy | Tries the next 9 ports, then exits with a clear message. Explicit `PORT` disables fallback. |
| WebSocket drops | Client pauses, shows a connection warning, reconnects with backoff 1.2 s → 8 s, re-sends `join`. |
| Player leaves | Server broadcasts `leave`; client disposes that avatar's geometry/materials. |
| Dead socket | 15 s ping/pong heartbeat terminates it, which removes the player. |
| Malformed URL / bad JSON | 404 or silently ignored; neither crashes the process. |

## 9. Where to make a change

| Task | Files |
| --- | --- |
| Tune movement, gravity, weapons | `shared/config.js` (affects both sides) |
| Add/remove arena geometry | `shared/arena.js` — the client mesh and the server raycast update together |
| New message type | `server/room.js#handleMessage` + `client/src/main.js#wireNetwork` + [PROTOCOL.md](PROTOCOL.md) |
| New HUD element | `client/index.html` + `client/styles.css` + `client/src/ui/hud.js` |
| Gameplay rule (score limit, respawn) | `shared/config.js` + `server/room.js` |
| Visual/audio polish | `client/src/engine/*`, `client/src/audio/sfx.js` |
