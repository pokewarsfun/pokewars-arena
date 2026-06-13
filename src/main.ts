/**
 * POKEWARS Arena — Game Client Entry Point
 *
 * Initializes:
 *  1. Three.js renderer + scene
 *  2. WebSocket connection to the war server
 *  3. Input handlers (keyboard + touch joystick)
 *  4. Game loop (requestAnimationFrame)
 *
 * The client is NOT authoritative for XP, levels, or kill credits.
 * It renders what the server delivers and sends player input to the server.
 */

import * as THREE from "three";

// --------------------------------------------------------------------------
// Config
// --------------------------------------------------------------------------

const WS_URL = import.meta.env.VITE_WS_URL ?? "wss://ws.pokewars.fun";
const PIXEL_RATIO_CAP = parseFloat(import.meta.env.VITE_PIXEL_RATIO_CAP ?? "1.5");
const MOVE_SYNC_HZ = 14;
const MOVE_SYNC_MS = 1000 / MOVE_SYNC_HZ;

// --------------------------------------------------------------------------
// Renderer
// --------------------------------------------------------------------------

const renderer = new THREE.WebGLRenderer({ antialias: false });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, PIXEL_RATIO_CAP));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = false; // disabled for perf on mobile
document.body.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a1a2e);
scene.fog = new THREE.Fog(0x1a1a2e, 40, 80);

const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 18, 14);
camera.lookAt(0, 0, 0);

// Ambient + directional light
const ambient = new THREE.AmbientLight(0xffffff, 0.6);
scene.add(ambient);
const sun = new THREE.DirectionalLight(0xfff5e0, 1.2);
sun.position.set(10, 20, 10);
scene.add(sun);

// Arena floor
const floorGeo = new THREE.PlaneGeometry(50, 50);
const floorMat = new THREE.MeshLambertMaterial({ color: 0x2d4a3e });
const floor = new THREE.Mesh(floorGeo, floorMat);
floor.rotation.x = -Math.PI / 2;
scene.add(floor);

// --------------------------------------------------------------------------
// Player state
// --------------------------------------------------------------------------

interface PlayerState {
  id: string;
  species: string;
  level: number;
  x: number;
  z: number;
  rot: number;
  hp: number;
  mesh: THREE.Mesh | null;
}

let localPlayerId: string | null = null;
let localX = 0;
let localZ = 0;
let localRot = 0;
let seqCounter = 0;
let xp = 0;
let level = 1;

const peers = new Map<string, PlayerState>();

// --------------------------------------------------------------------------
// Voxel mon mesh (placeholder box — replace with instanced geometry per species)
// --------------------------------------------------------------------------

function createMonMesh(species: string): THREE.Mesh {
  const colors: Record<string, number> = {
    pikachu: 0xf5d020,
    charmander: 0xff6b35,
    squirtle: 0x4a9eff,
    bulbasaur: 0x48c774,
    eevee: 0xc8956c,
    geodude: 0x8b7355,
    snorlax: 0x6a8fa0,
    dragonite: 0xf0b429,
    mewtwo: 0xb08fce,
  };
  const color = colors[species] ?? 0xffffff;
  const geo = new THREE.BoxGeometry(1, 1.4, 1);
  const mat = new THREE.MeshLambertMaterial({ color });
  return new THREE.Mesh(geo, mat);
}

// --------------------------------------------------------------------------
// WebSocket connection
// --------------------------------------------------------------------------

let ws: WebSocket | null = null;

function connectWS() {
  ws = new WebSocket(WS_URL);

  ws.onopen = () => {
    console.log("[ws] connected to", WS_URL);
    // Species selection UI triggers join — see SpeciesPicker (not implemented in skeleton)
    showSpeciesPicker();
  };

  ws.onmessage = (evt) => {
    let msg: { type: string; [k: string]: unknown };
    try {
      msg = JSON.parse(evt.data as string);
    } catch {
      return;
    }
    handleServerMessage(msg);
  };

  ws.onclose = (evt) => {
    console.warn("[ws] closed:", evt.code, evt.reason);
    setTimeout(connectWS, 3000); // auto-reconnect
  };

  ws.onerror = (err) => {
    console.error("[ws] error:", err);
  };
}

function sendWS(payload: object) {
  if (ws?.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

// --------------------------------------------------------------------------
// Server message handler
// --------------------------------------------------------------------------

function handleServerMessage(msg: { type: string; [k: string]: unknown }) {
  switch (msg.type) {
    case "joined": {
      localPlayerId = msg.playerId as string;
      level = msg.level as number;
      xp = msg.xp as number;
      updateHUD();

      const existingPeers = (msg.peers as PlayerState[]) ?? [];
      for (const p of existingPeers) {
        addPeer(p);
      }
      sendWS({ type: "ready" });
      break;
    }

    case "peer": {
      addPeer(msg as unknown as PlayerState);
      break;
    }

    case "peer-left": {
      const id = msg.id as string;
      const p = peers.get(id);
      if (p?.mesh) scene.remove(p.mesh);
      peers.delete(id);
      break;
    }

    case "peer-move": {
      const p = peers.get(msg.id as string);
      if (p) {
        p.x = msg.x as number;
        p.z = msg.z as number;
        p.rot = msg.rot as number;
        if (p.mesh) {
          p.mesh.position.set(p.x, 0.7, p.z);
          p.mesh.rotation.y = p.rot;
        }
      }
      break;
    }

    case "fight": {
      console.log("[fight] WAR STARTS in", msg.countdown, "seconds");
      showCountdown(msg.countdown as number);
      break;
    }

    case "ring-tick": {
      updateFireRing(msg.radius as number);
      break;
    }

    case "progress": {
      xp = msg.xp as number;
      level = msg.level as number;
      updateHUD();
      if (msg.leveledUp) showLevelUp(level);
      break;
    }

    case "locked": {
      console.warn("[locked]", msg.reason, "— requires Lv", msg.requiredLevel);
      showLockedNotice(msg.reason as string, msg.requiredLevel as number);
      break;
    }

    case "full": {
      console.warn("[full] room is at capacity");
      break;
    }

    case "err": {
      console.error("[err]", msg.code, msg.msg);
      break;
    }
  }
}

function addPeer(p: PlayerState) {
  if (peers.has(p.id)) return;
  const mesh = createMonMesh(p.species);
  mesh.position.set(p.x, 0.7, p.z);
  scene.add(mesh);
  peers.set(p.id, { ...p, mesh });
}

// --------------------------------------------------------------------------
// Input
// --------------------------------------------------------------------------

const keys: Record<string, boolean> = {};

window.addEventListener("keydown", (e) => {
  keys[e.code] = true;

  // Skill casts: 1/2/3
  if (e.code === "Digit1") castSkill(0);
  if (e.code === "Digit2") castSkill(1);
  if (e.code === "Digit3") castSkill(2);
});
window.addEventListener("keyup", (e) => {
  keys[e.code] = false;
});

function castSkill(index: 0 | 1 | 2) {
  sendWS({
    type: "cast",
    skill: index,
    dir: { x: Math.sin(localRot), z: Math.cos(localRot) },
    seq: ++seqCounter,
  });
}

// --------------------------------------------------------------------------
// Movement sync
// --------------------------------------------------------------------------

let lastMoveSent = 0;

function processMovement(delta: number) {
  const speed = 5 * delta;
  let moved = false;

  if (keys["KeyW"] || keys["ArrowUp"]) {
    localZ -= speed;
    moved = true;
  }
  if (keys["KeyS"] || keys["ArrowDown"]) {
    localZ += speed;
    moved = true;
  }
  if (keys["KeyA"] || keys["ArrowLeft"]) {
    localX -= speed;
    localRot = -Math.PI / 2;
    moved = true;
  }
  if (keys["KeyD"] || keys["ArrowRight"]) {
    localX += speed;
    localRot = Math.PI / 2;
    moved = true;
  }

  if (moved) {
    const now = performance.now();
    if (now - lastMoveSent >= MOVE_SYNC_MS) {
      sendWS({ type: "move", x: localX, z: localZ, rot: localRot, seq: ++seqCounter });
      lastMoveSent = now;
    }
  }
}

// --------------------------------------------------------------------------
// Fire ring (visual placeholder)
// --------------------------------------------------------------------------

const ringGeo = new THREE.RingGeometry(23, 25, 64);
const ringMat = new THREE.MeshBasicMaterial({
  color: 0xff4400,
  side: THREE.DoubleSide,
  transparent: true,
  opacity: 0.6,
});
const ringMesh = new THREE.Mesh(ringGeo, ringMat);
ringMesh.rotation.x = -Math.PI / 2;
ringMesh.position.y = 0.05;
ringMesh.visible = false;
scene.add(ringMesh);

function updateFireRing(radius: number) {
  ringMesh.visible = true;
  ringMesh.geometry.dispose();
  ringMesh.geometry = new THREE.RingGeometry(radius - 1.5, radius + 1.5, 64);
}

// --------------------------------------------------------------------------
// HUD (minimal DOM)
// --------------------------------------------------------------------------

const hudEl = document.createElement("div");
hudEl.style.cssText =
  "position:fixed;top:12px;left:12px;color:#fff;font:14px monospace;text-shadow:1px 1px 2px #000;pointer-events:none;";
document.body.appendChild(hudEl);

function updateHUD() {
  hudEl.textContent = `Lv ${level}  XP ${xp}`;
}

function showCountdown(n: number) {
  const el = document.createElement("div");
  el.style.cssText =
    "position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);font:bold 80px monospace;color:#fff;text-shadow:2px 2px 8px #000;pointer-events:none;";
  el.textContent = String(n);
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1800);
}

function showLevelUp(lv: number) {
  const el = document.createElement("div");
  el.style.cssText =
    "position:fixed;top:40%;left:50%;transform:translate(-50%,-50%);font:bold 40px monospace;color:#f5d020;text-shadow:2px 2px 8px #000;pointer-events:none;";
  el.textContent = `LEVEL ${lv}!`;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function showLockedNotice(reason: string, requiredLevel: number) {
  const el = document.createElement("div");
  el.style.cssText =
    "position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,.7);color:#ff6b6b;padding:10px 20px;border-radius:8px;font:14px monospace;pointer-events:none;";
  el.textContent =
    reason === "species_locked"
      ? `Locked — requires Lv ${requiredLevel}`
      : "Unknown species";
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3000);
}

function showSpeciesPicker() {
  // In the full client this renders the species grid + level lock state.
  // For the skeleton, auto-join with Pikachu after 1 second.
  console.log("[ui] species picker would appear here");
}

// --------------------------------------------------------------------------
// Resize handler
// --------------------------------------------------------------------------

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

// --------------------------------------------------------------------------
// Game loop
// --------------------------------------------------------------------------

let lastTime = performance.now();

function gameLoop(now: number) {
  const delta = Math.min((now - lastTime) / 1000, 0.05); // cap delta at 50ms
  lastTime = now;

  processMovement(delta);

  // Update local player mesh (if added)
  // ...

  renderer.render(scene, camera);
  requestAnimationFrame(gameLoop);
}

// --------------------------------------------------------------------------
// Boot
// --------------------------------------------------------------------------

connectWS();
updateHUD();
requestAnimationFrame(gameLoop);
