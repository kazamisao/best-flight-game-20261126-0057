// The three delivery missions of Pos Punggung Awan, and how a delivery
// scores. Pure logic: no DOM, no three.js.
import { CARGO_TYPES, landingCargoDamage } from './cargo.js';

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
 * Wear a landing leaves on the airframe. Gear health gates the next
 * takeoff: below 40 the plane needs a repair stop at base.
 */
export function applyLandingDamage(state, quality) {
  if (quality === 'soft') return state;
  if (quality === 'firm') {
    state.gearHealth = Math.max(0, state.gearHealth - 5);
    state.cargoHealth = Math.max(0, state.cargoHealth - landingCargoDamage('firm'));
  } else if (quality === 'hard') {
    state.gearHealth = Math.max(0, state.gearHealth - 25);
    state.cargoHealth = Math.max(0, state.cargoHealth - landingCargoDamage('hard'));
  } else {
    state.gearHealth = 0;
    state.cargoHealth = 0;
  }
  return state;
}

/**
 * Score a completed delivery. `result` is { landing, timeSec, fuelLeft,
 * cargoHealth }. Returns { total, failed, breakdown }.
 */
export function scoreDelivery(mission, result) {
  const failed = mission.timeLimitSec !== null && result.timeSec > mission.timeLimitSec;
  if (failed || result.landing === 'crash') {
    return { total: 0, failed: true, breakdown: { cargo: 0, fuel: 0, time: 0 } };
  }
  const landingFactor = { soft: 1.0, firm: 0.85, hard: 0.6 }[result.landing] ?? 0;
  const cargo = Math.round(mission.baseValue * (result.cargoHealth / 100) * landingFactor);
  const fuel = Math.round(result.fuelLeft * 150);
  const time = mission.timeLimitSec !== null
    ? Math.round(Math.max(0, (mission.timeLimitSec - result.timeSec) / mission.timeLimitSec) * 150)
    : 0;
  return { total: cargo + fuel + time, failed: false, breakdown: { cargo, fuel, time } };
}
