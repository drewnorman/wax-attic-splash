import { expect, test } from '@playwright/test';
import {
  createFrameClock,
  createQualitySampler,
  QUALITY_TIERS,
} from '../src/game/quality';

test('low quality limits draws without losing elapsed time across refresh rates', () => {
  for (const hz of [24, 60, 90, 120, 144]) {
    const clock = createFrameClock();
    let draws = 0;
    let elapsed = 0;
    clock.tick(0, QUALITY_TIERS.low);
    for (let frame = 1; frame <= hz * 10; frame++) {
      const delta = clock.tick((frame * 1000) / hz, QUALITY_TIERS.low);
      if (delta === null) continue;
      draws++;
      elapsed += delta;
    }
    expect(draws, `${hz} Hz`).toBe(Math.min(hz, 30) * 10);
    expect(elapsed, `${hz} Hz`).toBeCloseTo(10);
  }
});

test('native tiers keep every frame and a hidden tab resumes without catching up', () => {
  const clock = createFrameClock();
  expect(clock.tick(100, QUALITY_TIERS.high)).toBe(0);
  expect(clock.tick(108, QUALITY_TIERS.high)).toBeCloseTo(0.008);
  expect(clock.tick(116, QUALITY_TIERS.medium)).toBeCloseTo(0.008);
  clock.reset();
  expect(clock.tick(50_000, QUALITY_TIERS.low)).toBe(0);
  expect(clock.tick(50_016, QUALITY_TIERS.low)).toBeNull();
  clock.reset();
  expect(clock.tick(90_000, QUALITY_TIERS.low)).toBe(0);
});

test('quality decisions include real stalls while scene time stays bounded', () => {
  const clock = createFrameClock();
  const sampler = createQualitySampler();
  const { high, medium } = QUALITY_TIERS;
  sampler.sample(0, high);
  // After warmup, 90 smooth frames plus one 560ms stall average over 20ms.
  // Capping the stall in the sampler would conceal the slowdown.
  for (let now = 1000; now <= 2440; now += 16) {
    clock.tick(now, high);
    expect(sampler.sample(now, high)).toBeNull();
  }
  expect(clock.tick(3000, high)).toBeCloseTo(0.05);
  expect(sampler.sample(3000, high)).toBe(medium);
  sampler.reset();
  expect(sampler.sample(60_000, medium)).toBeNull();
  for (let now = 61_000; now <= 63_000; now += 16)
    expect(sampler.sample(now, medium)).toBeNull();
});
