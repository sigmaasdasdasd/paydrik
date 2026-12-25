import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.175.0/build/three.module.js';

const clamp = THREE.MathUtils.clamp;
const CELL_X = [-0.84, -0.42, 0, 0.42, 0.84];

/**
 * Five crush zones per end, energy-based crush progression and a hardened
 * deformation response inspired by the Nordspur Max crash model.
 * All geometry and response code here is an original Three.js adaptation.
 */
export function initialiseVehicleDamage(car, mass = 1500) {
  const geometry = car.body.geometry;
  const positions = geometry.attributes.position.array;
  const state = {
    mass,
    base: positions.slice(),
    offset: new Float32Array(positions.length),
    total: 0,
    front: new Float32Array(5),
    rear: new Float32Array(5),
    left: new Float32Array(5),
    right: new Float32Array(5),
    detached: new Set(),
    original: {
      hoodPosition: car.hood.position.clone(),
      hoodRotation: car.hood.rotation.clone(),
      trunkPosition: car.trunk.position.clone(),
      trunkRotation: car.trunk.rotation.clone(),
      frontBumperPosition: car.frontBumper.position.clone(),
      rearBumperPosition: car.rearBumper.position.clone(),
      frontBumperRotation: car.frontBumper.rotation.clone(),
      rearBumperRotation: car.rearBumper.rotation.clone()
    }
  };
  car.damageState = state;
  return state;
}

function localImpact(car, point, normal) {
  car.root.updateMatrixWorld(true);
  const inverse = car.root.matrixWorld.clone().invert();
  const pointLocal = point.clone().applyMatrix4(inverse).sub(car.body.position);
  const rotation = car.root.getWorldQuaternion(new THREE.Quaternion()).invert();
  const normalLocal = normal.clone().applyQuaternion(rotation).normalize();
  return { pointLocal, normalLocal };
}

function applyMeshDent(car, pointLocal, normalLocal, depth) {
  const geometry = car.body.geometry;
  const attribute = geometry.attributes.position;
  const positions = attribute.array;
  const state = car.damageState;
  const radiusX = 0.92;
  const radiusY = 0.58;
  const radiusZ = 1.08;

  for (let i = 0; i < positions.length; i += 3) {
    const x = state.base[i];
    const y = state.base[i + 1];
    const z = state.base[i + 2];
    const dx = (x - pointLocal.x) / radiusX;
    const dy = (y - pointLocal.y) / radiusY;
    const dz = (z - pointLocal.z) / radiusZ;
    const r2 = dx * dx + dy * dy + dz * dz;
    if (r2 > 4.2) continue;
    const weight = Math.exp(-r2 * 1.35);
    const crease = Math.sin(x * 23 + y * 11 + z * 17) * depth * weight * 0.045;

    state.offset[i] += normalLocal.x * depth * weight + crease;
    state.offset[i + 1] += normalLocal.y * depth * weight + crease * 0.35;
    state.offset[i + 2] += normalLocal.z * depth * weight + crease;
  }

  for (let i = 0; i < positions.length; i++) {
    positions[i] = state.base[i] + state.offset[i];
  }
  attribute.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
}

function maybeDetachBumper(car, zone, depth, normal, relativeSpeed, scene) {
  if (depth < 0.92 || !scene || (zone !== 'front' && zone !== 'rear')) return;
  const isFront = zone === 'front';
  const key = isFront ? 'frontBumper' : 'rearBumper';
  const bumper = car[key];
  const state = car.damageState;
  if (state.detached.has(key) || bumper.parent !== car.root) return;

  car.root.updateMatrixWorld(true);
  scene.attach(bumper);
  state.detached.add(key);
  bumper.userData.loosePart = {
    velocity: normal.clone().negate().multiplyScalar(Math.max(1.6, relativeSpeed * 0.23))
      .add(new THREE.Vector3(0, 1.1 + depth, 0)),
    angular: new THREE.Vector3(1.2, 0.8, 1.5),
    life: 0
  };
}

export function applyVehicleImpact(car, point, normal, relativeSpeed, otherMass = 1500, scene = null) {
  const state = car?.damageState;
  if (!state || relativeSpeed < 1.4) return { severity: 0, zone: 'none' };

  const { pointLocal, normalLocal } = localImpact(car, point, normal);
  const effectiveMass = (state.mass * otherMass) / Math.max(1, state.mass + otherMass);
  const energy = 0.5 * effectiveMass * relativeSpeed * relativeSpeed;

  // One metre of crush is not reached until a genuinely severe collision.
  const rawDepth = clamp(energy / 235000, 0.025, 1.35);
  const zone = Math.abs(normalLocal.z) > 0.58
    ? (normalLocal.z > 0 ? 'front' : 'rear')
    : (normalLocal.x < 0 ? 'right' : 'left');
  const cells = state[zone];

  for (let i = 0; i < 5; i++) {
    const lateral = Math.exp(-Math.pow((pointLocal.x - CELL_X[i]) / 0.48, 2));
    const vertical = clamp(1 - Math.abs(pointLocal.y - 0.10) * 0.55, 0.45, 1);
    const load = rawDepth * lateral * vertical;
    const hardening = 1 + 1.9 * cells[i] * cells[i];
    cells[i] = Math.min(1.5, cells[i] + load / hardening);
  }

  // Neighbouring crush cells share load instead of forming five isolated dents.
  for (let i = 1; i < cells.length; i++) {
    const difference = cells[i] - cells[i - 1];
    if (Math.abs(difference) > 0.34) {
      const transfer = (Math.abs(difference) - 0.34) * 0.24;
      if (difference > 0) cells[i - 1] += transfer;
      else cells[i] += transfer;
    }
  }

  const depth = Math.max(...cells) * 0.74 + rawDepth * 0.17;
  applyMeshDent(car, pointLocal, normalLocal, depth);

  if (zone === 'front') {
    car.hood.position.z = state.original.hoodPosition.z + depth * 0.28;
    car.hood.rotation.x = state.original.hoodRotation.x + depth * 0.08;
    car.frontBumper.position.z = state.original.frontBumperPosition.z + depth * 0.34;
  } else if (zone === 'rear') {
    car.trunk.position.z = state.original.trunkPosition.z - depth * 0.22;
    car.trunk.rotation.x = state.original.trunkRotation.x - depth * 0.08;
    car.rearBumper.position.z = state.original.rearBumperPosition.z - depth * 0.32;
  }

  const percentGain = 2.5 + rawDepth * 13.5 + Math.min(12, energy / 18000);
  state.total = clamp(state.total + percentGain, 0, 100);
  if (zone === 'front' && state.total > 28) {
    for (const light of car.headlights) {
      if (light.position.z < 0) light.material.emissiveIntensity = Math.max(0.08, 2 - state.total * 0.035);
    }
  }
  maybeDetachBumper(car, zone, depth, normal, relativeSpeed, scene);
  return { severity: rawDepth, depth, zone, energy, total: state.total };
}

export function repairVehicle(car, scene = null) {
  const state = car?.damageState;
  if (!state) return;
  const position = car.body.geometry.attributes.position;
  for (let i = 0; i < position.array.length; i++) {
    position.array[i] = state.base[i];
    state.offset[i] = 0;
  }
  position.needsUpdate = true;
  car.body.geometry.computeVertexNormals();
  car.body.geometry.computeBoundingSphere();

  for (const [partKey, originalKey] of [
    ['frontBumper', 'frontBumperPosition'],
    ['rearBumper', 'rearBumperPosition']
  ]) {
    const part = car[partKey];
    if (state.detached.has(partKey)) {
      if (part.parent) part.parent.remove(part);
      car.root.add(part);
    }
    part.position.copy(state.original[originalKey]);
    part.rotation.copy(state.original[partKey === 'frontBumper' ? 'frontBumperRotation' : 'rearBumperRotation']);
  }
  for (const light of car.headlights) {
    light.material.emissiveIntensity = light.position.z < 0 ? 2 : 1.6;
  }
  car.hood.position.copy(state.original.hoodPosition);
  car.hood.rotation.copy(state.original.hoodRotation);
  car.trunk.position.copy(state.original.trunkPosition);
  car.trunk.rotation.copy(state.original.trunkRotation);
  state.front.fill(0);state.rear.fill(0);state.left.fill(0);state.right.fill(0);
  state.detached.clear();state.total=0;
}

export function updateLooseParts(scene, dt) {
  for (const child of [...scene.children]) {
    const loose = child.userData?.loosePart;
    if (!loose) continue;
    loose.life += dt;
    loose.velocity.y -= 9.81 * dt;
    child.position.addScaledVector(loose.velocity, dt);
    child.rotation.x += loose.angular.x * dt;
    child.rotation.y += loose.angular.y * dt;
    child.rotation.z += loose.angular.z * dt;
    if (child.position.y < 0.12) {
      child.position.y = 0.12;
      loose.velocity.y = Math.abs(loose.velocity.y) * 0.28;
      loose.velocity.x *= 0.74;loose.velocity.z *= 0.74;
      loose.angular.multiplyScalar(0.65);
    }
    loose.velocity.multiplyScalar(Math.exp(-0.75 * dt));
    loose.angular.multiplyScalar(Math.exp(-0.8 * dt));
    if (loose.life > 14 || (loose.velocity.length() < 0.08 && loose.life > 5)) {
      child.userData.loosePart = null;
    }
  }
}
