import * as THREE from 'three';

export const WEAPON_DEFS = {
  m4a1: {
    id: 'm4a1',
    name: 'M4A1 · 深蓝改',
    shortName: 'M4A1',
    category: '突击步枪',
    caliber: '5.56×45 NATO',
    mode: '全自动',
    automatic: true,
    magSize: 30,
    reserve: 150,
    damage: 32,
    headDamage: 72,
    pellets: 1,
    rpm: 680,
    interval: 60 / 680,
    reloadTime: 1.65,
    hipSpread: 0.015,
    adsSpread: 0.0022,
    recoilPitch: 0.012,
    recoilYaw: 0.005,
    adsFov: 52,
    moveMult: 1.0,
    hipPos: [0.29, -0.27, -0.45],
    adsPos: [0, -0.188, -0.34],
    sprintPos: [0.33, -0.34, -0.40],
    sprintRot: [0.36, -0.38, -0.48],
    stats: { damage: 68, fireRate: 76, accuracy: 82, mobility: 78 },
    range: 280
  },
  mp5: {
    id: 'mp5',
    name: 'MP5-SD · 暗潮',
    shortName: 'MP5-SD',
    category: '冲锋枪',
    caliber: '9×19 SUBSONIC',
    mode: '全自动 / 消音',
    automatic: true,
    magSize: 32,
    reserve: 160,
    damage: 25,
    headDamage: 54,
    pellets: 1,
    rpm: 850,
    interval: 60 / 850,
    reloadTime: 1.45,
    hipSpread: 0.011,
    adsSpread: 0.003,
    recoilPitch: 0.009,
    recoilYaw: 0.006,
    adsFov: 58,
    moveMult: 1.12,
    suppressed: true,
    hipPos: [0.27, -0.26, -0.42],
    adsPos: [0, -0.175, -0.32],
    sprintPos: [0.31, -0.31, -0.38],
    sprintRot: [0.34, -0.42, -0.52],
    stats: { damage: 52, fireRate: 92, accuracy: 74, mobility: 95 },
    range: 190
  },
  m870: {
    id: 'm870',
    name: 'M870 · 破门者',
    shortName: 'M870',
    category: '泵动霰弹',
    caliber: '12 GAUGE BUCK',
    mode: '泵动',
    automatic: false,
    magSize: 8,
    reserve: 32,
    damage: 18,
    headDamage: 26,
    pellets: 8,
    rpm: 78,
    interval: 0.78,
    reloadTime: 2.1,
    hipSpread: 0.055,
    adsSpread: 0.036,
    recoilPitch: 0.048,
    recoilYaw: 0.016,
    adsFov: 62,
    moveMult: 0.98,
    hipPos: [0.30, -0.28, -0.46],
    adsPos: [0, -0.165, -0.36],
    sprintPos: [0.35, -0.35, -0.42],
    sprintRot: [0.32, -0.35, -0.42],
    stats: { damage: 96, fireRate: 28, accuracy: 45, mobility: 80 },
    range: 65
  },
  ax50: {
    id: 'ax50',
    name: 'AX-50 · 海鹰',
    shortName: 'AX-50',
    category: '狙击步枪',
    caliber: '.50 BMG',
    mode: '栓动',
    automatic: false,
    magSize: 5,
    reserve: 25,
    damage: 112,
    headDamage: 220,
    pellets: 1,
    rpm: 46,
    interval: 1.28,
    reloadTime: 2.4,
    hipSpread: 0.065,
    adsSpread: 0.0005,
    recoilPitch: 0.065,
    recoilYaw: 0.014,
    adsFov: 20,
    isSniper: true,
    moveMult: 0.88,
    hipPos: [0.31, -0.28, -0.50],
    adsPos: [0, -0.18, -0.24],
    sprintPos: [0.36, -0.36, -0.44],
    sprintRot: [0.38, -0.32, -0.40],
    stats: { damage: 100, fireRate: 20, accuracy: 99, mobility: 55 },
    range: 520
  },
  x16: {
    id: 'x16',
    name: 'X16 · 战术副武',
    shortName: 'X16',
    category: '半自动手枪',
    caliber: '.45 ACP',
    mode: '半自动',
    automatic: false,
    magSize: 15,
    reserve: 60,
    damage: 36,
    headDamage: 78,
    pellets: 1,
    rpm: 320,
    interval: 0.19,
    reloadTime: 1.15,
    hipSpread: 0.014,
    adsSpread: 0.0038,
    recoilPitch: 0.022,
    recoilYaw: 0.007,
    adsFov: 60,
    moveMult: 1.16,
    hipPos: [0.24, -0.24, -0.38],
    adsPos: [0, -0.155, -0.29],
    sprintPos: [0.28, -0.30, -0.33],
    sprintRot: [0.42, -0.26, -0.38],
    stats: { damage: 60, fireRate: 62, accuracy: 76, mobility: 100 },
    range: 140
  }
};

export const PRIMARY_ORDER = ['m4a1', 'mp5', 'm870', 'ax50'];

function makeMat(color, roughness = 0.55, metalness = 0.35, emissive = 0x000000) {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness, emissive });
}

function addBox(parent, w, h, d, mat, x, y, z, rx = 0, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addCyl(parent, rt, rb, h, seg, mat, x, y, z, rx = Math.PI / 2, ry = 0, rz = 0) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  parent.add(m);
  return m;
}

function addGlovedHands(group, leftPos, rightPos) {
  const glove = makeMat(0x282d2f, 0.92, 0.08);
  const knuckle = makeMat(0x161a1c, 0.65, 0.3);
  const sleeve = makeMat(0x24343e, 0.95, 0.05);

  const lHand = new THREE.Group();
  lHand.position.set(...leftPos);
  addBox(lHand, 0.095, 0.085, 0.14, glove, 0, 0, 0, 0.1, 0.25, -0.35);
  addBox(lHand, 0.098, 0.025, 0.06, knuckle, 0, 0.036, -0.02, 0.1, 0.25, -0.35);
  addBox(lHand, 0.105, 0.09, 0.24, sleeve, -0.08, -0.04, 0.17, 0.18, 0.42, -0.25);
  group.add(lHand);

  const rHand = new THREE.Group();
  rHand.position.set(...rightPos);
  addBox(rHand, 0.09, 0.085, 0.13, glove, 0, 0, 0, 0.08, -0.1, 0.18);
  addBox(rHand, 0.095, 0.025, 0.055, knuckle, 0, 0.035, -0.02, 0.08, -0.1, 0.18);
  addBox(rHand, 0.105, 0.095, 0.22, sleeve, 0.06, -0.05, 0.15, 0.22, -0.22, 0.15);
  group.add(rHand);
}

function addHoloOptic(group, y, z) {
  const frame = makeMat(0x14181b, 0.45, 0.6);
  const glass = new THREE.MeshBasicMaterial({ color: 0x67b7dc, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false });
  const dot = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  addBox(group, 0.056, 0.014, 0.095, frame, 0, y - 0.024, z);
  addBox(group, 0.008, 0.044, 0.062, frame, -0.026, y, z);
  addBox(group, 0.008, 0.044, 0.062, frame, 0.026, y, z);
  addBox(group, 0.058, 0.008, 0.062, frame, 0, y + 0.022, z);
  addBox(group, 0.044, 0.036, 0.003, glass, 0, y, z - 0.015);
  const rDot = new THREE.Mesh(new THREE.CircleGeometry(0.0032, 10), dot);
  rDot.position.set(0, y, z - 0.012);
  group.add(rDot);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.009, 0.0108, 20), dot);
  ring.position.set(0, y, z - 0.012);
  group.add(ring);
}

function createMuzzleFlash() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(
    new THREE.ConeGeometry(0.055, 0.24, 6),
    new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.92, depthWrite: false })
  );
  core.rotation.x = -Math.PI / 2;
  core.position.z = -0.10;
  g.add(core);
  const cross = new THREE.Mesh(
    new THREE.PlaneGeometry(0.24, 0.24),
    new THREE.MeshBasicMaterial({ color: 0xff9f40, transparent: true, opacity: 0.65, side: THREE.DoubleSide, depthWrite: false })
  );
  cross.position.z = -0.04;
  g.add(cross);
  g.visible = false;
  return g;
}

export function buildWeaponViewmodel(id) {
  const root = new THREE.Group();
  const metal = makeMat(0x1f262c, 0.36, 0.72);
  const darkMetal = makeMat(0x101418, 0.42, 0.65);
  const tan = makeMat(0x525d62, 0.68, 0.25);
  const accent = makeMat(0x1f7e9c, 0.45, 0.55);
  const muzzle = new THREE.Object3D();

  let mag = null;

  if (id === 'm4a1') {
    addBox(root, 0.068, 0.085, 0.34, darkMetal, 0, 0.02, -0.08);
    addBox(root, 0.062, 0.068, 0.28, tan, 0, 0.028, -0.37); // handguard
    addBox(root, 0.068, 0.012, 0.56, darkMetal, 0, 0.066, -0.22); // picatinny rail
    addBox(root, 0.056, 0.016, 0.14, accent, 0, 0.018, -0.26); // blue tactical stripe
    addCyl(root, 0.016, 0.018, 0.34, 10, metal, 0, 0.032, -0.62);
    addCyl(root, 0.024, 0.022, 0.08, 10, darkMetal, 0, 0.032, -0.78);
    addBox(root, 0.054, 0.072, 0.20, darkMetal, 0, 0.022, 0.18); // stock
    addBox(root, 0.044, 0.12, 0.062, darkMetal, 0, -0.07, 0.03, -0.24); // grip
    mag = addBox(root, 0.042, 0.18, 0.082, metal, 0, -0.095, -0.15, -0.18);
    addBox(root, 0.026, 0.08, 0.032, darkMetal, 0, -0.04, -0.37); // vert grip
    addHoloOptic(root, 0.105, -0.09);
    addGlovedHands(root, [-0.05, -0.07, -0.38], [0.06, -0.08, 0.04]);
    muzzle.position.set(0, 0.032, -0.84);
  } else if (id === 'mp5') {
    addBox(root, 0.060, 0.078, 0.28, darkMetal, 0, 0.02, -0.07);
    addCyl(root, 0.027, 0.027, 0.34, 12, metal, 0, 0.022, -0.36); // SD shroud/suppressor
    addCyl(root, 0.022, 0.022, 0.18, 12, darkMetal, 0, 0.022, -0.58); // suppressor tip
    addBox(root, 0.048, 0.014, 0.22, darkMetal, 0, 0.065, -0.08);
    addBox(root, 0.046, 0.052, 0.16, darkMetal, 0, 0.025, 0.14);
    addBox(root, 0.042, 0.11, 0.058, darkMetal, 0, -0.065, 0.02, -0.22);
    mag = addBox(root, 0.032, 0.19, 0.054, metal, 0, -0.095, -0.14, 0.24);
    addHoloOptic(root, 0.098, -0.08);
    addGlovedHands(root, [-0.045, -0.055, -0.34], [0.055, -0.075, 0.03]);
    muzzle.position.set(0, 0.022, -0.69);
  } else if (id === 'm870') {
    addBox(root, 0.066, 0.078, 0.30, metal, 0, 0.02, -0.08);
    addCyl(root, 0.021, 0.021, 0.56, 12, darkMetal, 0, 0.046, -0.44);
    addCyl(root, 0.018, 0.018, 0.48, 12, metal, 0, 0.004, -0.40);
    mag = addCyl(root, 0.026, 0.026, 0.22, 10, tan, 0, -0.002, -0.38); // pump
    addBox(root, 0.055, 0.088, 0.26, tan, 0, -0.02, 0.16, 0.18);
    addBox(root, 0.022, 0.028, 0.03, darkMetal, 0, 0.072, -0.68); // front bead
    addGlovedHands(root, [-0.04, -0.055, -0.38], [0.055, -0.065, 0.06]);
    muzzle.position.set(0, 0.046, -0.74);
  } else if (id === 'ax50') {
    addBox(root, 0.072, 0.086, 0.42, tan, 0, 0.015, -0.10);
    addBox(root, 0.066, 0.058, 0.34, darkMetal, 0, 0.025, -0.42);
    addCyl(root, 0.019, 0.022, 0.58, 12, metal, 0, 0.036, -0.72);
    addBox(root, 0.048, 0.034, 0.09, darkMetal, 0, 0.036, -1.03); // muzzle brake
    // Huge tactical scope
    addCyl(root, 0.028, 0.028, 0.28, 14, darkMetal, 0, 0.105, -0.12);
    addCyl(root, 0.042, 0.028, 0.11, 14, darkMetal, 0, 0.105, -0.30);
    addCyl(root, 0.032, 0.028, 0.08, 14, darkMetal, 0, 0.105, 0.04);
    addBox(root, 0.046, 0.035, 0.04, metal, 0, 0.072, -0.05);
    addBox(root, 0.046, 0.035, 0.04, metal, 0, 0.072, -0.20);
    // Bolt handle
    addCyl(root, 0.008, 0.008, 0.06, 8, metal, 0.05, 0.02, 0.02, 0, 0, Math.PI / 2);
    mag = addBox(root, 0.048, 0.14, 0.11, darkMetal, 0, -0.075, -0.16);
    addGlovedHands(root, [-0.05, -0.07, -0.40], [0.06, -0.075, 0.06]);
    muzzle.position.set(0, 0.036, -1.09);
  } else {
    // x16 pistol
    addBox(root, 0.046, 0.048, 0.24, metal, 0, 0.038, -0.08);
    addBox(root, 0.042, 0.032, 0.20, darkMetal, 0, 0.005, -0.07);
    addBox(root, 0.042, 0.12, 0.058, darkMetal, 0, -0.06, 0.0, -0.18);
    mag = addBox(root, 0.032, 0.09, 0.044, metal, 0, -0.065, 0.0, -0.18);
    addBox(root, 0.012, 0.014, 0.012, accent, 0, 0.068, -0.18);
    addBox(root, 0.026, 0.012, 0.012, accent, 0, 0.068, 0.02);
    addGlovedHands(root, [-0.045, -0.065, -0.02], [0.042, -0.07, 0.03]);
    muzzle.position.set(0, 0.038, -0.22);
  }

  const flash = createMuzzleFlash();
  flash.position.copy(muzzle.position);
  root.add(muzzle);
  root.add(flash);

  return { root, muzzle, flash, mag };
}

export function buildKnifeViewmodel() {
  const g = new THREE.Group();
  const handle = makeMat(0x1f2529, 0.85, 0.2);
  const blade = makeMat(0x9fb0bc, 0.22, 0.92);
  const glove = makeMat(0x282d2f, 0.9, 0.1);
  addBox(g, 0.032, 0.036, 0.15, handle, 0, 0, 0);
  addBox(g, 0.048, 0.012, 0.06, handle, 0, 0, -0.08);
  addBox(g, 0.008, 0.038, 0.20, blade, 0, 0.006, -0.19);
  addBox(g, 0.095, 0.09, 0.14, glove, 0.01, -0.02, 0.02);
  g.visible = false;
  return g;
}
