// Authentic unmodified map & vessel definitions.
// Coordinates match raw glTF world space (zero model modification/recentering).

export const COMBAT_MAPS = [
  {
    id: '01',
    slug: 'laoshan',
    file: '01_崂山校区',
    name: '崂山校区',
    en: 'LAOSHAN CAMPUS',
    sector: '青岛 · 崂山',
    type: 'campus',
    typeLabel: '大型校区',
    brief: '以图书馆与前广场为核心战区，樱花大道与源石广场构成三条经典交火线，适合中远距离步枪与狙击推进。',
    anchorName: '13 · 图书馆与前广场',
    anchorOffset: [0, 0, 42],
    fallbackCenter: [0, 0, -90],
    halfX: 112,
    halfZ: 112,
    isShip: false,
    seaLevel: -20,
    maxTeamSize: 6,
    skyTop: 0x3b6ea5,
    skyHorizon: 0xcfe2ee,
    fogColor: 0xc5dae6,
    fogNear: 140,
    fogFar: 900,
    sunColor: 0xfff2dc,
    sunIntensity: 2.8,
    sunPos: [-160, 220, 140],
    hemiSky: 0xdff0ff,
    hemiGround: 0x62705d,
    hemiIntensity: 1.45,
    exposure: 1.05,
    fullMB: 350,
    liteMB: 19,
    callouts: ['图书馆前广场', '源石广场', '樱花大道', '东翼庭院'],
    domOffsets: [[0, 0.52], [0, 0.08], [0, -0.45]]
  },
  {
    id: '02',
    slug: 'yushan',
    file: '02_鱼山校区',
    name: '鱼山校区',
    en: 'YUSHAN CAMPUS',
    sector: '青岛 · 市南',
    type: 'campus',
    typeLabel: '历史校区',
    brief: '围绕百年六二楼与红瓦双翼展开紧凑巷战，门前林荫路与方塔广场形成多点包夹态势。',
    anchorName: '11 · 六二楼',
    anchorOffset: [0, 0, 18],
    fallbackCenter: [5, 0, -20],
    halfX: 85,
    halfZ: 105,
    isShip: false,
    seaLevel: -20,
    maxTeamSize: 5,
    skyTop: 0x4573a0,
    skyHorizon: 0xd8dfd6,
    fogColor: 0xcad3cb,
    fogNear: 120,
    fogFar: 750,
    sunColor: 0xffe8c7,
    sunIntensity: 2.75,
    sunPos: [-140, 210, 120],
    hemiSky: 0xe6efe9,
    hemiGround: 0x6a6355,
    hemiIntensity: 1.4,
    exposure: 1.04,
    fullMB: 143,
    liteMB: 11,
    callouts: ['六二楼方塔', '鱼山路门前', '红瓦双翼', '古树巷道'],
    domOffsets: [[-0.25, 0.45], [0, 0.05], [0.25, -0.42]]
  },
  {
    id: '03',
    slug: 'fushan',
    file: '03_浮山校区',
    name: '浮山校区',
    en: 'FUSHAN CAMPUS',
    sector: '青岛 · 崂山南麓',
    type: 'campus',
    typeLabel: '科研园区',
    brief: '青岛海洋生物医药研究院主入口与南门林荫轴线直面相对，玻璃幕墙与停车区掩体密布。',
    anchorName: '10 · 海洋生物医药研究院',
    anchorOffset: [0, 0, 38],
    fallbackCenter: [-5, 0, 50],
    halfX: 95,
    halfZ: 105,
    isShip: false,
    seaLevel: -20,
    maxTeamSize: 6,
    skyTop: 0x3d75a8,
    skyHorizon: 0xd3e1e8,
    fogColor: 0xc8d8e0,
    fogNear: 130,
    fogFar: 800,
    sunColor: 0xfff0d6,
    sunIntensity: 2.85,
    sunPos: [150, 230, 130],
    hemiSky: 0xdceeff,
    hemiGround: 0x5d6d59,
    hemiIntensity: 1.42,
    exposure: 1.03,
    fullMB: 98,
    liteMB: 5,
    callouts: ['医药研究院主入口', '南门林荫道', '东区停车场', '科研连廊'],
    domOffsets: [[0, 0.55], [0, 0.0], [0, -0.48]]
  },
  {
    id: '04',
    slug: 'xihaian',
    file: '04_西海岸校区',
    name: '西海岸校区',
    en: 'WEST COAST CAMPUS',
    sector: '青岛 · 黄岛',
    type: 'campus',
    typeLabel: '现代校区',
    brief: '学习综合体大台阶俯瞰山海通廊，海德楼与未来楼分居东西两翼，视野开阔且纵深极强。',
    anchorName: '10 · 学习综合体',
    anchorOffset: [0, 0, 25],
    fallbackCenter: [0, 0, 0],
    halfX: 120,
    halfZ: 140,
    isShip: false,
    seaLevel: -20,
    maxTeamSize: 6,
    skyTop: 0x336aa3,
    skyHorizon: 0xc8e0ef,
    fogColor: 0xbdd7e6,
    fogNear: 160,
    fogFar: 1100,
    sunColor: 0xfff5e4,
    sunIntensity: 2.9,
    sunPos: [-180, 240, 170],
    hemiSky: 0xd9eeff,
    hemiGround: 0x626f6c,
    hemiIntensity: 1.45,
    exposure: 1.02,
    fullMB: 100,
    liteMB: 11,
    callouts: ['学习综合体大台阶', '山海通廊', '海德楼', '未来楼'],
    domOffsets: [[0, 0.48], [0, 0.0], [0, -0.48]]
  },
  {
    id: '05',
    slug: 'sanya',
    file: '05_三亚海洋研究院',
    name: '三亚海洋研究院',
    en: 'SANYA OCEAN INSTITUTE',
    sector: '海南 · 崖州湾',
    type: 'campus',
    typeLabel: '热带园区',
    brief: '白色菱形遮阳弧形主楼环抱椭圆报告厅内庭，架空步道与椰林交错，热带海风与高速近战交织。',
    anchorName: '弧形公共建筑',
    anchorOffset: [0, 0, 0],
    fallbackCenter: [-10, 0, 0],
    halfX: 105,
    halfZ: 105,
    isShip: false,
    seaLevel: -20,
    maxTeamSize: 6,
    skyTop: 0x1d72b8,
    skyHorizon: 0xc4e7f2,
    fogColor: 0xbfe2ed,
    fogNear: 150,
    fogFar: 1050,
    sunColor: 0xfff7e6,
    sunIntensity: 3.1,
    sunPos: [140, 270, 110],
    hemiSky: 0xd6f3ff,
    hemiGround: 0x6e7d63,
    hemiIntensity: 1.5,
    exposure: 1.0,
    fullMB: 76,
    liteMB: 5,
    callouts: ['弧形主楼', '椭圆报告厅内庭', '架空步道', '崖州湾畔'],
    domOffsets: [[-0.4, 0.25], [0, -0.05], [0.4, 0.25]]
  }
];

export const SHIPS = [
  {
    id: '06',
    slug: 'tianshi1',
    file: '06_天使1',
    name: '天使1',
    en: 'RV TIANSHI 1',
    role: '近海科考船',
    brief: '灵巧敏捷的 34 米级近海科考船，转向迅捷，适合在岛礁与浅海鱼群之间快速穿梭垂钓。',
    length: 34,
    halfX: 16.5,
    halfZ: 4.0,
    maxKnots: 16,
    turnRate: 0.48,
    chaseDist: 38,
    chaseHeight: 15,
    bridgeCam: [2.5, 9.2, 0],
    deckSpots: [
      { name: '船艉甲板（海钓首选）', x: -12.5, z: 0, lookYaw: Math.PI / 2 },
      { name: '右舷甲板', x: -5, z: 3.1, lookYaw: Math.PI },
      { name: '船艏甲板', x: 12.5, z: 0, lookYaw: -Math.PI / 2 }
    ],
    rarityBonus: 1.0,
    rarityLabel: '标准近海',
    skyTop: 0x2a699c,
    skyHorizon: 0xbfdde8,
    fogColor: 0xb1cfdc,
    sunColor: 0xfff3de,
    sunIntensity: 2.9,
    sunPos: [100, 170, 120],
    fullMB: 3.2,
    liteMB: 3.0
  },
  {
    id: '07',
    slug: 'dfh2',
    file: '07_东方红2',
    name: '东方红2',
    en: 'RV DONGFANGHONG 2',
    role: '远洋科考船',
    brief: '经典的 96 米级远洋科考船，宽阔艉部作业甲板与稳定船体带来极佳的深海垂钓体验。',
    length: 96,
    halfX: 46.5,
    halfZ: 8.2,
    maxKnots: 18,
    turnRate: 0.30,
    chaseDist: 86,
    chaseHeight: 30,
    bridgeCam: [7.5, 19.5, 0],
    deckSpots: [
      { name: '艉部作业甲板（海钓首选）', x: -39, z: 0, lookYaw: Math.PI / 2 },
      { name: '右舷钓位', x: -34, z: 6.5, lookYaw: Math.PI },
      { name: '船艏甲板', x: 32, z: 5.5, lookYaw: Math.PI }
    ],
    rarityBonus: 1.35,
    rarityLabel: '+35% 稀有渔获',
    skyTop: 0x256296,
    skyHorizon: 0xc2dde9,
    fogColor: 0xb2cfdd,
    sunColor: 0xfff2dc,
    sunIntensity: 2.95,
    sunPos: [-120, 180, 140],
    fullMB: 5.8,
    liteMB: 5.3
  },
  {
    id: '08',
    slug: 'dfh3',
    file: '08_东方红3',
    name: '东方红3',
    en: 'RV DONGFANGHONG 3',
    role: '深远海旗舰',
    brief: '104 米深远海综合科考旗舰，驶入金色远海鱼群后，有更高几率钓起蓝鳍金枪鱼与传说龙趸王！',
    length: 104,
    halfX: 50.5,
    halfZ: 9.8,
    maxKnots: 20,
    turnRate: 0.27,
    chaseDist: 96,
    chaseHeight: 34,
    bridgeCam: [14, 22.5, 0],
    deckSpots: [
      { name: '右舷海钓位（开阔海景）', x: 31, z: 7.8, lookYaw: Math.PI },
      { name: '船艉科考甲板', x: -41, z: 0, lookYaw: Math.PI / 2 },
      { name: '左舷停机坪边', x: 31, z: -7.8, lookYaw: 0 }
    ],
    rarityBonus: 1.65,
    rarityLabel: '+65% 传说渔获',
    skyTop: 0x1d5b91,
    skyHorizon: 0xc0dce9,
    fogColor: 0xb0cddc,
    sunColor: 0xfff4e0,
    sunIntensity: 3.0,
    sunPos: [130, 195, 140],
    fullMB: 6.2,
    liteMB: 5.8
  }
];

export const MAPS = COMBAT_MAPS;

export const IS_STATIC_WEB = !['127.0.0.1', 'localhost', ''].includes(location.hostname);

export const mapModelUrl = (item, quality = 'full') =>
  `/models/${quality === 'lite' ? 'lite' : 'full'}/${encodeURIComponent(item.file)}.glb`;

export function mapModelSource(item, quality = 'full') {
  if (!IS_STATIC_WEB) {
    return { type: 'single', url: mapModelUrl(item, quality) };
  }
  const isShipItem = !!(item.isShip || item.maxKnots);
  if (isShipItem) {
    return { type: 'single', url: `./assets/models/full/${item.slug}.glb` };
  }
  if (quality === 'lite') {
    return { type: 'single', url: `./assets/models/lite/${item.slug}.glb` };
  }
  return {
    type: 'chunked',
    slug: item.slug,
    fallbackUrl: `./assets/models/lite/${item.slug}.glb`
  };
}

export function mapPreviewUrl(item, quality = 'full') {
  if (IS_STATIC_WEB) {
    const isShipItem = !!(item.isShip || item.maxKnots);
    const folder = isShipItem || quality !== 'lite' ? 'full' : 'lite';
    return `./assets/previews/${folder}/${item.slug}.jpg`;
  }
  return `/previews/${encodeURIComponent(quality === 'lite' ? '轻量' : '完整')}/${encodeURIComponent(item.file)}.jpg`;
}
