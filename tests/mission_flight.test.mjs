// End-to-end flyability tests: a simple autopilot flies each mission
// from base to its target strip using only the real flight model and
// terrain. They prove every mission is completable with fair physics —
// no scripted win.
// The autopilot flies a real pattern: cruise to a final fix on the
// extended centreline, then a straight-in final down the glide path.
// Run: node --test tests/mission_flight.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlane, stepPlane, STALL_BASE } from '../game/src/flight_model.js';
import { terrainHeight, runwayAt, runwayById } from '../game/src/mountain_terrain.js';
import { MISSIONS, missionById } from '../game/src/missions.js';
import { PHYSICS } from '../game/src/config.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const wrapAngle = (a) => ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI;

/**
 * One autopilot step: returns { throttle, pitch, bank } for this frame.
 * `cargoKg` parameterises the speeds: the ground roll waits for the
 * loaded takeoff speed (TAKEOFF_SPEED + cargoKg/60), and the final and
 * cut throttles hold the plane above the loaded stall speed with the
 * same margins the medicine-proven numbers use (final at stall+4,
 * cut at stall+1.5).
 */
export function autopilotStep(plane, target, throttle, dt, cargoKg = 0) {
  const dx = target.x - plane.x, dz = target.z - plane.z;
  const dist = Math.hypot(dx, dz);
  const d = { x: Math.cos(target.heading), z: Math.sin(target.heading) };
  const n = { x: -Math.sin(target.heading), z: Math.cos(target.heading) };
  // Along-track distance from the runway centre (negative = still out),
  // and lateral offset from the centreline.
  const rx = plane.x - target.x, rz = plane.z - target.z;
  const along = rx * d.x + rz * d.z;
  const across = rx * n.x + rz * n.z;
  // Final fix: 1200 m out on the extended centreline — far enough that the
  // turn onto final fits inside the approach at approach speed.
  const fix = { x: target.x - d.x * 1200, z: target.z - d.z * 1200 };
  const fixDist = Math.hypot(fix.x - plane.x, fix.z - plane.z);
  // On final only once the plane is actually on the approach segment:
  // near the fix, or already on the centreline inbound (along -1200..+80:
  // the +80 lets a slightly-high arrival settle past the threshold
  // instead of the pattern flipping to a climb-away mid-landing).
  // (At takeoff the plane sits far past the runway in +d, along >> 0, so
  // a bare `along > -1200` would wrongly call that "on final".)
  const onFinal = fixDist < 300 || (along > -1200 && along < 80 && Math.abs(across) < 150);

  const stall = STALL_BASE(cargoKg);
  // Throttle that holds stall+4 on final / stall+1.5 over the threshold,
  // scaled from the medicine-proven 0.26 / 0.12 at stall 22.
  const finalThrottle = 0.26 * ((stall + 4) / 26) ** 2;
  const cutThrottle = 0.12 * ((stall + 1.5) / 23.5) ** 2;

  let desiredHeading;
  let desiredAlt;
  let bankLimit = 1;
  let throttleTarget = 0.65;
  if (!onFinal) {
    desiredHeading = Math.atan2(fix.z - plane.z, fix.x - plane.x);
    desiredAlt = target.elevation + 130;
    if (fixDist < 700) throttleTarget = 0.45; // slow down for the turn
  } else {
    // Straight-in final: velocity along the runway, nudged back to the
    // centreline in proportion to the lateral offset.
    const vx = d.x - n.x * clamp(across * 0.01, -0.3, 0.3);
    const vz = d.z - n.z * clamp(across * 0.01, -0.3, 0.3);
    desiredHeading = Math.atan2(vz, vx);
    desiredAlt = target.elevation + 1.2 - 2 + Math.max(0, -along) * 0.10;
    bankLimit = 0.9;
    throttleTarget = finalThrottle; // ~stall+4 m/s on final: above stall, below the limit
    if (along > -150) throttleTarget = cutThrottle; // cut power early: settle on, do not float
  }
  if (plane.onGround) throttleTarget = plane.speed < PHYSICS.TAKEOFF_SPEED + cargoKg / 60 ? 1 : 0.2; // full power for the roll: a heavy load needs all of it to lift inside the strip

  const err = wrapAngle(desiredHeading - plane.heading);
  const bankIn = clamp(err * 1.5, -bankLimit, bankLimit);
  let pitchIn = clamp((desiredAlt - plane.y) / 15, -1, 1);
  if (onFinal && along > -60 && along < 60) {
    // Over the strip, never level off: keep descending until the wheels
    // touch, or the plane floats past the far end (found by the trace).
    pitchIn = Math.min(pitchIn, -0.05);
  }
  // No flare block: the glide path already brings the plane down at
  // ~2 m/s, a soft touchdown. Raising the nose in the last metres only
  // makes it float past the strip (found by the trace twice).
  throttle = clamp(throttle + Math.sign(throttleTarget - throttle) * dt * 0.8, 0, 1);
  if (plane.onGround) {
    // Roll straight down the strip until liftoff: turning toward the fix
    // while still rolling veers the plane off the narrow strip, and rough
    // ground off the strip bleeds the takeoff roll away entirely.
    return { throttle, pitch: 1, bank: 0, dist, onFinal: false };
  }
  return { throttle, pitch: pitchIn, bank: bankIn, dist, onFinal };
}

/** Spawn where the game spawns: at the threshold, full strip ahead. */
function spawnAtThreshold(runway) {
  const dx = Math.cos(runway.heading), dz = Math.sin(runway.heading);
  return {
    x: runway.x - dx * (runway.length / 2 - 4),
    z: runway.z - dz * (runway.length / 2 - 4),
  };
}

for (const mission of MISSIONS) {
  test(`autopilot flies the ${mission.id} mission and lands at ${mission.targetRunway}`, () => {
    const base = runwayById('pangkalan');
    const target = runwayById(mission.targetRunway);
    const spawn = spawnAtThreshold(base);
    const plane = createPlane({
      x: spawn.x, y: base.elevation + PHYSICS.GEAR_HEIGHT, z: spawn.z,
      heading: base.heading, speed: 0, onGround: true,
    });
    let throttle = 0;
    let elapsed = 0;
    let outcome = null;
    const dt = 1 / 60;

    for (let i = 0; i < 60 * 400; i++) {
      const input = autopilotStep(plane, target, throttle, dt, mission.cargoKg);
      throttle = input.throttle;
      const strip = runwayAt(plane.x, plane.z);
      const events = stepPlane(plane, input, dt,
        mission.cargoKg, terrainHeight,
        { onRunway: !!strip, runwayHeading: strip ? strip.heading : 0 },
        { maxTouchdownVy: mission.maxTouchdownVy });
      elapsed += dt;
      for (const ev of events) {
        if (ev.type === 'touchdown' && strip && strip.id === target.id) {
          outcome = { quality: ev.quality, timeSec: elapsed, fuelLeft: plane.fuel };
        }
        if (ev.type === 'crash') {
          assert.fail(`crashed after ${elapsed.toFixed(1)}s (vy ${ev.vy?.toFixed(1)}), ` +
            `pos (${plane.x.toFixed(0)}, ${plane.y.toFixed(0)}, ${plane.z.toFixed(0)})`);
        }
      }
      if (outcome) break;
    }

    assert.ok(outcome, 'autopilot never landed at the target within 400 s');
    assert.ok(['soft', 'firm'].includes(outcome.quality),
      `landing quality ${outcome.quality} is not a fair landing`);
    if (mission.timeLimitSec !== null) {
      assert.ok(outcome.timeSec < mission.timeLimitSec,
        `delivery took ${outcome.timeSec.toFixed(0)}s, over the ${mission.timeLimitSec}s limit`);
    }
    assert.ok(outcome.fuelLeft > 0.05, `fuel nearly empty on arrival: ${outcome.fuelLeft}`);
    console.log(`  landed ${outcome.quality} in ${outcome.timeSec.toFixed(0)}s, fuel left ${(outcome.fuelLeft * 100).toFixed(0)}%`);
  });
}
