<div align="center">

# pokewars-arena

**Three.js · Vite · WebGL · WebAudio**

The game client — the browser-delivered voxel colosseum. Renders the arena, relays player input, and displays everything the war server sends back.

[![Three.js](https://img.shields.io/badge/Three.js-r165-000000?style=flat-square&logo=threedotjs)](https://threejs.org)
[![Vite](https://img.shields.io/badge/Vite-5.x-646CFF?style=flat-square&logo=vite)](https://vitejs.dev)
[![Bundle](https://img.shields.io/badge/Bundle-~130KB_gz-brightgreen?style=flat-square)](https://pokewars.fun)
[![License](https://img.shields.io/badge/License-MIT-blue?style=flat-square)](../../LICENSE)

</div>

---

## What this repo contains

`pokewars-arena` is the game client: the JavaScript bundle served from `pokewars.fun`. It connects to the war server at `ws.pokewars.fun`, renders the voxel arena, handles player input on desktop and mobile, and displays real-time combat.

The client is **not authoritative** for any game state. XP, levels, species locks, and kill credits are resolved by the war server. The client displays what the server delivers.

---

## Quick Start

```bash
# Prerequisites: Node.js 18+
npm install
npm run dev
```

The dev server starts at `http://localhost:5173`. By default it points to `wss://ws.pokewars.fun`. To run a local war server:

```bash
# In a separate terminal — see Docs/pokewars-engine
cd ../pokewars-engine
npm install && npm run dev

# Then override the WS URL
VITE_WS_URL=ws://localhost:4000 npm run dev
```

---

## Build

```bash
npm run build      # outputs to dist/
npm run preview    # serve the production build locally
```

The production bundle is ~130 KB gzipped including the Three.js engine.

---

## Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `VITE_WS_URL` | `wss://ws.pokewars.fun` | War server WebSocket endpoint |
| `VITE_PIXEL_RATIO_CAP` | `1.5` | Max device pixel ratio for renderer (mobile perf) |

---

## Architecture

```
pokewars-arena/
├── src/
│   ├── main.ts              # Entry point: renderer init, WS connect, game loop
│   ├── arena/
│   │   ├── Renderer.ts      # Three.js scene, instanced meshes, camera
│   │   ├── FireRing.ts      # Fire ring visual, shrink animation
│   │   └── KillFeed.ts      # HUD kill feed overlay
│   ├── combat/
│   │   ├── SkillEngine.ts   # Skill projectile simulation (victim-authoritative)
│   │   └── EffectPool.ts    # Pooled VFX instances, GC-spike prevention
│   ├── input/
│   │   ├── Keyboard.ts      # WASD + 1/2/3 skill binding
│   │   └── TouchJoystick.ts # Mobile virtual joystick + tap skills
│   ├── audio/
│   │   └── SynthAudio.ts    # WebAudio synthesizer (zero file downloads)
│   ├── ui/
│   │   ├── HUD.ts           # HP bars, species icons, level display
│   │   ├── SpeciesPicker.ts # Pre-war species selection screen
│   │   └── ProgressToast.ts # Level-up and XP gain toasts
│   └── protocol/
│       └── client.ts        # WS connection wrapper (thin, no SDK dep)
├── public/
│   └── index.html
├── package.json
└── vite.config.ts
```

---

## Key Design Choices

**Instanced meshes** — All mon bodies, voxel tiles, and projectiles use `THREE.InstancedMesh`. One draw call per material. The renderer does not issue per-object draw calls even at 5 players × 3 active skills.

**Victim-authoritative combat** — Each client computes damage against itself when a projectile registers a hit. The client then sends `hp` to peers for bar rendering and `die` (with `killerId`) to the server when HP reaches zero. This eliminates hit-reg disputes at casual latencies without requiring server-side physics simulation.

**WebAudio synthesis** — All sounds (skill casts, impacts, fire ring hum, level-up chime) are synthesized via the WebAudio oscillator and buffer APIs at runtime. The bundle ships no audio files.

**14Hz position sync** — Position messages are sent at 14Hz with sequence numbers. Client-side interpolation smooths remote player movement between frames.

**Mobile from day one** — A pointer-event virtual joystick handles movement. Skill buttons are fixed HUD elements sized for thumb reach. `devicePixelRatio` is capped at 1.5 to keep fill-rate manageable on mid-range phones.

---

## License

MIT — see [LICENSE](../../LICENSE)

<div align="center">
<sub>
$PWARS is a utility and community token. Nothing here constitutes financial advice. DYOR.
</sub>
</div>
