import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.175.0/build/three.module.js';

const clamp = THREE.MathUtils.clamp;
const FORWARD = new THREE.Vector3(0, 0, -1);
const RIGHT = new THREE.Vector3(1, 0, 0);

/**
 * A compact rigid-body approximation inspired by the documented handling
 * structure in Nordspur Max: speed-sensitive steering, wet grip, rolling drag,
 * and spring-damper suspension. This module is a fresh browser implementation.
 */
export function createVehicleDynamics(mass = 1550) {
  return {
    mass,
    wheelbase: 2.72,
    maxSteer: 0.47,
    maxSpeed: 48.5,
    yawRate: 0,
    previousLongitudinal: 0,
    longitudinalAccel: 0,
    lateralAccel: 0,
    pitch: 0,
    pitchVelocity: 0,
    roll: 0,
    rollVelocity: 0,
    heave: 0,
    heaveVelocity: 0,
    wheelTravel: new Float32Array(4),
    wheelVelocity: new Float32Array(4),
    wheelSpin: 0
  };
}

function spring(position, velocity, target, frequency, damping, dt) {
  const omega = frequency * 2 * Math.PI;
  const acceleration = (target - position) * omega * omega - 2 * damping * omega * velocity;
  velocity += acceleration * dt;
  position += velocity * dt;
  return [position, velocity];
}

export function integrateVehicle(root, velocity, input, dt, wetness, state) {
  const forward = FORWARD.clone().applyQuaternion(root.quaternion);
  const right = RIGHT.clone().applyQuaternion(root.quaternion);
  let longitudinal = velocity.dot(forward);
  let lateral = velocity.dot(right);
  const oldLongitudinal = longitudinal;

  const wet = clamp(wetness, 0, 1);
  const tyreGrip = clamp(1 - wet * 0.48, 0.48, 1);
  const handbrakeGrip = input.hand ? 0.34 : 1;
  const effectiveGrip = tyreGrip * handbrakeGrip;

  // Engine force fades with speed. Drag is split into rolling and aerodynamic terms.
  if (input.throttle) {
    const engineAcceleration = 10.4 * (1 - 0.30 * clamp(Math.abs(longitudinal) / state.maxSpeed, 0, 1));
    longitudinal += engineAcceleration * dt;
  }

  if (input.brake) {
    if (longitudinal > 0.35) {
      longitudinal = Math.max(0, longitudinal - 18.5 * dt);
    } else {
      longitudinal = Math.max(-9.0, longitudinal - 7.2 * dt);
    }
  }

  const drag = 0.17 + 0.00105 * longitudinal * longitudinal;
  longitudinal -= Math.sign(longitudinal) * drag * dt;
  if (!input.throttle && !input.brake && Math.abs(longitudinal) < 0.09) longitudinal = 0;
  longitudinal = clamp(longitudinal, -9.0, state.maxSpeed);

  // Lateral tyre force: high on dry tarmac, reduced in rain and with the handbrake.
  const lateralDamping = input.hand ? 1.65 : 7.8 * tyreGrip;
  lateral *= Math.exp(-lateralDamping * dt);

  // A steering rack with speed-dependent lock and yaw inertia.
  const speedAbs = Math.abs(longitudinal);
  const steeringAngle = input.steer * state.maxSteer / (1 + speedAbs * 0.047);
  const desiredYawRate = clamp(
    (longitudinal / state.wheelbase) * Math.tan(steeringAngle),
    -1.42,
    1.42
  );
  const yawResponse = (4.0 + 3.2 * tyreGrip) * (input.hand ? 0.76 : 1);
  state.yawRate += (desiredYawRate - state.yawRate) * (1 - Math.exp(-yawResponse * dt));

  root.rotation.y += state.yawRate * dt;
  const newForward = FORWARD.clone().applyQuaternion(root.quaternion);
  const newRight = RIGHT.clone().applyQuaternion(root.quaternion);
  velocity.copy(newForward.multiplyScalar(longitudinal).add(newRight.multiplyScalar(lateral)));

  state.longitudinalAccel = (longitudinal - oldLongitudinal) / Math.max(dt, 0.0001);
  state.lateralAccel = state.yawRate * longitudinal;
  state.previousLongitudinal = longitudinal;
  state.wheelSpin += longitudinal * dt / 0.39;
  return { speed: velocity.length(), longitudinal, tyreGrip };
}

/** Four independent spring-dampers plus a sprung chassis. */
export function stepSuspension(car, state, input, dt, speed) {
  const accelerationPitch = clamp(state.longitudinalAccel * 0.0025, -0.075, 0.075);
  const corneringRoll = clamp(-state.lateralAccel * 0.0035, -0.095, 0.095);
  const roadInput = Math.sin(car.root.position.x * 0.31 + car.root.position.z * 0.17) *
    Math.min(1, speed / 16) * 0.012;

  [state.pitch, state.pitchVelocity] = spring(
    state.pitch, state.pitchVelocity, accelerationPitch + roadInput, 1.8, 0.82, dt
  );
  [state.roll, state.rollVelocity] = spring(
    state.roll, state.rollVelocity, corneringRoll, 1.55, 0.78, dt
  );
  [state.heave, state.heaveVelocity] = spring(
    state.heave, state.heaveVelocity, Math.abs(roadInput) * 0.8, 2.3, 0.9, dt
  );

  car.root.rotation.x = state.pitch;
  car.root.rotation.z = state.roll;
  car.root.position.y = state.heave;

  const corners = [
    { front: true, left: true },
    { front: false, left: true },
    { front: true, left: false },
    { front: false, left: false }
  ];
  for (let i = 0; i < car.wheels.length; i++) {
    const corner = corners[i];
    const target = clamp(
      (corner.front ? -state.pitch : state.pitch) * 0.32 +
      (corner.left ? state.roll : -state.roll) * 0.28 +
      roadInput * (corner.front ? 1 : -0.7),
      -0.12, 0.11
    );
    [state.wheelTravel[i], state.wheelVelocity[i]] = spring(
      state.wheelTravel[i], state.wheelVelocity[i], target, 4.2, 0.86, dt
    );
    car.wheels[i].position.y = 0.43 + state.wheelTravel[i];
    car.wheels[i].rotation.x += state.previousLongitudinal * dt / 0.39;
    if (corner.front) {
      car.wheels[i].rotation.y = (input.steer || 0) * 0.34;
    }
  }
}

export function resolveStaticImpact(velocity, normal, restitution = 0.12) {
  const vn = velocity.dot(normal);
  if (vn < 0) velocity.addScaledVector(normal, -(1 + restitution) * vn);
  return Math.abs(vn);
}

export function resolveVehiclePair(velocityA, velocityB, normal, massA, massB, restitution = 0.13) {
  const relative = velocityA.clone().sub(velocityB);
  const normalSpeed = relative.dot(normal);
  if (normalSpeed >= 0) return 0;
  const impulse = -(1 + restitution) * normalSpeed / (1 / massA + 1 / massB);
  velocityA.addScaledVector(normal, impulse / massA);
  velocityB.addScaledVector(normal, -impulse / massB);
  return Math.abs(normalSpeed);
}
