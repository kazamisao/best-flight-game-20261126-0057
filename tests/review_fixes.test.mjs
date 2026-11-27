// Tests for the review fixes (gate code_review_pass): I1 landing numbers
// shown = numbers used to judge the touchdown, I2 per-mission touchdown
// limits + fragility + gear gate enforced, I3 a real gap corridor,
// M2 heavy lifts off inside the lengthened strip.
// Run: node --test tests/review_fixes.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPlane, stepPlane, classifyTouchdown, STALL_BASE } from '../game/src/flight_model.js';
import { terrainHeight, runwayAt, runwayById, GAP, gapCrossed } from '../game/src/mountain_terrain.js';
import { missionById, applyLandingDamage, approachLimits } from '../game/src/missions.js';
import { CARGO_TYPES } from '../game/src/cargo.js';
import { PHYSICS } from '../game/src/config.js';

// --- I1: the numbers shown to the player are the numbers that judge ---
test('I1: approach limits are per mission and above the stall speed', () => {
  const med = approachLimits(missionById('medicine'));
  const heavy = approachLimits(missionById('heavy'));
  const fra = approachLimits(missionById('fragile'));
  assert.deepEqual(
    [med.minSpeed, med.maxSpeed, med.maxVy], [25, 38, 3.5],
    `medicine limits ${JSON.stringify(med)}`,
  );
  assert.deepEqual(
    [heavy.minSpeed, heavy.maxSpeed, heavy.maxVy], [30, 38, 3.0],
    `heavy limits ${JSON.stringify(heavy)}`,
  );
  assert.deepEqual(
    [fra.minSpeed, fra.maxSpeed, fra.maxVy], [27, 38, 2.5],
    `fragile limits ${JSON.stringify(fra)}`,
  );
  for (const m of [med, heavy, fra]) {
    assert.ok(m.minSpeed > m.stallSpeed, 'shown minimum must clear the stall speed');
  }
});

test('I1: touchdown below the loaded stall speed is a crash, at the shown minimum it is not', () => {
  const contact = { vy: -1, bank: 0, headingError: 0, onRunway: true };
  // Heavy stalls at 27 m/s: 26 is inside the old "legal" 18-27 band and must crash.
  assert.equal(classifyTouchdown({ ...contact, speed: 26 }, { cargoKg: 420 }), 'crash');
  // At the shown heavy minimum (30 m/s) the same gentle touchdown is soft.
  assert.equal(classifyTouchdown({ ...contact, speed: 30 }, { cargoKg: 420 }), 'soft');
  // Medicine at its shown minimum (25 m/s, stall 22) is soft.
  assert.equal(classifyTouchdown({ ...contact, speed: 25 }, { cargoKg: 120 }), 'soft');
});

// --- I2: the promised tuning is enforced, not just declared ---
test('I2: a fragile landing at 3 m/s really damages the cargo', () => {
  // Brief says over 2.5 m/s hurts fragile cargo; 3 m/s is a firm touchdown.
  assert.equal(classifyTouchdown(
    { vy: -3, bank: 0, headingError: 0, speed: 30, onRunway: true },
    { cargoKg: 200, maxTouchdownVy: 2.5 },
  ), 'firm');
  const state = { gearHealth: 100, cargoHealth: 100 };
  applyLandingDamage(state, 'firm', CARGO_TYPES.fragile);
  // Firm is 8% base damage; fragile fragility 2.2x -> 17.6% lost.
  assert.ok(state.cargoHealth < 85, `fragile firm landing left cargo at ${state.cargoHealth}%`);
  const med = { gearHealth: 100, cargoHealth: 100 };
  applyLandingDamage(med, 'firm', CARGO_TYPES.medicine);
  assert.equal(med.cargoHealth, 92, 'medicine firm landing loses only the flat 8%');
});

test('I2: maxTouchdownVy caps the firm/hard bands per mission', () => {
  const contact = { bank: 0, headingError: 0, speed: 30, onRunway: true };
  assert.equal(classifyTouchdown({ ...contact, vy: -5 }, { maxTouchdownVy: 2.5 }), 'crash',
    '5 m/s down on fragile (limit 2.5) must crash, not merely land hard');
  assert.equal(classifyTouchdown({ ...contact, vy: -4 }, { maxTouchdownVy: 2.5 }), 'hard');
  assert.equal(classifyTouchdown({ ...contact, vy: -5 }, { maxTouchdownVy: 3.5 }), 'hard',
    '5 m/s down on medicine (limit 3.5) stays hard');
  assert.equal(classifyTouchdown({ ...contact, vy: -5 }, {}), 'hard',
    'without a mission limit the classic bands still apply');
});

test('I2: gear below 40 blocks takeoff until repaired', () => {
  const base = runwayById('pangkalan');
  const plane = createPlane({
    x: base.x, y: base.elevation + PHYSICS.GEAR_HEIGHT, z: base.z,
    heading: base.heading, speed: 0, onGround: true,
  });
  plane.gearHealth = 30;
  const dt = 1 / 60;
  let tookOff = false;
  let blocked = false;
  for (let i = 0; i < 60 * 15; i++) {
    const events = stepPlane(plane, { throttle: 1, pitch: 1, bank: 0 }, dt, 120,
      terrainHeight, { onRunway: true, runwayHeading: base.heading });
    if (events.some((e) => e.type === 'takeoff')) tookOff = true;
    if (events.some((e) => e.type === 'takeoff-blocked')) blocked = true;
    if (plane.speed > 40) break;
  }
  assert.ok(!tookOff, 'gear at 30% must not allow takeoff');
  assert.ok(blocked, 'a takeoff-blocked event must be raised');
  assert.ok(plane.onGround, 'plane must stay on the ground while the gear gate holds');
  // After a repair the same plane lifts off.
  plane.gearHealth = 100;
  let lifted = false;
  for (let i = 0; i < 60 * 10 && !lifted; i++) {
    const events = stepPlane(plane, { throttle: 1, pitch: 1, bank: 0 }, dt, 120,
      terrainHeight, { onRunway: true, runwayHeading: base.heading });
    if (events.some((e) => e.type === 'takeoff')) lifted = true;
  }
  assert.ok(lifted, 'repaired gear must allow takeoff again');
});

// --- I3: the gap is a real corridor between two peaks ---
test('I3: flying the gap corridor counts; missing it does not', () => {
  const d = { x: GAP.dx, z: GAP.dz };
  const n = { x: GAP.dz, z: -GAP.dx }; // lateral axis (toward the peaks)
  const saddle = terrainHeight(GAP.cx, GAP.cz);
  const mid = { x: GAP.cx, y: saddle + 80, z: GAP.cz };
  const before = { x: mid.x - d.x * 10, y: mid.y, z: mid.z - d.z * 10 };
  const after = { x: mid.x + d.x * 10, y: mid.y, z: mid.z + d.z * 10 };
  assert.ok(gapCrossed(before, after), 'straight through the corridor must count');
  // 100 m to the side: through a peak, not the gap.
  const offBefore = { x: before.x + n.x * 100, y: before.y, z: before.z + n.z * 100 };
  const offAfter = { x: after.x + n.x * 100, y: after.y, z: after.z + n.z * 100 };
  assert.ok(!gapCrossed(offBefore, offAfter), '100 m off the centreline must not count');
  // Above the peaks: over, not through.
  const highBefore = { ...before, y: GAP.ceilingY + 30 };
  const highAfter = { ...after, y: GAP.ceilingY + 30 };
  assert.ok(!gapCrossed(highBefore, highAfter), 'flying over the peaks must not count');
  // Skimming the saddle floor does not count either.
  const lowBefore = { ...before, y: saddle + 2 };
  const lowAfter = { ...after, y: saddle + 2 };
  assert.ok(!gapCrossed(lowBefore, lowAfter), 'scraping the saddle floor must not count');
  // The corridor really is a notch: both peaks tower over the saddle.
  assert.ok(saddle + 120 < GAP.ceilingY, `saddle ${saddle} must sit well below the ceiling ${GAP.ceilingY}`);
  assert.ok(GAP.bonus > 0, 'the gap must carry a bonus');
});

// --- M2: heavy lifts off inside the strip ---
test('M2: heavy lifts off inside the lengthened strip', () => {
  const base = runwayById('pangkalan');
  assert.ok(base.length >= 130, `base strip must be at least 130 m, got ${base.length}`);
  for (const r of ['kabut', 'pinus', 'amber']) {
    assert.ok(runwayById(r).length >= 130, `${r} strip must be at least 130 m`);
  }
  // Spawn at the threshold, as the game does: full strip ahead.
  const dx = Math.cos(base.heading), dz = Math.sin(base.heading);
  const sx = base.x - dx * (base.length / 2 - 4);
  const sz = base.z - dz * (base.length / 2 - 4);
  const plane = createPlane({
    x: sx, y: base.elevation + PHYSICS.GEAR_HEIGHT, z: sz,
    heading: base.heading, speed: 0, onGround: true,
  });
  const dt = 1 / 60;
  let lifted = null;
  for (let i = 0; i < 60 * 20 && !lifted; i++) {
    const events = stepPlane(plane, { throttle: 1, pitch: 1, bank: 0 }, dt, 420,
      terrainHeight, { onRunway: true, runwayHeading: base.heading });
    if (events.some((e) => e.type === 'takeoff')) lifted = { x: plane.x, z: plane.z };
  }
  assert.ok(lifted, 'heavy must lift off at all');
  const strip = runwayAt(lifted.x, lifted.z);
  assert.ok(strip && strip.id === 'pangkalan',
    `heavy lifted off past the strip end at (${lifted.x.toFixed(0)}, ${lifted.z.toFixed(0)})`);
});
