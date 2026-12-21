import * as THREE from 'three';

// ============================================================
// 5 套契合主题的 3D 全景天穹背景 + 远景氛围层（支持随 5 色自动联动或手动切换）
// 0: aurora  (极光星河夜幕 + 微光冰晶)
// 1: bokeh   (玫瑰星云晚霞 + 暖金柔焦大光斑)
// 2: forest  (北欧翡翠星穹 + 远景雪松剪影 + 金色流萤)
// 3: crystal (紫罗兰星云漩涡 + 悬浮半透明星河晶石群)
// 4: amber   (琥珀暖冬星穹 + 壁炉暖晕 + 上升金色火花)
// 5: pure    (纯净极夜深空)
// ============================================================

export const BG_MODES = [
  { id: 'auto',    label: '随色联动' },
  { id: 'aurora',  label: '星河极光' },
  { id: 'bokeh',   label: '星云焦外' },
  { id: 'forest',  label: '冬夜雪松' },
  { id: 'crystal', label: '晶石星穹' },
  { id: 'amber',   label: '暖冬琥珀' },
  { id: 'pure',    label: '纯净深空' }
];

const PALETTE_TO_BG_INDEX = {
  aurora: 0,
  rosegold: 1,
  emerald: 2,
  nebula: 3,
  amber: 4
};

const MODE_ID_TO_INDEX = {
  aurora: 0,
  bokeh: 1,
  forest: 2,
  crystal: 3,
  amber: 4,
  pure: 5
};

export function createBackgroundSystem(scene) {
  const group = new THREE.Group();
  scene.add(group);

  // 1. 全景天穹 Shader 球体
  const skyGeo = new THREE.SphereGeometry(82, 48, 32);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uTopColor: { value: new THREE.Color('#020614') },
      uMidColor: { value: new THREE.Color('#071936') },
      uHorizonColor: { value: new THREE.Color('#0c2d48') },
      uAccentColor: { value: new THREE.Color('#22d3ee') },
      uSecondaryColor: { value: new THREE.Color('#fbbf24') },
      uStyleWeights: { value: new THREE.Vector4(1, 0, 0, 0) }, // x:aurora, y:nebula/bokeh, z:forest, w:amber
      uPureDark: { value: 0 }
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uHorizonColor;
      uniform vec3 uAccentColor;
      uniform vec3 uSecondaryColor;
      uniform vec4 uStyleWeights;
      uniform float uPureDark;
      varying vec3 vWorldDir;

      // 简易平滑噪声
      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0); // 0=底部, 0.5=地平线, 1=天顶
        float azimuth = atan(dir.z, dir.x);

        // 基础天穹渐变
        vec3 col = mix(uHorizonColor, uMidColor, smoothstep(0.35, 0.62, h));
        col = mix(col, uTopColor, smoothstep(0.58, 0.95, h));

        // 细微深空繁星闪烁
        vec2 starUv = vec2(azimuth * 9.0, dir.y * 18.0);
        float st = hash(floor(starUv * 12.0));
        if (st > 0.986 && dir.y > -0.15) {
          float tw = 0.5 + 0.5 * sin(uTime * 2.5 + st * 120.0);
          col += vec3(0.55, 0.65, 0.8) * tw * 0.55;
        }

        // A. 极光幕布效果 (uStyleWeights.x)
        if (uStyleWeights.x > 0.01 && dir.y > -0.05) {
          float wave1 = sin(azimuth * 3.0 + uTime * 0.35 + sin(azimuth * 5.0 - uTime * 0.2) * 0.8);
          float wave2 = sin(azimuth * 6.0 - uTime * 0.28);
          float curtain = exp(-pow((dir.y - 0.28 - wave1 * 0.09), 2.0) * 26.0);
          float curtain2 = exp(-pow((dir.y - 0.38 - wave2 * 0.07), 2.0) * 34.0);
          float streak = 0.65 + 0.35 * sin(azimuth * 22.0 + uTime * 0.8);
          vec3 auroraCol = mix(uAccentColor, uSecondaryColor, curtain2 * 0.65);
          col += auroraCol * (curtain * 0.42 + curtain2 * 0.28) * streak * uStyleWeights.x;
        }

        // B. 星云霞光 / 赛博星轨漩涡 (uStyleWeights.y)
        if (uStyleWeights.y > 0.01) {
          vec2 nebUv = vec2(azimuth * 1.8 + uTime * 0.04, dir.y * 3.2);
          float n1 = noise(nebUv * 2.2);
          float n2 = noise(nebUv * 4.5 - uTime * 0.08);
          float cloud = smoothstep(0.32, 0.88, n1 * 0.65 + n2 * 0.35) * smoothstep(-0.25, 0.35, dir.y);
          col += mix(uAccentColor, uSecondaryColor, n2) * cloud * 0.34 * uStyleWeights.y;
        }

        // C. 北欧冬夜远景雪松森林剪影 + 翡翠星雾 (uStyleWeights.z)
        if (uStyleWeights.z > 0.01) {
          float treeFreq = azimuth * 18.0;
          float pine = abs(fract(treeFreq) - 0.5) * 2.0;
          float heightVar = 0.65 + 0.35 * sin(floor(treeFreq) * 13.7);
          float treeTop = -0.08 + (1.0 - pine) * 0.14 * heightVar;
          float mist = exp(-pow((dir.y + 0.02) * 7.5, 2.0));
          col += uAccentColor * mist * 0.22 * uStyleWeights.z;
          if (dir.y < treeTop && dir.y > -0.35) {
            col = mix(col, uTopColor * 0.35, 0.78 * uStyleWeights.z);
          }
        }

        // D. 暖冬琥珀壁炉底部暖晕 (uStyleWeights.w)
        if (uStyleWeights.w > 0.01) {
          float hearthGlow = exp(-pow((dir.y + 0.12) * 3.6, 2.0));
          float pulse = 0.88 + 0.12 * sin(uTime * 1.8);
          col += mix(uAccentColor, uSecondaryColor, 0.4) * hearthGlow * 0.36 * pulse * uStyleWeights.w;
        }

        // 纯净深空淡出权重
        col = mix(col, vec3(0.008, 0.01, 0.022), uPureDark);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });

  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  group.add(skyMesh);

  // 2. 远景悬浮星河晶石 / 微光冰晶群（在极光冰蓝与幻彩紫罗兰背景下浮现）
  const crystalGroup = new THREE.Group();
  group.add(crystalGroup);
  const crystalGeo = new THREE.OctahedronGeometry(0.85, 0);
  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#67e8f9'),
    emissive: new THREE.Color('#3b82f6'),
    emissiveIntensity: 0.45,
    roughness: 0.15,
    metalness: 0.2,
    transparent: true,
    opacity: 0.0
  });

  const crystals = [];
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + (i % 2) * 0.15;
    const dist = 16.5 + (i % 3) * 3.8;
    const m = new THREE.Mesh(crystalGeo, crystalMat);
    const y = -4.2 + (i % 4) * 2.1;
    m.position.set(Math.cos(a) * dist, y, Math.sin(a) * dist - 3);
    m.scale.set(0.55 + (i % 3) * 0.22, 1.35 + (i % 2) * 0.65, 0.55 + (i % 3) * 0.22);
    m.rotation.set((i % 3) * 0.2, a, (i % 2 - 0.5) * 0.35);
    crystalGroup.add(m);
    crystals.push({ mesh: m, baseY: y, phase: i * 0.9 });
  }

  // 3. 梦幻大焦外光斑 / 暖金流萤 / 琥珀火花粒子层
  const BOKEH_COUNT = 180;
  const bokehPos = new Float32Array(BOKEH_COUNT * 3);
  const bokehSizes = new Float32Array(BOKEH_COUNT);
  const bokehPhases = new Float32Array(BOKEH_COUNT);

  for (let i = 0; i < BOKEH_COUNT; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = 10 + Math.random() * 22;
    bokehPos[i * 3] = Math.cos(a) * r;
    bokehPos[i * 3 + 1] = -7 + Math.random() * 18;
    bokehPos[i * 3 + 2] = Math.sin(a) * r - 4;
    bokehSizes[i] = 10 + Math.random() * 26;
    bokehPhases[i] = Math.random() * Math.PI * 2;
  }

  const bokehGeo = new THREE.BufferGeometry();
  bokehGeo.setAttribute('position', new THREE.BufferAttribute(bokehPos, 3));
  bokehGeo.setAttribute('aSize', new THREE.BufferAttribute(bokehSizes, 1));
  bokehGeo.setAttribute('aPhase', new THREE.BufferAttribute(bokehPhases, 1));

  const bokehMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uColor1: { value: new THREE.Color('#fb7185') },
      uColor2: { value: new THREE.Color('#fde68a') },
      uOpacity: { value: 0.0 },
      uSizeScale: { value: 1.0 }
    },
    vertexShader: `
      attribute float aSize;
      attribute float aPhase;
      varying float vPhase;
      varying float vPulse;
      uniform float uTime;
      uniform float uSizeScale;
      void main() {
        vPhase = aPhase;
        vPulse = 0.55 + 0.45 * sin(uTime * 1.3 + aPhase);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uSizeScale * (16.0 / -mv.z) * (0.8 + 0.3 * vPulse);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: `
      varying float vPhase;
      varying float vPulse;
      uniform vec3 uColor1;
      uniform vec3 uColor2;
      uniform float uOpacity;
      void main() {
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv);
        if (d > 0.5) discard;
        // 柔焦镜头大光斑质感（中心柔亮 + 边缘微环）
        float softDisc = smoothstep(0.5, 0.12, d);
        float ring = smoothstep(0.32, 0.44, d) * smoothstep(0.5, 0.43, d);
        vec3 col = mix(uColor1, uColor2, fract(vPhase * 0.37));
        float alpha = (softDisc * 0.42 + ring * 0.35) * vPulse * uOpacity;
        gl_FragColor = vec4(col, alpha);
      }
    `
  });

  const bokehPoints = new THREE.Points(bokehGeo, bokehMat);
  group.add(bokehPoints);

  // 6 套预设背景目标参数
  const BG_PRESETS = [
    // 0: 星河极光 (Aurora)
    {
      top: '#010510', mid: '#05152e', horizon: '#092847',
      accent: '#22d3ee', secondary: '#38bdf8',
      weights: new THREE.Vector4(1.0, 0.15, 0.0, 0.0), pure: 0,
      crystalOp: 0.48, crystalCol: '#7dd3fc', crystalEmissive: '#0284c7',
      bokehOp: 0.18, bokehSize: 0.55, bokehC1: '#38bdf8', bokehC2: '#fde68a', riseSpeed: 0.18
    },
    // 1: 玫瑰星云焦外 (Rose Bokeh)
    {
      top: '#090208', mid: '#1f0818', horizon: '#361024',
      accent: '#fb7185', secondary: '#fde68a',
      weights: new THREE.Vector4(0.0, 0.95, 0.0, 0.25), pure: 0,
      crystalOp: 0.0, crystalCol: '#fda4af', crystalEmissive: '#e11d48',
      bokehOp: 0.62, bokehSize: 1.35, bokehC1: '#fb7185', bokehC2: '#fde68a', riseSpeed: 0.15
    },
    // 2: 冬夜雪松翡翠 (Emerald Forest)
    {
      top: '#010806', mid: '#041c15', horizon: '#082f22',
      accent: '#10b981', secondary: '#fbbf24',
      weights: new THREE.Vector4(0.35, 0.1, 1.0, 0.0), pure: 0,
      crystalOp: 0.0, crystalCol: '#34d399', crystalEmissive: '#059669',
      bokehOp: 0.38, bokehSize: 0.65, bokehC1: '#fcd34d', bokehC2: '#34d399', riseSpeed: 0.22
    },
    // 3: 晶石紫罗兰星穹 (Cyber Violet Crystal)
    {
      top: '#050111', mid: '#150630', horizon: '#260b4a',
      accent: '#a855f7', secondary: '#22d3ee',
      weights: new THREE.Vector4(0.25, 1.0, 0.0, 0.0), pure: 0,
      crystalOp: 0.68, crystalCol: '#e879f9', crystalEmissive: '#7c3aed',
      bokehOp: 0.32, bokehSize: 0.85, bokehC1: '#c084fc', bokehC2: '#22d3ee', riseSpeed: 0.2
    },
    // 4: 暖冬琥珀壁炉 (Warm Amber)
    {
      top: '#0c0401', mid: '#210c03', horizon: '#3b1605',
      accent: '#f59e0b', secondary: '#fb7185',
      weights: new THREE.Vector4(0.0, 0.35, 0.0, 1.0), pure: 0,
      crystalOp: 0.0, crystalCol: '#fbbf24', crystalEmissive: '#d97706',
      bokehOp: 0.58, bokehSize: 0.82, bokehC1: '#f59e0b', bokehC2: '#fef08a', riseSpeed: 0.85
    },
    // 5: 纯净深空 (Pure Dark)
    {
      top: '#010206', mid: '#02040a', horizon: '#030610',
      accent: '#38bdf8', secondary: '#fbbf24',
      weights: new THREE.Vector4(0, 0, 0, 0), pure: 0.92,
      crystalOp: 0.0, crystalCol: '#38bdf8', crystalEmissive: '#0284c7',
      bokehOp: 0.0, bokehSize: 0.5, bokehC1: '#ffffff', bokehC2: '#ffffff', riseSpeed: 0.1
    }
  ];

  let bgModeId = 'auto';
  let activePaletteKey = 'aurora';
  let targetPreset = BG_PRESETS[0];

  const cTop = new THREE.Color();
  const cMid = new THREE.Color();
  const cHor = new THREE.Color();
  const cAcc = new THREE.Color();
  const cSec = new THREE.Color();
  const cCry = new THREE.Color();
  const cCryEm = new THREE.Color();
  const cBk1 = new THREE.Color();
  const cBk2 = new THREE.Color();

  function refreshTarget() {
    const idx = bgModeId === 'auto'
      ? (PALETTE_TO_BG_INDEX[activePaletteKey] ?? 0)
      : (MODE_ID_TO_INDEX[bgModeId] ?? 0);
    targetPreset = BG_PRESETS[idx];
  }

  return {
    setPalette(paletteKey) {
      activePaletteKey = paletteKey;
      refreshTarget();
    },
    cycleBgMode() {
      const curIdx = BG_MODES.findIndex((m) => m.id === bgModeId);
      const next = BG_MODES[(curIdx + 1) % BG_MODES.length];
      bgModeId = next.id;
      refreshTarget();
      return next;
    },
    getBgMode() {
      return BG_MODES.find((m) => m.id === bgModeId) || BG_MODES[0];
    },
    update(dt, elapsed, dimFactor = 1.0) {
      const s = Math.min(1, dt * 2.8);
      skyMat.uniforms.uTime.value = elapsed;
      bokehMat.uniforms.uTime.value = elapsed;

      skyMat.uniforms.uTopColor.value.lerp(cTop.set(targetPreset.top), s);
      skyMat.uniforms.uMidColor.value.lerp(cMid.set(targetPreset.mid), s);
      skyMat.uniforms.uHorizonColor.value.lerp(cHor.set(targetPreset.horizon), s);
      skyMat.uniforms.uAccentColor.value.lerp(cAcc.set(targetPreset.accent), s);
      skyMat.uniforms.uSecondaryColor.value.lerp(cSec.set(targetPreset.secondary), s);
      skyMat.uniforms.uStyleWeights.value.lerp(targetPreset.weights, s);

      const targetPure = THREE.MathUtils.lerp(1.0, targetPreset.pure, dimFactor);
      skyMat.uniforms.uPureDark.value += (targetPure - skyMat.uniforms.uPureDark.value) * s;

      // 远景晶石群动画
      const wantCrystalOp = targetPreset.crystalOp * dimFactor;
      crystalMat.opacity += (wantCrystalOp - crystalMat.opacity) * s;
      crystalMat.color.lerp(cCry.set(targetPreset.crystalCol), s);
      crystalMat.emissive.lerp(cCryEm.set(targetPreset.crystalEmissive), s);
      crystalGroup.visible = crystalMat.opacity > 0.02;
      if (crystalGroup.visible) {
        crystalGroup.rotation.y = elapsed * 0.04;
        for (const item of crystals) {
          item.mesh.position.y = item.baseY + Math.sin(elapsed * 0.9 + item.phase) * 0.45;
          item.mesh.rotation.y += dt * 0.25;
        }
      }

      // 柔焦大光斑 / 暖冬上升火花动画
      const wantBokehOp = targetPreset.bokehOp * dimFactor;
      bokehMat.uniforms.uOpacity.value += (wantBokehOp - bokehMat.uniforms.uOpacity.value) * s;
      bokehMat.uniforms.uSizeScale.value += (targetPreset.bokehSize - bokehMat.uniforms.uSizeScale.value) * s;
      bokehMat.uniforms.uColor1.value.lerp(cBk1.set(targetPreset.bokehC1), s);
      bokehMat.uniforms.uColor2.value.lerp(cBk2.set(targetPreset.bokehC2), s);
      bokehPoints.visible = bokehMat.uniforms.uOpacity.value > 0.01;

      if (bokehPoints.visible) {
        for (let i = 0; i < BOKEH_COUNT; i++) {
          const i3 = i * 3;
          bokehPos[i3 + 1] += targetPreset.riseSpeed * dt;
          bokehPos[i3] += Math.sin(elapsed * 0.5 + bokehPhases[i]) * 0.15 * dt;
          if (bokehPos[i3 + 1] > 12) bokehPos[i3 + 1] = -8;
        }
        bokehGeo.attributes.position.needsUpdate = true;
      }
    }
  };
}
