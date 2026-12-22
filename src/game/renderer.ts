import * as THREE from 'three';
import type { ChapterState, AmbientState, Timeline } from './state';
import type { QualityTier } from './quality';
import { QUALITY_TIERS } from './quality';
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
  const timer = new THREE.Timer();
  timer.connect(document);
  let visible = !document.hidden;
  let viewportScale = 1;
  let sampleAfter = 0;
  let sampleTotal = 0;
  let sampleCount = 0;

  const resetSample = (start = performance.now() + 1000) => {
    sampleAfter = start;
    sampleTotal = 0;
    sampleCount = 0;
  };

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
    resetSample();
  };

  const setQuality = (next: QualityTier) => {
    settings.quality = next;
    root.dataset.quality = next.name;
    cubeFire.setQuality(next);
    depthField.setQuality(next);
    scene.finalEffects?.setQuality(next);
    resize();
  };

  const sampleQuality = (delta: number) => {
    const now = performance.now();
    if (!root.classList.contains('is-introduced')) {
      resetSample(now + 1000);
      return;
    }
    if (now < sampleAfter) return;
    sampleTotal += delta * 1000;
    sampleCount++;
    if (now - sampleAfter < 2000) return;
    const average = sampleTotal / sampleCount;
    const next =
      settings.quality.name === 'high' && average > 20
        ? QUALITY_TIERS.medium
        : settings.quality.name === 'medium' && average > 28
          ? QUALITY_TIERS.low
          : null;
    if (next) {
      setQuality(next);
      onQualityDowngrade?.(next);
    }
    resetSample(now);
  };

  const onVisibilityChange = () => {
    visible = !document.hidden;
    if (visible) {
      timer.reset();
      resetSample();
    }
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

  resize();
  document.addEventListener('visibilitychange', onVisibilityChange);
  renderer.setAnimationLoop(() => {
    if (!visible) return;
    timer.update();
    const delta = Math.min(timer.getDelta(), 0.05);
    sampleQuality(delta);
    ambient.sceneTime += delta * ambient.timeScale;
    const interaction = controls.update(delta, state.headOpacity < 0.5);
    frame.update(delta, interaction, viewportScale, settings.reducedMotion);
    renderer.render(scene.world, camera);
  });

  const destroy = () => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    renderer.setAnimationLoop(null);
    timer.dispose();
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
    setBurnPoint: controls.setBurnPoint,
    setChapter,
    setReducedMotion,
    setQuality,
    preloadFinale: scene.preloadFinale,
  };
};
