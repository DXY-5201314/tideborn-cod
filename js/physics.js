import * as THREE from 'three';

const _tempBox = new THREE.Box3();
const _triPoint = new THREE.Vector3();
const _capsulePoint = new THREE.Vector3();
const _seg = new THREE.Line3();
const _delta = new THREE.Vector3();
const _ray = new THREE.Ray();
const _down = new THREE.Vector3(0, -1, 0);

/**
 * Capsule vs MeshBVH collision resolution.
 * Modifies segStart and segEnd in-place to push the vertical capsule out of solid triangles.
 * Returns { hit, pushedUp, maxPush }.
 */
export function resolveCapsuleVsBVH(bvh, feetPos, height, radius, iterations = 3) {
  if (!bvh) return { hit: false, pushedUp: false };
  const halfBottom = radius;
  const topOffset = Math.max(radius + 0.05, height - radius);
  let anyHit = false;
  let pushedUp = false;

  for (let iter = 0; iter < iterations; iter++) {
    _seg.start.set(feetPos.x, feetPos.y + halfBottom, feetPos.z);
    _seg.end.set(feetPos.x, feetPos.y + topOffset, feetPos.z);

    _tempBox.makeEmpty();
    _tempBox.expandByPoint(_seg.start);
    _tempBox.expandByPoint(_seg.end);
    _tempBox.min.addScalar(-radius);
    _tempBox.max.addScalar(radius);

    let iterHit = false;
    bvh.shapecast({
      intersectsBounds: (box) => box.intersectsBox(_tempBox),
      intersectsTriangle: (tri) => {
        const dist = tri.closestPointToSegment(_seg, _triPoint, _capsulePoint);
        if (dist < radius) {
          iterHit = true;
          anyHit = true;
          const depth = radius - dist;
          if (dist > 1e-6) {
            _delta.subVectors(_capsulePoint, _triPoint).normalize();
          } else {
            tri.getNormal(_delta);
            if (_delta.y < 0) _delta.negate();
          }
          // Separate gently; avoid snapping downward on floor faces
          if (_delta.y > 0.55) {
            pushedUp = true;
            _seg.start.y += _delta.y * depth;
            _seg.end.y += _delta.y * depth;
            feetPos.y += _delta.y * depth;
          } else {
            // Primarily horizontal wall slide
            const hx = _delta.x * depth;
            const hz = _delta.z * depth;
            const hy = Math.max(-0.02, _delta.y * depth * 0.25);
            _seg.start.x += hx; _seg.start.y += hy; _seg.start.z += hz;
            _seg.end.x += hx;   _seg.end.y += hy;   _seg.end.z += hz;
            feetPos.x += hx;
            feetPos.y += hy;
            feetPos.z += hz;
          }
          // Update query box
          _tempBox.makeEmpty();
          _tempBox.expandByPoint(_seg.start);
          _tempBox.expandByPoint(_seg.end);
          _tempBox.min.addScalar(-radius);
          _tempBox.max.addScalar(radius);
        }
        return false;
      }
    });

    if (!iterHit) break;
  }

  return { hit: anyHit, pushedUp };
}

/**
 * Fast BVH raycast (DoubleSide) returning { distance, point, normal } or null.
 */
export function raycastWorld(bvh, origin, direction, maxDist = 400) {
  if (!bvh) return null;
  _ray.origin.copy(origin);
  _ray.direction.copy(direction);
  const hit = bvh.raycastFirst(_ray, THREE.DoubleSide, 0.001, maxDist);
  if (!hit) return null;
  const normal = hit.face ? hit.face.normal.clone() : new THREE.Vector3(0, 1, 0);
  if (normal.dot(direction) > 0) normal.negate();
  return {
    distance: hit.distance,
    point: hit.point.clone(),
    normal
  };
}

/**
 * Cast straight down to find ground height & surface normal.
 */
export function sampleGround(bvh, x, z, fromY, maxDrop = 120) {
  if (!bvh) return null;
  _ray.origin.set(x, fromY, z);
  _ray.direction.copy(_down);
  const hit = bvh.raycastFirst(_ray, THREE.DoubleSide, 0.001, maxDrop);
  if (!hit) return null;
  const normal = hit.face ? hit.face.normal.clone() : new THREE.Vector3(0, 1, 0);
  if (normal.y < 0) normal.negate();
  return { y: hit.point.y, normal, distance: hit.distance };
}
