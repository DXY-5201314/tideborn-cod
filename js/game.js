import * as THREE from 'three';
import { COMBAT_MAPS, SHIPS, IS_STATIC_WEB, mapPreviewUrl } from './maps.js';
import { loadMapPackage, loadShipPackage, disposeSceneGroup } from './mapLoader.js';
import { resolveCapsuleVsBVH, raycastWorld, sampleGround } from './physics.js';
import { WEAPON_DEFS, PRIMARY_ORDER, buildWeaponViewmodel, buildKnifeViewmodel } from './weapons.js';
import { CodAudio } from './audio.js';
import { createOperatorMesh, resetOperatorPose, buildDroppedRifleMesh, updateBotAI } from './bots.js';
import { SailingFishingSession } from './sailing.js';

const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);

const audio = new CodAudio();
const canvas = $('#game-canvas');
const minimapCanvas = $('#minimap');
const mctx = minimapCanvas.getContext('2d');

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.04;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const MODE_LABELS = { tdm: '团队死斗', dom: '据点争夺', survival: '波次生存' };

const S = {
  phase: 'lobby', // lobby | loading | ready | playing | sailing | results
  selectedMap: 0,
  selectedShip: 2, // default 东方红3 flagship
  mode: 'tdm',
  difficulty: 'veteran',
  quality: IS_STATIC_WEB ? 'lite' : 'full',
  primaryId: 'm4a1',
  sensitivity: 1.0,
  baseFov: 78,

  map: null,
  pkg: null,
  sailSession: null,
  camera: null,
  weaponMount: null,
  weaponViews: {},
  knifeView: null,

  matchRunning: false,
  paused: false,
  ended: false,
  pointerLocked: false,
  fallbackLook: false,

  actors: [],
  player: null,
  scores: [0, 0],
  scoreLimit: 50,
  timeLeft: 300,
  elapsed: 0,
  wave: 1,

  keys: {},
  firing: false,
  ads: false,
  triggerConsumed: false,
  yaw: 0,
  pitch: 0,
  recoilPitch: 0,
  recoilYaw: 0,
  eyeHeight: 1.72,
  vy: 0,
  grounded: true,
  crouch: false,
  sprint: false,
  slideTimer: 0,
  slideDir: new THREE.Vector3(),
  bob: 0,
  breathTime: 0,
  weaponKick: 0,
  flashTimer: 0,
  meleeTimer: 0,
  inspectTimer: 0,
  oobTimer: 0,

  weapons: [],
  weaponIndex: 0,
  nextShot: 0,
  reloadTimer: 0,
  fragCount: 2,
  flashCount: 2,
  grenades: [],
  effects: [],
  physicsProps: [], // dropped rifles & popped helmets!
  airstrikes: [],
  jets: [],
  objectiveMeshes: [],

  streak: 0,
  bestStreak: 0,
  multiKills: 0,
  lastKillTime: -10,
  uavTimer: 0,
  streakReady: { uav: false, airstrike: false, armor: false },
  damageFlash: 0,
  flashBlind: 0,
  damageIndicators: [],
  enemyPings: [],

  stats: { kills: 0, downs: 0, deaths: 0, headshots: 0, shots: 0, hits: 0 },
  announceUntil: 0,
  medalUntil: 0,
  miniTimer: 0,
  fps: 60,
  fpsFrames: 0,
  fpsClock: 0,
  lastFrame: performance.now(),
  loadToken: 0,
  pendingKind: 'map' // 'map' | 'ship'
};

/* =================== LOBBY =================== */
function initLobby() {
  $$('.nav-tab').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.tab)));
  $$('[data-jump-tab]').forEach((b) => b.addEventListener('click', () => switchTab(b.dataset.jumpTab)));

  // 5 Campus Combat Maps
  const quickList = $('#quick-map-list');
  COMBAT_MAPS.forEach((m, i) => {
    const q = document.createElement('button');
    q.className = 'quick-item' + (i === 0 ? ' active' : '');
    q.innerHTML = `
      <div class="quick-thumb" style="background-image:url('${mapPreviewUrl(m, S.quality)}')"></div>
      <div class="quick-info"><b>${m.name}</b><small>${m.typeLabel} · ${m.sector}</small></div>
      <span class="quick-num">${m.id}</span>
    `;
    q.addEventListener('click', () => selectMap(i));
    quickList.appendChild(q);
  });

  // 3 Drivable Ocean Ships
  const shipCards = $('#ship-cards');
  const pauseShips = $('#sail-pause-ships');
  SHIPS.forEach((sh, i) => {
    const c = document.createElement('button');
    c.className = 'ship-card' + (i === S.selectedShip ? ' active' : '');
    c.innerHTML = `
      <div class="ship-card-img" style="background-image:url('${mapPreviewUrl(sh, S.quality)}')">
        <span class="ship-card-badge">${sh.rarityLabel}</span>
      </div>
      <div class="ship-card-body">
        <b>${sh.name}</b>
        <small>${sh.en} · ${sh.role}</small>
        <p>${sh.brief}</p>
        <div class="ship-specs">
          <span>船长 ${sh.length}m</span>
          <span>极速 ${sh.maxKnots} 节</span>
          <span>完整 ${sh.fullMB}MB</span>
        </div>
      </div>
    `;
    c.addEventListener('click', () => selectShip(i));
    shipCards.appendChild(c);

    const pb = document.createElement('button');
    pb.className = 'seg';
    pb.textContent = sh.name;
    pb.addEventListener('click', () => startLoadShip(i));
    pauseShips.appendChild(pb);
  });

  // Weapons
  const wc = $('#weapon-cards');
  PRIMARY_ORDER.forEach((id) => {
    const w = WEAPON_DEFS[id];
    const el = document.createElement('button');
    el.className = 'weapon-card' + (id === S.primaryId ? ' active' : '');
    el.dataset.wid = id;
    el.innerHTML = `<small>${w.category}</small><b>${w.name}</b><span>${w.caliber} · ${w.magSize}发</span>`;
    el.addEventListener('click', () => selectPrimary(id));
    wc.appendChild(el);
  });

  $$('#mode-selector .seg').forEach((b) => b.addEventListener('click', () => {
    S.mode = b.dataset.mode;
    $$('#mode-selector .seg').forEach((x) => x.classList.toggle('active', x === b));
  }));
  $$('#diff-selector .seg').forEach((b) => b.addEventListener('click', () => {
    S.difficulty = b.dataset.diff;
    $$('#diff-selector .seg').forEach((x) => x.classList.toggle('active', x === b));
  }));
  $$('#quality-selector .seg').forEach((b) => {
    b.classList.toggle('active', b.dataset.quality === S.quality);
    b.addEventListener('click', () => {
      S.quality = b.dataset.quality;
      $$('#quality-selector .seg').forEach((x) => x.classList.toggle('active', x === b));
      $('#quality-badge').textContent = S.quality === 'full' ? '完整原貌' : '轻量极速';
      selectMap(S.selectedMap);
      refreshLobbyPreviews();
    });
  });
  $('#quality-badge').textContent = S.quality === 'full' ? '完整原貌' : '轻量极速';

  const bindSlider = (id, labelId, fmt, cb) => {
    $(id).addEventListener('input', () => {
      const v = parseFloat($(id).value);
      $(labelId).textContent = fmt(v);
      cb(v);
    });
  };
  bindSlider('#sens-slider', '#sens-val', (v) => v.toFixed(2), (v) => { S.sensitivity = v; $('#p-sens').value = v; $('#p-sens-val').textContent = v.toFixed(2); });
  bindSlider('#fov-slider', '#fov-val', (v) => `${Math.round(v)}°`, (v) => { S.baseFov = v; $('#p-fov').value = v; $('#p-fov-val').textContent = `${Math.round(v)}°`; });
  bindSlider('#vol-slider', '#vol-val', (v) => `${Math.round(v)}%`, (v) => { audio.setVolume(v / 100); $('#p-vol').value = v; $('#p-vol-val').textContent = `${Math.round(v)}%`; });
  bindSlider('#p-sens', '#p-sens-val', (v) => v.toFixed(2), (v) => { S.sensitivity = v; $('#sens-slider').value = v; $('#sens-val').textContent = v.toFixed(2); });
  bindSlider('#p-fov', '#p-fov-val', (v) => `${Math.round(v)}°`, (v) => { S.baseFov = v; $('#fov-slider').value = v; $('#fov-val').textContent = `${Math.round(v)}°`; });
  bindSlider('#p-vol', '#p-vol-val', (v) => `${Math.round(v)}%`, (v) => { audio.setVolume(v / 100); $('#vol-slider').value = v; $('#vol-val').textContent = `${Math.round(v)}%`; });

  $('#mute-toggle').addEventListener('change', (e) => audio.setMuted(e.target.checked));
  $('#radio-toggle').addEventListener('change', (e) => { audio.radioEnabled = e.target.checked; });
  $('#p-primary').addEventListener('change', (e) => { selectPrimary(e.target.value); if (S.matchRunning) { rebuildPlayerWeapons(); updateWeaponHUD(); } });

  $('#deploy-btn').addEventListener('click', () => { audio.resume(); startLoadMap(S.selectedMap); });
  $('#sail-launch-btn').addEventListener('click', () => { audio.resume(); startLoadShip(S.selectedShip); });
  $('#enter-btn').addEventListener('click', () => { audio.resume(); enterLoadedMode(); });
  $('#load-retry-lite').addEventListener('click', () => {
    S.quality = 'lite'; $('#quality-badge').textContent = '轻量极速';
    if (S.pendingKind === 'ship') startLoadShip(S.selectedShip); else startLoadMap(S.selectedMap);
  });
  $('#load-back-btn').addEventListener('click', quitToLobby);

  $('#resume-btn').addEventListener('click', () => { audio.resume(); requestPointerLock(); });
  $('#restart-btn').addEventListener('click', () => { audio.resume(); resetMatch(); requestPointerLock(); });
  $('#quit-btn').addEventListener('click', quitToLobby);

  $('#sail-resume-btn').addEventListener('click', () => { if (S.sailSession) { S.sailSession.paused = false; $('#sail-pause').classList.add('hidden'); } });
  $('#sail-switch-mode-btn').addEventListener('click', () => { if (S.sailSession) { S.sailSession.paused = false; $('#sail-pause').classList.add('hidden'); S.sailSession.toggleMode(); } });
  $('#sail-quit-btn').addEventListener('click', quitToLobby);

  $('#res-replay').addEventListener('click', () => { audio.resume(); resetMatch(); requestPointerLock(); });
  $('#res-next').addEventListener('click', () => { audio.resume(); selectMap((S.selectedMap + 1) % COMBAT_MAPS.length); startLoadMap(S.selectedMap); });
  $('#res-lobby').addEventListener('click', quitToLobby);

  selectMap(0);
  selectShip(2);
  selectPrimary('m4a1');
}

function refreshLobbyPreviews() {
  const qs = $$('.quick-thumb');
  COMBAT_MAPS.forEach((m, i) => {
    if (qs[i]) qs[i].style.backgroundImage = `url('${mapPreviewUrl(m, S.quality)}')`;
  });
  const sc = $$('.ship-card-img');
  SHIPS.forEach((sh, i) => {
    if (sc[i]) sc[i].style.backgroundImage = `url('${mapPreviewUrl(sh, S.quality)}')`;
  });
}

function switchTab(id) {
  $$('.nav-tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === id));
  $$('.tab-panel').forEach((p) => p.classList.toggle('active', p.id === `tab-${id}`));
  if (id === 'fleet') $('#lobby-bg').style.backgroundImage = `url('${mapPreviewUrl(SHIPS[S.selectedShip], S.quality)}')`;
  else if (id === 'play') $('#lobby-bg').style.backgroundImage = `url('${mapPreviewUrl(COMBAT_MAPS[S.selectedMap], S.quality)}')`;
}

function selectMap(i) {
  S.selectedMap = i;
  const m = COMBAT_MAPS[i];
  $('#lobby-bg').style.backgroundImage = `url('${mapPreviewUrl(m, S.quality)}')`;
  $('#hero-index').textContent = m.id;
  $('#hero-sector').textContent = m.sector;
  $('#hero-type').textContent = m.typeLabel;
  $('#hero-name').textContent = m.name;
  $('#hero-en').textContent = m.en;
  $('#hero-brief').textContent = m.brief;
  const mb = S.quality === 'full' ? m.fullMB : m.liteMB;
  $('#strip-size').textContent = `${mb} MB ${S.quality === 'full' ? '完整原貌' : '轻量极速'}`;
  $$('.quick-item').forEach((el, j) => el.classList.toggle('active', j === i));
}

function selectShip(i) {
  S.selectedShip = i;
  const sh = SHIPS[i];
  $$('.ship-card').forEach((el, j) => el.classList.toggle('active', j === i));
  if ($('#tab-fleet').classList.contains('active')) {
    $('#lobby-bg').style.backgroundImage = `url('${mapPreviewUrl(sh, S.quality)}')`;
  }
}

function selectPrimary(id) {
  S.primaryId = id;
  const w = WEAPON_DEFS[id];
  $$('.weapon-card').forEach((el) => el.classList.toggle('active', el.dataset.wid === id));
  $('#strip-primary').textContent = w.name;
  $('#p-primary').value = id;
  $('#wd-cat').textContent = w.category;
  $('#wd-name').textContent = w.name;
  $('#wd-cal').textContent = `${w.caliber} · ${w.mode}`;
  $('#bar-dmg').style.width = w.stats.damage + '%';
  $('#bar-rof').style.width = w.stats.fireRate + '%';
  $('#bar-acc').style.width = w.stats.accuracy + '%';
  $('#bar-mob').style.width = w.stats.mobility + '%';
  $('#val-dmg').textContent = w.stats.damage;
  $('#val-rof').textContent = w.stats.fireRate;
  $('#val-acc').textContent = w.stats.accuracy;
  $('#val-mob').textContent = w.stats.mobility;
  $('#wd-mag').textContent = `${w.magSize} / ${w.reserve}`;
  $('#wd-dmg-num').textContent = `${w.damage} / ${w.headDamage}`;
}

function showScreen(id) {
  ['#lobby', '#loading', '#game', '#sail-hud', '#pause', '#results'].forEach((s) => $(s).classList.add('hidden'));
  if (id) $(id).classList.remove('hidden');
}

function clearCurrentWorld() {
  if (S.sailSession) { S.sailSession.dispose(); S.sailSession = null; }
  if (S.pkg?.scene) {
    disposeSceneGroup(S.pkg.scene);
    if (S.pkg.colMesh?.geometry) {
      S.pkg.colMesh.geometry.disposeBoundsTree?.();
      S.pkg.colMesh.geometry.dispose();
    }
  }
  S.pkg = null;
  S.actors = [];
  S.grenades = [];
  S.effects = [];
  S.physicsProps = [];
  S.airstrikes = [];
  S.jets = [];
  S.objectiveMeshes = [];
}

/* =================== LOAD COMBAT MAP OR SHIP =================== */
async function startLoadMap(index) {
  const token = ++S.loadToken;
  const map = COMBAT_MAPS[index];
  S.map = map;
  S.pendingKind = 'map';
  S.phase = 'loading';
  S.matchRunning = false;
  if (document.pointerLockElement) document.exitPointerLock();

  showScreen('#loading');
  $('#loading-kicker').textContent = 'DEPLOYING · 正在进入战区';
  $('#loading-bg').style.backgroundImage = `url('${mapPreviewUrl(map, S.quality)}')`;
  $('#loading-map').textContent = map.name;
  $('#loading-mode').textContent = `${MODE_LABELS[S.mode]} · ${S.quality === 'full' ? '完整原貌' : '轻量极速'}`;
  $('#loading-brief').textContent = map.brief;
  $('#load-ready-actions').classList.add('hidden');
  $('#load-error-actions').classList.add('hidden');
  clearCurrentWorld();

  try {
    const pkg = await loadMapPackage(map, S.quality, ({ phase, percent, detail }) => {
      if (token !== S.loadToken) return;
      $('#loading-phase').textContent = phase;
      $('#loading-percent').textContent = percent + '%';
      $('#loading-progress').style.width = percent + '%';
      $('#loading-sub').textContent = detail || '';
    });
    if (token !== S.loadToken) { disposeSceneGroup(pkg.scene); return; }

    S.pkg = pkg;
    renderer.toneMappingExposure = map.exposure;
    S.camera = new THREE.PerspectiveCamera(S.baseFov, innerWidth / innerHeight, 0.05, 3200);
    S.camera.rotation.order = 'YXZ';
    pkg.scene.add(S.camera);
    setupWeaponMount();
    createObjectiveRings();
    createActorsForMode();

    $('#map-label-name').textContent = map.name;
    $('#enter-btn-label').textContent = '进入战斗';
    $('#load-ready-actions').classList.remove('hidden');
    S.phase = 'ready';
    audio.deploy();
  } catch (err) {
    console.error(err);
    $('#loading-phase').textContent = '加载失败';
    $('#loading-sub').textContent = String(err.message || err);
    $('#load-error-actions').classList.remove('hidden');
  }
}

async function startLoadShip(index) {
  const token = ++S.loadToken;
  const ship = SHIPS[index];
  S.selectedShip = index;
  S.pendingKind = 'ship';
  S.phase = 'loading';
  S.matchRunning = false;
  if (document.pointerLockElement) document.exitPointerLock();

  showScreen('#loading');
  $('#loading-kicker').textContent = 'LAUNCHING VESSEL · 准备启航出海';
  $('#loading-bg').style.backgroundImage = `url('${mapPreviewUrl(ship, S.quality)}')`;
  $('#loading-map').textContent = ship.name;
  $('#loading-mode').textContent = `远洋开船与海钓 · ${ship.role}`;
  $('#loading-brief').textContent = ship.brief;
  $('#load-ready-actions').classList.add('hidden');
  $('#load-error-actions').classList.add('hidden');
  $('#sail-pause').classList.add('hidden');
  clearCurrentWorld();

  try {
    const shipPkg = await loadShipPackage(ship, S.quality, ({ phase, percent, detail }) => {
      if (token !== S.loadToken) return;
      $('#loading-phase').textContent = phase;
      $('#loading-percent').textContent = percent + '%';
      $('#loading-progress').style.width = percent + '%';
      $('#loading-sub').textContent = detail || '';
    });
    if (token !== S.loadToken) { disposeSceneGroup(shipPkg.modelRoot); return; }

    S.sailSession = new SailingFishingSession({
      renderer, audio, shipPkg,
      onQuit: quitToLobby,
      onSwitchShip: (idx) => startLoadShip(idx)
    });
    $('#sail-ship-name').textContent = ship.name;
    $('#sail-pause-ship').textContent = `当前舰船：${ship.name}`;
    $('#enter-btn-label').textContent = '启航出海';
    $('#load-ready-actions').classList.remove('hidden');
    S.phase = 'ready';
    audio.shipHorn();
  } catch (err) {
    console.error(err);
    $('#loading-phase').textContent = '舰船加载失败';
    $('#loading-sub').textContent = String(err.message || err);
    $('#load-error-actions').classList.remove('hidden');
  }
}

function enterLoadedMode() {
  if (S.pendingKind === 'ship' && S.sailSession) {
    S.phase = 'sailing';
    showScreen('#sail-hud');
    audio.radio(`欢迎登上${S.sailSession.ship.name}，祝您航行顺利，满载而归。`);
    return;
  }
  if (S.pkg) {
    S.phase = 'playing';
    showScreen('#game');
    resetMatch();
    requestPointerLock();
  }
}

/* =================== FPS SETUP & MATCH =================== */
function setupWeaponMount() {
  S.weaponMount = new THREE.Group();
  S.camera.add(S.weaponMount);
  S.weaponViews = {};
  for (const id of Object.keys(WEAPON_DEFS)) {
    const v = buildWeaponViewmodel(id);
    v.root.visible = false;
    S.weaponMount.add(v.root);
    S.weaponViews[id] = v;
  }
  S.knifeView = buildKnifeViewmodel();
  S.weaponMount.add(S.knifeView);
}

function createObjectiveRings() {
  S.objectiveMeshes = [];
  if (S.mode !== 'dom' || !S.pkg) return;
  for (const obj of S.pkg.objectives) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(obj.radius - 0.35, obj.radius, 40),
      new THREE.MeshBasicMaterial({ color: 0xdfe9ee, side: THREE.DoubleSide, transparent: true, opacity: 0.72, depthWrite: false })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.copy(obj.position).add(new THREE.Vector3(0, 0.14, 0));
    S.pkg.scene.add(ring);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4.2, 8), new THREE.MeshBasicMaterial({ color: 0xdfe9ee, transparent: true, opacity: 0.8 }));
    pole.position.copy(obj.position).add(new THREE.Vector3(0, 2.1, 0));
    S.pkg.scene.add(pole);
    S.objectiveMeshes.push({ ring, pole, obj });
  }
}

function createActorsForMode() {
  S.actors = [];
  S.player = {
    id: 'player', name: '海砺 01', team: 0, isPlayer: true,
    state: 'alive', alive: true, health: 100, maxHealth: 100, armor: 0, maxArmor: 100,
    position: new THREE.Vector3(), kills: 0, deaths: 0, lastDamage: -99, protection: 1.5
  };
  S.actors.push(S.player);

  const teamSize = S.mode === 'survival' ? 2 : Math.min(S.map.maxTeamSize, 6);
  const fNames = ['海砺 02', '海砺 03', '海砺 04', '海砺 05', '海砺 06'];
  const eNames = ['赤潮 01', '赤潮 02', '赤潮 03', '赤潮 04', '赤潮 05', '赤潮 06'];
  for (let i = 1; i < teamSize; i++) S.actors.push(makeBot(`ally-${i}`, fNames[i - 1], 0, 'assault'));
  const eCount = S.mode === 'survival' ? 6 : teamSize;
  for (let i = 0; i < eCount; i++) {
    const arch = S.mode === 'survival' && i === 5 ? 'heavy' : (i % 3 === 1 ? 'rusher' : 'assault');
    S.actors.push(makeBot(`enemy-${i}`, eNames[i % eNames.length], 1, arch));
  }
}

function makeBot(id, name, team, archetype) {
  const maxHealth = archetype === 'heavy' ? 240 : 100;
  const bot = {
    id, name, team, archetype, isPlayer: false,
    state: 'alive', alive: true, health: maxHealth, maxHealth, downedHp: 55, downedTimer: 0,
    position: new THREE.Vector3(), groundY: 0,
    kills: 0, deaths: 0, lastDamage: -99, protection: 1.2, respawn: 0,
    thinkTimer: Math.random() * 0.3, fireTimer: rand(0.4, 1.0),
    strafe: Math.random() < 0.5 ? -1 : 1, strafeTimer: rand(1, 2.5),
    targetInfo: null, goal: null, seed: Math.random() * 10, recentlyFired: 0, blindTimer: 0, flinchTimer: 0
  };
  S.pkg.scene.add(createOperatorMesh(bot));
  return bot;
}

function rebuildPlayerWeapons() {
  const pDef = WEAPON_DEFS[S.primaryId];
  const sDef = WEAPON_DEFS.x16;
  S.weapons = [{ ...pDef, mag: pDef.magSize, reserve: pDef.reserve }, { ...sDef, mag: sDef.magSize, reserve: sDef.reserve }];
  S.weaponIndex = 0;
  S.reloadTimer = 0;
  showActiveWeaponModel();
}

function resetMatch() {
  S.scores = [0, 0];
  S.scoreLimit = S.mode === 'dom' ? 150 : 50;
  S.timeLeft = S.mode === 'survival' ? 999 : 300;
  S.elapsed = 0; S.ended = false; S.paused = false; S.matchRunning = true;
  S.wave = 1; S.streak = 0; S.bestStreak = 0; S.multiKills = 0; S.uavTimer = 0;
  S.stats = { kills: 0, downs: 0, deaths: 0, headshots: 0, shots: 0, hits: 0 };
  S.streakReady = { uav: false, airstrike: false, armor: false };
  S.fragCount = 2; S.flashCount = 2; S.damageFlash = 0; S.flashBlind = 0;
  S.damageIndicators = []; S.enemyPings = [];
  S.physicsProps.forEach((p) => S.pkg.scene.remove(p.mesh)); S.physicsProps = [];
  S.grenades.forEach((g) => S.pkg.scene.remove(g.mesh)); S.grenades = [];
  S.airstrikes = [];

  $('#dom-flags').classList.toggle('hidden', S.mode !== 'dom');
  $('#mode-indicator').textContent = S.mode === 'dom' ? '据点争夺 · 150' : S.mode === 'survival' ? '第 1 波 · 生存' : '团队死斗 · 50';

  rebuildPlayerWeapons();
  S.actors.forEach((a, i) => { a.kills = 0; a.deaths = 0; spawnActor(a, i); });
  $('#killfeed').innerHTML = ''; $('#respawn-overlay').classList.add('hidden');
  updateScoreHUD(); updateWeaponHUD(); updateVitalsHUD(); updateStreakHUD();
  showAnnounce(`${S.map.name} · ${MODE_LABELS[S.mode]}`, '击倒敌人后补枪消灭 · 爆头一击必杀并击飞头盔', 3000);
}

function spawnActor(actor, idx = 0) {
  const list = S.pkg.spawns[actor.team];
  const sp = list[idx % list.length] || list[0];
  actor.position.copy(sp);
  actor.health = actor.maxHealth;
  actor.state = 'alive';
  actor.alive = true;
  actor.protection = 1.4;
  actor.lastDamage = S.elapsed;

  if (actor.isPlayer) {
    actor.armor = 0;
    S.yaw = Math.atan2(-(S.pkg.arena.centerX - sp.x), -(S.pkg.arena.centerZ - sp.z));
    S.pitch = 0; S.vy = 0; S.grounded = true; S.eyeHeight = 1.72;
    S.camera.position.set(sp.x, sp.y + S.eyeHeight, sp.z);
  } else {
    actor.groundY = sp.y;
    actor.downedHp = 55;
    actor.downedTimer = 0;
    actor.group.position.copy(sp);
    resetOperatorPose(actor);
  }
}

function showActiveWeaponModel() {
  if (!S.weaponMount) return;
  const activeId = S.weapons[S.weaponIndex]?.id;
  for (const [id, v] of Object.entries(S.weaponViews)) v.root.visible = S.meleeTimer <= 0 && id === activeId && S.player?.alive;
  if (S.knifeView) S.knifeView.visible = S.meleeTimer > 0 && S.player?.alive;
}

function switchWeapon(idx) {
  if (!S.weapons.length || idx === S.weaponIndex) return;
  S.weaponIndex = idx; S.reloadTimer = 0; S.triggerConsumed = false; S.ads = false;
  showActiveWeaponModel(); updateWeaponHUD();
}

function requestPointerLock() {
  if (!canvas.requestPointerLock) { enableFallbackLook(); return; }
  const timer = setTimeout(() => { if (!S.pointerLocked) enableFallbackLook(); }, 450);
  try { const p = canvas.requestPointerLock(); if (p?.catch) p.catch(() => { clearTimeout(timer); enableFallbackLook(); }); }
  catch { clearTimeout(timer); enableFallbackLook(); }
}

function enableFallbackLook() {
  if (S.phase !== 'playing' || S.ended) return;
  S.fallbackLook = true; S.paused = false; $('#pause').classList.add('hidden');
}

document.addEventListener('pointerlockchange', () => {
  S.pointerLocked = document.pointerLockElement === canvas;
  if (S.pointerLocked) { S.fallbackLook = false; S.paused = false; $('#pause').classList.add('hidden'); }
  else if (S.phase === 'playing' && S.matchRunning && !S.ended) pauseGame();
});

function pauseGame() { S.paused = true; S.firing = false; S.ads = false; $('#pause-meta').textContent = `${S.map.name} · ${MODE_LABELS[S.mode]}`; $('#pause').classList.remove('hidden'); }
function quitToLobby() {
  S.matchRunning = false; S.ended = false; S.paused = false; S.phase = 'lobby'; S.keys = {};
  if (document.pointerLockElement) document.exitPointerLock();
  clearCurrentWorld();
  showScreen('#lobby');
  selectMap(S.selectedMap);
}

/* =================== KNOCKDOWN & ELIMINATION VFX =================== */
function spawnBloodBurst(point, dir, count = 12, color = 0xb81f1a) {
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(rand(0.03, 0.085), 5, 4),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95 })
    );
    m.position.copy(point);
    S.pkg.scene.add(m);
    const v = new THREE.Vector3(rand(-1, 1), rand(0.2, 1.3), rand(-1, 1)).normalize().multiplyScalar(rand(2, 6.5));
    if (dir) v.addScaledVector(dir, 2.2);
    S.effects.push({ obj: m, vel: v, life: rand(0.28, 0.62), max: 0.62, gravity: 11 });
  }
}

function spawnShockwaveRing(pos, color = 0xff9d3b, maxScale = 4.2) {
  const geo = new THREE.RingGeometry(0.3, 0.55, 28);
  const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true, opacity: 0.9, depthWrite: false });
  const ring = new THREE.Mesh(geo, mat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(pos.x, pos.y + 0.12, pos.z);
  S.pkg.scene.add(ring);
  S.effects.push({ obj: ring, life: 0.48, max: 0.48, expand: maxScale });
}

function spawnDustCloud(pos, count = 10) {
  for (let i = 0; i < count; i++) {
    const m = new THREE.Mesh(
      new THREE.SphereGeometry(rand(0.16, 0.36), 6, 5),
      new THREE.MeshBasicMaterial({ color: 0xbcb3a4, transparent: true, opacity: 0.55 })
    );
    m.position.set(pos.x + rand(-0.6, 0.6), pos.y + 0.25, pos.z + rand(-0.6, 0.6));
    S.pkg.scene.add(m);
    S.effects.push({ obj: m, vel: new THREE.Vector3(rand(-1.2, 1.2), rand(0.8, 2.2), rand(-1.2, 1.2)), life: rand(0.55, 0.95), max: 0.95, expand: 2.2 });
  }
}

function spawnDroppedRifle(pos, yaw) {
  const rifle = buildDroppedRifleMesh();
  rifle.position.set(pos.x, pos.y + 1.15, pos.z);
  rifle.rotation.y = yaw;
  S.pkg.scene.add(rifle);
  S.physicsProps.push({
    mesh: rifle,
    vel: new THREE.Vector3(rand(-1.6, 1.6), rand(2.2, 3.6), rand(-1.6, 1.6)),
    rotVel: new THREE.Vector3(rand(-5, 5), rand(-4, 4), rand(-5, 5)),
    life: 6.5, floorY: pos.y + 0.08
  });
}

function popHelmetOff(actor, hitDir) {
  if (!actor.rig?.helmetGroup?.visible) return;
  const worldPos = new THREE.Vector3();
  actor.rig.helmetGroup.getWorldPosition(worldPos);
  actor.rig.helmetGroup.visible = false;

  const hMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 10, 8, 0, Math.PI * 2, 0, Math.PI * 0.6),
    new THREE.MeshStandardMaterial({ color: actor.team === 0 ? 0x1d2b33 : 0x3a3229, roughness: 0.5 })
  );
  hMesh.position.copy(worldPos);
  S.pkg.scene.add(hMesh);
  const v = (hitDir ? hitDir.clone().multiplyScalar(3.5) : new THREE.Vector3(rand(-1, 1), 0, rand(-1, 1)));
  v.y = rand(4.5, 6.2);
  S.physicsProps.push({
    mesh: hMesh, vel: v,
    rotVel: new THREE.Vector3(rand(-10, 10), rand(-8, 8), rand(-10, 10)),
    life: 5.5, floorY: actor.position.y + 0.1
  });
  audio.helmetPop();
}

function damageActor(target, amount, attacker, head = false, weaponName = 'M4A1', hitPoint = null, hitDir = null, instantElim = false) {
  if (!S.matchRunning || amount <= 0) return;
  if (target.state === 'dead') return;
  if (attacker && attacker !== target && attacker.team === target.team) return;
  if (target.protection > 0) return;

  // Hit feedback VFX
  if (hitPoint) {
    spawnBloodBurst(hitPoint, hitDir, head ? 14 : 7, target.archetype === 'heavy' && target.health > 100 ? 0x56c8f5 : 0xc4211b);
  }
  if (!target.isPlayer) target.flinchTimer = 0.22;

  // Finishing off a DOWNED enemy!
  if (target.state === 'downed') {
    target.downedHp -= amount;
    if (target.downedHp <= 0 || head || instantElim) {
      if (head) popHelmetOff(target, hitDir);
      eliminateActor(target, attacker, head, weaponName);
    }
    return;
  }

  if (target.isPlayer && target.armor > 0) {
    const prev = target.armor;
    const absorb = Math.min(target.armor, amount * 0.65);
    target.armor -= absorb; amount -= absorb;
    if (prev > 0 && target.armor <= 0) audio.armorBreak();
  }

  target.health -= amount;
  target.lastDamage = S.elapsed;

  if (target.isPlayer) {
    S.damageFlash = Math.min(0.85, S.damageFlash + 0.36);
    audio.hurt();
    if (attacker && attacker !== S.player) {
      const rel = Math.atan2(-(attacker.position.x - S.player.position.x), -(attacker.position.z - S.player.position.z)) - S.yaw;
      S.damageIndicators.push({ rel, life: 0.7 });
    }
    updateVitalsHUD();
    if (target.health <= 0) eliminateActor(target, attacker, head, weaponName);
    return;
  }

  if (target.health <= 0) {
    if (head || instantElim) {
      // Headshot / Explosive / Melee => Instant Elimination + helmet pop!
      if (head) popHelmetOff(target, hitDir);
      spawnDroppedRifle(target.position, target.group.rotation.y);
      eliminateActor(target, attacker, head, weaponName);
    } else {
      // Warzone Knockdown (击倒濒死)!
      knockdownActor(target, attacker, weaponName);
    }
  }
}

function knockdownActor(victim, killer, weaponName) {
  victim.state = 'downed';
  victim.alive = false;
  victim.health = 0;
  victim.downedHp = 55;
  victim.downedTimer = 4.5;
  victim.downedBy = killer;
  victim.downedWeapon = weaponName;
  victim.collapseSide = Math.random() < 0.5 ? -1 : 1;

  spawnDroppedRifle(victim.position, victim.group.rotation.y);
  spawnShockwaveRing(victim.position, 0xff9d3b, 4.0);
  spawnDustCloud(victim.position, 9);
  addKillfeed(killer || victim, victim, false, `${weaponName} [击倒]`, true);

  if (killer === S.player) {
    S.stats.downs++;
    audio.knockdown();
    showHitmarker('down');
    addScorePopup('+100 击倒敌人', 'down');
    showMedal('击倒 ENEMY DOWNED', 'down');
  }
}

function eliminateActor(victim, killer, head, weaponName) {
  const actualKiller = killer || victim.downedBy || victim;
  const wasDowned = victim.state === 'downed';
  victim.state = 'dead';
  victim.alive = false;
  victim.health = 0;
  victim.deaths++;
  victim.respawn = victim.isPlayer ? 3.0 : 2.6;
  victim.collapseSide = Math.random() < 0.5 ? -1 : 1;

  const valid = actualKiller && actualKiller !== victim && actualKiller.team !== victim.team;
  if (valid) {
    actualKiller.kills++;
    if (S.mode !== 'dom') S.scores[actualKiller.team]++;
  } else if (S.mode === 'tdm') S.scores[1 - victim.team]++;

  if (!victim.isPlayer) {
    spawnShockwaveRing(victim.position, head ? 0xff4038 : 0xf2a93b, head ? 5.2 : 4.2);
    spawnDustCloud(victim.position, 12);
    spawnBloodBurst(victim.position.clone().add(new THREE.Vector3(0, 0.9, 0)), null, 18, head ? 0xff4e3b : 0xb81f1a);
  }

  addKillfeed(actualKiller, victim, head, weaponName, false);

  if (victim.isPlayer) {
    S.stats.deaths++; S.streak = 0; S.firing = false; S.ads = false;
    $('#respawn-killer').textContent = valid ? `被 ${actualKiller.name} (${weaponName}) 击败` : '阵亡于爆炸或战区外';
    $('#respawn-overlay').classList.remove('hidden');
    updateStreakHUD();
  } else if (actualKiller === S.player && valid) {
    S.stats.kills++;
    if (head) S.stats.headshots++;
    S.streak++;
    if (S.streak > S.bestStreak) S.bestStreak = S.streak;
    if (S.elapsed - S.lastKillTime < 4.5) S.multiKills++; else S.multiKills = 1;
    S.lastKillTime = S.elapsed;

    audio.eliminate();
    showHitmarker(head ? 'head' : 'kill');
    addScorePopup(head ? '+150 爆头击杀' : (wasDowned ? '+100 补枪消灭' : '+100 彻底消灭'), 'kill');
    showMedal(head ? '爆头一击必杀 · HEADSHOT' : (S.multiKills >= 2 ? `${['','','双杀','三杀','四杀','五杀'][Math.min(S.multiKills,5)]}！彻底消灭` : '彻底消灭 · ELIMINATED'), 'kill');

    if (S.streak === 3) { S.streakReady.uav = true; showMedal('连杀奖励：UAV 就绪 [4]'); }
    if (S.streak === 5) { S.streakReady.airstrike = true; showMedal('连杀奖励：精确空袭 [5]'); }
    if (S.streak === 7) { S.streakReady.armor = true; showMedal('连杀奖励：重装护甲 [6]'); }
    updateStreakHUD();
  }
  updateScoreHUD();
  if (S.mode === 'tdm' && (S.scores[0] >= S.scoreLimit || S.scores[1] >= S.scoreLimit)) {
    setTimeout(() => { if (S.matchRunning) endMatch(); }, 650);
  }
}

/* =================== COMBAT ACTIONS =================== */
function startReload() {
  if (!S.matchRunning || !S.player.alive) return;
  const w = S.weapons[S.weaponIndex];
  if (S.reloadTimer > 0 || w.mag >= w.magSize || w.reserve <= 0) return;
  S.reloadTimer = w.reloadTime; S.firing = false; S.ads = false; audio.reload(w.reloadTime);
}
function finishReload() {
  const w = S.weapons[S.weaponIndex];
  const take = Math.min(w.magSize - w.mag, w.reserve);
  w.mag += take; w.reserve -= take; S.reloadTimer = 0; updateWeaponHUD();
}

function fireWeapon() {
  if (!S.matchRunning || !S.player.alive || S.meleeTimer > 0) return;
  const w = S.weapons[S.weaponIndex];
  if (S.elapsed < S.nextShot || S.reloadTimer > 0) return;
  if (!w.automatic && S.triggerConsumed) return;
  if (w.mag <= 0) { audio.empty(); S.nextShot = S.elapsed + 0.25; S.triggerConsumed = true; startReload(); return; }

  w.mag--; S.stats.shots++; S.nextShot = S.elapsed + w.interval; S.triggerConsumed = true;
  S.weaponKick = Math.min(0.14, S.weaponKick + (w.id === 'm870' || w.id === 'ax50' ? 0.11 : 0.055));
  S.recoilPitch += w.recoilPitch * (S.ads ? 0.72 : 1.0);
  S.recoilYaw += rand(-w.recoilYaw, w.recoilYaw) * (S.ads ? 0.65 : 1.0);
  S.flashTimer = 0.05; audio.shot(w.id, 0); updateWeaponHUD();

  const spread = (S.ads ? w.adsSpread : w.hipSpread) * (S.sprint ? 1.85 : 1.0) * (S.crouch ? 0.75 : 1.0);
  const origin = S.camera.getWorldPosition(new THREE.Vector3());
  const forward = S.camera.getWorldDirection(new THREE.Vector3());
  const targetGroups = S.actors.filter((a) => !a.isPlayer && a.state !== 'dead' && a.team !== S.player.team).map((a) => a.group);
  const view = S.weaponViews[w.id];
  S.camera.updateMatrixWorld(true);
  const muzzleWorld = view ? view.muzzle.getWorldPosition(new THREE.Vector3()) : origin;

  let anyHit = false, anyHead = false;
  for (let p = 0; p < w.pellets; p++) {
    const dir = forward.clone();
    dir.x += rand(-spread, spread); dir.y += rand(-spread, spread); dir.z += rand(-spread, spread); dir.normalize();
    const mapHit = raycastWorld(S.pkg.bvh, origin, dir, w.range);
    const ray = new THREE.Raycaster(origin, dir, 0.1, mapHit ? mapHit.distance : w.range);
    const hit = ray.intersectObjects(targetGroups, true).find((h) => h.object.userData.actor && h.object.userData.actor.state !== 'dead');
    let end = mapHit ? mapHit.point : origin.clone().addScaledVector(dir, Math.min(180, w.range));
    if (hit) {
      end = hit.point;
      const target = hit.object.userData.actor;
      const head = hit.object.userData.zone === 'head';
      const dmg = head ? w.headDamage : hit.object.userData.zone === 'limb' ? Math.round(w.damage * 0.85) : w.damage;
      S.stats.hits++; anyHit = true; if (head) anyHead = true;
      damageActor(target, dmg, S.player, head, w.shortName, hit.point, dir, false);
    } else if (mapHit) {
      addImpactSpark(mapHit.point, 0xffe0a3);
    }
    addTracer(muzzleWorld, end, w.suppressed ? 0xffe9b5 : 0xffd080, 0.065);
  }
  if (anyHit) { showHitmarker(anyHead ? 'head' : 'normal'); audio.hitmarker(anyHead, false); }
}

function doMelee() {
  if (!S.matchRunning || !S.player.alive || S.meleeTimer > 0) return;
  S.meleeTimer = 0.36; S.firing = false; S.ads = false; showActiveWeaponModel(); audio.melee();
  const origin = S.camera.getWorldPosition(new THREE.Vector3());
  const fwd = S.camera.getWorldDirection(new THREE.Vector3());
  for (const a of S.actors) {
    if (a.state === 'dead' || a.team === S.player.team) continue;
    const to = a.position.clone().add(new THREE.Vector3(0, 1.0, 0)).sub(origin);
    if (to.length() < 3.0 && fwd.dot(to.normalize()) > 0.52) {
      damageActor(a, 180, S.player, false, '战术匕首', a.position.clone().add(new THREE.Vector3(0, 1.1, 0)), fwd, true);
      break;
    }
  }
}

function throwEquipment(kind) {
  if (!S.matchRunning || !S.player.alive) return;
  if (kind === 'frag' && S.fragCount <= 0) return;
  if (kind === 'flash' && S.flashCount <= 0) return;
  if (kind === 'frag') S.fragCount--; else S.flashCount--;
  updateWeaponHUD(); audio.grenadePin();
  const dir = S.camera.getWorldDirection(new THREE.Vector3());
  const pos = S.camera.getWorldPosition(new THREE.Vector3()).addScaledVector(dir, 0.75);
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 6), new THREE.MeshStandardMaterial({ color: kind === 'frag' ? 0x2e4032 : 0xc8d2d8, roughness: 0.5, metalness: 0.45 }));
  mesh.position.copy(pos); S.pkg.scene.add(mesh);
  S.grenades.push({ kind, mesh, owner: S.player, vel: dir.multiplyScalar(17).add(new THREE.Vector3(0, 4.8, 0)), life: kind === 'frag' ? 2.1 : 1.5 });
}

function activateStreak(key) {
  if (!S.matchRunning || !S.player.alive) return;
  if (key === 'uav' && S.streakReady.uav) { S.streakReady.uav = false; S.uavTimer = 20; audio.uavPing(); showMedal('UAV 侦察机已部署'); }
  else if (key === 'airstrike' && S.streakReady.airstrike) {
    S.streakReady.airstrike = false;
    const o = S.camera.getWorldPosition(new THREE.Vector3()), d = S.camera.getWorldDirection(new THREE.Vector3());
    const hit = raycastWorld(S.pkg.bvh, o, d, 220);
    spawnAirstrike(hit ? hit.point.clone() : o.clone().addScaledVector(d, 40));
    showMedal('精确空袭已呼叫');
  } else if (key === 'armor' && S.streakReady.armor) {
    S.streakReady.armor = false; S.player.armor = S.player.maxArmor; audio.armorPlate(); showMedal('重装防弹插板就绪'); updateVitalsHUD();
  }
  updateStreakHUD();
}

function spawnAirstrike(target) {
  audio.jetFlyover();
  const dir = new THREE.Vector3(Math.cos(S.yaw + Math.PI / 2), 0, -Math.sin(S.yaw + Math.PI / 2));
  const jet = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x2c363e, metalness: 0.7, roughness: 0.35 });
  const body = new THREE.Mesh(new THREE.ConeGeometry(1.1, 8, 8), mat); body.rotation.x = Math.PI / 2;
  const wings = new THREE.Mesh(new THREE.BoxGeometry(9.5, 0.25, 2.2), mat); wings.position.z = 1.2;
  jet.add(body, wings);
  jet.position.copy(target).addScaledVector(dir, -160).add(new THREE.Vector3(0, 52, 0));
  jet.lookAt(target.clone().addScaledVector(dir, 160).add(new THREE.Vector3(0, 52, 0)));
  S.pkg.scene.add(jet); S.jets.push({ mesh: jet, dir, dist: 0, maxDist: 320, speed: 125 });
  for (let i = 0; i < 3; i++) S.airstrikes.push({ pos: target.clone().addScaledVector(dir, (i - 1) * 9), delay: 1.0 + i * 0.45 });
}

function explode(pos, attacker, radius = 10, maxDmg = 135, label = '爆炸') {
  audio.explosion(S.camera.position.distanceTo(pos));
  spawnShockwaveRing(pos, 0xff8c3b, 9);
  spawnDustCloud(pos, 16);
  const light = new THREE.PointLight(0xff8c3b, 26, 30); light.position.copy(pos).add(new THREE.Vector3(0, 1.2, 0));
  S.pkg.scene.add(light); S.effects.push({ obj: light, life: 0.28, max: 0.28 });
  for (const a of S.actors) {
    if (a.state === 'dead') continue;
    const d = a.position.distanceTo(pos);
    if (d < radius) damageActor(a, maxDmg * (1 - d / (radius + 1.5)), attacker, false, label, null, null, true);
  }
}

/* =================== UPDATES =================== */
function updatePlayer(dt) {
  const p = S.player;
  p.protection = Math.max(0, p.protection - dt);
  if (!p.alive) {
    p.respawn -= dt; $('#respawn-sec').textContent = Math.max(0, Math.ceil(p.respawn));
    if (p.respawn <= 0) { spawnActor(p, Math.floor(Math.random() * 6)); $('#respawn-overlay').classList.add('hidden'); showActiveWeaponModel(); updateVitalsHUD(); }
    return;
  }
  if (S.elapsed - p.lastDamage > 4.5 && p.health < p.maxHealth) { p.health = Math.min(p.maxHealth, p.health + 22 * dt); updateVitalsHUD(); }
  if (S.reloadTimer > 0) { S.reloadTimer -= dt; if (S.reloadTimer <= 0) finishReload(); }
  if (S.meleeTimer > 0) { S.meleeTimer -= dt; if (S.meleeTimer <= 0) showActiveWeaponModel(); }
  if (S.inspectTimer > 0) S.inspectTimer -= dt;

  const w = S.weapons[S.weaponIndex];
  const wantCrouch = !!(S.keys.KeyC || S.keys.ControlLeft || S.keys.ControlRight);
  const wantSprint = !!(S.keys.ShiftLeft || S.keys.ShiftRight) && !!S.keys.KeyW && !S.ads && S.reloadTimer <= 0;
  if (S.sprint && wantCrouch && S.grounded && S.slideTimer <= 0) { S.slideTimer = 0.52; S.slideDir.set(-Math.sin(S.yaw), 0, -Math.cos(S.yaw)); audio.slide(); }
  S.crouch = wantCrouch || S.slideTimer > 0;
  S.sprint = wantSprint && !S.crouch && S.slideTimer <= 0;

  const mx = (S.keys.KeyD ? 1 : 0) - (S.keys.KeyA ? 1 : 0), mz = (S.keys.KeyW ? 1 : 0) - (S.keys.KeyS ? 1 : 0);
  const moving = mx !== 0 || mz !== 0 || S.slideTimer > 0;
  if (S.slideTimer > 0) { S.slideTimer -= dt; p.position.addScaledVector(S.slideDir, 8.4 * (0.45 + 0.55 * (S.slideTimer / 0.52)) * dt); }
  else {
    const len = Math.hypot(mx, mz) || 1;
    const speed = (S.crouch ? 2.6 : S.ads ? 3.2 : S.sprint ? 7.6 : 4.9) * (w?.moveMult || 1.0);
    p.position.x += ((-Math.sin(S.yaw) * mz + Math.cos(S.yaw) * mx) / len) * speed * dt;
    p.position.z += ((-Math.cos(S.yaw) * mz - Math.sin(S.yaw) * mx) / len) * speed * dt;
  }

  resolveCapsuleVsBVH(S.pkg.bvh, p.position, S.crouch ? 1.18 : 1.78, 0.38, 3);
  const g = sampleGround(S.pkg.bvh, p.position.x, p.position.z, p.position.y + 0.9, 60);
  if (S.grounded && S.keys.Space) { S.vy = 5.6; S.grounded = false; S.slideTimer = 0; }
  S.vy -= 13.5 * dt; p.position.y += S.vy * dt;
  if (g && g.normal.y > 0.52 && p.position.y <= g.y + 0.08 && S.vy <= 0 && g.y - p.position.y < 0.72) { p.position.y = g.y + 0.02; S.vy = 0; S.grounded = true; }
  else if (S.grounded && g && g.normal.y > 0.52 && Math.abs(p.position.y - g.y) < 0.6) { p.position.y = g.y + 0.02; S.vy = 0; }
  else S.grounded = false;

  const a = S.pkg.arena;
  if (p.position.x < a.minX || p.position.x > a.maxX || p.position.z < a.minZ || p.position.z > a.maxZ) {
    S.oobTimer += dt; $('#oob-warning').classList.remove('hidden'); if (S.oobTimer > 4) eliminateActor(p, null, false, '脱离战区');
  } else { S.oobTimer = 0; $('#oob-warning').classList.add('hidden'); }

  const targetEye = S.slideTimer > 0 ? 0.92 : S.crouch ? 1.12 : 1.72;
  S.eyeHeight = lerp(S.eyeHeight, targetEye, 1 - Math.exp(-dt * 12));
  if (moving && S.grounded && S.slideTimer <= 0) { S.bob += dt * (S.sprint ? 12.5 : 8.2); audio.step(S.sprint); }
  S.recoilPitch = lerp(S.recoilPitch, 0, 1 - Math.exp(-dt * 10));
  S.recoilYaw = lerp(S.recoilYaw, 0, 1 - Math.exp(-dt * 10));
  S.pitch = clamp(S.pitch, -1.46, 1.46);
  S.camera.position.set(p.position.x + (moving && S.grounded ? Math.cos(S.bob) * 0.015 : 0), p.position.y + S.eyeHeight + (moving && S.grounded ? Math.sin(S.bob * 2) * 0.024 : 0), p.position.z);
  S.camera.rotation.set(S.pitch + S.recoilPitch, S.yaw + S.recoilYaw, S.slideTimer > 0 ? -0.1 : 0);
  S.camera.fov = lerp(S.camera.fov, S.ads ? w.adsFov : S.sprint ? Math.min(110, S.baseFov + 7) : S.baseFov, 1 - Math.exp(-dt * 14));
  S.camera.updateProjectionMatrix();

  if (S.pkg.sun) { S.pkg.sun.position.set(p.position.x + S.pkg.sunOffset.x, S.pkg.sunOffset.y, p.position.z + S.pkg.sunOffset.z); S.pkg.sun.target.position.copy(p.position); }
  if (S.firing) fireWeapon();
  if (w.mag === 0 && S.reloadTimer <= 0) startReload();
  updateViewmodel(dt, moving, w);
}

function updateViewmodel(dt, moving, w) {
  if (!S.weaponMount) return;
  S.weaponKick = lerp(S.weaponKick, 0, 1 - Math.exp(-dt * 18));
  S.flashTimer -= dt;
  const isScope = !!(w.isSniper && S.ads && S.camera.fov < 34);
  $('#sniper-scope').classList.toggle('hidden', !isScope);
  $('#crosshair').style.opacity = (S.ads || !S.player.alive) ? '0' : '1';
  $('#crosshair').style.setProperty('--gap', (S.sprint ? 14 : S.crouch ? 5 : moving ? 10 : 7) + 'px');
  S.weaponMount.visible = S.player.alive && !isScope;

  if (S.meleeTimer > 0 && S.knifeView) {
    const t = 1 - S.meleeTimer / 0.36;
    S.knifeView.position.set(0.28 - t * 0.45, -0.22 + Math.sin(t * Math.PI) * 0.08, -0.35 - Math.sin(t * Math.PI) * 0.25);
    S.knifeView.rotation.set(-0.2, 0.4 - t * 1.4, -0.3);
    return;
  }
  const tp = S.ads ? w.adsPos : S.sprint ? w.sprintPos : w.hipPos;
  const tr = S.sprint ? w.sprintRot : [0, 0, 0];
  let tx = tp[0], ty = tp[1], tz = tp[2] + S.weaponKick, rx = tr[0], ry = tr[1], rz = tr[2];
  if (S.reloadTimer > 0) { ty -= 0.16; rx += 0.35; rz += 0.55; }
  else if (S.inspectTimer > 0) { tx -= 0.14; ty += 0.06; ry += 0.65; rz += 0.28; }
  const k = 1 - Math.exp(-dt * 15);
  S.weaponMount.position.lerp(new THREE.Vector3(tx, ty, tz), k);
  S.weaponMount.rotation.x = lerp(S.weaponMount.rotation.x, rx, k);
  S.weaponMount.rotation.y = lerp(S.weaponMount.rotation.y, ry, k);
  S.weaponMount.rotation.z = lerp(S.weaponMount.rotation.z, rz, k);
  const view = S.weaponViews[w.id];
  if (view) { view.flash.visible = S.flashTimer > 0; view.flash.rotation.z = Math.random() * Math.PI; }
}

function updateEffectsAndProps(dt) {
  for (let i = S.effects.length - 1; i >= 0; i--) {
    const e = S.effects[i]; e.life -= dt;
    if (e.vel) { e.vel.y -= (e.gravity ?? 8) * dt; e.obj.position.addScaledVector(e.vel, dt); }
    if (e.expand) { const s = 1 + (1 - e.life / e.max) * e.expand; e.obj.scale.setScalar(s); }
    if (e.obj.material?.transparent) e.obj.material.opacity = Math.max(0, e.life / e.max);
    if (e.life <= 0) { S.pkg.scene.remove(e.obj); e.obj.geometry?.dispose?.(); e.obj.material?.dispose?.(); S.effects.splice(i, 1); }
  }
  for (let i = S.physicsProps.length - 1; i >= 0; i--) {
    const p = S.physicsProps[i]; p.life -= dt;
    if (p.mesh.position.y > p.floorY || p.vel.y > 0) {
      p.vel.y -= 14 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotVel.x * dt;
      p.mesh.rotation.y += p.rotVel.y * dt;
      p.mesh.rotation.z += p.rotVel.z * dt;
      if (p.mesh.position.y <= p.floorY) {
        p.mesh.position.y = p.floorY;
        p.vel.y *= -0.35; p.vel.x *= 0.55; p.vel.z *= 0.55; p.rotVel.multiplyScalar(0.5);
        if (Math.abs(p.vel.y) < 0.8) p.vel.set(0, 0, 0);
      }
    }
    if (p.life <= 0) { S.pkg.scene.remove(p.mesh); S.physicsProps.splice(i, 1); }
  }
}

function updateGrenades(dt) {
  for (let i = S.grenades.length - 1; i >= 0; i--) {
    const g = S.grenades[i]; g.life -= dt; g.vel.y -= 11.5 * dt; g.mesh.position.addScaledVector(g.vel, dt);
    const gr = sampleGround(S.pkg.bvh, g.mesh.position.x, g.mesh.position.z, g.mesh.position.y + 0.5, 4);
    if (gr && g.mesh.position.y < gr.y + 0.1 && g.vel.y < 0) { g.mesh.position.y = gr.y + 0.1; g.vel.y *= -0.45; g.vel.x *= 0.7; g.vel.z *= 0.7; audio.bounce(); }
    if (g.life <= 0) {
      if (g.kind === 'frag') explode(g.mesh.position.clone(), g.owner, 10.5, 135, '破片手雷');
      else {
        const pd = S.camera.position.distanceTo(g.mesh.position); audio.flashbang(pd);
        if (pd < 18) S.flashBlind = Math.max(S.flashBlind, 1 - pd / 20);
        S.actors.forEach((a) => { if (!a.isPlayer && a.state === 'alive' && a.position.distanceTo(g.mesh.position) < 16) a.blindTimer = 3.5; });
      }
      S.pkg.scene.remove(g.mesh); S.grenades.splice(i, 1);
    }
  }
}

function addTracer(a, b, color = 0xffd27a, life = 0.08) {
  const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85, depthWrite: false }));
  S.pkg.scene.add(line); S.effects.push({ obj: line, life, max: life });
}
function addImpactSpark(point, color) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.055, 5, 4), new THREE.MeshBasicMaterial({ color, transparent: true }));
  m.position.copy(point); S.pkg.scene.add(m); S.effects.push({ obj: m, life: 0.2, max: 0.2 });
}

function onBotShoot(bot, target, dist, diff) {
  const start = bot.position.clone().add(new THREE.Vector3(0.2, 1.32, 0));
  const end = target.position.clone().add(new THREE.Vector3(0, 1.25, 0));
  const hit = Math.random() < clamp(diff.accMax - dist * 0.008, diff.accMin, diff.accMax);
  if (!hit) { end.x += rand(-1.8, 1.8); end.y += rand(-0.8, 1.2); end.z += rand(-1.8, 1.8); }
  addTracer(start, end, bot.team === 0 ? 0x7fdcf0 : 0xff8b6b, 0.09);
  const dCam = S.camera.position.distanceTo(start);
  if (dCam < 130) audio.shot('m4a1', dCam);
  if (bot.team === 1 && dCam < 90) S.enemyPings.push({ pos: bot.position.clone(), life: 2.0 });
  if (hit) damageActor(target, diff.dmg, bot, false, 'M4A1', end, end.clone().sub(start).normalize(), false);
}

function updateMatch(dt) {
  if (!S.matchRunning || S.paused) return;
  S.elapsed += dt;
  if (S.mode !== 'survival') S.timeLeft = Math.max(0, S.timeLeft - dt);
  S.uavTimer = Math.max(0, S.uavTimer - dt);
  updatePlayer(dt);

  const botCtx = {
    actors: S.actors, bvh: S.pkg.bvh, arena: S.pkg.arena, map: S.map, mode: S.mode,
    objectives: S.pkg.objectives, waypoints: S.pkg.waypoints, difficulty: S.difficulty, elapsed: S.elapsed,
    onBotShoot,
    onBleedout: (bot) => eliminateActor(bot, bot.downedBy, false, bot.downedWeapon || '流血阵亡')
  };
  for (const a of S.actors) {
    if (a.isPlayer) continue;
    updateBotAI(a, dt, botCtx);
    if (a.state === 'dead' && a.respawn <= 0) spawnActor(a, Math.floor(Math.random() * 6));
  }

  for (let i = S.jets.length - 1; i >= 0; i--) { const j = S.jets[i]; j.mesh.position.addScaledVector(j.dir, j.speed * dt); j.dist += j.speed * dt; if (j.dist >= j.maxDist) { S.pkg.scene.remove(j.mesh); S.jets.splice(i, 1); } }
  for (let i = S.airstrikes.length - 1; i >= 0; i--) { const s = S.airstrikes[i]; s.delay -= dt; if (s.delay <= 0) { explode(s.pos, S.player, 15, 220, '精确空袭'); S.airstrikes.splice(i, 1); } }

  if (S.mode === 'dom' && S.pkg?.objectives) {
    for (let i = 0; i < S.pkg.objectives.length; i++) {
      const o = S.pkg.objectives[i]; let f = 0, e = 0;
      for (const a of S.actors) { if (a.state !== 'alive') continue; if (a.position.distanceTo(o.position) <= o.radius) { if (a.team === 0) f++; else e++; } }
      if (f > e) { o.progress = Math.min(100, o.progress + (18 + f * 6) * dt); if (o.progress >= 100 && o.owner !== 0) { o.owner = 0; showMedal(`已占领据点 ${o.id}`); } }
      else if (e > f) { o.progress = Math.max(-100, o.progress - (18 + e * 6) * dt); if (o.progress <= -100 && o.owner !== 1) { o.owner = 1; showAnnounce(`敌方占领了据点 ${o.id}`, '', 1600); } }
      const m = S.objectiveMeshes[i]; if (m) { const c = o.owner === 0 ? 0x4ad4e5 : o.owner === 1 ? 0xef5a47 : 0xdfe9ee; m.ring.material.color.setHex(c); m.pole.material.color.setHex(c); }
      const fe = $(`.flag[data-flag="${i}"]`); if (fe) { fe.classList.toggle('friend', o.owner === 0); fe.classList.toggle('enemy', o.owner === 1); }
    }
    S.domTick = (S.domTick || 0) + dt;
    if (S.domTick >= 2.0) { S.domTick = 0; for (const o of S.pkg.objectives) { if (o.owner === 0) S.scores[0]++; else if (o.owner === 1) S.scores[1]++; } updateScoreHUD(); if (S.scores[0] >= S.scoreLimit || S.scores[1] >= S.scoreLimit) endMatch(); }
  }

  updateGrenades(dt);
  updateEffectsAndProps(dt);
  updateHUD(dt);
  if (S.mode !== 'survival' && S.timeLeft <= 0) endMatch();
}

function endMatch() {
  if (S.ended) return;
  S.ended = true; S.matchRunning = false; S.phase = 'results';
  if (document.pointerLockElement) document.exitPointerLock();
  const win = S.scores[0] > S.scores[1];
  $('#res-kicker').textContent = win ? 'OPERATION COMPLETE' : 'OPERATION FAILED';
  $('#res-title').textContent = win ? '任务胜利' : '行动失利';
  $('#res-title').style.color = win ? '#4ad4e5' : '#ef5a47';
  $('#res-map').textContent = `${S.map.name} · ${MODE_LABELS[S.mode]}`;
  $('#res-f').textContent = S.scores[0]; $('#res-e').textContent = S.scores[1];
  $('#res-kills').textContent = S.stats.kills; $('#res-deaths').textContent = S.stats.deaths;
  $('#res-kd').textContent = S.stats.deaths ? (S.stats.kills / S.stats.deaths).toFixed(2) : String(S.stats.kills);
  $('#res-hs').textContent = S.stats.headshots;
  $('#res-acc').textContent = (S.stats.shots ? Math.round((S.stats.hits / S.stats.shots) * 100) : 0) + '%';
  $('#res-streak').textContent = S.bestStreak;
  showScreen('#results');
}

/* =================== HUD =================== */
const _proj = new THREE.Vector3();
function updateHUD(dt) {
  S.damageFlash = Math.max(0, S.damageFlash - dt * 0.9);
  S.flashBlind = Math.max(0, S.flashBlind - dt * 0.45);
  $('#damage-vignette').style.opacity = String(clamp(S.damageFlash + (S.player.alive && S.player.health < 35 ? 0.25 : 0), 0, 0.9));
  $('#flashbang-overlay').style.opacity = String(clamp(S.flashBlind, 0, 1));
  const arcWrap = $('#damage-arcs'); arcWrap.innerHTML = '';
  for (let i = S.damageIndicators.length - 1; i >= 0; i--) { const ind = S.damageIndicators[i]; ind.life -= dt; if (ind.life <= 0) { S.damageIndicators.splice(i, 1); continue; } const d = document.createElement('div'); d.className = 'dmg-arc'; d.style.transform = `rotate(${-ind.rel}rad)`; d.style.opacity = String(Math.min(1, ind.life * 1.6)); arcWrap.appendChild(d); }
  for (let i = S.enemyPings.length - 1; i >= 0; i--) { S.enemyPings[i].life -= dt; if (S.enemyPings[i].life <= 0) S.enemyPings.splice(i, 1); }

  const t = Math.ceil(S.timeLeft);
  $('#match-timer').textContent = S.mode === 'survival' ? `W${S.wave}` : `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
  if (S.announceUntil && performance.now() > S.announceUntil) { $('#announce-banner').classList.remove('show'); S.announceUntil = 0; }
  if (S.medalUntil && performance.now() > S.medalUntil) { $('#medal-banner').classList.remove('show'); S.medalUntil = 0; }
  $('#stance-tag').textContent = S.slideTimer > 0 ? '滑铲' : S.crouch ? '蹲伏' : S.sprint ? '冲刺' : '站立';
  $('#fps-tag').textContent = `${Math.round(S.fps)} FPS`;

  // World markers: friendly names + downed enemy skull marker!
  let wm = '';
  for (const a of S.actors) {
    if (a.isPlayer || a.state === 'dead') continue;
    if (a.team === 0 && a.state === 'alive') {
      _proj.set(a.position.x, a.position.y + 2.02, a.position.z).project(S.camera);
      if (_proj.z < 1 && Math.abs(_proj.x) < 1 && Math.abs(_proj.y) < 1) {
        wm += `<div class="w-marker" style="left:${(_proj.x*0.5+0.5)*innerWidth}px;top:${(-_proj.y*0.5+0.5)*innerHeight}px"><span style="color:#4ad4e5">${a.name}</span><i class="w-chevron"></i></div>`;
      }
    } else if (a.team === 1 && a.state === 'downed') {
      _proj.set(a.position.x, a.position.y + 1.2, a.position.z).project(S.camera);
      if (_proj.z < 1 && Math.abs(_proj.x) < 1 && Math.abs(_proj.y) < 1) {
        wm += `<div class="w-marker" style="left:${(_proj.x*0.5+0.5)*innerWidth}px;top:${(-_proj.y*0.5+0.5)*innerHeight}px"><span class="w-downed">☠ 击倒 · 补枪 ${Math.ceil(a.downedTimer)}s</span></div>`;
      }
    }
  }
  if (S.mode === 'dom' && S.pkg?.objectives) {
    for (const o of S.pkg.objectives) {
      _proj.set(o.position.x, o.position.y + 3.4, o.position.z).project(S.camera);
      if (_proj.z < 1 && Math.abs(_proj.x) < 0.95 && Math.abs(_proj.y) < 0.95) {
        const cls = o.owner === 0 ? 'friend' : o.owner === 1 ? 'enemy' : '';
        wm += `<div class="w-marker" style="left:${(_proj.x*0.5+0.5)*innerWidth}px;top:${(-_proj.y*0.5+0.5)*innerHeight}px"><div class="w-flag ${cls}">${o.id}</div><span class="w-flag-dist">${Math.round(S.player.position.distanceTo(o.position))}m</span></div>`;
      }
    }
  }
  $('#world-markers').innerHTML = wm;

  // Compass
  const heading = (((-S.yaw * 180) / Math.PI) % 360 + 360) % 360;
  $('#compass-deg').textContent = `${['N','NE','E','SE','S','SW','W','NW'][Math.round(heading / 45) % 8]} ${String(Math.round(heading)).padStart(3, '0')}°`;
  let ch = '';
  for (const [deg, lbl] of [[0,'N'],[45,'NE'],[90,'E'],[135,'SE'],[180,'S'],[225,'SW'],[270,'W'],[315,'NW']]) {
    const diff = ((deg - heading + 540) % 360) - 180;
    if (Math.abs(diff) <= 75) ch += `<span class="c-pip" style="left:${50 + (diff / 75) * 46}%">${lbl}</span>`;
  }
  $('#compass-strip').innerHTML = ch;

  S.miniTimer -= dt;
  if (S.miniTimer <= 0) { S.miniTimer = 0.09; drawMinimap(); }
}

function drawMinimap() {
  if (!S.pkg || !S.player) return;
  const w = minimapCanvas.width, h = minimapCanvas.height, cx = w / 2, cy = h / 2, scale = (w * 0.46) / 78;
  mctx.clearRect(0, 0, w, h); mctx.fillStyle = 'rgba(7,16,22,0.88)'; mctx.fillRect(0, 0, w, h);
  const toXY = (x, z) => [cx + (x - S.player.position.x) * scale, cy + (z - S.player.position.z) * scale];
  mctx.fillStyle = 'rgba(128,166,184,0.38)';
  for (const r of S.pkg.minimapRects) { const [rx, ry] = toXY(r.x, r.z); const rs = Math.max(1.5, r.s * scale); if (rx + rs >= 0 && rx <= w && ry + rs >= 0 && ry <= h) mctx.fillRect(rx, ry, rs, rs); }
  for (const a of S.actors) {
    if (a.isPlayer || a.state === 'dead') continue;
    const [ax, ay] = toXY(a.position.x, a.position.z);
    if (ax < 4 || ax > w - 4 || ay < 4 || ay > h - 4) continue;
    mctx.fillStyle = a.team === 0 ? '#4ad4e5' : (a.state === 'downed' ? '#ff9d3b' : '#ef5a47');
    mctx.beginPath(); mctx.arc(ax, ay, a.state === 'downed' ? 4.5 : 3.2, 0, Math.PI * 2); mctx.fill();
  }
  mctx.save(); mctx.translate(cx, cy); mctx.rotate(-S.yaw); mctx.fillStyle = '#fff';
  mctx.beginPath(); mctx.moveTo(0, -8); mctx.lineTo(-5, 6); mctx.lineTo(0, 3); mctx.lineTo(5, 6); mctx.closePath(); mctx.fill(); mctx.restore();
}

function updateWeaponHUD() {
  const w = S.weapons[S.weaponIndex]; if (!w) return;
  $('#hud-weapon-name').textContent = w.name; $('#hud-weapon-mode').textContent = w.mode;
  $('#hud-mag').textContent = String(w.mag).padStart(2, '0'); $('#hud-reserve').textContent = w.reserve;
  $('#hud-frag').textContent = S.fragCount; $('#hud-flash').textContent = S.flashCount;
}
function updateScoreHUD() { $('#score-friendly').textContent = S.scores[0]; $('#score-hostile').textContent = S.scores[1]; }
function updateVitalsHUD() {
  const h = Math.max(0, Math.ceil(S.player?.health || 0)), ar = Math.max(0, Math.ceil(S.player?.armor || 0));
  $('#health-val').textContent = h; $('#health-fill').style.width = h + '%'; $('#armor-val').textContent = ar; $('#armor-fill').style.width = ar + '%';
}
function updateStreakHUD() {
  $('#streak-val').textContent = S.streak;
  $('#ks-4').classList.toggle('ready', S.streakReady.uav);
  $('#ks-5').classList.toggle('ready', S.streakReady.airstrike);
  $('#ks-6').classList.toggle('ready', S.streakReady.armor);
}
function showHitmarker(kind = 'normal') {
  const el = $('#hitmarker'); el.classList.remove('show', 'head', 'down', 'kill'); void el.offsetWidth;
  if (kind !== 'normal') el.classList.add(kind); el.classList.add('show');
}
function showMedal(text, kind = '') {
  const el = $('#medal-banner'); el.textContent = text; el.className = 'show ' + kind; S.medalUntil = performance.now() + 2200;
}
function showAnnounce(title, sub = '', ms = 2200) {
  $('#announce-title').textContent = title; $('#announce-sub').textContent = sub; $('#announce-banner').classList.add('show'); S.announceUntil = performance.now() + ms;
}
function addScorePopup(text, kind = '') {
  const el = document.createElement('div'); el.className = 'spop ' + kind; el.textContent = text; $('#score-popups').prepend(el); setTimeout(() => el.remove(), 1400);
}
function addKillfeed(killer, victim, head, weapon, isDown = false) {
  const item = document.createElement('div'); item.className = 'kf-item' + (isDown ? ' downed-item' : (killer.team === 1 ? ' enemy-kill' : ''));
  item.innerHTML = `<span class="${killer.team === 0 ? 'friend' : 'enemy'}">${killer.name}</span><i>${weapon}${head ? ' <b class="hs">◎</b>' : ''}</i><span class="${victim.team === 0 ? 'friend' : 'enemy'}">${victim.name}</span>`;
  $('#killfeed').prepend(item); while ($('#killfeed').children.length > 5) $('#killfeed').lastChild.remove(); setTimeout(() => item.remove(), 5000);
}
function renderScoreboard() {
  $('#sb-map').textContent = S.map.name; $('#sb-mode').textContent = MODE_LABELS[S.mode]; $('#sb-time').textContent = $('#match-timer').textContent;
  $('#sb-f-score').textContent = S.scores[0]; $('#sb-e-score').textContent = S.scores[1];
  const row = (a) => `<tr class="${a.isPlayer ? 'me' : ''}"><td>${a.name}</td><td>${a.kills}</td><td>${a.deaths}</td><td>${a.deaths ? (a.kills / a.deaths).toFixed(1) : a.kills}</td></tr>`;
  $('#sb-f-body').innerHTML = S.actors.filter((a) => a.team === 0).sort((a, b) => b.kills - a.kills).map(row).join('');
  $('#sb-e-body').innerHTML = S.actors.filter((a) => a.team === 1).sort((a, b) => b.kills - a.kills).map(row).join('');
}

/* =================== INPUT =================== */
addEventListener('resize', () => { renderer.setSize(innerWidth, innerHeight); if (S.camera && S.phase !== 'sailing') { S.camera.aspect = innerWidth / innerHeight; S.camera.updateProjectionMatrix(); } });
document.addEventListener('keydown', (e) => {
  if (S.phase === 'sailing') return; // SailingFishingSession handles its own input
  if (['Space', 'Tab'].includes(e.code)) e.preventDefault();
  S.keys[e.code] = true;
  if (e.code === 'Escape' && S.phase === 'playing' && S.matchRunning && !S.pointerLocked) { if (S.paused) requestPointerLock(); else pauseGame(); return; }
  if (S.phase !== 'playing' || S.paused || !S.matchRunning) return;
  if (e.code === 'KeyR') startReload();
  if (e.code === 'Digit1') switchWeapon(0);
  if (e.code === 'Digit2') switchWeapon(1);
  if (e.code === 'Digit4') activateStreak('uav');
  if (e.code === 'Digit5') activateStreak('airstrike');
  if (e.code === 'Digit6') activateStreak('armor');
  if (e.code === 'KeyG') throwEquipment('frag');
  if (e.code === 'KeyQ') throwEquipment('flash');
  if (e.code === 'KeyV') doMelee();
  if (e.code === 'KeyI') S.inspectTimer = 1.6;
  if (e.code === 'Tab') { renderScoreboard(); $('#scoreboard').classList.remove('hidden'); }
});
document.addEventListener('keyup', (e) => { S.keys[e.code] = false; if (e.code === 'Tab' && S.phase !== 'sailing') $('#scoreboard').classList.add('hidden'); });
document.addEventListener('mousemove', (e) => {
  if (S.phase !== 'playing' || (!S.pointerLocked && !S.fallbackLook) || S.paused || !S.player?.alive) return;
  const sens = (S.ads ? 0.0012 : 0.0019) * S.sensitivity;
  S.yaw -= e.movementX * sens; S.pitch = clamp(S.pitch - e.movementY * sens, -1.46, 1.46);
});
document.addEventListener('mousedown', (e) => {
  if (S.phase !== 'playing' || (!S.pointerLocked && !S.fallbackLook) || S.paused || !S.matchRunning) return;
  audio.resume();
  if (e.button === 0) { S.firing = true; S.triggerConsumed = false; fireWeapon(); }
  if (e.button === 2) S.ads = true;
});
document.addEventListener('mouseup', (e) => { if (e.button === 0) { S.firing = false; S.triggerConsumed = false; } if (e.button === 2) S.ads = false; });
document.addEventListener('contextmenu', (e) => e.preventDefault());
document.addEventListener('wheel', () => { if (S.phase === 'playing' && !S.paused && (S.pointerLocked || S.fallbackLook)) switchWeapon(S.weaponIndex === 0 ? 1 : 0); }, { passive: true });
canvas.addEventListener('click', () => { if (S.phase === 'playing' && !S.paused && !S.pointerLocked && !S.fallbackLook) requestPointerLock(); });

/* =================== MAIN LOOP =================== */
function animate(now) {
  requestAnimationFrame(animate);
  const rawDt = Math.max(0.001, (now - S.lastFrame) / 1000);
  S.lastFrame = now;
  const dt = Math.min(0.08, rawDt);

  if (S.phase === 'sailing' && S.sailSession) {
    S.sailSession.update(dt);
    S.sailSession.render();
  } else {
    if (S.phase === 'playing') updateMatch(dt);
    if (S.pkg?.scene && S.camera && (S.phase === 'playing' || S.phase === 'ready' || S.phase === 'results')) renderer.render(S.pkg.scene, S.camera);
  }

  S.fpsFrames++; S.fpsClock += rawDt;
  if (S.fpsClock >= 1.0) { S.fps = S.fpsFrames / S.fpsClock; S.fpsFrames = 0; S.fpsClock = 0; }
}

initLobby();
requestAnimationFrame((t) => { S.lastFrame = t; animate(t); });

window.__codGame = {
  get state() {
    return {
      phase: S.phase,
      combatMaps: COMBAT_MAPS.length,
      ships: SHIPS.length,
      map: S.map?.name,
      player: S.player?.position.toArray(),
      stats: S.stats,
      sail: S.sailSession?.state || null
    };
  },
  loadMap: startLoadMap,
  launchShip: startLoadShip,
  enter: enterLoadedMode,
  get sailSession() { return S.sailSession; }
};
