// Arcade flight model for the STOL cargo plane. Pure logic: no DOM, no
// three.js, so the same file runs in the browser and in node --test.
// The model is deliberately forgiving at low speed and strict about the
// touchdown itself: a landing must feel fair, never arbitrary.
import { PHYSICS, TOUCHDOWN } from './config.js';

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

/** Stall speed in m/s grows with cargo: a heavy load needs more airspeed. */
export function STALL_BASE(cargoKg) {
  return 20 + cargoKg / 60;
}

export function createPlane(spawn) {
  return {
    x: spawn.x, y: spawn.y, z: spawn.z,
    heading: spawn.heading ?? 0, // radians, 0 = +x
    pitch: 0, // radians, positive = nose up
    bank: 0, // radians, positive = right wing down
    speed: spawn.speed ?? 0, // m/s along the nose
    vy: 0, // vertical speed m/s
    throttle: 0,
    fuel: 1, // fraction of a full tank
    gearHealth: 100,
    cargoHealth: 100,
    onGround: spawn.onGround ?? false,
    stalled: false,
    crashed: false,
    airborneTime: 0,
  };
}

/**
 * Advance the plane one step. `input` is { throttle 0..1, pitch -1..1,
 * bank -1..1 }. `groundHeightAt(x, z)` returns terrain height in metres.
 * `runway` is { onRunway, runwayHeading } for the strip under the plane.
 * Returns an array of events: { type: 'touchdown'|'crash'|'takeoff'|'stall', ... }.
 */
export function stepPlane(plane, input, dt, cargoKg, groundHeightAt, runway = { onRunway: false, runwayHeading: 0 }, opts = {}) {
  const events = [];
  if (plane.crashed) return events;

  const massFactor = 1 + cargoKg * PHYSICS.MASS_PER_KG;
  const stallSpeed = STALL_BASE(cargoKg);

  // Throttle is dead with an empty tank: the plane becomes a glider.
  const throttle = plane.fuel > 0 ? clamp(input.throttle ?? 0, 0, 1) : 0;
  plane.throttle = throttle;
  plane.fuel = Math.max(0, plane.fuel - (PHYSICS.FUEL_BURN_BASE + PHYSICS.FUEL_BURN_THROTTLE * throttle) * dt);

  // Attitude chases the stick. A stalled wing drops the nose on its own.
  const pitchTarget = clamp(input.pitch ?? 0, -1, 1) * PHYSICS.CLIMB_PITCH_MAX;
  const bankTarget = clamp(input.bank ?? 0, -1, 1) * PHYSICS.BANK_MAX;
  plane.pitch += clamp(pitchTarget - plane.pitch, -PHYSICS.PITCH_RATE * dt, PHYSICS.PITCH_RATE * dt);
  plane.bank += clamp(bankTarget - plane.bank, -PHYSICS.BANK_RATE * dt, PHYSICS.BANK_RATE * dt);

  // Speed: thrust minus quadratic drag, both divided by the loaded mass.
  const thrust = (throttle * PHYSICS.THRUST_MAX) / massFactor;
  const drag = (PHYSICS.DRAG * plane.speed * Math.abs(plane.speed)) / massFactor;
  plane.speed = Math.max(0, plane.speed + (thrust - drag) * dt);

  // Lift: full above stall speed, fading to nothing below it.
  const liftFactor = clamp(plane.speed / stallSpeed, 0, 1.15);
  const wasStalled = plane.stalled;
  plane.stalled = liftFactor < 0.85;
  if (plane.stalled && !wasStalled && !plane.onGround) events.push({ type: 'stall', speed: plane.speed });
  if (plane.stalled) plane.pitch += clamp(-0.15 - plane.pitch, -0.6 * dt, 0.6 * dt);

  // Bank turns the nose; the turn tightens as speed falls. On the ground
  // the wheels barely steer, so a banked roll does not spin the plane.
  const groundSteer = plane.onGround ? 0.1 : 1;
  plane.heading += groundSteer * (PHYSICS.GRAVITY * Math.tan(plane.bank) / Math.max(plane.speed, 15)) * dt;

  // Vertical speed: pitch converts airspeed to climb, stall converts it to sink.
  const climb = Math.sin(plane.pitch) * plane.speed * liftFactor;
  const sink = PHYSICS.STALL_SINK * Math.max(0, 1 - liftFactor);
  plane.vy = plane.onGround ? 0 : climb - sink;

  // Move.
  const fx = Math.cos(plane.heading) * Math.cos(plane.pitch);
  const fz = Math.sin(plane.heading) * Math.cos(plane.pitch);
  plane.x += fx * plane.speed * dt;
  plane.z += fz * plane.speed * dt;
  plane.y += plane.vy * dt;
  if (!plane.onGround) plane.airborneTime += dt;

  // Ground contact.
  const ground = groundHeightAt(plane.x, plane.z) + PHYSICS.GEAR_HEIGHT;
  if (plane.y <= ground) {
    plane.y = ground;
    if (!plane.onGround) {
      const quality = classifyTouchdown(
        {
          vy: plane.vy,
          bank: plane.bank,
          headingError: angleDiff(plane.heading, runway.runwayHeading),
          speed: plane.speed,
          onRunway: runway.onRunway,
        },
        { cargoKg, maxTouchdownVy: opts.maxTouchdownVy ?? null },
      );
      if (quality === 'crash') {
        plane.crashed = true;
        events.push({ type: 'crash', quality, vy: plane.vy });
      } else {
        plane.onGround = true;
        plane.vy = 0;
        events.push({ type: 'touchdown', quality, vy: plane.vy });
      }
    }
  }

  // Rolling on the ground: light rolling resistance bleeds speed off.
  // (Air drag is already charged in the thrust step above; charging it
  // twice here used to cap the takeoff roll below takeoff speed.)
  if (plane.onGround) {
    plane.speed = Math.max(0, plane.speed - 0.8 * dt);
    if (!runway.onRunway) {
      // Rough ground off the strip: the wheels drag hard and the plane
      // follows the terrain down instead of floating over a falling slope.
      // A rollout that runs past the far end stops quickly here; taxiing
      // cross-country is not a way to travel.
      plane.speed = Math.max(0, plane.speed - 5 * dt);
      const g = groundHeightAt(plane.x, plane.z) + PHYSICS.GEAR_HEIGHT;
      if (plane.y > g) plane.y = g;
    }
    plane.vy = 0;
    const takeoffSpeed = PHYSICS.TAKEOFF_SPEED + cargoKg / 60;
    if (plane.speed >= takeoffSpeed && plane.pitch > 0.12 && !plane.crashed) {
      if (plane.gearHealth < 40) {
        // Gear gate: a battered undercarriage cannot lift off until the
        // plane has had a repair stop (automatic at base, panel elsewhere).
        events.push({ type: 'takeoff-blocked', gearHealth: plane.gearHealth });
      } else {
        plane.onGround = false;
        plane.airborneTime = 0;
        events.push({ type: 'takeoff', speed: plane.speed });
      }
    }
  }

  return events;
}

/** Smallest absolute difference between two headings, in radians. */
export function angleDiff(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/**
 * Judge a touchdown. Returns 'soft' | 'firm' | 'hard' | 'crash'.
 * The rules are fixed and shown to the player before landing (menu cards
 * and HUD print the same numbers via approachLimits), so a bad result
 * always traces back to a readable cause: too fast down, too much
 * bank, wrong heading, wrong speed, or off the strip.
 * `opts` is { cargoKg, maxTouchdownVy }: the minimum touchdown speed is
 * the stall speed for the loaded cargo, and a mission's maxTouchdownVy
 * tightens the firm/hard bands — a fragile load is judged harder than
 * the classic 2/4/6 m/s bands alone would allow.
 */
export function classifyTouchdown(contact, opts = {}) {
  const { vy, bank, headingError, speed, onRunway } = contact;
  const cargoKg = opts.cargoKg ?? 0;
  if (!onRunway) return 'crash';
  if (Math.abs(bank) > TOUCHDOWN.MAX_BANK) return 'crash';
  if (headingError > TOUCHDOWN.MAX_HEADING_ERROR) return 'crash';
  if (speed < STALL_BASE(cargoKg) || speed > TOUCHDOWN.MAX_SPEED) return 'crash';
  const maxVy = opts.maxTouchdownVy ?? null;
  const firmVy = maxVy === null ? TOUCHDOWN.FIRM_VY : Math.min(TOUCHDOWN.FIRM_VY, maxVy + 1);
  const hardVy = maxVy === null ? TOUCHDOWN.HARD_VY : Math.min(TOUCHDOWN.HARD_VY, maxVy + 2);
  const down = Math.abs(vy);
  if (down <= TOUCHDOWN.SOFT_VY) return 'soft';
  if (down <= firmVy) return 'firm';
  if (down <= hardVy) return 'hard';
  return 'crash';
}
