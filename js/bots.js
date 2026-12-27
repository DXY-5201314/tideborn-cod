import * as THREE from 'three';
import { resolveCapsuleVsBVH, raycastWorld, sampleGround } from './physics.js';

export const DIFFICULTIES = {
  recruit: { label: '新兵', accMin: 0.18, accMax: 0.42, fireMin: 0.55, fireMax: 0.95, dmg: 9, thinkMs: 0.48, speed: 3.1 },
  veteran: { label: '老兵', accMin: 0.28, accMax: 0.58, fireMin: 0.34, fireMax: 0.66, dmg: 13, thinkMs: 0.32, speed: 3.7 },
  specops: { label: '特战', accMin: 0.40, accMax: 0.72, fireMin: 0.22, fireMax: 0.46, dmg: 17, thinkMs: 0.20, speed: 4.3 }
};

/* =================== PROCEDURAL CANVAS TEXTURES =================== */
let _texCache = null;

function makeCamoTexture(base, colors, seedOffset = 0) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 128, 128);
  let s = 1337 + seedOffset;
  const rnd = () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
  // Digital camo blocks + subtle fabric weave
  for (let i = 0; i < 240; i++) {
    ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
    ctx.fillRect(Math.floor(rnd() * 32) * 4, Math.floor(rnd() * 32) * 4, 4 + Math.floor(rnd() * 4) * 4, 4 + Math.floor(rnd() * 3) * 4);
  }
  ctx.fillStyle = 'rgba(0,0,0,0.08)';
  for (let y = 0; y < 128; y += 2) ctx.fillRect(0, y, 128, 1);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCorduraTexture(base) {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 64;
  const ctx = c.getContext('2d');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 64, 64);
  for (let y = 0; y < 64; y += 2) {
    for (let x = 0; x < 64; x += 2) {
      ctx.fillStyle = ((x + y) % 4 === 0) ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
      ctx.fillRect(x, y, 2, 2);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeFaceTexture(withMask = true) {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  // Base warm skin tone
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#c89b7e');
  grad.addColorStop(0.55, '#d5a889');
  grad.addColorStop(1, '#b58467');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  // Subtle side shading
  const sGrad = ctx.createLinearGradient(0, 0, 128, 0);
  sGrad.addColorStop(0, 'rgba(60,30,18,0.28)');
  sGrad.addColorStop(0.25, 'rgba(0,0,0,0)');
  sGrad.addColorStop(0.75, 'rgba(0,0,0,0)');
  sGrad.addColorStop(1, 'rgba(60,30,18,0.28)');
  ctx.fillStyle = sGrad;
  ctx.fillRect(0, 0, 128, 128);

  // Brow & eyes (centered around UV front ~ x=64, y=52)
  ctx.fillStyle = '#33241c';
  ctx.fillRect(42, 46, 17, 4);
  ctx.fillRect(69, 46, 17, 4);
  ctx.fillStyle = '#f2ede6';
  ctx.beginPath(); ctx.ellipse(50, 55, 6, 3.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(78, 55, 6, 3.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#251a14';
  ctx.beginPath(); ctx.arc(50, 55, 2.5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(78, 55, 2.5, 0, Math.PI * 2); ctx.fill();
  // Nose shadow
  ctx.fillStyle = 'rgba(90,52,32,0.28)';
  ctx.fillRect(62, 56, 4, 15);
  ctx.beginPath(); ctx.ellipse(64, 72, 6, 3, 0, 0, Math.PI * 2); ctx.fill();

  if (withMask) {
    // Tactical lower-face balaclava / gaiter
    ctx.fillStyle = '#252a2e';
    ctx.fillRect(0, 74, 128, 54);
    ctx.fillStyle = '#1b2024';
    for (let y = 78; y < 128; y += 6) ctx.fillRect(0, y, 128, 2);
  } else {
    ctx.fillStyle = '#995f52';
    ctx.fillRect(55, 86, 18, 4);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function getMats() {
  if (_texCache) return _texCache;
  const fCamo = makeCamoTexture('#243845', ['#1b2a34', '#314c5e', '#3c5b6c', '#18242b'], 11);
  const eCamo = makeCamoTexture('#4c4135', ['#392f26', '#615140', '#5a2b24', '#2e2720'], 47);
  const fVestTex = makeCorduraTexture('#1c262d');
  const eVestTex = makeCorduraTexture('#2b241f');
  const faceFriendly = makeFaceTexture(true);
  const faceEnemy = makeFaceTexture(true);

  _texCache = {
    fUniform: new THREE.MeshStandardMaterial({ map: fCamo, roughness: 0.88, metalness: 0.04 }),
    eUniform: new THREE.MeshStandardMaterial({ map: eCamo, roughness: 0.90, metalness: 0.04 }),
    fVest: new THREE.MeshStandardMaterial({ map: fVestTex, roughness: 0.82, metalness: 0.14 }),
    eVest: new THREE.MeshStandardMaterial({ map: eVestTex, roughness: 0.84, metalness: 0.14 }),
    heavyVest: new THREE.MeshStandardMaterial({ map: makeCorduraTexture('#24272b'), roughness: 0.55, metalness: 0.45 }),
    fHelmet: new THREE.MeshStandardMaterial({ color: 0x1d2b33, roughness: 0.52, metalness: 0.25 }),
    eHelmet: new THREE.MeshStandardMaterial({ color: 0x3a3229, roughness: 0.55, metalness: 0.22 }),
    fAccent: new THREE.MeshStandardMaterial({ color: 0x3cc6e6, emissive: 0x0d4f60, emissiveIntensity: 0.85, roughness: 0.4 }),
    eAccent: new THREE.MeshStandardMaterial({ color: 0xe64e3e, emissive: 0x5f130c, emissiveIntensity: 0.85, roughness: 0.4 }),
    heavyAccent: new THREE.MeshStandardMaterial({ color: 0xf2a93b, emissive: 0x704606, emissiveIntensity: 0.95, roughness: 0.35 }),
    skinF: new THREE.MeshStandardMaterial({ map: faceFriendly, roughness: 0.78 }),
    skinE: new THREE.MeshStandardMaterial({ map: faceEnemy, roughness: 0.78 }),
    neckSkin: new THREE.MeshStandardMaterial({ color: 0xba8b6e, roughness: 0.82 }),
    glove: new THREE.MeshStandardMaterial({ color: 0x1b1f22, roughness: 0.82, metalness: 0.12 }),
    boot: new THREE.MeshStandardMaterial({ color: 0x1a1816, roughness: 0.75, metalness: 0.15 }),
    pad: new THREE.MeshStandardMaterial({ color: 0x202428, roughness: 0.55, metalness: 0.28 }),
    goggles: new THREE.MeshStandardMaterial({ color: 0x0c1318, roughness: 0.12, metalness: 0.92 }),
    nvgLens: new THREE.MeshStandardMaterial({ color: 0x194740, emissive: 0x10a884, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0.8 }),
    gun: new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.38, metalness: 0.72 }),
    gunTrim: new THREE.MeshStandardMaterial({ color: 0x3a4044, roughness: 0.5, metalness: 0.5 }),
    flash: new THREE.MeshBasicMaterial({ color: 0xffce73, transparent: true, opacity: 0.95 })
  };
  return _texCache;
}

/* =================== SHARED ANATOMICAL GEOMETRIES =================== */
let _geo = null;
function getGeos() {
  if (_geo) return _geo;
  _geo = {
    pelvis: new THREE.CylinderGeometry(0.155, 0.145, 0.18, 12),
    waist: new THREE.CylinderGeometry(0.165, 0.15, 0.20, 12),
    chest: new THREE.CylinderGeometry(0.205, 0.165, 0.32, 12),
    vestCore: new THREE.BoxGeometry(0.36, 0.33, 0.27),
    magPouch: new THREE.BoxGeometry(0.068, 0.125, 0.055),
    strap: new THREE.BoxGeometry(0.055, 0.06, 0.25),
    belt: new THREE.CylinderGeometry(0.17, 0.17, 0.06, 12),
    holster: new THREE.BoxGeometry(0.06, 0.14, 0.10),
    pack: new THREE.BoxGeometry(0.26, 0.30, 0.13),
    antenna: new THREE.CylinderGeometry(0.005, 0.006, 0.26, 6),
    neck: new THREE.CylinderGeometry(0.062, 0.072, 0.11, 10),
    head: new THREE.SphereGeometry(0.128, 14, 12),
    helmet: new THREE.SphereGeometry(0.148, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.58),
    helmetRim: new THREE.TorusGeometry(0.142, 0.015, 6, 16),
    earCup: new THREE.BoxGeometry(0.045, 0.085, 0.085),
    goggles: new THREE.BoxGeometry(0.20, 0.058, 0.065),
    nvgMount: new THREE.BoxGeometry(0.055, 0.042, 0.04),
    nvgTube: new THREE.CylinderGeometry(0.018, 0.016, 0.075, 8),
    shoulderBall: new THREE.SphereGeometry(0.082, 10, 8),
    shoulderPad: new THREE.BoxGeometry(0.12, 0.11, 0.16),
    upperArm: new THREE.CapsuleGeometry(0.058, 0.20, 5, 8),
    foreArm: new THREE.CapsuleGeometry(0.048, 0.19, 5, 8),
    hand: new THREE.BoxGeometry(0.068, 0.075, 0.085),
    thigh: new THREE.CapsuleGeometry(0.082, 0.29, 5, 10),
    shin: new THREE.CapsuleGeometry(0.066, 0.30, 5, 10),
    kneePad: new THREE.SphereGeometry(0.062, 8, 6),
    bootSole: new THREE.BoxGeometry(0.105, 0.085, 0.23),
    bootAnkle: new THREE.CylinderGeometry(0.062, 0.068, 0.10, 8),
    // Rifle parts
    rRec: new THREE.BoxGeometry(0.055, 0.075, 0.34),
    rGuard: new THREE.BoxGeometry(0.048, 0.055, 0.24),
    rBarrel: new THREE.CylinderGeometry(0.013, 0.015, 0.26, 8),
    rStock: new THREE.BoxGeometry(0.042, 0.09, 0.16),
    rMag: new THREE.BoxGeometry(0.036, 0.14, 0.06),
    rOptic: new THREE.BoxGeometry(0.038, 0.042, 0.075),
    rFlash: new THREE.ConeGeometry(0.065, 0.24, 6)
  };
  return _geo;
}

export function buildDroppedRifleMesh() {
  const G = getGeos();
  const M = getMats();
  const g = new THREE.Group();
  const add = (geo, mat, x, y, z, rx = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    g.add(m);
  };
  add(G.rRec, M.gun, 0, 0, 0);
  add(G.rGuard, M.gunTrim, 0, 0.006, -0.27);
  add(G.rBarrel, M.gun, 0, 0.006, -0.49, Math.PI / 2);
  add(G.rStock, M.gunTrim, 0, -0.01, 0.22);
  add(G.rMag, M.gun, 0, -0.08, -0.06, -0.2);
  add(G.rOptic, M.gun, 0, 0.056, -0.02);
  return g;
}

export function createOperatorMesh(actor) {
  const G = getGeos();
  const M = getMats();
  const isHeavy = actor.archetype === 'heavy';
  const uniform = actor.team === 0 ? M.fUniform : M.eUniform;
  const vest = isHeavy ? M.heavyVest : (actor.team === 0 ? M.fVest : M.eVest);
  const helmetMat = isHeavy ? M.heavyVest : (actor.team === 0 ? M.fHelmet : M.eHelmet);
  const accent = isHeavy ? M.heavyAccent : (actor.team === 0 ? M.fAccent : M.eAccent);
  const faceMat = actor.team === 0 ? M.skinF : M.skinE;

  const root = new THREE.Group();

  const tag = (m, zone = 'body') => {
    m.userData.actor = actor;
    m.userData.zone = zone;
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  };

  // Hips root pivot (supports realistic knee bend, crouch, downed collapse, flat death sprawl)
  const hips = new THREE.Group();
  hips.position.set(0, 0.94, 0);
  root.add(hips);

  const pelvis = tag(new THREE.Mesh(G.pelvis, uniform), 'body');
  pelvis.scale.set(1.06, 1.0, 0.78);
  hips.add(pelvis);

  const belt = tag(new THREE.Mesh(G.belt, M.pad), 'body');
  belt.position.set(0, 0.06, 0);
  belt.scale.set(1.06, 1.0, 0.8);
  hips.add(belt);

  const holster = tag(new THREE.Mesh(G.holster, M.pad), 'body');
  holster.position.set(0.18, -0.06, 0);
  hips.add(holster);

  // Torso hierarchy
  const torso = new THREE.Group();
  torso.position.set(0, 0.10, 0);
  hips.add(torso);

  const waist = tag(new THREE.Mesh(G.waist, uniform), 'body');
  waist.position.set(0, 0.09, 0);
  waist.scale.set(1.05, 1.0, 0.78);
  torso.add(waist);

  const chest = tag(new THREE.Mesh(G.chest, uniform), 'body');
  chest.position.set(0, 0.30, 0);
  chest.scale.set(1.08, 1.0, 0.76);
  torso.add(chest);

  // Plate carrier + pouches + straps + back pack
  const vestCore = tag(new THREE.Mesh(G.vestCore, vest), 'body');
  vestCore.position.set(0, 0.29, -0.01);
  torso.add(vestCore);

  for (let i = -1; i <= 1; i++) {
    const pouch = tag(new THREE.Mesh(G.magPouch, M.pad), 'body');
    pouch.position.set(i * 0.088, 0.21, -0.155);
    torso.add(pouch);
  }
  const ls = tag(new THREE.Mesh(G.strap, M.pad), 'body');
  ls.position.set(-0.115, 0.46, 0);
  const rs = tag(new THREE.Mesh(G.strap, M.pad), 'body');
  rs.position.set(0.115, 0.46, 0);
  torso.add(ls, rs);

  // Team IFF glow patch on chest and shoulders
  const iffFront = tag(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.042, 0.02), accent), 'body');
  iffFront.position.set(0, 0.38, -0.152);
  torso.add(iffFront);
  const iffBack = tag(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.042, 0.02), accent), 'body');
  iffBack.position.set(0, 0.40, 0.212);
  torso.add(iffBack);

  const pack = tag(new THREE.Mesh(G.pack, vest), 'body');
  pack.position.set(0, 0.29, 0.175);
  torso.add(pack);

  const ant = new THREE.Mesh(G.antenna, M.gun);
  ant.position.set(0.11, 0.52, 0.18);
  torso.add(ant);

  // Neck & Head
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.48, 0);
  torso.add(headPivot);

  const neck = tag(new THREE.Mesh(G.neck, M.neckSkin), 'head');
  neck.position.set(0, 0.04, 0);
  headPivot.add(neck);

  const head = tag(new THREE.Mesh(G.head, faceMat), 'head');
  head.position.set(0, 0.16, -0.01);
  head.scale.set(0.92, 1.06, 0.98);
  // Rotate sphere so canvas face center aligns with -Z (forward)
  head.rotation.y = Math.PI / 2;
  headPivot.add(head);

  // Detachable Helmet Group (flies off on headshot!)
  const helmetGroup = new THREE.Group();
  helmetGroup.position.set(0, 0.185, -0.005);
  const dome = tag(new THREE.Mesh(G.helmet, helmetMat), 'head');
  dome.scale.set(0.96, 1.0, 1.04);
  helmetGroup.add(dome);
  const rim = tag(new THREE.Mesh(G.helmetRim, M.pad), 'head');
  rim.rotation.x = Math.PI / 2;
  rim.scale.set(0.96, 1.04, 1);
  helmetGroup.add(rim);
  const earL = tag(new THREE.Mesh(G.earCup, M.pad), 'head');
  earL.position.set(-0.145, -0.02, 0.01);
  const earR = tag(new THREE.Mesh(G.earCup, M.pad), 'head');
  earR.position.set(0.145, -0.02, 0.01);
  helmetGroup.add(earL, earR);
  const goggles = tag(new THREE.Mesh(G.goggles, M.goggles), 'head');
  goggles.position.set(0, 0.005, -0.125);
  helmetGroup.add(goggles);
  const nvgMount = tag(new THREE.Mesh(G.nvgMount, M.gun), 'head');
  nvgMount.position.set(0, 0.068, -0.142);
  helmetGroup.add(nvgMount);
  const nvgL = new THREE.Mesh(G.nvgTube, M.gun);
  nvgL.rotation.x = Math.PI / 2;
  nvgL.position.set(-0.028, 0.065, -0.18);
  const nvgR = new THREE.Mesh(G.nvgTube, M.gun);
  nvgR.rotation.x = Math.PI / 2;
  nvgR.position.set(0.028, 0.065, -0.18);
  const lensL = new THREE.Mesh(new THREE.CircleGeometry(0.012, 8), M.nvgLens);
  lensL.rotation.y = Math.PI;
  lensL.position.set(-0.028, 0.065, -0.219);
  const lensR = new THREE.Mesh(new THREE.CircleGeometry(0.012, 8), M.nvgLens);
  lensR.rotation.y = Math.PI;
  lensR.position.set(0.028, 0.065, -0.219);
  helmetGroup.add(nvgL, nvgR, lensL, lensR);
  // Helmet rear IFF patch
  const helmAccent = new THREE.Mesh(new THREE.BoxGeometry(0.10, 0.028, 0.02), accent);
  helmAccent.position.set(0, 0.03, 0.148);
  helmetGroup.add(helmAccent);
  headPivot.add(helmetGroup);

  // Arms with shoulder/elbow articulation
  const buildArm = (side) => {
    const sh = new THREE.Group();
    sh.position.set(side * 0.25, 0.41, 0);
    const ball = tag(new THREE.Mesh(G.shoulderBall, uniform), 'limb');
    sh.add(ball);
    const sPad = tag(new THREE.Mesh(G.shoulderPad, vest), 'limb');
    sPad.position.set(side * 0.02, -0.01, 0);
    sh.add(sPad);
    const uArm = tag(new THREE.Mesh(G.upperArm, uniform), 'limb');
    uArm.position.set(0, -0.14, 0);
    sh.add(uArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -0.27, 0);
    sh.add(elbow);
    const fArm = tag(new THREE.Mesh(G.foreArm, uniform), 'limb');
    fArm.position.set(0, -0.13, 0);
    elbow.add(fArm);
    const hand = tag(new THREE.Mesh(G.hand, M.glove), 'limb');
    hand.position.set(0, -0.26, 0);
    elbow.add(hand);

    torso.add(sh);
    return { shoulder: sh, elbow };
  };

  const leftArm = buildArm(-1);
  const rightArm = buildArm(1);

  // Two-handed tactical carbine attached to right hand/torso
  const rifleGroup = new THREE.Group();
  rifleGroup.position.set(0.14, 0.26, -0.28);
  const addR = (geo, mat, x, y, z, rx = 0) => {
    const m = tag(new THREE.Mesh(geo, mat), 'body');
    m.position.set(x, y, z);
    m.rotation.x = rx;
    rifleGroup.add(m);
  };
  addR(G.rRec, M.gun, 0, 0, 0);
  addR(G.rGuard, M.gunTrim, 0, 0.008, -0.27);
  addR(G.rBarrel, M.gun, 0, 0.008, -0.49, Math.PI / 2);
  addR(G.rStock, M.gunTrim, 0, -0.012, 0.22);
  addR(G.rMag, M.gun, 0, -0.085, -0.06, -0.18);
  addR(G.rOptic, M.gun, 0, 0.056, -0.02);

  const muzzleFlash = new THREE.Mesh(G.rFlash, M.flash);
  muzzleFlash.rotation.x = -Math.PI / 2;
  muzzleFlash.position.set(0, 0.008, -0.71);
  muzzleFlash.visible = false;
  rifleGroup.add(muzzleFlash);
  torso.add(rifleGroup);

  // Set realistic ready firing arm pose
  rightArm.shoulder.rotation.set(1.05, 0.16, 0.08);
  rightArm.elbow.rotation.set(0.55, 0, 0);
  leftArm.shoulder.rotation.set(1.12, -0.58, -0.15);
  leftArm.elbow.rotation.set(0.42, 0, 0);

  // Legs with hip/knee/boot articulation
  const buildLeg = (side) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.105, -0.04, 0);
    const thigh = tag(new THREE.Mesh(G.thigh, uniform), 'limb');
    thigh.position.set(0, -0.21, 0);
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -0.42, 0);
    hip.add(knee);
    const pad = tag(new THREE.Mesh(G.kneePad, M.pad), 'limb');
    pad.position.set(0, 0, -0.062);
    pad.scale.set(0.95, 1.05, 0.55);
    knee.add(pad);

    const shin = tag(new THREE.Mesh(G.shin, uniform), 'limb');
    shin.position.set(0, -0.22, 0);
    knee.add(shin);

    const bootAnkle = tag(new THREE.Mesh(G.bootAnkle, M.boot), 'limb');
    bootAnkle.position.set(0, -0.41, 0);
    knee.add(bootAnkle);
    const bootSole = tag(new THREE.Mesh(G.bootSole, M.boot), 'limb');
    bootSole.position.set(0, -0.455, -0.05);
    knee.add(bootSole);

    hips.add(hip);
    return { hip, knee };
  };

  const leftLeg = buildLeg(-1);
  const rightLeg = buildLeg(1);

  if (isHeavy) root.scale.setScalar(1.14);

  actor.group = root;
  actor.rig = { hips, torso, headPivot, helmetGroup, rifleGroup, leftArm, rightArm, leftLeg, rightLeg };
  actor.muzzleFlash = muzzleFlash;
  return root;
}

export function resetOperatorPose(actor) {
  if (!actor.rig) return;
  const r = actor.rig;
  r.hips.position.set(0, 0.94, 0);
  r.hips.rotation.set(0, 0, 0);
  r.torso.rotation.set(0, 0, 0);
  r.headPivot.rotation.set(0, 0, 0);
  r.helmetGroup.visible = true;
  r.rifleGroup.visible = true;
  r.leftLeg.hip.rotation.set(0, 0, 0);
  r.leftLeg.knee.rotation.set(0, 0, 0);
  r.rightLeg.hip.rotation.set(0, 0, 0);
  r.rightLeg.knee.rotation.set(0, 0, 0);
  r.rightArm.shoulder.rotation.set(1.05, 0.16, 0.08);
  r.rightArm.elbow.rotation.set(0.55, 0, 0);
  r.leftArm.shoulder.rotation.set(1.12, -0.58, -0.15);
  r.leftArm.elbow.rotation.set(0.42, 0, 0);
  actor.group.rotation.set(0, actor.group.rotation.y, 0);
  actor.group.visible = true;
}

const _tmpA = new THREE.Vector3();
const _tmpB = new THREE.Vector3();
const _to = new THREE.Vector3();
const _move = new THREE.Vector3();
const _side = new THREE.Vector3();

export function updateBotAI(bot, dt, ctx) {
  const { actors, bvh, arena, map, mode, objectives, waypoints, difficulty, elapsed, onBotShoot, onBleedout } = ctx;
  const diff = DIFFICULTIES[difficulty] || DIFFICULTIES.veteran;
  const r = bot.rig;

  bot.protection = Math.max(0, bot.protection - dt);
  bot.recentlyFired = Math.max(0, bot.recentlyFired - dt);
  bot.flashTimer = Math.max(0, (bot.flashTimer || 0) - dt);
  bot.blindTimer = Math.max(0, (bot.blindTimer || 0) - dt);
  bot.flinchTimer = Math.max(0, (bot.flinchTimer || 0) - dt);

  if (bot.muzzleFlash) bot.muzzleFlash.visible = bot.state === 'alive' && bot.flashTimer > 0;

  // DEAD state: flat sprawled collapse pose
  if (bot.state === 'dead') {
    bot.respawn -= dt;
    const k = Math.min(1, dt * 8.5);
    r.hips.position.y = THREE.MathUtils.lerp(r.hips.position.y, 0.14, k);
    r.torso.rotation.x = THREE.MathUtils.lerp(r.torso.rotation.x, -1.52, k);
    r.torso.rotation.z = THREE.MathUtils.lerp(r.torso.rotation.z, 0.25 * (bot.collapseSide || 1), k);
    r.headPivot.rotation.x = THREE.MathUtils.lerp(r.headPivot.rotation.x, 0.25, k);
    r.leftLeg.hip.rotation.set(THREE.MathUtils.lerp(r.leftLeg.hip.rotation.x, -1.45, k), 0, 0.18);
    r.leftLeg.knee.rotation.x = THREE.MathUtils.lerp(r.leftLeg.knee.rotation.x, -0.25, k);
    r.rightLeg.hip.rotation.set(THREE.MathUtils.lerp(r.rightLeg.hip.rotation.x, -1.50, k), 0, -0.22);
    r.rightLeg.knee.rotation.x = THREE.MathUtils.lerp(r.rightLeg.knee.rotation.x, -0.15, k);
    r.leftArm.shoulder.rotation.set(THREE.MathUtils.lerp(r.leftArm.shoulder.rotation.x, -0.6, k), -0.4, -0.85);
    r.rightArm.shoulder.rotation.set(THREE.MathUtils.lerp(r.rightArm.shoulder.rotation.x, -0.2, k), 0.3, 0.78);
    r.rifleGroup.visible = false;
    if (bot.respawn < 0.8) bot.group.visible = false;
    return;
  }

  // DOWNED state (击倒濒死): drops to ground, clutches chest, slowly bleeds out
  if (bot.state === 'downed') {
    bot.downedTimer -= dt;
    bot.downedHp -= dt * 12;
    const k = Math.min(1, dt * 10);
    const writhe = Math.sin(elapsed * 5.2 + bot.seed) * 0.06;
    r.hips.position.y = THREE.MathUtils.lerp(r.hips.position.y, 0.22, k);
    r.torso.rotation.x = THREE.MathUtils.lerp(r.torso.rotation.x, -0.62 + writhe, k);
    r.torso.rotation.z = THREE.MathUtils.lerp(r.torso.rotation.z, writhe * 0.8, k);
    r.headPivot.rotation.x = THREE.MathUtils.lerp(r.headPivot.rotation.x, 0.35 + writhe, k);
    r.leftLeg.hip.rotation.set(THREE.MathUtils.lerp(r.leftLeg.hip.rotation.x, 1.15, k), 0, 0.14);
    r.leftLeg.knee.rotation.x = THREE.MathUtils.lerp(r.leftLeg.knee.rotation.x, -1.25, k);
    r.rightLeg.hip.rotation.set(THREE.MathUtils.lerp(r.rightLeg.hip.rotation.x, 0.92, k), 0, -0.16);
    r.rightLeg.knee.rotation.x = THREE.MathUtils.lerp(r.rightLeg.knee.rotation.x, -1.05, k);
    r.leftArm.shoulder.rotation.set(THREE.MathUtils.lerp(r.leftArm.shoulder.rotation.x, 0.9, k), -0.65, -0.25);
    r.leftArm.elbow.rotation.x = THREE.MathUtils.lerp(r.leftArm.elbow.rotation.x, 1.0, k);
    r.rightArm.shoulder.rotation.set(THREE.MathUtils.lerp(r.rightArm.shoulder.rotation.x, -0.45, k), 0.2, 0.52);
    r.rightArm.elbow.rotation.x = THREE.MathUtils.lerp(r.rightArm.elbow.rotation.x, 0.6, k);
    r.rifleGroup.visible = false;

    if (bot.downedTimer <= 0 || bot.downedHp <= 0) {
      onBleedout?.(bot);
    }
    return;
  }

  // ALIVE state
  if (elapsed - bot.lastDamage > 7 && bot.health < bot.maxHealth) {
    bot.health = Math.min(bot.maxHealth, bot.health + 12 * dt);
  }

  if (bot.blindTimer > 0) {
    bot.group.rotation.y += dt * 1.4;
    bot.group.position.copy(bot.position);
    return;
  }

  bot.thinkTimer -= dt;
  bot.fireTimer -= dt;
  bot.strafeTimer -= dt;
  bot.waypointTimer = (bot.waypointTimer || 0) - dt;

  if (bot.thinkTimer <= 0) {
    bot.thinkTimer = diff.thinkMs * (0.85 + Math.random() * 0.3);
    let best = null;
    let bestScore = Infinity;
    for (const other of actors) {
      if (other.state !== 'alive' || other.team === bot.team) continue;
      const d = bot.position.distanceTo(other.position);
      _tmpA.set(bot.position.x, bot.position.y + 1.45, bot.position.z);
      _tmpB.set(other.position.x, other.position.y + 1.42, other.position.z);
      const dir = _tmpB.clone().sub(_tmpA);
      const len = dir.length();
      let visible = false;
      if (len > 0.1 && len < 95) {
        dir.divideScalar(len);
        const hit = raycastWorld(bvh, _tmpA, dir, len);
        visible = !hit || hit.distance >= len - 0.5;
      }
      const score = visible ? d * 0.45 : d;
      if (score < bestScore) {
        bestScore = score;
        best = { actor: other, dist: d, visible };
      }
    }
    bot.targetInfo = best;

    if (mode === 'dom' && objectives.length > 0 && Math.random() < 0.72) {
      const want = objectives.filter((o) => o.owner !== bot.team);
      const pick = (want.length ? want : objectives)[Math.floor(Math.random() * (want.length || objectives.length))];
      bot.goal = pick.position;
    } else if (waypoints.length > 0 && (!bot.goal || bot.waypointTimer <= 0 || bot.position.distanceTo(bot.goal) < 3.0)) {
      bot.goal = waypoints[Math.floor(Math.random() * waypoints.length)];
      bot.waypointTimer = 5 + Math.random() * 4;
    }
  }

  const ti = bot.targetInfo;
  const target = ti?.actor;
  const hasLOS = !!(target?.state === 'alive' && ti.visible && bot.position.distanceTo(target.position) < 78);

  _move.set(0, 0, 0);
  if (hasLOS && target) {
    _to.subVectors(target.position, bot.position);
    const dist = _to.length();
    _to.y = 0;
    if (_to.lengthSq() > 0.01) _to.normalize();

    const preferredMin = bot.archetype === 'heavy' ? 8 : 12;
    const preferredMax = 28;
    if (dist > preferredMax) _move.add(_to);
    else if (dist < preferredMin) _move.addScaledVector(_to, -0.6);

    _side.set(-_to.z, 0, _to.x).multiplyScalar(bot.strafe * 0.65);
    _move.add(_side);
    if (bot.strafeTimer <= 0) {
      bot.strafe *= -1;
      bot.strafeTimer = 0.9 + Math.random() * 1.9;
    }

    if (bot.fireTimer <= 0) {
      bot.fireTimer = (diff.fireMin + Math.random() * (diff.fireMax - diff.fireMin)) * (bot.archetype === 'heavy' ? 0.72 : 1.0);
      bot.flashTimer = 0.055;
      bot.recentlyFired = 2.2;
      onBotShoot(bot, target, dist, diff);
    }
  } else if (bot.goal) {
    _to.subVectors(bot.goal, bot.position);
    _to.y = 0;
    if (_to.lengthSq() > 1.2) {
      _to.normalize();
      _move.add(_to);
    }
  } else if (target?.state === 'alive') {
    _to.subVectors(target.position, bot.position);
    _to.y = 0;
    if (_to.lengthSq() > 1) {
      _to.normalize();
      _move.add(_to);
    }
  }

  let moving = false;
  if (_move.lengthSq() > 0.04) {
    _move.normalize();
    const speed = diff.speed * (bot.archetype === 'rusher' ? 1.25 : bot.archetype === 'heavy' ? 0.78 : 1.0) * (hasLOS ? 0.72 : 1.0);
    bot.position.addScaledVector(_move, speed * dt);

    const pad = 2.0;
    bot.position.x = THREE.MathUtils.clamp(bot.position.x, arena.minX + pad, arena.maxX - pad);
    bot.position.z = THREE.MathUtils.clamp(bot.position.z, arena.minZ + pad, arena.maxZ - pad);

    resolveCapsuleVsBVH(bvh, bot.position, 1.78, 0.38, 2);

    const g = sampleGround(bvh, bot.position.x, bot.position.z, bot.position.y + 1.0, 6.0);
    if (g && g.normal.y > 0.58) {
      bot.groundY = g.y;
      bot.position.y = THREE.MathUtils.lerp(bot.position.y, g.y + 0.02, Math.min(1, dt * 14));
    }
    moving = true;
  }

  let desiredYaw = bot.group.rotation.y;
  if (hasLOS && target) {
    desiredYaw = Math.atan2(-(target.position.x - bot.position.x), -(target.position.z - bot.position.z));
  } else if (moving) {
    desiredYaw = Math.atan2(-_move.x, -_move.z);
  }
  let yawDiff = ((desiredYaw - bot.group.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
  bot.group.rotation.y += yawDiff * Math.min(1, dt * 8);
  bot.group.position.copy(bot.position);

  // Realistic articulated locomotion + flinch
  const phase = elapsed * (hasLOS ? 8.2 : 10.5) + bot.seed;
  const swing = moving ? Math.sin(phase) : 0;
  const opp = moving ? Math.sin(phase + Math.PI) : 0;

  const flinch = bot.flinchTimer > 0 ? Math.sin(bot.flinchTimer * 35) * 0.28 : 0;
  r.hips.position.y = THREE.MathUtils.lerp(r.hips.position.y, moving ? 0.92 + Math.abs(Math.cos(phase)) * 0.045 : 0.94, Math.min(1, dt * 12));
  r.torso.rotation.x = THREE.MathUtils.lerp(r.torso.rotation.x, (moving ? 0.14 : 0.02) - flinch, Math.min(1, dt * 12));
  r.torso.rotation.z = THREE.MathUtils.lerp(r.torso.rotation.z, flinch * 0.5, Math.min(1, dt * 12));
  r.headPivot.rotation.x = THREE.MathUtils.lerp(r.headPivot.rotation.x, moving ? -0.10 : 0, Math.min(1, dt * 12));

  r.leftLeg.hip.rotation.set(swing * 0.58, 0, 0);
  r.leftLeg.knee.rotation.x = moving ? -Math.max(0, Math.sin(phase + 0.8)) * 0.78 : -0.05;
  r.rightLeg.hip.rotation.set(opp * 0.58, 0, 0);
  r.rightLeg.knee.rotation.x = moving ? -Math.max(0, Math.sin(phase + Math.PI + 0.8)) * 0.78 : -0.05;
  r.rifleGroup.visible = true;
}
