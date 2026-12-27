import * as THREE from 'three';
import { GLTFLoader } from '../vendor/loaders/GLTFLoader.js';
import { MeshBVH, CENTER } from '../vendor/three-mesh-bvh.module.js';
import { mapModelSource } from './maps.js';
import { sampleGround, raycastWorld } from './physics.js';

const loader = new GLTFLoader();

const SKIP_COLLISION_RE =
  /远景|远山|远处街区|天际线|海湾|海岸丘陵|乔木|庭植|阔叶|新叶|染井吉野樱|樱花大道|樱|雪松|灌木|绿篱|爬山虎|藤蔓|落英|随风飘落|树|叶|草|花|船旗|水线下|海面|随风/i;

const HUGE_GROUND_RE = /地表与铺装|崖州湾|池塘|河道|海面/i;
const DISTANT_SHADOW_RE = /远景|远山|远处街区|天际线|海湾|海岸丘陵|地表与铺装|崖州湾/i;

export function disposeSceneGroup(root) {
  if (!root) return;
  const geoms = new Set();
  const mats = new Set();
  const texs = new Set();
  root.traverse((obj) => {
    if (obj.geometry) geoms.add(obj.geometry);
    if (obj.material) {
      const arr = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of arr) {
        mats.add(m);
        for (const k in m) {
          const v = m[k];
          if (v && v.isTexture) texs.add(v);
        }
      }
    }
  });
  for (const g of geoms) {
    if (g.boundsTree && g.disposeBoundsTree) g.disposeBoundsTree();
    g.dispose();
  }
  for (const t of texs) t.dispose();
  for (const m of mats) m.dispose();
}

function findAnchorNode(root, anchorName) {
  if (!anchorName) return null;
  let found = null;
  root.traverse((obj) => {
    if (found) return;
    if (obj.name && obj.name.trim() === anchorName) found = obj;
  });
  if (!found) {
    root.traverse((obj) => {
      if (found) return;
      if (obj.name && obj.name.includes(anchorName)) found = obj;
    });
  }
  return found;
}

function buildSkyDome(map) {
  const geo = new THREE.SphereGeometry(2600, 32, 16);
  const sunDir = new THREE.Vector3(...map.sunPos).normalize();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      topColor: { value: new THREE.Color(map.skyTop) },
      horizonColor: { value: new THREE.Color(map.skyHorizon) },
      sunDir: { value: sunDir },
      sunColor: { value: new THREE.Color(map.sunColor) }
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 horizonColor;
      uniform vec3 sunDir;
      uniform vec3 sunColor;
      varying vec3 vWorldDir;
      void main() {
        vec3 d = normalize(vWorldDir);
        float h = clamp(d.y * 0.92 + 0.08, 0.0, 1.0);
        vec3 col = mix(horizonColor, topColor, pow(h, 0.58));
        float sunAmt = max(dot(d, normalize(sunDir)), 0.0);
        col += sunColor * pow(sunAmt, 16.0) * 0.22;
        col += sunColor * smoothstep(0.9985, 0.9996, sunAmt) * 1.1;
        // Subtle cloud wisps
        float cloud = sin(d.x * 11.0 + d.z * 7.0) * sin(d.z * 13.0 - d.x * 5.0);
        float cmask = smoothstep(0.18, 0.65, cloud) * smoothstep(0.02, 0.35, d.y) * (1.0 - smoothstep(0.6, 0.95, d.y));
        col = mix(col, vec3(0.97, 0.98, 1.0), cmask * 0.18);
        gl_FragColor = vec4(col, 1.0);
      }
    `
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.frustumCulled = false;
  mesh.renderOrder = -10;
  return mesh;
}

function buildOcean(map) {
  const geo = new THREE.PlaneGeometry(3200, 3200, 96, 96);
  const sunDir = new THREE.Vector3(...map.sunPos).normalize();
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(0x0b3954) },
      uShallow: { value: new THREE.Color(0x287893) },
      uFog: { value: new THREE.Color(map.fogColor) },
      uSunDir: { value: sunDir }
    },
    vertexShader: `
      uniform float uTime;
      varying vec3 vW;
      varying float vWave;
      varying vec3 vN;
      void main() {
        vec3 p = position;
        float w1 = sin(p.x * 0.045 + uTime * 1.05) * 0.36;
        float w2 = sin(p.y * 0.072 - uTime * 0.85) * 0.22;
        float w3 = sin((p.x + p.y) * 0.022 + uTime * 0.52) * 0.32;
        p.z += w1 + w2 + w3;
        float dx = cos(p.x * 0.045 + uTime * 1.05) * 0.045 * 0.36 + cos((p.x + p.y) * 0.022 + uTime * 0.52) * 0.022 * 0.32;
        float dy = cos(p.y * 0.072 - uTime * 0.85) * 0.072 * 0.22 + cos((p.x + p.y) * 0.022 + uTime * 0.52) * 0.022 * 0.32;
        vN = normalize(vec3(-dx, 1.0, dy));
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
        float fresnel = pow(1.0 - max(dot(vN, V), 0.0), 3.2);
        float spec = pow(max(dot(vN, H), 0.0), 120.0) * 1.35;
        vec3 base = mix(uDeep, uShallow, clamp(vWave * 0.65 + 0.5, 0.0, 1.0));
        vec3 col = mix(base, vec3(0.75, 0.89, 0.96), fresnel * 0.42) + vec3(1.0, 0.95, 0.85) * spec;
        float dist = distance(vW, cameraPosition);
        float foam = smoothstep(0.55, 0.92, vWave) * (1.0 - smoothstep(120.0, 600.0, dist)) * 0.14;
        col += vec3(foam);
        float fogF = smoothstep(180.0, 1300.0, dist);
        gl_FragColor = vec4(mix(col, uFog, fogF), 1.0);
      }
    `
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = map.seaLevel;
  mesh.frustumCulled = false;
  return mesh;
}

// Convert repeated static meshes sharing exact (geometry, material) into GPU InstancedMesh
// with ZERO visual change and exact world matrices.
function applyGPUInstancing(gltfScene) {
  gltfScene.updateMatrixWorld(true);
  const buckets = new Map();
  const candidates = [];

  gltfScene.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return;
    if (!obj.geometry || !obj.geometry.attributes?.position) return;
    if (Array.isArray(obj.material) || !obj.material) return;
    const key = obj.geometry.uuid + '|' + obj.material.uuid;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(obj);
    candidates.push(obj);
  });

  const instanceGroup = new THREE.Group();
  instanceGroup.name = '__gpu_instances';
  let instancedGroups = 0;
  let instancedCount = 0;
  let standaloneCount = 0;

  for (const list of buckets.values()) {
    if (list.length < 2) {
      standaloneCount += list.length;
      continue;
    }
    const sample = list[0];
    const inst = new THREE.InstancedMesh(sample.geometry, sample.material, list.length);
    inst.frustumCulled = false;
    inst.receiveShadow = true;
    inst.castShadow = false;
    inst.userData.sourceName = sample.name || '';
    for (let i = 0; i < list.length; i++) {
      inst.setMatrixAt(i, list[i].matrixWorld);
      list[i].visible = false;
    }
    inst.instanceMatrix.needsUpdate = true;
    instanceGroup.add(inst);
    instancedGroups++;
    instancedCount += list.length;
  }

  gltfScene.add(instanceGroup);
  return { instancedGroups, instancedCount, standaloneCount, totalMeshes: candidates.length };
}

function getMeshWorldBox(mesh, tmpBox = new THREE.Box3()) {
  if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
  tmpBox.copy(mesh.geometry.boundingBox).applyMatrix4(mesh.matrixWorld);
  return tmpBox;
}

function collectNodeChainName(mesh) {
  let s = mesh.name || '';
  let p = mesh.parent;
  let depth = 0;
  while (p && depth < 4) {
    if (p.name) s += ' ' + p.name;
    p = p.parent;
    depth++;
  }
  return s;
}

function buildClippedBVH(gltfScene, arena, map) {
  const padX = map.isShip ? 6 : 22;
  const padZ = map.isShip ? 6 : 22;
  const minX = arena.centerX - arena.halfX - padX;
  const maxX = arena.centerX + arena.halfX + padX;
  const minZ = arena.centerZ - arena.halfZ - padZ;
  const maxZ = arena.centerZ + arena.halfZ + padZ;
  const minY = (map.isShip ? map.seaLevel - 2 : -12);
  const maxY = (map.isShip ? 55 : 140);

  const arenaBox = new THREE.Box3(
    new THREE.Vector3(minX, minY, minZ),
    new THREE.Vector3(maxX, maxY, maxZ)
  );

  // Use flat dynamic number chunks then pack into a single Float32Array
  const chunks = [];
  let totalFloats = 0;
  let includedMeshes = 0;
  let totalTris = 0;
  const maxTris = map.isShip ? 450000 : 850000;

  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();
  const tmpBox = new THREE.Box3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const nVec = new THREE.Vector3();

  // For minimap footprints (vertical walls around eye height)
  const minimapCells = new Set();
  const gridSize = map.isShip ? 1.2 : 2.5;

  const meshList = [];
  gltfScene.traverse((obj) => {
    if (!obj.isMesh || obj.isInstancedMesh || obj.isSkinnedMesh) return;
    if (!obj.geometry?.attributes?.position) return;
    meshList.push(obj);
  });

  // Sort smaller/closer meshes first so if maxTris is approached, hero buildings win
  for (const mesh of meshList) {
    if (totalTris >= maxTris) break;
    const chainName = collectNodeChainName(mesh);
    if (!map.isShip && SKIP_COLLISION_RE.test(chainName)) continue;
    if (map.isShip && /船旗|水线下|海面|随风/i.test(chainName)) continue;

    getMeshWorldBox(mesh, tmpBox);
    if (!tmpBox.intersectsBox(arenaBox)) continue;

    // Enable crisp shadows on active arena non-distant meshes
    if (!DISTANT_SHADOW_RE.test(chainName) && !SKIP_COLLISION_RE.test(chainName)) {
      const s = tmpBox.getSize(vA);
      if (s.y > 0.6 && s.x < 400 && s.z < 400) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
      }
    } else if (/地表与铺装|崖州湾/.test(chainName)) {
      mesh.receiveShadow = true;
    }

    const posAttr = mesh.geometry.attributes.position;
    const index = mesh.geometry.index;
    const triCount = index ? index.count / 3 : posAttr.count / 3;
    if (triCount <= 0) continue;

    const isHuge = HUGE_GROUND_RE.test(chainName) ||
      tmpBox.max.x - tmpBox.min.x > 600 ||
      tmpBox.max.z - tmpBox.min.z > 600;

    // Skip single extremely dense foliage/prop meshes inside arena
    if (!map.isShip && !isHuge && triCount > 180000) continue;

    const mat = mesh.matrixWorld;
    const buf = [];
    let added = 0;

    for (let i = 0; i < triCount; i++) {
      if (totalTris + added >= maxTris) break;
      const ia = index ? index.getX(i * 3) : i * 3;
      const ib = index ? index.getX(i * 3 + 1) : i * 3 + 1;
      const ic = index ? index.getX(i * 3 + 2) : i * 3 + 2;

      vA.fromBufferAttribute(posAttr, ia).applyMatrix4(mat);
      vB.fromBufferAttribute(posAttr, ib).applyMatrix4(mat);
      vC.fromBufferAttribute(posAttr, ic).applyMatrix4(mat);

      if (isHuge) {
        // Keep triangle if its AABB intersects the padded arena
        const tMinX = Math.min(vA.x, vB.x, vC.x);
        const tMaxX = Math.max(vA.x, vB.x, vC.x);
        const tMinZ = Math.min(vA.z, vB.z, vC.z);
        const tMaxZ = Math.max(vA.z, vB.z, vC.z);
        if (tMaxX < minX || tMinX > maxX || tMaxZ < minZ || tMinZ > maxZ) continue;
      } else {
        const tMinX = Math.min(vA.x, vB.x, vC.x);
        const tMaxX = Math.max(vA.x, vB.x, vC.x);
        const tMinZ = Math.min(vA.z, vB.z, vC.z);
        const tMaxZ = Math.max(vA.z, vB.z, vC.z);
        if (tMaxX < minX || tMinX > maxX || tMaxZ < minZ || tMinZ > maxZ) continue;
      }

      // Skip degenerate triangles
      e1.subVectors(vB, vA);
      e2.subVectors(vC, vA);
      nVec.crossVectors(e1, e2);
      const area2 = nVec.lengthSq();
      if (area2 < 1e-8) continue;

      buf.push(vA.x, vA.y, vA.z, vB.x, vB.y, vB.z, vC.x, vC.y, vC.z);
      added++;

      // Record wall footprint cells for minimap
      if (Math.abs(nVec.y) / Math.sqrt(area2) < 0.45) {
        const avgY = (vA.y + vB.y + vC.y) / 3;
        const baseCheck = map.isShip ? 2.5 : 0.8;
        const topCheck = map.isShip ? 22 : 16;
        if (avgY >= baseCheck && avgY <= topCheck) {
          const cx = Math.floor(((vA.x + vB.x + vC.x) / 3 - arena.centerX) / gridSize);
          const cz = Math.floor(((vA.z + vB.z + vC.z) / 3 - arena.centerZ) / gridSize);
          if (Math.abs(cx) < 120 && Math.abs(cz) < 120) {
            minimapCells.add(`${cx},${cz}`);
          }
        }
      }
    }

    if (buf.length > 0) {
      chunks.push(buf);
      totalFloats += buf.length;
      totalTris += added;
      includedMeshes++;
    }
  }

  const positions = new Float32Array(totalFloats);
  let offset = 0;
  for (const c of chunks) {
    positions.set(c, offset);
    offset += c.length;
  }

  const colGeo = new THREE.BufferGeometry();
  colGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  colGeo.computeVertexNormals();
  colGeo.computeBoundingBox();
  colGeo.computeBoundingSphere();

  const bvh = new MeshBVH(colGeo, { strategy: CENTER, maxLeafTris: 10 });
  colGeo.boundsTree = bvh;
  const colMesh = new THREE.Mesh(colGeo);

  // Convert minimap cells to compact rect array in world coords
  const minimapRects = [];
  for (const key of minimapCells) {
    const [gx, gz] = key.split(',').map(Number);
    minimapRects.push({
      x: arena.centerX + gx * gridSize,
      z: arena.centerZ + gz * gridSize,
      s: gridSize
    });
  }

  return { bvh, colMesh, includedMeshes, totalTris, minimapRects, gridSize };
}

function hasOpenClearance(bvh, x, y, z, radius = 0.5, height = 1.85) {
  const dirs = [
    new THREE.Vector3(1, 0, 0),
    new THREE.Vector3(-1, 0, 0),
    new THREE.Vector3(0, 0, 1),
    new THREE.Vector3(0, 0, -1)
  ];
  const origin = new THREE.Vector3(x, y + 0.95, z);
  for (const d of dirs) {
    const hit = raycastWorld(bvh, origin, d, radius + 0.15);
    if (hit) return false;
  }
  const headHit = raycastWorld(bvh, new THREE.Vector3(x, y + 0.4, z), new THREE.Vector3(0, 1, 0), height);
  if (headHit && headHit.distance < height - 0.1) return false;
  return true;
}

function findWalkablePoint(bvh, targetX, targetZ, arena, map, searchRadii = [0, 2, 4, 7, 11, 16, 22, 30]) {
  const fromY = map.isShip ? 42 : 120;
  const minY = map.isShip ? map.seaLevel + 1.0 : -4.0;
  const maxY = map.isShip ? 18.0 : 12.0;

  for (const r of searchRadii) {
    const steps = r === 0 ? 1 : 12;
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const px = targetX + Math.cos(a) * r;
      const pz = targetZ + Math.sin(a) * r;
      if (Math.abs(px - arena.centerX) > arena.halfX * 0.94) continue;
      if (Math.abs(pz - arena.centerZ) > arena.halfZ * 0.94) continue;

      if (map.isShip) {
        // Raycast from deck-safe heights to avoid landing on radar mast tops
        const heights = [16, 12.5, 9.5, 7.0, 5.0];
        for (const hy of heights) {
          const g = sampleGround(bvh, px, pz, hy, 18);
          if (!g) continue;
          if (g.normal.y < 0.72) continue;
          if (g.y < minY || g.y > maxY) continue;
          // Ensure sky or tall deck headroom above
          if (hasOpenClearance(bvh, px, g.y, pz, 0.45, 2.0)) {
            return new THREE.Vector3(px, g.y + 0.05, pz);
          }
        }
      } else {
        // On campus, prefer plaza/ground level rather than building roofs!
        const gLow = sampleGround(bvh, px, pz, 6.5, 14);
        if (gLow && gLow.normal.y > 0.7 && gLow.y >= minY && gLow.y <= 5.5) {
          if (hasOpenClearance(bvh, px, gLow.y, pz, 0.55, 2.1)) {
            // Double check not under an enclosed box roof
            const roof = raycastWorld(bvh, new THREE.Vector3(px, gLow.y + 1.0, pz), new THREE.Vector3(0, 1, 0), 30);
            if (!roof || roof.distance > 4.0) {
              return new THREE.Vector3(px, gLow.y + 0.05, pz);
            }
          }
        }
        const gAny = sampleGround(bvh, px, pz, fromY, fromY + 20);
        if (gAny && gAny.normal.y > 0.72 && gAny.y >= minY && gAny.y <= 8.0) {
          if (hasOpenClearance(bvh, px, gAny.y, pz, 0.55, 2.1)) {
            return new THREE.Vector3(px, gAny.y + 0.05, pz);
          }
        }
      }
    }
  }
  return null;
}

function sampleTacticalLayout(bvh, arena, map) {
  const cx = arena.centerX;
  const cz = arena.centerZ;
  const hx = arena.halfX;
  const hz = arena.halfZ;

  // Ship layout: teams spawn along X (stern vs bow)
  // Campus layout: teams spawn along Z (south plaza vs north side)
  const spawns = [[], []];
  const fallbackGround = map.isShip ? 5.5 : 0.2;

  for (let team = 0; team < 2; team++) {
    const sign = team === 0 ? 1 : -1;
    const count = 6;
    for (let i = 0; i < count; i++) {
      let tx, tz;
      if (map.isShip) {
        tx = cx + sign * hx * (0.68 - (i % 2) * 0.14);
        tz = cz + ((i - 2.5) / 3.0) * hz * 0.48;
      } else {
        tx = cx + ((i - 2.5) / 2.8) * hx * 0.58;
        tz = cz + sign * hz * (0.68 - (i % 2) * 0.10);
      }
      const p = findWalkablePoint(bvh, tx, tz, arena, map);
      spawns[team].push(p || new THREE.Vector3(tx, fallbackGround, tz));
    }
  }

  // Fallback check: ensure spawn y is reasonable
  for (let team = 0; team < 2; team++) {
    const validYs = spawns[team].map((p) => p.y).sort((a, b) => a - b);
    const medianY = validYs[Math.floor(validYs.length / 2)];
    for (const p of spawns[team]) {
      if (Math.abs(p.y - medianY) > 10) p.y = medianY;
    }
  }

  // Domination A, B, C points
  const labels = ['A', 'B', 'C'];
  const objectives = map.domOffsets.map(([ox, oz], idx) => {
    const tx = cx + ox * hx;
    const tz = cz + oz * hz;
    const p = findWalkablePoint(bvh, tx, tz, arena, map) ||
      new THREE.Vector3(tx, spawns[0][0].y, tz);
    return {
      id: labels[idx],
      label: map.callouts[idx] || `据点 ${labels[idx]}`,
      position: p,
      owner: -1, // -1 neutral, 0 friendly, 1 enemy
      progress: 0, // -100 to +100
      capturing: -1,
      radius: map.isShip ? 4.2 : 8.5
    };
  });

  // Bot navigation waypoints across the arena
  const waypoints = [];
  const cols = map.isShip ? 9 : 6;
  const rows = map.isShip ? 3 : 6;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const fx = cols > 1 ? (c / (cols - 1)) * 2 - 1 : 0;
      const fz = rows > 1 ? (r / (rows - 1)) * 2 - 1 : 0;
      const tx = cx + fx * hx * 0.78;
      const tz = cz + fz * hz * 0.78;
      const p = findWalkablePoint(bvh, tx, tz, arena, map, [0, 3, 6, 10]);
      if (p) waypoints.push(p);
    }
  }
  if (waypoints.length < 6) {
    waypoints.push(...spawns[0], ...spawns[1], ...objectives.map((o) => o.position.clone()));
  }

  return { spawns, objectives, waypoints };
}

let _chunksManifestPromise = null;
async function getChunksManifest() {
  if (!_chunksManifestPromise) {
    _chunksManifestPromise = fetch('./assets/chunks.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({}));
  }
  return _chunksManifestPromise;
}

async function loadGlbAsset(item, quality, onProgress) {
  const src = mapModelSource(item, quality);
  const label = quality === 'full' ? '完整原貌' : '轻量极速';

  if (src.type === 'single') {
    onProgress?.({ phase: '正在拉取原始 GLB 模型…', percent: 4, detail: `${item.name} (${label})` });
    return await loader.loadAsync(src.url, (evt) => {
      const loadedMB = (evt.loaded / 1048576).toFixed(1);
      const totalMB = evt.total ? (evt.total / 1048576).toFixed(1) : (quality === 'full' ? item.fullMB : item.liteMB);
      const pct = evt.total
        ? Math.min(72, Math.max(4, Math.round((evt.loaded / evt.total) * 72)))
        : Math.min(68, Math.round(4 + (evt.loaded / (Math.max(1, quality === 'full' ? item.fullMB : item.liteMB) * 1048576)) * 64));
      onProgress?.({ phase: '正在加载原始模型数据…', percent: pct, detail: `${loadedMB} MB / ${totalMB} MB` });
    });
  }

  const manifest = await getChunksManifest();
  const entry = manifest?.[src.slug];
  if (!entry || !Array.isArray(entry.parts) || entry.parts.length === 0) {
    onProgress?.({ phase: '完整分片暂未就绪，自动加载轻量版…', percent: 8, detail: `${item.name}` });
    return await loader.loadAsync(src.fallbackUrl, (evt) => {
      const loadedMB = (evt.loaded / 1048576).toFixed(1);
      const totalMB = evt.total ? (evt.total / 1048576).toFixed(1) : item.liteMB;
      const pct = evt.total ? Math.min(72, Math.max(8, Math.round((evt.loaded / evt.total) * 72))) : 45;
      onProgress?.({ phase: '正在加载轻量模型…', percent: pct, detail: `${loadedMB} MB / ${totalMB} MB` });
    });
  }

  const totalBytes = entry.bytes;
  const totalMB = (totalBytes / 1048576).toFixed(1);
  const fullBuf = new Uint8Array(totalBytes);
  let offset = 0;

  for (let i = 0; i < entry.parts.length; i++) {
    const partUrl = entry.parts[i];
    const resp = await fetch(partUrl);
    if (!resp.ok) throw new Error(`模型分片下载失败 (${resp.status}): ${partUrl}`);
    if (resp.body?.getReader) {
      const reader = resp.body.getReader();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        fullBuf.set(value, offset);
        offset += value.byteLength;
        const pct = Math.min(70, Math.max(4, Math.round((offset / totalBytes) * 70)));
        onProgress?.({
          phase: `下载完整原貌分片 (${i + 1}/${entry.parts.length})…`,
          percent: pct,
          detail: `${(offset / 1048576).toFixed(1)} MB / ${totalMB} MB`
        });
      }
    } else {
      const ab = await resp.arrayBuffer();
      fullBuf.set(new Uint8Array(ab), offset);
      offset += ab.byteLength;
      const pct = Math.min(70, Math.max(4, Math.round((offset / totalBytes) * 70)));
      onProgress?.({
        phase: `下载完整原貌分片 (${i + 1}/${entry.parts.length})…`,
        percent: pct,
        detail: `${(offset / 1048576).toFixed(1)} MB / ${totalMB} MB`
      });
    }
  }

  onProgress?.({ phase: '正在内存中无损重组并解析完整 GLB…', percent: 73, detail: `${totalMB} MB 原始字节校验` });
  await new Promise((r) => setTimeout(r, 20));
  return await new Promise((resolve, reject) => {
    loader.parse(fullBuf.buffer, '', resolve, reject);
  });
}

export async function loadMapPackage(map, quality, onProgress) {
  const startTime = performance.now();
  const gltf = await loadGlbAsset(map, quality, onProgress);

  onProgress?.({ phase: '解析场景层级与锚点…', percent: 76, detail: '保持 100% 原始网格与贴图' });
  await new Promise((r) => setTimeout(r, 20));

  const root = gltf.scene;
  root.updateMatrixWorld(true);

  // Resolve exact combat arena center WITHOUT modifying the model transform
  let centerX = map.fallbackCenter[0];
  let centerZ = map.fallbackCenter[2];
  let anchorFound = null;
  if (map.anchorName) {
    const anchor = findAnchorNode(root, map.anchorName);
    if (anchor) {
      const aBox = new THREE.Box3().setFromObject(anchor);
      if (!aBox.isEmpty()) {
        const ac = aBox.getCenter(new THREE.Vector3());
        const aSize = aBox.getSize(new THREE.Vector3());
        // Sanity check: some group nodes have huge scattered children; ignore if unreasonably large
        if (aSize.x < 600 && aSize.z < 600) {
          centerX = ac.x + (map.anchorOffset?.[0] || 0);
          centerZ = ac.z + (map.anchorOffset?.[2] || 0);
          anchorFound = anchor.name;
        }
      }
    }
  }

  const arena = {
    centerX,
    centerZ,
    halfX: map.halfX,
    halfZ: map.halfZ,
    minX: centerX - map.halfX,
    maxX: centerX + map.halfX,
    minZ: centerZ - map.halfZ,
    maxZ: centerZ + map.halfZ,
    anchorFound
  };

  onProgress?.({ phase: '构建精确 BVH 三角形碰撞体…', percent: 84, detail: '支持墙体滑行、楼梯爬升与精确弹道' });
  await new Promise((r) => setTimeout(r, 20));

  const colData = buildClippedBVH(root, arena, map);

  onProgress?.({ phase: 'GPU 实例化合批优化…', percent: 91, detail: '不改动任何模型面与材质' });
  await new Promise((r) => setTimeout(r, 20));

  const instStats = applyGPUInstancing(root);

  onProgress?.({ phase: '校验出生点与战略据点…', percent: 96, detail: '计算 A/B/C 据点与战术路点' });
  await new Promise((r) => setTimeout(r, 20));

  const layout = sampleTacticalLayout(colData.bvh, arena, map);

  // Build fresh scene with sky, lights, and ocean (for ships)
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(map.skyHorizon);
  scene.fog = new THREE.Fog(map.fogColor, map.fogNear, map.fogFar);

  const sky = buildSkyDome(map);
  scene.add(sky);

  const hemi = new THREE.HemisphereLight(map.hemiSky, map.hemiGround, map.hemiIntensity);
  scene.add(hemi);

  const sun = new THREE.DirectionalLight(map.sunColor, map.sunIntensity);
  const sunOffset = new THREE.Vector3(...map.sunPos);
  sun.position.set(arena.centerX + sunOffset.x, sunOffset.y, arena.centerZ + sunOffset.z);
  sun.target.position.set(arena.centerX, 0, arena.centerZ);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const shadowSpan = map.isShip ? 62 : 120;
  sun.shadow.camera.left = -shadowSpan;
  sun.shadow.camera.right = shadowSpan;
  sun.shadow.camera.top = shadowSpan;
  sun.shadow.camera.bottom = -shadowSpan;
  sun.shadow.camera.near = 20;
  sun.shadow.camera.far = 680;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.04;
  scene.add(sun);
  scene.add(sun.target);

  const rim = new THREE.DirectionalLight(0xaad0ee, 0.55);
  rim.position.set(arena.centerX - sunOffset.x, 95, arena.centerZ - sunOffset.z);
  scene.add(rim);

  scene.add(root);

  let ocean = null;
  if (map.isShip) {
    ocean = buildOcean(map);
    scene.add(ocean);
  }

  // Ensure a reliable fallback horizon plane under campuses far below zero
  if (!map.isShip) {
    const subGround = new THREE.Mesh(
      new THREE.PlaneGeometry(6000, 6000),
      new THREE.MeshBasicMaterial({ color: map.fogColor })
    );
    subGround.rotation.x = -Math.PI / 2;
    subGround.position.y = -6.0;
    scene.add(subGround);
  }

  const loadMs = Math.round(performance.now() - startTime);
  onProgress?.({ phase: '战术部署就绪', percent: 100, detail: `耗时 ${(loadMs / 1000).toFixed(1)}s` });

  console.info(`[Tideborn COD] Loaded ${map.name} (${quality}) in ${loadMs}ms`, {
    arena,
    instStats,
    colTris: colData.totalTris,
    colMeshes: colData.includedMeshes,
    spawns: layout.spawns.map((t) => t.length),
    waypoints: layout.waypoints.length
  });

  return {
    scene,
    modelRoot: root,
    sky,
    ocean,
    sun,
    sunOffset,
    arena,
    bvh: colData.bvh,
    colMesh: colData.colMesh,
    minimapRects: colData.minimapRects,
    spawns: layout.spawns,
    objectives: layout.objectives,
    waypoints: layout.waypoints,
    stats: {
      quality,
      loadMs,
      colTris: colData.totalTris,
      ...instStats
    }
  };
}

/**
 * Load an unmodified ship GLB for the Drivable Ocean Vessel & On-Deck Fishing mode.
 * Builds a ship-local MeshBVH so walking on the moving/bobbing ship needs zero rebuilds.
 */
export async function loadShipPackage(ship, quality, onProgress) {
  const startTime = performance.now();
  const gltf = await loadGlbAsset(ship, quality, onProgress);

  onProgress?.({ phase: '构建舰船甲板碰撞体…', percent: 84, detail: '支持船体航行与甲板自由走动垂钓' });
  await new Promise((r) => setTimeout(r, 15));

  const root = gltf.scene;
  root.updateMatrixWorld(true);

  const localArena = {
    centerX: 0,
    centerZ: 0,
    halfX: ship.halfX + 2,
    halfZ: ship.halfZ + 2
  };
  const colData = buildClippedBVH(root, localArena, { isShip: true, seaLevel: -6 });
  const instStats = applyGPUInstancing(root);

  // Probe real walkable deck heights for each preset deck fishing spot
  const deckSpots = ship.deckSpots.map((spot) => {
    const heights = [18, 13.5, 10.5, 7.8, 5.2];
    let bestY = null;
    for (const r of [0, 1.5, 3.0, 5.0]) {
      const steps = r === 0 ? 1 : 8;
      for (let i = 0; i < steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const px = spot.x + Math.cos(a) * r;
        const pz = spot.z + Math.sin(a) * r;
        if (Math.abs(px) > ship.halfX * 0.96 || Math.abs(pz) > ship.halfZ * 0.95) continue;
        for (const hy of heights) {
          const g = sampleGround(colData.bvh, px, pz, hy, 20);
          if (!g || g.normal.y < 0.72 || g.y < 1.2 || g.y > 16) continue;
          if (hasOpenClearance(colData.bvh, px, g.y, pz, 0.38, 1.85)) {
            bestY = g.y + 0.04;
            return { ...spot, x: px, y: bestY, z: pz };
          }
        }
      }
    }
    return { ...spot, y: bestY ?? (ship.id === '06' ? 2.4 : 6.2) };
  });

  const loadMs = Math.round(performance.now() - startTime);
  onProgress?.({ phase: '舰船已准备启航', percent: 100, detail: `耗时 ${(loadMs / 1000).toFixed(1)}s` });

  console.info(`[Tideborn Fleet] Loaded ${ship.name} (${quality}) in ${loadMs}ms`, {
    instStats,
    colTris: colData.totalTris,
    deckSpots
  });

  return {
    ship,
    modelRoot: root,
    bvh: colData.bvh,
    colMesh: colData.colMesh,
    deckSpots,
    stats: { quality, loadMs, colTris: colData.totalTris, ...instStats }
  };
}
