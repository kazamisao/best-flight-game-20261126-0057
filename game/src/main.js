// Pos Punggung Awan — game loop, input, states and wiring. The plane flies
// between three short mountain airstrips; the landing itself is the game.
import { createPlane, stepPlane, angleDiff } from './flight_model.js';
import { terrainHeight, runwayAt, runwayById, RUNWAYS, GAP, gapCrossed } from './mountain_terrain.js';
import { MISSIONS, missionById, scoreDelivery, applyLandingDamage, approachLimits } from './missions.js';
import { CARGO_TYPES } from './cargo.js';
import { buildAircraft, setCargoColor } from './aircraft.js';
import { buildTerrain, buildRunways, buildTrees, buildBaseProps, buildSky } from './terrain_mesh.js';
import { createCameraRig, updateChaseCamera, updateOrbitCamera, cycleCameraMode, CAMERA_MODES } from './camera.js';
import { initHud, updateHud, showMenu, hideMenu, buildMissionCards, showPanel, hidePanel } from './hud.js';
import { ensureAudio, updateAudio, playThump, playChime, playStallWarning } from './audio.js';
import { applyShot } from './shots.js';
import { PHYSICS } from './config.js';

const params = new URLSearchParams(location.search);
const SHOT = params.get('shot');

// --- renderer / scene ------------------------------------------------------
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('scene'), antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, innerWidth / innerHeight, 0.5, 4000);
const rig = createCameraRig(camera);
buildSky(scene);
buildTerrain(scene);
buildRunways(scene);
buildTrees(scene);
buildBaseProps(scene);

// Target beacon: a tall amber pillar over the destination strip.
const beacon = new THREE.Mesh(
  new THREE.CylinderGeometry(1.2, 1.2, 220, 8, 1, true),
  new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }),
);
beacon.visible = false;
scene.add(beacon);

// --- game state ------------------------------------------------------------
const BASE = runwayById('pangkalan');
let plane = createPlane({ x: BASE.x, y: BASE.elevation + PHYSICS.GEAR_HEIGHT, z: BASE.z, heading: BASE.heading, speed: 0, onGround: true });
let aircraft = buildAircraft();
scene.add(aircraft);
let state = 'menu'; // menu | flying | delivered | crashed | base | repair | timeout
let mission = null;
let elapsed = 0;
let frozen = false;
let paused = false;
let banner = '';
let bannerKind = '';
let bannerUntil = 0;
let shotCamera = null;
let orbitTime = 0;
let stallWarnedAt = 0;
let gearWarnedAt = 0;
let gapAwarded = false;
let prevPos = null;
let lastDelivery = null;

const keys = {};
let throttle = 0;

function setBanner(text, kind = '', seconds = 3) {
  banner = text;
  bannerKind = kind;
  bannerUntil = performance.now() / 1000 + seconds;
}

function spawnAtBase() {
  // Start at the threshold, not the strip centre: the whole strip is the
  // takeoff roll, and a heavy load needs nearly all of it (about 124 m).
  const dx = Math.cos(BASE.heading), dz = Math.sin(BASE.heading);
  const sx = BASE.x - dx * (BASE.length / 2 - 4);
  const sz = BASE.z - dz * (BASE.length / 2 - 4);
  plane = createPlane({
    x: sx, y: BASE.elevation + PHYSICS.GEAR_HEIGHT, z: sz,
    heading: BASE.heading, speed: 0, onGround: true,
  });
  plane.fuel = 1;
  throttle = 0;
  elapsed = 0;
  gapAwarded = false;
  prevPos = null;
  scene.remove(aircraft);
  aircraft = buildAircraft(mission ? mission.cargo.color : '#d8b25a');
  scene.add(aircraft);
}

function startMission(id) {
  mission = missionById(id);
  if (!mission) return;
  spawnAtBase();
  const target = runwayById(mission.targetRunway);
  beacon.position.set(target.x, target.elevation + 110, target.z);
  beacon.visible = true;
  state = 'flying';
  hideMenu();
  hidePanel();
  setBanner(`${mission.title} — tujuan: ${target.name}`, 'info', 4);
  ensureAudio();
}

function startFreeFlight(cargoId = null) {
  mission = null;
  spawnAtBase();
  if (cargoId) setCargoColor(aircraft, CARGO_TYPES[cargoId]?.color ?? '#d8b25a');
  beacon.visible = false;
  state = 'flying';
  hideMenu();
  hidePanel();
  setBanner('Terbang bebas — latih pendekatan ke tiga landasan (C: kamera, P: jeda)', 'info', 4);
  ensureAudio();
}

function goMenu() {
  mission = null;
  state = 'menu';
  beacon.visible = false;
  spawnAtBase();
  showMenu();
  hidePanel();
}

function nextMission() {
  const idx = mission ? MISSIONS.findIndex((m) => m.id === mission.id) : -1;
  startMission(MISSIONS[(idx + 1) % MISSIONS.length].id);
}

function crashPanel(cause) {
  state = 'crashed';
  playThump(true);
  showPanel('PESAWAT JATUH', `<p>${cause}</p><p>Roda, muatan dan pesawat butuh perbaikan di pangkalan.</p>`, [
    { label: 'Coba Lagi (R)', onClick: () => (mission ? startMission(mission.id) : startFreeFlight()) },
    { label: 'Menu Utama (M)', onClick: goMenu },
  ]);
}

function deliverAt(runway, result) {
  const score = scoreDelivery(mission, result);
  lastDelivery = { runway, result, score };
  state = 'delivered';
  playChime();
  const b = score.breakdown;
  showPanel(`TERKIRIM — ${runway.name}`, `
    <p>Pendaratan <b>${result.landing === 'soft' ? 'LEMBUT' : result.landing === 'firm' ? 'FIRM' : 'KERAS'}</b> ·
    Waktu ${Math.round(result.timeSec)} dtk · Bahan bakar tersisa ${Math.round(result.fuelLeft * 100)}% ·
    Kondisi roda ${Math.round(plane.gearHealth)}%</p>
    <p>Nilai muatan $${b.cargo.toLocaleString('en-US')} + bonus bahan bakar $${b.fuel}
    ${b.time ? ` + bonus waktu $${b.time}` : ''}${b.gap ? ` + bonus celah $${b.gap}` : ''} = <b>$${score.total.toLocaleString('en-US')}</b></p>`, [
    { label: 'Misi Berikutnya', onClick: nextMission },
    { label: 'Terbang Bebas', onClick: () => startFreeFlight() },
    { label: 'Menu Utama', onClick: goMenu },
  ]);
}

function repairPanel() {
  state = 'repair';
  showPanel('PERBAIKAN RODA', `<p>Roda rusak (${Math.round(plane.gearHealth)}%) — di bawah 40% pesawat tidak boleh lepas landas.</p>
    <p>Perhentian perbaikan di strip ini memulihkan roda ke 100%. Bahan bakar hanya diisi ulang di pangkalan.</p>`, [
    { label: 'Perbaiki Roda', onClick: () => { plane.gearHealth = 100; state = 'flying'; hidePanel(); } },
    { label: 'Menu Utama', onClick: goMenu },
  ]);
}

function basePanel() {
  state = 'base';
  plane.fuel = 1;
  plane.gearHealth = 100;
  showPanel('PANGKALAN AWAN', `<p>Isi ulang bahan bakar selesai. Roda diperbaiki, pesawat siap lagi.</p>
    <p>Bahan bakar 100% · Roda 100% · Muatan ${Math.round(plane.cargoHealth)}%</p>`, [
    { label: 'Lanjut Terbang', onClick: () => { state = 'flying'; hidePanel(); } },
    { label: 'Menu Utama', onClick: goMenu },
  ]);
}

function handleTouchdown(ev, runway) {
  applyLandingDamage(plane, ev.quality, mission ? mission.cargo : CARGO_TYPES.medicine);
  playThump(ev.quality === 'hard');
  if (!mission) {
    if (runway.id === 'pangkalan') basePanel();
    else if (plane.gearHealth < 40) repairPanel();
    else setBanner(`Mendarat di ${runway.name}.`, 'info', 3);
    return;
  }
  if (runway.id === mission.targetRunway) {
    const result = {
      landing: ev.quality,
      timeSec: elapsed,
      fuelLeft: plane.fuel,
      cargoHealth: plane.cargoHealth,
      gapBonus: gapAwarded ? GAP.bonus : 0,
    };
    // A fragile load is ruined by a hard touchdown even if the plane survives.
    if (mission.id === 'fragile' && ev.quality === 'hard') result.cargoHealth = 0;
    deliverAt(runway, result);
  } else if (runway.id === 'pangkalan') {
    basePanel();
  } else if (plane.gearHealth < 40) {
    repairPanel();
  } else {
    setBanner(`Mendarat di ${runway.name} — bukan tujuan (${runwayById(mission.targetRunway).name}). Lepas landas lagi!`, 'warn', 4);
  }
}

function crashCause(ev) {
  if (ev.vy !== undefined && Math.abs(ev.vy) > 6) return `Terlalu keras: turun ${Math.abs(ev.vy).toFixed(1)} m/s. Kurangi throttle dan ratakan pendekatan.`;
  return 'Pesawat menabrak medan di luar landasan.';
}

// --- input -----------------------------------------------------------------
addEventListener('keydown', (e) => {
  if (e.repeat) return;
  keys[e.code] = true;
  ensureAudio();
  if (e.code === 'KeyP' && state === 'flying') paused = !paused;
  if (e.code === 'KeyC' && state === 'flying') {
    setBanner(`Kamera: ${cycleCameraMode(rig)}`, 'info', 2);
  }
  if (e.code === 'KeyR' && (state === 'crashed' || state === 'delivered' || state === 'base' || state === 'repair' || state === 'timeout')) {
    if (state === 'crashed' || state === 'timeout') (mission ? startMission(mission.id) : startFreeFlight());
    else if (state === 'delivered') nextMission();
    else if (state === 'repair') { plane.gearHealth = 100; state = 'flying'; hidePanel(); }
    else { state = 'flying'; hidePanel(); }
  }
  if (e.code === 'KeyM') goMenu();
  if (state === 'menu') {
    if (e.code === 'Digit1') startMission('medicine');
    if (e.code === 'Digit2') startMission('heavy');
    if (e.code === 'Digit3') startMission('fragile');
    if (e.code === 'KeyF') startFreeFlight();
  }
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

// --- HUD snapshot ----------------------------------------------------------
function hudSnapshot() {
  const target = mission ? runwayById(mission.targetRunway) : null;
  let targetInfo = null;
  if (target) {
    const dx = target.x - plane.x, dz = target.z - plane.z;
    const dist = Math.hypot(dx, dz);
    const bearing = Math.atan2(dz, dx);
    let rel = (bearing - plane.heading) * 180 / Math.PI;
    rel = ((rel + 540) % 360) - 180;
    targetInfo = { name: target.name, distance: dist, bearingDeg: rel };
  }
  return {
    altitude: Math.max(0, plane.y - terrainHeight(plane.x, plane.z)),
    speed: plane.speed * 3.6,
    headingDeg: ((plane.heading * 180 / Math.PI) % 360 + 360) % 360,
    fuel: plane.fuel,
    gearHealth: plane.gearHealth,
    cargoValue: mission ? Math.round(mission.baseValue * (plane.cargoHealth / 100)) : 0,
    cargoHealth: plane.cargoHealth,
    approach: mission ? approachLimits(mission) : null,
    mission,
    elapsed,
    target: targetInfo,
    stalled: plane.stalled && !plane.onGround,
    banner: performance.now() / 1000 < bannerUntil ? banner : '',
    bannerKind,
  };
}

// --- main loop -------------------------------------------------------------
const clock = new THREE.Clock();
let frames = 0;

function frame() {
  requestAnimationFrame(frame);
  const dt = Math.min(clock.getDelta(), 1 / 30);
  const now = performance.now() / 1000;

  if (!frozen && !paused && state === 'flying') {
    // Throttle: W / Shift up, S / Ctrl down; Space brakes on the ground.
    if (keys.KeyW || keys.ShiftLeft || keys.ShiftRight) throttle = Math.min(1, throttle + dt * 0.7);
    if (keys.KeyS || keys.ControlLeft || keys.ControlRight) throttle = Math.max(0, throttle - dt * 0.7);
    if (keys.Space && plane.onGround) throttle = 0;
    // ArrowUp pulls the nose up, ArrowDown pushes it down; Left/Right bank.
    const pitchIn = (keys.ArrowUp ? 1 : 0) + (keys.ArrowDown ? -1 : 0);
    const bankIn = (keys.ArrowRight ? 1 : 0) + (keys.ArrowLeft ? -1 : 0);
    const input = { throttle, pitch: pitchIn, bank: bankIn };
    const strip = runwayAt(plane.x, plane.z);
    const prev = prevPos ?? { x: plane.x, y: plane.y, z: plane.z };
    const events = stepPlane(plane, input, dt, mission ? mission.cargoKg : 0, terrainHeight, {
      onRunway: !!strip,
      runwayHeading: strip ? strip.heading : 0,
    }, { maxTouchdownVy: mission ? mission.maxTouchdownVy : null });
    if (!gapAwarded && !plane.onGround && gapCrossed(prev, plane)) {
      gapAwarded = true;
      setBanner(`CELAH GUNUNG DILEWATI! Bonus +$${GAP.bonus}.`, 'info', 3);
    }
    prevPos = { x: plane.x, y: plane.y, z: plane.z };
    elapsed += dt;
    for (const ev of events) {
      if (ev.type === 'stall' && now - stallWarnedAt > 2) {
        stallWarnedAt = now;
        playStallWarning();
        setBanner('STALL! Tambah throttle, turunkan hidung.', 'warn', 2);
      }
      if (ev.type === 'touchdown' && strip) handleTouchdown(ev, strip);
      if (ev.type === 'crash') crashPanel(crashCause(ev));
      if (ev.type === 'takeoff') setBanner('Lepas landas!', 'info', 2);
      if (ev.type === 'takeoff-blocked' && now - gearWarnedAt > 3) {
        gearWarnedAt = now;
        setBanner('RODA RUSAK — di bawah 40%, tidak boleh lepas landas. Mendaratlah untuk perbaikan.', 'warn', 3);
      }
    }
    if (mission && mission.timeLimitSec !== null && elapsed > mission.timeLimitSec && state === 'flying') {
      state = 'timeout';
      showPanel('WAKTU HABIS', `<p>Obat tidak sampai ke ${runwayById(mission.targetRunway).name} sebelum batas ${mission.timeLimitSec} detik.</p>`, [
        { label: 'Coba Lagi (R)', onClick: () => startMission(mission.id) },
        { label: 'Menu Utama (M)', onClick: goMenu },
      ]);
    }
    if (plane.fuel <= 0 && !plane.onGround && now >= bannerUntil) setBanner('BAHAN BAKAR HABIS — meluncur! Cari landasan.', 'warn', 4);
    updateAudio(throttle, plane.speed);
  } else if (!frozen && !paused && (state === 'base' || state === 'repair')) {
    // The mission clock keeps running during a base or repair stop: a
    // timed delivery does not pause while the plane is being serviced.
    elapsed += dt;
  }

  // Sync the mesh to the model.
  aircraft.position.set(plane.x, plane.y, plane.z);
  const qy = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -plane.heading);
  const qz = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), plane.pitch);
  const qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -plane.bank);
  aircraft.quaternion.copy(qy).multiply(qz).multiply(qx);
  aircraft.userData.prop.rotation.x += dt * (4 + throttle * 30);

  // Camera.
  if (shotCamera) {
    camera.position.set(shotCamera.pos.x, shotCamera.pos.y, shotCamera.pos.z);
    camera.up.set(0, 1, 0);
    camera.lookAt(shotCamera.look.x, shotCamera.look.y, shotCamera.look.z);
  } else if (state === 'menu') {
    if (!frozen) orbitTime += dt;
    updateOrbitCamera(rig, { x: BASE.x, y: BASE.elevation, z: BASE.z }, 58, 30, orbitTime);
  } else {
    updateChaseCamera(rig, plane, dt, frozen);
  }

  updateHud(hudSnapshot());
  renderer.render(scene, camera);
  frames += 1;
  if (frames === 3) window.__shotReady = true;
}

// --- boot ------------------------------------------------------------------
initHud();
buildMissionCards(startMission, () => startFreeFlight());
showMenu();

const game = {
  get plane() { return plane; },
  get elapsed() { return elapsed; },
  set elapsed(v) { elapsed = v; },
  startMission,
  startFreeFlight: (cargoId) => startFreeFlight(cargoId),
  deliverAt: (runway, result) => deliverAt(runway, result),
  setCameraMode: (mode) => { rig.mode = CAMERA_MODES.indexOf(mode); },
  setShotCamera: (pos, look) => { shotCamera = { pos, look }; },
  setOrbitTime: (t) => { orbitTime = t; },
  freeze: () => { frozen = true; },
};
// Debug hook for the screenshot driver (harmless in play): positions only.
window.__pospunggung = {
  get plane() { return { x: plane.x, y: plane.y, z: plane.z, heading: plane.heading, pitch: plane.pitch, bank: plane.bank, speed: plane.speed }; },
  get camera() { return camera.position.toArray(); },
  get rigPos() { return rig.pos.toArray(); },
  get state() { return state; },
  get aircraftVisible() { return aircraft.visible; },
};
if (SHOT) {
  if (!applyShot(SHOT, game)) showMenu();
}
frame();
