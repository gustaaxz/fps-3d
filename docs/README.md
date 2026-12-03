# NEON BREACH — project documentation

This folder is the project guide for contributors, maintainers, and AI coding
agents. Start with this index, then open the guide that matches your task. If a
change affects gameplay or networking, update the related documentation in the
same change.

| Document | Use it when |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | You need the system overview, ownership boundaries, or client/server flow. |
| [PROTOCOL.md](PROTOCOL.md) | You add, change, or debug a WebSocket message or snapshot field. |

## For AI coding agents

Before editing code, read this index and the relevant guide above. Preserve the
shared gameplay contract: arena geometry, gameplay constants, and raycast maths
belong in `shared/` so the browser client and server use the same rules. Keep
damage, ammunition, kills, respawns, and match state authoritative on the server.

## Project in one paragraph

## Project in one paragraph

NEON BREACH is a browser FPS deathmatch: a dependency-light Node server (HTTP
static hosting + `ws` game room) and a `three.js` client, both written as native
ES modules with **no build step and no bundler**. `shared/` holds the arena
geometry, the gameplay constants and the raycast maths, and it is imported by
both sides, so client collision and server hit detection can never drift apart.

## Quick start

```bash
npm install          # three + ws
npm start            # http://localhost:3000 (falls back to 3001… if busy)
```

Open the printed URL, type a call sign, press **ENTRAR NA ARENA**. A second tab
is a second player, which is how you test combat locally.

GitHub Pages publishes a static build and starts in local training mode with
three bots. Pages cannot run the Node.js/WebSocket server; online multiplayer
requires hosting that server separately and opening the site with
`?server=wss://your-server.example/ws`.

Useful switches:

```bash
PORT=4000 npm start     # pin the port (no fallback when PORT is explicit)
HTTP_LOG=1 npm start    # log every HTTP request and status
curl localhost:3000/health
```

## Repository map

```
client/            browser-only code (never imported by the server)
  index.html       shell: menu, HUD, pause; declares the "three" import map
  styles.css       all UI styling
  _diag.html       diagnostic page: reports WebGL support + per-module import status
  src/main.js      orchestrator: boot, network wiring, frame loop, local combat
  src/engine/      renderer, arena meshes, textures, effects, remote avatar model
  src/player/      input, collision world, first-person controller, view model
  src/game/        weapon state, remote players, match bookkeeping, combat FX
  src/net/         WebSocket client (send transform/shoot intents, receive events)
  src/ui/          HUD and shell screens (DOM only)
  src/audio/       procedural WebAudio SFX (no asset files)
server/            authoritative game room
  index.js         HTTP + WebSocket entry point, heartbeat, port fallback
  static.js        dependency-free static file server + /vendor/three.module.js
  room.js          player registry, tick loop, shot resolution, match state machine
  gamePlayer.js    per-player authoritative state (transform, health, ammo, score)
  combat.js        pellet rays, occlusion, hitboxes, damage falloff
shared/            imported by BOTH sides — the contract
  config.js        tick rates, player physics, weapon table, colours
  arena.js         STATIC_BOXES, SPAWN_POINTS, arena metadata, bounds
  math.js          ray/box tests, hitboxes, spread sampling, vector helpers
```

## Non-negotiables

1. **`shared/` is the single source of truth.** Geometry, tuning and hitbox maths
   live there. Never re-implement them on one side.
2. **The server decides damage, kills, ammo, respawns and the match state.** The
   client predicts for feel and then reconciles.
3. **No build step.** Files are served as written; only native ESM syntax works.
4. **No new runtime dependencies** unless they replace a meaningful amount of
   code. `three` and `ws` are the whole stack.
