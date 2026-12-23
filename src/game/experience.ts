import { createChapterTransitions } from './chapter-transitions';
import { createGestureControls } from './gesture-controls';
import createBootLoader from './loader';
import { CHAPTERS } from './state';
import { createOverlayParticles, createBurnLayer } from './canvas-effects';
import { createRenderer } from './renderer';
import { createChapterAssetLoader } from './chapter-assets';
import { selectInitialQuality } from './quality';
import {
  createTextFlicker,
  createTitleMutations,
  createSceneStutter,
} from './dom-effects';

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
  const motionPreference = window.matchMedia(
    '(prefers-reduced-motion: reduce)',
  );
  let quality = selectInitialQuality(motionPreference.matches);
  root.dataset.quality = quality.name;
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

  const transitions = createChapterTransitions(root, chapters, state, {
    onStart: (nextIndex) => {
      gestures.suspend();
      rendererController?.setChapter(nextIndex);
      if (nextIndex >= 2) void rendererController?.preloadFinale();
      chapterAssets.setActiveChapter(nextIndex);
      if (nextIndex + 1 < chapters.length)
        chapterAssets.preloadChapter(nextIndex + 1);
      overlayController.invalidate();
    },
    onComplete: () => gestures.resume(),
  });
  const gestures = createGestureControls(root, {
    renderer: rendererController,
    burnController,
    isReducedMotion: () => motionPreference.matches,
    currentIndex: transitions.currentIndex,
    chapterCount: chapters.length,
    goTo: transitions.goTo,
  });

  const onResize = () => {
    rendererController?.resize();
    overlayController.resize();
    burnController.resize();
  };
  const onVisibilityChange = () => {
    if (document.hidden) {
      gestures.cancelSceneBurn();
      overlayController.pause();
      burnController.pause();
      ambientTimelines.forEach((timeline) => {
        timeline.pause();
      });
    } else {
      overlayController.start();
      burnController.start();
      if (!motionPreference.matches)
        ambientTimelines.forEach((timeline) => {
          timeline.play();
        });
    }
    chapterAssets.syncVideoPlayback();
  };
  const syncMotionPreference = () => {
    gestures.cancelSceneBurn();
    const reduced = motionPreference.matches;
    quality = selectInitialQuality(reduced);
    root.dataset.quality = quality.name;
    rendererController?.setQuality(quality);
    overlayController.setQuality(quality);
    burnController.setQuality(quality);
    rendererController?.setReducedMotion(reduced);
    overlayController.setReducedMotion(reduced);
    burnController.setReducedMotion(reduced);
    stutterController.setReducedMotion(reduced);
    titleMutations.setReducedMotion(reduced);
    ambientTimelines.forEach((timeline) => {
      if (reduced) timeline.pause(0);
      else if (!document.hidden) timeline.play();
    });
    transitions.setReducedMotion(reduced);
  };
  window.addEventListener('resize', onResize);
  document.addEventListener('visibilitychange', onVisibilityChange);
  motionPreference.addEventListener('change', syncMotionPreference);
  if (motionPreference.matches) syncMotionPreference();

  await bootLoader.ready;
  await new Promise<void>((resolve) => {
    window.requestAnimationFrame(() => resolve());
  });
  await bootLoader.finish();
  root.classList.add('is-introduced');
  chapterAssets.preloadChapter(1);
  const destroy = () => {
    transitions.destroy();
    gestures.destroy();
    motionPreference.removeEventListener('change', syncMotionPreference);
    window.removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onVisibilityChange);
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
  return { goTo: transitions.goTo, resize: onResize, destroy };
};

export default createExperience;
