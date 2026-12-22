import { gsap } from 'gsap';
import { createGestureControls } from './gesture-controls';
import createBootLoader from './loader';
import { CHAPTERS } from './state';
import { createOverlayParticles, createBurnLayer } from './canvas-effects';
import { createRenderer } from './renderer';
import { createChapterAssetLoader } from './chapter-assets';
import { QUALITY_TIERS, selectInitialQuality } from './quality';
import {
  createTextFlicker,
  createTitleMutations,
  createSceneStutter,
} from './dom-effects';

const TRANSITION_DURATION = 1.3;

const createExperience = async () => {
  const root = document.getElementById('experience');
  const canvas = document.getElementById('scene');
  const overlayCanvas = document.getElementById('overlayParticles');
  const burnCanvas = document.getElementById('burnCanvas');
  const smokeCanvas = document.getElementById('smokeCanvas');
  if (!(root instanceof HTMLElement) || !(canvas instanceof HTMLCanvasElement))
    return null;
  const chapterAssets = createChapterAssetLoader(root);
  const bootLoader = createBootLoader(chapterAssets.preloadCritical());
  const chapters = Array.from(root.querySelectorAll<HTMLElement>('.chapter'));
  const progressNav = root.querySelector('.progress');
  const progressMarks = Array.from(
    root.querySelectorAll<HTMLButtonElement>('.progress__mark'),
  );
  const scrollCue = document.getElementById('scrollCue');
  const state = { ...CHAPTERS[0] };
  const ambient = { timeScale: 1, sceneTime: 0 };
  const ambientTimelines = createTextFlicker(chapters);
  const titleMutations = createTitleMutations(chapters);
  const overlayController = createOverlayParticles(
    overlayCanvas,
    state,
    ambient,
  );
  const burnController = createBurnLayer(burnCanvas, smokeCanvas, root);
  const stutterController = createSceneStutter(root);
  const media = gsap.matchMedia();
  let reducedMotion = false;
  let quality = selectInitialQuality(
    window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  root.dataset.quality = quality.name;
  let activeIndex = 0;
  let transitioning = false;
  let rendererController: Awaited<ReturnType<typeof createRenderer>> | null =
    null;
  try {
    rendererController = await createRenderer(
      canvas,
      state,
      root,
      ambient,
      ambientTimelines,
      bootLoader.assets,
      (nextQuality) => {
        quality = nextQuality;
        root.dataset.quality = nextQuality.name;
        overlayController.setQuality(nextQuality);
        burnController.setQuality(nextQuality);
      },
    );
    rendererController.setQuality(quality);
    overlayController.setQuality(quality);
    burnController.setQuality(quality);
    bootLoader.settle('webgl', true);
  } catch (error) {
    bootLoader.settle('webgl', false);
    root.classList.add('is-fallback');
    console.warn(
      'WebGL experience unavailable; using the text fallback.',
      error,
    );
  }

  const setAccessibilityState = (index: number) => {
    chapters.forEach((chapter, chapterIndex) => {
      const active = chapterIndex === index;
      chapter.classList.toggle('is-active', active);
      chapter.setAttribute('aria-hidden', String(!active));
      chapter.inert = !active;
    });
    progressMarks.forEach((mark, markIndex) => {
      const active = markIndex === index;
      mark.classList.toggle('is-active', active);
      if (active) mark.setAttribute('aria-current', 'step');
      else mark.removeAttribute('aria-current');
    });
    if (progressNav instanceof HTMLElement) {
      const hidden = index === 0;
      progressNav.setAttribute('aria-hidden', String(hidden));
      progressNav.inert = hidden;
    }
  };

  const goTo = (nextIndex: number) => {
    if (
      transitioning ||
      nextIndex === activeIndex ||
      nextIndex < 0 ||
      nextIndex >= chapters.length
    )
      return;
    transitioning = true;
    gestures.suspend();
    const previous = chapters[activeIndex];
    const next = chapters[nextIndex];
    const duration = reducedMotion ? 0.24 : TRANSITION_DURATION;
    const targetState = CHAPTERS[nextIndex];
    root.dataset.chapter = String(nextIndex);
    if (nextIndex > 0 && progressNav instanceof HTMLElement) {
      progressNav.removeAttribute('inert');
      progressNav.setAttribute('aria-hidden', 'false');
    }
    rendererController?.setChapter(nextIndex);
    if (nextIndex >= 2) void rendererController?.preloadFinale();
    chapterAssets.setActiveChapter(nextIndex);
    void chapterAssets.preloadChapter(
      Math.min(chapters.length - 1, nextIndex + 1),
    );
    overlayController.invalidate();
    next.classList.add('is-active');
    next.removeAttribute('inert');
    next.setAttribute('aria-hidden', 'false');
    const previousCopy =
      activeIndex === 0
        ? previous.querySelector('.scroll-cue')
        : previous.querySelector(
            '.chapter__title-block, .chapter__final-copy, h2',
          );
    const nextCopy =
      nextIndex === 0
        ? next.querySelector('.scroll-cue')
        : next.querySelector('.chapter__title-block, .chapter__final-copy, h2');
    gsap.set(next, { autoAlpha: 1, yPercent: 0 });
    if (nextCopy) {
      if (nextIndex === 0)
        gsap.set(nextCopy, {
          autoAlpha: reducedMotion ? 1 : 0,
          y: reducedMotion ? 0 : 18,
          scale: reducedMotion ? 1 : 0.9,
          clipPath: reducedMotion ? 'none' : 'inset(0 100% 0 0)',
        });
      else
        gsap.set(nextCopy, {
          autoAlpha: reducedMotion ? 1 : 0,
          xPercent: reducedMotion ? 0 : -115,
          y: 0,
          scale: 1,
          clipPath: 'none',
        });
    }
    const timeline = gsap.timeline({
      defaults: {
        duration,
        ease: reducedMotion ? 'power1.out' : 'power3.inOut',
      },
      onComplete: () => {
        activeIndex = nextIndex;
        gsap.set(previous, { autoAlpha: 0, yPercent: 0 });
        if (previousCopy)
          gsap.set(previousCopy, {
            clearProps: 'opacity,visibility,xPercent,y,scale,clipPath',
          });
        if (nextCopy)
          gsap.set(nextCopy, {
            clearProps: 'opacity,visibility,xPercent,y,scale,clipPath',
          });
        setAccessibilityState(activeIndex);
        transitioning = false;
        gestures.resume();
      },
    });
    if (previousCopy) {
      if (activeIndex === 0)
        timeline.to(
          previousCopy,
          {
            autoAlpha: 0,
            y: reducedMotion ? 0 : 16,
            scale: reducedMotion ? 1 : 0.86,
            clipPath: reducedMotion ? 'none' : 'inset(0 0 0 100%)',
            duration: reducedMotion ? 0.12 : 0.42,
          },
          0,
        );
      else
        timeline.to(
          previousCopy,
          {
            autoAlpha: 0,
            xPercent: reducedMotion ? 0 : -115,
            duration: reducedMotion ? 0.12 : 0.48,
            ease: reducedMotion ? 'power1.out' : 'power3.in',
          },
          0,
        );
    }
    if (nextCopy) {
      if (nextIndex === 0)
        timeline.to(
          nextCopy,
          {
            autoAlpha: 1,
            y: 0,
            scale: 1,
            clipPath: 'inset(0 0% 0 0)',
            duration: reducedMotion ? 0.12 : 0.58,
          },
          reducedMotion ? 0.12 : 0.5,
        );
      else
        timeline.to(
          nextCopy,
          {
            autoAlpha: 1,
            xPercent: 0,
            duration: reducedMotion ? 0.12 : 0.6,
            ease: reducedMotion ? 'power1.out' : 'power3.out',
          },
          reducedMotion ? 0.12 : 0.5,
        );
    }
    timeline.to(
      state,
      {
        morph: targetState.morph,
        cubeOpacity: targetState.cubeOpacity,
        headOpacity: targetState.headOpacity,
        modelScale: targetState.modelScale,
        warp: reducedMotion
          ? Math.min(targetState.warp, 0.07)
          : targetState.warp,
        headWarp: reducedMotion
          ? Math.min(targetState.headWarp, 0.006)
          : targetState.headWarp,
        chaos: reducedMotion
          ? Math.min(targetState.chaos, 0.08)
          : targetState.chaos,
        shake: reducedMotion ? 0 : targetState.shake,
        rotationRate: reducedMotion
          ? Math.min(targetState.rotationRate, 0.16)
          : targetState.rotationRate,
        spinMix: targetState.spinMix,
        colorPhase: targetState.colorPhase,
        hueCycleRate: reducedMotion ? 0 : targetState.hueCycleRate,
        glitchStrength: reducedMotion ? 0 : targetState.glitchStrength,
        glitchRate: reducedMotion ? 0 : targetState.glitchRate,
        sludge: reducedMotion
          ? Math.min(targetState.sludge, 0.18)
          : targetState.sludge,
        fieldForm: targetState.fieldForm,
        fieldOpacity: targetState.fieldOpacity,
        fieldMotion: reducedMotion ? 0 : targetState.fieldMotion,
        cameraZ: targetState.cameraZ,
        cameraFov: targetState.cameraFov,
        cameraDrift: reducedMotion ? 0 : targetState.cameraDrift,
        baseRotX: targetState.baseRotX,
        baseRotY: targetState.baseRotY,
        baseRotZ: targetState.baseRotZ,
        idlePitch: reducedMotion
          ? Math.min(targetState.idlePitch, 0.012)
          : targetState.idlePitch,
        idleYaw: reducedMotion
          ? Math.min(targetState.idleYaw, 0.025)
          : targetState.idleYaw,
        idleRoll: reducedMotion
          ? Math.min(targetState.idleRoll, 0.008)
          : targetState.idleRoll,
        keyX: targetState.keyX,
        keyY: targetState.keyY,
        keyZ: targetState.keyZ,
        keyIntensity: targetState.keyIntensity,
        fillIntensity: targetState.fillIntensity,
        rimIntensity: targetState.rimIntensity,
        lightSweep: reducedMotion ? 0 : targetState.lightSweep,
        specular: targetState.specular,
      },
      0,
    );
    timeline.to(
      root,
      {
        '--glow-opacity': reducedMotion
          ? Math.min(targetState.glowOpacity, 0.38)
          : targetState.glowOpacity,
        '--glow-scale': reducedMotion ? 1 : targetState.glowScale,
        '--grain-opacity': targetState.grainOpacity,
        '--backdrop-hue': targetState.hue,
      },
      0,
    );
  };

  const gestures = createGestureControls(root, {
    renderer: rendererController,
    burnController,
    isReducedMotion: () => reducedMotion,
    currentIndex: () => activeIndex,
    chapterCount: chapters.length,
    goTo,
  });
  const onResize = () => {
    rendererController?.resize();
    overlayController.resize();
    burnController.resize();
  };
  const onVisibilityChange = () => {
    if (document.hidden) {
      overlayController.pause();
      burnController.pause();
      ambientTimelines.forEach((timeline) => {
        timeline.pause();
      });
    } else {
      overlayController.start();
      burnController.start();
      if (!reducedMotion)
        ambientTimelines.forEach((timeline) => {
          timeline.play();
        });
    }
    chapterAssets.syncVideoPlayback();
  };
  const onScrollCueClick = () => goTo(1);
  const onProgressClick = (event: MouseEvent) => {
    if (event.currentTarget instanceof HTMLElement)
      goTo(Number(event.currentTarget.dataset.target));
  };
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibilityChange);
  scrollCue?.addEventListener('click', onScrollCueClick);
  progressMarks.forEach((mark) =>
    mark.addEventListener('click', onProgressClick),
  );
  media.add('(prefers-reduced-motion: reduce)', () => {
    reducedMotion = true;
    quality = QUALITY_TIERS.low;
    root.dataset.quality = quality.name;
    rendererController?.setQuality(quality);
    overlayController.setQuality(quality);
    burnController.setQuality(quality);
    rendererController?.setReducedMotion(true);
    overlayController.setReducedMotion(true);
    burnController.setReducedMotion(true);
    stutterController.setReducedMotion(true);
    titleMutations.setReducedMotion(true);
    ambientTimelines.forEach((timeline) => {
      timeline.pause(0);
    });
    gsap.set(state, {
      warp: Math.min(state.warp, 0.07),
      headWarp: Math.min(state.headWarp, 0.006),
      chaos: Math.min(state.chaos, 0.08),
      shake: 0,
      rotationRate: Math.min(state.rotationRate, 0.16),
      hueCycleRate: 0,
      glitchStrength: 0,
      glitchRate: 0,
      sludge: Math.min(state.sludge, 0.18),
      fieldMotion: 0,
      cameraDrift: 0,
      lightSweep: 0,
      idlePitch: Math.min(state.idlePitch, 0.012),
      idleYaw: Math.min(state.idleYaw, 0.025),
      idleRoll: Math.min(state.idleRoll, 0.008),
    });
    return () => {
      reducedMotion = false;
      quality = selectInitialQuality(false);
      root.dataset.quality = quality.name;
      rendererController?.setQuality(quality);
      overlayController.setQuality(quality);
      burnController.setQuality(quality);
      rendererController?.setReducedMotion(false);
      overlayController.setReducedMotion(false);
      burnController.setReducedMotion(false);
      stutterController.setReducedMotion(false);
      titleMutations.setReducedMotion(false);
      ambientTimelines.forEach((timeline) => {
        timeline.play();
      });
      gsap.set(state, CHAPTERS[activeIndex]);
    };
  });
  await bootLoader.ready;
  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
  await bootLoader.finish();
  root.classList.add('is-introduced');
  void chapterAssets.preloadChapter(1);
  const destroy = () => {
    gestures.destroy();
    media.revert();
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    scrollCue?.removeEventListener('click', onScrollCueClick);
    progressMarks.forEach((mark) =>
      mark.removeEventListener('click', onProgressClick),
    );
    ambientTimelines.forEach((timeline) => {
      timeline.kill();
    });
    titleMutations.destroy();
    overlayController.destroy();
    burnController.destroy();
    stutterController.destroy();
    chapterAssets.destroy();
    rendererController?.destroy();
  };
  return { goTo, resize: onResize, destroy };
};

export default createExperience;
