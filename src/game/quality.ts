export type QualityTierName = 'high' | 'medium' | 'low';

export type QualityTier = {
  name: QualityTierName;
  pixelRatioCap: number;
  /** Minimum milliseconds between draws. Zero follows the display refresh rate. */
  targetFrameInterval: number;
  fieldInstances: number;
  fieldParticles: number;
  overlayParticles: number;
  fireParticles: number;
  smokeParticles: number;
  finaleFragments: number;
  finaleDrops: number;
  finaleSnow: number;
  expensiveCssEffects: boolean;
};

export const QUALITY_TIERS: Record<QualityTierName, QualityTier> = {
  high: {
    name: 'high',
    pixelRatioCap: 1.5,
    targetFrameInterval: 0,
    fieldInstances: 72,
    fieldParticles: 220,
    overlayParticles: 190,
    fireParticles: 280,
    smokeParticles: 240,
    finaleFragments: 360,
    finaleDrops: 80,
    finaleSnow: 220,
    expensiveCssEffects: true,
  },
  medium: {
    name: 'medium',
    pixelRatioCap: 1.25,
    targetFrameInterval: 0,
    fieldInstances: 48,
    fieldParticles: 140,
    overlayParticles: 112,
    fireParticles: 120,
    smokeParticles: 120,
    finaleFragments: 220,
    finaleDrops: 44,
    finaleSnow: 120,
    expensiveCssEffects: true,
  },
  low: {
    name: 'low',
    pixelRatioCap: 1,
    targetFrameInterval: 1000 / 30,
    fieldInstances: 24,
    fieldParticles: 72,
    overlayParticles: 58,
    fireParticles: 64,
    smokeParticles: 48,
    finaleFragments: 104,
    finaleDrops: 24,
    finaleSnow: 64,
    expensiveCssEffects: false,
  },
};

export const selectInitialQuality = (reducedMotion = false): QualityTier => {
  if (reducedMotion) return QUALITY_TIERS.low;
  const memory = (navigator as Navigator & { deviceMemory?: number })
    .deviceMemory;
  if (
    window.innerWidth < 720 ||
    navigator.hardwareConcurrency <= 4 ||
    (memory !== undefined && memory <= 4)
  )
    return QUALITY_TIERS.medium;
  return QUALITY_TIERS.high;
};

export const createFrameClock = () => {
  let previous: number | undefined;
  let nextDraw = 0;
  let pending = 0;
  const reset = () => {
    previous = undefined;
    nextDraw = 0;
    pending = 0;
  };
  const tick = (now: number, tier: QualityTier) => {
    // Clamp individual stalls, retaining the elapsed time of skipped callbacks.
    if (previous === undefined) nextDraw = now;
    else pending += Math.min(now - previous, 50);
    previous = now;
    const interval = tier.targetFrameInterval;
    if (interval && now + 0.5 < nextDraw) return null;
    // Carry small scheduling errors forward, but never catch up after a stall.
    nextDraw = (now >= nextDraw + interval ? now : nextDraw) + interval;
    const delta = pending / 1000;
    pending = 0;
    return delta;
  };
  return { tick, reset };
};

export const createQualitySampler = () => {
  let warmUntil: number | undefined;
  let start: number | undefined;
  let frames = 0;
  const reset = () => {
    warmUntil = undefined;
    start = undefined;
    frames = 0;
  };
  const sample = (now: number, tier: QualityTier) => {
    // Measure consecutive browser callbacks independently of simulation pacing.
    warmUntil ??= now + 1000;
    if (now < warmUntil) return null;
    if (start === undefined) {
      start = now;
      return null;
    }
    frames++;
    const duration = now - start;
    if (duration < 2000) return null;
    const average = duration / frames;
    start = now;
    frames = 0;
    if (tier.name === 'high' && average > 20) return QUALITY_TIERS.medium;
    if (tier.name === 'medium' && average > 28) return QUALITY_TIERS.low;
    return null;
  };
  return { sample, reset };
};
