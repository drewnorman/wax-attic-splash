import * as THREE from 'three';
import { QUALITY_TIERS, type QualityTier } from '../quality';
import { createFragments, type FinalePhase } from './fragments';
import { createParticles } from './particles';
export { createProceduralSkull } from './skull';

export const createFinalSceneEffects = (
  effectsGroup: THREE.Group,
  contentPivot: THREE.Group,
  headVariants: THREE.Object3D[],
  root: HTMLElement,
  camera: THREE.PerspectiveCamera,
) => {
  const dummy = new THREE.Object3D();
  const fragments = createFragments(
    contentPivot,
    camera,
    dummy,
    headVariants[0],
  );
  const particles = createParticles(effectsGroup, dummy, root);
  let active = false;
  let reducedMotion = false;
  let sceneTime = 0;
  let explosionAt = Infinity;
  let phaseEndsAt = Infinity;
  let phaseStartedAt = 0;
  let activeVariantIndex = 0;
  let nextHeadSwitchAt = 0;
  let switchesRemaining = 0;
  let nextTearAt = Infinity;
  let tearStartedAt = -1;
  let morphIntensity = 0;
  let tearIntensity = 0;
  let ambientAt = Infinity;
  let ambientEndsAt = Infinity;
  let phase: FinalePhase = 'calm';
  let quality = QUALITY_TIERS.high;
  const showActiveHead = () => {
    headVariants.forEach((variant, index) => {
      variant.visible = index === activeVariantIndex;
    });
    root.dataset.headVariant = String(activeVariantIndex);
  };

  const scheduleHeadBurst = (initial = false) => {
    switchesRemaining = 0;
    nextHeadSwitchAt =
      sceneTime +
      (initial ? 1.2 + Math.random() * 1.4 : 2.8 + Math.random() * 2.4);
  };
  const switchHead = () => {
    if (switchesRemaining <= 0)
      switchesRemaining = 5 + Math.floor(Math.random() * 2) * 2;
    activeVariantIndex = (activeVariantIndex + 1) % headVariants.length;
    showActiveHead();
    root.classList.remove('is-head-switching');
    void root.offsetWidth;
    root.classList.add('is-head-switching');
    switchesRemaining -= 1;
    if (switchesRemaining > 0)
      nextHeadSwitchAt = sceneTime + 0.08 + Math.random() * 0.1;
    else scheduleHeadBurst();
  };

  const resetState = () => {
    sceneTime = 0;
    explosionAt = 4.5 + Math.random() * 3;
    ambientAt = 1 + Math.random() * 1.5;
    ambientEndsAt = Infinity;
    phaseEndsAt = Infinity;
    phaseStartedAt = 0;
    nextTearAt = 8 + Math.random() * 6;
    tearStartedAt = -1;
    morphIntensity = 0;
    tearIntensity = 0;
    phase = 'calm';
    particles.stop();
    fragments.reset();
    activeVariantIndex = Math.floor(Math.random() * headVariants.length);
    showActiveHead();
    scheduleHeadBurst(true);
  };
  const stopAmbient = (delay: number) => {
    particles.stop();
    ambientEndsAt = Infinity;
    ambientAt = sceneTime + delay;
  };
  const explode = () => {
    stopAmbient(0.8 + Math.random() * 1.4);
    phase = 'burst';
    phaseStartedAt = sceneTime;
    phaseEndsAt = sceneTime + 0.68 + Math.random() * 0.58;
    fragments.explode(
      headVariants[activeVariantIndex],
      activeVariantIndex === 0,
    );
    headVariants.forEach((variant) => {
      variant.visible = false;
    });
  };
  const setActive = (next: boolean) => {
    active = next;
    root.classList.toggle('is-final-sequence', active && !reducedMotion);
    if (active && !reducedMotion) resetState();
    else {
      particles.stop();
      fragments.reset();
      headVariants.forEach((variant, index) => {
        variant.visible = index === 0;
      });
      morphIntensity = 0;
      tearIntensity = 0;
      root.style.removeProperty('--final-chaos');
    }
    if (!active || reducedMotion)
      root.classList.remove(
        'is-final-raining',
        'is-final-snowing',
        'is-final-exploding',
        'is-final-reassembling',
        'is-head-switching',
      );
  };
  const setReducedMotion = (next: boolean) => {
    reducedMotion = next;
    setActive(active);
  };
  const setQuality = (next: QualityTier) => {
    quality = next;
    fragments.setCount(quality.finaleFragments);
    particles.setQuality(quality);
  };
  const resize = () => setQuality(quality);
  const update = (delta: number) => {
    if (!active || reducedMotion) return 0;
    const safeDelta = Math.min(delta, 0.25);
    sceneTime += safeDelta;
    morphIntensity =
      0.62 +
      Math.sin(sceneTime * 1.45) * 0.16 +
      Math.sin(sceneTime * 3.7) * 0.08;
    if (tearStartedAt < 0 && phase === 'calm' && sceneTime >= nextTearAt)
      tearStartedAt = sceneTime;
    if (tearStartedAt >= 0) {
      const tearProgress = (sceneTime - tearStartedAt) / 0.42;
      tearIntensity = tearProgress < 1 ? Math.sin(tearProgress * Math.PI) : 0;
      if (tearProgress >= 1) {
        tearStartedAt = -1;
        nextTearAt = sceneTime + 8 + Math.random() * 6;
      }
    }
    if (phase === 'calm' && sceneTime >= nextHeadSwitchAt) switchHead();
    if (phase === 'calm' && sceneTime >= explosionAt) explode();
    else if (
      phase === 'calm' &&
      sceneTime >= ambientAt &&
      ambientEndsAt === Infinity
    ) {
      ambientEndsAt = sceneTime + particles.start();
    }
    if (sceneTime >= ambientEndsAt) stopAmbient(0.8 + Math.random() * 1.4);
    particles.update(safeDelta, sceneTime);
    if (phase === 'burst' && sceneTime >= phaseEndsAt) {
      phase = 'hold';
      phaseStartedAt = sceneTime;
      phaseEndsAt = sceneTime + 0.12 + Math.random() * 0.43;
    } else if (phase === 'hold' && sceneTime >= phaseEndsAt) {
      phase = 'reassemble';
      phaseStartedAt = sceneTime;
      phaseEndsAt = sceneTime + 0.3 + Math.random() * 0.9;
      fragments.beginReassembly();
    }
    const rawProgress =
      phase === 'reassemble'
        ? (sceneTime - phaseStartedAt) / (phaseEndsAt - phaseStartedAt)
        : 0;
    const stepped = fragments.update(safeDelta, phase, rawProgress);
    if (stepped && phase === 'reassemble' && sceneTime >= phaseEndsAt) {
      fragments.hide();
      showActiveHead();
      phase = 'calm';
      scheduleHeadBurst(true);
      ambientAt = sceneTime + 0.6 + Math.random() * 1.2;
      explosionAt = sceneTime + 5 + Math.random() * 3.5;
    }
    const glitchBoost =
      phase === 'burst'
        ? 1.25
        : phase === 'hold'
          ? 0.78
          : phase === 'reassemble'
            ? 1.05
            : particles.raining || particles.snowing
              ? 0.5
              : 0.16 + tearIntensity * 0.9;
    root.classList.toggle('is-final-raining', particles.raining);
    root.classList.toggle('is-final-snowing', particles.snowing);
    root.classList.toggle(
      'is-final-exploding',
      phase === 'burst' || phase === 'hold',
    );
    root.classList.toggle('is-final-reassembling', phase === 'reassemble');
    root.style.setProperty('--final-chaos', String(glitchBoost));
    return glitchBoost;
  };
  resize();
  return {
    update,
    resize,
    setQuality,
    setActive,
    setReducedMotion,
    setBurnPoint: fragments.setBurnPoint,
    setBurning: fragments.setBurning,
    setTexture: fragments.setTexture,
    isFragmented: fragments.isFragmented,
    isActive: () => active,
    canShowcase: () => (active ? phase === 'calm' : true),
    getMorphState: () => ({
      intensity: active && !reducedMotion ? morphIntensity : 0,
      tear: active && !reducedMotion ? tearIntensity : 0,
    }),
    getActiveVariant: () => activeVariantIndex,
    dispose: () => {
      root.classList.remove(
        'is-final-sequence',
        'is-final-raining',
        'is-final-snowing',
        'is-final-exploding',
        'is-final-reassembling',
        'is-head-switching',
      );
      root.style.removeProperty('--final-chaos');
      fragments.dispose();
      particles.dispose();
    },
  };
};
