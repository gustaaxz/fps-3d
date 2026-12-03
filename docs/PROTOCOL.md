# WebSocket protocol

Transport: `ws://<host>/ws`, JSON text frames, `maxPayload` 64 KiB, heartbeat
ping every 15 s (a socket that misses one is terminated).

Every message is a flat object with a `t` (type) field. Messages are
fire-and-forget: no acknowledgements, no ordering guarantees beyond the order the
server writes them. The client must tolerate any message arriving before it has
finished booting (handlers are all null-safe).

## 1. Handshake

The **first** message a client sends must be `join`. Until it arrives the server
ignores everything else. After that the socket is bound to one `GamePlayer` id
for its lifetime; reconnecting creates a new id (the old player is removed when
the old socket closes).

```
client → { "t": "join", "name": "OPERADOR" }
server → { "t": "welcome", ... }          // then `ammo`, then snapshots
```

`name` is sanitised server-side: letters, numbers, `_`, `-`, space only, trimmed,
max 14 chars, and must be at least 2 chars or it falls back to the player id.

## 2. `welcome`

```jsonc
{
  "t": "welcome",
  "id": "p1",
  "name": "OPERADOR",
  "serverTime": 1730000000000,
  "tickRate": 24,
  "arena":   { "boxes": [], "spawns": [], "meta": {} },  // informational
  "match":   { "scoreLimit": 25, "timeLimit": 300, "endsAt": 0, "phase": "live" },
  "weapons": { "rifle": {}, "shotgun": {} },             // publicWeaponTable()
  "player":  { "id": "p1", "name": "OPERADOR", "colorIndex": 0,
               "pos": [0, 0, 18], "yaw": 0, "color": { "name": "AMBER" } },
  "roster":  [ { "id": "p2", "name": "...", "colorIndex": 1, "kills": 0, "deaths": 0 } ]
}
```

The current client imports the arena and weapon table from `shared/` instead of
reading these copies — the payload exists so a future thin client needs nothing
else. If you change one, keep both in sync ([IMPROVEMENTS.md](IMPROVEMENTS.md)).

## 3. Client → server

| Type | Payload | Rate | Meaning |
| --- | --- | --- | --- |
| `join` | `{name}` | once | Request to enter the room. |
| `state` | `{p:[x,y,z], yaw, pitch, crouch:0\|1}` | 30 Hz (client-throttled) | Own transform, client-authoritative. |
| `shoot` | `{d:[x,y,z]}` | weapon rate limit + 400 msg/s | Fire intent with **unit** aim direction. |
| `reload` | `{}` | 400 msg/s | Ask to reload the equipped weapon. |
| `switch` | `{w:"rifle"\|"shotgun"}` | 400 msg/s | Equip another weapon (260 ms lockout). |
| `ping` | `{ts:number}` | 2 s | Round-trip probe. |

Server-side guards: `state` displacement is clamped to
`max(8 m, maxSpeed × dt × 3)` per message, `x/z` to `±(halfExtent − 0.4)`,
`y` to `[killPlaneY, 40]`, `pitch` to `±1.55`, `crouch` forces the hitbox height.
`shoot` is rejected while reloading, while dead, faster than `fireInterval`, or
with an empty magazine (the rejection is answered with `dry`).

## 4. Server → client

| Type | Payload | When |
| --- | --- | --- |
| `join` | `{player:{id,name,colorIndex,kills,deaths}}` | Somebody else joined. |
| `leave` | `{id, name}` | Player disconnected. |
| `snap` | `{ts, ps: row[], left}` | Every tick (24 Hz). `left` = ms remaining. |
| `shot` | `{by, w, tr: [[x,y,z,x,y,z], …]}` | Every accepted shot; max 6 tracers. |
| `damaged` | `{by, byName, amount, from:[x,y,z], head, health}` | You were hit. |
| `health` | `{hp}` | Non-lethal health sync after a hit. |
| `hitConfirm` | `{hits, damage, head, mag, weapon}` | Your shot resolved. |
| `dry` | `{mag, weapon}` | Your shot was rejected (empty / not yet allowed). |
| `death` | `{victim:{id,name,colorIndex}, killer:{…}\|null, weapon, head, respawnIn}` | Anyone died; drives the kill feed. `weapon:"void"` = fell out of the world. |
| `youDied` | `{respawnIn, killer}` | You died; show the respawn overlay. |
| `respawn` | `{id, p:[x,y,z], yaw, hp}` | Someone respawned (reposition the avatar). |
| `youRespawned` | `{}` | You are alive again: restore view model, ammo, HUD. |
| `ammo` | `{weapon, mag, reserve, reloading, all:{id:{mag,reserve}}}` | Join, reload start/end, weapon switch, respawn, match restart. |
| `weapon` | `{id, w}` | Broadcast weapon change — **not handled by the current client** (see [BUGS.md](BUGS.md)). |
| `matchOver` | `{winner:{id,name,kills}\|null, scores:[…], restartIn}` | Score limit or time limit reached. |
| `matchStart` | `{endsAt, scores:[…]}` | 10 s after `matchOver`; everything resets. |
| `pong` | `{ts, st}` | Echo of `ping`; latency = `performance.now() − ts`. |

## 5. Snapshot row layout

`snap.ps` is an array of positional arrays, not objects — at 24 Hz × 8 players the
saved bytes are worth the index constants. **The order is a contract** between
`GamePlayer.snapshot()` and the two client readers
(`game/remotes.js#ROW`, `game/matchState.js#ROW`).

| Index | Field | Type |
| --- | --- | --- |
| 0 | `id` | string |
| 1 | `x` | number (2 dp) |
| 2 | `y` | number (feet) |
| 3 | `z` | number |
| 4 | `yaw` | number (3 dp) |
| 5 | `pitch` | number (3 dp) |
| 6 | `crouch` | `0` \| `1` |
| 7 | `health` | number (`0` while dead) |
| 8 | `alive` | `0` \| `1` |
| 9 | `weapon` | string |
| 10 | `kills` | number |

Adding a field means editing three places plus this table. Do not reorder
existing indices; append instead.

## 6. Message flow for one kill

```
p1 → shoot {d:[0,-0.02,-1]}
    → everyone: shot {by:"p1", w:"rifle", tr:[...]}
    → p2: damaged {by:"p1", amount:23, head:false, health:77}
    → p2: health  {hp:77}
    → p1: hitConfirm {hits:1, damage:23, head:false, mag:29}
… repeated until health hits 0 …
    → everyone: death {victim:p2, killer:p1, weapon:"rifle", respawnIn:2.6}
    → p2: youDied {respawnIn:2.6, killer:"..."}
    → 2.6 s later everyone: respawn {id:"p2", p:[...], yaw, hp:100}
    → p2: ammo {…} and youRespawned {}
