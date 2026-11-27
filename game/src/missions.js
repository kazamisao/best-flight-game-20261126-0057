// The three delivery missions of Pos Punggung Awan, and how a delivery
// scores. Pure logic: no DOM, no three.js.
import { CARGO_TYPES, landingCargoDamage } from './cargo.js';
import { STALL_BASE } from './flight_model.js';
import { TOUCHDOWN } from './config.js';

export const MISSIONS = [
  {
    id: 'medicine',
    title: 'Obat ke Puncak Kabut',
    brief: 'Antar obat ke landasan Kabut sebelum waktu habis. Muatan ringan, jam yang menekan.',
    cargo: CARGO_TYPES.medicine,
    cargoKg: CARGO_TYPES.medicine.kg,
    targetRunway: 'kabut',
    timeLimitSec: 240,
    baseValue: 1000,
    maxTouchdownVy: 3.5,
  },
  {
    id: 'heavy',
    title: 'Muatan Berat ke Lembah Pinus',
    brief: 'Peti mesin 420 kg ke landasan Pinus. Pesawat menanjak berat — hemat kecepatan, jangan stall.',
    cargo: CARGO_TYPES.heavy,
    cargoKg: CARGO_TYPES.heavy.kg,
    targetRunway: 'pinus',
    timeLimitSec: null,
    baseValue: 1400,
    maxTouchdownVy: 3.0,
  },
  {
    id: 'fragile',
    title: 'Barang Rapuh ke Tebing Amber',
    brief: 'Kaca dan instrumen ke landasan Amber. Sentuhan harus lembut: turun lebih dari 2,5 m/s merusak muatan.',
    cargo: CARGO_TYPES.fragile,
    cargoKg: CARGO_TYPES.fragile.kg,
    targetRunway: 'amber',
    timeLimitSec: null,
    baseValue: 1200,
    maxTouchdownVy: 2.5,
  },
];

export function missionById(id) {
  return MISSIONS.find((m) => m.id === id) ?? null;
}

/**
 * The landing numbers the player is shown for a mission — and the same
 * numbers classifyTouchdown judges by. Minimum touchdown speed clears
 * the stall speed for the load with a 3 m/s margin; maximum sink rate
 * is the mission's own maxTouchdownVy. Menu cards and the HUD print
 * these, so the player never has to guess a safe approach.
 */
export function approachLimits(mission) {
  const stall = STALL_BASE(mission.cargoKg);
  return {
    minSpeed: Math.ceil(stall + 3),
    maxSpeed: TOUCHDOWN.MAX_SPEED,
    maxVy: mission.maxTouchdownVy,
    stallSpeed: Math.round(stall * 10) / 10,
  };
}

/**
 * Wear a landing leaves on the airframe. Gear health gates the next
 * takeoff: below 40 the plane cannot lift off until repaired (a repair
 * stop at any strip; automatic at base). Cargo damage scales with the
 * load's fragility — a firm touchdown hurts fragile goods more than
 * twice as much as a sturdy one.
 */
export function applyLandingDamage(state, quality, cargoType = CARGO_TYPES.medicine) {
  if (quality === 'soft') return state;
  const damage = (q) => Math.round(landingCargoDamage(q) * cargoType.fragility);
  if (quality === 'firm') {
    state.gearHealth = Math.max(0, state.gearHealth - 5);
    state.cargoHealth = Math.max(0, state.cargoHealth - damage('firm'));
  } else if (quality === 'hard') {
    state.gearHealth = Math.max(0, state.gearHealth - 25);
    state.cargoHealth = Math.max(0, state.cargoHealth - damage('hard'));
  } else {
    state.gearHealth = 0;
    state.cargoHealth = 0;
  }
  return state;
}

/**
 * Score a completed delivery. `result` is { landing, timeSec, fuelLeft,
 * cargoHealth, gapBonus? }. Returns { total, failed, breakdown }.
 */
export function scoreDelivery(mission, result) {
  const failed = mission.timeLimitSec !== null && result.timeSec > mission.timeLimitSec;
  if (failed || result.landing === 'crash') {
    return { total: 0, failed: true, breakdown: { cargo: 0, fuel: 0, time: 0, gap: 0 } };
  }
  const landingFactor = { soft: 1.0, firm: 0.85, hard: 0.6 }[result.landing] ?? 0;
  const cargo = Math.round(mission.baseValue * (result.cargoHealth / 100) * landingFactor);
  const fuel = Math.round(result.fuelLeft * 150);
  const time = mission.timeLimitSec !== null
    ? Math.round(Math.max(0, (mission.timeLimitSec - result.timeSec) / mission.timeLimitSec) * 150)
    : 0;
  const gap = result.gapBonus ?? 0;
  return { total: cargo + fuel + time + gap, failed: false, breakdown: { cargo, fuel, time, gap } };
}
