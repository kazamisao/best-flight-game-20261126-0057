// Cargo types: what the plane carries changes how it flies and what a
// delivery is worth. Pure logic, no DOM.
export const CARGO_TYPES = {
  medicine: { id: 'medicine', label: 'Obat', kg: 120, fragility: 1.0, color: '#e8f4f8' },
  heavy: { id: 'heavy', label: 'Muatan Berat', kg: 420, fragility: 0.8, color: '#d8b25a' },
  fragile: { id: 'fragile', label: 'Barang Rapuh', kg: 200, fragility: 2.2, color: '#e07856' },
};

/**
 * Value left after a landing. `damagePercent` is 0..100 of the cargo hurt
 * by the touchdown. Fragile goods lose value more than twice as fast.
 */
export function cargoValueAfterLanding(cargoType, baseValue, damagePercent) {
  const kept = Math.max(0, 1 - (damagePercent / 100) * cargoType.fragility);
  return Math.round(baseValue * kept);
}

/** Damage a landing quality inflicts on the cargo, in percent. */
export function landingCargoDamage(quality) {
  if (quality === 'soft') return 0;
  if (quality === 'firm') return 8;
  if (quality === 'hard') return 35;
  return 100;
}
