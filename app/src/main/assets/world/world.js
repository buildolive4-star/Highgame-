import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const bridge = window.AndroidBridge || null;
const splash = document.getElementById('boot-splash');
const splashMsg = document.getElementById('splash-msg');

function notifyProgress(loaded, total, id, status, animations) {
  if (bridge && typeof bridge.onModelProgress === 'function') {
    try {
      bridge.onModelProgress(loaded, total, id, status, JSON.stringify(animations || []));
    } catch (_) {}
  }
}

function notifyFocus(id, clipName, isRoaming) {
  if (bridge && typeof bridge.onFocusChanged === 'function') {
    try {
      bridge.onFocusChanged(id, clipName || '', !!isRoaming);
    } catch (_) {}
  }
}

function notifyReady() {
  if (bridge && typeof bridge.onWorldReady === 'function') {
    try { bridge.onWorldReady(); } catch (_) {}
  }
}

function notifyError(msg) {
  console.error('[DinoRealm]', msg);
  if (bridge && typeof bridge.onWebError === 'function') {
    try { bridge.onWebError(String(msg)); } catch (_) {}
  }
}

window.addEventListener('error', (e) => {
  if (e && e.message) notifyError(e.message);
});

/* ==========================================================================
   WORLD CONSTANTS & DARK 420m x 420m HAUNTED PREHISTORIC JUNGLE
   ========================================================================== */
const WATER_LEVEL = -0.6;
const VOLCANO_POS = { x: -52.0, z: -56.0 };
const WF1_POS = { x: 38.0, z: -38.0 };
const WF2_POS = { x: 52.0, z: 6.0 };
const CAM_START_POS = new THREE.Vector3(3.0, 15.5, 42.0);
const CAM_START_TARGET = new THREE.Vector3(-2.0, 5.5, -10.0);

function seededRand(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/* ==========================================================================
   TERRAIN HEIGHT FUNCTION (WITH NATURAL CLIFF RIDGES BEHIND WATERFALLS)
   ========================================================================== */
function getTerrainHeight(x, z) {
  let h =
    Math.sin(x * 0.032) * Math.cos(z * 0.032) * 1.45 +
    Math.sin(x * 0.088 + z * 0.072) * 0.42 +
    Math.cos(x * 0.02 - z * 0.023) * 0.85;

  // Flat eerie prehistoric clearing in the center
  const dMeadow = Math.hypot(x + 1.0, z - 6.0);
  h *= THREE.MathUtils.smoothstep(dMeadow, 15.0, 36.0);

  // Dark turquoise waterfall lagoon basin
  const dLagoon = Math.hypot((x - 28.0) * 0.85, (z + 12.0) * 0.72);
  if (dLagoon < 24.0) {
    const t = 1.0 - dLagoon / 24.0;
    h -= Math.pow(t, 1.45) * 3.7;
  }

  // Winding prehistoric river flowing south from the lagoon
  const riverX = 26.0 + Math.sin(z * 0.07) * 6.2;
  if (z > 2.0 && z < 98.0) {
    const dr = Math.abs(x - riverX);
    if (dr < 8.2) {
      const s = 1.0 - dr / 8.2;
      h -= s * s * 2.2;
    }
  }

  // Natural mountain cliff ridge tucked BEHIND Waterfall 1 (never swallowing it!)
  const dWf1Back = Math.hypot(x - (WF1_POS.x + 14.0), z - (WF1_POS.z - 14.0));
  if (dWf1Back < 22.0) {
    const t = 1.0 - dWf1Back / 22.0;
    h += t * t * 18.0;
  }

  // Natural mountain cliff ridge tucked BEHIND Waterfall 2
  const dWf2Back = Math.hypot(x - (WF2_POS.x + 16.0), z - (WF2_POS.z + 2.0));
  if (dWf2Back < 20.0) {
    const t = 1.0 - dWf2Back / 20.0;
    h += t * t * 16.0;
  }

  // Solid basalt volcano plateau
  const dVolc = Math.hypot(x - VOLCANO_POS.x, z - VOLCANO_POS.z);
  if (dVolc < 38.0) {
    const plateau = 1.0 - THREE.MathUtils.smoothstep(dVolc, 19.0, 38.0);
    h = THREE.MathUtils.lerp(h, 2.6, plateau);
  }

  // Towering jagged outer mountain amphitheater surrounding the 420m valley
  const r = Math.hypot(x, z);
  if (r > 86.0) {
    const rim = (r - 86.0) / 94.0;
    const angle = Math.atan2(z, x);
    const ridges = 0.72 + 0.28 * Math.sin(angle * 7.0) + 0.2 * Math.cos(angle * 13.0);
    h += Math.pow(rim, 1.48) * 58.0 * ridges;
  }
  return h;
}

function isInCameraCorridor(x, z) {
  return x > -7.5 && x < 10.5 && z > 18.0 && z < 49.0;
}

/* ==========================================================================
   STRICT GLOBAL ZERO-OVERLAP REGISTRY & 3D COLLISION ENGINE
   Every single landmark, tree, palm, rock, bush, and grass patch registers
   with generous physical clearance so NOTHING ever overlaps or attaches!
   ========================================================================== */
const WORLD_OCCUPIED = [];     // { x, z, radius, category }
const CAMERA_COLLIDERS = [];   // { x, z, baseY, topY, radius, topRadius }
const CREATURE_OBSTACLES = []; // { x, z, radius }

function registerStaticZone(x, z, footprintRadius, colliderHeight = 0, colliderRadius = 0, topRadius = -1, category = 'prop', blocksCreatures = true) {
  WORLD_OCCUPIED.push({ x, z, radius: footprintRadius, category });
  if (colliderHeight > 0 && colliderRadius > 0) {
    const gy = Math.max(WATER_LEVEL, getTerrainHeight(x, z));
    CAMERA_COLLIDERS.push({
      x,
      z,
      baseY: gy - 1.5,
      topY: gy + colliderHeight,
      radius: colliderRadius,
      topRadius: topRadius >= 0 ? topRadius : colliderRadius
    });
  }
  if (blocksCreatures && colliderRadius > 0) {
    CREATURE_OBSTACLES.push({ x, z, radius: Math.max(colliderRadius, footprintRadius * 0.65) });
  }
}

function canPlaceAt(x, z, radius, extraGap = 2.0) {
  for (let i = 0; i < WORLD_OCCUPIED.length; i++) {
    const o = WORLD_OCCUPIED[i];
    const minD = radius + o.radius + extraGap;
    const dx = x - o.x;
    const dz = z - o.z;
    if (dx * dx + dz * dz < minD * minD) return false;
  }
  return true;
}

// Reserve giant fixed landmarks with wide buffer zones FIRST
registerStaticZone(VOLCANO_POS.x, VOLCANO_POS.z, 30.0, 44.0, 26.0, 8.0, 'volcano', true);
registerStaticZone(WF1_POS.x, WF1_POS.z, 17.0, 21.0, 14.0, 11.0, 'waterfall', true);
registerStaticZone(WF2_POS.x, WF2_POS.z, 16.0, 19.0, 13.0, 10.0, 'waterfall', true);

function allocateNonOverlappingSpots({
  seed,
  count,
  minRadius,
  maxRadius,
  footprintRadius,
  extraGap = 2.2,
  maxHeight = 36.0,
  minHeight = WATER_LEVEL + 0.6,
  avoidMeadow = 0.0,
  avoidCamera = true,
  scaleMin = 0.86,
  scaleMax = 1.25,
  ySink = 0.3,
  colliderHeight = 0,
  colliderRadius = 0,
  topRadius = -1,
  category = 'tree',
  blocksCreatures = true,
  anchors = []
}) {
  const rand = seededRand(seed);
  const placed = [];

  const tryCommit = (x, z, scale, rotY, sink) => {
    const rScaled = footprintRadius * Math.max(0.9, scale);
    const y = getTerrainHeight(x, z);
    if (y < minHeight || y > maxHeight) return false;
    if (!canPlaceAt(x, z, rScaled, extraGap)) return false;

    const cRad = colliderRadius > 0 ? colliderRadius * Math.max(0.9, scale) : 0;
    const cTop = topRadius >= 0 ? topRadius * Math.max(0.9, scale) : cRad;
    const cHeight = colliderHeight > 0 ? colliderHeight * Math.max(0.9, scale) : 0;

    registerStaticZone(x, z, rScaled, cHeight, cRad, cTop, category, blocksCreatures);
    placed.push({
      x,
      z,
      y,
      scale,
      rotY,
      ySink: sink,
      tiltX: (rand() - 0.5) * 0.04,
      tiltZ: (rand() - 0.5) * 0.04
    });
    return true;
  };

  for (const a of anchors) {
    tryCommit(a.x, a.z, a.scale ?? 1.0, a.rotY ?? rand() * Math.PI * 2, a.ySink ?? ySink);
  }

  let attempts = 0;
  const maxAttempts = count * 55;
  while (placed.length < count && attempts < maxAttempts) {
    attempts++;
    const angle = rand() * Math.PI * 2;
    const r = minRadius + Math.sqrt(rand()) * (maxRadius - minRadius);
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;

    if (avoidCamera && isInCameraCorridor(x, z)) continue;
    if (avoidMeadow > 0 && Math.hypot(x + 1.0, z - 6.0) < avoidMeadow) continue;

    const sc = scaleMin + rand() * (scaleMax - scaleMin);
    tryCommit(x, z, sc, rand() * Math.PI * 2, ySink);
  }
  return placed;
}

/* ==========================================================================
   ALLOCATE EVERY SINGLE STATIC ASSET WITH WIDE ZERO-OVERLAP CLEARANCES
   ========================================================================== */
// 1. 5 Colossal Ancient World Trees (widest footprint = 12.5m!)
const ANCIENT_TREE_SPOTS = allocateNonOverlappingSpots({
  seed: 501,
  count: 5,
  minRadius: 22.0,
  maxRadius: 78.0,
  footprintRadius: 12.5,
  extraGap: 3.0,
  avoidMeadow: 19.0,
  scaleMin: 0.96,
  scaleMax: 1.14,
  ySink: 0.6,
  colliderHeight: 21.0,
  colliderRadius: 7.5,
  topRadius: 9.8,
  category: 'ancient_tree',
  anchors: [
    { x: -20.0, z: 16.0, scale: 1.04, rotY: 0.4 },
    { x: -38.0, z: -12.0, scale: 1.12, rotY: 1.9 },
    { x: 4.0, z: -38.0, scale: 1.08, rotY: 3.1 },
    { x: 36.0, z: 34.0, scale: 1.06, rotY: 4.5 },
    { x: -30.0, z: 48.0, scale: 1.12, rotY: 2.4 }
  ]
});

// 2. 7 Hero Jungle Canopy GLB Trees (10.5m radius!)
const JUNGLE_TREE_SPOTS = allocateNonOverlappingSpots({
  seed: 502,
  count: 7,
  minRadius: 20.0,
  maxRadius: 82.0,
  footprintRadius: 10.5,
  extraGap: 2.8,
  avoidMeadow: 18.0,
  scaleMin: 0.92,
  scaleMax: 1.16,
  ySink: 0.4,
  colliderHeight: 16.5,
  colliderRadius: 6.2,
  topRadius: 8.2,
  category: 'jungle_tree',
  anchors: [
    { x: -26.0, z: -4.0, scale: 1.08, rotY: 0.5 },
    { x: -38.0, z: 24.0, scale: 1.12, rotY: 1.8 },
    { x: 20.0, z: -50.0, scale: 1.1, rotY: 3.0 },
    { x: 48.0, z: -20.0, scale: 1.04, rotY: 4.3 },
    { x: -12.0, z: 46.0, scale: 1.12, rotY: 5.1 },
    { x: 18.0, z: 42.0, scale: 1.08, rotY: 2.2 },
    { x: -54.0, z: 14.0, scale: 1.1, rotY: 1.1 }
  ]
});

// 3. 8 Pink Blossom Wind Trees (9.5m radius, full leaves visible from afar!)
const PINK_TREE_SPOTS = allocateNonOverlappingSpots({
  seed: 503,
  count: 8,
  minRadius: 17.0,
  maxRadius: 74.0,
  footprintRadius: 9.5,
  extraGap: 2.5,
  avoidMeadow: 16.0,
  scaleMin: 0.9,
  scaleMax: 1.14,
  ySink: 0.32,
  colliderHeight: 13.5,
  colliderRadius: 5.8,
  topRadius: 7.4,
  category: 'pink_tree',
  anchors: [
    { x: 14.0, z: -20.0, scale: 1.05, rotY: 0.4 },
    { x: -18.0, z: -18.0, scale: 1.02, rotY: 1.7 },
    { x: 17.5, z: 18.5, scale: 1.04, rotY: 2.9 },
    { x: -28.0, z: 32.0, scale: 1.08, rotY: 4.1 },
    { x: -6.0, z: -34.0, scale: 1.06, rotY: 5.2 }
  ]
});

// 4. 12 Basalt Stone Piles (7.0m radius + 2.8m gap -> NEVER stacked/attached!)
const ROCK_PILE_SPOTS = allocateNonOverlappingSpots({
  seed: 504,
  count: 12,
  minRadius: 12.0,
  maxRadius: 80.0,
  footprintRadius: 7.0,
  extraGap: 2.8,
  minHeight: WATER_LEVEL + 0.25,
  avoidMeadow: 12.5,
  scaleMin: 0.88,
  scaleMax: 1.24,
  ySink: 0.3,
  colliderHeight: 4.8,
  colliderRadius: 5.5,
  topRadius: 4.2,
  category: 'rock_pile',
  anchors: [
    { x: 9.5, z: -8.5, scale: 1.04, rotY: 0.4 },
    { x: WF1_POS.x - 17.0, z: WF1_POS.z + 12.0, scale: 1.16, rotY: 1.2 },
    { x: WF2_POS.x - 13.0, z: WF2_POS.z + 15.0, scale: 1.18, rotY: 3.1 },
    { x: VOLCANO_POS.x + 32.0, z: VOLCANO_POS.z + 20.0, scale: 1.22, rotY: 0.8 },
    { x: -16.0, z: -4.0, scale: 0.94, rotY: 3.8 }
  ]
});

// 5. 6 Animated Red Ginger Tropical Plants
const FLORA_PLACEMENTS = allocateNonOverlappingSpots({
  seed: 505,
  count: 6,
  minRadius: 10.0,
  maxRadius: 54.0,
  footprintRadius: 4.5,
  extraGap: 2.0,
  minHeight: WATER_LEVEL + 0.4,
  avoidMeadow: 9.5,
  scaleMin: 0.94,
  scaleMax: 1.16,
  ySink: 0.14,
  colliderHeight: 3.2,
  colliderRadius: 3.0,
  topRadius: 2.6,
  category: 'flora',
  blocksCreatures: true,
  anchors: [
    { x: 12.5, z: 7.5, scale: 1.08, rotY: 0.3 },
    { x: 14.5, z: -1.5, scale: 1.0, rotY: 1.6 },
    { x: -12.0, z: 14.5, scale: 0.96, rotY: 2.8 }
  ]
});

// 6. 95 Towering Scary Twisted Dark Jungle Giants (covering valley floor AND mountain slopes!)
const DARK_GIANT_SPOTS = allocateNonOverlappingSpots({
  seed: 506,
  count: 95,
  minRadius: 16.0,
  maxRadius: 126.0,
  footprintRadius: 7.2,
  extraGap: 1.8,
  maxHeight: 40.0,
  minHeight: WATER_LEVEL + 0.6,
  avoidMeadow: 16.0,
  scaleMin: 0.92,
  scaleMax: 1.65,
  ySink: 0.55,
  colliderHeight: 17.5,
  colliderRadius: 4.2,
  topRadius: 6.4,
  category: 'dark_giant'
});

// 7. 68 Tall Prehistoric Jungle Palms (dark silhouette fronds swaying in storm wind!)
const PALM_TREE_SPOTS = allocateNonOverlappingSpots({
  seed: 507,
  count: 68,
  minRadius: 15.0,
  maxRadius: 112.0,
  footprintRadius: 5.5,
  extraGap: 1.6,
  maxHeight: 28.0,
  minHeight: WATER_LEVEL + 0.5,
  avoidMeadow: 15.0,
  scaleMin: 0.95,
  scaleMax: 1.5,
  ySink: 0.35,
  colliderHeight: 13.0,
  colliderRadius: 2.6,
  topRadius: 4.5,
  category: 'palm'
});

// 8. 55 Dead Haunted Snag Trees (gnarled twisted spooky dead trunks & claw branches!)
const SPOOKY_SNAG_SPOTS = allocateNonOverlappingSpots({
  seed: 508,
  count: 55,
  minRadius: 16.0,
  maxRadius: 118.0,
  footprintRadius: 5.2,
  extraGap: 1.6,
  maxHeight: 34.0,
  minHeight: WATER_LEVEL + 0.5,
  avoidMeadow: 15.5,
  scaleMin: 0.88,
  scaleMax: 1.45,
  ySink: 0.4,
  colliderHeight: 12.0,
  colliderRadius: 2.5,
  topRadius: 4.0,
  category: 'snag'
});

// 9. 110 Dense Giant Prehistoric Ferns & Dark Jungle Bushes
const UNDERSTORY_BUSH_SPOTS = allocateNonOverlappingSpots({
  seed: 509,
  count: 110,
  minRadius: 9.0,
  maxRadius: 92.0,
  footprintRadius: 3.0,
  extraGap: 0.9,
  maxHeight: 20.0,
  minHeight: WATER_LEVEL + 0.35,
  avoidMeadow: 8.5,
  avoidCamera: false,
  scaleMin: 0.85,
  scaleMax: 1.45,
  ySink: 0.14,
  colliderHeight: 0,
  colliderRadius: 0,
  category: 'bush',
  blocksCreatures: false
});

// 10. 76 Lush 3D Yard Grass GLB Patches carpeting open clearings & trails
const YARD_GRASS_SPOTS = allocateNonOverlappingSpots({
  seed: 510,
  count: 76,
  minRadius: 2.5,
  maxRadius: 72.0,
  footprintRadius: 2.5,
  extraGap: 0.8,
  maxHeight: 14.0,
  minHeight: WATER_LEVEL + 0.35,
  avoidMeadow: 0.0,
  avoidCamera: false,
  scaleMin: 0.94,
  scaleMax: 1.55,
  ySink: 0.1,
  colliderHeight: 0,
  colliderRadius: 0,
  category: 'grass',
  blocksCreatures: false,
  anchors: [
    { x: -2.0, z: -3.0, scale: 1.2 },
    { x: 4.5, z: 6.5, scale: 1.25 },
    { x: -8.5, z: 8.5, scale: 1.28 },
    { x: 6.5, z: 14.5, scale: 1.22 },
    { x: -4.5, z: 16.0, scale: 1.24 }
  ]
});

/* ==========================================================================
   CURATED ECOSYSTEM TERRITORIES (HIGH-ALTITUDE FLYERS NEVER HIT TREES!)
   ========================================================================== */
const TREX_TERRITORIES = [
  { x: -3.0, z: 7.0, centerX: -3.0, centerZ: 5.0, rx: 10.0, rz: 8.5, speed: 0.16, scale: 1.05, phase: 0.3, yaw: 0.4 },
  { x: -12.0, z: 25.0, centerX: -10.0, centerZ: 24.0, rx: 8.5, rz: 7.5, speed: 0.14, scale: 0.94, phase: 1.8, yaw: 1.1 },
  { x: 6.0, z: -13.0, centerX: 5.0, centerZ: -13.0, rx: 7.5, rz: 7.0, speed: 0.15, scale: 0.92, phase: 3.1, yaw: -0.9 },
  { x: -22.0, z: 8.0, centerX: -20.0, centerZ: 7.0, rx: 8.0, rz: 7.0, speed: 0.13, scale: 0.88, phase: 4.4, yaw: 2.2 },
  { x: -12.0, z: -19.0, centerX: -12.0, centerZ: -19.0, rx: 8.0, rz: 7.0, speed: 0.15, scale: 1.0, phase: 5.5, yaw: 0.1 },
  { x: 11.0, z: 26.0, centerX: 10.0, centerZ: 26.0, rx: 7.5, rz: 7.0, speed: 0.18, scale: 0.78, phase: 2.4, yaw: -1.6 }
];

// Dragons soar high at 32m–43m — completely clear of every tree crown & camera!
const DRAGON_ROUTES = [
  { cx: -14.0, cz: -18.0, rx: 34.0, rz: 26.0, alt: 33.0, speed: 0.24, scale: 1.08, phase: 0.2, bob: 2.4 },
  { cx: -32.0, cz: -36.0, rx: 30.0, rz: 28.0, alt: 39.0, speed: 0.21, scale: 1.0, phase: 1.6, bob: 2.6 },
  { cx: 6.0, cz: -8.0, rx: 36.0, rz: 28.0, alt: 31.0, speed: 0.26, scale: 0.94, phase: 3.0, bob: 2.0 },
  { cx: -8.0, cz: 14.0, rx: 32.0, rz: 22.0, alt: 36.0, speed: 0.22, scale: 0.9, phase: 4.3, bob: 2.3 },
  { cx: 18.0, cz: -24.0, rx: 32.0, rz: 26.0, alt: 42.0, speed: 0.19, scale: 1.12, phase: 5.4, bob: 2.8 }
];

// Phoenixes soar gracefully at 25m–30m — above every 21m Ancient Tree crown!
const PHOENIX_ROUTES = [
  { cx: 22.0, cz: -14.0, rx: 22.0, rz: 16.0, alt: 25.5, speed: 0.34, scale: 1.05, phase: 0.5, bob: 1.8 },
  { cx: 6.0, cz: 2.0, rx: 24.0, rz: 17.0, alt: 28.5, speed: 0.3, scale: 0.95, phase: 2.6, bob: 2.0 },
  { cx: 34.0, cz: -6.0, rx: 20.0, rz: 15.0, alt: 24.5, speed: 0.36, scale: 0.9, phase: 4.7, bob: 1.6 }
];

const ORC_TERRITORIES = [
  { x: 7.5, z: 10.5, centerX: 7.0, centerZ: 9.5, rx: 7.0, rz: 6.5, speed: 0.22, scale: 1.04, phase: 0.4, yaw: -0.7 },
  { x: -13.0, z: 5.5, centerX: -12.5, centerZ: 5.0, rx: 6.5, rz: 6.0, speed: 0.2, scale: 0.96, phase: 2.5, yaw: 1.2 },
  { x: 8.5, z: -22.0, centerX: 8.0, centerZ: -22.0, rx: 6.5, rz: 6.0, speed: 0.24, scale: 0.92, phase: 4.6, yaw: -1.8 }
];

const TROLL_TERRITORIES = [
  { x: -9.5, z: -5.5, centerX: -9.5, centerZ: -6.0, rx: 7.5, rz: 7.0, speed: 0.17, scale: 1.04, phase: 0.9, yaw: 0.6 },
  { x: 11.5, z: 1.5, centerX: 10.5, centerZ: 1.0, rx: 7.0, rz: 6.5, speed: 0.19, scale: 0.92, phase: 3.7, yaw: -1.3 }
];

const MODEL_SPECS = [
  {
    id: 'trex',
    name: 'T-Rex Pack (x6)',
    url: 'https://appassets.androidplatform.net/assets/models/trex.glb',
    local: true,
    targetHeight: 7.0,
    kind: 'character',
    walkable: true,
    home: { x: TREX_TERRITORIES[0].x, z: TREX_TERRITORIES[0].z },
    territories: TREX_TERRITORIES,
    walkSpeed: 6.8,
    runSpeed: 12.5,
    defaultRoam: true,
    preferredClip: 'Walk',
    cameraOffset: new THREE.Vector3(11.0, 5.2, 13.0),
    targetYOffset: 3.2,
    shadowRadius: 3.8,
    bodyRadius: 3.6
  },
  {
    id: 'ancient_tree',
    name: 'Ancient World Trees',
    url: 'https://appassets.androidplatform.net/assets/models/ancient_tree.glb',
    local: true,
    targetHeight: 21.0,
    kind: 'instanced_prop',
    windAmp: 0.36,
    spots: ANCIENT_TREE_SPOTS,
    home: { x: ANCIENT_TREE_SPOTS[0].x, z: ANCIENT_TREE_SPOTS[0].z },
    cameraOffset: new THREE.Vector3(18.0, 8.5, 20.0),
    targetYOffset: 8.5
  },
  {
    id: 'rock_pile',
    name: 'Basalt Stone Piles',
    url: 'https://res.cloudinary.com/qv3ejner/image/upload/v1796674319/rock_pile_3d_model.glb',
    targetHeight: 4.5,
    kind: 'instanced_prop',
    windAmp: 0.0,
    spots: ROCK_PILE_SPOTS,
    home: { x: ROCK_PILE_SPOTS[0].x, z: ROCK_PILE_SPOTS[0].z },
    cameraOffset: new THREE.Vector3(9.5, 4.0, 10.5),
    targetYOffset: 2.0
  },
  {
    id: 'phoenix',
    name: 'Phoenix Flock (x3)',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228597/phoenix_rigged_animated.glb',
    targetHeight: 4.2,
    kind: 'flyer',
    isPhoenix: true,
    walkable: false,
    home: { x: 22.0, z: -14.0 },
    routes: PHOENIX_ROUTES,
    orbitAltitude: 25.5,
    defaultRoam: true,
    preferredClip: 'fly',
    cameraOffset: new THREE.Vector3(9.0, 3.2, 9.8),
    targetYOffset: 1.8
  },
  {
    id: 'waterfall_animated',
    name: 'Lagoon Fall',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228666/waterfall_animated.glb',
    targetHeight: 16.5,
    kind: 'landmark',
    landmarkStyle: 'waterfall',
    walkable: false,
    home: { x: WF2_POS.x, z: WF2_POS.z },
    ySink: 1.0,
    rotationY: -1.68,
    cameraOffset: new THREE.Vector3(-22.0, 9.5, 16.0),
    targetYOffset: 6.2
  },
  {
    id: 'dragon',
    name: 'Fire Dragon Flight (x5)',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797192581/dragon_with_fire.glb',
    targetHeight: 8.5,
    kind: 'flyer',
    walkable: false,
    home: { x: -14.0, z: -18.0 },
    routes: DRAGON_ROUTES,
    orbitAltitude: 33.0,
    defaultRoam: true,
    preferredClip: 'fly',
    cameraOffset: new THREE.Vector3(15.0, 5.2, 16.0),
    targetYOffset: 3.4
  },
  {
    id: 'volcano',
    name: 'Erupting Volcano',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228373/volcano_erupting_animated.glb',
    targetHeight: 44.0,
    kind: 'landmark',
    landmarkStyle: 'volcano',
    walkable: false,
    home: { x: VOLCANO_POS.x, z: VOLCANO_POS.z },
    ySink: 3.0,
    rotationY: 0.52,
    cameraOffset: new THREE.Vector3(42.0, 21.0, 46.0),
    targetYOffset: 16.0
  },
  {
    id: 'troll',
    name: 'Troll Demon (x2)',
    url: 'https://res.cloudinary.com/qv3ejner/image/upload/v1797237040/troll_demon_rigged_animated.glb',
    targetHeight: 5.8,
    kind: 'character',
    walkable: true,
    home: { x: TROLL_TERRITORIES[0].x, z: TROLL_TERRITORIES[0].z },
    territories: TROLL_TERRITORIES,
    walkSpeed: 5.8,
    runSpeed: 10.6,
    defaultRoam: true,
    preferredClip: 'Walk',
    cameraOffset: new THREE.Vector3(9.2, 4.4, 10.6),
    targetYOffset: 2.9,
    shadowRadius: 2.9,
    bodyRadius: 2.9
  },
  {
    id: 'orc',
    name: 'Orc Demon Patrol (x3)',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228281/orc_warrior_rigged_animated.glb',
    targetHeight: 3.8,
    kind: 'character',
    walkable: true,
    home: { x: ORC_TERRITORIES[0].x, z: ORC_TERRITORIES[0].z },
    territories: ORC_TERRITORIES,
    walkSpeed: 5.4,
    runSpeed: 9.6,
    defaultRoam: true,
    preferredClip: 'walk',
    cameraOffset: new THREE.Vector3(7.2, 3.4, 8.2),
    targetYOffset: 1.9,
    shadowRadius: 1.9,
    bodyRadius: 2.2
  },
  {
    id: 'flora',
    name: 'Red Ginger Grove',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228184/red_ginger_plant_rigged_animated.glb',
    targetHeight: 3.4,
    kind: 'flora',
    walkable: false,
    home: { x: FLORA_PLACEMENTS[0].x, z: FLORA_PLACEMENTS[0].z },
    cameraOffset: new THREE.Vector3(-8.0, 4.0, 9.2),
    targetYOffset: 1.8
  },
  {
    id: 'waterfall_leveled',
    name: 'Twin Falls',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228438/waterfall_realistic_leveled.glb',
    targetHeight: 19.0,
    kind: 'landmark',
    landmarkStyle: 'waterfall',
    walkable: false,
    home: { x: WF1_POS.x, z: WF1_POS.z },
    ySink: 1.2,
    rotationY: -0.68,
    cameraOffset: new THREE.Vector3(-22.0, 10.5, 25.0),
    targetYOffset: 7.0
  },
  {
    id: 'pink_tree',
    name: 'Pink Blossom Grove',
    url: 'https://res.cloudinary.com/qv3ejner/image/upload/v1796663171/laying_under_a_tree_with_pink_leaves_and_wind.glb',
    targetHeight: 13.5,
    kind: 'skinned_prop',
    foliageFix: true,
    spots: PINK_TREE_SPOTS,
    home: { x: PINK_TREE_SPOTS[0].x, z: PINK_TREE_SPOTS[0].z },
    cameraOffset: new THREE.Vector3(14.5, 6.2, 15.5),
    targetYOffset: 5.0
  },
  {
    id: 'yard_grass',
    name: 'Lush Valley Grass',
    url: 'https://res.cloudinary.com/qv3ejner/image/upload/v1796663171/yard_grass-reduced.glb',
    targetHeight: 1.7,
    kind: 'instanced_prop',
    foliageFix: true,
    windAmp: 0.08,
    spots: YARD_GRASS_SPOTS,
    home: { x: YARD_GRASS_SPOTS[0].x, z: YARD_GRASS_SPOTS[0].z },
    cameraOffset: new THREE.Vector3(6.5, 3.0, 7.6),
    targetYOffset: 1.0
  },
  {
    id: 'jungle_tree',
    name: 'Jungle Canopy Forest',
    url: 'https://res.cloudinary.com/qv3ejner/image/upload/v1796674232/tree_3d_model-reduced.glb',
    targetHeight: 17.0,
    kind: 'instanced_prop',
    foliageFix: true,
    windAmp: 0.22,
    spots: JUNGLE_TREE_SPOTS,
    home: { x: JUNGLE_TREE_SPOTS[0].x, z: JUNGLE_TREE_SPOTS[0].z },
    cameraOffset: new THREE.Vector3(16.0, 7.0, 17.5),
    targetYOffset: 6.0
  }
];

/* ==========================================================================
   RENDERER, CAMERA & TOUCH CONTROLS
   ========================================================================== */
const canvas = document.getElementById('scene-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  stencil: false
});

let hdMode = false;
function applyQualitySettings() {
  const maxDpr = hdMode ? Math.min(window.devicePixelRatio || 1, 1.5) : 1.0;
  renderer.setPixelRatio(maxDpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
}

renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = false;
applyQualitySettings();

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.4, 520);
camera.position.copy(CAM_START_POS);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.rotateSpeed = 0.78;
controls.zoomSpeed = 1.05;
controls.panSpeed = 0.95;
controls.screenSpacePanning = false;
controls.maxPolarAngle = Math.PI * 0.455;
controls.minPolarAngle = 0.14;
controls.minDistance = 6.0;
controls.maxDistance = 120.0;
controls.target.copy(CAM_START_TARGET);
controls.update();

const hemiLight = new THREE.HemisphereLight(0x4a7578, 0x101815, 0.92);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0x88b4cc, 1.45);
sunLight.position.set(-42, 46, 32);
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0x305860, 0.55);
fillLight.position.set(50, 24, -28);
scene.add(fillLight);

const lavaRimLight = new THREE.DirectionalLight(0xff3a0a, 1.45);
lavaRimLight.position.set(VOLCANO_POS.x, 26, VOLCANO_POS.z);
scene.add(lavaRimLight);

// Dramatic storm lightning flash light
const lightningLight = new THREE.DirectionalLight(0xcfe8ff, 0.0);
lightningLight.position.set(20, 80, -30);
scene.add(lightningLight);

let baseLavaIntensity = 1.45;
let currentAtmosphereKey = 'haunted';
let lightningFlash = 0;
let nextLightningTimer = 7.5;

/* ==========================================================================
   GPU WIND SWAY SHADER
   ========================================================================== */
const windUniforms = {
  uTime: { value: 0 },
  uWind: { value: 1.15 }
};

function applyWindSwayMaterial(mat, localMinY, localHeight, localWindAmp) {
  if (!mat || localWindAmp <= 0.0001) return mat;
  const cloned = mat.clone();
  const safeH = Math.max(localHeight, 0.01);
  cloned.customProgramCacheKey = () =>
    `wind_${localWindAmp.toFixed(4)}_${localMinY.toFixed(2)}_${safeH.toFixed(2)}`;
  cloned.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windUniforms.uTime;
    shader.uniforms.uWind = windUniforms.uWind;
    shader.uniforms.uMinY = { value: localMinY };
    shader.uniforms.uHeight = { value: safeH };
    shader.uniforms.uWindAmp = { value: localWindAmp };

    shader.vertexShader =
      `uniform float uTime;\nuniform float uWind;\nuniform float uMinY;\nuniform float uHeight;\nuniform float uWindAmp;\n` +
      shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       float wH = clamp((position.y - uMinY) / uHeight, 0.0, 1.0);
       float wBend = wH * wH;
       float wPh = position.x * 1.9 + position.z * 1.5;
       transformed.x += (sin(uTime * 1.25 + wPh) * 0.62 + sin(uTime * 2.4 + wPh * 1.65) * 0.24) * uWindAmp * uWind * wBend;
       transformed.z += cos(uTime * 0.98 + wPh * 1.25) * uWindAmp * 0.72 * uWind * wBend;
      `
    );
  };
  return cloned;
}

/* ==========================================================================
   PROCEDURAL TEXTURES (DARK PREHISTORIC SOIL, VOLCANIC BASALT, BARK)
   ========================================================================== */
function createTerrainDetailTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 5200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 0.7 + Math.random() * 2.5;
    const v = 108 + Math.floor((Math.random() - 0.5) * 72);
    ctx.fillStyle = `rgb(${v},${v + 5},${v - 2})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(52, 52);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRockTexture(baseHex, accentHex, streakHex) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 950; i++) {
    ctx.fillStyle = i % 5 === 0 ? accentHex : i % 2 === 0 ? 'rgba(0,0,0,0.38)' : streakHex;
    ctx.fillRect(Math.random() * size, Math.random() * size, 2 + Math.random() * 9, 2 + Math.random() * 6);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 3);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftCircleTexture(innerColor, outerColor) {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0, innerColor);
  g.addColorStop(0.52, innerColor.replace(/[\d.]+\)$/, '0.35)'));
  g.addColorStop(1, outerColor);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const contactShadowTex = createSoftCircleTexture('rgba(2, 4, 5, 0.65)', 'rgba(2, 4, 5, 0.0)');
const emberGlowTex = createSoftCircleTexture('rgba(255, 145, 45, 0.95)', 'rgba(255, 45, 10, 0.0)');
const mistGlowTex = createSoftCircleTexture('rgba(170, 225, 220, 0.34)', 'rgba(130, 195, 190, 0.0)');
const eerieFireflyTex = createSoftCircleTexture('rgba(185, 255, 130, 0.9)', 'rgba(90, 210, 80, 0.0)');
const volcanicBasaltTex = createRockTexture('#181312', 'rgba(225, 68, 18, 0.55)', 'rgba(38, 30, 28, 0.55)');
const darkBarkTex = createRockTexture('#261c15', 'rgba(42, 62, 34, 0.45)', 'rgba(14, 10, 8, 0.55)');

function createContactShadow(radius) {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(radius * 2, radius * 2),
    new THREE.MeshBasicMaterial({
      map: contactShadowTex,
      transparent: true,
      depthWrite: false
    })
  );
  mesh.rotation.x = -Math.PI / 2;
  mesh.renderOrder = 1;
  scene.add(mesh);
  return mesh;
}

/* ==========================================================================
   SCARY HAUNTED SKY DOME & ATMOSPHERES
   ========================================================================== */
const skyUniforms = {
  topColor: { value: new THREE.Color(0x04090c) },
  midColor: { value: new THREE.Color(0x102320) },
  bottomColor: { value: new THREE.Color(0x1e362e) },
  groundFogColor: { value: new THREE.Color(0x0d1715) },
  sunDir: { value: new THREE.Vector3(-0.5, 0.36, 0.52).normalize() },
  sunColor: { value: new THREE.Color(0x9ac6d4) }
};

const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(310, 22, 16),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 bottomColor;
      uniform vec3 groundFogColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = dir.y;
        vec3 col;
        if (h < 0.0) {
          col = mix(bottomColor, groundFogColor, smoothstep(0.0, -0.18, h));
        } else {
          col = mix(bottomColor, midColor, smoothstep(0.0, 0.24, h));
          col = mix(col, topColor, smoothstep(0.20, 0.78, h));
          float sunAmt = max(dot(dir, normalize(sunDir)), 0.0);
          col += sunColor * pow(sunAmt, 44.0) * 0.75;
          col += sunColor * pow(sunAmt, 6.0) * 0.16;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `
  })
);
scene.add(skyDome);

const ATMOSPHERES = {
  haunted: {
    top: 0x04090c, mid: 0x0f2220, bottom: 0x203830,
    fog: 0x0d1a18, fogDensity: 0.0076,
    sun: 0x9ac6da, sunInt: 1.55, sunPos: [-36, 46, 28],
    hemiSky: 0x568286, hemiGround: 0x0e1913, hemiInt: 0.96,
    lavaInt: 1.45, exposure: 1.06, storm: true
  },
  volcanic: {
    top: 0x07080e, mid: 0x3b110d, bottom: 0x9c2c10,
    fog: 0x1d0d0b, fogDensity: 0.0068,
    sun: 0xff6e38, sunInt: 1.75, sunPos: [-42, 26, -28],
    hemiSky: 0xa64e34, hemiGround: 0x151013, hemiInt: 0.9,
    lavaInt: 1.85, exposure: 1.1, storm: true
  },
  sunset: {
    top: 0x141e38, mid: 0x9c381f, bottom: 0xe68c48,
    fog: 0x331f1a, fogDensity: 0.0054,
    sun: 0xffb366, sunInt: 2.15, sunPos: [-38, 36, 34],
    hemiSky: 0xf0c9a8, hemiGround: 0x1c2d1f, hemiInt: 1.02,
    lavaInt: 1.15, exposure: 1.1, storm: false
  },
  noon: {
    top: 0x1d68ad, mid: 0x62b4d4, bottom: 0xcbe6df,
    fog: 0x72a8a5, fogDensity: 0.0038,
    sun: 0xfff3d6, sunInt: 2.25, sunPos: [32, 54, 28],
    hemiSky: 0xd4effa, hemiGround: 0x1f3d23, hemiInt: 1.0,
    lavaInt: 0.65, exposure: 1.04, storm: false
  }
};

scene.fog = new THREE.FogExp2(ATMOSPHERES.haunted.fog, ATMOSPHERES.haunted.fogDensity);

function setAtmosphere(key) {
  currentAtmosphereKey = ATMOSPHERES[key] ? key : 'haunted';
  const a = ATMOSPHERES[currentAtmosphereKey];
  skyUniforms.topColor.value.setHex(a.top);
  skyUniforms.midColor.value.setHex(a.mid);
  skyUniforms.bottomColor.value.setHex(a.bottom);
  skyUniforms.groundFogColor.value.setHex(a.fog);
  skyUniforms.sunDir.value.set(a.sunPos[0], a.sunPos[1], a.sunPos[2]).normalize();
  scene.fog.color.setHex(a.fog);
  scene.fog.density = a.fogDensity;
  sunLight.color.setHex(a.sun);
  sunLight.intensity = a.sunInt;
  sunLight.position.set(a.sunPos[0], a.sunPos[1], a.sunPos[2]);
  hemiLight.color.setHex(a.hemiSky);
  hemiLight.groundColor.setHex(a.hemiGround);
  hemiLight.intensity = a.hemiInt;
  baseLavaIntensity = a.lavaInt;
  lavaRimLight.intensity = a.lavaInt;
  renderer.toneMappingExposure = a.exposure;
}

/* ==========================================================================
   TERRAIN, DARK LAGOON & MASSIVE DENSE SCARY PREHISTORIC JUNGLE
   ========================================================================== */
function buildTerrain() {
  const geo = new THREE.PlaneGeometry(420, 420, 100, 100);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  // Dark, moody, realistic prehistoric forest floor colors
  const cMoss = new THREE.Color(0x1e4023);
  const cDeepJungle = new THREE.Color(0x2d5428);
  const cMudTrail = new THREE.Color(0x473a2b);
  const cBank = new THREE.Color(0x524837);
  const cRock = new THREE.Color(0x2d2925);
  const cBasalt = new THREE.Color(0x161212);
  const cMagma = new THREE.Color(0xd1380f);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const dVolc = Math.hypot(x - VOLCANO_POS.x, z - VOLCANO_POS.z);
    const n = 0.5 + 0.5 * Math.sin(x * 0.14) * Math.cos(z * 0.13);
    const trailCurveX = -3.0 + Math.sin(z * 0.07) * 8.0;
    const onTrail = Math.abs(x - trailCurveX) < 3.2 && z > -24 && z < 40 && y > WATER_LEVEL + 0.35;

    if (y < WATER_LEVEL + 0.25) {
      tmp.copy(cBank).lerp(cRock, 0.42);
    } else if (dVolc < 38.0) {
      const vt = THREE.MathUtils.clamp(1.0 - dVolc / 38.0, 0, 1);
      const lavaCrack = Math.max(0, Math.sin(x * 0.45 + z * 0.35) * Math.cos(x * 0.28 - z * 0.42));
      tmp.copy(cBasalt).lerp(cMagma, Math.pow(vt, 1.3) * (0.48 + lavaCrack * 0.52));
    } else if (y > 6.5) {
      tmp.copy(cRock).lerp(cBasalt, THREE.MathUtils.clamp((y - 6.5) / 14.0, 0, 1));
    } else {
      tmp.copy(cMoss).lerp(cDeepJungle, n);
      if (onTrail) tmp.lerp(cMudTrail, 0.56);
      if (y > 2.8) tmp.lerp(cRock, THREE.MathUtils.clamp((y - 2.8) / 4.2, 0, 0.72));
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const detailTex = createTerrainDetailTexture();
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, map: detailTex });
  scene.add(new THREE.Mesh(geo, mat));
}

const waterUniforms = {
  uTime: { value: 0 },
  uDeepColor: { value: new THREE.Color(0x063542) },
  uShallowColor: { value: new THREE.Color(0x157d84) },
  uFoamColor: { value: new THREE.Color(0xa6e8ea) }
};

function buildWaterLagoon() {
  const geo = new THREE.PlaneGeometry(140, 175, 28, 28);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    uniforms: waterUniforms,
    vertexShader: `
      uniform float uTime;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        vUv = uv;
        vec3 p = position;
        float w = sin(p.x * 0.44 + uTime * 2.1) * 0.055 + cos(p.z * 0.50 - uTime * 1.75) * 0.055;
        p.y += w;
        vWave = w;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uFoamColor;
      varying vec2 vUv;
      varying float vWave;
      void main() {
        float r1 = sin(vUv.x * 62.0 + uTime * 2.4) * cos(vUv.y * 62.0 - uTime * 2.0);
        vec3 col = mix(uDeepColor, uShallowColor, 0.5 + 0.5 * r1);
        float foam = smoothstep(0.05, 0.098, vWave + r1 * 0.03);
        col = mix(col, uFoamColor, foam * 0.45);
        gl_FragColor = vec4(col, 0.86);
      }
    `
  });
  const water = new THREE.Mesh(geo, mat);
  water.position.set(28.0, WATER_LEVEL, 18.0);
  scene.add(water);
}

// 95 Towering Scary Twisted Dark Jungle Giants (gnarled trunks + dark layered forest canopy + vines!)
function buildDarkJungleGiants() {
  const spots = DARK_GIANT_SPOTS;
  if (!spots.length) return;

  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.92, 11.5, 7, 4);
  trunkGeo.translate(0, 5.75, 0);
  const tp = trunkGeo.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const y = tp.getY(i);
    const twist = Math.sin(y * 0.45) * 0.42;
    tp.setX(i, tp.getX(i) + twist);
    tp.setZ(i, tp.getZ(i) + Math.cos(y * 0.38) * 0.28);
  }
  trunkGeo.computeVertexNormals();
  const trunkMat = new THREE.MeshLambertMaterial({ map: darkBarkTex, color: 0x3b2d22 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);

  const crownGeo = new THREE.IcosahedronGeometry(3.4, 1);
  const crownMat = applyWindSwayMaterial(
    new THREE.MeshLambertMaterial({ color: 0x1f4a24 }),
    -3.4,
    6.8,
    0.22
  );
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, spots.length * 5);

  // Creepy hanging jungle vines draped from high branches
  const vineGeo = new THREE.CylinderGeometry(0.04, 0.02, 5.2, 4);
  vineGeo.translate(0, -2.6, 0);
  const vineMat = applyWindSwayMaterial(
    new THREE.MeshLambertMaterial({ color: 0x1e3b1c }),
    -5.2,
    5.2,
    0.35
  );
  const vines = new THREE.InstancedMesh(vineGeo, vineMat, spots.length * 2);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const offsets = [
    [0, 12.0, 0, 1.38, 0.85, 1.38],
    [2.6, 10.4, 1.4, 1.02, 0.76, 1.02],
    [-2.5, 10.8, -1.3, 1.05, 0.78, 1.05],
    [0.4, 9.8, -2.6, 0.94, 0.72, 0.94],
    [-0.5, 13.8, 0.4, 0.92, 0.68, 0.92]
  ];

  spots.forEach((sp, i) => {
    dummy.position.set(sp.x, sp.y - sp.ySink, sp.z);
    dummy.rotation.set(0, sp.rotY, 0);
    dummy.scale.setScalar(sp.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    const cosR = Math.cos(sp.rotY);
    const sinR = Math.sin(sp.rotY);
    for (let c = 0; c < 5; c++) {
      const idx = i * 5 + c;
      const [ox, oy, oz, sx, sy, sz] = offsets[c];
      const rx = (ox * cosR - oz * sinR) * sp.scale;
      const rz = (ox * sinR + oz * cosR) * sp.scale;
      dummy.position.set(sp.x + rx, sp.y + oy * sp.scale, sp.z + rz);
      dummy.rotation.set(c * 0.45, sp.rotY + c, 0.18);
      dummy.scale.set(sx * sp.scale, sy * sp.scale, sz * sp.scale);
      dummy.updateMatrix();
      crowns.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.32 + ((i + c) % 5) * 0.015, 0.42, 0.13 + c * 0.022);
      crowns.setColorAt(idx, tint);
    }

    for (let v = 0; v < 2; v++) {
      const a = sp.rotY + v * 2.8 + 0.5;
      const vr = 2.4 * sp.scale;
      dummy.position.set(sp.x + Math.cos(a) * vr, sp.y + 9.8 * sp.scale, sp.z + Math.sin(a) * vr);
      dummy.rotation.set(0, a, 0);
      dummy.scale.setScalar(sp.scale);
      dummy.updateMatrix();
      vines.setMatrixAt(i * 2 + v, dummy.matrix);
    }
  });
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  vines.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  trunks.frustumCulled = false;
  crowns.frustumCulled = false;
  vines.frustumCulled = false;
  scene.add(trunks);
  scene.add(crowns);
  scene.add(vines);
}

// 55 Eerie Gnarled Dead Snag Trees with twisted claw-like silhouette branches
function buildSpookySnagTrees() {
  const spots = SPOOKY_SNAG_SPOTS;
  if (!spots.length) return;

  const trunkGeo = new THREE.CylinderGeometry(0.16, 0.65, 9.6, 6, 4);
  trunkGeo.translate(0, 4.8, 0);
  const tp = trunkGeo.attributes.position;
  for (let i = 0; i < tp.count; i++) {
    const y = tp.getY(i);
    tp.setX(i, tp.getX(i) + Math.pow(y / 9.6, 1.5) * 1.4);
  }
  trunkGeo.computeVertexNormals();

  const branchGeo = new THREE.CylinderGeometry(0.06, 0.24, 4.5, 5);
  branchGeo.translate(0, 2.25, 0);

  const snagMat = new THREE.MeshLambertMaterial({ map: darkBarkTex, color: 0x261f1b });
  const trunks = new THREE.InstancedMesh(trunkGeo, snagMat, spots.length);
  const branches = new THREE.InstancedMesh(branchGeo, snagMat, spots.length * 3);

  const dummy = new THREE.Object3D();
  spots.forEach((sp, i) => {
    dummy.position.set(sp.x, sp.y - sp.ySink, sp.z);
    dummy.rotation.set(0, sp.rotY, 0);
    dummy.scale.setScalar(sp.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    const cosR = Math.cos(sp.rotY);
    const sinR = Math.sin(sp.rotY);
    for (let b = 0; b < 3; b++) {
      const hFrac = 0.55 + b * 0.16;
      const offX = Math.pow(hFrac, 1.5) * 1.4 * sp.scale;
      const bx = sp.x + offX * cosR;
      const bz = sp.z - offX * sinR;
      const by = sp.y - sp.ySink + hFrac * 9.6 * sp.scale;
      dummy.position.set(bx, by, bz);
      dummy.rotation.set(0.55 + b * 0.12, sp.rotY + b * 2.1, 0.45);
      dummy.scale.setScalar(sp.scale * (0.85 - b * 0.14));
      dummy.updateMatrix();
      branches.setMatrixAt(i * 3 + b, dummy.matrix);
    }
  });
  trunks.instanceMatrix.needsUpdate = true;
  branches.instanceMatrix.needsUpdate = true;
  trunks.frustumCulled = false;
  branches.frustumCulled = false;
  scene.add(trunks);
  scene.add(branches);
}

// 68 Tall Prehistoric Jungle Palms
function buildPrehistoricPalms() {
  const spots = PALM_TREE_SPOTS;
  if (!spots.length) return;

  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.48, 10.4, 7, 5);
  trunkGeo.translate(0, 5.2, 0);
  const tPos = trunkGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const py = tPos.getY(i);
    const bend = Math.pow(py / 10.4, 1.8) * 1.25;
    tPos.setX(i, tPos.getX(i) + bend);
  }
  trunkGeo.computeVertexNormals();
  const trunkMat = new THREE.MeshLambertMaterial({ map: darkBarkTex, color: 0x5c4936 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);

  const fShape = new THREE.Shape();
  fShape.moveTo(0, 0);
  fShape.quadraticCurveTo(0.66, 1.5, 0.34, 3.6);
  fShape.lineTo(0, 4.8);
  fShape.lineTo(-0.34, 3.6);
  fShape.quadraticCurveTo(-0.66, 1.5, 0, 0);
  const frondGeo = new THREE.ShapeGeometry(fShape, 5);
  const fPos = frondGeo.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const py = fPos.getY(i);
    const px = fPos.getX(i);
    const zOut = py * 0.86;
    const yArch = Math.sin((py / 4.8) * Math.PI * 0.72) * 1.45 - Math.pow(py / 4.8, 2.2) * 1.35;
    fPos.setXYZ(i, px, yArch - Math.abs(px) * 0.25, zOut);
  }
  frondGeo.computeVertexNormals();
  const frondMat = applyWindSwayMaterial(
    new THREE.MeshLambertMaterial({ color: 0x265c29, side: THREE.DoubleSide }),
    -1.3,
    2.8,
    0.26
  );

  const frondsPerPalm = 8;
  const fronds = new THREE.InstancedMesh(frondGeo, frondMat, spots.length * frondsPerPalm);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  let fIdx = 0;
  spots.forEach((sp, i) => {
    dummy.position.set(sp.x, sp.y - sp.ySink, sp.z);
    dummy.rotation.set(0, sp.rotY, 0);
    dummy.scale.setScalar(sp.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    const topLocalX = 1.25 * sp.scale;
    const cosR = Math.cos(sp.rotY);
    const sinR = Math.sin(sp.rotY);
    const topX = sp.x + topLocalX * cosR;
    const topZ = sp.z - topLocalX * sinR;
    const topY = sp.y - sp.ySink + 10.2 * sp.scale;

    for (let f = 0; f < frondsPerPalm; f++) {
      const a = (f / frondsPerPalm) * Math.PI * 2 + sp.rotY;
      const pitch = 0.14 + (f % 2) * 0.22;
      const fScale = sp.scale * (0.92 + (f % 3) * 0.1);
      dummy.position.set(topX, topY, topZ);
      dummy.rotation.set(pitch, a, 0);
      dummy.scale.setScalar(fScale);
      dummy.updateMatrix();
      fronds.setMatrixAt(fIdx, dummy.matrix);
      tint.setHSL(0.31 + ((i + f) % 4) * 0.014, 0.48, 0.17 + (f % 2) * 0.04);
      fronds.setColorAt(fIdx, tint);
      fIdx++;
    }
  });
  trunks.instanceMatrix.needsUpdate = true;
  fronds.instanceMatrix.needsUpdate = true;
  if (fronds.instanceColor) fronds.instanceColor.needsUpdate = true;
  trunks.frustumCulled = false;
  fronds.frustumCulled = false;
  scene.add(trunks);
  scene.add(fronds);
}

// 110 Giant Prehistoric Understory Ferns & Dark Bushes
function buildTropicalUnderstory() {
  const spots = UNDERSTORY_BUSH_SPOTS;
  if (!spots.length) return;

  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.48, 0.85, 0.24, 1.95);
  shape.lineTo(0, 2.6);
  shape.lineTo(-0.24, 1.95);
  shape.quadraticCurveTo(-0.48, 0.85, 0, 0);

  const frondGeo = new THREE.ShapeGeometry(shape, 4);
  const pos = frondGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    pos.setZ(i, py * py * 0.22);
  }
  frondGeo.computeVertexNormals();

  const fernMat = applyWindSwayMaterial(
    new THREE.MeshLambertMaterial({ color: 0x28612b, side: THREE.DoubleSide }),
    0.0,
    2.6,
    0.2
  );

  const bladesPerBush = 6;
  const inst = new THREE.InstancedMesh(frondGeo, fernMat, spots.length * bladesPerBush);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  let idx = 0;
  spots.forEach((sp, ci) => {
    for (let b = 0; b < bladesPerBush; b++) {
      const a = (b / bladesPerBush) * Math.PI * 2 + sp.rotY;
      const sc = sp.scale * (0.74 + (b % 3) * 0.2);
      dummy.position.set(sp.x + Math.cos(a) * 0.3, sp.y - sp.ySink, sp.z + Math.sin(a) * 0.3);
      dummy.rotation.set(0.42 + (b % 2) * 0.14, a, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.31 + ((ci + b) % 4) * 0.015, 0.46, 0.18 + (b % 3) * 0.035);
      inst.setColorAt(idx, tint);
      idx++;
    }
  });
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  inst.frustumCulled = false;
  scene.add(inst);
}

/* ==========================================================================
   ATMOSPHERIC PARTICLES (VOLCANIC EMBERS, WATERFALL MIST, EERIE FIREFLIES)
   ========================================================================== */
function createParticles(count, tex, size, initFn) {
  const geo = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const velocities = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) initFn(i, positions, velocities, true);
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    map: tex,
    size,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending
  });
  const pts = new THREE.Points(geo, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  return { pts, positions, velocities, count, initFn };
}

const embers = createParticles(64, emberGlowTex, 1.55, (i, p, v, first) => {
  const a = Math.random() * Math.PI * 2;
  const r = Math.random() * 6.5;
  p[i * 3] = VOLCANO_POS.x + Math.cos(a) * r;
  p[i * 3 + 1] = first ? 32.0 + Math.random() * 30.0 : 34.0 + Math.random() * 4.5;
  p[i * 3 + 2] = VOLCANO_POS.z + Math.sin(a) * r;
  v[i * 3] = (Math.random() - 0.5) * 2.4;
  v[i * 3 + 1] = 3.6 + Math.random() * 4.4;
  v[i * 3 + 2] = (Math.random() - 0.5) * 2.4;
});

const mist = createParticles(36, mistGlowTex, 2.6, (i, p, v, first) => {
  const wf = i % 2 === 0 ? { x: WF1_POS.x - 3.5, z: WF1_POS.z + 4.5 } : { x: WF2_POS.x - 4.5, z: WF2_POS.z };
  p[i * 3] = wf.x + (Math.random() - 0.5) * 8.0;
  p[i * 3 + 1] = first ? WATER_LEVEL + Math.random() * 3.8 : WATER_LEVEL + 0.1;
  p[i * 3 + 2] = wf.z + (Math.random() - 0.5) * 8.0;
  v[i * 3] = (Math.random() - 0.5) * 0.45;
  v[i * 3 + 1] = 0.55 + Math.random() * 0.65;
  v[i * 3 + 2] = (Math.random() - 0.5) * 0.45;
});

const eerieSpores = createParticles(58, eerieFireflyTex, 0.78, (i, p, v, first) => {
  const a = Math.random() * Math.PI * 2;
  const r = 5.0 + Math.random() * 58.0;
  p[i * 3] = Math.cos(a) * r;
  p[i * 3 + 2] = Math.sin(a) * r;
  const gy = Math.max(WATER_LEVEL, getTerrainHeight(p[i * 3], p[i * 3 + 2]));
  p[i * 3 + 1] = gy + (first ? 0.8 + Math.random() * 11.0 : 0.6 + Math.random() * 2.0);
  v[i * 3] = (Math.random() - 0.5) * 0.75;
  v[i * 3 + 1] = 0.22 + Math.random() * 0.42;
  v[i * 3 + 2] = (Math.random() - 0.5) * 0.75;
});

function updateParticles(dt) {
  for (let i = 0; i < embers.count; i++) {
    embers.positions[i * 3] += embers.velocities[i * 3] * dt;
    embers.positions[i * 3 + 1] += embers.velocities[i * 3 + 1] * dt;
    embers.positions[i * 3 + 2] += embers.velocities[i * 3 + 2] * dt;
    if (embers.positions[i * 3 + 1] > 66.0) embers.initFn(i, embers.positions, embers.velocities, false);
  }
  embers.pts.geometry.attributes.position.needsUpdate = true;

  for (let i = 0; i < mist.count; i++) {
    mist.positions[i * 3] += mist.velocities[i * 3] * dt;
    mist.positions[i * 3 + 1] += mist.velocities[i * 3 + 1] * dt;
    mist.positions[i * 3 + 2] += mist.velocities[i * 3 + 2] * dt;
    if (mist.positions[i * 3 + 1] > WATER_LEVEL + 4.5) mist.initFn(i, mist.positions, mist.velocities, false);
  }
  mist.pts.geometry.attributes.position.needsUpdate = true;

  for (let i = 0; i < eerieSpores.count; i++) {
    eerieSpores.positions[i * 3] += eerieSpores.velocities[i * 3] * dt;
    eerieSpores.positions[i * 3 + 1] += eerieSpores.velocities[i * 3 + 1] * dt;
    eerieSpores.positions[i * 3 + 2] += eerieSpores.velocities[i * 3 + 2] * dt;
    if (eerieSpores.positions[i * 3 + 1] > 16.0) eerieSpores.initFn(i, eerieSpores.positions, eerieSpores.velocities, false);
  }
  eerieSpores.pts.geometry.attributes.position.needsUpdate = true;
}

/* ==========================================================================
   GLB LOADER, FOLIAGE DISTANCE FIX & VOLCANO BASALT SHADING
   ========================================================================== */
const gltfLoader = new GLTFLoader();
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
gltfLoader.setDRACOLoader(dracoLoader);
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

const entities = {};
const mixerEntries = [];
let loadedCount = 0;
let globalPaused = false;
let globalSpeed = 1.0;
let focusedId = 'overview';
let autoTour = false;
let tourTime = 0;
let cameraTransition = null;
let screenShake = 0;
let frameCounter = 0;
let stepSoundTimer = 0;
const joystick = { dx: 0, dy: 0 };

const HERO_MAX_TEX_SIZE = Math.min(renderer.capabilities.maxTextureSize || 2048, 768);
const PROP_MAX_TEX_SIZE = Math.min(renderer.capabilities.maxTextureSize || 2048, 512);
const TEX_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap'];

canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  globalPaused = true;
}, false);

canvas.addEventListener('webglcontextrestored', () => {
  globalPaused = false;
  applyQualitySettings();
}, false);

function processTexture(tex, maxSize, darkenVolcanoRock) {
  if (!tex || !tex.image || tex.userData._processed) return;
  const img = tex.image;
  const w = img.width || img.naturalWidth || 0;
  const h = img.height || img.naturalHeight || 0;
  if (w <= 0 || h <= 0) return;
  const needsResize = w > maxSize || h > maxSize;
  if (!needsResize && !darkenVolcanoRock) {
    tex.userData._processed = true;
    return;
  }
  try {
    const scale = needsResize ? maxSize / Math.max(w, h) : 1.0;
    const nw = Math.max(1, Math.round(w * scale));
    const nh = Math.max(1, Math.round(h * scale));
    const c = document.createElement('canvas');
    c.width = nw;
    c.height = nh;
    const ctx = c.getContext('2d');
    if (ctx) {
      if (darkenVolcanoRock) {
        ctx.filter = 'brightness(0.56) contrast(1.26) saturate(1.18)';
      }
      ctx.drawImage(img, 0, 0, nw, nh);
      tex.image = c;
      tex.needsUpdate = true;
      tex.userData._processed = true;
    }
  } catch (_) {}
}

function fixFoliageDistanceVisibility(m) {
  if (!m) return;
  const name = (m.name || '').toLowerCase();
  const isAlphaLeaf = (typeof m.alphaTest === 'number' && m.alphaTest > 0) || name.includes('leave') || name.includes('leaf') || name.includes('petal') || name.includes('foliage');
  if (!isAlphaLeaf) return;

  if (typeof m.alphaTest === 'number' && m.alphaTest > 0.16) {
    m.alphaTest = 0.14;
  }
  m.side = THREE.DoubleSide;
  m.depthWrite = true;
  m.transparent = false;

  if (m.map) {
    m.map.generateMipmaps = false;
    m.map.minFilter = THREE.LinearFilter;
    m.map.magFilter = THREE.LinearFilter;
    m.map.needsUpdate = true;
  }
  if (m.alphaMap) {
    m.alphaMap.generateMipmaps = false;
    m.alphaMap.minFilter = THREE.LinearFilter;
    m.alphaMap.magFilter = THREE.LinearFilter;
    m.alphaMap.needsUpdate = true;
  }
  m.needsUpdate = true;
}

function sanitizeGeometry(geo) {
  if (!geo || !geo.attributes) return false;
  const pos = geo.attributes.position;
  if (!pos || !pos.array || pos.count <= 0 || pos.array.byteLength <= 0) return false;

  for (const key of Object.keys(geo.attributes)) {
    const attr = geo.attributes[key];
    if (!attr) {
      geo.deleteAttribute(key);
      continue;
    }
    const arr = attr.isInterleavedBufferAttribute ? attr.data && attr.data.array : attr.array;
    if (!arr || arr.byteLength <= 0 || attr.count <= 0) geo.deleteAttribute(key);
  }

  if (geo.index) {
    const idxArr = geo.index.array;
    if (!idxArr || idxArr.byteLength <= 0 || geo.index.count <= 0) geo.setIndex(null);
  }
  return true;
}

function enhanceVolcanoMaterial(obj, m) {
  if (m.userData._volcEnhanced) return;
  m.userData._volcEnhanced = true;

  const name = `${obj.name || ''} ${m.name || ''}`.toLowerCase();
  const isSmoke =
    name.includes('smoke') || name.includes('ash') || name.includes('cloud') ||
    name.includes('plume') || name.includes('steam') || m.transparent === true;

  const hasWarmColor = m.color && m.color.r > 0.62 && m.color.g < 0.55 && m.color.b < 0.3;
  const hasWarmEmissive = m.emissive && (m.emissive.r > 0.25 || m.emissive.g > 0.15);
  const isLava =
    !isSmoke && (
      name.includes('lava') || name.includes('magma') || name.includes('fire') ||
      name.includes('glow') || name.includes('ember') || name.includes('flame') ||
      hasWarmColor || hasWarmEmissive
    );

  if (isSmoke) {
    if (m.color) m.color.multiplyScalar(0.42);
    if (m.emissive) {
      m.emissive.setHex(0x1f0a04);
      m.emissiveIntensity = 0.28;
    }
    if (typeof m.roughness === 'number') m.roughness = 1.0;
    if (typeof m.metalness === 'number') m.metalness = 0.0;
    if (m.transparent && typeof m.opacity === 'number') {
      m.opacity = Math.min(m.opacity, 0.72);
    }
    TEX_SLOTS.forEach((slot) => { if (m[slot]) processTexture(m[slot], PROP_MAX_TEX_SIZE, false); });
  } else if (isLava) {
    if (m.color) m.color.setHex(0xff5e12);
    if (m.emissive) {
      m.emissive.setHex(0xff3808);
      m.emissiveIntensity = 1.95;
    }
    if (typeof m.roughness === 'number') m.roughness = 0.3;
    if (typeof m.metalness === 'number') m.metalness = 0.05;
    TEX_SLOTS.forEach((slot) => { if (m[slot]) processTexture(m[slot], HERO_MAX_TEX_SIZE, false); });
  } else {
    if (m.map) processTexture(m.map, HERO_MAX_TEX_SIZE, true);
    TEX_SLOTS.forEach((slot) => {
      if (slot !== 'map' && m[slot]) processTexture(m[slot], HERO_MAX_TEX_SIZE, false);
    });
    if (m.color) m.color.multiplyScalar(0.45);
    if (typeof m.roughness === 'number') m.roughness = 0.94;
    if (typeof m.metalness === 'number') m.metalness = 0.04;
    if (m.emissiveMap && m.emissive) {
      m.emissive.setHex(0xff4510);
      m.emissiveIntensity = 1.65;
    } else if (m.emissive) {
      m.emissive.setHex(0x000000);
      m.emissiveIntensity = 0.0;
    }
  }
}

function computePrimaryBounds(rawScene, anchorToLargestMesh) {
  rawScene.updateMatrixWorld(true);
  if (!anchorToLargestMesh) return new THREE.Box3().setFromObject(rawScene);

  let bestMesh = null;
  let bestScore = -1;
  const tmpBox = new THREE.Box3();
  const tmpSize = new THREE.Vector3();

  rawScene.traverse((obj) => {
    if (obj.isMesh && obj.geometry && obj.geometry.attributes && obj.geometry.attributes.position) {
      tmpBox.setFromObject(obj);
      tmpBox.getSize(tmpSize);
      const volume = Math.max(tmpSize.x, 0.01) * Math.max(tmpSize.y, 0.01) * Math.max(tmpSize.z, 0.01);
      const verts = obj.geometry.attributes.position.count;
      const score = volume * 0.7 + verts * 0.001;
      if (score > bestScore) {
        bestScore = score;
        bestMesh = obj;
      }
    }
  });
  if (bestMesh) return new THREE.Box3().setFromObject(bestMesh);
  return new THREE.Box3().setFromObject(rawScene);
}

function normalizeModelRoot(rawScene, targetHeight, landmarkStyle, maxTexSize = HERO_MAX_TEX_SIZE, applyFoliageFix = false) {
  rawScene.position.set(0, 0, 0);
  rawScene.rotation.set(0, 0, 0);
  rawScene.scale.set(1, 1, 1);

  const toRemove = [];
  rawScene.traverse((obj) => {
    if (obj.isMesh || obj.isPoints || obj.isLine) {
      if (!sanitizeGeometry(obj.geometry)) {
        toRemove.push(obj);
        return;
      }
      obj.castShadow = false;
      obj.receiveShadow = false;
      obj.frustumCulled = false;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      mats.forEach((m) => {
        if (!m) return;
        if (landmarkStyle === 'volcano') {
          enhanceVolcanoMaterial(obj, m);
        } else {
          TEX_SLOTS.forEach((slot) => {
            if (m[slot]) processTexture(m[slot], maxTexSize, false);
          });
          if (typeof m.metalness === 'number' && m.metalness > 0.6) m.metalness = 0.36;
          if (typeof m.roughness === 'number' && m.roughness < 0.28) m.roughness = 0.36;
          if (applyFoliageFix || (typeof m.alphaTest === 'number' && m.alphaTest > 0.25)) {
            fixFoliageDistanceVisibility(m);
          }
        }
      });
    }
  });
  toRemove.forEach((bad) => {
    if (bad.parent) bad.parent.remove(bad);
  });

  const wrapper = new THREE.Group();
  wrapper.add(rawScene);
  wrapper.updateMatrixWorld(true);

  const isLandmark = landmarkStyle === 'volcano' || landmarkStyle === 'waterfall';
  const box = computePrimaryBounds(rawScene, isLandmark);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const refDim = isLandmark
    ? Math.max(size.y, size.x * 0.42, size.z * 0.42, 0.001)
    : Math.max(size.y, size.x * 0.55, size.z * 0.55, 0.001);
  const scale = targetHeight / refDim;

  rawScene.scale.setScalar(scale);
  rawScene.position.set(
    -center.x * scale,
    -box.min.y * scale,
    -center.z * scale
  );

  if (landmarkStyle === 'volcano') {
    const baseR = Math.max(size.x, size.z) * scale * 0.48;
    const skirtGeo = new THREE.CylinderGeometry(baseR * 0.92, baseR * 1.28, 10.0, 22);
    const skirtMat = new THREE.MeshLambertMaterial({ map: volcanicBasaltTex });
    const skirt = new THREE.Mesh(skirtGeo, skirtMat);
    skirt.position.set(0, -3.3, 0);
    wrapper.add(skirt);

    const craterGlow = new THREE.Mesh(
      new THREE.CircleGeometry(baseR * 0.17, 16),
      new THREE.MeshBasicMaterial({ color: 0xff4c0e, transparent: true, opacity: 0.8 })
    );
    craterGlow.rotation.x = -Math.PI / 2;
    craterGlow.position.set(0, targetHeight * 0.78, 0);
    wrapper.add(craterGlow);
  }

  wrapper.updateMatrixWorld(true);
  return { wrapper, scale, size };
}

function scatterInstancedGLB(rawScene, spots, targetHeight, windAmp = 0.0, applyFoliageFix = false) {
  const { wrapper } = normalizeModelRoot(rawScene, targetHeight, null, PROP_MAX_TEX_SIZE, applyFoliageFix);
  wrapper.updateMatrixWorld(true);

  const extracted = [];
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();

  wrapper.traverse((obj) => {
    if (!obj.isMesh || obj.isSkinnedMesh || !obj.geometry) return;
    if (!sanitizeGeometry(obj.geometry)) return;
    obj.geometry.computeBoundingBox();
    const bb = obj.geometry.boundingBox;
    const localMinY = bb ? bb.min.y : 0;
    const localHeight = bb ? Math.max(bb.max.y - bb.min.y, 0.01) : 1.0;

    obj.matrixWorld.decompose(tmpPos, tmpQuat, tmpScale);
    const avgScale = Math.max((Math.abs(tmpScale.x) + Math.abs(tmpScale.y) + Math.abs(tmpScale.z)) / 3, 0.001);
    const localWindAmp = windAmp / avgScale;

    let mat = obj.material;
    if (Array.isArray(mat)) {
      mat = mat.map((m) => (windAmp > 0 ? applyWindSwayMaterial(m, localMinY, localHeight, localWindAmp) : m));
    } else if (windAmp > 0) {
      mat = applyWindSwayMaterial(mat, localMinY, localHeight, localWindAmp);
    }

    extracted.push({
      geometry: obj.geometry,
      material: mat,
      localMatrix: obj.matrixWorld.clone()
    });
  });

  const group = new THREE.Group();
  if (!extracted.length || !spots.length) return group;

  const dummy = new THREE.Object3D();
  const finalMat = new THREE.Matrix4();

  extracted.forEach((part) => {
    const inst = new THREE.InstancedMesh(part.geometry, part.material, spots.length);
    inst.frustumCulled = false;
    inst.castShadow = false;
    inst.receiveShadow = false;

    for (let i = 0; i < spots.length; i++) {
      const sp = spots[i];
      dummy.position.set(sp.x, sp.y - (sp.ySink || 0.15), sp.z);
      dummy.rotation.set(sp.tiltX || 0, sp.rotY || 0, sp.tiltZ || 0);
      dummy.scale.setScalar(sp.scale || 1.0);
      dummy.updateMatrix();
      finalMat.multiplyMatrices(dummy.matrix, part.localMatrix);
      inst.setMatrixAt(i, finalMat);
    }
    inst.instanceMatrix.needsUpdate = true;
    group.add(inst);
  });

  scene.add(group);
  return group;
}

function pickBestClip(clipNames, preferred) {
  if (!clipNames || !clipNames.length) return null;
  if (preferred) {
    const p = preferred.toLowerCase();
    const exact = clipNames.find((c) => c.toLowerCase() === p);
    if (exact) return exact;
    const partial = clipNames.find((c) => c.toLowerCase().includes(p));
    if (partial) return partial;
  }
  return clipNames[0];
}

function playInstanceClip(inst, clipName, crossFade = 0.28) {
  if (!inst || !inst.actions) return;
  const action = inst.actions[clipName];
  if (!action) return;
  action.reset();
  action.enabled = true;
  action.setEffectiveTimeScale(1);
  action.setEffectiveWeight(1);
  action.play();
  if (inst.currentAction && inst.currentAction !== action) {
    inst.currentAction.crossFadeTo(action, crossFade, false);
  }
  inst.currentAction = action;
}

function playEntityClip(id, clipName, applyToPack = false) {
  const ent = entities[id];
  if (!ent) return;

  if (ent.instances && ent.instances.length) {
    playInstanceClip(ent.instances[0], clipName);
    if (applyToPack) {
      for (let i = 1; i < ent.instances.length; i++) {
        playInstanceClip(ent.instances[i], clipName);
      }
    }
  } else if (ent.actions && ent.actions[clipName]) {
    const action = ent.actions[clipName];
    action.reset();
    action.enabled = true;
    action.play();
    if (ent.currentAction && ent.currentAction !== action) {
      ent.currentAction.crossFadeTo(action, 0.28, false);
    }
    ent.currentAction = action;
  }

  ent.currentClipName = clipName;

  const lower = clipName.toLowerCase();
  if (ent.spec && ent.spec.kind === 'character' && focusedId === id) {
    if (lower.includes('attack') || lower.includes('roar') || lower.includes('death') || lower.includes('bite') || lower.includes('idle')) {
      ent.roaming = false;
    } else if (lower.includes('walk') || lower.includes('run')) {
      if (Math.hypot(joystick.dx, joystick.dy) < 0.08) {
        ent.roaming = true;
      }
    }
  }

  if (lower.includes('roar') || lower.includes('bite') || lower.includes('attack') || lower.includes('fire') || lower.includes('death')) {
    screenShake = lower.includes('roar') ? 0.6 : 0.35;
    playMonsterSound(id, lower);
  }
  if (focusedId === id) {
    notifyFocus(id, clipName, ent.roaming);
  }
}

function yieldFrame() {
  return new Promise((r) => setTimeout(r, 16));
}

async function fetchGlbArrayBuffer(url, timeoutMs = 28000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { mode: 'cors', signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.arrayBuffer();
  } finally {
    clearTimeout(timer);
  }
}

function parseGlbBuffer(buffer) {
  return new Promise((resolve, reject) => {
    gltfLoader.parse(buffer, '', resolve, reject);
  });
}

async function loadGlbWithRetry(spec, attempts = 2) {
  let lastErr = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const buf = await fetchGlbArrayBuffer(spec.url, spec.local ? 15000 : 28000);
      return await parseGlbBuffer(buf);
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, 600));
    }
  }
  throw lastErr;
}

async function loadSingleModel(spec) {
  if (entities[spec.id] && entities[spec.id].loaded) return true;
  try {
    const gltf = await loadGlbWithRetry(spec, 2);
    await yieldFrame();

    if (spec.kind === 'flora' || spec.kind === 'skinned_prop') {
      const spots = spec.kind === 'flora' ? FLORA_PLACEMENTS : (spec.spots || []);
      const groveGroup = new THREE.Group();
      const groupMixers = [];
      const clipNames = gltf.animations.map((c, idx) => (c.name && c.name.trim()) ? c.name.trim() : `Anim_${idx + 1}`);
      const firstClip = gltf.animations[0] || null;

      spots.forEach((p, idx) => {
        const cloned = SkeletonUtils.clone(gltf.scene);
        const { wrapper } = normalizeModelRoot(cloned, spec.targetHeight * (p.scale || 1), null, PROP_MAX_TEX_SIZE, !!spec.foliageFix);
        wrapper.position.set(p.x, p.y - (p.ySink || 0.2), p.z);
        wrapper.rotation.y = p.rotY || 0;
        groveGroup.add(wrapper);

        if (spec.kind === 'flora') {
          const sh = createContactShadow(1.5 * (p.scale || 1));
          sh.position.set(p.x, p.y + 0.05, p.z);
        }

        if (firstClip) {
          const m = new THREE.AnimationMixer(cloned);
          m.clipAction(firstClip).play();
          m.setTime(idx * 0.6);
          const posVec = wrapper.position;
          mixerEntries.push({ mixer: m, getPosition: () => posVec, isHero: idx === 0, accDt: 0 });
          groupMixers.push(m);
        }
      });

      scene.add(groveGroup);
      const firstSpot = spots[0] || { x: spec.home.x, z: spec.home.z, y: getTerrainHeight(spec.home.x, spec.home.z) };
      entities[spec.id] = {
        spec,
        root: groveGroup,
        focusPos: new THREE.Vector3(firstSpot.x, firstSpot.y, firstSpot.z),
        clipNames,
        currentClipName: clipNames[0] || '',
        roaming: false,
        loaded: true,
        playAllClips(name) {
          const idx = clipNames.indexOf(name);
          const clip = gltf.animations[idx >= 0 ? idx : 0];
          if (!clip) return;
          groupMixers.forEach((m) => {
            m.stopAllAction();
            m.clipAction(clip).play();
          });
          this.currentClipName = name;
        }
      };
    } else if (spec.kind === 'instanced_prop') {
      const clipNames = gltf.animations.map((c, idx) => (c.name && c.name.trim()) ? c.name.trim() : `Wind_${idx + 1}`);
      const allSpots = spec.spots || [];
      const instGroup = scatterInstancedGLB(gltf.scene, allSpots, spec.targetHeight, spec.windAmp || 0, !!spec.foliageFix);
      const firstSpot = allSpots[0] || { x: spec.home.x, z: spec.home.z, y: getTerrainHeight(spec.home.x, spec.home.z) };
      entities[spec.id] = {
        spec,
        root: instGroup,
        focusPos: new THREE.Vector3(firstSpot.x, firstSpot.y, firstSpot.z),
        clipNames,
        currentClipName: clipNames[0] || '',
        roaming: false,
        loaded: true
      };
    } else {
      const territories = spec.territories || null;
      const routes = spec.routes || null;
      const count = territories ? territories.length : routes ? routes.length : 1;

      const group = new THREE.Group();
      const characterInstances = [];
      const clipNames = gltf.animations.map((clip, idx) => (
        clip.name && clip.name.trim() ? clip.name.trim() : `Anim_${idx + 1}`
      ));
      let primaryMixer = null;
      let primaryActions = {};

      for (let c = 0; c < count; c++) {
        const clonedScene = count === 1 ? gltf.scene : SkeletonUtils.clone(gltf.scene);
        const terr = territories ? territories[c] : null;
        const route = routes ? routes[c] : null;
        const scaleMult = terr ? terr.scale : route ? route.scale : 1.0;

        const { wrapper: root } = normalizeModelRoot(
          clonedScene,
          spec.targetHeight * scaleMult,
          spec.landmarkStyle,
          HERO_MAX_TEX_SIZE,
          false
        );

        let cx = terr ? terr.x : route ? route.cx + route.rx : spec.home.x;
        let cz = terr ? terr.z : route ? route.cz : spec.home.z;
        if (spec.kind === 'character') {
          const resolved = resolveStaticObstacleCollision(cx, cz, (spec.bodyRadius || 2.8) * scaleMult);
          cx = resolved.x;
          cz = resolved.z;
        }
        const groundY = getTerrainHeight(cx, cz);
        const initialY = spec.kind === 'flyer'
          ? (route ? route.alt : spec.orbitAltitude)
          : spec.landmarkStyle === 'waterfall'
          ? WATER_LEVEL - 0.35
          : groundY - (spec.ySink || 0);

        root.position.set(cx, initialY, cz);
        if (terr && typeof terr.yaw === 'number') {
          root.rotation.y = terr.yaw;
        } else if (typeof spec.rotationY === 'number') {
          root.rotation.y = spec.rotationY;
        }
        group.add(root);

        let shadowMesh = null;
        if (spec.shadowRadius && spec.kind !== 'flyer') {
          shadowMesh = createContactShadow(spec.shadowRadius * scaleMult);
          shadowMesh.position.set(cx, groundY + 0.06, cz);
        }

        const mixer = new THREE.AnimationMixer(clonedScene);
        mixerEntries.push({
          mixer,
          getPosition: () => root.position,
          isHero: c === 0 || spec.kind === 'landmark',
          accDt: 0
        });
        const actions = {};
        gltf.animations.forEach((clip, idx) => {
          actions[clipNames[idx]] = mixer.clipAction(clip);
        });

        let currentAction = null;
        if (spec.kind === 'landmark') {
          Object.values(actions).forEach((a) => a.play());
        } else {
          const best = pickBestClip(clipNames, spec.preferredClip);
          if (best && actions[best]) {
            const act = actions[best];
            act.reset();
            act.enabled = true;
            act.play();
            act.time = c * 0.73;
            currentAction = act;
          }
        }

        if (c === 0) {
          primaryMixer = mixer;
          primaryActions = actions;
        }
        characterInstances.push({
          root,
          shadowMesh,
          mixer,
          actions,
          currentAction,
          territory: terr,
          route,
          bodyRadius: (spec.bodyRadius || 2.8) * scaleMult,
          bodyHeight: spec.targetHeight * scaleMult,
          phase: terr ? terr.phase : route ? route.phase : c * 1.1
        });
      }

      scene.add(group);

      entities[spec.id] = {
        spec,
        root: group,
        instances: characterInstances,
        mixer: primaryMixer,
        actions: primaryActions,
        clipNames,
        currentClipName: pickBestClip(clipNames, spec.preferredClip) || clipNames[0] || '',
        roaming: !!spec.defaultRoam,
        loaded: true
      };
    }

    loadedCount++;
    if (splashMsg) splashMsg.textContent = `${spec.name} (${loadedCount}/${MODEL_SPECS.length})`;
    if (loadedCount >= 1 && splash && !splash.classList.contains('hidden')) {
      splash.classList.add('hidden');
    }
    notifyProgress(loadedCount, MODEL_SPECS.length, spec.id, 'loaded', entities[spec.id].clipNames);
    return true;
  } catch (err) {
    console.warn('Model load failed:', spec.id, err);
    notifyProgress(loadedCount, MODEL_SPECS.length, spec.id, 'error', []);
    return false;
  }
}

async function loadAllModelsSmoothly() {
  await loadSingleModel(MODEL_SPECS[0]);
  await loadSingleModel(MODEL_SPECS[1]);

  const queue = MODEL_SPECS.slice(2);
  let cursor = 0;
  const worker = async () => {
    while (cursor < queue.length) {
      const spec = queue[cursor++];
      await loadSingleModel(spec);
      await yieldFrame();
    }
  };
  await Promise.all([worker(), worker(), worker()]);
}

/* ==========================================================================
   HARD ANTI-OVERLAP COLLISION ENGINE (CREATURES + AAA CAMERA COLLISION)
   ========================================================================== */
const tmpResolve = { x: 0, z: 0 };

function resolveStaticObstacleCollision(x, z, bodyRadius) {
  let rx = x;
  let rz = z;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < CREATURE_OBSTACLES.length; i++) {
      const ob = CREATURE_OBSTACLES[i];
      const dx = rx - ob.x;
      const dz = rz - ob.z;
      const minD = bodyRadius + ob.radius + 1.2;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD) {
        const d = Math.sqrt(dSq) || 0.001;
        const push = minD - d;
        rx += (dx / d) * push;
        rz += (dz / d) * push;
      }
    }
  }
  tmpResolve.x = rx;
  tmpResolve.z = rz;
  return tmpResolve;
}

const activeGroundCreatures = [];

function resolveCreatureToCreatureSeparation() {
  activeGroundCreatures.length = 0;
  for (const ent of Object.values(entities)) {
    if (!ent.loaded || ent.spec.kind !== 'character' || !ent.instances) continue;
    for (let i = 0; i < ent.instances.length; i++) {
      activeGroundCreatures.push(ent.instances[i]);
    }
  }

  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < activeGroundCreatures.length; i++) {
      const a = activeGroundCreatures[i];
      for (let j = i + 1; j < activeGroundCreatures.length; j++) {
        const b = activeGroundCreatures[j];
        const dx = b.root.position.x - a.root.position.x;
        const dz = b.root.position.z - a.root.position.z;
        const minD = (a.bodyRadius || 2.8) + (b.bodyRadius || 2.8) + 1.8;
        const dSq = dx * dx + dz * dz;
        if (dSq < minD * minD) {
          const d = Math.sqrt(dSq) || 0.001;
          const halfPush = (minD - d) * 0.5;
          const nx = (dx / d) * halfPush;
          const nz = (dz / d) * halfPush;
          a.root.position.x -= nx;
          a.root.position.z -= nz;
          b.root.position.x += nx;
          b.root.position.z += nz;
        }
      }
    }
  }
}

function pushPointOutsideColliders(pt, extraPad) {
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < CAMERA_COLLIDERS.length; i++) {
      const col = CAMERA_COLLIDERS[i];
      if (pt.y < col.baseY || pt.y > col.topY + 2.5) continue;

      const tY = THREE.MathUtils.clamp((pt.y - col.baseY) / Math.max(col.topY - col.baseY, 0.1), 0, 1);
      const effR = THREE.MathUtils.lerp(col.radius, col.topRadius, tY) + extraPad;
      const dx = pt.x - col.x;
      const dz = pt.z - col.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < effR * effR) {
        const d = Math.sqrt(dSq) || 0.001;
        const push = effR - d;
        pt.x += (dx / d) * push;
        pt.z += (dz / d) * push;
      }
    }
  }
}

function enforceCameraCollisions() {
  // 1. Push camera outside all trees, palms, rocks, cliffs, waterfalls, and volcano
  pushPointOutsideColliders(camera.position, 3.6);

  // 2. Keep camera cleanly outside every live Dinosaur, Troll Demon, Orc, Dragon, and Phoenix!
  for (const ent of Object.values(entities)) {
    if (!ent.loaded || !ent.instances) continue;
    if (ent.spec.kind !== 'character' && ent.spec.kind !== 'flyer') continue;
    for (let i = 0; i < ent.instances.length; i++) {
      const inst = ent.instances[i];
      const pos = inst.root.position;
      const minH = pos.y - 1.0;
      const maxH = pos.y + (inst.bodyHeight || 6.0) + 2.2;
      if (camera.position.y < minH || camera.position.y > maxH) continue;

      const minR = (inst.bodyRadius || 3.4) + 3.2;
      const dx = camera.position.x - pos.x;
      const dz = camera.position.z - pos.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < minR * minR) {
        const d = Math.sqrt(dSq) || 0.001;
        const push = minR - d;
        camera.position.x += (dx / d) * push;
        camera.position.z += (dz / d) * push;
      }
    }
  }

  // 3. Keep camera safely above terrain & water surface
  const camGround = Math.max(WATER_LEVEL, getTerrainHeight(camera.position.x, camera.position.z));
  if (camera.position.y < camGround + 2.8) {
    camera.position.y = camGround + 2.8;
  }
}

/* ==========================================================================
   ENTITY MOVEMENT, FLIGHT BANKING & PACK AUTONOMY
   ========================================================================== */
const tmpTargetPos = new THREE.Vector3();
const tmpDelta = new THREE.Vector3();
const tmpCamForward = new THREE.Vector3();
const tmpCamRight = new THREE.Vector3();
const tmpTourCam = new THREE.Vector3();
const tmpTourTarget = new THREE.Vector3(-2.0, 6.0, -10.0);
const tmpYOffset = new THREE.Vector3();

function updateEntities(dt) {
  const effDt = globalPaused ? 0 : dt * globalSpeed;

  for (const ent of Object.values(entities)) {
    if (!ent.loaded || !ent.instances) continue;
    const spec = ent.spec;

    if (spec.kind === 'flyer') {
      if (!ent.roaming) continue;
      const isPhoenix = !!spec.isPhoenix;

      for (let i = 0; i < ent.instances.length; i++) {
        const inst = ent.instances[i];
        const r = inst.route;
        if (!r) continue;
        inst.phase += effDt * r.speed;
        const t = inst.phase;

        const nx = r.cx + Math.cos(t) * r.rx;
        const nz = isPhoenix
          ? r.cz + Math.sin(t * 2.0) * (r.rz * 0.72)
          : r.cz + Math.sin(t) * r.rz;
        const minSafeY = Math.max(WATER_LEVEL, getTerrainHeight(nx, nz)) + (isPhoenix ? 22.0 : 28.0);
        const ny = Math.max(minSafeY, r.alt + Math.sin(t * 1.7 + i) * r.bob);

        const vx = nx - inst.root.position.x;
        const vz = nz - inst.root.position.z;
        inst.root.position.set(nx, ny, nz);

        if (Math.hypot(vx, vz) > 0.0005) {
          const desiredYaw = Math.atan2(vx, vz);
          const yawDiff = shortestAngleDiff(inst.root.rotation.y, desiredYaw);
          inst.root.rotation.y += yawDiff * Math.min(1, dt * 5.0);
          const targetBank = THREE.MathUtils.clamp(-yawDiff * 1.6, -0.34, 0.34);
          inst.root.rotation.z = THREE.MathUtils.lerp(inst.root.rotation.z, targetBank, Math.min(1, dt * 4.0));
        }
      }
    } else if (spec.kind === 'character') {
      const isJoy = focusedId === spec.id && Math.hypot(joystick.dx, joystick.dy) > 0.08;

      for (let i = 0; i < ent.instances.length; i++) {
        const inst = ent.instances[i];

        if (i === 0 && isJoy) {
          camera.getWorldDirection(tmpCamForward);
          tmpCamForward.y = 0;
          tmpCamForward.normalize();
          tmpCamRight.crossVectors(tmpCamForward, THREE.Object3D.DEFAULT_UP).normalize();

          const moveX = tmpCamRight.x * joystick.dx + tmpCamForward.x * (-joystick.dy);
          const moveZ = tmpCamRight.z * joystick.dx + tmpCamForward.z * (-joystick.dy);
          const mag = Math.min(1, Math.hypot(joystick.dx, joystick.dy));
          const speed = (mag > 0.72 ? spec.runSpeed : spec.walkSpeed) * effDt;

          let nx = inst.root.position.x + moveX * speed;
          let nz = inst.root.position.z + moveZ * speed;
          const dist = Math.hypot(nx, nz);
          if (dist > 74.0) {
            nx = (nx / dist) * 74.0;
            nz = (nz / dist) * 74.0;
          }
          const safe = resolveStaticObstacleCollision(nx, nz, inst.bodyRadius || 2.8);
          const ny = Math.max(WATER_LEVEL - 0.05, getTerrainHeight(safe.x, safe.z));
          inst.root.position.set(safe.x, ny, safe.z);
          inst.root.rotation.y = lerpAngle(inst.root.rotation.y, Math.atan2(moveX, moveZ), Math.min(1, dt * 9.5));
          if (inst.shadowMesh) inst.shadowMesh.position.set(safe.x, ny + 0.06, safe.z);

          // Heavy creature footsteps SFX while walking/running!
          stepSoundTimer -= dt;
          if (stepSoundTimer <= 0) {
            stepSoundTimer = mag > 0.72 ? 0.34 : 0.56;
            playFootstepSound(spec.id === 'trex' || spec.id === 'troll');
          }

          const desired = mag > 0.75
            ? findClipByKeyword(ent.clipNames, ['run', 'sprint', 'walk'])
            : findClipByKeyword(ent.clipNames, ['walk', 'move', 'run']);
          if (desired && ent.currentClipName !== desired) {
            playEntityClip(spec.id, desired, false);
          }
        } else if (ent.roaming || i > 0) {
          const terr = inst.territory;
          if (!terr) continue;
          inst.phase += effDt * terr.speed;
          const t = inst.phase;

          const rawX = terr.centerX + Math.cos(t) * terr.rx;
          const rawZ = terr.centerZ + Math.sin(t * 0.92 + i * 0.6) * terr.rz;
          const safe = resolveStaticObstacleCollision(rawX, rawZ, inst.bodyRadius || 2.8);

          const nx = THREE.MathUtils.lerp(inst.root.position.x, safe.x, Math.min(1, dt * 4.5));
          const nz = THREE.MathUtils.lerp(inst.root.position.z, safe.z, Math.min(1, dt * 4.5));
          const ny = Math.max(WATER_LEVEL - 0.05, getTerrainHeight(nx, nz));

          const vx = nx - inst.root.position.x;
          const vz = nz - inst.root.position.z;
          inst.root.position.set(nx, ny, nz);
          if (Math.hypot(vx, vz) > 0.0005) {
            inst.root.rotation.y = lerpAngle(inst.root.rotation.y, Math.atan2(vx, vz), Math.min(1, dt * 4.5));
          }
          if (inst.shadowMesh) inst.shadowMesh.position.set(nx, ny + 0.06, nz);
        }
      }
    }
  }

  resolveCreatureToCreatureSeparation();
}

function findClipByKeyword(clipNames, keywords) {
  for (const kw of keywords) {
    const found = clipNames.find((n) => n.toLowerCase().includes(kw));
    if (found) return found;
  }
  return null;
}

function shortestAngleDiff(a, b) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

function lerpAngle(a, b, t) {
  return a + shortestAngleDiff(a, b) * t;
}

/* ==========================================================================
   CAMERA, HAND-GLIDE NAVIGATION & FOCUS TRANSITIONS
   ========================================================================== */
function getEntityFocusTarget(id) {
  if (id === 'overview') {
    return {
      target: CAM_START_TARGET.clone(),
      camPos: CAM_START_POS.clone()
    };
  }
  const ent = entities[id];
  if (!ent) {
    const spec = MODEL_SPECS.find((s) => s.id === id);
    if (!spec) return getEntityFocusTarget('overview');
    const gy = spec.kind === 'flyer' ? spec.orbitAltitude : getTerrainHeight(spec.home.x, spec.home.z);
    const t = new THREE.Vector3(spec.home.x, gy + (spec.targetYOffset || 2.5), spec.home.z);
    return { target: t, camPos: t.clone().add(spec.cameraOffset) };
  }

  let basePos;
  if (ent.focusPos) {
    basePos = ent.focusPos.clone();
  } else if (ent.instances && ent.instances.length) {
    basePos = ent.instances[0].root.position.clone();
  } else {
    basePos = ent.root.position.clone();
  }
  const target = basePos.add(tmpYOffset.set(0, ent.spec.targetYOffset || 2.5, 0));
  return { target, camPos: target.clone().add(ent.spec.cameraOffset) };
}

function focusEntity(id) {
  focusedId = id;
  autoTour = false;
  const dest = getEntityFocusTarget(id);
  cameraTransition = {
    startPos: camera.position.clone(),
    endPos: dest.camPos,
    startTarget: controls.target.clone(),
    endTarget: dest.target,
    t: 0
  };
  const ent = entities[id];
  notifyFocus(id, ent ? ent.currentClipName : '', ent ? ent.roaming : false);
}

controls.addEventListener('start', () => {
  cameraTransition = null;
  autoTour = false;
  unlockAudioOnGesture();
});

function updateCamera(dt) {
  const joyMag = Math.hypot(joystick.dx, joystick.dy);
  if (focusedId === 'overview' && joyMag > 0.08) {
    autoTour = false;
    cameraTransition = null;
    camera.getWorldDirection(tmpCamForward);
    tmpCamForward.y = 0;
    tmpCamForward.normalize();
    tmpCamRight.crossVectors(tmpCamForward, THREE.Object3D.DEFAULT_UP).normalize();

    const glideSpeed = 28.0 * dt;
    const dx = (tmpCamRight.x * joystick.dx + tmpCamForward.x * (-joystick.dy)) * glideSpeed;
    const dz = (tmpCamRight.z * joystick.dx + tmpCamForward.z * (-joystick.dy)) * glideSpeed;

    const nextTargetX = THREE.MathUtils.clamp(controls.target.x + dx, -76.0, 76.0);
    const nextTargetZ = THREE.MathUtils.clamp(controls.target.z + dz, -76.0, 76.0);
    const actualDx = nextTargetX - controls.target.x;
    const actualDz = nextTargetZ - controls.target.z;

    controls.target.x = nextTargetX;
    controls.target.z = nextTargetZ;
    camera.position.x += actualDx;
    camera.position.z += actualDz;

    const groundUnderTarget = Math.max(WATER_LEVEL, getTerrainHeight(controls.target.x, controls.target.z));
    const desiredTargetY = groundUnderTarget + 4.0;
    const dy = (desiredTargetY - controls.target.y) * Math.min(1, dt * 4.5);
    controls.target.y += dy;
    camera.position.y += dy;
  } else if (autoTour) {
    tourTime += dt * 0.14;
    const radius = 56.0 + Math.sin(tourTime * 0.65) * 7.0;
    tmpTourCam.set(
      Math.sin(tourTime) * radius,
      23.0 + Math.sin(tourTime * 1.15) * 4.0,
      Math.cos(tourTime) * radius
    );
    camera.position.lerp(tmpTourCam, Math.min(1, dt * 2.0));
    controls.target.lerp(tmpTourTarget, Math.min(1, dt * 2.0));
  } else if (cameraTransition) {
    cameraTransition.t += dt * 1.55;
    const ease = 1 - Math.pow(1 - Math.min(1, cameraTransition.t), 3);
    if (focusedId !== 'overview' && entities[focusedId]) {
      const live = getEntityFocusTarget(focusedId);
      cameraTransition.endTarget.copy(live.target);
      cameraTransition.endPos.copy(live.camPos);
    }
    camera.position.lerpVectors(cameraTransition.startPos, cameraTransition.endPos, ease);
    controls.target.lerpVectors(cameraTransition.startTarget, cameraTransition.endTarget, ease);
    if (cameraTransition.t >= 1) cameraTransition = null;
  } else if (focusedId !== 'overview' && entities[focusedId]) {
    const ent = entities[focusedId];
    if (ent.instances && ent.instances.length && (ent.spec.kind === 'character' || ent.spec.kind === 'flyer')) {
      tmpTargetPos.copy(ent.instances[0].root.position);
      tmpTargetPos.y += ent.spec.targetYOffset || 2.5;
      tmpDelta.subVectors(tmpTargetPos, controls.target);
      const alpha = Math.min(1, dt * 5.0);
      controls.target.addScaledVector(tmpDelta, alpha);
      camera.position.addScaledVector(tmpDelta, alpha);
    }
  }

  if (screenShake > 0.001) {
    camera.position.x += (Math.random() - 0.5) * screenShake;
    camera.position.y += (Math.random() - 0.5) * screenShake;
    screenShake = Math.max(0, screenShake - dt * 1.25);
  }

  controls.update();
  enforceCameraCollisions();
}

/* ==========================================================================
   TERRIFYING PREHISTORIC JUNGLE HORROR SOUND EFFECTS ENGINE (WEB AUDIO)
   ========================================================================== */
let audioCtx = null;
let audioMaster = null;
let sharedNoiseBuf = null;
let audioEnabled = true; // Enabled by default — unlocks automatically on first touch!
let nextAmbientMonsterTimer = 5.5;

function initAudio() {
  if (audioCtx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  audioCtx = new AC();
  audioMaster = audioCtx.createGain();
  audioMaster.gain.value = audioEnabled ? 0.72 : 0.0;
  audioMaster.connect(audioCtx.destination);

  // Build 3-second seamless pink/brown noise buffer for wind, thunder, lava, waterfall & roars
  const bufSize = audioCtx.sampleRate * 3;
  sharedNoiseBuf = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
  const data = sharedNoiseBuf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < bufSize; i++) {
    const white = Math.random() * 2 - 1;
    data[i] = (last + 0.025 * white) / 1.025;
    last = data[i];
    data[i] *= 3.2;
  }

  // 1. Eerie Howling Jungle Storm Wind (LFO-modulated bandpass)
  const windSrc = audioCtx.createBufferSource();
  windSrc.buffer = sharedNoiseBuf;
  windSrc.loop = true;
  const windFilter = audioCtx.createBiquadFilter();
  windFilter.type = 'bandpass';
  windFilter.frequency.value = 340;
  windFilter.Q.value = 2.6;
  const windLfo = audioCtx.createOscillator();
  windLfo.frequency.value = 0.14;
  const windLfoGain = audioCtx.createGain();
  windLfoGain.gain.value = 170;
  windLfo.connect(windLfoGain).connect(windFilter.frequency);
  const windGain = audioCtx.createGain();
  windGain.gain.value = 0.24;
  windSrc.connect(windFilter).connect(windGain).connect(audioMaster);
  windSrc.start();
  windLfo.start();

  // 2. Deep Subterranean Volcanic Rumble + Ominous Horror Drone
  const rumbleSrc = audioCtx.createBufferSource();
  rumbleSrc.buffer = sharedNoiseBuf;
  rumbleSrc.loop = true;
  const rumbleFilter = audioCtx.createBiquadFilter();
  rumbleFilter.type = 'lowpass';
  rumbleFilter.frequency.value = 95;
  const rumbleGain = audioCtx.createGain();
  rumbleGain.gain.value = 0.36;
  rumbleSrc.connect(rumbleFilter).connect(rumbleGain).connect(audioMaster);
  rumbleSrc.start();

  const droneOsc = audioCtx.createOscillator();
  droneOsc.type = 'triangle';
  droneOsc.frequency.value = 46;
  const droneGain = audioCtx.createGain();
  droneGain.gain.value = 0.08;
  droneOsc.connect(droneGain).connect(audioMaster);
  droneOsc.start();

  // 3. Distant Jungle Waterfall Rush
  const wfSrc = audioCtx.createBufferSource();
  wfSrc.buffer = sharedNoiseBuf;
  wfSrc.loop = true;
  const wfFilter = audioCtx.createBiquadFilter();
  wfFilter.type = 'highpass';
  wfFilter.frequency.value = 950;
  const wfGain = audioCtx.createGain();
  wfGain.gain.value = 0.08;
  wfSrc.connect(wfFilter).connect(wfGain).connect(audioMaster);
  wfSrc.start();
}

function unlockAudioOnGesture() {
  if (!audioEnabled) return;
  initAudio();
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
}

window.addEventListener('pointerdown', unlockAudioOnGesture, { passive: true });
window.addEventListener('touchstart', unlockAudioOnGesture, { passive: true });

function setAudioEnabled(on) {
  audioEnabled = !!on;
  if (audioEnabled) {
    initAudio();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
  }
  if (audioMaster && audioCtx) {
    audioMaster.gain.setTargetAtTime(audioEnabled ? 0.72 : 0.0, audioCtx.currentTime, 0.2);
  }
}

function playThunderSound() {
  if (!audioEnabled || !audioCtx || !sharedNoiseBuf || audioCtx.state !== 'running') return;
  const now = audioCtx.currentTime;
  const src = audioCtx.createBufferSource();
  src.buffer = sharedNoiseBuf;
  const filter = audioCtx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(520, now);
  filter.frequency.exponentialRampToValueAtTime(75, now + 2.4);

  const gain = audioCtx.createGain();
  gain.gain.setValueAtTime(0.01, now);
  gain.gain.linearRampToValueAtTime(0.85, now + 0.08);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 2.6);

  src.connect(filter).connect(gain).connect(audioMaster);
  src.start(now);
  src.stop(now + 2.7);
}

function playFootstepSound(isHeavy) {
  if (!audioEnabled || !audioCtx || audioCtx.state !== 'running') return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(isHeavy ? 78 : 110, now);
  osc.frequency.exponentialRampToValueAtTime(28, now + 0.18);
  gain.gain.setValueAtTime(isHeavy ? 0.45 : 0.24, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
  osc.connect(gain).connect(audioMaster);
  osc.start(now);
  osc.stop(now + 0.22);
}

function playMonsterSound(entityId = 'trex', clipKind = 'roar', volumeScale = 1.0) {
  if (!audioEnabled) return;
  initAudio();
  if (!audioCtx || audioCtx.state !== 'running') return;

  const now = audioCtx.currentTime;
  const gMaster = audioCtx.createGain();
  gMaster.gain.value = volumeScale;
  gMaster.connect(audioMaster);

  if (entityId === 'dragon') {
    // Fiery dragon flame-breath roar + piercing screech
    if (sharedNoiseBuf) {
      const fire = audioCtx.createBufferSource();
      fire.buffer = sharedNoiseBuf;
      const bp = audioCtx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(900, now);
      bp.frequency.exponentialRampToValueAtTime(260, now + 1.5);
      const fg = audioCtx.createGain();
      fg.gain.setValueAtTime(0.01, now);
      fg.gain.linearRampToValueAtTime(0.65, now + 0.15);
      fg.gain.exponentialRampToValueAtTime(0.001, now + 1.65);
      fire.connect(bp).connect(fg).connect(gMaster);
      fire.start(now);
      fire.stop(now + 1.7);
    }
    const osc = audioCtx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(115, now + 1.1);
    const og = audioCtx.createGain();
    og.gain.setValueAtTime(0.001, now);
    og.gain.linearRampToValueAtTime(0.32, now + 0.1);
    og.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    osc.connect(og).connect(gMaster);
    osc.start(now);
    osc.stop(now + 1.3);
  } else if (entityId === 'phoenix') {
    // Piercing eerie solar phoenix screech
    const osc = audioCtx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(1350, now);
    osc.frequency.exponentialRampToValueAtTime(720, now + 0.85);
    const og = audioCtx.createGain();
    og.gain.setValueAtTime(0.001, now);
    og.gain.linearRampToValueAtTime(0.32, now + 0.08);
    og.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    osc.connect(og).connect(gMaster);
    osc.start(now);
    osc.stop(now + 1.0);
  } else {
    // Deep terrifying T-Rex / Troll Demon / Orc guttural roar with sub-growl
    const baseFreq = entityId === 'troll' ? 115 : entityId === 'orc' ? 160 : 138;
    const osc1 = audioCtx.createOscillator();
    const osc2 = audioCtx.createOscillator();
    osc1.type = 'sawtooth';
    osc2.type = 'square';
    osc1.frequency.setValueAtTime(baseFreq, now);
    osc1.frequency.exponentialRampToValueAtTime(baseFreq * 0.34, now + 1.45);
    osc2.frequency.setValueAtTime(baseFreq * 0.52, now);
    osc2.frequency.exponentialRampToValueAtTime(34, now + 1.5);

    const filter = audioCtx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(760, now);
    filter.frequency.exponentialRampToValueAtTime(140, now + 1.55);

    const gain = audioCtx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.55, now + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.6);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(gain).connect(gMaster);
    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + 1.65);
    osc2.stop(now + 1.65);
  }
}

function updateStormAndScaryAmbience(dt) {
  const atm = ATMOSPHERES[currentAtmosphereKey];
  // Periodic storm lightning flashes + thunder claps in Haunted & Volcanic atmospheres
  if (atm && atm.storm) {
    nextLightningTimer -= dt;
    if (nextLightningTimer <= 0) {
      nextLightningTimer = 9.0 + Math.random() * 11.0;
      lightningFlash = 4.2;
      screenShake = Math.max(screenShake, 0.25);
      setTimeout(() => playThunderSound(), 320);
    }
  }
  if (lightningFlash > 0.01) {
    lightningLight.intensity = lightningFlash * (0.65 + Math.random() * 0.5);
    lightningFlash = Math.max(0, lightningFlash - dt * 11.5);
  } else {
    lightningLight.intensity = 0;
  }

  // Random eerie distant monster roars echoing through the dark jungle
  nextAmbientMonsterTimer -= dt;
  if (nextAmbientMonsterTimer <= 0) {
    nextAmbientMonsterTimer = 8.5 + Math.random() * 9.5;
    const pool = ['trex', 'troll', 'dragon', 'phoenix'];
    const pick = pool[Math.floor(Math.random() * pool.length)];
    playMonsterSound(pick, 'roar', 0.34);
  }
}

/* ==========================================================================
   ANDROID BRIDGE API
   ========================================================================== */
window.DinoWorld = {
  focusEntity,
  playAnimation(entityId, clipName) {
    unlockAudioOnGesture();
    const ent = entities[entityId];
    if (!ent) return;
    if (ent.playAllClips) {
      ent.playAllClips(clipName);
    } else {
      playEntityClip(entityId, clipName, false);
    }
  },
  setEntityRoaming(entityId, roaming) {
    const ent = entities[entityId];
    if (!ent) return;
    ent.roaming = !!roaming;
    if (ent.roaming && ent.spec.kind === 'character') {
      const walk = findClipByKeyword(ent.clipNames, ['walk', 'run']);
      if (walk) playEntityClip(entityId, walk, false);
    }
    notifyFocus(entityId, ent.currentClipName, ent.roaming);
  },
  setPaused(p) {
    globalPaused = !!p;
    for (let i = 0; i < mixerEntries.length; i++) {
      mixerEntries[i].mixer.timeScale = globalPaused ? 0 : globalSpeed;
    }
  },
  setSpeed(s) {
    globalSpeed = Math.max(0.25, Math.min(2.5, Number(s) || 1.0));
    if (!globalPaused) {
      for (let i = 0; i < mixerEntries.length; i++) {
        mixerEntries[i].mixer.timeScale = globalSpeed;
      }
    }
  },
  setAtmosphere,
  setAutoTour(enabled) {
    autoTour = !!enabled;
    if (autoTour) {
      cameraTransition = null;
      focusedId = 'overview';
    }
  },
  setAudioEnabled,
  setHdMode(enabled) {
    hdMode = !!enabled;
    applyQualitySettings();
  },
  triggerRoar() {
    unlockAudioOnGesture();
    const targetId = (focusedId === 'trex' || focusedId === 'dragon' || focusedId === 'orc' || focusedId === 'troll' || focusedId === 'phoenix')
      ? focusedId
      : 'trex';
    const ent = entities[targetId];
    if (ent && ent.clipNames && ent.clipNames.length) {
      const roarClip = findClipByKeyword(ent.clipNames, ['roar', 'attack', 'fire', 'bite', 'shout']) || ent.clipNames[0];
      playEntityClip(targetId, roarClip, true);
    }
    screenShake = 0.65;
    playMonsterSound(targetId, 'roar', 1.0);
  },
  setJoystickInput(dx, dy) {
    if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) unlockAudioOnGesture();
    joystick.dx = Number(dx) || 0;
    joystick.dy = Number(dy) || 0;
    if (Math.hypot(joystick.dx, joystick.dy) < 0.08 && entities[focusedId]) {
      const ent = entities[focusedId];
      if (ent.spec.walkable && !ent.roaming) {
        const idle = findClipByKeyword(ent.clipNames, ['idle', 'stand', 'breath']);
        if (idle && ent.currentClipName !== idle) playEntityClip(focusedId, idle, false);
      }
    }
  },
  retryFailedModels() {
    MODEL_SPECS.forEach((spec) => {
      if (!entities[spec.id] || !entities[spec.id].loaded) loadSingleModel(spec);
    });
  },
  setRenderActive(active) {
    renderActive = !!active;
    if (renderActive) {
      clock.getDelta();
      if (audioEnabled && audioCtx && audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => {});
      }
    } else if (audioCtx && audioCtx.state === 'running') {
      audioCtx.suspend().catch(() => {});
    }
  }
};

/* ==========================================================================
   BOOT & DISTANCE-LOD 60FPS MAIN LOOP
   ========================================================================== */
buildTerrain();
buildWaterLagoon();
buildDarkJungleGiants();
buildSpookySnagTrees();
buildPrehistoricPalms();
buildTropicalUnderstory();
setAtmosphere('haunted');
try { unlockAudioOnGesture(); } catch (_) {}

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (!w || !h) return;
  applyQualitySettings();
  camera.aspect = w / h;
  camera.fov = w < h ? 56 : 45;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', onResize);
onResize();

const clock = new THREE.Clock();
let renderActive = true;

function animate() {
  requestAnimationFrame(animate);
  if (!renderActive) return;

  frameCounter++;
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  waterUniforms.uTime.value = elapsed;
  windUniforms.uTime.value = elapsed;
  lavaRimLight.intensity = baseLavaIntensity * (0.85 + Math.sin(elapsed * 4.8) * 0.25);

  updateStormAndScaryAmbience(dt);

  if (!globalPaused) {
    const camPos = camera.position;
    for (let i = 0; i < mixerEntries.length; i++) {
      const entry = mixerEntries[i];
      entry.accDt += dt;
      if (entry.isHero) {
        entry.mixer.update(entry.accDt);
        entry.accDt = 0;
      } else {
        const distSq = camPos.distanceToSquared(entry.getPosition());
        const step = distSq > 7225 ? 3 : distSq > 2025 ? 2 : 1;
        if ((frameCounter + i) % step === 0) {
          entry.mixer.update(entry.accDt);
          entry.accDt = 0;
        }
      }
    }
  }

  updateEntities(dt);
  updateParticles(dt);
  updateCamera(dt);
  renderer.render(scene, camera);
}

animate();
notifyReady();
loadAllModelsSmoothly();
