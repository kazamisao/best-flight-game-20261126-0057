// Shared tuning constants for Pos Punggung Awan.
// Units: metres, seconds, kilograms. One file, one job: numbers only.
export const PHYSICS = {
  THRUST_MAX: 9.0, // m/s^2 of acceleration at full throttle, empty
  DRAG: 0.0032, // quadratic drag coefficient
  MASS_PER_KG: 1 / 600, // each cargo kg adds this to the mass factor
  CLIMB_PITCH_MAX: 0.45, // radians of pitch at full stick
  BANK_MAX: 0.9, // radians of bank at full stick
  PITCH_RATE: 1.4, // rad/s toward the commanded pitch
  BANK_RATE: 1.8, // rad/s toward the commanded bank
  STALL_SINK: 14, // m/s of sink when fully stalled
  GEAR_HEIGHT: 1.2, // metres from terrain to the fuselage on the ground
  TAKEOFF_SPEED: 24, // m/s needed to lift off (empty)
  FUEL_BURN_BASE: 0.0012, // fraction of tank per second at idle
  FUEL_BURN_THROTTLE: 0.0028, // extra fraction per second at full throttle
  GRAVITY: 9.81,
};

export const TOUCHDOWN = {
  SOFT_VY: 2.0, // |vertical speed| m/s at or below this is a soft landing
  FIRM_VY: 4.0,
  HARD_VY: 6.0,
  MAX_BANK: 0.2, // radians; more bank than this on contact is a crash
  MAX_HEADING_ERROR: 0.2, // radians off the runway heading
  // No fixed minimum touchdown speed: the live floor is the stall speed
  // for the loaded cargo (STALL_BASE in flight_model.js), so a heavy load
  // can never legally touch down slower than its own wing can carry it.
  MAX_SPEED: 38, // m/s; faster than this overshoots the strip
};

export const WORLD = {
  SIZE: 2600, // playable area is roughly this wide (metres)
  FOG_COLOR: 0xf2e3c6,
  SKY_TOP: 0x8fb4c7,
  SKY_BOTTOM: 0xf2e3c6,
  RUNWAY_LIGHT: 0xffb347,
};
