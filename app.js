import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ChristmasAudio } from './audio.js';
import { GestureController } from './gesture.js';
import { createBackgroundSystem } from './backgrounds.js';
import {
  createStudioEnvMap,
  createGroundPeonyField,
  createGrowingTrunk,
  createFiveSpiralBeams,
  createTreeDecorations,
  createHeroPeonyWithK,
  createExplosionClusters
} from './models.js';

// ============================================================
// 1. 5 套专属颜色与差异化渲染风格配置（颜色 = 背景 + 光影 + 材质 + Bloom 全面联动）
// ============================================================
const PALETTES = {
  aurora: {
    name: '极光冰蓝 · 星河极光渲染',
    fog: new THREE.Color('#041026'),
    primary: new THREE.Color('#38bdf8'),
    secondary: new THREE.Color('#22d3ee'),
    accent: new THREE.Color('#fbbf24'),
    floral1: new THREE.Color('#dbeafe'),
    floral2: new THREE.Color('#f9a8d4'),
    peonyCore: '#1e3a8a',
    peonyRim: '#fde68a',
    kGlow: '#fde68a',
    keyLight: '#e0f2fe',
    rimLight: '#38bdf8',
    bloomStrength: 0.78,
    bloomRadius: 0.48,
    bloomThreshold: 0.38,
    exposure: 1.14
  },
  rosegold: {
    name: '玫瑰香槟 · 柔焦星云渲染',
    fog: new THREE.Color('#180612'),
    primary: new THREE.Color('#fb7185'),
    secondary: new THREE.Color('#f472b6'),
    accent: new THREE.Color('#fde68a'),
    floral1: new THREE.Color('#ffe4e6'),
    floral2: new THREE.Color('#fda4af'),
    peonyCore: '#831843',
    peonyRim: '#fef08a',
    kGlow: '#fde68a',
    keyLight: '#ffe4e6',
    rimLight: '#fb7185',
    bloomStrength: 0.86,
    bloomRadius: 0.66,
    bloomThreshold: 0.34,
    exposure: 1.18
  },
  emerald: {
    name: '翡翠鎏金 · 高定冬夜雪松渲染',
    fog: new THREE.Color('#03150f'),
    primary: new THREE.Color('#10b981'),
    secondary: new THREE.Color('#34d399'),
    accent: new THREE.Color('#fbbf24'),
    floral1: new THREE.Color('#fecdd3'),
    floral2: new THREE.Color('#fcd34d'),
    peonyCore: '#064e3b',
    peonyRim: '#fcd34d',
    kGlow: '#fef08a',
    keyLight: '#fef3c7',
    rimLight: '#34d399',
    bloomStrength: 0.74,
    bloomRadius: 0.44,
    bloomThreshold: 0.40,
    exposure: 1.16
  },
  nebula: {
    name: '幻彩紫罗兰 · 赛博棱镜晶石渲染',
    fog: new THREE.Color('#110426'),
    primary: new THREE.Color('#a855f7'),
    secondary: new THREE.Color('#22d3ee'),
    accent: new THREE.Color('#f0abfc'),
    floral1: new THREE.Color('#f5d0fe'),
    floral2: new THREE.Color('#67e8f9'),
    peonyCore: '#4c1d95',
    peonyRim: '#67e8f9',
    kGlow: '#f5d0fe',
    keyLight: '#f3e8ff',
    rimLight: '#22d3ee',
    bloomStrength: 0.90,
    bloomRadius: 0.56,
    bloomThreshold: 0.33,
    exposure: 1.20
  },
  amber: {
    name: '琥珀暖金 · 暖冬琉璃烛光渲染',
    fog: new THREE.Color('#1c0a02'),
    primary: new THREE.Color('#f59e0b'),
    secondary: new THREE.Color('#fb7185'),
    accent: new THREE.Color('#fef08a'),
    floral1: new THREE.Color('#fef3c7'),
    floral2: new THREE.Color('#fda4af'),
    peonyCore: '#7c2d12',
    peonyRim: '#fef08a',
    kGlow: '#fffbeb',
    keyLight: '#ffedd5',
    rimLight: '#fb923c',
    bloomStrength: 0.84,
    bloomRadius: 0.58,
    bloomThreshold: 0.35,
    exposure: 1.18
  }
};
const PALETTE_KEYS = Object.keys(PALETTES);

// ============================================================
// 2. 粒子采样工具（字母 K、音符、星空爱心、纯粒子花朵雕塑）
// ============================================================
function sampleLetterKPoint(scale = 1, depth = 0.25) {
  const seg = Math.random();
  let x = 0, y = 0;
  const j = () => (Math.random() - 0.5) * 0.14;
  if (seg < 0.42) {
    x = -0.56 + j() * 0.8;
    y = (Math.random() - 0.5) * 2.2 + j() * 0.4;
  } else if (seg < 0.71) {
    const t = Math.random();
    x = -0.44 + t * 1.15 + j() * 0.7;
    y = -0.04 + Math.pow(t, 0.92) * 1.14 + j() * 0.6;
  } else {
    const t = Math.random();
    x = -0.24 + t * 1.02 + j() * 0.7;
    y = 0.12 - Math.pow(t, 1.04) * 1.24 + j() * 0.6;
  }
  return [x * scale, y * scale, (Math.random() - 0.5) * depth * scale];
}

function sampleMusicNotePoint(scale = 1, isDouble = false) {
  const p = Math.random();
  let x = 0, y = 0;
  const j = () => (Math.random() - 0.5) * 0.08;
  if (!isDouble) {
    if (p < 0.38) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random());
      x = -0.15 + Math.cos(a) * 0.22 * r;
      y = -0.46 + Math.sin(a) * 0.15 * r;
    } else if (p < 0.76) {
      x = 0.05 + j() * 0.4;
      y = -0.44 + Math.random() * 1.12;
    } else {
      const t = Math.random();
      x = 0.05 + Math.sin(t * Math.PI * 0.85) * 0.35 + j() * 0.4;
      y = 0.68 - t * 0.5 + j() * 0.4;
    }
  } else {
    if (p < 0.24) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random());
      x = -0.4 + Math.cos(a) * 0.19 * r;
      y = -0.46 + Math.sin(a) * 0.13 * r;
    } else if (p < 0.48) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random());
      x = 0.24 + Math.cos(a) * 0.19 * r;
      y = -0.35 + Math.sin(a) * 0.13 * r;
    } else if (p < 0.66) {
      x = -0.22 + j() * 0.35;
      y = -0.45 + Math.random() * 1.0;
    } else if (p < 0.84) {
      x = 0.4 + j() * 0.35;
      y = -0.34 + Math.random() * 1.0;
    } else {
      const t = Math.random();
      x = -0.22 + t * 0.62;
      y = 0.55 + t * 0.11 + j() * 0.6;
    }
  }
  return [x * scale, y * scale, (Math.random() - 0.5) * 0.1 * scale];
}

function sampleHeartPoint(scale = 0.255) {
  const t = Math.random() * Math.PI * 2;
  const fill = Math.pow(Math.random(), 0.42);
  const hx = 16 * Math.pow(Math.sin(t), 3);
  const hy = 13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t);
  const hz = (Math.random() - 0.5) * 7.2 * (1 - fill * 0.45);
  return [hx * fill * scale, (hy * fill + 2.0) * scale, hz * scale];
}

function sampleParticleFlowerCluster(center, isPeony) {
  const a = Math.random() * Math.PI * 2;
  const u = Math.pow(Math.random(), 0.72);
  const petals = isPeony ? 9 : 6;
  const wave = 0.5 + 0.5 * Math.sin(a * petals);
  const r = isPeony
    ? (0.1 + u * 0.52 * (0.72 + 0.32 * wave))
    : (0.08 + Math.sin(u * Math.PI * 0.86) * 0.36);
  const y = isPeony ? (Math.sin(u * Math.PI * 0.8) * 0.34) : (u * 0.62);
  return [center[0] + Math.cos(a) * r, center[1] + y, center[2] + Math.sin(a) * r];
}

// ============================================================
// 3. 初始化 Three.js 场景、环境反射、5 主题背景与 UnrealBloomPass
// ============================================================
const container = document.getElementById('canvas-container');
const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(PALETTES.aurora.fog.getHex(), 0.014);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 160);
const CAM_TREE_POS = new THREE.Vector3(0, 1.5, 16.4);
const CAM_TREE_LOOK = new THREE.Vector3(0, 0.2, 0);
const CAM_PEONY_POS = new THREE.Vector3(0, 3.65, 5.75);
const CAM_PEONY_LOOK = new THREE.Vector3(0, 0.78, 0);

camera.position.copy(CAM_TREE_POS);
const currentLookAt = CAM_TREE_LOOK.clone();

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = PALETTES.aurora.exposure;
container.appendChild(renderer.domElement);

// 程序化 PBR 摄影棚反射环境（赋能真实质感模式的水晶、丝绒花瓣与电镀礼盒高光）
scene.environment = createStudioEnvMap(renderer);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  PALETTES.aurora.bloomStrength,
  PALETTES.aurora.bloomRadius,
  PALETTES.aurora.bloomThreshold
);
composer.addPass(bloomPass);

// 5 套联动全景天穹与远景氛围系统
const bgSystem = createBackgroundSystem(scene);

// 场景多点柔光（颜色随 5 色主题动态过渡）
const ambientLight = new THREE.AmbientLight('#b8c7e0', 0.9);
scene.add(ambientLight);
const keyLight = new THREE.DirectionalLight('#e0f2fe', 1.75);
keyLight.position.set(6, 12, 10);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight('#38bdf8', 1.25);
rimLight.position.set(-8, 6, -6);
scene.add(rimLight);

const rootGroup = new THREE.Group();
scene.add(rootGroup);

const groundPeony = createGroundPeonyField();
rootGroup.add(groundPeony.group);

const growingTrunk = createGrowingTrunk();
rootGroup.add(growingTrunk.group);

const spiralBeams = createFiveSpiralBeams();
rootGroup.add(spiralBeams.group);

const decorations = createTreeDecorations();
rootGroup.add(decorations.group);

// 5 类 3D 立体旋转爆开小块（K、音符、郁金香、芍药、五颜六色小方块）
const explosionClusters = createExplosionClusters();
rootGroup.add(explosionClusters.group);

// 特写主角：同步放大盛开的芍药花苞 + “K 型花心”
const heroPeony = createHeroPeonyWithK();
heroPeony.group.visible = false;
heroPeony.setBloom(0);
scene.add(heroPeony.group);

// ============================================================
// 4. 14,500 颗主炫光粒子树（含纯粒子模式下的花簇轮廓 + 爆开星海 + 星空爱心）
// ============================================================
const MAIN_COUNT = 14500;
const posCurrent = new Float32Array(MAIN_COUNT * 3);
const posTree = new Float32Array(MAIN_COUNT * 3);
const posExplode = new Float32Array(MAIN_COUNT * 3);
const posHeart = new Float32Array(MAIN_COUNT * 3);
const treeNormH = new Float32Array(MAIN_COUNT);

const colCurrent = new Float32Array(MAIN_COUNT * 3);
const colTarget = new Float32Array(MAIN_COUNT * 3);
const sizes = new Float32Array(MAIN_COUNT);
const phases = new Float32Array(MAIN_COUNT);
const roles = new Uint8Array(MAIN_COUNT); // 0=松针光束, 1=螺旋高光/顶星, 2=粒子郁金香, 3=粒子芍药花苞

for (let i = 0; i < MAIN_COUNT; i++) {
  const i3 = i * 3;
  phases[i] = Math.random() * Math.PI * 2;

  if (i < 600) {
    // 树顶星芒
    roles[i] = 1;
    treeNormH[i] = 0.99;
    const arm = Math.floor(Math.random() * 5);
    const a = (arm / 5) * Math.PI * 2 + Math.PI / 2;
    const d = Math.pow(Math.random(), 0.72) * 0.85;
    posTree[i3] = Math.cos(a) * d + (Math.random() - 0.5) * 0.12;
    posTree[i3 + 1] = 5.2 + Math.sin(a) * d + (Math.random() - 0.5) * 0.12;
    posTree[i3 + 2] = (Math.random() - 0.5) * 0.18;
    sizes[i] = 2.6 + Math.random() * 2.8;
  } else if (i < 2000) {
    // 树身粒子郁金香轮廓（在纯粒子模式下依然清晰呈现树上郁金香！）
    roles[i] = 2;
    const spot = decorations.tulipSpots[i % decorations.tulipSpots.length];
    const pt = sampleParticleFlowerCluster(spot, false);
    posTree[i3] = pt[0];
    posTree[i3 + 1] = pt[1];
    posTree[i3 + 2] = pt[2];
    treeNormH[i] = THREE.MathUtils.clamp((pt[1] + 4.6) / 9.6, 0, 1);
    sizes[i] = 1.9 + Math.random() * 2.0;
  } else if (i < 3400) {
    // 树身粒子芍药花苞轮廓
    roles[i] = 3;
    const spot = decorations.budSpots[i % decorations.budSpots.length];
    const pt = sampleParticleFlowerCluster(spot, true);
    posTree[i3] = pt[0];
    posTree[i3 + 1] = pt[1];
    posTree[i3 + 2] = pt[2];
    treeNormH[i] = THREE.MathUtils.clamp((pt[1] + 4.6) / 9.6, 0, 1);
    sizes[i] = 2.0 + Math.random() * 2.1;
  } else if (i < 6400) {
    // 伴随 5 色盘旋光线的星尘粒子丝带
    roles[i] = 1;
    const strand = i % 5;
    const h = Math.random();
    treeNormH[i] = h;
    const a = (strand / 5) * Math.PI * 2 + h * Math.PI * 5.2;
    const r = (1 - Math.pow(h, 0.88)) * 4.35 + 0.12;
    posTree[i3] = Math.cos(a) * r + (Math.random() - 0.5) * 0.22;
    posTree[i3 + 1] = -4.65 + h * 9.75 + (Math.random() - 0.5) * 0.18;
    posTree[i3 + 2] = Math.sin(a) * r + (Math.random() - 0.5) * 0.22;
    sizes[i] = 2.0 + Math.random() * 2.2;
  } else {
    // 圣诞树主体层叠光束松针粒子
    roles[i] = 0;
    const h = Math.pow(Math.random(), 0.8);
    treeNormH[i] = h;
    const tierWave = 1 + 0.18 * Math.sin(h * Math.PI * 12);
    const maxR = (1 - h) * 3.95 * tierWave;
    const r = Math.pow(Math.random(), 0.45) * maxR;
    const a = Math.random() * Math.PI * 2;
    posTree[i3] = Math.cos(a) * r;
    posTree[i3 + 1] = -4.6 + h * 9.6;
    posTree[i3 + 2] = Math.sin(a) * r;
    sizes[i] = 1.45 + Math.random() * 2.0;
  }

  // 爆开星海坐标
  const u = Math.random(), v = Math.random();
  const theta = u * Math.PI * 2;
  const phi = Math.acos(2 * v - 1);
  const expR = 4.2 + Math.pow(Math.random(), 0.58) * 11.8;
  posExplode[i3] = expR * Math.sin(phi) * Math.cos(theta);
  posExplode[i3 + 1] = expR * Math.cos(phi) * 0.75;
  posExplode[i3 + 2] = expR * Math.sin(phi) * Math.sin(theta);

  // 星空爱心坐标
  const hp = sampleHeartPoint(0.255);
  posHeart[i3] = hp[0];
  posHeart[i3 + 1] = hp[1];
  posHeart[i3 + 2] = hp[2];

  posCurrent[i3] = posTree[i3];
  posCurrent[i3 + 1] = posTree[i3 + 1];
  posCurrent[i3 + 2] = posTree[i3 + 2];
}

const particleVertexShader = `
  attribute float aSize;
  attribute float aPhase;
  varying vec3 vColor;
  varying float vTwinkle;
  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uSizeMult;

  void main() {
    vColor = color;
    vTwinkle = 0.68 + 0.32 * sin(uTime * 2.6 + aPhase);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uSizeMult * uPixelRatio * (18.0 / -mvPosition.z) * (0.85 + 0.25 * vTwinkle);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const particleFragmentShader = `
  varying vec3 vColor;
  varying float vTwinkle;
  uniform float uOpacity;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;
    float glow = pow(1.0 - d * 2.0, 2.2);
    float core = exp(-d * d * 28.0);
    vec3 finalColor = vColor * glow * 1.15 + vec3(1.0) * core * 0.55;
    float alpha = clamp((glow + core * 0.6) * vTwinkle * uOpacity, 0.0, 1.0);
    gl_FragColor = vec4(finalColor, alpha);
  }
`;

const mainGeo = new THREE.BufferGeometry();
mainGeo.setAttribute('position', new THREE.BufferAttribute(posCurrent, 3));
mainGeo.setAttribute('color', new THREE.BufferAttribute(colCurrent, 3));
mainGeo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
mainGeo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

const mainMat = new THREE.ShaderMaterial({
  vertexShader: particleVertexShader,
  fragmentShader: particleFragmentShader,
  uniforms: {
    uTime: { value: 0 },
    uPixelRatio: { value: renderer.getPixelRatio() },
    uOpacity: { value: 1.0 },
    uSizeMult: { value: 1.0 }
  },
  transparent: true,
  depthWrite: false,
  blending: THREE.AdditiveBlending,
  vertexColors: true
});

rootGroup.add(new THREE.Points(mainGeo, mainMat));

// ============================================================
// 5. 绕树旋绕的音符 & 发光 "K" 粒子星环
// ============================================================
const ORBIT_COUNT = 2800;
const orbitPos = new Float32Array(ORBIT_COUNT * 3);
const orbitCol = new Float32Array(ORBIT_COUNT * 3);
const orbitSizes = new Float32Array(ORBIT_COUNT);
const orbitPhases = new Float32Array(ORBIT_COUNT);
const orbitGroup = new THREE.Group();
rootGroup.add(orbitGroup);

for (let i = 0; i < ORBIT_COUNT; i++) {
  const i3 = i * 3;
  orbitPhases[i] = Math.random() * Math.PI * 2;
  if (i < 1000) {
    const pt = sampleLetterKPoint(1.05, 0.18);
    orbitPos[i3] = pt[0];
    orbitPos[i3 + 1] = pt[1] + 0.7;
    orbitPos[i3 + 2] = pt[2] + 4.55;
    orbitSizes[i] = 2.4 + Math.random() * 2.0;
  } else if (i < 2100) {
    const noteIdx = (i - 1000) % 10;
    const t = (noteIdx + 0.8) / 10.6;
    const angle = t * Math.PI * 2;
    const r = 4.75 - t * 2.15;
    const y = -2.2 + t * 5.8 + Math.sin(angle * 2) * 0.35;
    const nPt = sampleMusicNotePoint(0.65, noteIdx % 2 === 0);
    const ca = Math.cos(angle), sa = Math.sin(angle);
    orbitPos[i3] = Math.sin(angle) * r + (nPt[0] * ca - nPt[2] * sa);
    orbitPos[i3 + 1] = y + nPt[1];
    orbitPos[i3 + 2] = Math.cos(angle) * r + (nPt[0] * sa + nPt[2] * ca);
    orbitSizes[i] = 2.1 + Math.random() * 1.9;
  } else {
    const t = Math.random();
    const angle = t * Math.PI * 4;
    const r = 4.9 - t * 2.5 + (Math.random() - 0.5) * 0.25;
    orbitPos[i3] = Math.sin(angle) * r;
    orbitPos[i3 + 1] = -2.6 + t * 6.4 + (Math.random() - 0.5) * 0.2;
    orbitPos[i3 + 2] = Math.cos(angle) * r;
    orbitSizes[i] = 1.5 + Math.random() * 1.6;
  }
}

const orbitGeo = new THREE.BufferGeometry();
orbitGeo.setAttribute('position', new THREE.BufferAttribute(orbitPos, 3));
orbitGeo.setAttribute('color', new THREE.BufferAttribute(orbitCol, 3));
orbitGeo.setAttribute('aSize', new THREE.BufferAttribute(orbitSizes, 1));
orbitGeo.setAttribute('aPhase', new THREE.BufferAttribute(orbitPhases, 1));
orbitGroup.add(new THREE.Points(orbitGeo, mainMat));

// ============================================================
// 6. 深空漫天飘雪
// ============================================================
const SNOW_COUNT = 900;
const snowPos = new Float32Array(SNOW_COUNT * 3);
const snowCol = new Float32Array(SNOW_COUNT * 3);
const snowSizes = new Float32Array(SNOW_COUNT);
const snowPhases = new Float32Array(SNOW_COUNT);
const snowSpeeds = new Float32Array(SNOW_COUNT);

for (let i = 0; i < SNOW_COUNT; i++) {
  const i3 = i * 3;
  snowPos[i3] = (Math.random() - 0.5) * 34;
  snowPos[i3 + 1] = (Math.random() - 0.5) * 22;
  snowPos[i3 + 2] = (Math.random() - 0.5) * 26 - 3;
  snowCol[i3] = 0.88; snowCol[i3 + 1] = 0.94; snowCol[i3 + 2] = 1.0;
  snowSizes[i] = 1.1 + Math.random() * 2.0;
  snowPhases[i] = Math.random() * Math.PI * 2;
  snowSpeeds[i] = 0.5 + Math.random() * 0.95;
}

const snowGeo = new THREE.BufferGeometry();
snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
snowGeo.setAttribute('color', new THREE.BufferAttribute(snowCol, 3));
snowGeo.setAttribute('aSize', new THREE.BufferAttribute(snowSizes, 1));
snowGeo.setAttribute('aPhase', new THREE.BufferAttribute(snowPhases, 1));
const snowMat = mainMat.clone();
snowMat.uniforms = {
  uTime: { value: 0 },
  uPixelRatio: { value: renderer.getPixelRatio() },
  uOpacity: { value: 0.85 },
  uSizeMult: { value: 1.0 }
};
scene.add(new THREE.Points(snowGeo, snowMat));

// ============================================================
// 7. 状态机：5 色差异化渲染切换 + 3 种视觉风格切换 + 同步放大花苞见 K
// ============================================================
let currentMode = 'tree';         // 'tree' | 'peony' | 'explode' | 'heart'
let currentVisualStyle = 'hybrid'; // 'hybrid' | 'particle' | 'realistic'
let currentPaletteKey = 'aurora';
let introTime = 6.0;
let introPlaying = false;

// 放大与盛开严格同步进度 (0=树上全景, 1=镜头放大到位且芍药完全盛开展现 K 型花心)
let peonyZoomBloom = 0;

const tmpColor = new THREE.Color();
const targetKeyLightCol = new THREE.Color('#e0f2fe');
const targetRimLightCol = new THREE.Color('#38bdf8');
const toastEl = document.getElementById('status-toast');
const backPill = document.getElementById('btn-back-tree');
let toastTimer = null;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2800);
}

function applyPaletteTargets(key, instant = false) {
  currentPaletteKey = key;
  const pal = PALETTES[key];

  bgSystem.setPalette(key);
  groundPeony.setThemeColors(pal.floral1, pal.floral2, pal.accent);
  decorations.setPineTint(pal.primary, pal.secondary);
  heroPeony.setColors(pal.peonyCore, pal.peonyRim, pal.kGlow);

  targetKeyLightCol.set(pal.keyLight);
  targetRimLightCol.set(pal.rimLight);

  for (let i = 0; i < MAIN_COUNT; i++) {
    const i3 = i * 3;
    const r = roles[i];
    if (r === 0) tmpColor.lerpColors(pal.primary, pal.secondary, (i % 97) / 97);
    else if (r === 1) tmpColor.lerpColors(pal.accent, pal.primary, (i % 29) / 45);
    else if (r === 2) tmpColor.lerpColors(pal.floral1, pal.accent, (i % 19) / 40);
    else tmpColor.lerpColors(pal.floral2, pal.floral1, (i % 23) / 45);

    colTarget[i3] = tmpColor.r;
    colTarget[i3 + 1] = tmpColor.g;
    colTarget[i3 + 2] = tmpColor.b;
    if (instant) {
      colCurrent[i3] = tmpColor.r;
      colCurrent[i3 + 1] = tmpColor.g;
      colCurrent[i3 + 2] = tmpColor.b;
    }
  }

  for (let i = 0; i < ORBIT_COUNT; i++) {
    const i3 = i * 3;
    const c = i < 1000 ? pal.accent : i < 2100 ? pal.floral1 : pal.secondary;
    orbitCol[i3] = c.r;
    orbitCol[i3 + 1] = c.g;
    orbitCol[i3 + 2] = c.b;
  }
  orbitGeo.attributes.color.needsUpdate = true;
  if (instant) mainGeo.attributes.color.needsUpdate = true;

  document.querySelectorAll('.swatch').forEach((el) => {
    el.classList.toggle('active', el.dataset.palette === key);
  });
}

function setVisualStyle(style, silent = false) {
  currentVisualStyle = style;
  decorations.setVisualStyle(style);
  heroPeony.setVisualStyle(style);

  document.querySelectorAll('.style-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.style === style);
  });

  if (!silent) {
    const styleNames = {
      hybrid: '🌌 星河融合模式：半透明星河花瓣 + 粒子光束',
      particle: '✨ 纯粒子星河模式：全星尘雕琢花朵与 K 花心',
      realistic: '🌷 真实质感模式：水润丝绒花瓣 + 雪松枝叶与水晶高光'
    };
    showToast(styleNames[style] || '');
  }
}

applyPaletteTargets('aurora', true);
setVisualStyle('hybrid', true);
growingTrunk.setProgress(1);
spiralBeams.setProgress(1);

function startIntroAnimation() {
  currentMode = 'tree';
  introTime = 0;
  introPlaying = true;
  peonyZoomBloom = 0;
  heroPeony.group.visible = false;
  backPill.classList.add('hidden');
  document.querySelectorAll('.hud-btn[data-mode]').forEach((b) => {
    b.classList.toggle('active', b.dataset.mode === 'tree');
  });

  for (let i = 0; i < MAIN_COUNT; i++) {
    posCurrent[i * 3] = 0;
    posCurrent[i * 3 + 1] = -4.65;
    posCurrent[i * 3 + 2] = 0;
  }
  mainGeo.attributes.position.needsUpdate = true;
  growingTrunk.setProgress(0);
  spiralBeams.setProgress(0);
  decorations.update(0, 0);
  showToast('🌱 芍药光印苏醒 · 五色光线盘旋长出圣诞树...');
}

function setMode(mode, silent = false) {
  currentMode = mode;
  document.querySelectorAll('.hud-btn[data-mode]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.mode === mode);
  });

  if (mode === 'peony') {
    peonyZoomBloom = 0;
    heroPeony.setBloom(0);
    heroPeony.group.visible = true;
    heroPeony.group.rotation.y = 0;
    targetRotY = 0;
    targetRotX = 0.06;
    backPill.classList.remove('hidden');
    if (!silent) showToast('🌸 镜头推进放大 · 芍药花苞盛开展现发光 “K 型花心”');
  } else {
    backPill.classList.add('hidden');
    if (mode !== 'tree') introTime = 6.0;
    if (!silent) {
      const names = {
        tree: '🎄 全景圣诞树 · 点击发光芍药花苞可放大见 K 花心',
        explode: '✨ 缤纷爆开 · K / 音符 / 郁金香 / 芍药 / 彩块随星海旋转',
        heart: '💖 璀璨星空爱心'
      };
      showToast(names[mode] || '');
    }
  }
}

function cyclePalette() {
  const idx = (PALETTE_KEYS.indexOf(currentPaletteKey) + 1) % PALETTE_KEYS.length;
  const nextKey = PALETTE_KEYS[idx];
  applyPaletteTargets(nextKey, false);
  showToast(`🎨 ${PALETTES[nextKey].name}`);
}

// ============================================================
// 8. 触控、点击花苞放大、双击爆开、手势与音频绑定
// ============================================================
const audio = new ChristmasAudio();
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();

let targetRotY = 0;
let targetRotX = 0.08;
let isDragging = false;
let pointerDownPos = { x: 0, y: 0 };
let lastPointerX = 0;
let lastPointerY = 0;
let lastTapTime = 0;

const hudBar = document.getElementById('hud-bar');
let hudTimer = null;
function wakeHud() {
  hudBar.classList.remove('faded');
  hudBar.classList.add('visible');
  clearTimeout(hudTimer);
  hudTimer = setTimeout(() => {
    hudBar.classList.remove('visible');
    hudBar.classList.add('faded');
  }, 7500);
}

container.addEventListener('pointerdown', (e) => {
  isDragging = true;
  pointerDownPos = { x: e.clientX, y: e.clientY };
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
  wakeHud();
});

window.addEventListener('pointermove', (e) => {
  if (!isDragging) return;
  const dx = e.clientX - lastPointerX;
  const dy = e.clientY - lastPointerY;
  targetRotY += dx * 0.007;
  targetRotX = THREE.MathUtils.clamp(targetRotX + dy * 0.004, -0.48, 0.48);
  lastPointerX = e.clientX;
  lastPointerY = e.clientY;
});

window.addEventListener('pointerup', (e) => {
  if (!isDragging) return;
  isDragging = false;

  const moveDist = Math.hypot(e.clientX - pointerDownPos.x, e.clientY - pointerDownPos.y);
  if (moveDist < 10) {
    // 1. 优先检测是否点击了发光芍药花苞 -> 放大盛开见 K 型花心
    if (currentMode === 'tree' && introTime > 3.0) {
      pointerNDC.x = (e.clientX / window.innerWidth) * 2 - 1;
      pointerNDC.y = -(e.clientY / window.innerHeight) * 2 + 1;
      raycaster.setFromCamera(pointerNDC, camera);
      const hits = raycaster.intersectObjects(decorations.clickableBuds, false);
      if (hits.length > 0) {
        setMode('peony');
        return;
      }
    }

    // 2. 双击空白处快捷在“圣诞树 <-> 五彩多元素爆开”间切换
    const now = Date.now();
    if (now - lastTapTime < 300 && currentMode !== 'peony') {
      setMode(currentMode === 'explode' ? 'tree' : 'explode');
    }
    lastTapTime = now;
  }
});

// 摄像头手势控制器
const camWidget = document.getElementById('cam-widget');
const gestureCtrl = new GestureController({
  videoEl: document.getElementById('webcam-video'),
  canvasEl: document.getElementById('hand-canvas'),
  labelEl: document.getElementById('gesture-label'),
  onGesture: (g) => {
    if (g === 'palette') cyclePalette();
    else if (g === 'letterK') setMode('peony');
    else setMode(g);
  },
  onHandMove: (nx, ny) => {
    if (!isDragging) {
      targetRotY = nx * 1.35;
      targetRotX = THREE.MathUtils.clamp(ny * 0.38, -0.4, 0.4);
    }
  },
  onStatus: (msg) => showToast(msg)
});

const startOverlay = document.getElementById('start-overlay');
const btnMusic = document.getElementById('btn-music');
const btnCamToggle = document.getElementById('btn-cam-toggle');
const btnBgMode = document.getElementById('btn-bg-mode');

async function enterExperience(enableCamera) {
  startOverlay.classList.add('hidden');
  wakeHud();
  startIntroAnimation();
  await audio.play();
  btnMusic.textContent = '🎵 音乐';
  btnMusic.classList.add('active');

  if (enableCamera) {
    const ok = await gestureCtrl.start();
    if (ok) {
      camWidget.classList.remove('hidden');
      btnCamToggle.classList.add('active');
    }
  }
}

document.getElementById('btn-start-camera').addEventListener('click', () => enterExperience(true));
document.getElementById('btn-start-touch').addEventListener('click', () => enterExperience(false));
document.getElementById('btn-regrow').addEventListener('click', () => { wakeHud(); startIntroAnimation(); });
backPill.addEventListener('click', () => { wakeHud(); setMode('tree'); });

document.querySelectorAll('.hud-btn[data-mode]').forEach((btn) => {
  btn.addEventListener('click', () => {
    wakeHud();
    setMode(btn.dataset.mode);
  });
});

document.querySelectorAll('.style-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    wakeHud();
    setVisualStyle(btn.dataset.style);
  });
});

document.querySelectorAll('.swatch').forEach((el) => {
  el.addEventListener('click', () => {
    wakeHud();
    applyPaletteTargets(el.dataset.palette, false);
    showToast(`🎨 ${PALETTES[el.dataset.palette].name}`);
  });
});

btnBgMode.addEventListener('click', () => {
  wakeHud();
  const next = bgSystem.cycleBgMode();
  btnBgMode.textContent = `🌌 背景: ${next.id === 'auto' ? '联动' : next.label}`;
  showToast(`🌌 背景氛围已切换为：${next.label}`);
});

btnMusic.addEventListener('click', () => {
  wakeHud();
  const playing = audio.toggle();
  btnMusic.textContent = playing ? '🎵 音乐' : '🔇 静音';
  btnMusic.classList.toggle('active', playing);
});

btnCamToggle.addEventListener('click', async () => {
  wakeHud();
  if (gestureCtrl.active) {
    gestureCtrl.stop();
    camWidget.classList.add('hidden');
    btnCamToggle.classList.remove('active');
    showToast('📷 已关闭镜头手势联动');
  } else {
    const ok = await gestureCtrl.start();
    if (ok) {
      camWidget.classList.remove('hidden');
      btnCamToggle.classList.add('active');
    }
  }
});

document.getElementById('btn-fullscreen').addEventListener('click', () => {
  wakeHud();
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else {
    document.exitFullscreen?.().catch(() => {});
  }
});

// ============================================================
// 9. 60fps 主渲染循环
// ============================================================
const clock = new THREE.Clock();
let autoSpin = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.getElapsedTime();
  const pal = PALETTES[currentPaletteKey];

  mainMat.uniforms.uTime.value = elapsed;
  snowMat.uniforms.uTime.value = elapsed;
  growingTrunk.mat.uniforms.uTime.value = elapsed;

  // 5 套颜色差异化渲染参数平滑插值（Bloom 强度/半径/阈值、曝光、灯光、迷雾）
  const rLerp = Math.min(1, dt * 3.0);
  const styleBloomFactor = currentVisualStyle === 'particle' ? 1.15 : currentVisualStyle === 'realistic' ? 0.85 : 1.0;
  bloomPass.strength += (pal.bloomStrength * styleBloomFactor - bloomPass.strength) * rLerp;
  bloomPass.radius += (pal.bloomRadius - bloomPass.radius) * rLerp;
  bloomPass.threshold += (pal.bloomThreshold - bloomPass.threshold) * rLerp;
  renderer.toneMappingExposure += (pal.exposure - renderer.toneMappingExposure) * rLerp;

  scene.fog.color.lerp(pal.fog, rLerp);
  keyLight.color.lerp(targetKeyLightCol, rLerp);
  rimLight.color.lerp(targetRimLightCol, rLerp);
  keyLight.intensity += ((currentVisualStyle === 'realistic' ? 2.35 : 1.7) - keyLight.intensity) * rLerp;

  // 3 种视觉模式下粒子大小动态微调（纯粒子更饱满，真实模式化作细腻星萤烘托实体枝叶）
  const wantSizeMult = currentVisualStyle === 'particle' ? 1.24 : currentVisualStyle === 'realistic' ? 0.72 : 1.0;
  mainMat.uniforms.uSizeMult.value += (wantSizeMult - mainMat.uniforms.uSizeMult.value) * rLerp;

  // 更新全景主题天穹背景（在花苞特写时柔和压暗背景烘托 K 型花心）
  const isPeony = currentMode === 'peony';
  bgSystem.update(dt, elapsed, isPeony ? 0.45 : 1.0);

  // 地面浅色芍药光印与涟漪柔和呼吸
  for (const s of groundPeony.stamps) {
    s.mat.opacity = s.baseOp * (0.78 + 0.22 * Math.sin(elapsed * 1.4 + s.phase));
  }
  for (const r of groundPeony.rings) {
    const wave = (elapsed * 0.35 + r.idx * 0.33) % 1;
    r.mesh.scale.setScalar(0.85 + wave * 0.55);
    r.mat.opacity = r.baseOp * Math.sin(wave * Math.PI);
  }

  // 开场分阶段生长动画
  if (introPlaying && currentMode === 'tree') {
    introTime += dt;
    const trunkP = THREE.MathUtils.clamp(introTime / 1.35, 0, 1);
    const beamP = THREE.MathUtils.clamp((introTime - 0.95) / 2.45, 0, 1);
    const decoP = THREE.MathUtils.clamp((introTime - 2.9) / 1.65, 0, 1);
    const easedDeco = 1 - Math.pow(1 - decoP, 3);

    growingTrunk.setProgress(trunkP);
    spiralBeams.setProgress(beamP);
    decorations.update(elapsed, easedDeco);

    if (introTime >= 5.1) {
      introPlaying = false;
      showToast('✨ 圣诞树已长成 · 点击发光芍药花苞可放大盛开见 K 花心');
    }
  } else {
    const showTreeDetails = currentMode === 'tree' ? 1 : 0;
    const curDecoS = decorations.group.scale.x + (showTreeDetails - decorations.group.scale.x) * dt * 4.5;
    decorations.update(elapsed, curDecoS);
    spiralBeams.group.visible = currentMode === 'tree';
    growingTrunk.group.visible = currentMode === 'tree' && currentVisualStyle !== 'particle';
    groundPeony.group.visible = currentMode === 'tree';
  }

  // 升级版 5 类 3D 立体小块（K、音符、郁金香、芍药、五颜六色小方块）旋转爆开更新
  explosionClusters.update(dt, elapsed, currentMode === 'explode');

  // 主粒子群位置与颜色插值
  const targetOpacity = isPeony ? 0.08 : 1.0;
  mainMat.uniforms.uOpacity.value += (targetOpacity - mainMat.uniforms.uOpacity.value) * dt * 3.8;

  const targetArr = currentMode === 'explode' ? posExplode : currentMode === 'heart' ? posHeart : posTree;
  const lerpSpeed = currentMode === 'explode' ? 3.8 * dt : 4.8 * dt;
  const heartPulse = currentMode === 'heart' ? 1 + Math.sin(elapsed * 3.4) * 0.045 : 1;
  const growthHeightLimit = introPlaying ? THREE.MathUtils.clamp((introTime - 0.85) / 2.6, 0, 1.05) : 1.1;

  for (let i = 0; i < MAIN_COUNT; i++) {
    const i3 = i * 3;
    let tx = targetArr[i3] * heartPulse;
    let ty = targetArr[i3 + 1] * heartPulse;
    let tz = targetArr[i3 + 2] * heartPulse;

    if (introPlaying && currentMode === 'tree' && treeNormH[i] > growthHeightLimit) {
      tx = 0;
      ty = -4.65 + growthHeightLimit * 9.5;
      tz = 0;
    }

    posCurrent[i3] += (tx - posCurrent[i3]) * lerpSpeed;
    posCurrent[i3 + 1] += (ty - posCurrent[i3 + 1]) * lerpSpeed;
    posCurrent[i3 + 2] += (tz - posCurrent[i3 + 2]) * lerpSpeed;

    colCurrent[i3] += (colTarget[i3] - colCurrent[i3]) * dt * 3.2;
    colCurrent[i3 + 1] += (colTarget[i3 + 1] - colCurrent[i3 + 1]) * dt * 3.2;
    colCurrent[i3 + 2] += (colTarget[i3 + 2] - colCurrent[i3 + 2]) * dt * 3.2;
  }
  mainGeo.attributes.position.needsUpdate = true;
  mainGeo.attributes.color.needsUpdate = true;

  // 绕树旋绕的 K 字母与音符粒子星环
  orbitGroup.rotation.y = elapsed * 0.42;
  const showOrbit = currentMode === 'tree' && (!introPlaying || introTime > 3.2) ? 1.0 : 0.001;
  const curOrbitS = orbitGroup.scale.x + (showOrbit - orbitGroup.scale.x) * dt * 4.0;
  orbitGroup.scale.setScalar(Math.max(0.001, curOrbitS));
  orbitGroup.visible = curOrbitS > 0.02;

  // 放大与花苞盛开严格同步动画（镜头推进放大的同时，芍药花苞层层盛开展示发光 K 型花心）
  if (isPeony) {
    peonyZoomBloom = Math.min(1, peonyZoomBloom + dt * 0.36);
  } else {
    peonyZoomBloom = Math.max(0, peonyZoomBloom - dt * 1.15);
  }

  const camEase = 1 - Math.pow(1 - peonyZoomBloom, 2.6);
  camera.position.lerpVectors(CAM_TREE_POS, CAM_PEONY_POS, camEase);
  currentLookAt.lerpVectors(CAM_TREE_LOOK, CAM_PEONY_LOOK, camEase);
  camera.lookAt(currentLookAt);

  if (peonyZoomBloom > 0.005) {
    heroPeony.group.visible = true;
    heroPeony.setBloom(peonyZoomBloom);
    heroPeony.updateTime(elapsed);
    heroPeony.group.rotation.y += ((Math.sin(elapsed * 0.4) * 0.28 + targetRotY) - heroPeony.group.rotation.y) * dt * 3.5;
    heroPeony.group.rotation.x += ((0.16 + targetRotX * 0.4) - heroPeony.group.rotation.x) * dt * 3.5;
  } else {
    heroPeony.group.visible = false;
  }

  // 圣诞树 / 爆开星海自转 + 手势/触控视角联动
  autoSpin += dt * (currentMode === 'heart' ? 0.16 : 0.22);
  const desiredY = currentMode === 'heart' ? Math.sin(autoSpin) * 0.35 + targetRotY : autoSpin + targetRotY;
  rootGroup.rotation.y += (desiredY - rootGroup.rotation.y) * dt * 4.0;
  rootGroup.rotation.x += (targetRotX - rootGroup.rotation.x) * dt * 4.0;

  // 漫天飘雪
  for (let i = 0; i < SNOW_COUNT; i++) {
    const i3 = i * 3;
    snowPos[i3 + 1] -= snowSpeeds[i] * dt;
    snowPos[i3] += Math.sin(elapsed * 0.7 + snowPhases[i]) * 0.22 * dt;
    if (snowPos[i3 + 1] < -11) {
      snowPos[i3 + 1] = 11;
      snowPos[i3] = (Math.random() - 0.5) * 34;
    }
  }
  snowGeo.attributes.position.needsUpdate = true;

  composer.render();
}

animate();

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  composer.setSize(w, h);
  mainMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
  snowMat.uniforms.uPixelRatio.value = renderer.getPixelRatio();
});
