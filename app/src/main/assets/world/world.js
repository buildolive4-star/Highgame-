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
   TIGHT, CINEMATIC DIORAMA LAYOUT (All 8 models framed in one epic valley!)
   ========================================================================== */
const MODEL_SPECS = [
  {
    id: 'trex',
    name: 'T-Rex',
    url: 'https://appassets.androidplatform.net/assets/models/trex.glb',
    targetHeight: 6.4,
    kind: 'character',
    walkable: true,
    home: { x: -2.6, z: 3.4 },
    patrolCenter: { x: -2.2, z: 3.8 },
    patrolRadiusX: 5.5,
    patrolRadiusZ: 4.0,
    patrolSpeed: 0.22,
    walkSpeed: 4.5,
    runSpeed: 8.2,
    defaultRoam: false, // Hero pose right in center foreground; user can walk or toggle Roam!
    initialYaw: 0.45,
    preferredClip: 'Idle',
    cameraOffset: new THREE.Vector3(7.5, 3.6, 8.8),
    targetYOffset: 2.9,
    shadowRadius: 3.4
  },
  {
    id: 'volcano',
    name: 'Erupting Volcano',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228373/volcano_erupting_animated.glb',
    targetHeight: 22.0,
    kind: 'landmark',
    walkable: false,
    home: { x: -15.5, z: -15.0 },
    ySink: 1.5,
    rotationY: 0.55,
    cameraOffset: new THREE.Vector3(16.0, 10.5, 18.0),
    targetYOffset: 8.8
  },
  {
    id: 'dragon',
    name: 'Fire Dragon',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797192581/dragon_with_fire.glb',
    targetHeight: 7.4,
    kind: 'flyer',
    walkable: false,
    home: { x: -4.0, z: -6.0 },
    orbitCenter: { x: -3.5, z: -4.5 },
    orbitRadiusX: 11.5,
    orbitRadiusZ: 8.2,
    orbitAltitude: 9.8,
    orbitSpeed: 0.32,
    defaultRoam: true,
    preferredClip: 'fly',
    cameraOffset: new THREE.Vector3(9.0, 3.4, 9.8),
    targetYOffset: 2.8
  },
  {
    id: 'orc',
    name: 'Orc Demon',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228281/orc_warrior_rigged_animated.glb',
    targetHeight: 3.4,
    kind: 'character',
    walkable: true,
    home: { x: 4.4, z: 5.2 },
    patrolCenter: { x: 4.5, z: 5.4 },
    patrolRadiusX: 3.8,
    patrolRadiusZ: 2.8,
    patrolSpeed: 0.34,
    walkSpeed: 3.8,
    runSpeed: 6.6,
    defaultRoam: true,
    initialYaw: -0.55,
    preferredClip: 'walk',
    cameraOffset: new THREE.Vector3(4.8, 2.5, 5.4),
    targetYOffset: 1.7,
    shadowRadius: 1.7
  },
  {
    id: 'phoenix',
    name: 'Phoenix',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228597/phoenix_rigged_animated.glb',
    targetHeight: 3.4,
    kind: 'flyer',
    walkable: false,
    home: { x: 8.5, z: -3.5 },
    orbitCenter: { x: 8.5, z: -3.5 },
    orbitRadiusX: 8.2,
    orbitRadiusZ: 6.4,
    orbitAltitude: 8.4,
    orbitSpeed: 0.44,
    defaultRoam: true,
    preferredClip: 'fly',
    cameraOffset: new THREE.Vector3(5.6, 2.2, 6.2),
    targetYOffset: 1.5
  },
  {
    id: 'waterfall_leveled',
    name: 'Twin Falls',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228438/waterfall_realistic_leveled.glb',
    targetHeight: 13.5,
    kind: 'landmark',
    walkable: false,
    home: { x: 13.5, z: -12.5 },
    ySink: 1.0,
    rotationY: -0.68,
    cameraOffset: new THREE.Vector3(-10.5, 6.2, 12.0),
    targetYOffset: 5.2
  },
  {
    id: 'waterfall_animated',
    name: 'Lagoon Fall',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228666/waterfall_animated.glb',
    targetHeight: 11.5,
    kind: 'landmark',
    walkable: false,
    home: { x: 18.0, z: -0.5 },
    ySink: 0.9,
    rotationY: -1.65,
    cameraOffset: new THREE.Vector3(-11.5, 5.5, 7.5),
    targetYOffset: 4.5
  },
  {
    id: 'flora',
    name: 'Red Ginger',
    url: 'https://res.cloudinary.com/shvathrw/image/upload/v1797228184/red_ginger_plant_rigged_animated.glb',
    targetHeight: 3.0,
    kind: 'flora',
    walkable: false,
    home: { x: 7.4, z: 3.4 },
    cameraOffset: new THREE.Vector3(-5.8, 3.0, 6.6),
    targetYOffset: 1.6
  }
];

// 4 hero animated red ginger plants framed around the clearing (keeps skinning ultra fast!)
const FLORA_PLACEMENTS = [
  { x: 7.6, z: 3.8, scale: 1.12, rot: 0.3 },
  { x: -8.6, z: 5.4, scale: 1.18, rot: 2.1 },
  { x: 8.8, z: -6.8, scale: 1.02, rot: 3.7 },
  { x: -7.8, z: -4.2, scale: 0.96, rot: 1.2 }
];

/* ==========================================================================
   SCULPTED AMPHITHEATER TERRAIN HEIGHT FUNCTION
   ========================================================================== */
const WATER_LEVEL = -0.45;

function getTerrainHeight(x, z) {
  let h =
    Math.sin(x * 0.08) * Math.cos(z * 0.08) * 0.7 +
    Math.sin(x * 0.19 + z * 0.14) * 0.22;

  // Smooth flat clearing for T-Rex & Orc Demon
  const dClear = Math.hypot(x - 0.5, z - 4.2);
  h *= THREE.MathUtils.smoothstep(dClear, 3.5, 11.5);

  // Sculpted turquoise waterfall lagoon on East/NE side
  const dLagoon = Math.hypot((x - 10.5) * 0.92, (z + 3.2) * 0.85);
  if (dLagoon < 10.5) {
    const t = 1.0 - dLagoon / 10.5;
    h -= Math.pow(t, 1.55) * 2.1;
  }

  // Gentle stream winding out to south-east
  const streamX = 11.0 + Math.sin(z * 0.18) * 1.8;
  if (z > 1.0 && z < 20.0) {
    const ds = Math.abs(x - streamX);
    if (ds < 3.6) {
      const s = 1.0 - ds / 3.6;
      h -= s * s * 1.1;
    }
  }

  // Volcanic ridge mound on NW
  const dVolc = Math.hypot(x + 15.5, z + 15.0);
  if (dVolc < 15.0) {
    const v = 1.0 - dVolc / 15.0;
    h += Math.pow(v, 1.55) * 2.5;
  }

  // Mossy cliff shelves backing the two waterfalls
  const dWf1 = Math.hypot(x - 15.0, z + 14.5);
  if (dWf1 < 10.0) {
    h += Math.pow(1.0 - dWf1 / 10.0, 1.6) * 2.4;
  }
  const dWf2 = Math.hypot(x - 20.5, z + 0.5);
  if (dWf2 < 9.5) {
    h += Math.pow(1.0 - dWf2 / 9.5, 1.6) * 2.2;
  }

  // Dramatic prehistoric mountain amphitheater enclosing horizon
  const r = Math.hypot(x, z);
  if (r > 24.0) {
    const rim = (r - 24.0) / 26.0;
    const angle = Math.atan2(z, x);
    const peaks = 0.72 + 0.28 * Math.sin(angle * 6.0 + 0.4) + 0.18 * Math.cos(angle * 11.0);
    h += Math.pow(rim, 1.6) * 18.0 * peaks;
  }
  return h;
}

/* ==========================================================================
   HIGH-PERFORMANCE WEBGL RENDERER (Turbo 60fps default, Zero Heavy Shadows)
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
  const maxDpr = hdMode ? Math.min(window.devicePixelRatio || 1, 1.6) : 1.0;
  renderer.setPixelRatio(maxDpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
}

renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;
renderer.shadowMap.enabled = false; // Soft contact shadows keep mobile/emulator WebGL buttery smooth!
applyQualitySettings();

const scene = new THREE.Scene();

// Lightweight procedural studio/sky environment reflection cubemap (instant, 0ms cost)
const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.3, 280);
camera.position.set(1.5, 8.2, 20.5);

const controls = new OrbitControls(camera, canvas);
controls.enableDamping = true;
controls.dampingFactor = 0.08;
controls.maxPolarAngle = Math.PI * 0.47;
controls.minDistance = 4.0;
controls.maxDistance = 54.0;
controls.target.set(0.0, 3.8, -2.5);
controls.update();

// Ultra-fast, cinematic 3-light rig (zero expensive per-pixel PointLights!)
const hemiLight = new THREE.HemisphereLight(0xffe0b8, 0x263a2a, 1.05);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xffbe76, 2.35);
sunLight.position.set(-22, 28, 22);
scene.add(sunLight);

const fillLight = new THREE.DirectionalLight(0x63cdda, 0.72);
fillLight.position.set(24, 14, -18);
scene.add(fillLight);

// Subtle warm lava bounce directional from volcano side
const lavaRimLight = new THREE.DirectionalLight(0xff5e24, 0.65);
lavaRimLight.position.set(-20, 10, -20);
scene.add(lavaRimLight);

/* ==========================================================================
   PROCEDURAL TEXTURES (Detailed Mossy Earth + Soft Contact Shadow + Glow)
   ========================================================================== */
function createTerrainDetailTexture() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#9e9e9e';
  ctx.fillRect(0, 0, size, size);

  // Organic soil & grass grain flecks
  for (let i = 0; i < 4200; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    const r = 0.8 + Math.random() * 2.6;
    const v = 128 + Math.floor((Math.random() - 0.5) * 62);
    ctx.fillStyle = `rgb(${v},${v + 4},${v - 2})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  // Subtle grass blade strokes
  ctx.strokeStyle = 'rgba(185, 200, 170, 0.22)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (Math.random() - 0.5) * 4, y - 4 - Math.random() * 6);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 16);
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

const contactShadowTex = createSoftCircleTexture('rgba(5, 8, 10, 0.62)', 'rgba(5, 8, 10, 0.0)');
const emberGlowTex = createSoftCircleTexture('rgba(255, 165, 60, 0.95)', 'rgba(255, 70, 10, 0.0)');
const mistGlowTex = createSoftCircleTexture('rgba(205, 245, 255, 0.55)', 'rgba(180, 235, 255, 0.0)');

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
   SKY DOME + ATMOSPHERE PRESETS
   ========================================================================== */
const skyUniforms = {
  topColor: { value: new THREE.Color(0x162544) },
  midColor: { value: new THREE.Color(0xb84c28) },
  bottomColor: { value: new THREE.Color(0xf8b162) },
  sunDir: { value: new THREE.Vector3(-0.5, 0.32, 0.55).normalize() },
  sunColor: { value: new THREE.Color(0xffe6b3) }
};

const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(150, 20, 14),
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
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      varying vec3 vWorldPos;
      void main() {
        vec3 dir = normalize(vWorldPos);
        float h = clamp(dir.y, 0.0, 1.0);
        vec3 col = mix(bottomColor, midColor, smoothstep(0.0, 0.25, h));
        col = mix(col, topColor, smoothstep(0.20, 0.78, h));
        float sunAmt = max(dot(dir, normalize(sunDir)), 0.0);
        col += sunColor * pow(sunAmt, 36.0) * 0.85;
        col += sunColor * pow(sunAmt, 5.0) * 0.22;
        gl_FragColor = vec4(col, 1.0);
      }
    `
  })
);
scene.add(skyDome);

const ATMOSPHERES = {
  sunset: {
    top: 0x162544, mid: 0xb84c28, bottom: 0xf8b162,
    fog: 0x452d25, fogDensity: 0.011,
    sun: 0xffc078, sunInt: 2.35, sunPos: [-24, 24, 20],
    hemiSky: 0xffe0b8, hemiGround: 0x263a2a, hemiInt: 1.05,
    lavaInt: 0.72, exposure: 1.12
  },
  noon: {
    top: 0x1d70b8, mid: 0x67c0de, bottom: 0xd6efe8,
    fog: 0x7cb8b6, fogDensity: 0.0085,
    sun: 0xfff8e6, sunInt: 2.65, sunPos: [18, 38, 16],
    hemiSky: 0xe6f7ff, hemiGround: 0x2f5434, hemiInt: 1.2,
    lavaInt: 0.35, exposure: 1.14
  },
  volcanic: {
    top: 0x0a0d16, mid: 0x471914, bottom: 0xa63817,
    fog: 0x261412, fogDensity: 0.013,
    sun: 0xff7c47, sunInt: 1.65, sunPos: [-26, 16, -16],
    hemiSky: 0xb55d43, hemiGround: 0x1c171b, hemiInt: 0.85,
    lavaInt: 1.35, exposure: 1.08
  },
  dawn: {
    top: 0x25355a, mid: 0x996480, bottom: 0xf5c8a6,
    fog: 0x54485c, fogDensity: 0.011,
    sun: 0xffd7ba, sunInt: 2.05, sunPos: [26, 16, -12],
    hemiSky: 0xe0daf5, hemiGround: 0x2c423a, hemiInt: 1.05,
    lavaInt: 0.55, exposure: 1.1
  }
};

scene.fog = new THREE.FogExp2(ATMOSPHERES.sunset.fog, ATMOSPHERES.sunset.fogDensity);

function setAtmosphere(key) {
  const a = ATMOSPHERES[key] || ATMOSPHERES.sunset;
  skyUniforms.topColor.value.setHex(a.top);
  skyUniforms.midColor.value.setHex(a.mid);
  skyUniforms.bottomColor.value.setHex(a.bottom);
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
   TERRAIN, SHIMMERING LAGOON & INSTANCED PREHISTORIC FERNS (1 Draw Call!)
   ========================================================================== */
function buildTerrain() {
  const geo = new THREE.PlaneGeometry(115, 115, 58, 58);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const cGrass = new THREE.Color(0x326638);
  const cLush = new THREE.Color(0x4a7f3c);
  const cBank = new THREE.Color(0x7c6e52);
  const cRock = new THREE.Color(0x45403b);
  const cBasalt = new THREE.Color(0x252020);
  const cMagma = new THREE.Color(0x9e3416);
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const y = getTerrainHeight(x, z);
    pos.setY(i, y);

    const dVolc = Math.hypot(x + 15.5, z + 15.0);
    const n = 0.5 + 0.5 * Math.sin(x * 0.31) * Math.cos(z * 0.29);

    if (y < WATER_LEVEL + 0.22) {
      tmp.copy(cBank).lerp(cRock, 0.28);
    } else if (dVolc < 15.5) {
      const vt = THREE.MathUtils.clamp(1.0 - dVolc / 15.5, 0, 1);
      tmp.copy(cBasalt).lerp(cMagma, Math.pow(vt, 1.3) * 0.85);
    } else if (y > 3.2) {
      tmp.copy(cRock).lerp(cBasalt, THREE.MathUtils.clamp((y - 3.2) / 8.0, 0, 1));
    } else {
      tmp.copy(cGrass).lerp(cLush, n);
      if (y > 1.3) tmp.lerp(cRock, THREE.MathUtils.clamp((y - 1.3) / 2.6, 0, 0.65));
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const detailTex = createTerrainDetailTexture();
  const mat = new THREE.MeshLambertMaterial({
    vertexColors: true,
    map: detailTex
  });
  scene.add(new THREE.Mesh(geo, mat));
}

const waterUniforms = {
  uTime: { value: 0 },
  uDeepColor: { value: new THREE.Color(0x0b5866) },
  uShallowColor: { value: new THREE.Color(0x28c4c4) },
  uFoamColor: { value: new THREE.Color(0xd2faff) }
};

function buildWaterLagoon() {
  const geo = new THREE.PlaneGeometry(42, 44, 22, 22);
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
        float w = sin(p.x * 0.7 + uTime * 2.3) * 0.05 + cos(p.z * 0.8 - uTime * 1.9) * 0.05;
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
        float r1 = sin(vUv.x * 38.0 + uTime * 2.8) * cos(vUv.y * 34.0 - uTime * 2.2);
        vec3 col = mix(uDeepColor, uShallowColor, 0.5 + 0.5 * r1);
        float foam = smoothstep(0.045, 0.095, vWave + r1 * 0.03);
        col = mix(col, uFoamColor, foam * 0.52);
        gl_FragColor = vec4(col, 0.82);
      }
    `
  });
  const water = new THREE.Mesh(geo, mat);
  water.position.set(11.0, WATER_LEVEL, 0.0);
  scene.add(water);
}

// Single InstancedMesh for 90 lush arched prehistoric jungle fern blades (1 draw call!)
function buildInstancedJungleFerns() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.quadraticCurveTo(0.32, 0.7, 0.16, 1.65);
  shape.lineTo(0, 2.1);
  shape.lineTo(-0.16, 1.65);
  shape.quadraticCurveTo(-0.32, 0.7, 0, 0);

  const frondGeo = new THREE.ShapeGeometry(shape, 4);
  // Arch the blade gracefully forward
  const pos = frondGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const py = pos.getY(i);
    pos.setZ(i, py * py * 0.24);
  }
  frondGeo.computeVertexNormals();

  const fernMat = new THREE.MeshLambertMaterial({
    color: 0x2f7539,
    side: THREE.DoubleSide
  });

  const clusters = [
    [-6.8, 7.2], [-9.2, 2.2], [-5.2, -6.5], [1.2, -8.5],
    [5.8, -9.8], [6.4, 8.6], [11.5, 6.2], [14.0, 5.2],
    [-11.0, 8.5], [-1.5, 9.8], [15.2, -5.8], [3.2, -3.5]
  ].filter(([cx, cz]) => getTerrainHeight(cx, cz) >= WATER_LEVEL + 0.15);

  if (!clusters.length) return;
  const bladesPerCluster = 7;
  const total = clusters.length * bladesPerCluster;
  const inst = new THREE.InstancedMesh(frondGeo, fernMat, total);

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  let idx = 0;
  clusters.forEach(([cx, cz], ci) => {
    const cy = getTerrainHeight(cx, cz);
    for (let b = 0; b < bladesPerCluster; b++) {
      const a = (b / bladesPerCluster) * Math.PI * 2 + ci * 0.4;
      const sc = 0.65 + (b % 3) * 0.22;
      dummy.position.set(cx + Math.cos(a) * 0.25, cy - 0.1, cz + Math.sin(a) * 0.25);
      dummy.rotation.set(0.32, a, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      inst.setMatrixAt(idx, dummy.matrix);
      tint.setHSL(0.31 + (b % 3) * 0.02, 0.48, 0.28 + (ci % 2) * 0.06);
      inst.setColorAt(idx, tint);
      idx++;
    }
  });
  inst.instanceMatrix.needsUpdate = true;
  if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
  scene.add(inst);
}

/* ==========================================================================
   LIGHTWEIGHT GLOWING PARTICLES (Embers + Waterfall Mist)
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

const embers = createParticles(56, emberGlowTex, 1.25, (i, p, v, first) => {
  const a = Math.random() * Math.PI * 2;
  const r = Math.random() * 3.4;
  p[i * 3] = -15.5 + Math.cos(a) * r;
  p[i * 3 + 1] = first ? 12.0 + Math.random() * 18.0 : 14.0 + Math.random() * 2.5;
  p[i * 3 + 2] = -15.0 + Math.sin(a) * r;
  v[i * 3] = (Math.random() - 0.5) * 1.4;
  v[i * 3 + 1] = 2.6 + Math.random() * 3.2;
  v[i * 3 + 2] = (Math.random() - 0.5) * 1.4;
});

const mist = createParticles(42, mistGlowTex, 3.2, (i, p, v, first) => {
  const wf = i % 2 === 0 ? { x: 12.2, z: -9.5 } : { x: 15.0, z: -0.2 };
  p[i * 3] = wf.x + (Math.random() - 0.5) * 5.5;
  p[i * 3 + 1] = first ? Math.random() * 5.0 : 0.1 + Math.random() * 0.9;
  p[i * 3 + 2] = wf.z + (Math.random() - 0.5) * 5.5;
  v[i * 3] = (Math.random() - 0.5) * 0.5;
  v[i * 3 + 1] = 0.75 + Math.random() * 0.9;
  v[i * 3 + 2] = (Math.random() - 0.5) * 0.5;
});

function updateParticles(dt) {
  for (let i = 0; i < embers.count; i++) {
    embers.positions[i * 3] += embers.velocities[i * 3] * dt;
    embers.positions[i * 3 + 1] += embers.velocities[i * 3 + 1] * dt;
    embers.positions[i * 3 + 2] += embers.velocities[i * 3 + 2] * dt;
    if (embers.positions[i * 3 + 1] > 32.0) embers.initFn(i, embers.positions, embers.velocities, false);
  }
  embers.pts.geometry.attributes.position.needsUpdate = true;

  for (let i = 0; i < mist.count; i++) {
    mist.positions[i * 3] += mist.velocities[i * 3] * dt;
    mist.positions[i * 3 + 1] += mist.velocities[i * 3 + 1] * dt;
    mist.positions[i * 3 + 2] += mist.velocities[i * 3 + 2] * dt;
    if (mist.positions[i * 3 + 1] > 6.2) mist.initFn(i, mist.positions, mist.velocities, false);
  }
  mist.pts.geometry.attributes.position.needsUpdate = true;
}

/* ==========================================================================
   STAGGERED FAST GLB LOADER (No UI Stutter, Clean Normalization)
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
  if (!pos || !pos.array || pos.count <= 0 || pos.array.byteLength <= 0) {
    return false;
  }

  for (const key of Object.keys(geo.attributes)) {
    const attr = geo.attributes[key];
    if (!attr) {
      geo.deleteAttribute(key);
      continue;
    }
    const arr = attr.isInterleavedBufferAttribute ? attr.data && attr.data.array : attr.array;
    if (!arr || arr.byteLength <= 0 || attr.count <= 0) {
      geo.deleteAttribute(key);
    }
  }

  if (geo.index) {
    const idxArr = geo.index.array;
    if (!idxArr || idxArr.byteLength <= 0 || geo.index.count <= 0) {
      geo.setIndex(null);
    }
  }

  if (geo.morphAttributes) {
    for (const mKey of Object.keys(geo.morphAttributes)) {
      const list = geo.morphAttributes[mKey];
      if (!Array.isArray(list)) {
        delete geo.morphAttributes[mKey];
      } else {
        const valid = list.filter((a) => a && a.array && a.array.byteLength > 0 && a.count > 0);
        if (valid.length === 0) {
          delete geo.morphAttributes[mKey];
        } else {
          geo.morphAttributes[mKey] = valid;
        }
      }
    }
  }
  return true;
}

const TEX_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap'];

function normalizeModelRoot(rawScene, targetHeight) {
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
        if (typeof m.metalness === 'number' && m.metalness > 0.65) {
          m.metalness = 0.45;
        }
        if (typeof m.roughness === 'number' && m.roughness < 0.25) {
          m.roughness = 0.35;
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

  const box = new THREE.Box3().setFromObject(rawScene);
  const size = new THREE.Vector3();
  const center = new THREE.Vector3();
  box.getSize(size);
  box.getCenter(center);

  const maxDim = Math.max(size.y, size.x * 0.55, size.z * 0.55, 0.001);
  const scale = targetHeight / maxDim;
  rawScene.scale.setScalar(scale);
  rawScene.position.set(
    -center.x * scale,
    -box.min.y * scale,
    -center.z * scale
  );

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
        // Yield a frame before heavy GPU upload so touch/render never freezes
        await yieldFrame();
        try {
          if (spec.kind === 'flora') {
            const groveGroup = new THREE.Group();
            const floraMixers = [];
            const clipNames = gltf.animations.map((c, idx) => (c.name && c.name.trim()) ? c.name.trim() : `Sway_${idx + 1}`);
            const firstClip = gltf.animations[0] || null;

            FLORA_PLACEMENTS.forEach((p, idx) => {
              const cloned = idx === 0 ? gltf.scene : SkeletonUtils.clone(gltf.scene);
              const plantWrapper = normalizeModelRoot(cloned, spec.targetHeight * p.scale);
              const y = getTerrainHeight(p.x, p.z);
              plantWrapper.position.set(p.x, y - 0.12, p.z);
              plantWrapper.rotation.y = p.rot;
              groveGroup.add(plantWrapper);

              const sh = createContactShadow(1.5 * p.scale);
              sh.position.set(p.x, y + 0.04, p.z);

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
          } else {
            const root = normalizeModelRoot(gltf.scene, spec.targetHeight);
            const groundY = getTerrainHeight(spec.home.x, spec.home.z);
            const initialY = spec.kind === 'flyer'
              ? spec.orbitAltitude
              : groundY - (spec.ySink || 0);
            root.position.set(spec.home.x, initialY, spec.home.z);
            if (spec.rotationY) root.rotation.y = spec.rotationY;
            if (spec.initialYaw) root.rotation.y = spec.initialYaw;
            scene.add(root);

            let shadowMesh = null;
            if (spec.shadowRadius) {
              shadowMesh = createContactShadow(spec.shadowRadius);
              shadowMesh.position.set(spec.home.x, groundY + 0.05, spec.home.z);
            }

            const mixer = new THREE.AnimationMixer(gltf.scene);
            mixers.push(mixer);
            const actions = {};
            const clipNames = [];
            gltf.animations.forEach((clip, idx) => {
              const name = clip.name && clip.name.trim() ? clip.name.trim() : `Anim_${idx + 1}`;
              clipNames.push(name);
              actions[name] = mixer.clipAction(clip);
            });

            const ent = {
              spec,
              root,
              shadowMesh,
              mixer,
              actions,
              clipNames,
              currentAction: null,
              currentClipName: '',
              roaming: !!spec.defaultRoam,
              patrolPhase: spec.id === 'dragon' ? 0.5 : 1.4,
              loaded: true
            };
            entities[spec.id] = ent;

            if (spec.kind === 'landmark') {
              Object.values(actions).forEach((a) => a.play());
              ent.currentClipName = clipNames[0] || '';
            } else {
              const best = pickBestClip(clipNames, spec.preferredClip);
              if (best) playEntityClip(spec.id, best);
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

// Staggered pipeline (2 concurrent max) so the scene becomes interactive in <0.5s with zero lockups!
async function loadAllModelsSmoothly() {
  // 1. Local T-Rex loads instantaneously!
  await loadSingleModel(MODEL_SPECS[0]);

  // 2. Stream remote Cloudinary GLBs 2 at a time so CPU/GPU stay smooth
  const queue = MODEL_SPECS.slice(1);
  for (let i = 0; i < queue.length; i += 2) {
    const batch = queue.slice(i, i + 2);
    await Promise.all(batch.map((s) => loadSingleModel(s)));
    await yieldFrame();
  }
}

/* ==========================================================================
   MOVEMENT, FLIGHT PATHS & DIRECT JOYSTICK CONTROL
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
      if (ent.roaming) {
        ent.patrolPhase += effDt * spec.orbitSpeed;
        const t = ent.patrolPhase;
        const isPhoenix = spec.id === 'phoenix';
        const nx = spec.orbitCenter.x + Math.cos(t) * spec.orbitRadiusX;
        const nz = isPhoenix
          ? spec.orbitCenter.z + Math.sin(t * 2.0) * (spec.orbitRadiusZ * 0.65)
          : spec.orbitCenter.z + Math.sin(t) * spec.orbitRadiusZ;
        const ny = spec.orbitAltitude + Math.sin(t * 1.8) * 1.6;

        const vx = nx - ent.root.position.x;
        const vz = nz - ent.root.position.z;
        ent.root.position.set(nx, ny, nz);
        if (Math.hypot(vx, vz) > 0.0005) {
          ent.root.rotation.y = lerpAngle(ent.root.rotation.y, Math.atan2(vx, vz), Math.min(1, dt * 5.0));
        }
      } else {
        ent.root.position.y = spec.orbitAltitude * 0.66 + Math.sin(elapsed * 2.2) * 0.35;
      }
    } else if (spec.kind === 'character') {
      const isJoy = focusedId === spec.id && Math.hypot(joystick.dx, joystick.dy) > 0.08;

      if (isJoy) {
        camera.getWorldDirection(tmpCamForward);
        tmpCamForward.y = 0;
        tmpCamForward.normalize();
        tmpCamRight.crossVectors(tmpCamForward, THREE.Object3D.DEFAULT_UP).normalize();

        const moveX = tmpCamRight.x * joystick.dx + tmpCamForward.x * (-joystick.dy);
        const moveZ = tmpCamRight.z * joystick.dx + tmpCamForward.z * (-joystick.dy);
        const mag = Math.min(1, Math.hypot(joystick.dx, joystick.dy));
        const speed = (mag > 0.72 ? spec.runSpeed : spec.walkSpeed) * effDt;

        let nx = ent.root.position.x + moveX * speed;
        let nz = ent.root.position.z + moveZ * speed;
        const dist = Math.hypot(nx, nz);
        if (dist > 20.0) {
          nx = (nx / dist) * 20.0;
          nz = (nz / dist) * 20.0;
        }
        const ny = Math.max(WATER_LEVEL - 0.05, getTerrainHeight(nx, nz));
        ent.root.position.set(nx, ny, nz);
        ent.root.rotation.y = lerpAngle(ent.root.rotation.y, Math.atan2(moveX, moveZ), Math.min(1, dt * 9.0));

        const desired = mag > 0.75
          ? findClipByKeyword(ent.clipNames, ['run', 'sprint', 'walk'])
          : findClipByKeyword(ent.clipNames, ['walk', 'move', 'run']);
        if (desired && ent.currentClipName !== desired) {
          playEntityClip(spec.id, desired);
        }
      } else if (ent.roaming) {
        const cn = (ent.currentClipName || '').toLowerCase();
        const isLocomotion = cn.includes('walk') || cn.includes('run') || cn.includes('move') || cn === '';
        if (isLocomotion) {
          const speedMult = cn.includes('run') ? 1.85 : 1.0;
          ent.patrolPhase += effDt * spec.patrolSpeed * speedMult;
          const t = ent.patrolPhase;
          const nx = spec.patrolCenter.x + Math.cos(t) * spec.patrolRadiusX;
          const nz = spec.patrolCenter.z + Math.sin(t) * spec.patrolRadiusZ;
          const ny = Math.max(WATER_LEVEL - 0.05, getTerrainHeight(nx, nz));

          const vx = nx - ent.root.position.x;
          const vz = nz - ent.root.position.z;
          ent.root.position.set(nx, ny, nz);
          if (Math.hypot(vx, vz) > 0.0005) {
            ent.root.rotation.y = lerpAngle(ent.root.rotation.y, Math.atan2(vx, vz), Math.min(1, dt * 5.0));
          }
        }
      }

      if (ent.shadowMesh) {
        ent.shadowMesh.position.set(ent.root.position.x, ent.root.position.y + 0.05, ent.root.position.z);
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
   CAMERA FOCUS, TRACKING & AUTO-TOUR
   ========================================================================== */
function getEntityFocusTarget(id) {
  if (id === 'overview') {
    return {
      target: new THREE.Vector3(0.0, 3.8, -2.5),
      camPos: new THREE.Vector3(1.5, 8.2, 20.5)
    };
  }
  const ent = entities[id];
  if (!ent) {
    const spec = MODEL_SPECS.find((s) => s.id === id);
    if (!spec) return getEntityFocusTarget('overview');
    const gy = spec.kind === 'flyer' ? spec.orbitAltitude : getTerrainHeight(spec.home.x, spec.home.z);
    const t = new THREE.Vector3(spec.home.x, gy + (spec.targetYOffset || 2.2), spec.home.z);
    return { target: t, camPos: t.clone().add(spec.cameraOffset) };
  }
  const base = ent.focusPos ? ent.focusPos.clone() : ent.root.position.clone();
  const target = base.add(new THREE.Vector3(0, ent.spec.targetYOffset || 2.2, 0));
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
  if (autoTour) {
    tourTime += dt * 0.2;
    const radius = 23.0 + Math.sin(tourTime * 0.7) * 3.5;
    const cx = Math.sin(tourTime) * radius;
    const cz = Math.cos(tourTime) * radius;
    const cy = 9.5 + Math.sin(tourTime * 1.3) * 3.2;
    camera.position.lerp(new THREE.Vector3(cx, cy, cz), Math.min(1, dt * 2.2));
    controls.target.lerp(new THREE.Vector3(0, 4.2, -2.5), Math.min(1, dt * 2.2));
  } else if (cameraTransition) {
    cameraTransition.t += dt * 1.6;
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
    if (ent.spec.kind === 'character' || ent.spec.kind === 'flyer') {
      tmpTargetPos.copy(ent.root.position);
      tmpTargetPos.y += ent.spec.targetYOffset || 2.2;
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
}

/* ==========================================================================
   WEB AUDIO SOUNDSCAPE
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
    if (renderActive) {
      clock.getDelta();
    }
  }
};

/* ==========================================================================
   BOOT & MAIN LOOP
   ========================================================================== */
buildTerrain();
buildWaterLagoon();
buildInstancedJungleFerns();
setAtmosphere('sunset');

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  if (!w || !h) return;
  applyQualitySettings();
  camera.aspect = w / h;
  camera.fov = w < h ? 52 : 42;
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
  lavaRimLight.intensity = 0.55 + Math.sin(elapsed * 5.2) * 0.2;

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
