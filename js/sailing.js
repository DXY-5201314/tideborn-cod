import * as THREE from 'three';
import { resolveCapsuleVsBVH, sampleGround } from './physics.js';
import { disposeSceneGroup } from './mapLoader.js';

const FISH_SPECIES = [
  // 普通 (Common)
  { id: 'mackerel', name: '青岛鲅鱼', en: 'Spanish Mackerel', rarity: 'common', minKg: 1.2, maxKg: 4.5, cmPerKg: 26, pts: 100, color: 0x4b7fa8, belly: 0xdce8f0, pull: 0.7 },
  { id: 'croaker', name: '小黄花鱼', en: 'Yellow Croaker', rarity: 'common', minKg: 0.4, maxKg: 1.5, cmPerKg: 42, pts: 80, color: 0xd9a843, belly: 0xf7e19c, pull: 0.55 },
  { id: 'seabream', name: '真鲷', en: 'Red Seabream', rarity: 'common', minKg: 0.8, maxKg: 3.6, cmPerKg: 28, pts: 120, color: 0xd96e62, belly: 0xf7dedb, pull: 0.75 },
  { id: 'seabass', name: '海鲈鱼', en: 'Sea Bass', rarity: 'common', minKg: 1.0, maxKg: 4.8, cmPerKg: 24, pts: 130, color: 0x6f8591, belly: 0xe6edf0, pull: 0.82 },
  { id: 'rockfish', name: '黑头鱼', en: 'Black Rockfish', rarity: 'common', minKg: 0.5, maxKg: 2.2, cmPerKg: 31, pts: 90, color: 0x3b4245, belly: 0xaab0b3, pull: 0.65 },
  // 稀有 (Rare)
  { id: 'turbot', name: '多宝鱼', en: 'Turbot', rarity: 'rare', minKg: 1.4, maxKg: 5.5, cmPerKg: 22, pts: 240, color: 0x7d6d58, belly: 0xe8e1d5, pull: 0.92 },
  { id: 'ribbonfish', name: '东海带鱼', en: 'Hairtail', rarity: 'rare', minKg: 0.9, maxKg: 3.2, cmPerKg: 48, pts: 220, color: 0xbac7d1, belly: 0xffffff, pull: 0.9 },
  { id: 'eel', name: '星康海鳗', en: 'Conger Eel', rarity: 'rare', minKg: 1.5, maxKg: 6.2, cmPerKg: 35, pts: 280, color: 0x5c5b4b, belly: 0xd4d1bd, pull: 1.05 },
  { id: 'grouper', name: '赤点石斑鱼', en: 'Red Grouper', rarity: 'rare', minKg: 2.0, maxKg: 7.5, cmPerKg: 21, pts: 340, color: 0xa84f39, belly: 0xf2cfc2, pull: 1.1 },
  // 史诗 (Epic)
  { id: 'tuna', name: '蓝鳍金枪鱼', en: 'Bluefin Tuna', rarity: 'epic', minKg: 18, maxKg: 68, cmPerKg: 5.8, pts: 750, color: 0x1d4f8a, belly: 0xdbe8f7, pull: 1.38 },
  { id: 'sailfish', name: '太平洋旗鱼', en: 'Indo-Pacific Sailfish', rarity: 'epic', minKg: 14, maxKg: 52, cmPerKg: 7.5, pts: 860, color: 0x1d6896, belly: 0xd9edf7, pull: 1.45 },
  // 传说 (Legendary)
  { id: 'goliath', name: '深海巨型龙趸王', en: 'Giant Grouper King', rarity: 'legendary', minKg: 42, maxKg: 138, cmPerKg: 3.2, pts: 1800, color: 0xc9922c, belly: 0xfae6b1, pull: 1.68 }
];

export const RARITY_INFO = {
  common: { label: '普通', color: '#cfe0e8' },
  rare: { label: '稀有', color: '#4ad4e5' },
  epic: { label: '史诗', color: '#c485ff' },
  legendary: { label: '传说', color: '#f5b841' }
};

export const ALL_FISH_SPECIES = FISH_SPECIES;

const TELEGRAPH_LABELS = { '-1': '倒车', '0': '停车', '1': '慢速', '2': '巡航', '3': '全速' };

function buildSkyDome(ship) {
  const geo = new THREE.SphereGeometry(3200, 32, 16);
  const sunDir = new THREE.Vector3(...ship.sunPos).normalize();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(ship.skyTop) },
      horizonColor: { value: new THREE.Color(ship.skyHorizon) },
      sunDir: { value: sunDir },
      sunColor: { value: new THREE.Color(ship.sunColor) }
    },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      varying vec3 vDir;
      void main() {
        vec3 d = normalize(vDir);
        float h = clamp(d.y * 0.92 + 0.08, 0.0, 1.0);
        vec3 col = mix(horizonColor, topColor, pow(h, 0.56));
        float sunAmt = max(dot(d, normalize(sunDir)), 0.0);
        col += sunColor * pow(sunAmt, 14.0) * 0.25;
        col += sunColor * smoothstep(0.9985, 0.9996, sunAmt) * 1.1;
        float cloud = sin(d.x * 10.0 + d.z * 8.0) * sin(d.z * 12.0 - d.x * 4.0);
        float cmask = smoothstep(0.18, 0.65, cloud) * smoothstep(0.03, 0.3, d.y) * (1.0 - smoothstep(0.55, 0.9, d.y));
        col = mix(col, vec3(0.98, 0.99, 1.0), cmask * 0.22);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  return m;
}

function buildEndlessOcean(ship) {
  const geo = new THREE.PlaneGeometry(5200, 5200, 110, 110);
  const sunDir = new THREE.Vector3(...ship.sunPos).normalize();
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uOffset: { value: new THREE.Vector2(0, 0) },
      uDeep: { value: new THREE.Color(0x0a3958) },
      uShallow: { value: new THREE.Color(0x217a99) },
      uFog: { value: new THREE.Color(ship.fogColor) },
      uSunDir: { value: sunDir }
    },
    vertexShader: `
      uniform float uTime;
      uniform vec2 uOffset;
      varying vec3 vW;
      varying float vWave;
      varying vec3 vN;
      void main() {
        vec3 p = position;
        float wx = p.x + uOffset.x;
        float wz = -p.y + uOffset.y;
        float w1 = sin(wx * 0.042 + uTime * 1.15) * 0.42;
        float w2 = sin(wz * 0.068 - uTime * 0.9) * 0.26;
        float w3 = sin((wx + wz) * 0.022 + uTime * 0.55) * 0.36;
        p.z += w1 + w2 + w3;
        float dx = cos(wx * 0.042 + uTime * 1.15) * 0.042 * 0.42 + cos((wx + wz) * 0.022 + uTime * 0.55) * 0.022 * 0.36;
        float dz = cos(wz * 0.068 - uTime * 0.9) * 0.068 * 0.26 + cos((wx + wz) * 0.022 + uTime * 0.55) * 0.022 * 0.36;
        vN = normalize(vec3(-dx, 1.0, -dz));
        vec4 world = modelMatrix * vec4(p, 1.0);
        vW = world.xyz;
        vWave = w1 + w2 + w3;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: `
      uniform vec3 uDeep;
      uniform vec3 uShallow;
      uniform vec3 uFog;
      uniform vec3 uSunDir;
      varying vec3 vW;
      varying float vWave;
      varying vec3 vN;
      void main() {
        vec3 V = normalize(cameraPosition - vW);
        vec3 H = normalize(uSunDir + V);
        float fresnel = pow(1.0 - max(dot(vN, V), 0.0), 3.0);
        float spec = pow(max(dot(vN, H), 0.0), 110.0) * 1.45;
        vec3 base = mix(uDeep, uShallow, clamp(vWave * 0.6 + 0.5, 0.0, 1.0));
        vec3 col = mix(base, vec3(0.76, 0.91, 0.98), fresnel * 0.45) + vec3(1.0, 0.96, 0.86) * spec;
        float dist = distance(vW, cameraPosition);
        float foam = smoothstep(0.62, 1.0, vWave) * (1.0 - smoothstep(140.0, 650.0, dist)) * 0.16;
        col += vec3(foam);
        float fogF = smoothstep(260.0, 1900.0, dist);
        gl_FragColor = vec4(mix(col, uFog, fogF), 1.0);
      }
    `
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.frustumCulled = false;
  return mesh;
}

function buildFishMesh(species) {
  const g = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: species.color, roughness: 0.25, metalness: 0.45 });
  const bellyMat = new THREE.MeshStandardMaterial({ color: species.belly, roughness: 0.35, metalness: 0.35 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), bodyMat);
  body.scale.set(2.4, 0.92, 0.52);
  g.add(body);
  const belly = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), bellyMat);
  belly.scale.set(2.2, 0.65, 0.48);
  belly.position.y = -0.06;
  g.add(belly);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.28, 4), bodyMat);
  tail.rotation.z = Math.PI / 2;
  tail.position.x = -0.45;
  tail.scale.set(1, 1, 0.2);
  g.add(tail);
  const fin = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.22, 3), bodyMat);
  fin.position.set(0.02, 0.18, 0);
  fin.scale.set(1, 1, 0.15);
  g.add(fin);
  return g;
}

function buildFishingRod() {
  const root = new THREE.Group();
  const corkMat = new THREE.MeshStandardMaterial({ color: 0xb98a5a, roughness: 0.92 });
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x1a2026, roughness: 0.35, metalness: 0.65 });
  const reelMat = new THREE.MeshStandardMaterial({ color: 0x3a94b8, roughness: 0.32, metalness: 0.78 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xd9a74a, roughness: 0.3, metalness: 0.85 });

  // Cork handle + reel seat
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.021, 0.38, 10), corkMat);
  grip.rotation.x = Math.PI / 2;
  grip.position.z = -0.08;
  root.add(grip);

  // Spinning reel
  const reelBody = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.036, 0.05, 12), reelMat);
  reelBody.position.set(0, -0.055, -0.22);
  root.add(reelBody);
  const crank = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.012, 0.012), goldMat);
  crank.position.set(0.04, -0.055, -0.22);
  root.add(crank);

  // Flexible segmented rod blank (flexes under fish tension!)
  const segments = [];
  let parent = root;
  const segCount = 6;
  const segLen = 0.36;
  for (let i = 0; i < segCount; i++) {
    const segGroup = new THREE.Group();
    segGroup.position.set(0, i === 0 ? 0.005 : 0, i === 0 ? -0.27 : -segLen);
    const r0 = 0.014 * (1 - (i + 1) / (segCount + 1.5));
    const r1 = 0.014 * (1 - i / (segCount + 1.5));
    const cyl = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, segLen, 8), carbonMat);
    cyl.rotation.x = Math.PI / 2;
    cyl.position.z = -segLen / 2;
    segGroup.add(cyl);

    // Line guide ring
    const guide = new THREE.Mesh(new THREE.TorusGeometry(0.014 * (1 - i * 0.1), 0.0025, 6, 12), goldMat);
    guide.position.set(0, -0.018, -segLen * 0.9);
    segGroup.add(guide);

    parent.add(segGroup);
    segments.push(segGroup);
    parent = segGroup;
  }

  const tip = new THREE.Object3D();
  tip.position.set(0, -0.01, -segLen);
  parent.add(tip);

  return { root, segments, tip, crank };
}

export class SailingFishingSession {
  constructor({ renderer, audio, shipPkg, onQuit, onSwitchShip }) {
    this.renderer = renderer;
    this.audio = audio;
    this.shipPkg = shipPkg;
    this.ship = shipPkg.ship;
    this.onQuit = onQuit;
    this.onSwitchShip = onSwitchShip;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(this.ship.skyHorizon);
    this.scene.fog = new THREE.Fog(this.ship.fogColor, 260, 1900);

    this.camera = new THREE.PerspectiveCamera(68, innerWidth / innerHeight, 0.1, 4200);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);

    // Sky & lights
    this.sky = buildSkyDome(this.ship);
    this.scene.add(this.sky);

    this.ocean = buildEndlessOcean(this.ship);
    this.scene.add(this.ocean);

    const hemi = new THREE.HemisphereLight(0xd9f0ff, 0x2a4e63, 1.5);
    this.scene.add(hemi);

    this.sunOffset = new THREE.Vector3(...this.ship.sunPos);
    this.sun = new THREE.DirectionalLight(this.ship.sunColor, this.ship.sunIntensity);
    this.sun.position.copy(this.sunOffset);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const span = this.ship.halfX + 24;
    this.sun.shadow.camera.left = -span;
    this.sun.shadow.camera.right = span;
    this.sun.shadow.camera.top = span;
    this.sun.shadow.camera.bottom = -span;
    this.sun.shadow.camera.near = 20;
    this.sun.shadow.camera.far = 700;
    this.scene.add(this.sun);
    this.scene.add(this.sun.target);

    // Ship pivot (holds unmodified GLB)
    this.shipPivot = new THREE.Group();
    this.shipPivot.add(shipPkg.modelRoot);
    this.scene.add(this.shipPivot);

    // Ship physics state (bow = +X when shipYaw = 0)
    this.shipPos = new THREE.Vector3(0, 0, 0);
    this.shipYaw = 0;
    this.speed = 0; // m/s
    this.throttle = 0; // -1, 0, 1, 2, 3
    this.rudder = 0; // -1..1
    this.anchor = false;
    this.elapsed = 0;

    // Mode: 'helm' (driving) | 'deck' (walking & fishing on deck)
    this.mode = 'helm';
    this.camMode = 'chase'; // 'chase' | 'bridge'
    this.orbitYaw = 0.52;
    this.orbitPitch = 0.28;
    this.orbitDist = this.ship.chaseDist;
    this.pointerLocked = false;
    this.dragging = false;
    this.keys = {};
    this.paused = false;

    // Deck player state (in ship-LOCAL coordinates!)
    this.spotIdx = 0;
    const sp0 = shipPkg.deckSpots[0];
    this.localPos = new THREE.Vector3(sp0.x, sp0.y, sp0.z);
    this.deckYaw = sp0.lookYaw;
    this.deckPitch = -0.14;

    // Fishing rod & bobber & line
    this.rod = buildFishingRod();
    this.rod.root.position.set(0.32, -0.34, -0.45);
    this.rod.root.visible = false;
    this.camera.add(this.rod.root);

    this.bobber = new THREE.Group();
    const bTop = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshStandardMaterial({ color: 0xe64536, roughness: 0.3 }));
    const bBot = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
    bBot.position.y = -0.05;
    bTop.position.y = 0.05;
    const bAnt = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.28, 6), new THREE.MeshBasicMaterial({ color: 0xffd24d }));
    bAnt.position.y = 0.22;
    this.bobber.add(bTop, bBot, bAnt);
    this.bobber.visible = false;
    this.scene.add(this.bobber);

    this.linePts = new Float32Array(18 * 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(this.linePts, 3));
    this.fishLine = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: 0xeaf6ff, transparent: true, opacity: 0.85 }));
    this.fishLine.frustumCulled = false;
    this.fishLine.visible = false;
    this.scene.add(this.fishLine);

    // Fishing state machine
    this.fishState = 'idle'; // idle | charging | casting | waiting | biting | reeling | caught
    this.chargePower = 0;
    this.holdingCast = false;
    this.bobberPos = new THREE.Vector3();
    this.bobberVel = new THREE.Vector3();
    this.waitTimer = 0;
    this.biteTimer = 0;
    this.reelDist = 20;
    this.reelTension = 0;
    this.overTension = 0;
    this.fishPulling = false;
    this.pullToggleTimer = 0;
    this.currentFish = null;
    this.reelTickTimer = 0;
    this.caughtMesh = null;
    this.caughtTimer = 0;
    this.inHotspot = false;
    this.nearestHotspotDist = 999;

    // Cooler & stats
    this.catches = [];
    this.totalScore = 0;
    this.discovered = new Set();

    // Wake foam & spray particles
    this.wakeParticles = [];
    this.wakeSpawnTimer = 0;
    this.islands = [];
    this.hotspots = [];
    this.gulls = [];
    this.buoys = [];
    this.radarTimer = 0;

    this._buildScenicWorld();
    this._bindEvents();
    this._updateUIMode();
    this.radarCanvas = document.getElementById('marine-radar');
    this.rctx = this.radarCanvas?.getContext('2d');
  }

  _buildScenicWorld() {
    // Coastal rocky islands + lighthouse
    const islandSpecs = [
      { x: 380, z: -260, r: 65, h: 38, lighthouse: true },
      { x: -460, z: -420, r: 85, h: 52 },
      { x: 720, z: 320, r: 95, h: 64 },
      { x: -690, z: 410, r: 72, h: 42 },
      { x: 180, z: 680, r: 58, h: 32 },
      { x: -240, z: 890, r: 105, h: 74 },
      { x: 1040, z: -520, r: 120, h: 86 },
      { x: -1020, z: -80, r: 90, h: 55 }
    ];
    const rockMat = new THREE.MeshStandardMaterial({ color: 0x626b6e, roughness: 0.95 });
    const greenMat = new THREE.MeshStandardMaterial({ color: 0x456e4d, roughness: 0.92 });
    const sandMat = new THREE.MeshStandardMaterial({ color: 0xc9bc9a, roughness: 0.95 });

    for (const sp of islandSpecs) {
      const g = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(sp.r * 0.72, sp.r, 5, 16), sandMat);
      base.position.y = 1.2;
      g.add(base);
      const peak = new THREE.Mesh(new THREE.ConeGeometry(sp.r * 0.68, sp.h, 12), greenMat);
      peak.position.y = sp.h * 0.45;
      g.add(peak);
      const crag = new THREE.Mesh(new THREE.DodecahedronGeometry(sp.r * 0.35, 0), rockMat);
      crag.position.set(sp.r * 0.25, sp.h * 0.2, -sp.r * 0.2);
      g.add(crag);
      if (sp.lighthouse) {
        const lh = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 4.2, 26, 12), new THREE.MeshStandardMaterial({ color: 0xf4f6f7, roughness: 0.6 }));
        lh.position.set(0, sp.h * 0.9 + 8, 0);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(3.8, 4.5, 12), new THREE.MeshStandardMaterial({ color: 0xd94336 }));
        cap.position.set(0, sp.h * 0.9 + 22, 0);
        const beacon = new THREE.Mesh(new THREE.SphereGeometry(2.4, 8, 8), new THREE.MeshBasicMaterial({ color: 0xfff3a8 }));
        beacon.position.set(0, sp.h * 0.9 + 18, 0);
        g.add(lh, cap, beacon);
      }
      g.position.set(sp.x, 0, sp.z);
      this.scene.add(g);
      this.islands.push({ x: sp.x, z: sp.z, r: sp.r });
    }

    // Channel buoys
    const buoyCoords = [[95, -55], [95, 55], [220, -110], [220, 110], [-140, 0]];
    buoyCoords.forEach(([x, z], idx) => {
      const b = new THREE.Mesh(
        new THREE.ConeGeometry(1.1, 3.6, 8),
        new THREE.MeshStandardMaterial({ color: idx % 2 === 0 ? 0xd93f32 : 0x2a9e52, roughness: 0.4 })
      );
      b.position.set(x, 1.4, z);
      this.scene.add(b);
      this.buoys.push({ mesh: b, x, z, phase: idx * 1.4 });
    });

    // Circling seagulls
    const gullMat = new THREE.MeshBasicMaterial({ color: 0xf7fbff, side: THREE.DoubleSide });
    for (let i = 0; i < 10; i++) {
      const g = new THREE.Group();
      const lw = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.36), gullMat);
      lw.position.x = -0.75; lw.rotation.x = -Math.PI / 2;
      const rw = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 0.36), gullMat);
      rw.position.x = 0.75; rw.rotation.x = -Math.PI / 2;
      g.add(lw, rw);
      this.scene.add(g);
      this.gulls.push({ group: g, lw, rw, angle: Math.random() * Math.PI * 2, radius: 38 + Math.random() * 65, height: 22 + Math.random() * 26, speed: 0.18 + Math.random() * 0.14 });
    }

    // 6 Golden / Turquoise Fish Hotspots
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const d = 140 + Math.random() * 340;
      const x = Math.cos(a) * d;
      const z = Math.sin(a) * d;
      const isGolden = i % 2 === 0;
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(18, 24, 36),
        new THREE.MeshBasicMaterial({ color: isGolden ? 0xf5b841 : 0x45e0d4, side: THREE.DoubleSide, transparent: true, opacity: 0.48, depthWrite: false })
      );
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.35, z);
      this.scene.add(ring);
      const inner = new THREE.Mesh(
        new THREE.RingGeometry(8, 12, 28),
        new THREE.MeshBasicMaterial({ color: isGolden ? 0xffe485 : 0x9cf7ef, side: THREE.DoubleSide, transparent: true, opacity: 0.55, depthWrite: false })
      );
      inner.rotation.x = -Math.PI / 2;
      inner.position.set(x, 0.4, z);
      this.scene.add(inner);
      this.hotspots.push({ x, z, r: 34, isGolden, ring, inner, phase: Math.random() * 6 });
    }
  }

  _bindEvents() {
    this._onKeyDown = (e) => {
      if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
      this.keys[e.code] = true;
      if (e.code === 'Escape') {
        this.paused = !this.paused;
        document.getElementById('sail-pause')?.classList.toggle('hidden', !this.paused);
        return;
      }
      if (e.code === 'Tab') {
        this.renderCooler();
        document.getElementById('fish-cooler')?.classList.remove('hidden');
        return;
      }
      if (this.paused) return;
      if (e.code === 'KeyF') this.toggleMode();
      if (e.code === 'KeyH') this.audio.shipHorn();
      if (e.code === 'KeyB' && this.mode === 'helm') {
        this.anchor = !this.anchor;
        if (this.anchor) this.throttle = 0;
        this._toast(this.anchor ? '已抛锚 · 船体减速停泊' : '已起锚 · 可以启航');
      }
      if (e.code === 'KeyC' && this.mode === 'helm') {
        this.camMode = this.camMode === 'chase' ? 'bridge' : 'chase';
        this._toast(this.camMode === 'bridge' ? '视角：驾驶台第一人称' : '视角：舰船追随视角');
      }
      if (e.code === 'KeyT' && this.mode === 'deck') {
        this.nextDeckSpot();
      }
      if (this.mode === 'helm') {
        if (e.code === 'KeyW' && !e.repeat) { this.anchor = false; this.throttle = Math.min(3, this.throttle + 1); }
        if (e.code === 'KeyS' && !e.repeat) { this.anchor = false; this.throttle = Math.max(-1, this.throttle - 1); }
      }
    };
    this._onKeyUp = (e) => {
      this.keys[e.code] = false;
      if (e.code === 'Tab') document.getElementById('fish-cooler')?.classList.add('hidden');
    };
    this._onMouseDown = (e) => {
      if (this.paused || e.target.closest('button, .sail-modal')) return;
      this.audio.resume();
      if (e.button === 0) {
        if (this.mode === 'deck') {
          this._onFishMouseDown();
        } else {
          this.dragging = true;
        }
      }
      if (e.button === 2) {
        this.dragging = true;
      }
    };
    this._onMouseUp = (e) => {
      this.dragging = false;
      if (e.button === 0 && this.mode === 'deck') {
        this._onFishMouseUp();
      }
    };
    this._onMouseMove = (e) => {
      if (this.paused) return;
      if (this.mode === 'helm' && (this.dragging || this.pointerLocked)) {
        this.orbitYaw -= e.movementX * 0.005;
        this.orbitPitch = THREE.MathUtils.clamp(this.orbitPitch + e.movementY * 0.004, 0.06, 1.15);
      } else if (this.mode === 'deck' && (this.dragging || this.pointerLocked)) {
        this.deckYaw -= e.movementX * 0.003;
        this.deckPitch = THREE.MathUtils.clamp(this.deckPitch - e.movementY * 0.0025, -0.85, 0.72);
      }
    };
    this._onWheel = (e) => {
      if (this.mode === 'helm') {
        this.orbitDist = THREE.MathUtils.clamp(this.orbitDist + e.deltaY * 0.06, this.ship.halfX * 1.1, this.ship.halfX * 4.5);
      }
    };
    this._onResize = () => {
      this.renderer.setSize(innerWidth, innerHeight);
      this.camera.aspect = innerWidth / innerHeight;
      this.camera.updateProjectionMatrix();
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('wheel', this._onWheel, { passive: true });
    window.addEventListener('resize', this._onResize);
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('wheel', this._onWheel);
    window.removeEventListener('resize', this._onResize);
    this.audio.updateAmbientOcean(0.1, false, 0);
    if (this.shipPkg?.colMesh?.geometry) {
      this.shipPkg.colMesh.geometry.disposeBoundsTree?.();
      this.shipPkg.colMesh.geometry.dispose();
    }
    disposeSceneGroup(this.scene);
  }

  toggleMode() {
    if (this.mode === 'helm') {
      this.mode = 'deck';
      const sp = this.shipPkg.deckSpots[this.spotIdx];
      this.localPos.set(sp.x, sp.y, sp.z);
      this.deckYaw = sp.lookYaw;
      this.deckPitch = -0.16;
      this.rod.root.visible = true;
      this._toast(`甲板垂钓模式 · ${sp.name}（按 T 切换钓位 / 左键蓄力抛竿）`);
    } else {
      this.mode = 'helm';
      this.cancelFishing();
      this.rod.root.visible = false;
      this._toast('已返回驾驶室 · W/S 调速 / A/D 操舵 / H 鸣笛');
    }
    this._updateUIMode();
  }

  nextDeckSpot() {
    this.spotIdx = (this.spotIdx + 1) % this.shipPkg.deckSpots.length;
    const sp = this.shipPkg.deckSpots[this.spotIdx];
    this.localPos.set(sp.x, sp.y, sp.z);
    this.deckYaw = sp.lookYaw;
    this.deckPitch = -0.16;
    this.cancelFishing();
    this._toast(`切换钓位：${sp.name}`);
  }

  cancelFishing() {
    this.fishState = 'idle';
    this.holdingCast = false;
    this.chargePower = 0;
    this.bobber.visible = false;
    this.fishLine.visible = false;
    this.reelTension = 0;
    this.overTension = 0;
    if (this.caughtMesh) { this.scene.remove(this.caughtMesh); this.caughtMesh = null; }
  }

  _onFishMouseDown() {
    this.holdingCast = true;
    if (this.fishState === 'idle') {
      this.fishState = 'charging';
      this.chargePower = 0.08;
    } else if (this.fishState === 'waiting') {
      // Cancel cast
      this.cancelFishing();
      this._toast('已收竿');
    } else if (this.fishState === 'biting') {
      // Hook the fish!
      this.fishState = 'reeling';
      this.reelDist = 18 + Math.random() * 10;
      this.reelTension = 22;
      this.overTension = 0;
      this.fishPulling = false;
      this.pullToggleTimer = 1.0 + Math.random() * 1.4;
      this.audio.waterSplash(0.95);
      this._toast(`咬钩成功！按住左键收线，张力过高时松开缓冲`);
    }
  }

  _onFishMouseUp() {
    this.holdingCast = false;
    if (this.fishState === 'charging') {
      this._castLine(this.chargePower);
    }
  }

  _castLine(power = 0.72) {
    this.fishState = 'casting';
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    fwd.y = 0;
    if (fwd.lengthSq() < 0.01) fwd.set(0, 0, 1);
    fwd.normalize();

    const tipWorld = new THREE.Vector3();
    this.rod.tip.getWorldPosition(tipWorld);
    // Guarantee bobber clears the ship hull into open sea
    const minDist = this.ship.halfZ + 12;
    const targetDist = minDist + power * 18;
    this.bobberPos.copy(tipWorld);
    this.bobberVel.copy(fwd).multiplyScalar(targetDist * 0.88);
    this.bobberVel.y = 5.5 + power * 4.5;
    this.bobber.position.copy(this.bobberPos);
    this.bobber.visible = true;
    this.fishLine.visible = true;
    this.audio.waterSplash(0.25);
  }

  _rollFishSpecies() {
    const bonus = this.ship.rarityBonus * (this.inHotspot ? 1.8 : 1.0);
    const r = Math.random();
    let pool;
    if (r < 0.04 * bonus) pool = FISH_SPECIES.filter((f) => f.rarity === 'legendary');
    else if (r < 0.14 * bonus) pool = FISH_SPECIES.filter((f) => f.rarity === 'epic');
    else if (r < 0.36 * bonus) pool = FISH_SPECIES.filter((f) => f.rarity === 'rare');
    else pool = FISH_SPECIES.filter((f) => f.rarity === 'common');
    const sp = pool[Math.floor(Math.random() * pool.length)];
    const weight = +(sp.minKg + Math.random() * (sp.maxKg - sp.minKg)).toFixed(2);
    const length = Math.round(weight * sp.cmPerKg * (0.9 + Math.random() * 0.2));
    return { ...sp, weight, length };
  }

  _completeCatch(fish) {
    this.fishState = 'caught';
    this.caughtTimer = 3.2;
    this.bobber.visible = false;
    this.fishLine.visible = false;
    this.catches.unshift(fish);
    this.totalScore += fish.pts;
    this.discovered.add(fish.id);
    this.audio.catchFanfare(fish.rarity);
    this.audio.waterSplash(0.8);

    // Spawn 3D fish leaping toward deck
    if (this.caughtMesh) this.scene.remove(this.caughtMesh);
    this.caughtMesh = buildFishMesh(fish);
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    this.caughtMesh.position.copy(this.camera.position).addScaledVector(fwd, 1.5);
    this.scene.add(this.caughtMesh);

    const card = document.getElementById('catch-card');
    if (card) {
      const info = RARITY_INFO[fish.rarity];
      card.innerHTML = `
        <small style="color:${info.color}">${info.label}渔获 · CATCH!</small>
        <b>${fish.name}</b>
        <div class="catch-en">${fish.en}</div>
        <div class="catch-stats">
          <span>重量 <b>${fish.weight} kg</b></span>
          <span>体长 <b>${fish.length} cm</b></span>
          <span>积分 <b>+${fish.pts}</b></span>
        </div>
      `;
      card.classList.remove('hidden');
      setTimeout(() => card.classList.add('hidden'), 3400);
    }
    this._updateCatchBadge();
  }

  quickCastAndHook() {
    if (this.mode !== 'deck') this.toggleMode();
    this._castLine(0.8);
    // Snap directly into ocean biting state for clean preview/testing
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    fwd.y = 0; fwd.normalize();
    this.bobberPos.copy(this.camera.position).addScaledVector(fwd, this.ship.halfZ + 18);
    this.bobberPos.y = 0;
    this.bobber.position.copy(this.bobberPos);
    this.bobber.visible = true;
    this.fishLine.visible = true;
    this.fishState = 'reeling';
    this.currentFish = this._rollFishSpecies();
    this.reelDist = 14;
    this.reelTension = 42;
    this.audio.biteAlert();
  }

  update(dt) {
    if (this.paused) {
      this.audio.updateAmbientOcean(dt, false, 0);
      return;
    }
    this.elapsed += dt;

    // 1. Ship steering & hydrodynamics
    const steerInput = (this.keys.KeyA ? 1 : 0) - (this.keys.KeyD ? 1 : 0);
    this.rudder = THREE.MathUtils.lerp(this.rudder, steerInput, Math.min(1, dt * 3.5));

    const maxSpeedMs = this.ship.maxKnots * 0.5144;
    const targetSpeed = this.anchor ? 0 : (this.throttle / 3) * maxSpeedMs;
    const accel = this.anchor ? 1.8 : 0.85;
    this.speed += (targetSpeed - this.speed) * Math.min(1, dt * accel);

    const speedRatio = Math.abs(this.speed) / Math.max(1, maxSpeedMs);
    const turnDir = this.speed >= -0.05 ? 1 : -1;
    this.shipYaw += this.rudder * this.ship.turnRate * Math.max(0.18, speedRatio) * turnDir * dt;

    const fwdX = Math.cos(this.shipYaw);
    const fwdZ = -Math.sin(this.shipYaw);
    this.shipPos.x += fwdX * this.speed * dt;
    this.shipPos.z += fwdZ * this.speed * dt;

    // Gentle ocean wave bobbing + natural heel into turns
    const wavePitch = Math.sin(this.elapsed * 0.95) * 0.012 + Math.cos(this.elapsed * 0.58) * 0.008;
    const waveRoll = Math.sin(this.elapsed * 0.72) * 0.018 - this.rudder * speedRatio * 0.045;
    const heave = Math.sin(this.elapsed * 0.82) * 0.16;

    this.shipPivot.position.set(this.shipPos.x, heave, this.shipPos.z);
    this.shipPivot.rotation.set(waveRoll, this.shipYaw, wavePitch);
    this.shipPivot.updateMatrixWorld(true);

    // Keep endless ocean grid snapped to ship
    const snapX = Math.round(this.shipPos.x / 100) * 100;
    const snapZ = Math.round(this.shipPos.z / 100) * 100;
    this.ocean.position.set(snapX, 0, snapZ);
    this.ocean.material.uniforms.uTime.value = this.elapsed;
    this.ocean.material.uniforms.uOffset.value.set(snapX, snapZ);

    this.sky.position.set(this.shipPos.x, 0, this.shipPos.z);
    this.sun.position.set(this.shipPos.x + this.sunOffset.x, this.sunOffset.y, this.shipPos.z + this.sunOffset.z);
    this.sun.target.position.set(this.shipPos.x, 0, this.shipPos.z);

    // Wake foam particles
    this.wakeSpawnTimer -= dt;
    if (Math.abs(this.speed) > 0.6 && this.wakeSpawnTimer <= 0) {
      this.wakeSpawnTimer = 0.09;
      this._spawnWake();
    }
    this._updateWake(dt);

    // Buoys, gulls, hotspots
    for (const b of this.buoys) {
      b.mesh.position.y = 1.2 + Math.sin(this.elapsed * 1.4 + b.phase) * 0.35;
      b.mesh.rotation.z = Math.sin(this.elapsed * 1.1 + b.phase) * 0.1;
    }
    for (const g of this.gulls) {
      g.angle += g.speed * dt;
      g.group.position.set(
        this.shipPos.x + Math.cos(g.angle) * g.radius,
        g.height + Math.sin(this.elapsed * 1.5 + g.angle) * 2.2,
        this.shipPos.z + Math.sin(g.angle) * g.radius
      );
      g.group.rotation.y = -g.angle;
      const flap = Math.sin(this.elapsed * 7 + g.angle * 3) * 0.38;
      g.lw.rotation.z = flap; g.rw.rotation.z = -flap;
    }
    this.inHotspot = false;
    this.nearestHotspotDist = 9999;
    for (const h of this.hotspots) {
      const pulse = 1 + Math.sin(this.elapsed * 2 + h.phase) * 0.08;
      h.ring.scale.setScalar(pulse);
      h.inner.scale.setScalar(1 + Math.cos(this.elapsed * 2.6 + h.phase) * 0.12);
      const d = Math.hypot(this.shipPos.x - h.x, this.shipPos.z - h.z);
      if (d < this.nearestHotspotDist) this.nearestHotspotDist = d;
      if (d <= h.r + this.ship.halfX * 0.8) this.inHotspot = true;
    }

    // 2. Camera & Deck Mode
    if (this.mode === 'helm') {
      this._updateHelmCamera();
    } else {
      this._updateDeckPlayer(dt);
      this._updateFishing(dt);
    }

    this.audio.updateAmbientOcean(dt, true, Math.abs(this.throttle) / 3);
    this._updateHUD(dt);
  }

  _spawnWake() {
    const stern = new THREE.Vector3(-this.ship.halfX * 0.96, 0.25, (Math.random() - 0.5) * this.ship.halfZ * 0.7).applyMatrix4(this.shipPivot.matrixWorld);
    const foamMat = new THREE.MeshBasicMaterial({ color: 0xecf8ff, transparent: true, opacity: 0.55, depthWrite: false });
    const s = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 3.2), foamMat);
    s.rotation.x = -Math.PI / 2;
    s.position.copy(stern);
    this.scene.add(s);
    this.wakeParticles.push({ mesh: s, life: 4.5, max: 4.5, grow: 4.0 });

    // V-wake arms behind bow/midship
    for (const side of [-1, 1]) {
      const bow = new THREE.Vector3(this.ship.halfX * 0.65, 0.22, side * this.ship.halfZ * 0.95).applyMatrix4(this.shipPivot.matrixWorld);
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 2.0), foamMat.clone());
      p.rotation.x = -Math.PI / 2;
      p.position.copy(bow);
      this.scene.add(p);
      this.wakeParticles.push({ mesh: p, life: 3.2, max: 3.2, grow: 2.6 });
    }
  }

  _updateWake(dt) {
    for (let i = this.wakeParticles.length - 1; i >= 0; i--) {
      const w = this.wakeParticles[i];
      w.life -= dt;
      w.mesh.scale.addScalar(dt * 0.55 * (w.grow / 3));
      w.mesh.material.opacity = Math.max(0, (w.life / w.max) * 0.45);
      if (w.life <= 0) {
        this.scene.remove(w.mesh);
        w.mesh.geometry.dispose();
        w.mesh.material.dispose();
        this.wakeParticles.splice(i, 1);
      }
    }
  }

  _updateHelmCamera() {
    if (this.camMode === 'bridge') {
      const localEye = new THREE.Vector3(...this.ship.bridgeCam);
      const worldEye = localEye.applyMatrix4(this.shipPivot.matrixWorld);
      const localLook = new THREE.Vector3(this.ship.halfX + 40, this.ship.bridgeCam[1] - 3, 0);
      const worldLook = localLook.applyMatrix4(this.shipPivot.matrixWorld);
      this.camera.position.copy(worldEye);
      this.camera.lookAt(worldLook);
    } else {
      const dist = this.orbitDist;
      const yaw = this.shipYaw + this.orbitYaw;
      const cx = this.shipPos.x - Math.cos(yaw) * Math.cos(this.orbitPitch) * dist;
      const cy = Math.max(3.0, Math.sin(this.orbitPitch) * dist + this.ship.chaseHeight * 0.35);
      const cz = this.shipPos.z + Math.sin(yaw) * Math.cos(this.orbitPitch) * dist;
      this.camera.position.set(cx, cy, cz);
      this.camera.lookAt(this.shipPos.x, this.ship.chaseHeight * 0.25, this.shipPos.z);
    }
  }

  _updateDeckPlayer(dt) {
    const mx = (this.keys.KeyD ? 1 : 0) - (this.keys.KeyA ? 1 : 0);
    const mz = (this.keys.KeyW ? 1 : 0) - (this.keys.KeyS ? 1 : 0);
    if ((mx !== 0 || mz !== 0) && this.fishState === 'idle') {
      const len = Math.hypot(mx, mz) || 1;
      const sp = 3.8 * dt;
      const fx = -Math.sin(this.deckYaw), fz = -Math.cos(this.deckYaw);
      const rx = Math.cos(this.deckYaw), rz = -Math.sin(this.deckYaw);
      this.localPos.x += ((fx * mz + rx * mx) / len) * sp;
      this.localPos.z += ((fz * mz + rz * mx) / len) * sp;
      this.localPos.x = THREE.MathUtils.clamp(this.localPos.x, -this.ship.halfX + 1.0, this.ship.halfX - 1.0);
      this.localPos.z = THREE.MathUtils.clamp(this.localPos.z, -this.ship.halfZ + 0.9, this.ship.halfZ - 0.9);
      resolveCapsuleVsBVH(this.shipPkg.bvh, this.localPos, 1.72, 0.35, 2);
      const g = sampleGround(this.shipPkg.bvh, this.localPos.x, this.localPos.z, this.localPos.y + 0.9, 4.0);
      if (g && g.normal.y > 0.65 && g.y > 1.0) this.localPos.y = g.y + 0.04;
    }

    // Transform deck camera into world space so player rides ship smoothly
    const localEye = new THREE.Vector3(this.localPos.x, this.localPos.y + 1.66, this.localPos.z);
    const worldEye = localEye.applyMatrix4(this.shipPivot.matrixWorld);
    this.camera.position.copy(worldEye);
    const worldQuat = new THREE.Quaternion();
    this.shipPivot.getWorldQuaternion(worldQuat);
    const localEuler = new THREE.Euler(this.deckPitch, this.deckYaw, 0, 'YXZ');
    const localQuat = new THREE.Quaternion().setFromEuler(localEuler);
    this.camera.quaternion.copy(worldQuat).multiply(localQuat);
  }

  _updateFishing(dt) {
    // Animate rod bend based on tension or charge
    let bend = 0.02;
    if (this.fishState === 'charging') {
      this.chargePower = Math.min(1, this.chargePower + dt * 0.95);
      bend = -this.chargePower * 0.08;
      this.rod.root.rotation.x = THREE.MathUtils.lerp(this.rod.root.rotation.x, 0.45 * this.chargePower, dt * 8);
    } else if (this.fishState === 'reeling') {
      bend = 0.06 + (this.reelTension / 100) * 0.24;
      this.rod.root.rotation.x = THREE.MathUtils.lerp(this.rod.root.rotation.x, 0.14, dt * 6);
      this.rod.crank.rotation.x += dt * (this.holdingCast ? 18 : 2);
    } else if (this.fishState === 'biting') {
      bend = 0.12 + Math.sin(this.elapsed * 24) * 0.07;
      this.rod.root.rotation.x = THREE.MathUtils.lerp(this.rod.root.rotation.x, -0.05, dt * 8);
    } else {
      this.rod.root.rotation.x = THREE.MathUtils.lerp(this.rod.root.rotation.x, 0.08, dt * 6);
    }
    this.rod.segments.forEach((seg, i) => {
      seg.rotation.x = THREE.MathUtils.lerp(seg.rotation.x, -bend * (0.6 + i * 0.22), Math.min(1, dt * 10));
    });

    if (this.fishState === 'casting') {
      this.bobberVel.y -= 13.5 * dt;
      this.bobberPos.addScaledVector(this.bobberVel, dt);
      if (this.bobberPos.y <= 0.05) {
        this.bobberPos.y = 0.05;
        this.fishState = 'waiting';
        this.waitTimer = this.inHotspot ? 1.8 + Math.random() * 2.4 : 2.8 + Math.random() * 4.2;
        this.audio.waterSplash(0.55);
      }
      this.bobber.position.copy(this.bobberPos);
    } else if (this.fishState === 'waiting') {
      this.waitTimer -= dt;
      this.bobberPos.y = Math.sin(this.elapsed * 2.8) * 0.14;
      this.bobber.position.copy(this.bobberPos);
      if (this.waitTimer <= 0) {
        this.fishState = 'biting';
        this.biteTimer = 2.6;
        this.currentFish = this._rollFishSpecies();
        this.audio.biteAlert();
      }
    } else if (this.fishState === 'biting') {
      this.biteTimer -= dt;
      this.bobberPos.y = -0.35 + Math.sin(this.elapsed * 28) * 0.22;
      this.bobber.position.copy(this.bobberPos);
      if (this.biteTimer <= 0) {
        this.cancelFishing();
        this._toast('鱼儿跑掉了… 下次咬钩时及时按住左键！');
      }
    } else if (this.fishState === 'reeling') {
      this.pullToggleTimer -= dt;
      if (this.pullToggleTimer <= 0) {
        this.fishPulling = !this.fishPulling;
        this.pullToggleTimer = this.fishPulling ? 1.0 + Math.random() * 1.1 : 1.1 + Math.random() * 1.4;
      }
      const pullFactor = this.currentFish?.pull || 1.0;
      if (this.holdingCast) {
        this.reelDist -= dt * (this.fishPulling ? 2.4 : 6.2);
        this.reelTension += dt * (this.fishPulling ? 38 * pullFactor : 18 * pullFactor);
        this.reelTickTimer -= dt;
        if (this.reelTickTimer <= 0) {
          this.reelTickTimer = 0.12;
          this.audio.reelTick();
        }
      } else {
        this.reelDist += dt * (this.fishPulling ? 1.8 : 0.2);
        this.reelTension -= dt * (this.fishPulling ? 14 : 34);
      }
      this.reelTension = THREE.MathUtils.clamp(this.reelTension, 0, 100);
      if (this.reelTension >= 99) {
        this.overTension += dt;
        if (this.overTension > 0.7) {
          this.cancelFishing();
          this._toast('张力爆表，断线跑鱼！');
          return;
        }
      } else {
        this.overTension = Math.max(0, this.overTension - dt);
      }
      const fwd = new THREE.Vector3();
      this.camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize();
      this.bobberPos.copy(this.camera.position).addScaledVector(fwd, Math.max(4, this.reelDist));
      this.bobberPos.y = Math.sin(this.elapsed * 16) * 0.18;
      this.bobber.position.copy(this.bobberPos);

      if (this.reelDist <= 4.2) {
        this._completeCatch(this.currentFish);
      }
    } else if (this.fishState === 'caught') {
      this.caughtTimer -= dt;
      if (this.caughtMesh) {
        this.caughtMesh.rotation.y += dt * 3.0;
        this.caughtMesh.rotation.z = Math.sin(this.elapsed * 12) * 0.2;
      }
      if (this.caughtTimer <= 0) {
        if (this.caughtMesh) { this.scene.remove(this.caughtMesh); this.caughtMesh = null; }
        this.fishState = 'idle';
      }
    }

    // Update curved fishing line geometry
    if (this.fishLine.visible) {
      this.camera.updateMatrixWorld(true);
      const tipWorld = new THREE.Vector3();
      this.rod.tip.getWorldPosition(tipWorld);
      const posAttr = this.fishLine.geometry.attributes.position;
      const sag = this.fishState === 'reeling' ? 0.12 : 1.35;
      for (let i = 0; i < 18; i++) {
        const t = i / 17;
        const x = THREE.MathUtils.lerp(tipWorld.x, this.bobberPos.x, t);
        const z = THREE.MathUtils.lerp(tipWorld.z, this.bobberPos.z, t);
        const y = THREE.MathUtils.lerp(tipWorld.y, this.bobberPos.y, t) - Math.sin(t * Math.PI) * sag;
        posAttr.setXYZ(i, x, y, z);
      }
      posAttr.needsUpdate = true;
    }
  }

  _updateUIMode() {
    const modeTag = document.getElementById('sail-mode-badge');
    if (modeTag) modeTag.textContent = this.mode === 'helm' ? '掌舵航行中' : '甲板垂钓中';
    document.getElementById('sail-controls-helm')?.classList.toggle('hidden', this.mode !== 'helm');
    document.getElementById('sail-controls-deck')?.classList.toggle('hidden', this.mode !== 'deck');
    document.getElementById('fishing-ui')?.classList.toggle('hidden', this.mode !== 'deck');
  }

  _updateCatchBadge() {
    const el = document.getElementById('sail-catch-count');
    if (el) el.textContent = `${this.catches.length} 尾 · ${this.totalScore} 分`;
  }

  _toast(msg) {
    const el = document.getElementById('sail-toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
  }

  _updateHUD(dt) {
    const knots = Math.abs(this.speed / 0.5144);
    const hdg = (((-this.shipYaw * 180) / Math.PI + 90) % 360 + 360) % 360;
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('sail-speed', knots.toFixed(1));
    set('sail-heading', `${String(Math.round(hdg)).padStart(3, '0')}°`);
    set('sail-telegraph', this.anchor ? '已抛锚' : TELEGRAPH_LABELS[String(this.throttle)]);
    set('sail-hotspot', this.inHotspot ? '已进入鱼群！稀有率↑' : `最近鱼群 ${Math.round(this.nearestHotspotDist)}m`);
    const rudFill = document.getElementById('rudder-bar-thumb');
    if (rudFill) rudFill.style.left = `${50 - this.rudder * 42}%`;

    if (this.mode === 'deck') {
      const fStatus = document.getElementById('fish-status-text');
      const fBar = document.getElementById('fish-bar-fill');
      const fMeta = document.getElementById('fish-meta');
      if (this.fishState === 'idle') {
        if (fStatus) fStatus.textContent = `按住左键蓄力抛竿${this.inHotspot ? ' · 金色鱼群加成中！' : ''}`;
        if (fBar) { fBar.style.width = '0%'; fBar.style.background = '#4ad4e5'; }
        if (fMeta) fMeta.textContent = '';
      } else if (this.fishState === 'charging') {
        if (fStatus) fStatus.textContent = '松开左键抛竿';
        if (fBar) { fBar.style.width = Math.round(this.chargePower * 100) + '%'; fBar.style.background = '#4ad4e5'; }
        if (fMeta) fMeta.textContent = `抛投蓄力 ${Math.round(this.chargePower * 100)}%`;
      } else if (this.fishState === 'casting') {
        if (fStatus) fStatus.textContent = '抛竿入水中…';
      } else if (this.fishState === 'waiting') {
        if (fStatus) fStatus.textContent = '静候鱼儿咬钩…（左键可收竿）';
        if (fBar) fBar.style.width = '0%';
      } else if (this.fishState === 'biting') {
        if (fStatus) fStatus.textContent = '咬钩了！！立刻按住左键刺鱼收线！';
        if (fBar) { fBar.style.width = '100%'; fBar.style.background = '#f5b841'; }
      } else if (this.fishState === 'reeling') {
        if (fStatus) fStatus.textContent = this.fishPulling ? '鱼在猛烈挣扎！松开缓一下张力！' : '按住左键全力收线！';
        if (fBar) {
          fBar.style.width = Math.round(this.reelTension) + '%';
          fBar.style.background = this.reelTension > 78 ? '#ef5a47' : this.reelTension > 50 ? '#f5b841' : '#4cd97b';
        }
        if (fMeta) fMeta.textContent = `距离 ${this.reelDist.toFixed(1)}m · 张力 ${Math.round(this.reelTension)}%`;
      }
    }

    this.radarTimer -= dt;
    if (this.radarTimer <= 0) {
      this.radarTimer = 0.1;
      this._drawRadar();
    }
  }

  _drawRadar() {
    if (!this.rctx) return;
    const ctx = this.rctx;
    const w = this.radarCanvas.width, h = this.radarCanvas.height;
    const cx = w / 2, cy = h / 2, range = 620, sc = (w * 0.45) / range;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(5, 19, 28, 0.9)';
    ctx.fillRect(0, 0, w, h);

    // Rings
    ctx.strokeStyle = 'rgba(74, 212, 229, 0.16)';
    for (const r of [w * 0.15, w * 0.30, w * 0.45]) {
      ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
    }
    const toXY = (wx, wz) => [cx + (wx - this.shipPos.x) * sc, cy + (wz - this.shipPos.z) * sc];

    // Islands
    ctx.fillStyle = 'rgba(110, 148, 120, 0.55)';
    for (const isl of this.islands) {
      const [ix, iy] = toXY(isl.x, isl.z);
      ctx.beginPath(); ctx.arc(ix, iy, Math.max(3, isl.r * sc), 0, Math.PI * 2); ctx.fill();
    }
    // Hotspots
    for (const hs of this.hotspots) {
      const [hx, hy] = toXY(hs.x, hs.z);
      ctx.fillStyle = hs.isGolden ? '#f5b841' : '#45e0d4';
      ctx.beginPath(); ctx.arc(hx, hy, 4.2, 0, Math.PI * 2); ctx.fill();
    }
    // Ship arrow
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(-this.shipYaw + Math.PI / 2);
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(-4.5, 6); ctx.lineTo(0, 3); ctx.lineTo(4.5, 6); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  renderCooler() {
    const body = document.getElementById('cooler-grid');
    if (!body) return;
    body.innerHTML = FISH_SPECIES.map((sp) => {
      const caught = this.catches.filter((c) => c.id === sp.id);
      const best = caught.length ? Math.max(...caught.map((c) => c.weight)) : null;
      const info = RARITY_INFO[sp.rarity];
      return `
        <div class="cooler-item ${caught.length ? 'unlocked' : 'locked'}">
          <small style="color:${info.color}">${info.label}</small>
          <b>${caught.length ? sp.name : '未解锁鱼种'}</b>
          <span>${caught.length ? `已钓 ${caught.length} 尾 · 最重 ${best}kg` : `${sp.minKg}-${sp.maxKg}kg`}</span>
        </div>
      `;
    }).join('');
    const totalEl = document.getElementById('cooler-summary');
    if (totalEl) totalEl.textContent = `图鉴 ${this.discovered.size}/${FISH_SPECIES.length} · 渔获 ${this.catches.length} 尾 · 总积分 ${this.totalScore}`;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  get state() {
    return {
      ship: this.ship.name,
      mode: this.mode,
      camMode: this.camMode,
      pos: [this.shipPos.x, this.shipPos.y, this.shipPos.z],
      heading: (((-this.shipYaw * 180) / Math.PI + 90) % 360 + 360) % 360,
      knots: +(this.speed / 0.5144).toFixed(2),
      throttle: this.throttle,
      anchor: this.anchor,
      fishState: this.fishState,
      reelDist: +this.reelDist.toFixed(1),
      reelTension: Math.round(this.reelTension),
      catches: this.catches.length,
      totalScore: this.totalScore,
      inHotspot: this.inHotspot
    };
  }
}
