// Deterministic screenshot states: ?shot=approach|gap|base|menu places the
// plane, the mission and the camera exactly, then freezes the simulation so
// the screenshot is the same every run. One file, one job.
import { RUNWAYS, runwayById } from './mountain_terrain.js';

/** Place the plane on final approach to a runway, `dist` metres out. */
function placeOnFinal(plane, runway, dist, heightAbove, speed) {
  const dx = Math.cos(runway.heading), dz = Math.sin(runway.heading);
  plane.x = runway.x - dx * dist;
  plane.z = runway.z - dz * dist;
  plane.y = runway.elevation + heightAbove;
  plane.heading = runway.heading;
  plane.pitch = -0.05;
  plane.bank = 0.02;
  plane.speed = speed;
  plane.vy = -2.2;
  plane.throttle = 0.45;
  plane.onGround = false;
  plane.stalled = false;
  plane.crashed = false;
}

/**
 * Apply a shot state. `game` is the controller main.js hands over:
 * { plane, startMission, startFreeFlight, deliverAt, setCameraMode,
 *   setShotCamera, freeze, setOrbitTime }.
 * Returns true when a shot was applied.
 */
export function applyShot(name, game) {
  if (name === 'approach') {
    game.startMission('medicine');
    placeOnFinal(game.plane, runwayById('kabut'), 380, 42, 27);
    game.plane.fuel = 0.55;
    game.elapsed = 95;
    game.setCameraMode('near');
    game.freeze();
    return true;
  }
  if (name === 'gap') {
    game.startFreeFlight('heavy');
    const p = game.plane;
    p.x = -520; p.z = -300; p.y = 305;
    p.heading = 1.15; p.pitch = 0.04; p.bank = 0.18;
    p.speed = 42; p.throttle = 0.7;
    p.onGround = false;
    // Three-quarter rear view: wing span, fuselage and tail all read.
    const fx = Math.cos(p.heading), fz = Math.sin(p.heading);
    const rx = Math.cos(p.heading + Math.PI / 2), rz = Math.sin(p.heading + Math.PI / 2);
    game.setShotCamera(
      { x: p.x - fx * 22 + rx * 20, y: p.y + 6, z: p.z - fz * 22 + rz * 20 },
      { x: p.x, y: p.y, z: p.z },
    );
    game.freeze();
    return true;
  }
  if (name === 'base') {
    game.startMission('medicine');
    const r = runwayById('kabut');
    const p = game.plane;
    p.x = r.x; p.z = r.z; p.y = r.elevation + 1.2;
    p.heading = r.heading; p.pitch = 0; p.bank = 0;
    p.speed = 0; p.throttle = 0; p.onGround = true;
    p.fuel = 0.31;
    game.elapsed = 182;
    game.deliverAt(r, { landing: 'soft', timeSec: 182, fuelLeft: 0.31, cargoHealth: 100 });
    game.setCameraMode('near');
    game.freeze();
    return true;
  }
  if (name === 'menu') {
    game.setOrbitTime(2.4);
    game.freeze();
    return true;
  }
  return false;
}

export { RUNWAYS };
