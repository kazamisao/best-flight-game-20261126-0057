// The mountain ridge world: a seeded heightfield with four flat ridge-top
// airstrips. Pure logic (no three.js) so tests can prove the strips are
// flat and the trees stay off them. The same numbers build the meshes in
// terrain_mesh.js.
export const RUNWAYS = [
  { id: 'pangkalan', name: 'Pangkalan Awan', x: 0, z: 0, heading: 0, length: 140, width: 15, elevation: 170 },
  { id: 'kabut', name: 'Puncak Kabut', x: -720, z: -820, heading: 0.6, length: 140, width: 14, elevation: 230 },
  { id: 'pinus', name: 'Lembah Pinus', x: 680, z: -520, heading: -0.9, length: 140, width: 14, elevation: 200 },
  { id: 'amber', name: 'Tebing Amber', x: 180, z: 780, heading: 1.8, length: 140, width: 14, elevation: 250 },
];

export function runwayById(id) {
  return RUNWAYS.find((r) => r.id === id) ?? null;
}

// --- deterministic noise -------------------------------------------------
function hash2(ix, iz) {
  let h = (ix * 374761393 + iz * 668265263) | 0;
  h = (h ^ (h >> 13)) | 0;
  h = Math.imul(h, 1274126177);
  h = (h ^ (h >> 16)) >>> 0;
  return h / 4294967295;
}

function smooth(t) { return t * t * (3 - 2 * t); }

function valueNoise(x, z) {
  const ix = Math.floor(x), iz = Math.floor(z);
  const fx = x - ix, fz = z - iz;
  const a = hash2(ix, iz), b = hash2(ix + 1, iz);
  const c = hash2(ix, iz + 1), d = hash2(ix + 1, iz + 1);
  const u = smooth(fx), v = smooth(fz);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x, z) {
  return valueNoise(x, z) * 0.55 + valueNoise(x * 2.13 + 7.7, z * 2.13 + 3.1) * 0.3
    + valueNoise(x * 4.31 + 13.7, z * 4.31 + 9.4) * 0.15;
}

// A few tall scenery peaks far from any strip. The first two stand close
// together in the north-west and form the gap-flyby corridor: a real
// saddle between them that the plane can thread for a bonus (see GAP).
const PEAKS = [
  { x: -620, z: -420, h: 185, r: 150 },
  { x: -380, z: -120, h: 185, r: 150 },
  { x: 560, z: 480, h: 165, r: 240 },
  { x: -180, z: 620, h: 140, r: 200 },
  { x: 900, z: 300, h: 155, r: 260 },
  { x: -950, z: 420, h: 145, r: 230 },
  { x: 1050, z: -350, h: 150, r: 220 },
];

/**
 * The gap corridor: the saddle between the two north-west peaks. The
 * gate line runs through the saddle centre (cx, cz) along (dx, dz);
 * flying across it inside the half-width and below the ceiling — above
 * the saddle floor, below the summits — counts as threading the gap.
 * `ceilingY` sits below both summits (base + 185), so "through" really
 * means between the peaks, not over them.
 */
export const GAP = {
  cx: -500, cz: -270,
  dx: -0.78125, dz: 0.625, // flight direction through the corridor
  halfWidth: 60,
  ceilingY: 240,
  bonus: 150,
};

/**
 * True when the segment prev -> curr crosses the gap gate inside the
 * corridor: across the gate line, within the half-width, above the
 * saddle floor and below the peaks. Pure geometry; call once per frame
 * with the plane's previous and current positions.
 */
export function gapCrossed(prev, curr) {
  const ax = prev.x - GAP.cx, az = prev.z - GAP.cz;
  const bx = curr.x - GAP.cx, bz = curr.z - GAP.cz;
  const aAlong = ax * GAP.dx + az * GAP.dz;
  const bAlong = bx * GAP.dx + bz * GAP.dz;
  if (!(aAlong < 0 && bAlong >= 0)) return false;
  const t = -aAlong / (bAlong - aAlong);
  const cx = prev.x + (curr.x - prev.x) * t;
  const cz = prev.z + (curr.z - prev.z) * t;
  const cy = prev.y + (curr.y - prev.y) * t;
  // Lateral offset from the corridor centreline (axis toward the peaks).
  const across = (cx - GAP.cx) * GAP.dz - (cz - GAP.cz) * GAP.dx;
  if (Math.abs(across) > GAP.halfWidth) return false;
  if (cy >= GAP.ceilingY) return false;
  if (cy <= terrainHeight(cx, cz) + 8) return false;
  return true;
}

function rawHeight(x, z) {
  let h = 45 + 55 * fbm(x / 420, z / 420) + 35 * (1 - Math.abs(2 * fbm(x / 900 + 4, z / 900 + 9) - 1));
  for (const p of PEAKS) {
    const d2 = ((x - p.x) ** 2 + (z - p.z) ** 2) / (p.r * p.r);
    if (d2 < 1) h += p.h * (1 - d2) * (1 - d2);
  }
  return h;
}

function stripWeight(x, z, r) {
  const dx = x - r.x, dz = z - r.z;
  const along = dx * Math.cos(r.heading) + dz * Math.sin(r.heading);
  const across = -dx * Math.sin(r.heading) + dz * Math.cos(r.heading);
  const a = Math.abs(along), c = Math.abs(across);
  const halfL = r.length / 2, halfW = r.width / 2;
  if (a > halfL + 70 || c > halfW + 45) return 0;
  const wa = a <= halfL ? 1 : 1 - (a - halfL) / 70;
  const wc = c <= halfW ? 1 : 1 - (c - halfW) / 45;
  return smooth(Math.min(wa, wc));
}

/** Terrain height in metres at (x, z). Deterministic for any input. */
export function terrainHeight(x, z) {
  let h = rawHeight(x, z);
  for (const r of RUNWAYS) {
    const w = stripWeight(x, z, r);
    if (w > 0) h = h * (1 - w) + r.elevation * w;
  }
  return h;
}

/** True when (x, z) lies on the strip `runwayId` (plus an optional margin). */
export function isOnRunway(x, z, runwayId, margin = 0) {
  const r = runwayById(runwayId);
  if (!r) return false;
  const dx = x - r.x, dz = z - r.z;
  const along = dx * Math.cos(r.heading) + dz * Math.sin(r.heading);
  const across = -dx * Math.sin(r.heading) + dz * Math.cos(r.heading);
  return Math.abs(along) <= r.length / 2 + margin && Math.abs(across) <= r.width / 2 + margin;
}

/** True when (x, z) lies on any strip. */
export function runwayAt(x, z) {
  for (const r of RUNWAYS) {
    if (isOnRunway(x, z, r.id)) return r;
  }
  return null;
}

// --- trees ---------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Pine positions: deterministic, on low slopes below the ridge tops,
 * never on a strip. `count` is a budget; the returned list is shorter
 * when a spot is rejected.
 */
export function treePositions(count) {
  const rand = mulberry32(20261126);
  const trees = [];
  let tries = 0;
  while (trees.length < count && tries < count * 6) {
    tries += 1;
    const x = (rand() * 2 - 1) * 1150;
    const z = (rand() * 2 - 1) * 1150;
    const h = terrainHeight(x, z);
    if (h > 150) continue; // pines grow below the ridge tops
    if (RUNWAYS.some((r) => isOnRunway(x, z, r.id, 30))) continue;
    const slope = Math.abs(terrainHeight(x + 6, z) - h) + Math.abs(terrainHeight(x, z + 6) - h);
    if (slope > 5) continue;
    trees.push({ x, z, h, s: 0.7 + rand() * 0.9 });
  }
  return trees;
}
