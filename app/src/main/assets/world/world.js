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
   WORLD CONSTANTS & EXPANSIVE 380m x 380m PREHISTORIC JUNGLE VALLEY
   ========================================================================== */
const WATER_LEVEL = -0.6;
const VOLCANO_POS = { x: -46.0, z: -50.0 };
const WF1_POS = { x: 32.0, z: -34.0 };
const WF2_POS = { x: 46.0, z: 4.0 };
const CAM_START_POS = new THREE.Vector3(3.0, 16.5, 44.0);
const CAM_START_TARGET = new THREE.Vector3(-2.0, 6.0, -10.0);

function seededRand(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/* ==========================================================================
   TERRAIN HEIGHT FUNCTION
   ========================================================================== */
function getTerrainHeight(x, z) {
  let h =
    Math.sin(x * 0.034) * Math.cos(z * 0.034) * 1.45 +
    Math.sin(x * 0.09 + z * 0.075) * 0.4 +
    Math.cos(x * 0.021 - z * 0.024) * 0.82;

  // Flat lush central dinosaur clearing
  const dMeadow = Math.hypot(x + 1.0, z - 6.0);
  h *= THREE.MathUtils.smoothstep(dMeadow, 15.0, 36.0);

  // Turquoise waterfall lagoon basin
  const dLagoon = Math.hypot((x - 25.0) * 0.85, (z + 11.0) * 0.72);
  if (dLagoon < 23.0) {
    const t = 1.0 - dLagoon / 23.0;
    h -= Math.pow(t, 1.45) * 3.6;
  }

  // Winding prehistoric river flowing south from the lagoon
  const riverX = 23.0 + Math.sin(z * 0.072) * 6.0;
  if (z > 2.0 && z < 92.0) {
    const dr = Math.abs(x - riverX);
    if (dr < 8.0) {
      const s = 1.0 - dr / 8.0;
      h -= s * s * 2.15;
    }
  }

  // Solid basalt volcano plateau
  const dVolc = Math.hypot(x - VOLCANO_POS.x, z - VOLCANO_POS.z);
  if (dVolc < 36.0) {
    const plateau = 1.0 - THREE.MathUtils.smoothstep(dVolc, 18.0, 36.0);
    h = THREE.MathUtils.lerp(h, 2.5, plateau);
  }

  // Sweeping outer mountain rim surrounding the 380m valley
  const r = Math.hypot(x, z);
  if (r > 78.0) {
    const rim = (r - 78.0) / 86.0;
    const angle = Math.atan2(z, x);
    const ridges = 0.74 + 0.25 * Math.sin(angle * 7.0) + 0.17 * Math.cos(angle * 13.0);
    h += Math.pow(rim, 1.5) * 54.0 * ridges;
  }
  return h;
}

function isInCameraCorridor(x, z) {
  return x > -7.5 && x < 10.5 && z > 18.0 && z < 49.0;
}

/* ==========================================================================
   GLOBAL ZERO-OVERLAP SPATIAL REGISTRY & SOLID COLLIDERS
   Guarantees NO asset ever overlaps or clips into another asset,
   and neither the camera nor creatures ever enter inside any obstacle!
   ========================================================================== */
const WORLD_OCCUPIED = [];   // { x, z, radius, category }
const CAMERA_COLLIDERS = []; // { x, z, baseY, topY, radius, topRadius }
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
    CREATURE_OBSTACLES.push({ x, z, radius: Math.max(colliderRadius, footprintRadius * 0.55) });
  }
}

function canPlaceAt(x, z, radius, extraGap = 0.8, allowNearGrass = false) {
  for (let i = 0; i < WORLD_OCCUPIED.length; i++) {
    const o = WORLD_OCCUPIED[i];
    if (allowNearGrass && o.category === 'grass') continue;
    const minD = radius + o.radius + extraGap;
    const dx = x - o.x;
    const dz = z - o.z;
    if (dx * dx + dz * dz < minD * minD) return false;
  }
  return true;
}

// Pre-reserve giant fixed landmarks FIRST so nothing EVER overlaps Volcano or Twin Waterfalls!
registerStaticZone(VOLCANO_POS.x, VOLCANO_POS.z, 25.0, 42.0, 23.0, 7.0, 'volcano', true);
registerStaticZone(WF1_POS.x, WF1_POS.z, 13.5, 20.0, 11.5, 9.5, 'waterfall', true);
registerStaticZone(WF1_POS.x + 8.5, WF1_POS.z - 8.2, 11.0, 16.0, 11.5, 8.5, 'cliff', true);
registerStaticZone(WF1_POS.x - 7.5, WF1_POS.z - 4.8, 7.2, 10.0, 7.2, 5.5, 'cliff', true);
registerStaticZone(WF2_POS.x, WF2_POS.z, 12.5, 18.0, 10.5, 8.5, 'waterfall', true);
registerStaticZone(WF2_POS.x + 9.5, WF2_POS.z + 0.6, 10.5, 15.0, 10.8, 8.2, 'cliff', true);

function allocateNonOverlappingSpots({
  seed,
  count,
  minRadius,
  maxRadius,
  footprintRadius,
  extraGap = 1.1,
  maxHeight = 16.5,
  minHeight = WATER_LEVEL + 0.55,
  avoidMeadow = 0.0,
  avoidCamera = true,
  scaleMin = 0.86,
  scaleMax = 1.22,
  ySink = 0.25,
  colliderHeight = 0,
  colliderRadius = 0,
  topRadius = -1,
  category = 'tree',
  blocksCreatures = true,
  allowNearGrass = false,
  anchors = []
}) {
  const rand = seededRand(seed);
  const placed = [];

  const tryCommit = (x, z, scale, rotY, sink) => {
    const rScaled = footprintRadius * Math.max(0.85, scale);
    const y = getTerrainHeight(x, z);
    if (y < minHeight || y > maxHeight) return false;
    if (!canPlaceAt(x, z, rScaled, extraGap, allowNearGrass)) return false;

    const cRad = colliderRadius > 0 ? colliderRadius * Math.max(0.85, scale) : 0;
    const cTop = topRadius >= 0 ? topRadius * Math.max(0.85, scale) : cRad;
    const cHeight = colliderHeight > 0 ? colliderHeight * Math.max(0.85, scale) : 0;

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
  const maxAttempts = count * 45;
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
   ALLOCATE EVERY SINGLE STATIC ASSET IN PRIORITY ORDER (ZERO OVERLAP!)
   ========================================================================== */
// 1. 5 Colossal Ancient World Trees (widest crowns — allocated first!)
const ANCIENT_TREE_SPOTS = allocateNonOverlappingSpots({
  seed: 501,
  count: 5,
  minRadius: 20.0,
  maxRadius: 68.0,
  footprintRadius: 9.2,
  extraGap: 2.0,
  avoidMeadow: 17.5,
  scaleMin: 0.96,
  scaleMax: 1.15,
  ySink: 0.55,
  colliderHeight: 19.0,
  colliderRadius: 5.5,
  topRadius: 7.5,
  category: 'ancient_tree',
  anchors: [
    { x: -18.5, z: 16.5, scale: 1.02, rotY: 0.4 },
    { x: -34.0, z: -8.0, scale: 1.12, rotY: 1.9 },
    { x: 6.0, z: -34.0, scale: 1.08, rotY: 3.1 },
    { x: 34.0, z: 28.0, scale: 1.06, rotY: 4.5 },
    { x: -28.0, z: 44.0, scale: 1.14, rotY: 2.4 }
  ]
});

// 2. 7 Hero Jungle Canopy GLB Trees
const JUNGLE_TREE_SPOTS = allocateNonOverlappingSpots({
  seed: 502,
  count: 7,
  minRadius: 18.0,
  maxRadius: 72.0,
  footprintRadius: 7.8,
  extraGap: 1.6,
  avoidMeadow: 16.5,
  scaleMin: 0.92,
  scaleMax: 1.18,
  ySink: 0.35,
  colliderHeight: 15.5,
  colliderRadius: 4.6,
  topRadius: 6.2,
  category: 'jungle_tree',
  anchors: [
    { x: -24.0, z: -2.0, scale: 1.08, rotY: 0.5 },
    { x: -34.0, z: 22.0, scale: 1.14, rotY: 1.8 },
    { x: 18.0, z: -42.0, scale: 1.12, rotY: 3.0 },
    { x: 44.0, z: -16.0, scale: 1.04, rotY: 4.3 },
    { x: -12.0, z: 42.0, scale: 1.14, rotY: 5.1 },
    { x: 18.0, z: 38.0, scale: 1.1, rotY: 2.2 },
    { x: -46.0, z: 14.0, scale: 1.12, rotY: 1.1 }
  ]
});

// 3. 8 Pink Blossom Wind Trees (vivid leaves visible from ALL distances!)
const PINK_TREE_SPOTS = allocateNonOverlappingSpots({
  seed: 503,
  count: 8,
  minRadius: 15.0,
  maxRadius: 64.0,
  footprintRadius: 6.8,
  extraGap: 1.5,
  avoidMeadow: 14.5,
  scaleMin: 0.9,
  scaleMax: 1.16,
  ySink: 0.3,
  colliderHeight: 12.5,
  colliderRadius: 4.2,
  topRadius: 5.4,
  category: 'pink_tree',
  anchors: [
    { x: 13.5, z: -18.0, scale: 1.06, rotY: 0.4 },
    { x: -18.0, z: -15.0, scale: 1.02, rotY: 1.7 },
    { x: 16.5, z: 16.5, scale: 1.04, rotY: 2.9 },
    { x: -26.0, z: 28.0, scale: 1.1, rotY: 4.1 },
    { x: -4.0, z: -30.0, scale: 1.06, rotY: 5.2 },
    { x: 38.0, z: -19.0, scale: 0.98, rotY: 0.9 }
  ]
});

// 4. 14 Basalt Stone Piles (strictly clear of trees & water!)
const ROCK_PILE_SPOTS = allocateNonOverlappingSpots({
  seed: 504,
  count: 14,
  minRadius: 10.0,
  maxRadius: 70.0,
  footprintRadius: 4.4,
  extraGap: 1.2,
  minHeight: WATER_LEVEL + 0.15,
  avoidMeadow: 10.5,
  scaleMin: 0.85,
  scaleMax: 1.32,
  ySink: 0.25,
  colliderHeight: 4.4,
  colliderRadius: 3.8,
  topRadius: 2.8,
  category: 'rock_pile',
  anchors: [
    { x: 7.5, z: -7.0, scale: 1.05, rotY: 0.4 },
    { x: WF1_POS.x - 12.5, z: WF1_POS.z + 9.0, scale: 1.22, rotY: 1.2 },
    { x: WF2_POS.x - 9.0, z: WF2_POS.z + 11.5, scale: 1.24, rotY: 3.1 },
    { x: VOLCANO_POS.x + 26.0, z: VOLCANO_POS.z + 18.0, scale: 1.32, rotY: 0.8 },
    { x: VOLCANO_POS.x + 17.0, z: VOLCANO_POS.z + 27.0, scale: 1.26, rotY: 2.0 },
    { x: -13.5, z: -3.5, scale: 0.94, rotY: 3.8 }
  ]
});

// 5. 6 Animated Red Ginger Tropical Plants
const FLORA_PLACEMENTS = allocateNonOverlappingSpots({
  seed: 505,
  count: 6,
  minRadius: 9.0,
  maxRadius: 46.0,
  footprintRadius: 3.2,
  extraGap: 1.0,
  minHeight: WATER_LEVEL + 0.35,
  avoidMeadow: 8.5,
  scaleMin: 0.92,
  scaleMax: 1.14,
  ySink: 0.14,
  colliderHeight: 3.0,
  colliderRadius: 2.2,
  topRadius: 2.0,
  category: 'flora',
  blocksCreatures: true,
  anchors: [
    { x: 11.5, z: 7.0, scale: 1.08, rotY: 0.3 },
    { x: 13.5, z: -2.0, scale: 1.0, rotY: 1.6 },
    { x: -11.0, z: 14.0, scale: 0.96, rotY: 2.8 },
    { x: 18.0, z: -24.0, scale: 1.06, rotY: 4.4 }
  ]
});

// 6. 52 Prehistoric Jungle Palms (curved trunks + swaying fronds — massive jungle feel!)
const PALM_TREE_SPOTS = allocateNonOverlappingSpots({
  seed: 506,
  count: 52,
  minRadius: 15.0,
  maxRadius: 78.0,
  footprintRadius: 4.5,
  extraGap: 1.1,
  maxHeight: 15.0,
  minHeight: WATER_LEVEL + 0.45,
  avoidMeadow: 14.5,
  scaleMin: 0.85,
  scaleMax: 1.38,
  ySink: 0.3,
  colliderHeight: 11.5,
  colliderRadius: 2.2,
  topRadius: 3.6,
  category: 'palm',
  anchors: [
    { x: 13.0, z: 12.0, scale: 1.12 },
    { x: 14.0, z: 22.0, scale: 1.18 },
    { x: -15.5, z: 24.0, scale: 1.2 },
    { x: 20.0, z: -14.0, scale: 1.15 },
    { x: 30.0, z: 14.0, scale: 1.24 },
    { x: -24.0, z: -22.0, scale: 1.15 }
  ]
});

// 7. 68 Lush Multi-Crown Rainforest Canopy Trees filling the entire huge 380m jungle valley!
const RAINFOREST_TREE_SPOTS = allocateNonOverlappingSpots({
  seed: 507,
  count: 68,
  minRadius: 22.0,
  maxRadius: 84.0,
  footprintRadius: 5.8,
  extraGap: 1.2,
  maxHeight: 22.0,
  minHeight: WATER_LEVEL + 0.65,
  avoidMeadow: 22.0,
  scaleMin: 0.9,
  scaleMax: 1.48,
  ySink: 0.45,
  colliderHeight: 13.0,
  colliderRadius: 3.4,
  topRadius: 4.8,
  category: 'rainforest'
});

// 8. 85 Tropical Broadleaf Understory Ferns & Jungle Shrubs (zero overlap with trunks/rocks!)
const UNDERSTORY_BUSH_SPOTS = allocateNonOverlappingSpots({
  seed: 508,
  count: 85,
  minRadius: 8.5,
  maxRadius: 74.0,
  footprintRadius: 2.5,
  extraGap: 0.7,
  maxHeight: 13.0,
  minHeight: WATER_LEVEL + 0.35,
  avoidMeadow: 8.0,
  avoidCamera: false,
  scaleMin: 0.82,
  scaleMax: 1.4,
  ySink: 0.12,
  colliderHeight: 0,
  colliderRadius: 0,
  category: 'bush',
  blocksCreatures: false
});

// 9. 74 Lush 3D Yard Grass GLB Patches carpeting open meadow & jungle floor (zero overlap!)
const YARD_GRASS_SPOTS = allocateNonOverlappingSpots({
  seed: 509,
  count: 74,
  minRadius: 2.5,
  maxRadius: 68.0,
  footprintRadius: 2.2,
  extraGap: 0.55,
  maxHeight: 12.0,
  minHeight: WATER_LEVEL + 0.35,
  avoidMeadow: 0.0,
  avoidCamera: false,
  scaleMin: 0.92,
  scaleMax: 1.52,
  ySink: 0.1,
  colliderHeight: 0,
  colliderRadius: 0,
  category: 'grass',
  blocksCreatures: false,
  anchors: [
    { x: -2.0, z: -3.0, scale: 1.2 },
    { x: 4.0, z: 6.5, scale: 1.24 },
    { x: -8.5, z: 8.5, scale: 1.28 },
    { x: 6.5, z: 14.5, scale: 1.2 },
    { x: -4.5, z: 16.0, scale: 1.22 },
    { x: 10.5, z: -4.0, scale: 1.2 },
    { x: -12.5, z: 2.5, scale: 1.3 },
    { x: 2.5, z: 22.0, scale: 1.22 }
  ]
});

/* ==========================================================================
   CURATED ECOSYSTEM TERRITORIES (6 DINOS, 5 DRAGONS, 3 PHOENIXES, 3 ORCS)
   ========================================================================== */
const TREX_TERRITORIES = [
  { x: -3.0, z: 7.0, centerX: -3.0, centerZ: 5.0, rx: 11.0, rz: 9.0, speed: 0.16, scale: 1.05, phase: 0.3, yaw: 0.4 },
  { x: -12.0, z: 25.0, centerX: -10.0, centerZ: 24.0, rx: 9.0, rz: 8.0, speed: 0.14, scale: 0.94, phase: 1.8, yaw: 1.1 },
  { x: 6.0, z: -13.0, centerX: 5.0, centerZ: -13.0, rx: 8.0, rz: 7.5, speed: 0.15, scale: 0.92, phase: 3.1, yaw: -0.9 },
  { x: -22.0, z: 8.0, centerX: -20.0, centerZ: 7.0, rx: 8.5, rz: 7.5, speed: 0.13, scale: 0.88, phase: 4.4, yaw: 2.2 },
  { x: -12.0, z: -19.0, centerX: -12.0, centerZ: -19.0, rx: 8.5, rz: 7.5, speed: 0.15, scale: 1.0, phase: 5.5, yaw: 0.1 },
  { x: 11.0, z: 26.0, centerX: 10.0, centerZ: 26.0, rx: 8.0, rz: 7.5, speed: 0.18, scale: 0.78, phase: 2.4, yaw: -1.6 }
];

const DRAGON_ROUTES = [
  { cx: -12.0, cz: -16.0, rx: 32.0, rz: 24.0, alt: 22.0, speed: 0.24, scale: 1.08, phase: 0.2, bob: 2.2 },
  { cx: -28.0, cz: -32.0, rx: 28.0, rz: 26.0, alt: 28.5, speed: 0.21, scale: 1.0, phase: 1.6, bob: 2.5 },
  { cx: 4.0, cz: -6.0, rx: 34.0, rz: 26.0, alt: 19.5, speed: 0.26, scale: 0.94, phase: 3.0, bob: 1.9 },
  { cx: -6.0, cz: 16.0, rx: 32.0, rz: 22.0, alt: 25.0, speed: 0.22, scale: 0.9, phase: 4.3, bob: 2.3 },
  { cx: 16.0, cz: -22.0, rx: 30.0, rz: 24.0, alt: 31.0, speed: 0.19, scale: 1.12, phase: 5.4, bob: 2.6 }
];

const PHOENIX_ROUTES = [
  { cx: 20.0, cz: -12.0, rx: 20.0, rz: 15.0, alt: 16.5, speed: 0.34, scale: 1.05, phase: 0.5, bob: 1.8 },
  { cx: 6.0, cz: 4.0, rx: 24.0, rz: 16.0, alt: 19.5, speed: 0.3, scale: 0.95, phase: 2.6, bob: 2.0 },
  { cx: 30.0, cz: -4.0, rx: 18.0, rz: 14.0, alt: 15.0, speed: 0.36, scale: 0.9, phase: 4.7, bob: 1.6 }
];

const ORC_TERRITORIES = [
  { x: 7.5, z: 10.5, centerX: 7.0, centerZ: 9.5, rx: 7.5, rz: 6.5, speed: 0.22, scale: 1.04, phase: 0.4, yaw: -0.7 },
  { x: -13.0, z: 5.5, centerX: -12.5, centerZ: 5.0, rx: 7.0, rz: 6.5, speed: 0.2, scale: 0.96, phase: 2.5, yaw: 1.2 },
  { x: 8.5, z: -22.0, centerX: 8.0, centerZ: -22.0, rx: 7.0, rz: 6.0, speed: 0.24, scale: 0.92, phase: 4.6, yaw: -1.8 }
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
    cameraOffset: new THREE.Vector3(10.5, 4.8, 12.2),
    targetYOffset: 3.2,
    shadowRadius: 3.8,
    bodyRadius: 3.2
  },
  {
    id: 'ancient_tree',
    name: 'Ancient World Trees',
    url: 'https://appassets.androidplatform.net/assets/models/ancient_tree.glb',
    local: true,
    targetHeight: 21.0,
    kind: 'instanced_prop',
    windAmp: 0.34,
    spots: ANCIENT_TREE_SPOTS,
    home: { x: ANCIENT_TREE_SPOTS[0].x, z: ANCIENT_TREE_SPOTS[0].z },
    cameraOffset: new THREE.Vector3(16.0, 8.0, 18.0),
    targetYOffset: 8.2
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
    cameraOffset: new THREE.Vector3(8.5, 3.6, 9.5),
    targetYOffset: 2.0
  },
  {
    id: 'phoenix',
    name: 'Phoenix Flock (x3)',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228597/phoenix_rigged_animated.glb',
    targetHeight: 4.0,
    kind: 'flyer',
    isPhoenix: true,
    walkable: false,
    home: { x: 20.0, z: -12.0 },
    routes: PHOENIX_ROUTES,
    orbitAltitude: 16.5,
    defaultRoam: true,
    preferredClip: 'fly',
    cameraOffset: new THREE.Vector3(8.0, 3.0, 8.8),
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
    cameraOffset: new THREE.Vector3(-20.0, 9.0, 15.0),
    targetYOffset: 6.2
  },
  {
    id: 'dragon',
    name: 'Fire Dragon Flight (x5)',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797192581/dragon_with_fire.glb',
    targetHeight: 8.2,
    kind: 'flyer',
    walkable: false,
    home: { x: -12.0, z: -16.0 },
    routes: DRAGON_ROUTES,
    orbitAltitude: 22.0,
    defaultRoam: true,
    preferredClip: 'fly',
    cameraOffset: new THREE.Vector3(14.0, 5.0, 15.0),
    targetYOffset: 3.4
  },
  {
    id: 'volcano',
    name: 'Erupting Volcano',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228373/volcano_erupting_animated.glb',
    targetHeight: 42.0,
    kind: 'landmark',
    landmarkStyle: 'volcano',
    walkable: false,
    home: { x: VOLCANO_POS.x, z: VOLCANO_POS.z },
    ySink: 3.0,
    rotationY: 0.52,
    cameraOffset: new THREE.Vector3(38.0, 20.0, 42.0),
    targetYOffset: 15.0
  },
  {
    id: 'orc',
    name: 'Orc Demon Patrol (x3)',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228281/orc_warrior_rigged_animated.glb',
    targetHeight: 3.7,
    kind: 'character',
    walkable: true,
    home: { x: ORC_TERRITORIES[0].x, z: ORC_TERRITORIES[0].z },
    territories: ORC_TERRITORIES,
    walkSpeed: 5.4,
    runSpeed: 9.6,
    defaultRoam: true,
    preferredClip: 'walk',
    cameraOffset: new THREE.Vector3(6.8, 3.2, 7.8),
    targetYOffset: 1.9,
    shadowRadius: 1.85,
    bodyRadius: 1.9
  },
  {
    id: 'flora',
    name: 'Red Ginger Grove',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228184/red_ginger_plant_rigged_animated.glb',
    targetHeight: 3.3,
    kind: 'flora',
    walkable: false,
    home: { x: FLORA_PLACEMENTS[0].x, z: FLORA_PLACEMENTS[0].z },
    cameraOffset: new THREE.Vector3(-7.5, 3.8, 8.8),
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
    cameraOffset: new THREE.Vector3(-20.0, 10.0, 23.0),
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
    cameraOffset: new THREE.Vector3(12.5, 5.5, 13.5),
    targetYOffset: 4.8
  },
  {
    id: 'yard_grass',
    name: 'Lush Valley Grass',
    url: 'https://res.cloudinary.com/qv3ejner/image/upload/v1796663171/yard_grass-reduced.glb',
    targetHeight: 1.65,
    kind: 'instanced_prop',
    foliageFix: true,
    windAmp: 0.08,
    spots: YARD_GRASS_SPOTS,
    home: { x: YARD_GRASS_SPOTS[0].x, z: YARD_GRASS_SPOTS[0].z },
    cameraOffset: new THREE.Vector3(6.2, 2.9, 7.4),
    targetYOffset: 1.0
  },
  {
    id: 'jungle_tree',
    name: 'Jungle Canopy Forest',
    url: 'https://res.cloudinary.com/qv3ejner/image/upload/v1796674232/tree_3d_model-reduced.glb',
    targetHeight: 16.5,
    kind: 'instanced_prop',
    foliageFix: true,
    windAmp: 0.2,
    spots: JUNGLE_TREE_SPOTS,
    home: { x: JUNGLE_TREE_SPOTS[0].x, z: JUNGLE_TREE_SPOTS[0].z },
    cameraOffset: new THREE.Vector3(14.0, 6.5, 15.5),
    targetYOffset: 5.8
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
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = false;
applyQualitySettings();

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.4, 480);
camera.position.copy(CAM_START_POS);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.rotateSpeed = 0.78;
controls.zoomSpeed = 1.05;
controls.panSpeed = 0.95;
controls.screenSpacePanning = false;
controls.maxPolarAngle = Math.PI * 0.46;
controls.minPolarAngle = 0.14;
controls.minDistance = 5.2;
controls.maxDistance = 115.0;
controls.target.copy(CAM_START_TARGET);
controls.update();

const hemiLight = new THREE.HemisphereLight(0xffebd2, 0x2a3d2e, 1.1);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffc988, 2.35);
sunLight.position.set(-38, 45, 36);
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0x74dff2, 0.75);
fillLight.position.set(48, 24, -26);
scene.add(fillLight);

const lavaRimLight = new THREE.DirectionalLight(0xff5a1f, 0.85);
lavaRimLight.position.set(VOLCANO_POS.x, 22, VOLCANO_POS.z);
scene.add(lavaRimLight);

let baseLavaIntensity = 0.85;

/* ==========================================================================
   GPU WIND SWAY SHADER
   ========================================================================== */
const windUniforms = {
  uTime: { value: 0 },
  uWind: { value: 1.0 }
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
       transformed.x += (sin(uTime * 1.15 + wPh) * 0.62 + sin(uTime * 2.3 + wPh * 1.65) * 0.24) * uWindAmp * uWind * wBend;
       transformed.z += cos(uTime * 0.92 + wPh * 1.25) * uWindAmp * 0.72 * uWind * wBend;
      `
    );
  };
  return cloned;
}

/* ==========================================================================
   PROCEDURAL TEXTURES
   ========================================================================== */
function createTerrainDetailTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#9a9a9a';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4800; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 0.7 + Math.random() * 2.4;
    const v = 126 + Math.floor((Math.random() - 0.5) * 66);
    ctx.fillStyle = `rgb(${v},${v + 6},${v - 3})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(46, 46);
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
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = i % 5 === 0 ? accentHex : i % 2 === 0 ? 'rgba(0,0,0,0.34)' : streakHex;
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

const contactShadowTex = createSoftCircleTexture('rgba(5, 8, 10, 0.56)', 'rgba(5, 8, 10, 0.0)');
const emberGlowTex = createSoftCircleTexture('rgba(255, 165, 60, 0.95)', 'rgba(255, 65, 10, 0.0)');
const mistGlowTex = createSoftCircleTexture('rgba(220, 248, 255, 0.36)', 'rgba(180, 235, 255, 0.0)');
const pollenGlowTex = createSoftCircleTexture('rgba(255, 224, 150, 0.85)', 'rgba(255, 180, 120, 0.0)');
const volcanicBasaltTex = createRockTexture('#1c1716', 'rgba(225, 78, 22, 0.55)', 'rgba(42, 34, 32, 0.55)');
const mossyCliffTex = createRockTexture('#3c3730', 'rgba(56, 104, 52, 0.42)', 'rgba(28, 25, 22, 0.45)');
const barkTex = createRockTexture('#4a3728', 'rgba(92, 68, 46, 0.45)', 'rgba(30, 22, 16, 0.48)');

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
   SKY DOME & ATMOSPHERES
   ========================================================================== */
const skyUniforms = {
  topColor: { value: new THREE.Color(0x162544) },
  midColor: { value: new THREE.Color(0xb84c28) },
  bottomColor: { value: new THREE.Color(0xf4aa5e) },
  groundFogColor: { value: new THREE.Color(0x3a2822) },
  sunDir: { value: new THREE.Vector3(-0.5, 0.32, 0.55).normalize() },
  sunColor: { value: new THREE.Color(0xffe6b3) }
};

const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(285, 22, 16),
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
          col += sunColor * pow(sunAmt, 38.0) * 0.82;
          col += sunColor * pow(sunAmt, 5.0) * 0.20;
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `
  })
);
scene.add(skyDome);

const ATMOSPHERES = {
  sunset: {
    top: 0x162544, mid: 0xb84c28, bottom: 0xf4aa5e,
    fog: 0x3e2b24, fogDensity: 0.0044,
    sun: 0xffc37d, sunInt: 2.35, sunPos: [-38, 38, 34],
    hemiSky: 0xffebd2, hemiGround: 0x263b2a, hemiInt: 1.08,
    lavaInt: 0.9, exposure: 1.14
  },
  noon: {
    top: 0x1e6eb8, mid: 0x6ac0e0, bottom: 0xd4efe8,
    fog: 0x82b8b6, fogDensity: 0.0032,
    sun: 0xfff5e0, sunInt: 2.35, sunPos: [32, 54, 28],
    hemiSky: 0xdcf4ff, hemiGround: 0x26482b, hemiInt: 1.02,
    lavaInt: 0.55, exposure: 1.06
  },
  volcanic: {
    top: 0x090c15, mid: 0x451713, bottom: 0xa43616,
    fog: 0x231210, fogDensity: 0.0058,
    sun: 0xff7b45, sunInt: 1.75, sunPos: [-42, 26, -28],
    hemiSky: 0xb05a40, hemiGround: 0x1a1518, hemiInt: 0.9,
    lavaInt: 1.55, exposure: 1.12
  },
  dawn: {
    top: 0x233357, mid: 0x94607c, bottom: 0xf2c5a4,
    fog: 0x4d4356, fogDensity: 0.0046,
    sun: 0xffd5b6, sunInt: 2.1, sunPos: [40, 26, -20],
    hemiSky: 0xdcd6f2, hemiGround: 0x283e36, hemiInt: 1.06,
    lavaInt: 0.7, exposure: 1.12
  }
};

scene.fog = new THREE.FogExp2(ATMOSPHERES.sunset.fog, ATMOSPHERES.sunset.fogDensity);

function setAtmosphere(key) {
  const a = ATMOSPHERES[key] || ATMOSPHERES.sunset;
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
   TERRAIN, LAGOON, WATERFALL CLIFFS & MASSIVE DENSE PREHISTORIC JUNGLE
   ========================================================================== */
function buildTerrain() {
  const geo = new THREE.PlaneGeometry(380, 380, 96, 96);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const cGrass = new THREE.Color(0x2c6132);
  const cLush = new THREE.Color(0x478039);
  const cTrail = new THREE.Color(0x6e5f46);
  const cBank = new THREE.Color(0x827354);
  const cRock = new THREE.Color(0x433d36);
  const cBasalt = new THREE.Color(0x1f1918);
  const cMagma = new THREE.Color(0xc93b12);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const dVolc = Math.hypot(x - VOLCANO_POS.x, z - VOLCANO_POS.z);
    const n = 0.5 + 0.5 * Math.sin(x * 0.15) * Math.cos(z * 0.14);
    const trailCurveX = -3.0 + Math.sin(z * 0.072) * 8.0;
    const onTrail = Math.abs(x - trailCurveX) < 3.2 && z > -24 && z < 40 && y > WATER_LEVEL + 0.35;

    if (y < WATER_LEVEL + 0.25) {
      tmp.copy(cBank).lerp(cRock, 0.35);
    } else if (dVolc < 36.0) {
      const vt = THREE.MathUtils.clamp(1.0 - dVolc / 36.0, 0, 1);
      const lavaCrack = Math.max(0, Math.sin(x * 0.45 + z * 0.35) * Math.cos(x * 0.28 - z * 0.42));
      tmp.copy(cBasalt).lerp(cMagma, Math.pow(vt, 1.35) * (0.45 + lavaCrack * 0.55));
    } else if (y > 6.8) {
      tmp.copy(cRock).lerp(cBasalt, THREE.MathUtils.clamp((y - 6.8) / 14.0, 0, 1));
    } else {
      tmp.copy(cGrass).lerp(cLush, n);
      if (onTrail) tmp.lerp(cTrail, 0.5);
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
  uDeepColor: { value: new THREE.Color(0x0a596c) },
  uShallowColor: { value: new THREE.Color(0x24c7ca) },
  uFoamColor: { value: new THREE.Color(0xdffbff) }
};

function buildWaterLagoon() {
  const geo = new THREE.PlaneGeometry(132, 160, 28, 28);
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
        float w = sin(p.x * 0.44 + uTime * 2.1) * 0.05 + cos(p.z * 0.50 - uTime * 1.75) * 0.05;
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
        float foam = smoothstep(0.048, 0.095, vWave + r1 * 0.03);
        col = mix(col, uFoamColor, foam * 0.48);
        gl_FragColor = vec4(col, 0.85);
      }
    `
  });
  const water = new THREE.Mesh(geo, mat);
  water.position.set(25.0, WATER_LEVEL, 16.0);
  scene.add(water);
}

function buildWaterfallCliffAnchors() {
  const cliffMat = new THREE.MeshLambertMaterial({ map: mossyCliffTex });
  const rockGeo = new THREE.IcosahedronGeometry(1, 2);

  const anchors = [
    [WF1_POS.x + 8.5, 4.8, WF1_POS.z - 8.2, 12.2, 11.4, 10.2],
    [WF1_POS.x - 7.5, 2.2, WF1_POS.z - 4.8, 7.6, 6.8, 7.2],
    [WF2_POS.x + 9.5, 4.2, WF2_POS.z + 0.6, 10.8, 10.2, 11.5]
  ];
  anchors.forEach(([x, y, z, sx, sy, sz], i) => {
    const m = new THREE.Mesh(rockGeo, cliffMat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(i * 0.35, i * 0.9, 0.12);
    scene.add(m);
  });
}

// 52 Iconic Jurassic Palm Trees (curved trunks + arching swaying palm fronds, ZERO overlap!)
function buildPrehistoricPalms() {
  const spots = PALM_TREE_SPOTS;
  if (!spots.length) return;

  // Slightly curved tapered palm trunk
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.46, 9.2, 7, 5);
  trunkGeo.translate(0, 4.6, 0);
  const tPos = trunkGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const py = tPos.getY(i);
    const bend = Math.pow(py / 9.2, 1.8) * 1.15;
    tPos.setX(i, tPos.getX(i) + bend);
  }
  trunkGeo.computeVertexNormals();
  const trunkMat = new THREE.MeshLambertMaterial({ map: barkTex, color: 0x8b7054 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);

  // Arching tropical palm frond
  const fShape = new THREE.Shape();
  fShape.moveTo(0, 0);
  fShape.quadraticCurveTo(0.62, 1.4, 0.32, 3.3);
  fShape.lineTo(0, 4.4);
  fShape.lineTo(-0.32, 3.3);
  fShape.quadraticCurveTo(-0.62, 1.4, 0, 0);
  const frondGeo = new THREE.ShapeGeometry(fShape, 5);
  const fPos = frondGeo.attributes.position;
  for (let i = 0; i < fPos.count; i++) {
    const py = fPos.getY(i);
    const px = fPos.getX(i);
    // Arch outward and droop softly at the tip
    const zOut = py * 0.85;
    const yArch = Math.sin((py / 4.4) * Math.PI * 0.72) * 1.35 - Math.pow(py / 4.4, 2.2) * 1.25;
    fPos.setXYZ(i, px, yArch - Math.abs(px) * 0.25, zOut);
  }
  frondGeo.computeVertexNormals();
  const frondMat = applyWindSwayMaterial(
    new THREE.MeshLambertMaterial({ color: 0x3b8a3b, side: THREE.DoubleSide }),
    -1.2,
    2.6,
    0.22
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

    const topLocalX = 1.15 * sp.scale;
    const cosR = Math.cos(sp.rotY);
    const sinR = Math.sin(sp.rotY);
    const topX = sp.x + topLocalX * cosR;
    const topZ = sp.z - topLocalX * sinR;
    const topY = sp.y - sp.ySink + 9.05 * sp.scale;

    for (let f = 0; f < frondsPerPalm; f++) {
      const a = (f / frondsPerPalm) * Math.PI * 2 + sp.rotY;
      const pitch = 0.12 + (f % 2) * 0.22;
      const fScale = sp.scale * (0.9 + (f % 3) * 0.1);
      dummy.position.set(topX, topY, topZ);
      dummy.rotation.set(pitch, a, 0);
      dummy.scale.setScalar(fScale);
      dummy.updateMatrix();
      fronds.setMatrixAt(fIdx, dummy.matrix);
      tint.setHSL(0.30 + ((i + f) % 4) * 0.014, 0.52, 0.26 + (f % 2) * 0.05);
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

// 68 Lush Multi-Crown Rainforest Canopy Trees filling the huge valley (NO cartoon cones!)
function buildRainforestCanopyTrees() {
  const spots = RAINFOREST_TREE_SPOTS;
  if (!spots.length) return;

  const trunkGeo = new THREE.CylinderGeometry(0.32, 0.72, 7.6, 6);
  trunkGeo.translate(0, 3.8, 0);
  const trunkMat = new THREE.MeshLambertMaterial({ map: barkTex, color: 0x6b523c });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);

  const crownGeo = new THREE.IcosahedronGeometry(3.0, 1);
  const crownMat = applyWindSwayMaterial(
    new THREE.MeshLambertMaterial({ color: 0x3b7838 }),
    -3.0,
    6.0,
    0.18
  );
  const crowns = new THREE.InstancedMesh(crownGeo, crownMat, spots.length * 4);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const offsets = [
    [0, 8.2, 0, 1.24, 0.82, 1.24],
    [2.1, 6.9, 1.3, 0.92, 0.74, 0.92],
    [-2.0, 7.1, -1.2, 0.94, 0.76, 0.94],
    [0.3, 6.6, -2.1, 0.86, 0.7, 0.86]
  ];

  spots.forEach((sp, i) => {
    dummy.position.set(sp.x, sp.y - sp.ySink, sp.z);
    dummy.rotation.set(0, sp.rotY, 0);
    dummy.scale.setScalar(sp.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    const cosR = Math.cos(sp.rotY);
    const sinR = Math.sin(sp.rotY);
    for (let c = 0; c < 4; c++) {
      const idx = i * 4 + c;
      const [ox, oy, oz, sx, sy, sz] = offsets[c];
      const rx = (ox * cosR - oz * sinR) * sp.scale;
      const rz = (ox * sinR + oz * cosR) * sp.scale;
      dummy.position.set(sp.x + rx, sp.y + oy * sp.scale, sp.z + rz);
      dummy.rotation.set(c * 0.45, sp.rotY + c, 0.18);
      dummy.scale.set(sx * sp.scale, sy * sp.scale, sz * sp.scale);
      dummy.updateMatrix();
      crowns.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.29 + ((i + c) % 5) * 0.012, 0.46, 0.21 + c * 0.028);
      crowns.setColorAt(idx, tint);
    }
  });
  trunks.instanceMatrix.needsUpdate = true;
  crowns.instanceMatrix.needsUpdate = true;
  if (crowns.instanceColor) crowns.instanceColor.needsUpdate = true;
  trunks.frustumCulled = false;
  crowns.frustumCulled = false;
  scene.add(trunks);
  scene.add(crowns);
}

// 85 Giant Tropical Understory Ferns & Broadleaf Jungle Bushes (swaying, ZERO overlap!)
function buildTropicalUnderstory() {
  const spots = UNDERSTORY_BUSH_SPOTS;
  if (!spots.length) return;

  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.45, 0.8, 0.22, 1.85);
  shape.lineTo(0, 2.45);
  shape.lineTo(-0.22, 1.85);
  shape.quadraticCurveTo(-0.45, 0.8, 0, 0);

  const frondGeo = new THREE.ShapeGeometry(shape, 4);
  const pos = frondGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    pos.setZ(i, py * py * 0.22);
  }
  frondGeo.computeVertexNormals();

  const fernMat = applyWindSwayMaterial(
    new THREE.MeshLambertMaterial({ color: 0x3b8c3f, side: THREE.DoubleSide }),
    0.0,
    2.45,
    0.18
  );

  const bladesPerBush = 6;
  const inst = new THREE.InstancedMesh(frondGeo, fernMat, spots.length * bladesPerBush);
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  let idx = 0;
  spots.forEach((sp, ci) => {
    for (let b = 0; b < bladesPerBush; b++) {
      const a = (b / bladesPerBush) * Math.PI * 2 + sp.rotY;
      const sc = sp.scale * (0.72 + (b % 3) * 0.2);
      dummy.position.set(sp.x + Math.cos(a) * 0.28, sp.y - sp.ySink, sp.z + Math.sin(a) * 0.28);
      dummy.rotation.set(0.42 + (b % 2) * 0.14, a, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.30 + ((ci + b) % 4) * 0.015, 0.50, 0.25 + (b % 3) * 0.04);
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
   ATMOSPHERIC PARTICLES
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

const embers = createParticles(56, emberGlowTex, 1.45, (i, p, v, first) => {
  const a = Math.random() * Math.PI * 2;
  const r = Math.random() * 5.8;
  p[i * 3] = VOLCANO_POS.x + Math.cos(a) * r;
  p[i * 3 + 1] = first ? 30.0 + Math.random() * 28.0 : 32.0 + Math.random() * 4.5;
  p[i * 3 + 2] = VOLCANO_POS.z + Math.sin(a) * r;
  v[i * 3] = (Math.random() - 0.5) * 2.2;
  v[i * 3 + 1] = 3.5 + Math.random() * 4.2;
  v[i * 3 + 2] = (Math.random() - 0.5) * 2.2;
});

const mist = createParticles(32, mistGlowTex, 2.2, (i, p, v, first) => {
  const wf = i % 2 === 0 ? { x: WF1_POS.x - 3.5, z: WF1_POS.z + 4.5 } : { x: WF2_POS.x - 4.5, z: WF2_POS.z };
  p[i * 3] = wf.x + (Math.random() - 0.5) * 7.2;
  p[i * 3 + 1] = first ? WATER_LEVEL + Math.random() * 3.5 : WATER_LEVEL + 0.1;
  p[i * 3 + 2] = wf.z + (Math.random() - 0.5) * 7.2;
  v[i * 3] = (Math.random() - 0.5) * 0.45;
  v[i * 3 + 1] = 0.55 + Math.random() * 0.65;
  v[i * 3 + 2] = (Math.random() - 0.5) * 0.45;
});

const pollen = createParticles(42, pollenGlowTex, 0.72, (i, p, v, first) => {
  const a = Math.random() * Math.PI * 2;
  const r = 4.0 + Math.random() * 44.0;
  p[i * 3] = Math.cos(a) * r;
  p[i * 3 + 2] = Math.sin(a) * r;
  const gy = Math.max(WATER_LEVEL, getTerrainHeight(p[i * 3], p[i * 3 + 2]));
  p[i * 3 + 1] = gy + (first ? 1.0 + Math.random() * 11.0 : 0.8 + Math.random() * 2.0);
  v[i * 3] = (Math.random() - 0.5) * 0.6;
  v[i * 3 + 1] = 0.25 + Math.random() * 0.4;
  v[i * 3 + 2] = (Math.random() - 0.5) * 0.6;
});

function updateParticles(dt) {
  for (let i = 0; i < embers.count; i++) {
    embers.positions[i * 3] += embers.velocities[i * 3] * dt;
    embers.positions[i * 3 + 1] += embers.velocities[i * 3 + 1] * dt;
    embers.positions[i * 3 + 2] += embers.velocities[i * 3 + 2] * dt;
    if (embers.positions[i * 3 + 1] > 62.0) embers.initFn(i, embers.positions, embers.velocities, false);
  }
  embers.pts.geometry.attributes.position.needsUpdate = true;

  for (let i = 0; i < mist.count; i++) {
    mist.positions[i * 3] += mist.velocities[i * 3] * dt;
    mist.positions[i * 3 + 1] += mist.velocities[i * 3 + 1] * dt;
    mist.positions[i * 3 + 2] += mist.velocities[i * 3 + 2] * dt;
    if (mist.positions[i * 3 + 1] > WATER_LEVEL + 4.2) mist.initFn(i, mist.positions, mist.velocities, false);
  }
  mist.pts.geometry.attributes.position.needsUpdate = true;

  for (let i = 0; i < pollen.count; i++) {
    pollen.positions[i * 3] += pollen.velocities[i * 3] * dt;
    pollen.positions[i * 3 + 1] += pollen.velocities[i * 3 + 1] * dt;
    pollen.positions[i * 3 + 2] += pollen.velocities[i * 3 + 2] * dt;
    if (pollen.positions[i * 3 + 1] > 16.0) pollen.initFn(i, pollen.positions, pollen.velocities, false);
  }
  pollen.pts.geometry.attributes.position.needsUpdate = true;
}

/* ==========================================================================
   GLB LOADER, DISTANCE-VISIBLE FOLIAGE FIX & VOLCANO BASALT SHADING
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

/**
 * Fixes alpha-tested foliage (especially Pink Blossom Tree with alphaCutoff=0.7!)
 * so leaves NEVER vanish or thin out from far away due to mipmap alpha erosion.
 */
function fixFoliageDistanceVisibility(m) {
  if (!m) return;
  const name = (m.name || '').toLowerCase();
  const isAlphaLeaf = (typeof m.alphaTest === 'number' && m.alphaTest > 0) || name.includes('leave') || name.includes('leaf') || name.includes('petal') || name.includes('foliage');
  if (!isAlphaLeaf) return;

  // Lower cutoff from 0.7 -> 0.14 and disable mipmap alpha-averaging so leaves stay 100% lush at EVERY distance!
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
    if (m.color) m.color.multiplyScalar(0.46);
    if (m.emissive) {
      m.emissive.setHex(0x1a0905);
      m.emissiveIntensity = 0.2;
    }
    if (typeof m.roughness === 'number') m.roughness = 1.0;
    if (typeof m.metalness === 'number') m.metalness = 0.0;
    if (m.transparent && typeof m.opacity === 'number') {
      m.opacity = Math.min(m.opacity, 0.72);
    }
    TEX_SLOTS.forEach((slot) => { if (m[slot]) processTexture(m[slot], PROP_MAX_TEX_SIZE, false); });
  } else if (isLava) {
    if (m.color) m.color.setHex(0xff6b1a);
    if (m.emissive) {
      m.emissive.setHex(0xff420a);
      m.emissiveIntensity = 1.75;
    }
    if (typeof m.roughness === 'number') m.roughness = 0.32;
    if (typeof m.metalness === 'number') m.metalness = 0.05;
    TEX_SLOTS.forEach((slot) => { if (m[slot]) processTexture(m[slot], HERO_MAX_TEX_SIZE, false); });
  } else {
    if (m.map) processTexture(m.map, HERO_MAX_TEX_SIZE, true);
    TEX_SLOTS.forEach((slot) => {
      if (slot !== 'map' && m[slot]) processTexture(m[slot], HERO_MAX_TEX_SIZE, false);
    });
    if (m.color) m.color.multiplyScalar(0.48);
    if (typeof m.roughness === 'number') m.roughness = 0.94;
    if (typeof m.metalness === 'number') m.metalness = 0.04;
    if (m.emissiveMap && m.emissive) {
      m.emissive.setHex(0xff4d12);
      m.emissiveIntensity = 1.5;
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
      new THREE.CircleGeometry(baseR * 0.16, 16),
      new THREE.MeshBasicMaterial({ color: 0xff5a14, transparent: true, opacity: 0.72 })
    );
    craterGlow.rotation.x = -Math.PI / 2;
    craterGlow.position.set(0, targetHeight * 0.78, 0);
    wrapper.add(craterGlow);
  }

  if (landmarkStyle === 'waterfall') {
    const wRadius = Math.max(size.x, size.z) * scale * 0.42;
    const plinthGeo = new THREE.CylinderGeometry(wRadius * 0.88, wRadius * 1.16, 5.8, 14);
    const plinthMat = new THREE.MeshLambertMaterial({ map: mossyCliffTex });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.set(0, -2.6, -wRadius * 0.18);
    wrapper.add(plinth);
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

  if (clipName.toLowerCase().includes('roar')) {
    screenShake = 0.55;
    playRoarSound();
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
          const resolved = resolveStaticObstacleCollision(cx, cz, (spec.bodyRadius || 2.5) * scaleMult);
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
          bodyRadius: (spec.bodyRadius || 2.5) * scaleMult,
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
   REAL-TIME ANTI-OVERLAP COLLISION FOR CREATURES & CAMERA
   ========================================================================== */
const tmpResolve = { x: 0, z: 0 };

function resolveStaticObstacleCollision(x, z, bodyRadius) {
  let rx = x;
  let rz = z;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < CREATURE_OBSTACLES.length; i++) {
      const ob = CREATURE_OBSTACLES[i];
      const dx = rx - ob.x;
      const dz = rz - ob.z;
      const minD = bodyRadius + ob.radius + 0.5;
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

  for (let i = 0; i < activeGroundCreatures.length; i++) {
    const a = activeGroundCreatures[i];
    for (let j = i + 1; j < activeGroundCreatures.length; j++) {
      const b = activeGroundCreatures[j];
      const dx = b.root.position.x - a.root.position.x;
      const dz = b.root.position.z - a.root.position.z;
      const minD = (a.bodyRadius || 2.5) + (b.bodyRadius || 2.5) + 0.8;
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

function enforceCameraCollisions() {
  const camPad = 2.4;
  // 1. Push camera out of all static trees, rocks, cliffs, waterfalls, and volcano
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < CAMERA_COLLIDERS.length; i++) {
      const col = CAMERA_COLLIDERS[i];
      if (camera.position.y < col.baseY || camera.position.y > col.topY + 1.8) continue;

      const tY = THREE.MathUtils.clamp((camera.position.y - col.baseY) / Math.max(col.topY - col.baseY, 0.1), 0, 1);
      const effR = THREE.MathUtils.lerp(col.radius, col.topRadius, tY) + camPad;
      const dx = camera.position.x - col.x;
      const dz = camera.position.z - col.z;
      const dSq = dx * dx + dz * dz;
      if (dSq < effR * effR) {
        const d = Math.sqrt(dSq) || 0.001;
        const push = effR - d;
        camera.position.x += (dx / d) * push;
        camera.position.z += (dz / d) * push;
      }
    }
  }

  // 2. Keep camera outside every live Dinosaur, Orc Warrior, Dragon, and Phoenix!
  for (const ent of Object.values(entities)) {
    if (!ent.loaded || !ent.instances) continue;
    if (ent.spec.kind !== 'character' && ent.spec.kind !== 'flyer') continue;
    for (let i = 0; i < ent.instances.length; i++) {
      const inst = ent.instances[i];
      const pos = inst.root.position;
      const minH = pos.y - 0.5;
      const maxH = pos.y + (inst.bodyHeight || 5.0) + 1.2;
      if (camera.position.y < minH || camera.position.y > maxH) continue;

      const minR = (inst.bodyRadius || 2.8) + 2.2;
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
  if (camera.position.y < camGround + 2.4) {
    camera.position.y = camGround + 2.4;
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
        const ny = r.alt + Math.sin(t * 1.7 + i) * r.bob;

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
          if (dist > 68.0) {
            nx = (nx / dist) * 68.0;
            nz = (nz / dist) * 68.0;
          }
          const safe = resolveStaticObstacleCollision(nx, nz, inst.bodyRadius || 2.5);
          const ny = Math.max(WATER_LEVEL - 0.05, getTerrainHeight(safe.x, safe.z));
          inst.root.position.set(safe.x, ny, safe.z);
          inst.root.rotation.y = lerpAngle(inst.root.rotation.y, Math.atan2(moveX, moveZ), Math.min(1, dt * 9.5));
          if (inst.shadowMesh) inst.shadowMesh.position.set(safe.x, ny + 0.06, safe.z);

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
          const safe = resolveStaticObstacleCollision(rawX, rawZ, inst.bodyRadius || 2.5);

          // Smoothly steer toward collision-free patrol point so creatures glide around trees!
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

  // Prevent any two dinosaurs or orcs from clipping through each other!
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

    const nextTargetX = THREE.MathUtils.clamp(controls.target.x + dx, -74.0, 74.0);
    const nextTargetZ = THREE.MathUtils.clamp(controls.target.z + dz, -74.0, 74.0);
    const actualDx = nextTargetX - controls.target.x;
    const actualDz = nextTargetZ - controls.target.z;

    controls.target.x = nextTargetX;
    controls.target.z = nextTargetZ;
    camera.position.x += actualDx;
    camera.position.z += actualDz;

    const groundUnderTarget = Math.max(WATER_LEVEL, getTerrainHeight(controls.target.x, controls.target.z));
    const desiredTargetY = groundUnderTarget + 3.8;
    const dy = (desiredTargetY - controls.target.y) * Math.min(1, dt * 4.5);
    controls.target.y += dy;
    camera.position.y += dy;
  } else if (autoTour) {
    tourTime += dt * 0.14;
    const radius = 54.0 + Math.sin(tourTime * 0.65) * 7.0;
    tmpTourCam.set(
      Math.sin(tourTime) * radius,
      21.0 + Math.sin(tourTime * 1.15) * 4.5,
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
   SYNTHESIZED AMBIENT AUDIO & ROAR
   ========================================================================== */
let audioCtx = null;
let audioMaster = null;
let audioEnabled = false;

function initAudio() {
  if (audioCtx) return;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  audioCtx = new AC();
  audioMaster = audioCtx.createGain();
  audioMaster.gain.value = 0.0;
  audioMaster.connect(audioCtx.destination);

  const bufSize = audioCtx.sampleRate * 2;
  const noiseBuf = audioCtx.createBuffer(1, bufSize, audioCtx.sampleRate);
  const data = noiseBuf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < bufSize; i++) {
    const white = Math.random() * 2 - 1;
    data[i] = (last + 0.03 * white) / 1.03;
    last = data[i];
    data[i] *= 3.0;
  }

  const wf = audioCtx.createBufferSource();
  wf.buffer = noiseBuf;
  wf.loop = true;
  const wfF = audioCtx.createBiquadFilter();
  wfF.type = 'bandpass';
  wfF.frequency.value = 420;
  const wfG = audioCtx.createGain();
  wfG.gain.value = 0.2;
  wf.connect(wfF).connect(wfG).connect(audioMaster);
  wf.start();

  const rm = audioCtx.createBufferSource();
  rm.buffer = noiseBuf;
  rm.loop = true;
  const rmF = audioCtx.createBiquadFilter();
  rmF.type = 'lowpass';
  rmF.frequency.value = 80;
  const rmG = audioCtx.createGain();
  rmG.gain.value = 0.28;
  rm.connect(rmF).connect(rmG).connect(audioMaster);
  rm.start();
}

function setAudioEnabled(on) {
  audioEnabled = !!on;
  if (audioEnabled) {
    initAudio();
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
  }
  if (audioMaster && audioCtx) {
    audioMaster.gain.setTargetAtTime(audioEnabled ? 0.55 : 0.0, audioCtx.currentTime, 0.2);
  }
}

function playRoarSound() {
  if (!audioEnabled) return;
  initAudio();
  if (!audioCtx) return;
  if (audioCtx.state === 'suspended') audioCtx.resume();

  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  const filter = audioCtx.createBiquadFilter();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(140, now);
  osc.frequency.exponentialRampToValueAtTime(48, now + 1.3);
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(580, now);
  filter.frequency.exponentialRampToValueAtTime(150, now + 1.35);
  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.45, now + 0.14);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 1.4);
  osc.connect(filter).connect(gain).connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 1.45);
}

/* ==========================================================================
   ANDROID BRIDGE API
   ========================================================================== */
window.DinoWorld = {
  focusEntity,
  playAnimation(entityId, clipName) {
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
    const targetId = (focusedId === 'trex' || focusedId === 'dragon' || focusedId === 'orc')
      ? focusedId
      : 'trex';
    const ent = entities[targetId];
    if (ent && ent.clipNames && ent.clipNames.length) {
      const roarClip = findClipByKeyword(ent.clipNames, ['roar', 'attack', 'fire', 'bite', 'shout']) || ent.clipNames[0];
      playEntityClip(targetId, roarClip, true);
    }
    screenShake = 0.6;
    playRoarSound();
  },
  setJoystickInput(dx, dy) {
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
    if (renderActive) clock.getDelta();
  }
};

/* ==========================================================================
   BOOT & DISTANCE-LOD 60FPS MAIN LOOP
   ========================================================================== */
buildTerrain();
buildWaterLagoon();
buildWaterfallCliffAnchors();
buildPrehistoricPalms();
buildRainforestCanopyTrees();
buildTropicalUnderstory();
setAtmosphere('sunset');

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
  lavaRimLight.intensity = baseLavaIntensity * (0.85 + Math.sin(elapsed * 4.8) * 0.22);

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
