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

/* ==========================================================================
   GRAND 350m x 350m PREHISTORIC VALLEY (6 Dinos, 5 Dragons, 3 Phoenixes)
   ========================================================================== */
const WATER_LEVEL = -0.6;
const VOLCANO_POS = { x: -48.0, z: -46.0 };
const WF1_POS = { x: 34.0, z: -30.0 };
const WF2_POS = { x: 46.0, z: 4.0 };

const MODEL_SPECS = [
  {
    id: 'trex',
    name: 'T-Rex Alpha',
    url: 'https://appassets.androidplatform.net/assets/models/trex.glb',
    targetHeight: 7.2,
    kind: 'character',
    walkable: true,
    home: { x: -4.0, z: 6.0 },
    patrolCenter: { x: -3.0, z: 5.0 },
    patrolRadiusX: 16.0,
    patrolRadiusZ: 12.0,
    patrolSpeed: 0.15,
    walkSpeed: 6.5,
    runSpeed: 12.0,
    defaultRoam: true,
    initialYaw: 0.35,
    preferredClip: 'Walk',
    cameraOffset: new THREE.Vector3(11.0, 5.0, 12.5),
    targetYOffset: 3.3,
    shadowRadius: 4.0,
    clones: 5 // Total 6 dinosaurs!
  },
  {
    id: 'volcano',
    name: 'Erupting Volcano',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228373/volcano_erupting_animated.glb',
    targetHeight: 38.0,
    kind: 'landmark',
    landmarkStyle: 'volcano',
    walkable: false,
    home: { x: VOLCANO_POS.x, z: VOLCANO_POS.z },
    ySink: 3.0,
    rotationY: 0.52,
    cameraOffset: new THREE.Vector3(36.0, 19.0, 40.0),
    targetYOffset: 14.0
  },
  {
    id: 'dragon',
    name: 'Fire Dragon Squad',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797192581/dragon_with_fire.glb',
    targetHeight: 8.5,
    kind: 'flyer',
    walkable: false,
    home: { x: -18.0, z: -20.0 },
    orbitCenter: { x: -15.0, z: -16.0 },
    orbitRadiusX: 32.0,
    orbitRadiusZ: 24.0,
    orbitAltitude: 20.0,
    orbitSpeed: 0.24,
    defaultRoam: true,
    preferredClip: 'fly',
    cameraOffset: new THREE.Vector3(13.5, 4.8, 14.5),
    targetYOffset: 3.5,
    clones: 4 // Total 5 dragons!
  },
  {
    id: 'orc',
    name: 'Orc Warrior',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228281/orc_warrior_rigged_animated.glb',
    targetHeight: 3.8,
    kind: 'character',
    walkable: true,
    home: { x: 10.0, z: 12.5 },
    patrolCenter: { x: 9.0, z: 11.0 },
    patrolRadiusX: 11.0,
    patrolRadiusZ: 9.0,
    patrolSpeed: 0.22,
    walkSpeed: 5.2,
    runSpeed: 9.2,
    defaultRoam: true,
    initialYaw: -0.6,
    preferredClip: 'walk',
    cameraOffset: new THREE.Vector3(6.2, 3.0, 7.2),
    targetYOffset: 1.9,
    shadowRadius: 1.9,
    clones: 2 // Total 3 orcs
  },
  {
    id: 'phoenix',
    name: 'Phoenix Flock',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228597/phoenix_rigged_animated.glb',
    targetHeight: 4.0,
    kind: 'flyer',
    walkable: false,
    home: { x: 24.0, z: -12.0 },
    orbitCenter: { x: 22.0, z: -12.0 },
    orbitRadiusX: 20.0,
    orbitRadiusZ: 15.0,
    orbitAltitude: 14.5,
    orbitSpeed: 0.34,
    defaultRoam: true,
    preferredClip: 'fly',
    cameraOffset: new THREE.Vector3(7.5, 2.8, 8.2),
    targetYOffset: 1.8,
    clones: 2 // Total 3 phoenixes!
  },
  {
    id: 'waterfall_leveled',
    name: 'Twin Falls',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228438/waterfall_realistic_leveled.glb',
    targetHeight: 18.5,
    kind: 'landmark',
    landmarkStyle: 'waterfall',
    walkable: false,
    home: { x: WF1_POS.x, z: WF1_POS.z },
    ySink: 1.2,
    rotationY: -0.68,
    cameraOffset: new THREE.Vector3(-18.0, 9.5, 21.0),
    targetYOffset: 7.0
  },
  {
    id: 'waterfall_animated',
    name: 'Lagoon Fall',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228666/waterfall_animated.glb',
    targetHeight: 16.0,
    kind: 'landmark',
    landmarkStyle: 'waterfall',
    walkable: false,
    home: { x: WF2_POS.x, z: WF2_POS.z },
    ySink: 1.0,
    rotationY: -1.68,
    cameraOffset: new THREE.Vector3(-18.5, 8.5, 13.5),
    targetYOffset: 6.2
  },
  {
    id: 'flora',
    name: 'Red Ginger',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228184/red_ginger_plant_rigged_animated.glb',
    targetHeight: 3.4,
    kind: 'flora',
    walkable: false,
    home: { x: 14.0, z: 7.0 },
    cameraOffset: new THREE.Vector3(-7.0, 3.6, 8.2),
    targetYOffset: 1.8
  },
  {
    id: 'ancient_tree',
    name: 'Ancient World Tree',
    url: 'https://appassets.androidplatform.net/assets/models/ancient_tree.glb',
    targetHeight: 22.0,
    kind: 'prop',
    walkable: false,
    home: { x: -14.0, z: 16.0 },
    cameraOffset: new THREE.Vector3(12.0, 6.0, 14.0),
    targetYOffset: 7.5
  },
  {
    id: 'pink_tree',
    name: 'Pink Blossom Tree',
    url: 'https://res.cloudinary.com/qv3ejner/image/upload/v1796663171/laying_under_a_tree_with_pink_leaves_and_wind.glb',
    targetHeight: 14.0,
    kind: 'prop',
    walkable: false,
    home: { x: 16.0, z: -14.0 },
    cameraOffset: new THREE.Vector3(10.0, 4.5, 11.0),
    targetYOffset: 5.0
  },
  {
    id: 'jungle_tree',
    name: 'Jungle Canopy Tree',
    url: 'https://res.cloudinary.com/qv3ejner/image/upload/v1796674232/tree_3d_model-reduced.glb',
    targetHeight: 16.0,
    kind: 'prop',
    walkable: false,
    home: { x: -22.0, z: 2.0 },
    cameraOffset: new THREE.Vector3(11.0, 5.0, 12.0),
    targetYOffset: 5.5
  },
  {
    id: 'rock_pile',
    name: 'Basalt Rock Pile',
    url: 'https://res.cloudinary.com/qv3ejner/image/upload/v1796674319/rock_pile_3d_model.glb',
    targetHeight: 5.5,
    kind: 'prop',
    walkable: false,
    home: { x: 6.0, z: -6.0 },
    cameraOffset: new THREE.Vector3(7.0, 3.0, 8.0),
    targetYOffset: 2.2
  },
  {
    id: 'yard_grass',
    name: 'Jungle Grass Patch',
    url: 'https://res.cloudinary.com/qv3ejner/image/upload/v1796663171/yard_grass-reduced.glb',
    targetHeight: 2.8,
    kind: 'prop',
    walkable: false,
    home: { x: -2.0, z: -4.0 },
    cameraOffset: new THREE.Vector3(6.0, 2.5, 7.0),
    targetYOffset: 1.2
  }
];

/* ==========================================================================
   TERRAIN HEIGHT FUNCTION
   ========================================================================== */
function getTerrainHeight(x, z) {
  let h =
    Math.sin(x * 0.038) * Math.cos(z * 0.038) * 1.6 +
    Math.sin(x * 0.1 + z * 0.08) * 0.45 +
    Math.cos(x * 0.022 - z * 0.026) * 0.9;

  const dMeadow = Math.hypot(x + 2.0, z - 6.0);
  h *= THREE.MathUtils.smoothstep(dMeadow, 12.0, 32.0);

  const dLagoon = Math.hypot((x - 26.5) * 0.8, (z + 10.0) * 0.7);
  if (dLagoon < 24.0) {
    const t = 1.0 - dLagoon / 24.0;
    h -= Math.pow(t, 1.4) * 3.6;
  }

  const riverX = 24.0 + Math.sin(z * 0.08) * 6.0;
  if (z > 2.0 && z < 80.0) {
    const dr = Math.abs(x - riverX);
    if (dr < 8.0) {
      const s = 1.0 - dr / 8.0;
      h -= s * s * 2.1;
    }
  }

  const dVolc = Math.hypot(x - VOLCANO_POS.x, z - VOLCANO_POS.z);
  if (dVolc < 38.0) {
    const plateau = 1.0 - THREE.MathUtils.smoothstep(dVolc, 18.0, 38.0);
    h = THREE.MathUtils.lerp(h, 2.4, plateau);
  }

  const r = Math.hypot(x, z);
  if (r > 62.0) {
    const rim = (r - 62.0) / 78.0;
    const angle = Math.atan2(z, x);
    const ridges = 0.72 + 0.26 * Math.sin(angle * 7.0) + 0.18 * Math.cos(angle * 13.0);
    h += Math.pow(rim, 1.5) * 48.0 * ridges;
  }
  return h;
}

/* ==========================================================================
   RENDERER & CAMERA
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
  const maxDpr = hdMode ? Math.min(window.devicePixelRatio || 1, 1.65) : 1.0;
  renderer.setPixelRatio(maxDpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
}

renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.18;
renderer.shadowMap.enabled = false;
applyQualitySettings();

const scene = new THREE.Scene();

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.35, 450);
camera.position.set(2.0, 15.0, 38.0);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.085;
controls.rotateSpeed = 0.72;
controls.zoomSpeed = 1.0;
controls.panSpeed = 0.9;
controls.screenSpacePanning = false;
controls.maxPolarAngle = Math.PI * 0.455;
controls.minPolarAngle = 0.14;
controls.minDistance = 4.5;
controls.maxDistance = 100.0;
controls.target.set(-2.0, 5.0, -6.0);
controls.update();

// Rich lighting rig with enhanced vibrant fill
const hemiLight = new THREE.HemisphereLight(0xffebd2, 0x2a3d2e, 1.15);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffc988, 2.5);
sunLight.position.set(-38, 45, 36);
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0x71def0, 0.85);
fillLight.position.set(45, 22, -26);
scene.add(fillLight);

const lavaRimLight = new THREE.DirectionalLight(0xff5e24, 0.85);
lavaRimLight.position.set(-48, 20, -46);
scene.add(lavaRimLight);

/* ==========================================================================
   PROCEDURAL TEXTURES & VOLCANO ENHANCEMENT
   ========================================================================== */
function createTerrainDetailTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#a0a0a0';
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 4800; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 0.8 + Math.random() * 2.5;
    const v = 132 + Math.floor((Math.random() - 0.5) * 64);
    ctx.fillStyle = `rgb(${v},${v + 5},${v - 2})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(36, 36);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRockTexture(baseHex, accentHex) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = i % 3 === 0 ? accentHex : 'rgba(0,0,0,0.25)';
    ctx.fillRect(Math.random() * size, Math.random() * size, 2 + Math.random() * 8, 2 + Math.random() * 6);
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
  g.addColorStop(0.55, innerColor.replace(/[\d.]+\)$/, '0.35)'));
  g.addColorStop(1, outerColor);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const contactShadowTex = createSoftCircleTexture('rgba(5, 8, 10, 0.6)', 'rgba(5, 8, 10, 0.0)');
const emberGlowTex = createSoftCircleTexture('rgba(255, 165, 60, 0.95)', 'rgba(255, 70, 10, 0.0)');
const mistGlowTex = createSoftCircleTexture('rgba(215, 248, 255, 0.36)', 'rgba(180, 235, 255, 0.0)');
const volcanicRockTex = createRockTexture('#382822', 'rgba(220, 75, 25, 0.45)');
const mossyCliffTex = createRockTexture('#4a4238', 'rgba(64, 115, 60, 0.45)');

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
   SKY DOME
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
  new THREE.SphereGeometry(260, 22, 16),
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
          col += sunColor * pow(sunAmt, 36.0) * 0.85;
          col += sunColor * pow(sunAmt, 5.0) * 0.22;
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
    fog: 0x3f2b24, fogDensity: 0.0052,
    sun: 0xffc37d, sunInt: 2.4, sunPos: [-38, 38, 34],
    hemiSky: 0xffebd2, hemiGround: 0x2a3d2e, hemiInt: 1.15,
    lavaInt: 0.85, exposure: 1.18
  },
  noon: {
    top: 0x1d70b8, mid: 0x67c0de, bottom: 0xd6efe8,
    fog: 0x7cb8b6, fogDensity: 0.004,
    sun: 0xfff8e6, sunInt: 2.75, sunPos: [30, 55, 26],
    hemiSky: 0xe6f7ff, hemiGround: 0x2f5434, hemiInt: 1.28,
    lavaInt: 0.4, exposure: 1.2
  },
  volcanic: {
    top: 0x0a0d16, mid: 0x471914, bottom: 0xa63817,
    fog: 0x241311, fogDensity: 0.0068,
    sun: 0xff7c47, sunInt: 1.75, sunPos: [-42, 26, -28],
    hemiSky: 0xb55d43, hemiGround: 0x1c171b, hemiInt: 0.92,
    lavaInt: 1.5, exposure: 1.12
  },
  dawn: {
    top: 0x25355a, mid: 0x996480, bottom: 0xf5c8a6,
    fog: 0x504558, fogDensity: 0.0054,
    sun: 0xffd7ba, sunInt: 2.15, sunPos: [40, 24, -20],
    hemiSky: 0xe0daf5, hemiGround: 0x2c423a, hemiInt: 1.12,
    lavaInt: 0.6, exposure: 1.15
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
  lavaRimLight.intensity = a.lavaInt;
  renderer.toneMappingExposure = a.exposure;
}

/* ==========================================================================
   TERRAIN & WATER
   ========================================================================== */
function buildTerrain() {
  const geo = new THREE.PlaneGeometry(350, 350, 92, 92);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const cGrass = new THREE.Color(0x326938);
  const cLush = new THREE.Color(0x4f8b40);
  const cTrail = new THREE.Color(0x726248);
  const cBank = new THREE.Color(0x8a7a5a);
  const cRock = new THREE.Color(0x4a433c);
  const cBasalt = new THREE.Color(0x28201f);
  const cMagma = new THREE.Color(0xc03d16);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const dVolc = Math.hypot(x - VOLCANO_POS.x, z - VOLCANO_POS.z);
    const n = 0.5 + 0.5 * Math.sin(x * 0.18) * Math.cos(z * 0.16);
    const trailCurveX = -4.0 + Math.sin(z * 0.08) * 8.0;
    const onTrail = Math.abs(x - trailCurveX) < 3.5 && z > -20 && z < 36 && y > WATER_LEVEL + 0.35;

    if (y < WATER_LEVEL + 0.25) {
      tmp.copy(cBank).lerp(cRock, 0.3);
    } else if (dVolc < 38.0) {
      const vt = THREE.MathUtils.clamp(1.0 - dVolc / 38.0, 0, 1);
      const lavaCrack = Math.max(0, Math.sin(x * 0.45 + z * 0.35) * Math.cos(x * 0.28 - z * 0.42));
      tmp.copy(cBasalt).lerp(cMagma, Math.pow(vt, 1.3) * (0.5 + lavaCrack * 0.5));
    } else if (y > 6.5) {
      tmp.copy(cRock).lerp(cBasalt, THREE.MathUtils.clamp((y - 6.5) / 14.0, 0, 1));
    } else {
      tmp.copy(cGrass).lerp(cLush, n);
      if (onTrail) tmp.lerp(cTrail, 0.55);
      if (y > 2.4) tmp.lerp(cRock, THREE.MathUtils.clamp((y - 2.4) / 4.0, 0, 0.7));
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
  uDeepColor: { value: new THREE.Color(0x0a5c6e) },
  uShallowColor: { value: new THREE.Color(0x28cfcf) },
  uFoamColor: { value: new THREE.Color(0xe0fcff) }
};

function buildWaterLagoon() {
  const geo = new THREE.PlaneGeometry(120, 140, 32, 32);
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
        float w = sin(p.x * 0.45 + uTime * 2.2) * 0.055 + cos(p.z * 0.52 - uTime * 1.8) * 0.055;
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
        float r1 = sin(vUv.x * 64.0 + uTime * 2.5) * cos(vUv.y * 64.0 - uTime * 2.1);
        vec3 col = mix(uDeepColor, uShallowColor, 0.5 + 0.5 * r1);
        float foam = smoothstep(0.05, 0.10, vWave + r1 * 0.032);
        col = mix(col, uFoamColor, foam * 0.52);
        gl_FragColor = vec4(col, 0.84);
      }
    `
  });
  const water = new THREE.Mesh(geo, mat);
  water.position.set(24.0, WATER_LEVEL, 14.0);
  scene.add(water);
}

function buildLandmarkFoundations() {
  const cliffMat = new THREE.MeshLambertMaterial({ map: mossyCliffTex });
  const rockGeo = new THREE.DodecahedronGeometry(1, 1);

  const wf1Rocks = [
    [WF1_POS.x + 8.5, 4.5, WF1_POS.z - 8.0, 12.0, 11.0, 10.0],
    [WF1_POS.x - 7.5, 2.2, WF1_POS.z - 4.5, 7.5, 6.8, 7.0],
    [WF1_POS.x + 9.5, 2.6, WF1_POS.z + 3.5, 7.0, 6.5, 7.5]
  ];
  wf1Rocks.forEach(([x, y, z, sx, sy, sz], i) => {
    const m = new THREE.Mesh(rockGeo, cliffMat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(i * 0.3, i * 0.9, 0.1);
    scene.add(m);
  });

  const wf2Rocks = [
    [WF2_POS.x + 9.5, 4.0, WF2_POS.z + 0.5, 10.5, 10.0, 11.5],
    [WF2_POS.x + 3.0, 2.4, WF2_POS.z - 9.0, 7.2, 6.5, 6.8]
  ];
  wf2Rocks.forEach(([x, y, z, sx, sy, sz], i) => {
    const m = new THREE.Mesh(rockGeo, cliffMat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.rotation.set(0.2, i * 1.1, i * 0.2);
    scene.add(m);
  });
}

function seededRand(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function buildPrehistoricForest() {
  const rand = seededRand(777);
  const spots = [];
  for (let i = 0; i < 160 && spots.length < 90; i++) {
    const angle = rand() * Math.PI * 2;
    const radius = 20.0 + rand() * 60.0;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (Math.hypot(x + 2.0, z - 6.0) < 18.0) continue;
    if (Math.hypot(x - VOLCANO_POS.x, z - VOLCANO_POS.z) < 28.0) continue;
    if (Math.hypot(x - WF1_POS.x, z - WF1_POS.z) < 14.0) continue;
    if (Math.hypot(x - WF2_POS.x, z - WF2_POS.z) < 14.0) continue;

    const y = getTerrainHeight(x, z);
    if (y < WATER_LEVEL + 0.6 || y > 18.0) continue;
    spots.push({ x, y, z, scale: 0.8 + rand() * 1.0, rot: rand() * Math.PI * 2 });
  }

  if (!spots.length) return;
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.52, 6.2, 6);
  trunkGeo.translate(0, 3.1, 0);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x4b3828 });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, spots.length);

  const canopyGeo = new THREE.ConeGeometry(2.5, 3.4, 7);
  const canopyMat = new THREE.MeshLambertMaterial({ color: 0x286332 });
  const canopies = new THREE.InstancedMesh(canopyGeo, canopyMat, spots.length * 3);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();

  spots.forEach((sp, i) => {
    dummy.position.set(sp.x, sp.y - 0.35, sp.z);
    dummy.rotation.set(0, sp.rot, 0);
    dummy.scale.set(sp.scale, sp.scale, sp.scale);
    dummy.updateMatrix();
    trunks.setMatrixAt(i, dummy.matrix);

    for (let t = 0; t < 3; t++) {
      const idx = i * 3 + t;
      const tierScale = (1.12 - t * 0.25) * sp.scale;
      dummy.position.set(sp.x, sp.y + (4.2 + t * 1.95) * sp.scale, sp.z);
      dummy.rotation.set(0, sp.rot + t * 0.9, 0);
      dummy.scale.set(tierScale, tierScale * 0.85, tierScale);
      dummy.updateMatrix();
      canopies.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.32 + (rand() - 0.5) * 0.04, 0.45, 0.22 + t * 0.045);
      canopies.setColorAt(idx, tint);
    }
  });

  trunks.instanceMatrix.needsUpdate = true;
  canopies.instanceMatrix.needsUpdate = true;
  if (canopies.instanceColor) canopies.instanceColor.needsUpdate = true;
  scene.add(trunks);
  scene.add(canopies);
}

function buildInstancedJungleFerns() {
  const rand = seededRand(12345);
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.34, 0.72, 0.16, 1.7);
  shape.lineTo(0, 2.2);
  shape.lineTo(-0.16, 1.7);
  shape.quadraticCurveTo(-0.34, 0.72, 0, 0);

  const frondGeo = new THREE.ShapeGeometry(shape, 4);
  const pos = frondGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    pos.setZ(i, py * py * 0.24);
  }
  frondGeo.computeVertexNormals();

  const fernMat = new THREE.MeshLambertMaterial({ color: 0x388542, side: THREE.DoubleSide });

  const clusters = [];
  for (let i = 0; i < 120 && clusters.length < 56; i++) {
    const angle = rand() * Math.PI * 2;
    const r = 8.0 + rand() * 65.0;
    const cx = Math.cos(angle) * r;
    const cz = Math.sin(angle) * r;
    if (Math.hypot(cx - VOLCANO_POS.x, cz - VOLCANO_POS.z) < 24.0) continue;
    const cy = getTerrainHeight(cx, cz);
    if (cy < WATER_LEVEL + 0.2 || cy > 10.0) continue;
    clusters.push([cx, cy, cz]);
  }

  if (!clusters.length) return;
  const bladesPerCluster = 6;
  const total = clusters.length * bladesPerCluster;
  const inst = new THREE.InstancedMesh(frondGeo, fernMat, total);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let idx = 0;
  clusters.forEach(([cx, cy, cz], ci) => {
    for (let b = 0; b < bladesPerCluster; b++) {
      const a = (b / bladesPerCluster) * Math.PI * 2 + ci * 0.5;
      const sc = 0.65 + (b % 3) * 0.28;
      dummy.position.set(cx + Math.cos(a) * 0.3, cy - 0.12, cz + Math.sin(a) * 0.3);
      dummy.rotation.set(0.36, a, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.31 + (b % 3) * 0.02, 0.48, 0.28 + (ci % 3) * 0.04);
      inst.setColorAt(idx, tint);
      idx++;
    }
  });
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  scene.add(inst);
}

function buildInstancedBoulders() {
  const rand = seededRand(999);
  const rockGeo = new THREE.DodecahedronGeometry(1, 1);
  const rockMat = new THREE.MeshLambertMaterial({ map: mossyCliffTex });

  const rocks = [];
  for (let i = 0; i < 120 && rocks.length < 55; i++) {
    const angle = rand() * Math.PI * 2;
    const r = 12.0 + rand() * 65.0;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    if (Math.hypot(x + 2.0, z - 6.0) < 14.0) continue;
    const y = getTerrainHeight(x, z);
    if (y < WATER_LEVEL - 0.3 || y > 14.0) continue;
    rocks.push({ x, y, z, s: 0.8 + rand() * 2.2, rx: rand() * 3, ry: rand() * 3 });
  }
  if (!rocks.length) return;

  const inst = new THREE.InstancedMesh(rockGeo, rockMat, rocks.length);
  const dummy = new THREE.Object3D();
  rocks.forEach((rk, i) => {
    dummy.position.set(rk.x, rk.y + rk.s * 0.18, rk.z);
    dummy.rotation.set(rk.rx, rk.ry, 0);
    dummy.scale.set(rk.s * 1.25, rk.s * 0.72, rk.s * 1.05);
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  });
  inst.instanceMatrix.needsUpdate = true;
  scene.add(inst);
}

/* ==========================================================================
   PARTICLES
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
  scene.add(pts);
  return { pts, positions, velocities, count, initFn };
}

const embers = createParticles(70, emberGlowTex, 1.4, (i, p, v, first) => {
  const a = Math.random() * Math.PI * 2;
  const r = Math.random() * 5.5;
  p[i * 3] = VOLCANO_POS.x + Math.cos(a) * r;
  p[i * 3 + 1] = first ? 28.0 + Math.random() * 26.0 : 30.0 + Math.random() * 4.5;
  p[i * 3 + 2] = VOLCANO_POS.z + Math.sin(a) * r;
  v[i * 3] = (Math.random() - 0.5) * 2.1;
  v[i * 3 + 1] = 3.4 + Math.random() * 4.0;
  v[i * 3 + 2] = (Math.random() - 0.5) * 2.1;
});

const mist = createParticles(40, mistGlowTex, 2.1, (i, p, v, first) => {
  const wf = i % 2 === 0 ? { x: WF1_POS.x - 3.5, z: WF1_POS.z + 4.5 } : { x: WF2_POS.x - 4.5, z: WF2_POS.z };
  p[i * 3] = wf.x + (Math.random() - 0.5) * 7.0;
  p[i * 3 + 1] = first ? WATER_LEVEL + Math.random() * 3.5 : WATER_LEVEL + 0.1;
  p[i * 3 + 2] = wf.z + (Math.random() - 0.5) * 7.0;
  v[i * 3] = (Math.random() - 0.5) * 0.5;
  v[i * 3 + 1] = 0.6 + Math.random() * 0.7;
  v[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
});

function updateParticles(dt) {
  for (let i = 0; i < embers.count; i++) {
    embers.positions[i * 3] += embers.velocities[i * 3] * dt;
    embers.positions[i * 3 + 1] += embers.velocities[i * 3 + 1] * dt;
    embers.positions[i * 3 + 2] += embers.velocities[i * 3 + 2] * dt;
    if (embers.positions[i * 3 + 1] > 58.0) embers.initFn(i, embers.positions, embers.velocities, false);
  }
  embers.pts.geometry.attributes.position.needsUpdate = true;

  for (let i = 0; i < mist.count; i++) {
    mist.positions[i * 3] += mist.velocities[i * 3] * dt;
    mist.positions[i * 3 + 1] += mist.velocities[i * 3 + 1] * dt;
    mist.positions[i * 3 + 2] += mist.velocities[i * 3 + 2] * dt;
    if (mist.positions[i * 3 + 1] > WATER_LEVEL + 4.0) mist.initFn(i, mist.positions, mist.velocities, false);
  }
  mist.pts.geometry.attributes.position.needsUpdate = true;
}

/* ==========================================================================
   GLB LOADER & NORMALIZER WITH CLONE SUPPORT (6 Dinos, 5 Dragons, 3 Phoenixes, etc.)
   ========================================================================== */
const gltfLoader = new GLTFLoader();
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath('https://www.gstatic.com/draco/versioned/decoders/1.5.7/');
gltfLoader.setDRACOLoader(dracoLoader);
gltfLoader.setMeshoptDecoder(MeshoptDecoder);

const entities = {};
const mixers = [];
let loadedCount = 0;
let globalPaused = false;
let globalSpeed = 1.0;
let focusedId = 'overview';
let autoTour = false;
let tourTime = 0;
let cameraTransition = null;
let screenShake = 0;
const joystick = { dx: 0, dy: 0 };

const SAFE_MAX_TEX_SIZE = Math.min(renderer.capabilities.maxTextureSize || 2048, 1024);

canvas.addEventListener('webglcontextlost', (event) => {
  event.preventDefault();
  globalPaused = true;
}, false);

canvas.addEventListener('webglcontextrestored', () => {
  globalPaused = false;
  applyQualitySettings();
}, false);

function clampTexture(tex) {
  if (!tex || !tex.image) return;
  const img = tex.image;
  const w = img.width || img.naturalWidth || 0;
  const h = img.height || img.naturalHeight || 0;
  if (w <= 0 || h <= 0) return;
  if (w <= SAFE_MAX_TEX_SIZE && h <= SAFE_MAX_TEX_SIZE) return;
  try {
    const scale = SAFE_MAX_TEX_SIZE / Math.max(w, h);
    const nw = Math.max(1, Math.round(w * scale));
    const nh = Math.max(1, Math.round(h * scale));
    const c = document.createElement('canvas');
    c.width = nw;
    c.height = nh;
    const ctx = c.getContext('2d');
    if (ctx) {
      ctx.drawImage(img, 0, 0, nw, nh);
      tex.image = c;
      tex.needsUpdate = true;
    }
  } catch (_) {}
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

const TEX_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap'];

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

function normalizeModelRoot(rawScene, targetHeight, landmarkStyle) {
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
        TEX_SLOTS.forEach((slot) => {
          if (m[slot]) clampTexture(m[slot]);
        });
        // Make volcano & props rich & vibrant across all atmospheres
        if (landmarkStyle === 'volcano') {
          m.roughness = 0.85;
          m.metalness = 0.1;
          if (!m.emissive || m.emissive.getHex() === 0) {
            m.emissive = new THREE.Color(0xb83a14);
            m.emissiveIntensity = 0.45;
          }
        } else {
          if (typeof m.metalness === 'number' && m.metalness > 0.65) m.metalness = 0.4;
          if (typeof m.roughness === 'number' && m.roughness < 0.25) m.roughness = 0.35;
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
    const skirtGeo = new THREE.CylinderGeometry(baseR * 0.92, baseR * 1.25, 9.5, 20);
    const skirtMat = new THREE.MeshLambertMaterial({ map: volcanicRockTex });
    const skirt = new THREE.Mesh(skirtGeo, skirtMat);
    skirt.position.set(0, -3.2, 0);
    wrapper.add(skirt);
  }

  if (landmarkStyle === 'waterfall') {
    const wRadius = Math.max(size.x, size.z) * scale * 0.42;
    const plinthGeo = new THREE.CylinderGeometry(wRadius * 0.88, wRadius * 1.15, 5.5, 14);
    const plinthMat = new THREE.MeshLambertMaterial({ map: mossyCliffTex });
    const plinth = new THREE.Mesh(plinthGeo, plinthMat);
    plinth.position.set(0, -2.5, -wRadius * 0.18);
    wrapper.add(plinth);
  }

  return wrapper;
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

function playEntityClip(id, clipName) {
  const ent = entities[id];
  if (!ent || !ent.actions) return;
  const action = ent.actions[clipName];
  if (!action) return;

  action.reset();
  action.enabled = true;
  action.setEffectiveTimeScale(1);
  action.setEffectiveWeight(1);
  action.play();

  if (ent.currentAction && ent.currentAction !== action) {
    ent.currentAction.crossFadeTo(action, 0.3, false);
  }
  ent.currentAction = action;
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
  return new Promise((r) => requestAnimationFrame(() => r()));
}

function loadSingleModel(spec) {
  return new Promise((resolve) => {
    gltfLoader.load(
      spec.url,
      async (gltf) => {
        await yieldFrame();
        try {
          if (spec.kind === 'flora') {
            const groveGroup = new THREE.Group();
            const floraMixers = [];
            const clipNames = gltf.animations.map((c, idx) => (c.name && c.name.trim()) ? c.name.trim() : `Sway_${idx + 1}`);
            const firstClip = gltf.animations[0] || null;

            FLORA_PLACEMENTS.forEach((p, idx) => {
              const cloned = idx === 0 ? gltf.scene : SkeletonUtils.clone(gltf.scene);
              const plantWrapper = normalizeModelRoot(cloned, spec.targetHeight * p.scale, null);
              const y = getTerrainHeight(p.x, p.z);
              plantWrapper.position.set(p.x, y - 0.14, p.z);
              plantWrapper.rotation.y = p.rot;
              groveGroup.add(plantWrapper);

              const sh = createContactShadow(1.6 * p.scale);
              sh.position.set(p.x, y + 0.05, p.z);

              if (firstClip) {
                const m = new THREE.AnimationMixer(cloned);
                m.clipAction(firstClip).play();
                m.setTime(idx * 0.65);
                mixers.push(m);
                floraMixers.push(m);
              }
            });

            scene.add(groveGroup);
            entities[spec.id] = {
              spec,
              root: groveGroup,
              focusPos: new THREE.Vector3(spec.home.x, getTerrainHeight(spec.home.x, spec.home.z), spec.home.z),
              clipNames,
              currentClipName: clipNames[0] || '',
              roaming: false,
              loaded: true,
              playAllClips(name) {
                const idx = clipNames.indexOf(name);
                const clip = gltf.animations[idx >= 0 ? idx : 0];
                if (!clip) return;
                floraMixers.forEach((m) => {
                  m.stopAllAction();
                  m.clipAction(clip).play();
                });
                this.currentClipName = name;
              }
            };
          } else if (spec.kind === 'prop') {
            // Static or standalone prop models (Ancient Tree, Pink Tree, Jungle Tree, Rocks, Grass)
            const root = normalizeModelRoot(gltf.scene, spec.targetHeight, null);
            const groundY = getTerrainHeight(spec.home.x, spec.home.z);
            root.position.set(spec.home.x, groundY - 0.1, spec.home.z);
            scene.add(root);

            const clipNames = gltf.animations.map((c, idx) => (c.name && c.name.trim()) ? c.name.trim() : `Anim_${idx + 1}`);
            let mixer = null;
            const actions = {};
            if (gltf.animations.length > 0) {
              mixer = new THREE.AnimationMixer(gltf.scene);
              mixers.push(mixer);
              gltf.animations.forEach((clip, idx) => {
                const name = clipNames[idx];
                actions[name] = mixer.clipAction(clip);
              });
              const best = pickBestClip(clipNames, 'wind') || clipNames[0];
              if (best && actions[best]) actions[best].play();
            }

            entities[spec.id] = {
              spec,
              root,
              mixer,
              actions,
              clipNames,
              currentClipName: clipNames[0] || '',
              roaming: false,
              loaded: true
            };
          } else {
            // Characters & Flyers with multi-clones support (e.g. 6 Dinos, 5 Dragons, 3 Phoenixes, 3 Orcs)
            const count = 1 + (spec.clones || 0);
            const group = new THREE.Group();
            const characterInstances = [];
            const clipNames = [];
            let primaryMixer = null;
            let primaryActions = {};

            gltf.animations.forEach((clip, idx) => {
              const name = clip.name && clip.name.trim() ? clip.name.trim() : `Anim_${idx + 1}`;
              clipNames.push(name);
            });

            const randClones = seededRand(888 + spec.id.length);

            for (let c = 0; c < count; c++) {
              const clonedScene = c === 0 ? gltf.scene : SkeletonUtils.clone(gltf.scene);
              const root = normalizeModelRoot(clonedScene, spec.targetHeight, spec.landmarkStyle);

              let cx = spec.home.x;
              let cz = spec.home.z;
              if (c > 0) {
                const angle = (c / count) * Math.PI * 2 + randClones() * 0.8;
                const dist = 3.5 + randClones() * 6.0;
                cx += Math.cos(angle) * dist;
                cz += Math.sin(angle) * dist;
              }

              const groundY = getTerrainHeight(cx, cz);
              const initialY = spec.kind === 'flyer'
                ? spec.orbitAltitude + (randClones() - 0.5) * 3.0
                : spec.landmarkStyle === 'waterfall'
                ? WATER_LEVEL - 0.4
                : groundY - (spec.ySink || 0);

              root.position.set(cx, initialY, cz);
              if (spec.initialYaw) root.rotation.y = spec.initialYaw + (c * 0.7);
              group.add(root);

              let shadowMesh = null;
              if (spec.shadowRadius && spec.kind !== 'flyer') {
                shadowMesh = createContactShadow(spec.shadowRadius * 0.9);
                shadowMesh.position.set(cx, groundY + 0.06, cz);
                scene.add(shadowMesh);
              }

              const mixer = new THREE.AnimationMixer(clonedScene);
              mixers.push(mixer);
              const actions = {};
              gltf.animations.forEach((clip, idx) => {
                actions[clipNames[idx]] = mixer.clipAction(clip);
              });

              const best = pickBestClip(clipNames, spec.preferredClip);
              if (best && actions[best]) {
                const act = actions[best];
                act.reset();
                act.enabled = true;
                act.play();
                // Stagger clip timing across clones so they look completely organic and independent!
                act.time = randClones() * 2.5;
              }

              if (c === 0) {
                primaryMixer = mixer;
                primaryActions = actions;
              }
              characterInstances.push({ root, shadowMesh, mixer, actions });
            }

            scene.add(group);

            const ent = {
              spec,
              root: group,
              instances: characterInstances,
              mixer: primaryMixer,
              actions: primaryActions,
              clipNames,
              currentClipName: pickBestClip(clipNames, spec.preferredClip) || '',
              roaming: !!spec.defaultRoam,
              patrolPhase: spec.id === 'dragon' ? 0.4 : 1.5,
              loaded: true
            };
            entities[spec.id] = ent;

            if (spec.kind === 'landmark') {
              Object.values(primaryActions).forEach((a) => a.play());
            }
          }

          loadedCount++;
          if (splashMsg) splashMsg.textContent = `${spec.name} Ready (${loadedCount}/${MODEL_SPECS.length})`;
          if (loadedCount >= 1 && splash && !splash.classList.contains('hidden')) {
            splash.classList.add('hidden');
          }
          notifyProgress(loadedCount, MODEL_SPECS.length, spec.id, 'loaded', entities[spec.id].clipNames);
          resolve(true);
        } catch (err) {
          console.error('Model init error:', spec.id, err);
          notifyProgress(loadedCount, MODEL_SPECS.length, spec.id, 'error', []);
          resolve(false);
        }
      },
      undefined,
      (err) => {
        console.warn('Model fetch error:', spec.id, err);
        notifyProgress(loadedCount, MODEL_SPECS.length, spec.id, 'error', []);
        resolve(false);
      }
    );
  });
}

async function loadAllModelsSmoothly() {
  await loadSingleModel(MODEL_SPECS[0]);
  const queue = MODEL_SPECS.slice(1);
  for (let i = 0; i < queue.length; i += 2) {
    const batch = queue.slice(i, i + 2);
    await Promise.all(batch.map((s) => loadSingleModel(s)));
    await yieldFrame();
  }
}

/* ==========================================================================
   ENTITY MOVEMENT & CLONE FLIGHT / PATROL
   ========================================================================== */
const tmpTargetPos = new THREE.Vector3();
const tmpDelta = new THREE.Vector3();
const tmpCamForward = new THREE.Vector3();
const tmpCamRight = new THREE.Vector3();

function updateEntities(dt, elapsed) {
  const effDt = globalPaused ? 0 : dt * globalSpeed;

  Object.values(entities).forEach((ent) => {
    if (!ent.loaded) return;
    const spec = ent.spec;

    if (spec.kind === 'flyer') {
      if (ent.roaming && ent.instances) {
        ent.patrolPhase += effDt * spec.orbitSpeed;
        const baseT = ent.patrolPhase;
        const isPhoenix = spec.id === 'phoenix';

        ent.instances.forEach((inst, idx) => {
          const t = baseT + (idx * (Math.PI * 2 / ent.instances.length));
          const nx = spec.orbitCenter.x + Math.cos(t) * (spec.orbitRadiusX + idx * 1.5);
          const nz = isPhoenix
            ? spec.orbitCenter.z + Math.sin(t * 2.0) * (spec.orbitRadiusZ * 0.65)
            : spec.orbitCenter.z + Math.sin(t + idx) * spec.orbitRadiusZ;
          const ny = spec.orbitAltitude + Math.sin(t * 1.8 + idx) * 2.2;

          const prevX = inst.root.position.x;
          const prevZ = inst.root.position.z;
          inst.root.position.set(nx, ny, nz);
          const vx = nx - prevX;
          const vz = nz - prevZ;
          if (Math.hypot(vx, vz) > 0.0005) {
            inst.root.rotation.y = lerpAngle(inst.root.rotation.y, Math.atan2(vx, vz), Math.min(1, dt * 5.0));
          }
        });
      }
    } else if (spec.kind === 'character') {
      const isJoy = focusedId === spec.id && Math.hypot(joystick.dx, joystick.dy) > 0.08;

      if (isJoy && ent.instances) {
        // Control primary instance with joystick, while other clones patrol around it
        const leader = ent.instances[0];
        camera.getWorldDirection(tmpCamForward);
        tmpCamForward.y = 0;
        tmpCamForward.normalize();
        tmpCamRight.crossVectors(tmpCamForward, THREE.Object3D.DEFAULT_UP).normalize();

        const moveX = tmpCamRight.x * joystick.dx + tmpCamForward.x * (-joystick.dy);
        const moveZ = tmpCamRight.z * joystick.dx + tmpCamForward.z * (-joystick.dy);
        const mag = Math.min(1, Math.hypot(joystick.dx, joystick.dy));
        const speed = (mag > 0.72 ? spec.runSpeed : spec.walkSpeed) * effDt;

        let nx = leader.root.position.x + moveX * speed;
        let nz = leader.root.position.z + moveZ * speed;
        const dist = Math.hypot(nx, nz);
        if (dist > 58.0) {
          nx = (nx / dist) * 58.0;
          nz = (nz / dist) * 58.0;
        }
        const ny = Math.max(WATER_LEVEL - 0.05, getTerrainHeight(nx, nz));
        leader.root.position.set(nx, ny, nz);
        leader.root.rotation.y = lerpAngle(leader.root.rotation.y, Math.atan2(moveX, moveZ), Math.min(1, dt * 9.0));
        if (leader.shadowMesh) {
          leader.shadowMesh.position.set(nx, ny + 0.06, nz);
        }

        const desired = mag > 0.75
          ? findClipByKeyword(ent.clipNames, ['run', 'sprint', 'walk'])
          : findClipByKeyword(ent.clipNames, ['walk', 'move', 'run']);
        if (desired && ent.currentClipName !== desired) {
          playEntityClip(spec.id, desired);
        }
      } else if (ent.roaming && ent.instances) {
        ent.patrolPhase += effDt * spec.patrolSpeed;
        const baseT = ent.patrolPhase;

        ent.instances.forEach((inst, idx) => {
          const t = baseT + (idx * (Math.PI * 2 / ent.instances.length));
          const nx = spec.patrolCenter.x + Math.cos(t) * (spec.patrolRadiusX + (idx % 2) * 2.0);
          const nz = spec.patrolCenter.z + Math.sin(t + idx * 0.7) * (spec.patrolRadiusZ + (idx % 2) * 2.0);
          const ny = Math.max(WATER_LEVEL - 0.05, getTerrainHeight(nx, nz));

          const vx = nx - inst.root.position.x;
          const vz = nz - inst.root.position.z;
          inst.root.position.set(nx, ny, nz);
          if (Math.hypot(vx, vz) > 0.0005) {
            inst.root.rotation.y = lerpAngle(inst.root.rotation.y, Math.atan2(vx, vz), Math.min(1, dt * 5.0));
          }
          if (inst.shadowMesh) {
            inst.shadowMesh.position.set(nx, ny + 0.06, nz);
          }
        });
      }
    }
  });
}

function findClipByKeyword(clipNames, keywords) {
  for (const kw of keywords) {
    const found = clipNames.find((n) => n.toLowerCase().includes(kw));
    if (found) return found;
  }
  return null;
}

function lerpAngle(a, b, t) {
  let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return a + diff * t;
}

/* ==========================================================================
   CAMERA & FOCUS
   ========================================================================== */
function getEntityFocusTarget(id) {
  if (id === 'overview') {
    return {
      target: new THREE.Vector3(-2.0, 5.0, -6.0),
      camPos: new THREE.Vector3(2.0, 15.0, 38.0)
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
  const primaryRoot = ent.instances && ent.instances.length ? ent.instances[0].root : ent.root;
  const target = primaryRoot.position.clone().add(new THREE.Vector3(0, ent.spec.targetYOffset || 2.5, 0));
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

    const glideSpeed = 26.0 * dt;
    const dx = (tmpCamRight.x * joystick.dx + tmpCamForward.x * (-joystick.dy)) * glideSpeed;
    const dz = (tmpCamRight.z * joystick.dx + tmpCamForward.z * (-joystick.dy)) * glideSpeed;

    const nextTargetX = THREE.MathUtils.clamp(controls.target.x + dx, -64.0, 64.0);
    const nextTargetZ = THREE.MathUtils.clamp(controls.target.z + dz, -64.0, 64.0);
    const actualDx = nextTargetX - controls.target.x;
    const actualDz = nextTargetZ - controls.target.z;

    controls.target.x = nextTargetX;
    controls.target.z = nextTargetZ;
    camera.position.x += actualDx;
    camera.position.z += actualDz;

    const groundUnderTarget = Math.max(WATER_LEVEL, getTerrainHeight(controls.target.x, controls.target.z));
    const desiredTargetY = groundUnderTarget + 3.4;
    const dy = (desiredTargetY - controls.target.y) * Math.min(1, dt * 4.5);
    controls.target.y += dy;
    camera.position.y += dy;
  } else if (autoTour) {
    tourTime += dt * 0.15;
    const radius = 48.0 + Math.sin(tourTime * 0.7) * 6.0;
    const cx = Math.sin(tourTime) * radius;
    const cz = Math.cos(tourTime) * radius;
    const cy = 18.5 + Math.sin(tourTime * 1.2) * 4.5;
    camera.position.lerp(new THREE.Vector3(cx, cy, cz), Math.min(1, dt * 2.0));
    controls.target.lerp(new THREE.Vector3(-2.0, 5.5, -6.0), Math.min(1, dt * 2.0));
  } else if (cameraTransition) {
    cameraTransition.t += dt * 1.5;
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
    const primaryRoot = ent.instances && ent.instances.length ? ent.instances[0].root : ent.root;
    if (ent.spec.kind === 'character' || ent.spec.kind === 'flyer') {
      tmpTargetPos.copy(primaryRoot.position);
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
    screenShake = Math.max(0, screenShake - dt * 1.2);
  }

  controls.update();

  const camGround = Math.max(WATER_LEVEL, getTerrainHeight(camera.position.x, camera.position.z));
  if (camera.position.y < camGround + 2.2) {
    camera.position.y = camGround + 2.2;
  }
}

/* ==========================================================================
   AUDIO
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
  rmG.gain.value = 0.3;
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
      playEntityClip(entityId, clipName);
    }
  },
  setEntityRoaming(entityId, roaming) {
    const ent = entities[entityId];
    if (!ent) return;
    ent.roaming = !!roaming;
    if (ent.roaming && ent.spec.kind === 'character') {
      const walk = findClipByKeyword(ent.clipNames, ['walk', 'run']);
      if (walk) playEntityClip(entityId, walk);
    }
    notifyFocus(entityId, ent.currentClipName, ent.roaming);
  },
  setPaused(p) {
    globalPaused = !!p;
    mixers.forEach((m) => { m.timeScale = globalPaused ? 0 : globalSpeed; });
  },
  setSpeed(s) {
    globalSpeed = Math.max(0.25, Math.min(2.5, Number(s) || 1.0));
    if (!globalPaused) mixers.forEach((m) => { m.timeScale = globalSpeed; });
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
      playEntityClip(targetId, roarClip);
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
        if (idle && ent.currentClipName !== idle) playEntityClip(focusedId, idle);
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
   BOOT & MAIN LOOP
   ========================================================================== */
buildTerrain();
buildWaterLagoon();
buildLandmarkFoundations();
buildPrehistoricForest();
buildInstancedJungleFerns();
buildInstancedBoulders();
setAtmosphere('sunset');

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (!w || !h) return;
  applyQualitySettings();
  camera.aspect = w / h;
  camera.fov = w < h ? 52 : 44;
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', onResize);
onResize();

const clock = new THREE.Clock();
let renderActive = true;

function animate() {
  requestAnimationFrame(animate);
  if (!renderActive) return;

  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  waterUniforms.uTime.value = elapsed;
  lavaRimLight.intensity = 0.65 + Math.sin(elapsed * 5.2) * 0.25;

  if (!globalPaused) {
    for (let i = 0; i < mixers.length; i++) mixers[i].update(dt);
  }

  updateEntities(dt, elapsed);
  updateParticles(dt);
  updateCamera(dt);
  renderer.render(scene, camera);
}

animate();
notifyReady();
loadAllModelsSmoothly();
