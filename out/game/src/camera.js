// Chase camera that never fights the pilot: it trails the nose, eases into
// place, and leans with the bank instead of snapping. One file, one job.
export const CAMERA_MODES = ['chase', 'near', 'high'];

export function createCameraRig(camera) {
  return {
    camera,
    mode: 0,
    pos: new THREE.Vector3(0, 200, -60),
    look: new THREE.Vector3(0, 170, 0),
  };
}

export function cycleCameraMode(rig) {
  rig.mode = (rig.mode + 1) % CAMERA_MODES.length;
  return CAMERA_MODES[rig.mode];
}

function desiredOffset(plane, mode) {
  const back = mode === 'near' ? 13 : mode === 'high' ? 30 : 22;
  const up = mode === 'near' ? 4.5 : mode === 'high' ? 16 : 7;
  const side = mode === 'high' ? 6 : 0;
  const h = plane.heading;
  return new THREE.Vector3(
    plane.x - Math.cos(h) * back - Math.sin(h) * side,
    plane.y + up,
    plane.z - Math.sin(h) * back + Math.cos(h) * side,
  );
}

/** Ease the camera toward its chase slot; call every frame.
 * `snap` jumps straight to the slot (used for frozen screenshot states,
 * where a slow ease would leave the camera mid-flight). */
export function updateChaseCamera(rig, plane, dt, snap = false) {
  const mode = CAMERA_MODES[rig.mode];
  const target = desiredOffset(plane, mode);
  const k = snap ? 1 : 1 - Math.exp(-dt * (mode === 'near' ? 8 : 4.5));
  rig.pos.lerp(target, k);
  const lookTarget = new THREE.Vector3(
    plane.x + Math.cos(plane.heading) * 30,
    plane.y + Math.sin(plane.pitch) * 20 - 1,
    plane.z + Math.sin(plane.heading) * 30,
  );
  rig.look.lerp(lookTarget, snap ? 1 : 1 - Math.exp(-dt * 7));
  rig.camera.position.copy(rig.pos);
  // Lean with the bank a touch, so a turn reads on screen.
  rig.camera.up.set(Math.sin(-plane.bank * 0.35), Math.cos(plane.bank * 0.35), 0);
  rig.camera.lookAt(rig.look);
}

/** Slow orbit around a point, for the title screen. */
export function updateOrbitCamera(rig, centre, radius, height, t) {
  const a = t * 0.08;
  rig.camera.position.set(
    centre.x + Math.cos(a) * radius,
    centre.y + height,
    centre.z + Math.sin(a) * radius,
  );
  rig.camera.up.set(0, 1, 0);
  rig.camera.lookAt(centre.x, centre.y + 4, centre.z);
}
