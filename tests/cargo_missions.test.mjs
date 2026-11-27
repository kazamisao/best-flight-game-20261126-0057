// Tests for cargo, missions and scoring (pure logic).
// Run: node --test tests/cargo_missions.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { MISSIONS, missionById, scoreDelivery, applyLandingDamage } from '../game/src/missions.js';
import { cargoValueAfterLanding, CARGO_TYPES } from '../game/src/cargo.js';

test('three missions exist with distinct goals', () => {
  assert.equal(MISSIONS.length, 3);
  const ids = MISSIONS.map((m) => m.id);
  assert.deepEqual([...ids].sort(), ['fragile', 'heavy', 'medicine']);
  assert.ok(MISSIONS.every((m) => m.targetRunway && m.cargoKg > 0 && m.baseValue > 0));
  assert.ok(missionById('medicine').timeLimitSec > 0, 'medicine has a time limit');
  assert.equal(missionById('heavy').timeLimitSec, null, 'heavy has no time limit');
  assert.ok(missionById('fragile').maxTouchdownVy < missionById('medicine').maxTouchdownVy,
    'fragile must demand a gentler touchdown than medicine');
});

test('cargo value drops with damage, fragile drops fastest', () => {
  const med = cargoValueAfterLanding(CARGO_TYPES.medicine, 1000, 20);
  const fra = cargoValueAfterLanding(CARGO_TYPES.fragile, 1000, 20);
  assert.ok(med > fra, `medicine ${med} should keep more than fragile ${fra}`);
  assert.equal(cargoValueAfterLanding(CARGO_TYPES.medicine, 1000, 0), 1000);
  assert.equal(cargoValueAfterLanding(CARGO_TYPES.fragile, 1000, 100), 0, 'destroyed cargo is worthless');
});

test('hard landing damages gear and cargo', () => {
  const state = { gearHealth: 100, cargoHealth: 100 };
  applyLandingDamage(state, 'soft');
  assert.equal(state.gearHealth, 100);
  assert.equal(state.cargoHealth, 100);
  applyLandingDamage(state, 'hard');
  assert.ok(state.gearHealth < 100 && state.cargoHealth < 100, JSON.stringify(state));
  assert.ok(state.gearHealth >= 40, 'one hard landing must not total the gear');
});

test('delivery score rewards soft landing, fuel left and speed', () => {
  const mission = missionById('medicine');
  const perfect = scoreDelivery(mission, { landing: 'soft', timeSec: 120, fuelLeft: 0.6, cargoHealth: 100 });
  const sloppy = scoreDelivery(mission, { landing: 'hard', timeSec: 230, fuelLeft: 0.05, cargoHealth: 55 });
  assert.ok(perfect.total > sloppy.total + 200, `perfect ${perfect.total} vs sloppy ${sloppy.total}`);
  assert.ok(perfect.total <= mission.baseValue + 300, 'bonus must stay bounded');
  assert.ok(sloppy.total >= 0, 'score never goes negative');
});

test('medicine mission fails when the clock runs out', () => {
  const mission = missionById('medicine');
  const late = scoreDelivery(mission, { landing: 'soft', timeSec: 999, fuelLeft: 0.5, cargoHealth: 100 });
  assert.equal(late.failed, true, 'overdue delivery must fail');
  assert.equal(late.total, 0);
});
