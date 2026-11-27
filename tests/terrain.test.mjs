// Tests for the mountain terrain heightfield (pure logic, seeded + deterministic).
// Run: node --test tests/terrain.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { terrainHeight, RUNWAYS, isOnRunway, treePositions } from '../game/src/mountain_terrain.js';

test('heightfield is deterministic', () => {
  assert.equal(terrainHeight(123.4, -56.7), terrainHeight(123.4, -56.7));
  assert.equal(terrainHeight(0, 0), terrainHeight(0, 0));
});

test('runway strips are flat enough to land on', () => {
  for (const r of RUNWAYS) {
    const samples = [];
    for (let t = -0.45; t <= 0.45; t += 0.15) {
      for (let s = -0.4; s <= 0.4; s += 0.2) {
        const dx = Math.cos(r.heading) * t * r.length + Math.cos(r.heading + Math.PI / 2) * s * r.width;
        const dz = Math.sin(r.heading) * t * r.length + Math.sin(r.heading + Math.PI / 2) * s * r.width;
        samples.push(terrainHeight(r.x + dx, r.z + dz));
      }
    }
    const spread = Math.max(...samples) - Math.min(...samples);
    assert.ok(spread < 0.6, `runway ${r.id} not flat: spread ${spread.toFixed(2)} m`);
    assert.ok(Math.abs(samples[0] - r.elevation) < 1.0, `runway ${r.id} elevation mismatch`);
  }
});

test('runway centres sit on ridge tops above the nearby valley', () => {
  for (const r of RUNWAYS) {
    const off = terrainHeight(r.x + 260, r.z + 260);
    assert.ok(r.elevation > off + 15, `runway ${r.id} not a ridge top: ${r.elevation} vs ${off}`);
  }
});

test('isOnRunway recognises the strip and rejects the wild', () => {
  const r = RUNWAYS[0];
  assert.ok(isOnRunway(r.x, r.z, r.id), 'centre must be on the runway');
  assert.ok(!isOnRunway(r.x + 900, r.z + 900, r.id), 'far point must be off the runway');
});

test('trees never grow on a runway', () => {
  const trees = treePositions(400);
  assert.ok(trees.length > 100, `expected many trees, got ${trees.length}`);
  for (const t of trees) {
    for (const r of RUNWAYS) {
      assert.ok(!isOnRunway(t.x, t.z, r.id, 30), `tree on runway ${r.id}`);
    }
  }
});
