// The mountain world as three.js meshes: coloured heightfield, amber-lit
// runway strips, pine forest, cream fog and a warm sky. Uses the global
// THREE. The heights come from mountain_terrain.js so the picture and the
// physics always agree.
import { terrainHeight, RUNWAYS, treePositions } from './mountain_terrain.js';

const ROCK = [0.68, 0.3, 0.2]; // red rock
const PINE_FLOOR = [0.2, 0.32, 0.18]; // dark pine forest floor
const SAND = [0.8, 0.68, 0.46]; // dry valley floor
const SNOW = [0.92, 0.88, 0.8];

function colorAt(h, slope) {
  if (h > 235) return SNOW;
  if (slope > 0.55) return ROCK;
  if (h > 150) return ROCK.map((c, i) => c * 0.7 + PINE_FLOOR[i] * 0.3);
  if (h > 110) return PINE_FLOOR;
  return SAND.map((c, i) => c * 0.6 + PINE_FLOOR[i] * 0.4);
}

export function buildTerrain(scene) {
  const SIZE = 2600, SEG = 180;
  const geo = new THREE.PlaneGeometry(SIZE, SIZE, SEG, SEG);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const h = terrainHeight(x, z);
    pos.setY(i, h);
    const slope = Math.abs(terrainHeight(x + 8, z) - h) / 8 + Math.abs(terrainHeight(x, z + 8) - h) / 8;
    const c = colorAt(h, slope);
    colors[i * 3] = c[0]; colors[i * 3 + 1] = c[1]; colors[i * 3 + 2] = c[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  scene.add(mesh);
  return mesh;
}

function buildRunway(scene, r) {
  const group = new THREE.Group();
  const strip = new THREE.Mesh(
    new THREE.PlaneGeometry(r.length, r.width),
    new THREE.MeshLambertMaterial({ color: 0x3a3f46 }),
  );
  strip.rotation.x = -Math.PI / 2;
  strip.position.y = 0.15;
  group.add(strip);
  // Centre line dashes.
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xf2e3c6 });
  for (let d = -r.length / 2 + 12; d < r.length / 2 - 6; d += 18) {
    const dash = new THREE.Mesh(new THREE.PlaneGeometry(9, 0.9), dashMat);
    dash.rotation.x = -Math.PI / 2;
    dash.position.set(d, 0.2, 0);
    group.add(dash);
  }
  // Amber edge lights, both sides.
  const lightMat = new THREE.MeshBasicMaterial({ color: 0xffb347 });
  const bulbGeo = new THREE.SphereGeometry(0.55, 8, 8);
  for (let d = -r.length / 2 + 4; d <= r.length / 2 - 4; d += 12) {
    for (const s of [-1, 1]) {
      const bulb = new THREE.Mesh(bulbGeo, lightMat);
      bulb.position.set(d, 0.6, s * (r.width / 2 + 1.2));
      group.add(bulb);
    }
  }
  // Threshold bars at both ends.
  for (const e of [-1, 1]) {
    const bar = new THREE.Mesh(new THREE.PlaneGeometry(1.6, r.width - 2), dashMat);
    bar.rotation.x = -Math.PI / 2;
    bar.position.set(e * (r.length / 2 - 4), 0.2, 0);
    group.add(bar);
  }
  group.position.set(r.x, r.elevation, r.z);
  group.rotation.y = -r.heading;
  scene.add(group);
  return group;
}

export function buildRunways(scene) {
  return RUNWAYS.map((r) => buildRunway(scene, r));
}

export function buildTrees(scene) {
  const trees = treePositions(550);
  const trunkGeo = new THREE.CylinderGeometry(0.25, 0.4, 2.2, 6);
  const coneGeo = new THREE.ConeGeometry(2.2, 7, 7);
  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x4a3524 });
  const pineMat = new THREE.MeshLambertMaterial({ color: 0x24492c });
  const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, trees.length);
  const cones = new THREE.InstancedMesh(coneGeo, pineMat, trees.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  trees.forEach((t, i) => {
    const sc = t.s * 1.5; // pines read at a glance from the air
    m.compose(new THREE.Vector3(t.x, t.h + 1, t.z), q, new THREE.Vector3(sc, sc, sc));
    trunks.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(t.x, t.h + 4.5 * sc, t.z), q, new THREE.Vector3(sc, sc, sc));
    cones.setMatrixAt(i, m);
  });
  scene.add(trunks);
  scene.add(cones);
  return { trunks, cones };
}

export function buildBaseProps(scene) {
  // A small hangar and stacked crates at the home strip.
  const group = new THREE.Group();
  const hangar = new THREE.Mesh(
    new THREE.BoxGeometry(16, 7, 12),
    new THREE.MeshLambertMaterial({ color: 0x8a6f4d }),
  );
  hangar.position.set(-26, 3.5, 22);
  group.add(hangar);
  const roof = new THREE.Mesh(
    new THREE.CylinderGeometry(6, 6, 16, 12, 1, false, 0, Math.PI),
    new THREE.MeshLambertMaterial({ color: 0x6b543a }),
  );
  roof.rotation.z = Math.PI / 2;
  roof.rotation.y = Math.PI / 2;
  roof.position.set(-26, 7, 22);
  group.add(roof);
  const crateMat = new THREE.MeshLambertMaterial({ color: 0xb98a3e });
  for (const [x, z, y] of [[14, 14, 0.8], [16.5, 13, 0.8], [15, 15.5, 2.4]]) {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.6, 2.4), crateMat);
    crate.position.set(x, y, z);
    group.add(crate);
  }
  const base = RUNWAYS[0];
  group.position.set(base.x, base.elevation, base.z);
  scene.add(group);
  return group;
}

export function buildSky(scene) {
  scene.background = new THREE.Color(0xbfd3dd);
  scene.fog = new THREE.Fog(0xf2e3c6, 350, 2100);
  const hemi = new THREE.HemisphereLight(0xcfe4ef, 0x8a6f4d, 0.95);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffe0b3, 1.5);
  sun.position.set(400, 700, 200);
  scene.add(sun);
  // A low warm sun disc so the sky has a direction.
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(60, 24),
    new THREE.MeshBasicMaterial({ color: 0xffd9a0, fog: false }),
  );
  disc.position.set(900, 320, -1200);
  disc.lookAt(0, 120, 0);
  scene.add(disc);
}
