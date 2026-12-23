import type { ChapterState, AmbientState, Timeline } from './state';
import type { QualityTier } from './quality';
import { createFrameClock, createQualitySampler } from './quality';
import type { BootAssets } from './loader';
import { createRenderScene } from './renderer/scene';
import { createRenderInteraction } from './renderer/interaction';
import { createSceneFrame } from './renderer/frame';

export const createRenderer = async (
  canvas: HTMLCanvasElement,
  state: ChapterState,
  root: HTMLElement,
  ambient: AmbientState,
  ambientTimelines: Timeline[],
  assets: BootAssets,
  onQualityDowngrade?: (tier: QualityTier) => void,
) => {
  const scene = await createRenderScene(canvas, state, root, assets);
  const { renderer, camera, settings, cubeFire, depthField } = scene;
  const controls = createRenderInteraction(
    scene,
    root,
    ambient,
    ambientTimelines,
  );
  const frame = createSceneFrame(scene, state, ambient);
  const clock = createFrameClock();
  const sampler = createQualitySampler();
  let viewportScale = 1;

  const resize = () => {
    const width = window.innerWidth;
    const height = window.innerHeight;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(
      Math.min(
        window.devicePixelRatio || 1,
        settings.reducedMotion ? 1 : settings.quality.pixelRatioCap,
      ),
    );
    renderer.setSize(width, height, false);
    viewportScale = width < 720 ? 0.82 : 1;
    scene.finalEffects?.resize();
    cubeFire.resize();
    sampler.reset();
  };

  const setQuality = (next: QualityTier) => {
    settings.quality = next;
    root.dataset.quality = next.name;
    cubeFire.setQuality(next);
    depthField.setQuality(next);
    scene.finalEffects?.setQuality(next);
    resize();
  };

  const setChapter = (index: number) => {
    settings.finaleActive = index === 3;
    scene.finalEffects?.setActive(settings.finaleActive);
    frame.resetShowcase();
  };

  const setReducedMotion = (active: boolean) => {
    settings.reducedMotion = active;
    if (active) frame.resetShowcase(false);
    scene.finalEffects?.setReducedMotion(active);
    cubeFire.setReducedMotion(active);
    resize();
  };

  const render = (now: number) => {
    if (
      settings.quality.name !== 'low' &&
      root.classList.contains('is-introduced')
    ) {
      const next = sampler.sample(now, settings.quality);
      if (next) {
        setQuality(next);
        onQualityDowngrade?.(next);
      }
    }
    const delta = clock.tick(now, settings.quality);
    if (delta === null) return;
    ambient.sceneTime += delta * ambient.timeScale;
    const interaction = controls.update(delta, state.headOpacity < 0.5);
    frame.update(delta, interaction, viewportScale, settings.reducedMotion);
    renderer.render(scene.world, camera);
  };

  const onVisibilityChange = () => {
    clock.reset();
    sampler.reset();
    renderer.setAnimationLoop(document.hidden ? null : render);
  };

  resize();
  document.addEventListener('visibilitychange', onVisibilityChange);
  onVisibilityChange();

  const destroy = () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    renderer.setAnimationLoop(null);
    controls.dispose();
    scene.dispose();
  };

  return {
    resize,
    destroy,
    setPointer: controls.setPointer,
    resetPointer: controls.resetPointer,
    setSlowMotion: controls.setSlowMotion,
    setBurning: controls.setBurning,
    setSceneBurning: controls.setSceneBurning,
    setBurnPoint: controls.setBurnPoint,
    setChapter,
    setReducedMotion,
    setQuality,
    preloadFinale: scene.preloadFinale,
  };
};
