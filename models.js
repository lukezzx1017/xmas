import * as THREE from 'three';

// ============================================================
// 0. 轻量几何体合并工具 & 程序化 PBR 摄影棚反射环境贴图
// ============================================================
function mergeBufferGeometries(geometries) {
  const nonIndexed = geometries.map((g) => (g.index ? g.toNonIndexed() : g));
  let totalVerts = 0;
  for (const g of nonIndexed) totalVerts += g.attributes.position.count;

  const posArr = new Float32Array(totalVerts * 3);
  const normArr = new Float32Array(totalVerts * 3);
  const hasUv = nonIndexed.every((g) => !!g.attributes.uv);
  const uvArr = hasUv ? new Float32Array(totalVerts * 2) : null;

  let offset = 0;
  for (const g of nonIndexed) {
    const count = g.attributes.position.count;
    posArr.set(g.attributes.position.array, offset * 3);
    if (g.attributes.normal) {
      normArr.set(g.attributes.normal.array, offset * 3);
    }
    if (hasUv && g.attributes.uv) {
      uvArr.set(g.attributes.uv.array, offset * 2);
    }
    offset += count;
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normArr, 3));
  if (uvArr) merged.setAttribute('uv', new THREE.BufferAttribute(uvArr, 2));
  return merged;
}

export function createStudioEnvMap(renderer) {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color('#0a1022');

  const addPanel = (color, intensity, pos, size) => {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(size[0], size[1]),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide })
    );
    m.position.set(pos[0], pos[1], pos[2]);
    m.lookAt(0, 0, 0);
    envScene.add(m);
  };

  addPanel('#fff7ed', 3.2, [0, 12, 8], [16, 10]);
  addPanel('#7dd3fc', 2.4, [-12, 5, -6], [12, 12]);
  addPanel('#fda4af', 2.2, [12, 4, -4], [12, 12]);
  addPanel('#fde68a', 2.0, [0, -10, 6], [14, 8]);

  const envRT = pmrem.fromScene(envScene, 0.04);
  pmrem.dispose();
  return envRT.texture;
}

// ============================================================
// 1. 双模态花瓣材质：赛博星河 Fresnel Shader (融合模式) & 水润丝绒 PBR (真实模式)
// ============================================================
export function createStellarPetalMaterial(coreColorHex, rimColorHex, opacity = 0.88) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uCoreColor: { value: new THREE.Color(coreColorHex) },
      uRimColor: { value: new THREE.Color(rimColorHex) },
      uTime: { value: 0 },
      uOpacity: { value: opacity }
    },
    vertexShader: `
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vNormal = normalize(normalMatrix * normal);
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: `
      uniform vec3 uCoreColor;
      uniform vec3 uRimColor;
      uniform float uTime;
      uniform float uOpacity;
      varying vec3 vNormal;
      varying vec3 vViewPos;
      varying vec2 vUv;

      void main() {
        vec3 N = normalize(vNormal);
        if (!gl_FrontFacing) N = -N;
        vec3 V = normalize(vViewPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.15);

        // 深邃星河花脉 + 精致发光描边（NormalBlending 防止多层叠加发白）
        float vein = 0.5 + 0.5 * sin(vUv.x * 16.0 + sin(vUv.y * 7.0) * 1.1);
        float shimmer = 0.90 + 0.10 * sin(uTime * 2.2 + vUv.y * 6.0);
        float edgeMask = smoothstep(0.41, 0.5, abs(vUv.x - 0.5)) + smoothstep(0.89, 1.0, vUv.y);
        float rimStrength = clamp(fresnel * 1.15 + edgeMask * 0.85, 0.0, 1.15);

        vec3 baseCol = mix(uCoreColor * (0.28 + 0.22 * vein), uRimColor * 1.15, clamp(rimStrength, 0.0, 1.0));
        float alpha = clamp((0.62 + rimStrength * 0.35) * uOpacity * shimmer, 0.0, 0.96);
        gl_FragColor = vec4(baseCol, alpha);
      }
    `,
    transparent: true,
    side: THREE.DoubleSide,
    depthWrite: true,
    blending: THREE.NormalBlending
  });
}

export function createRealisticPetalMaterial(baseHex, sheenHex) {
  return new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(baseHex),
    emissive: new THREE.Color(baseHex),
    emissiveIntensity: 0.18,
    roughness: 0.24,
    metalness: 0.05,
    clearcoat: 0.65,
    clearcoatRoughness: 0.18,
    sheen: 1.0,
    sheenRoughness: 0.35,
    sheenColor: new THREE.Color(sheenHex),
    side: THREE.DoubleSide
  });
}

// ============================================================
// 2. 弯曲曲面花瓣几何体（含严格 Math.max(0, v) 保护防止 NaN）
// ============================================================
export function createPetalGeometry(width = 0.8, length = 1.35, cupDepth = 0.28, ruffle = 0.06, segW = 12, segL = 16) {
  const geo = new THREE.PlaneGeometry(width, length, segW, segL);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const u = x / (width * 0.5);
    const v = Math.max(0, Math.min(1, (y + length * 0.5) / length));

    const profile = Math.sin(Math.pow(v, 0.78) * Math.PI) * (0.85 + 0.25 * Math.sin(v * Math.PI));
    const nx = x * profile;
    const ny = v * length;

    const cupZ = -cupDepth * (1 - u * u) * Math.sin(v * Math.PI * 0.92);
    const curlZ = Math.pow(v, 2.2) * cupDepth * 0.75;
    const waveZ = Math.sin(u * Math.PI * 2.5) * ruffle * Math.pow(v, 1.4);

    pos.setXYZ(i, nx, ny, cupZ + curlZ + waveZ);
  }
  geo.computeVertexNormals();
  return geo;
}

// ============================================================
// 3. 地面较浅颜色的芍药花型光印阵 + 同心星河涟漪（随 5 色实时联动变色）
// ============================================================
function createPeonyStampTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  const bgGrad = ctx.createRadialGradient(cx, cy, 10, cx, cy, 240);
  bgGrad.addColorStop(0, 'rgba(255, 250, 255, 0.24)');
  bgGrad.addColorStop(0.55, 'rgba(220, 238, 255, 0.10)');
  bgGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  const drawLayer = (petals, radius, innerR, rotOffset, alpha, lineWidth) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rotOffset);
    ctx.strokeStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.fillStyle = `rgba(245, 248, 255, ${alpha * 0.22})`;
    ctx.lineWidth = lineWidth;

    for (let i = 0; i < petals; i++) {
      const a = (i / petals) * Math.PI * 2;
      ctx.save();
      ctx.rotate(a);
      ctx.beginPath();
      ctx.moveTo(0, -innerR);
      ctx.bezierCurveTo(radius * 0.42, -radius * 0.45, radius * 0.36, -radius * 0.96, 0, -radius);
      ctx.bezierCurveTo(-radius * 0.36, -radius * 0.96, -radius * 0.42, -radius * 0.45, 0, -innerR);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  };

  drawLayer(12, 220, 48, 0.15, 0.45, 2.2);
  drawLayer(9, 160, 34, 0.45, 0.58, 2.0);
  drawLayer(6, 100, 18, 0.0, 0.72, 1.8);

  ctx.beginPath();
  ctx.arc(cx, cy, 14, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 245, 215, 0.7)';
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export function createGroundPeonyField() {
  const group = new THREE.Group();
  const stampTex = createPeonyStampTexture();

  const centerMat = new THREE.MeshBasicMaterial({
    map: stampTex,
    color: new THREE.Color('#dbeafe'),
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const centerStamp = new THREE.Mesh(new THREE.PlaneGeometry(8.6, 8.6), centerMat);
  centerStamp.rotation.x = -Math.PI / 2;
  centerStamp.position.y = -4.68;
  group.add(centerStamp);

  const stamps = [{ mesh: centerStamp, mat: centerMat, baseOp: 0.5, phase: 0, isPrimary: true }];
  for (let i = 0; i < 14; i++) {
    const ring = i < 6 ? 1 : 2;
    const angle = (i / (ring === 1 ? 6 : 8)) * Math.PI * 2 + ring * 0.5;
    const dist = ring === 1 ? 5.6 + (i % 2) * 0.85 : 9.5 + (i % 3) * 1.1;
    const size = ring === 1 ? 3.2 + (i % 3) * 0.45 : 2.6 + (i % 3) * 0.55;
    const mat = new THREE.MeshBasicMaterial({
      map: stampTex,
      color: new THREE.Color(i % 2 === 0 ? '#fce7f3' : '#e0f2fe'),
      transparent: true,
      opacity: 0.34,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = angle * 0.7;
    m.position.set(Math.cos(angle) * dist, -4.69 + (i % 3) * 0.005, Math.sin(angle) * dist);
    group.add(m);
    stamps.push({ mesh: m, mat, baseOp: ring === 1 ? 0.35 : 0.23, phase: i * 0.8, isPrimary: i % 2 === 0 });
  }

  const rings = [];
  for (let r = 0; r < 3; r++) {
    const rad = 2.6 + r * 2.25;
    const ringGeo = new THREE.RingGeometry(rad, rad + 0.06, 72);
    const ringMat = new THREE.MeshBasicMaterial({
      color: r === 0 ? '#fde68a' : '#93c5fd',
      transparent: true,
      opacity: 0.38 - r * 0.08,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const mesh = new THREE.Mesh(ringGeo, ringMat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.y = -4.66;
    group.add(mesh);
    rings.push({ mesh, mat: ringMat, baseOp: 0.38 - r * 0.08, idx: r });
  }

  return {
    group,
    stamps,
    rings,
    setThemeColors(floral1, floral2, accent) {
      stamps.forEach((s) => s.mat.color.copy(s.isPrimary ? floral1 : floral2));
      rings.forEach((r, idx) => r.mat.color.copy(idx === 0 ? accent : floral1));
    }
  };
}

// ============================================================
// 4. 开场 5 条 5 色盘旋上升光线丝带 & 根部拔节树干
// ============================================================
export function createFiveSpiralBeams() {
  const group = new THREE.Group();
  const beamColors = ['#38bdf8', '#fb7185', '#fbbf24', '#34d399', '#c084fc'];
  const beams = [];
  const segs = 220;

  for (let b = 0; b < 5; b++) {
    const pts = [];
    const baseAngle = (b / 5) * Math.PI * 2;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const angle = baseAngle + t * Math.PI * 5.2;
      const r = (1 - Math.pow(t, 0.88)) * 4.25 + 0.06;
      const y = -4.65 + t * 9.75;
      pts.push(new THREE.Vector3(Math.cos(angle) * r, y, Math.sin(angle) * r));
    }

    const curve = new THREE.CatmullRomCurve3(pts);
    const tubeGeo = new THREE.TubeGeometry(curve, segs, 0.052, 6, false);
    const totalIndices = tubeGeo.index ? tubeGeo.index.count : tubeGeo.attributes.position.count;
    tubeGeo.setDrawRange(0, 0);

    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(beamColors[b]),
      transparent: true,
      opacity: 0.92,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });

    const mesh = new THREE.Mesh(tubeGeo, mat);
    group.add(mesh);

    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 12),
      new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending })
    );
    head.visible = false;
    group.add(head);

    beams.push({ mesh, tubeGeo, totalIndices, curve, head, mat });
  }

  return {
    group,
    beams,
    setProgress(p) {
      const c = THREE.MathUtils.clamp(p, 0, 1);
      for (const b of beams) {
        b.tubeGeo.setDrawRange(0, Math.floor(c * b.totalIndices));
        if (c > 0.01 && c < 0.995) {
          b.head.visible = true;
          b.head.position.copy(b.curve.getPointAt(c));
        } else {
          b.head.visible = false;
        }
        b.mat.opacity = c < 0.99 ? 0.92 : 0.56;
      }
    }
  };
}

export function createGrowingTrunk() {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, -4.65, 0),
    new THREE.Vector3(0.08, -2.2, 0.05),
    new THREE.Vector3(-0.06, 0.6, -0.05),
    new THREE.Vector3(0.04, 3.0, 0.03),
    new THREE.Vector3(0, 5.05, 0)
  ]);
  const geo = new THREE.TubeGeometry(curve, 90, 0.14, 10, false);
  const totalIndices = geo.index ? geo.index.count : geo.attributes.position.count;
  geo.setDrawRange(0, 0);

  const mat = createStellarPetalMaterial('#1e3a8a', '#93c5fd', 0.95);
  const mesh = new THREE.Mesh(geo, mat);

  const tip = new THREE.Mesh(
    new THREE.SphereGeometry(0.18, 16, 16),
    new THREE.MeshBasicMaterial({ color: '#e0f2fe', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending })
  );
  tip.visible = false;

  const group = new THREE.Group();
  group.add(mesh);
  group.add(tip);

  return {
    group,
    mat,
    setProgress(p) {
      const c = THREE.MathUtils.clamp(p, 0, 1);
      geo.setDrawRange(0, Math.floor(c * totalIndices));
      if (c > 0.01 && c < 0.98) {
        tip.visible = true;
        tip.position.copy(curve.getPointAt(c));
      } else {
        tip.visible = false;
      }
    }
  };
}

// ============================================================
// 5. 3D “K 型花心”（立体发光 K + 环绕金色花蕊丝与花粉珠）
// ============================================================
export function createGlowingKHeart3D(scale = 1.0) {
  const group = new THREE.Group();

  const kMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#fffbeb'),
    emissive: new THREE.Color('#fbbf24'),
    emissiveIntensity: 1.45,
    metalness: 0.35,
    roughness: 0.15,
    clearcoat: 0.85
  });

  // 字母 K 三段胶囊精雕
  const stem = new THREE.Mesh(new THREE.CapsuleGeometry(0.088, 0.98, 8, 16), kMat);
  stem.position.set(-0.27, 0, 0);
  group.add(stem);

  const upperArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.68, 8, 16), kMat);
  upperArm.position.set(0.09, 0.26, 0);
  upperArm.rotation.z = -Math.PI * 0.26;
  group.add(upperArm);

  const lowerLeg = new THREE.Mesh(new THREE.CapsuleGeometry(0.078, 0.74, 8, 16), kMat);
  lowerLeg.position.set(0.11, -0.25, 0);
  lowerLeg.rotation.z = Math.PI * 0.24;
  group.add(lowerLeg);

  // 环绕 K 字生长的 24 根纤细金色花蕊丝 + 发光花粉金珠（构成真正的“K 型花心”）
  const filamentMat = new THREE.MeshBasicMaterial({ color: '#fde68a', transparent: true, opacity: 0.75 });
  const antherMat = new THREE.MeshStandardMaterial({
    color: '#fef08a',
    emissive: '#f59e0b',
    emissiveIntensity: 1.35,
    roughness: 0.2
  });
  const filGeo = new THREE.CylinderGeometry(0.008, 0.012, 0.52, 6);
  const antherGeo = new THREE.SphereGeometry(0.036, 8, 8);

  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const rad = 0.58 + (i % 2) * 0.14;
    const filHolder = new THREE.Group();
    filHolder.position.set(Math.cos(a) * rad, -0.1 + (i % 3) * 0.06, Math.sin(a) * rad * 0.75);
    filHolder.rotation.z = -Math.cos(a) * 0.28;
    filHolder.rotation.x = Math.sin(a) * 0.28;

    const fil = new THREE.Mesh(filGeo, filamentMat);
    fil.position.y = 0.24;
    filHolder.add(fil);

    const anther = new THREE.Mesh(antherGeo, antherMat);
    anther.position.y = 0.52;
    filHolder.add(anther);
    group.add(filHolder);
  }

  const glowLight = new THREE.PointLight('#fde68a', 1.6, 5.5);
  glowLight.position.set(0, 0.2, 0.35);
  group.add(glowLight);

  group.scale.setScalar(scale);
  return { group, material: kMat, antherMat, light: glowLight };
}

// ============================================================
// 6. 特写主角：同步放大盛开的芍药花苞 + “K 型花心”（兼容融合/真实/纯粒子 3 种视觉模式！）
// ============================================================
export function createHeroPeonyWithK() {
  const root = new THREE.Group();
  const meshFlowerGroup = new THREE.Group();
  root.add(meshFlowerGroup);

  const stellarMats = [];
  const realisticMats = [];
  const petalPivots = [];
  const petalMeshes = [];

  // 4 层共 34 片弯曲花瓣，中心留出深邃花蕊碗空间展示 K 型花心
  const layers = [
    { count: 6,  w: 0.72, l: 1.25, cup: 0.28, r: 0.55, closedTilt: 0.14, openTilt: 1.02, core: '#1e3a8a', rim: '#fde68a' },
    { count: 8,  w: 0.96, l: 1.58, cup: 0.30, r: 0.68, closedTilt: 0.19, openTilt: 1.22, core: '#2563eb', rim: '#fbcfe8' },
    { count: 10, w: 1.18, l: 1.88, cup: 0.28, r: 0.80, closedTilt: 0.24, openTilt: 1.38, core: '#1d4ed8', rim: '#7dd3fc' },
    { count: 10, w: 1.36, l: 2.12, cup: 0.24, r: 0.92, closedTilt: 0.28, openTilt: 1.54, core: '#1e3a8a', rim: '#fde68a' }
  ];

  layers.forEach((cfg, li) => {
    const geo = createPetalGeometry(cfg.w, cfg.l, cfg.cup, 0.08);
    const sMat = createStellarPetalMaterial(cfg.core, cfg.rim, 0.92);
    const rMat = createRealisticPetalMaterial(cfg.core, cfg.rim);
    stellarMats.push(sMat);
    realisticMats.push(rMat);

    for (let i = 0; i < cfg.count; i++) {
      const angle = (i / cfg.count) * Math.PI * 2 + li * 0.42;
      const holder = new THREE.Group();
      holder.rotation.y = angle;

      const pivot = new THREE.Group();
      pivot.position.set(0, li * 0.05, cfg.r);
      pivot.rotation.x = cfg.closedTilt;

      const mesh = new THREE.Mesh(geo, sMat);
      pivot.add(mesh);
      holder.add(pivot);
      meshFlowerGroup.add(holder);

      petalMeshes.push({ mesh, layerIdx: li });
      petalPivots.push({ pivot, layerIdx: li, closedTilt: cfg.closedTilt, openTilt: cfg.openTilt });
    }
  });

  // 躺在芍药中央的发光 3D “K 型花心”
  const kHeart = createGlowingKHeart3D(1.16);
  kHeart.group.position.set(0, 0.92, 0.08);
  kHeart.group.rotation.x = -0.56;
  meshFlowerGroup.add(kHeart.group);

  // ---------- 纯粒子模式专属：7,200 颗动态盛开粒子芍药 + 粒子 K 型花心 ----------
  const P_COUNT = 7200;
  const pClosed = new Float32Array(P_COUNT * 3);
  const pOpen = new Float32Array(P_COUNT * 3);
  const pCurrent = new Float32Array(P_COUNT * 3);
  const pCol = new Float32Array(P_COUNT * 3);
  const pIsK = new Uint8Array(P_COUNT);

  for (let i = 0; i < P_COUNT; i++) {
    const i3 = i * 3;
    if (i < 1800) {
      // 高密度粒子 "K 型花心"
      pIsK[i] = 1;
      const seg = Math.random();
      let kx = 0, ky = 0;
      const j = () => (Math.random() - 0.5) * 0.11;
      if (seg < 0.42) {
        kx = -0.45 + j();
        ky = (Math.random() - 0.5) * 1.65;
      } else if (seg < 0.71) {
        const t = Math.random();
        kx = -0.35 + t * 0.92 + j();
        ky = -0.02 + t * 0.88 + j();
      } else {
        const t = Math.random();
        kx = -0.20 + t * 0.82 + j();
        ky = 0.10 - t * 0.95 + j();
      }
      pClosed[i3] = kx * 0.25;
      pClosed[i3 + 1] = 0.5 + ky * 0.25;
      pClosed[i3 + 2] = 0;

      // 斜卧朝向镜头的开放坐标
      const tilt = -0.56;
      const cy = ky * Math.cos(tilt);
      const cz = ky * Math.sin(tilt);
      pOpen[i3] = kx * 1.05;
      pOpen[i3 + 1] = 1.05 + cy * 1.05;
      pOpen[i3 + 2] = 0.08 - cz * 1.05;
    } else {
      // 4 层粒子芍药花瓣（随盛开进度从花苞展开为盛放芍药）
      pIsK[i] = 0;
      const tier = i % 4;
      const petals = 6 + tier * 2;
      const a = Math.random() * Math.PI * 2;
      const u = Math.pow(Math.random(), 0.75);
      const wave = 0.5 + 0.5 * Math.sin(a * petals + tier);

      // 闭合花苞态
      const cr = 0.35 + Math.sin(u * Math.PI) * (0.45 + tier * 0.12);
      const cy = u * (1.35 + tier * 0.22);
      pClosed[i3] = Math.cos(a) * cr;
      pClosed[i3 + 1] = cy;
      pClosed[i3 + 2] = Math.sin(a) * cr;

      // 盛开花碗态
      const or = 0.55 + tier * 0.15 + u * (1.15 + tier * 0.42) * (0.76 + 0.28 * wave);
      const oy = 0.15 + Math.sin(u * Math.PI * 0.75) * (0.95 - tier * 0.16);
      pOpen[i3] = Math.cos(a) * or;
      pOpen[i3 + 1] = oy;
      pOpen[i3 + 2] = Math.sin(a) * or;
    }
  }

  const particlePeonyGeo = new THREE.BufferGeometry();
  particlePeonyGeo.setAttribute('position', new THREE.BufferAttribute(pCurrent, 3));
  particlePeonyGeo.setAttribute('color', new THREE.BufferAttribute(pCol, 3));
  const particlePeonyMat = new THREE.PointsMaterial({
    size: 0.068,
    vertexColors: true,
    transparent: true,
    opacity: 0.92,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const particlePeonyPoints = new THREE.Points(particlePeonyGeo, particlePeonyMat);
  particlePeonyPoints.visible = false;
  root.add(particlePeonyPoints);

  // 上升星尘微粒
  const dustCount = 260;
  const dustPos = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const a = Math.random() * Math.PI * 2;
    const rad = 0.3 + Math.random() * 1.8;
    dustPos[i * 3] = Math.cos(a) * rad;
    dustPos[i * 3 + 1] = 0.3 + Math.random() * 2.0;
    dustPos[i * 3 + 2] = Math.sin(a) * rad;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dustMat = new THREE.PointsMaterial({
    color: '#fde68a',
    size: 0.075,
    transparent: true,
    opacity: 0.7,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  root.add(dustPoints);

  let currentVisualStyle = 'hybrid';

  return {
    group: root,
    setVisualStyle(style) {
      currentVisualStyle = style;
      if (style === 'particle') {
        meshFlowerGroup.visible = false;
        particlePeonyPoints.visible = true;
      } else {
        meshFlowerGroup.visible = true;
        particlePeonyPoints.visible = false;
        for (const item of petalMeshes) {
          item.mesh.material = style === 'realistic' ? realisticMats[item.layerIdx] : stellarMats[item.layerIdx];
        }
      }
    },
    setBloom(progress) {
      const p = THREE.MathUtils.clamp(progress, 0, 1);

      // 放大效果：花苞在镜头推进的同时自身也从含苞小巧状态舒展放大
      const growScale = 0.62 + 0.42 * (1 - Math.pow(1 - p, 2.5));
      root.scale.setScalar(growScale);

      // 实体花瓣错峰舒展
      for (const item of petalPivots) {
        const delay = (3 - item.layerIdx) * 0.12;
        const localP = THREE.MathUtils.clamp((p - delay) / (1 - delay), 0, 1);
        const eased = 1 - Math.pow(1 - localP, 3);
        item.pivot.rotation.x = THREE.MathUtils.lerp(item.closedTilt, item.openTilt, eased);
      }

      const kAppear = THREE.MathUtils.smoothstep(p, 0.2, 0.88);
      kHeart.group.scale.setScalar(0.25 + 0.98 * kAppear);
      kHeart.group.position.y = 0.52 + 0.56 * kAppear;
      kHeart.material.emissiveIntensity = 0.4 + 1.15 * kAppear;
      kHeart.light.intensity = 0.3 + 1.25 * kAppear;
      dustMat.opacity = 0.18 + 0.55 * kAppear;

      // 同步更新纯粒子模式下的花瓣与 K 型花心绽放插值
      if (currentVisualStyle === 'particle') {
        const eased = 1 - Math.pow(1 - p, 2.6);
        for (let i = 0; i < P_COUNT * 3; i++) {
          pCurrent[i] = pClosed[i] + (pOpen[i] - pClosed[i]) * eased;
        }
        particlePeonyGeo.attributes.position.needsUpdate = true;
      }
    },
    setColors(coreHex, rimHex, kHex) {
      stellarMats.forEach((m) => {
        m.uniforms.uCoreColor.value.set(coreHex);
        m.uniforms.uRimColor.value.set(rimHex);
      });
      realisticMats.forEach((m) => {
        m.color.set(coreHex).lerp(new THREE.Color(rimHex), 0.32);
        m.emissive.set(coreHex);
        m.sheenColor.set(rimHex);
      });
      kHeart.material.emissive.set(kHex);
      kHeart.antherMat.emissive.set(kHex);
      kHeart.light.color.set(kHex);
      dustMat.color.set(kHex);

      const cPetal1 = new THREE.Color(coreHex).lerp(new THREE.Color('#ffffff'), 0.22);
      const cPetal2 = new THREE.Color(rimHex);
      const cK = new THREE.Color(kHex).lerp(new THREE.Color('#ffffff'), 0.35);
      const tmp = new THREE.Color();
      for (let i = 0; i < P_COUNT; i++) {
        const i3 = i * 3;
        if (pIsK[i]) {
          pCol[i3] = cK.r; pCol[i3 + 1] = cK.g; pCol[i3 + 2] = cK.b;
        } else {
          tmp.lerpColors(cPetal1, cPetal2, (i % 37) / 37);
          pCol[i3] = tmp.r; pCol[i3 + 1] = tmp.g; pCol[i3 + 2] = tmp.b;
        }
      }
      particlePeonyGeo.attributes.color.needsUpdate = true;
    },
    updateTime(t) {
      stellarMats.forEach((m) => { m.uniforms.uTime.value = t; });
      dustPoints.rotation.y = t * 0.35;
      kHeart.group.rotation.z = Math.sin(t * 1.4) * 0.05;
    }
  };
}

// ============================================================
// 7. 圣诞树实质挂饰 + 真实模式层叠雪松枝叶（支持 3 种视觉模式切换）
// ============================================================
function createKGiftTexture(bgHex, ribbonHex) {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');

  const g = ctx.createLinearGradient(0, 0, 256, 256);
  g.addColorStop(0, bgHex);
  g.addColorStop(1, '#111827');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  ctx.fillStyle = ribbonHex;
  ctx.fillRect(114, 0, 28, 256);
  ctx.fillRect(0, 114, 256, 28);

  ctx.beginPath();
  ctx.arc(128, 128, 56, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.8)';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#fde68a';
  ctx.stroke();

  ctx.fillStyle = '#fef3c7';
  ctx.font = 'bold italic 74px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('K', 128, 132);

  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

export function createTreeDecorations() {
  const group = new THREE.Group();
  const clickableBuds = [];
  const animItems = [];
  const petalSwaps = []; // { mesh, stellarMat, realisticMat }
  const stellarMats = [];

  // 真实模式专属：层叠绒感/晶莹雪松树冠层 + 顶星水晶实体
  const realisticTreeBody = new THREE.Group();
  realisticTreeBody.visible = false;
  const pineMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#0d4a38'),
    emissive: new THREE.Color('#06281e'),
    emissiveIntensity: 0.35,
    roughness: 0.52,
    metalness: 0.12,
    sheen: 0.85,
    sheenColor: new THREE.Color('#6ee7b7')
  });
  for (let t = 0; t < 6; t++) {
    const frac = t / 6;
    const coneR = (1 - frac * 0.78) * 3.85;
    const coneH = 2.35 - frac * 0.18;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(coneR, coneH, 28, 1, true), pineMat);
    cone.position.y = -3.45 + t * 1.42;
    realisticTreeBody.add(cone);
  }
  const realStar = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.58, 0),
    new THREE.MeshPhysicalMaterial({
      color: '#fffbeb',
      emissive: '#fbbf24',
      emissiveIntensity: 1.6,
      metalness: 0.4,
      roughness: 0.1,
      clearcoat: 1.0
    })
  );
  realStar.position.y = 5.2;
  realisticTreeBody.add(realStar);
  group.add(realisticTreeBody);

  // 实体装饰容器（在纯粒子模式下隐藏，但保留 clickableBuds 隐形碰撞球可点击！）
  const solidVisualsGroup = new THREE.Group();
  const hitTargetsGroup = new THREE.Group();
  group.add(solidVisualsGroup);
  group.add(hitTargetsGroup);

  const giftThemes = [
    ['#f43f5e', '#fde68a'],
    ['#38bdf8', '#fef08a'],
    ['#a855f7', '#f9a8d4'],
    ['#10b981', '#fcd34d'],
    ['#f59e0b', '#ffffff']
  ];

  const miniPetalGeo = createPetalGeometry(0.28, 0.48, 0.14, 0.03);
  const tulipPetalGeo = createPetalGeometry(0.22, 0.56, 0.15, 0.02);
  const boxGeo = new THREE.BoxGeometry(0.56, 0.56, 0.56);

  // A. 10 个五颜六色的 "K" 芍药花型礼盒
  for (let i = 0; i < 10; i++) {
    const [bgHex, ribHex] = giftThemes[i % giftThemes.length];
    const tex = createKGiftTexture(bgHex, ribHex);
    const boxMat = new THREE.MeshPhysicalMaterial({
      map: tex,
      emissive: new THREE.Color(bgHex),
      emissiveIntensity: 0.35,
      roughness: 0.22,
      metalness: 0.35,
      clearcoat: 0.6
    });

    const giftGroup = new THREE.Group();
    giftGroup.add(new THREE.Mesh(boxGeo, boxMat));

    const sBow = createStellarPetalMaterial(bgHex, ribHex, 0.9);
    const rBow = createRealisticPetalMaterial(bgHex, ribHex);
    stellarMats.push(sBow);

    for (let p = 0; p < 6; p++) {
      const a = (p / 6) * Math.PI * 2;
      const petal = new THREE.Mesh(miniPetalGeo, sBow);
      petal.position.set(Math.cos(a) * 0.08, 0.28, Math.sin(a) * 0.08);
      petal.rotation.y = -a + Math.PI / 2;
      petal.rotation.x = 0.85;
      petal.scale.setScalar(0.75);
      giftGroup.add(petal);
      petalSwaps.push({ mesh: petal, sMat: sBow, rMat: rBow });
    }

    const h = 0.08 + (i / 10) * 0.66;
    const angle = i * 2.15 + 0.3;
    const r = (1 - h) * 3.85 + 0.38;
    giftGroup.position.set(Math.cos(angle) * r, -4.35 + h * 8.6, Math.sin(angle) * r);
    giftGroup.rotation.y = -angle;
    giftGroup.scale.setScalar(0.85 + (1 - h) * 0.32);

    solidVisualsGroup.add(giftGroup);
    animItems.push({ obj: giftGroup, baseY: giftGroup.position.y, phase: i * 1.1 });
  }

  // B. 10 朵实质性 3D 郁金香
  const tulipColors = [
    ['#fb7185', '#fde68a'],
    ['#38bdf8', '#e0f2fe'],
    ['#c084fc', '#f5d0fe'],
    ['#f59e0b', '#fef08a']
  ];
  const tulipSpots = [];
  for (let i = 0; i < 10; i++) {
    const [c1, c2] = tulipColors[i % tulipColors.length];
    const sMat = createStellarPetalMaterial(c1, c2, 0.92);
    const rMat = createRealisticPetalMaterial(c1, c2);
    stellarMats.push(sMat);

    const tulip = new THREE.Group();
    for (let p = 0; p < 6; p++) {
      const a = (p / 6) * Math.PI * 2;
      const mesh = new THREE.Mesh(tulipPetalGeo, sMat);
      mesh.rotation.y = a;
      mesh.rotation.x = 0.28 + (p % 2) * 0.1;
      tulip.add(mesh);
      petalSwaps.push({ mesh, sMat, rMat });
    }

    const h = 0.12 + (i / 10) * 0.72;
    const angle = i * 2.5 + 1.2;
    const r = (1 - h) * 3.9 + 0.36;
    const pos = [Math.cos(angle) * r, -4.3 + h * 8.8, Math.sin(angle) * r];
    tulip.position.set(pos[0], pos[1], pos[2]);
    tulip.rotation.z = Math.cos(angle) * 0.35;
    tulip.rotation.x = Math.sin(angle) * 0.35;
    tulip.scale.setScalar(0.95 + (1 - h) * 0.38);

    solidVisualsGroup.add(tulip);
    tulipSpots.push(pos);
    animItems.push({ obj: tulip, baseY: tulip.position.y, phase: i * 0.9 + 2 });
  }

  // C. 8 朵可点击发光芍药花苞
  const budSpots = [];
  for (let i = 0; i < 8; i++) {
    const bud = new THREE.Group();
    const cCore = i % 2 === 0 ? '#ec4899' : '#6366f1';
    const sMat = createStellarPetalMaterial(cCore, '#fde68a', 0.96);
    const rMat = createRealisticPetalMaterial(cCore, '#fde68a');
    stellarMats.push(sMat);

    for (let p = 0; p < 8; p++) {
      const a = (p / 8) * Math.PI * 2;
      const mesh = new THREE.Mesh(miniPetalGeo, sMat);
      mesh.rotation.y = a;
      mesh.rotation.x = 0.22 + (p % 2) * 0.12;
      mesh.scale.setScalar(1.38);
      bud.add(mesh);
      petalSwaps.push({ mesh, sMat, rMat });
    }

    const coreDot = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 12, 12),
      new THREE.MeshBasicMaterial({ color: '#fef08a', transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending })
    );
    coreDot.position.y = 0.28;
    bud.add(coreDot);

    const h = 0.16 + (i / 8) * 0.64;
    const angle = i * 2.35 + 0.85;
    const r = (1 - h) * 3.85 + 0.46;
    const pos = [Math.cos(angle) * r, -4.1 + h * 8.6, Math.sin(angle) * r];
    bud.position.set(pos[0], pos[1], pos[2]);
    bud.scale.setScalar(1.0 + (1 - h) * 0.28);

    solidVisualsGroup.add(bud);
    budSpots.push(pos);
    animItems.push({ obj: bud, baseY: bud.position.y, phase: i * 1.4, isBud: true });

    // 独立放在 hitTargetsGroup 中的大碰撞球：即使在纯粒子模式下点击花苞位置依然能放大进入花中 K！
    const hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.68, 10, 10),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitSphere.position.set(pos[0], pos[1] + 0.25, pos[2]);
    hitSphere.userData.isPeonyBud = true;
    hitTargetsGroup.add(hitSphere);
    clickableBuds.push(hitSphere);
  }

  // D. 28 颗精致圣诞挂饰（镜面电镀玻璃球 + 切割水晶星芒吊坠）
  const ballGeo = new THREE.SphereGeometry(0.18, 18, 18);
  const starGeo = new THREE.OctahedronGeometry(0.23, 0);
  const ornamentColors = ['#fbbf24', '#38bdf8', '#fb7185', '#34d399', '#e879f9', '#f59e0b'];

  for (let i = 0; i < 28; i++) {
    const col = ornamentColors[i % ornamentColors.length];
    const isStar = i % 3 === 0;
    const mat = new THREE.MeshPhysicalMaterial({
      color: col,
      emissive: col,
      emissiveIntensity: isStar ? 0.95 : 0.55,
      metalness: 0.78,
      roughness: 0.1,
      clearcoat: 1.0
    });
    const mesh = new THREE.Mesh(isStar ? starGeo : ballGeo, mat);

    const h = 0.06 + (i / 28) * 0.86;
    const angle = i * 1.62 + 0.2;
    const r = (1 - h) * 4.05 + 0.25;
    mesh.position.set(Math.cos(angle) * r, -4.4 + h * 9.1, Math.sin(angle) * r);
    solidVisualsGroup.add(mesh);
    animItems.push({ obj: mesh, baseY: mesh.position.y, phase: i * 0.7, spin: isStar });
  }

  let visualStyle = 'hybrid';

  return {
    group,
    clickableBuds,
    tulipSpots,
    budSpots,
    setVisualStyle(style) {
      visualStyle = style;
      if (style === 'particle') {
        solidVisualsGroup.visible = false;
        realisticTreeBody.visible = false;
      } else if (style === 'realistic') {
        solidVisualsGroup.visible = true;
        realisticTreeBody.visible = true;
        for (const sw of petalSwaps) sw.mesh.material = sw.rMat;
      } else {
        solidVisualsGroup.visible = true;
        realisticTreeBody.visible = false;
        for (const sw of petalSwaps) sw.mesh.material = sw.sMat;
      }
    },
    setPineTint(primaryColor, secondaryColor) {
      pineMat.color.copy(primaryColor).multiplyScalar(0.38);
      pineMat.sheenColor.copy(secondaryColor);
    },
    update(t, revealScale) {
      group.scale.setScalar(Math.max(0.0001, revealScale));
      group.visible = revealScale > 0.01;
      for (const m of stellarMats) m.uniforms.uTime.value = t;
      realStar.rotation.y = t * 0.8;
      if (visualStyle !== 'particle') {
        for (const item of animItems) {
          item.obj.position.y = item.baseY + Math.sin(t * 1.8 + item.phase) * 0.06;
          if (item.spin) item.obj.rotation.y = t * 1.2 + item.phase;
          if (item.isBud) {
            const pulse = 1 + Math.sin(t * 3.0 + item.phase) * 0.09;
            item.obj.children[item.obj.children.length - 1].scale.setScalar(pulse);
          }
        }
      }
    }
  };
}

// ============================================================
// 8. 升级版多元素 3D 旋转爆开系统（InstancedMesh 60fps 丝滑飞舞）
// 包含：1. 发光 K 小块 | 2. 音符小块 | 3. 郁金香小块 | 4. 芍药花小块 | 5. 五颜六色绚丽小方块
// ============================================================
function buildMiniKGeometry() {
  const stem = new THREE.BoxGeometry(0.11, 0.68, 0.11);
  stem.translate(-0.16, 0, 0);

  const up = new THREE.BoxGeometry(0.1, 0.46, 0.1);
  up.rotateZ(-Math.PI * 0.25);
  up.translate(0.06, 0.16, 0);

  const low = new THREE.BoxGeometry(0.1, 0.48, 0.1);
  low.rotateZ(Math.PI * 0.24);
  low.translate(0.07, -0.16, 0);

  return mergeBufferGeometries([stem, up, low]);
}

function buildMiniNoteGeometry() {
  const head = new THREE.SphereGeometry(0.13, 10, 8);
  head.scale(1.2, 0.85, 0.7);
  head.translate(-0.08, -0.22, 0);

  const stem = new THREE.CylinderGeometry(0.028, 0.028, 0.56, 6);
  stem.translate(0.04, 0.05, 0);

  const flag = new THREE.BoxGeometry(0.22, 0.09, 0.04);
  flag.rotateZ(-0.38);
  flag.translate(0.14, 0.28, 0);

  return mergeBufferGeometries([head, stem, flag]);
}

function buildMiniTulipGeometry() {
  const parts = [];
  const basePetal = createPetalGeometry(0.22, 0.46, 0.12, 0.02, 6, 8);
  for (let i = 0; i < 6; i++) {
    const g = basePetal.clone();
    g.rotateX(0.32);
    g.rotateY((i / 6) * Math.PI * 2);
    g.translate(0, -0.2, 0);
    parts.push(g);
  }
  return mergeBufferGeometries(parts);
}

function buildMiniPeonyGeometry() {
  const parts = [];
  const basePetal = createPetalGeometry(0.24, 0.42, 0.1, 0.03, 6, 8);
  for (let tier = 0; tier < 2; tier++) {
    const cnt = tier === 0 ? 5 : 7;
    for (let i = 0; i < cnt; i++) {
      const g = basePetal.clone();
      g.rotateX(0.55 + tier * 0.42);
      g.rotateY((i / cnt) * Math.PI * 2 + tier * 0.4);
      parts.push(g);
    }
  }
  return mergeBufferGeometries(parts);
}

export function createExplosionClusters() {
  const group = new THREE.Group();

  const specs = [
    { name: 'k',      count: 34,  geo: buildMiniKGeometry(),     baseScale: 0.78 },
    { name: 'note',   count: 38,  geo: buildMiniNoteGeometry(),  baseScale: 0.85 },
    { name: 'tulip',  count: 34,  geo: buildMiniTulipGeometry(), baseScale: 0.92 },
    { name: 'peony',  count: 30,  geo: buildMiniPeonyGeometry(), baseScale: 0.88 },
    { name: 'cube',   count: 130, geo: new THREE.BoxGeometry(0.34, 0.34, 0.34), baseScale: 0.82 }
  ];

  // 五颜六色绚丽色彩池（参考视频爆开时的缤纷糖果星河块）
  const candyHexes = [
    '#fb7185', '#38bdf8', '#fbbf24', '#34d399',
    '#c084fc', '#f472b6', '#22d3ee', '#f97316',
    '#fde047', '#a78bfa'
  ];
  const candyColors = candyHexes.map((h) => new THREE.Color(h));

  const sharedMat = new THREE.MeshPhysicalMaterial({
    color: '#ffffff',
    emissive: '#ffffff',
    emissiveIntensity: 0.25,
    roughness: 0.22,
    metalness: 0.25,
    clearcoat: 0.65
  });

  const batches = [];
  const dummy = new THREE.Object3D();

  for (const spec of specs) {
    const inst = new THREE.InstancedMesh(spec.geo, sharedMat, spec.count);
    inst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

    const items = [];
    for (let i = 0; i < spec.count; i++) {
      // 圣诞树内的收纳起点
      const h = Math.random();
      const ta = Math.random() * Math.PI * 2;
      const tr = (1 - h) * 3.1 * Math.random();
      const origin = new THREE.Vector3(Math.cos(ta) * tr, -4.2 + h * 8.6, Math.sin(ta) * tr);

      // 爆开后的 3D 星海分布坐标
      const u = Math.random();
      const v = Math.random();
      const theta = u * Math.PI * 2;
      const phi = Math.acos(2 * v - 1);
      const rad = 3.2 + Math.pow(Math.random(), 0.65) * 11.8;
      const target = new THREE.Vector3(
        rad * Math.sin(phi) * Math.cos(theta),
        rad * Math.cos(phi) * 0.76,
        rad * Math.sin(phi) * Math.sin(theta)
      );

      const scale = spec.baseScale * (0.65 + Math.random() * 0.75);
      const rotSpeed = new THREE.Vector3(
        (Math.random() - 0.5) * 2.4,
        (Math.random() - 0.5) * 2.4,
        (Math.random() - 0.5) * 2.4
      );
      const rot = new THREE.Euler(Math.random() * 6, Math.random() * 6, Math.random() * 6);

      const col = candyColors[(i + spec.count) % candyColors.length];
      inst.setColorAt(i, col);

      items.push({
        origin,
        target,
        current: origin.clone(),
        scale,
        curScale: 0.001,
        rot,
        rotSpeed,
        phase: Math.random() * Math.PI * 2
      });

      dummy.position.copy(origin);
      dummy.scale.setScalar(0.001);
      dummy.updateMatrix();
      inst.setMatrixAt(i, dummy.matrix);
    }

    if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
    group.add(inst);
    batches.push({ inst, items });
  }

  let explodeBlend = 0;

  return {
    group,
    update(dt, elapsed, isExplode) {
      const want = isExplode ? 1 : 0;
      explodeBlend += (want - explodeBlend) * Math.min(1, dt * 4.2);
      group.visible = explodeBlend > 0.01;
      if (!group.visible) return;

      const posLerp = Math.min(1, dt * (isExplode ? 3.8 : 5.2));
      for (const batch of batches) {
        const { inst, items } = batch;
        for (let i = 0; i < items.length; i++) {
          const it = items[i];
          const dest = isExplode ? it.target : it.origin;
          it.current.lerp(dest, posLerp);

          // 爆开悬浮微动 + 三轴独立自转
          it.rot.x += it.rotSpeed.x * dt;
          it.rot.y += it.rotSpeed.y * dt;
          it.rot.z += it.rotSpeed.z * dt;

          const floatY = Math.sin(elapsed * 1.4 + it.phase) * 0.22 * explodeBlend;
          dummy.position.set(it.current.x, it.current.y + floatY, it.current.z);
          dummy.rotation.copy(it.rot);

          const wantScale = isExplode ? it.scale : 0.001;
          it.curScale += (wantScale - it.curScale) * posLerp;
          dummy.scale.setScalar(Math.max(0.001, it.curScale));
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        }
        inst.instanceMatrix.needsUpdate = true;
      }
    }
  };
}
