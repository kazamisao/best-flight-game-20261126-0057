// Tests for the flight model (pure logic, no DOM / no three.js).
// Run: node --test tests/flight_model.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createPlane,
  stepPlane,
  classifyTouchdown,
  STALL_BASE,
} from '../game/src/flight_model.js';

const flat = () => 100; // flat terrain at 100 m for physics tests

function flySeconds(plane, input, seconds, cargoKg = 0, ground = flat) {
  const dt = 1 / 60;
  let events = [];
  for (let i = 0; i < Math.round(seconds / dt); i++) {
    events.push(...stepPlane(plane, input, dt, cargoKg, ground));
  }
  return events;
}

test('level flight at cruise throttle holds altitude', () => {
  const plane = createPlane({ x: 0, y: 300, z: 0, heading: 0, speed: 42 });
  flySeconds(plane, { throttle: 0.62, pitch: 0, bank: 0 }, 10);
  assert.ok(Math.abs(plane.y - 300) < 12, `altitude drifted to ${plane.y}`);
  assert.ok(plane.speed > 35 && plane.speed < 55, `speed ${plane.speed}`);
});

test('below stall speed the plane sinks', () => {
  const plane = createPlane({ x: 0, y: 300, z: 0, heading: 0, speed: 12 });
  flySeconds(plane, { throttle: 0.2, pitch: 0.1, bank: 0 }, 3);
  assert.ok(plane.y < 290, `expected sink, altitude ${plane.y}`);
  assert.ok(plane.stalled, 'stall flag should be set');
});

test('full throttle accelerates, heavier cargo accelerates slower', () => {
  const light = createPlane({ x: 0, y: 300, z: 0, heading: 0, speed: 20 });
  const heavy = createPlane({ x: 0, y: 300, z: 0, heading: 0, speed: 20 });
  flySeconds(light, { throttle: 1, pitch: 0, bank: 0 }, 5, 120);
  flySeconds(heavy, { throttle: 1, pitch: 0, bank: 0 }, 5, 420);
  assert.ok(light.speed > heavy.speed + 3, `light ${light.speed} vs heavy ${heavy.speed}`);
  assert.ok(light.speed > 30, `light should accelerate, got ${light.speed}`);
});

test('bank turns the heading, faster at low speed', () => {
  const slow = createPlane({ x: 0, y: 300, z: 0, heading: 0, speed: 30 });
  const fast = createPlane({ x: 0, y: 300, z: 0, heading: 0, speed: 55 });
  flySeconds(slow, { throttle: 0.6, pitch: 0, bank: 0.5 }, 4);
  flySeconds(fast, { throttle: 0.6, pitch: 0, bank: 0.5 }, 4);
  assert.ok(slow.heading > fast.heading + 0.05, `slow turn ${slow.heading} vs fast ${fast.heading}`);
  assert.ok(slow.heading > 0.3, `slow should turn, got ${slow.heading}`);
});

test('fuel burns with throttle and empty tank kills thrust', () => {
  const plane = createPlane({ x: 0, y: 300, z: 0, heading: 0, speed: 40 });
  plane.fuel = 1.0;
  flySeconds(plane, { throttle: 1, pitch: 0, bank: 0 }, 10);
  assert.ok(plane.fuel < 1.0 && plane.fuel > 0.5, `fuel after full throttle: ${plane.fuel}`);
  plane.fuel = 0;
  const speedBefore = plane.speed;
  flySeconds(plane, { throttle: 1, pitch: 0, bank: 0 }, 3);
  assert.ok(plane.speed < speedBefore, 'no thrust without fuel');
});

test('pitch up climbs, pitch down descends', () => {
  const up = createPlane({ x: 0, y: 300, z: 0, heading: 0, speed: 45 });
  const down = createPlane({ x: 0, y: 300, z: 0, heading: 0, speed: 45 });
  flySeconds(up, { throttle: 0.65, pitch: 0.25, bank: 0 }, 5);
  flySeconds(down, { throttle: 0.65, pitch: -0.25, bank: 0 }, 5);
  assert.ok(up.y > 305, `climb failed: ${up.y}`);
  assert.ok(down.y < 295, `descent failed: ${down.y}`);
});

test('stall speed rises with cargo mass', () => {
  assert.ok(STALL_BASE(420) > STALL_BASE(120) + 2, 'heavy cargo must raise stall speed');
  assert.ok(STALL_BASE(0) < STALL_BASE(120), 'empty must stall lower than loaded');
});

test('touchdown classification by vertical speed and alignment', () => {
  const runway = { heading: 0 };
  assert.equal(classifyTouchdown({ vy: -1.2, bank: 0.05, headingError: 0.05, speed: 26, onRunway: true }, runway), 'soft');
  assert.equal(classifyTouchdown({ vy: -3.0, bank: 0.08, headingError: 0.1, speed: 28, onRunway: true }, runway), 'firm');
  assert.equal(classifyTouchdown({ vy: -5.0, bank: 0.1, headingError: 0.1, speed: 30, onRunway: true }, runway), 'hard');
  assert.equal(classifyTouchdown({ vy: -7.0, bank: 0.1, headingError: 0.1, speed: 30, onRunway: true }, runway), 'crash');
  assert.equal(classifyTouchdown({ vy: -1.0, bank: 0.5, headingError: 0.05, speed: 26, onRunway: true }, runway), 'crash');
  assert.equal(classifyTouchdown({ vy: -1.0, bank: 0.05, headingError: 0.6, speed: 26, onRunway: true }, runway), 'crash');
  assert.equal(classifyTouchdown({ vy: -1.0, bank: 0.05, headingError: 0.05, speed: 26, onRunway: false }, runway), 'crash');
});

test('ground contact on runway at landing speed produces a touchdown event', () => {
  const plane = createPlane({ x: 0, y: 101.2, z: 0, heading: 0, speed: 26 });
  plane.vy = -1.5;
  const events = stepPlane(plane, { throttle: 0.15, pitch: -0.02, bank: 0 }, 1 / 60, 120, flat, { onRunway: true, runwayHeading: 0 });
  assert.ok(events.some((e) => e.type === 'touchdown'), `events: ${JSON.stringify(events)}`);
  assert.ok(plane.onGround, 'plane should be on ground after touchdown');
});

test('terrain strike away from a runway is a crash', () => {
  const plane = createPlane({ x: 0, y: 101.2, z: 0, heading: 0, speed: 30 });
  plane.vy = -3;
  const events = stepPlane(plane, { throttle: 0.5, pitch: 0, bank: 0 }, 1 / 60, 0, flat, { onRunway: false, runwayHeading: 0 });
  assert.ok(events.some((e) => e.type === 'crash'), `events: ${JSON.stringify(events)}`);
});
