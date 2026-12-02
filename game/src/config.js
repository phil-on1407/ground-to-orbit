// Core constants, scoring rules, physics parameters, and wave progression for Ground to Orbit.

export const FIXED_DT = 1 / 60;
export const MAX_FRAME_DT = 0.05;

export const WORLD = {
  arenaHalfWidth: 7.4,
  groundY: 0,
  cameraLeadY: 3.1,
  cameraDamping: 5.4,
  spawnHeightAboveTop: 9.8,
  catcherHoverOffset: 3.15,
  catcherMaxSpeed: 13.5,
  catcherAccel: 75,
  autoReleaseSeconds: 2.8,
  settleConfirmSeconds: 0.24,
  missBelowOffset: 3.4,
  maxActiveTowerBodies: 14,
  metersPerWorldUnit: 22,
};

export const PHYSICS = {
  gravity: -16.8,
  velocityIterations: 16,
  positionCorrectionRatio: 0.42,
  positionSlop: 0.008,
  linearDamping: 0.992,
  angularDamping: 0.93,
  maxLinearSpeed: 22,
  maxAngularSpeed: 6.5,
  sleepLinearSpeed: 0.045,
  sleepAngularSpeed: 0.04,
};

export const STABILITY = {
  initial: 100,
  warningBelow: 62,
  criticalBelow: 26,
  criticalGraceSeconds: 1.5,
  maxSafeTiltDeg: 25,
  collapseTiltDeg: 38,
  collapseSlowMoScale: 0.34,
  collapseDuration: 1.85,
  perfectRepair: 6,
  cementRepair: 20,
  beamStabilize: 13,
};

export const SCORING = {
  startingLives: 3,
  maxLives: 3,
  perfectThreshold: 0.14,
  greatThreshold: 0.36,
  perfectPoints: 300,
  greatPoints: 150,
  shakyPoints: 65,
  quickDropWindow: 1.05,
  quickDropBonus: 90,
  maxCombo: 10,
  landmarkBonus: 500,
  waveClearBonus: 400,
  storageKey: 'ground-to-orbit-arcade-v1',
};

export const WAVES = [
  {
    wave: 1,
    name: 'CITY SITE',
    zone: 'Urban Ground',
    targetModules: 5,
    altitudeStart: 0,
    altitudeEnd: 480,
    fallSpeed: 3.9,
    windMax: 0.0,
    windPeriod: 9.0,
    autoRelease: 3.2,
    pool: ['brick_module', 'concrete_block', 'brick_window_floor', 'scaffold_floor'],
  },
  {
    wave: 2,
    name: 'SKYLINE',
    zone: 'Metro Towers',
    targetModules: 6,
    altitudeStart: 480,
    altitudeEnd: 1600,
    fallSpeed: 4.5,
    windMax: 0.65,
    windPeriod: 7.4,
    autoRelease: 2.95,
    pool: ['glass_office', 'mixed_floor', 'brick_window_floor', 'scaffold_floor', 'cement_bag'],
  },
  {
    wave: 3,
    name: 'HIGHLANDS',
    zone: 'Cloud Deck',
    targetModules: 6,
    altitudeStart: 1600,
    altitudeEnd: 9500,
    fallSpeed: 5.1,
    windMax: 1.25,
    windPeriod: 6.4,
    autoRelease: 2.75,
    pool: ['steel_truss', 'reinforced_frame', 'glass_office', 'mixed_floor', 'i_beam', 'cement_bag'],
  },
  {
    wave: 4,
    name: 'JET STREAM',
    zone: 'Troposphere',
    targetModules: 7,
    altitudeStart: 9500,
    altitudeEnd: 38000,
    fallSpeed: 5.7,
    windMax: 1.9,
    windPeriod: 5.5,
    autoRelease: 2.55,
    pool: ['reinforced_frame', 'steel_truss', 'utility_module', 'carbon_module', 'i_beam', 'cement_bag'],
  },
  {
    wave: 5,
    name: 'STRATOSPHERE',
    zone: 'Upper Sky',
    targetModules: 7,
    altitudeStart: 38000,
    altitudeEnd: 105000,
    fallSpeed: 6.2,
    windMax: 2.35,
    windPeriod: 4.8,
    autoRelease: 2.35,
    pool: ['carbon_module', 'utility_module', 'reinforced_frame', 'solar_module', 'i_beam', 'cement_bag'],
  },
  {
    wave: 6,
    name: 'KARMAN LINE',
    zone: 'Edge of Space',
    targetModules: 8,
    altitudeStart: 105000,
    altitudeEnd: 260000,
    fallSpeed: 6.7,
    windMax: 2.65,
    windPeriod: 4.3,
    autoRelease: 2.2,
    pool: ['orbital_habitat', 'carbon_module', 'solar_module', 'utility_module', 'i_beam'],
  },
  {
    wave: 7,
    name: 'LOW ORBIT',
    zone: 'ISS Orbital Band',
    targetModules: 10,
    altitudeStart: 260000,
    altitudeEnd: 420000,
    fallSpeed: 7.2,
    windMax: 2.95,
    windPeriod: 3.9,
    autoRelease: 2.05,
    pool: ['orbital_habitat', 'solar_module', 'carbon_module', 'utility_module', 'i_beam', 'cement_bag'],
  },
];

export function getWaveConfig(waveNumber) {
  const index = Math.max(0, Math.min(WAVES.length - 1, waveNumber - 1));
  const base = WAVES[index];
  if (waveNumber <= WAVES.length) return base;
  const extra = waveNumber - WAVES.length;
  return {
    ...base,
    wave: waveNumber,
    name: `ORBIT SECTOR ${extra + 1}`,
    fallSpeed: Math.min(9.2, base.fallSpeed + extra * 0.35),
    windMax: Math.min(3.8, base.windMax + extra * 0.2),
    autoRelease: Math.max(1.6, base.autoRelease - extra * 0.08),
  };
}
