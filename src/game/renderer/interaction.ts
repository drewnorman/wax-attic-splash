import * as THREE from 'three';
import { gsap } from 'gsap';
import type { AmbientState, Timeline } from '../state';
import type { RenderScene } from './scene';

export type RenderInteraction = {
  yaw: number;
  pitch: number;
  parallaxX: number;
  parallaxY: number;
  burnIntensity: number;
  headHeat: number;
  cubeHeat: number;
};

export const createRenderInteraction = (
  scene: RenderScene,
  root: HTMLElement,
  ambient: AmbientState,
  ambientTimelines: Timeline[],
) => {
  const { cubeMesh, headVariants, camera, cubeFire } = scene;
  const interaction = {
    burnIntensity: 0,
    cubeHeat: 0,
    headHeat: 0,
    targetYaw: 0,
    targetPitch: 0,
    yaw: 0,
    pitch: 0,
    targetParallaxX: 0,
    targetParallaxY: 0,
    parallaxX: 0,
    parallaxY: 0,
  };
  let burnTarget = 0;
  let cubeHeatTarget = 0;
  let headHeatTarget = 0;
  const parallaxValues = new Map<string, number>();
  const setParallaxProperty = (name: string, value: number) => {
    const previous = parallaxValues.get(name);
    if (previous !== undefined && Math.abs(previous - value) < 0.08) return;
    parallaxValues.set(name, value);
    root.style.setProperty(name, `${value}px`);
  };

  const update = (delta: number, cubeVisible: boolean): RenderInteraction => {
    const { headHeat, cubeHeat, burnIntensity } = interaction;
    const pointerEase = 1 - Math.exp(-delta * 8.5);
    const burnEase =
      1 - Math.exp(-delta * (burnTarget > burnIntensity ? 11 : 2.8));
    interaction.burnIntensity = THREE.MathUtils.lerp(
      burnIntensity,
      burnTarget,
      burnEase,
    );
    const heatEase =
      1 - Math.exp(-delta * (headHeatTarget > headHeat ? 22 : 3.2));
    interaction.cubeHeat = THREE.MathUtils.lerp(
      cubeHeat,
      cubeHeatTarget,
      heatEase,
    );
    interaction.headHeat = THREE.MathUtils.lerp(
      headHeat,
      headHeatTarget,
      heatEase,
    );
    cubeFire.update(
      delta,
      Math.min(1.8, interaction.burnIntensity + interaction.cubeHeat),
      cubeVisible,
    );
    interaction.yaw = THREE.MathUtils.lerp(
      interaction.yaw,
      interaction.targetYaw,
      pointerEase,
    );
    interaction.pitch = THREE.MathUtils.lerp(
      interaction.pitch,
      interaction.targetPitch,
      pointerEase,
    );
    interaction.parallaxX = THREE.MathUtils.lerp(
      interaction.parallaxX,
      interaction.targetParallaxX,
      pointerEase,
    );
    interaction.parallaxY = THREE.MathUtils.lerp(
      interaction.parallaxY,
      interaction.targetParallaxY,
      pointerEase,
    );
    setParallaxProperty('--parallax-far-x', interaction.parallaxX * -5);
    setParallaxProperty('--parallax-far-y', interaction.parallaxY * -4);
    setParallaxProperty('--parallax-mid-x', interaction.parallaxX * -12);
    setParallaxProperty('--parallax-mid-y', interaction.parallaxY * -9);
    setParallaxProperty('--parallax-near-x', interaction.parallaxX * -24);
    setParallaxProperty('--parallax-near-y', interaction.parallaxY * -17);
    return interaction;
  };

  const setPointer = (
    clientX: number,
    clientY: number,
    reducedMotion = false,
  ) => {
    const normalizedX = THREE.MathUtils.clamp(
      (clientX / window.innerWidth) * 2 - 1,
      -1,
      1,
    );
    const normalizedY = THREE.MathUtils.clamp(
      (clientY / window.innerHeight) * 2 - 1,
      -1,
      1,
    );
    interaction.targetYaw = normalizedX * (reducedMotion ? 0.18 : 0.44);
    interaction.targetPitch = normalizedY * (reducedMotion ? 0.1 : 0.26);
    interaction.targetParallaxX = reducedMotion ? 0 : normalizedX;
    interaction.targetParallaxY = reducedMotion ? 0 : normalizedY;
  };
  const resetPointer = () => {
    interaction.targetYaw = 0;
    interaction.targetPitch = 0;
    interaction.targetParallaxX = 0;
    interaction.targetParallaxY = 0;
  };
  const burnRaycaster = new THREE.Raycaster();
  const burnPointer = new THREE.Vector2();
  const setBurnPoint = (clientX: number, clientY: number) => {
    burnPointer.set(
      (clientX / window.innerWidth) * 2 - 1,
      -(clientY / window.innerHeight) * 2 + 1,
    );
    burnRaycaster.setFromCamera(burnPointer, camera);
    // Three's raycaster includes hidden meshes, even during a crossfade.
    cubeHeatTarget =
      cubeMesh.visible && burnRaycaster.intersectObject(cubeMesh, false).length
        ? 1
        : 0;
    headHeatTarget = headVariants.some(
      (variant) =>
        variant.visible &&
        burnRaycaster.intersectObject(variant, true).length > 0,
    )
      ? 1
      : 0;
    scene.finalEffects?.setBurnPoint(burnRaycaster);
  };
  const setSlowMotion = (active: boolean) => {
    const cssAnimations = root.getAnimations({ subtree: true });
    const videos = Array.from(
      root.querySelectorAll<HTMLVideoElement>('.ambient-video'),
    );
    gsap.killTweensOf(ambient, 'timeScale');
    gsap.to(ambient, {
      timeScale: active ? 0.32 : 1,
      duration: active ? 0.18 : 0.5,
      ease: active ? 'power2.out' : 'power2.inOut',
      overwrite: true,
      onUpdate: () => {
        cssAnimations.forEach((animation) =>
          animation.updatePlaybackRate?.(ambient.timeScale),
        );
        videos.forEach((video) => {
          video.playbackRate = ambient.timeScale;
        });
        ambientTimelines.forEach((timeline) => {
          timeline.timeScale(ambient.timeScale);
        });
      },
    });
  };
  const setBurning = (active: boolean, pressure = 0.7) => {
    burnTarget = active ? 1 : 0;
    if (!active) {
      cubeHeatTarget = 0;
      headHeatTarget = 0;
      scene.finalEffects?.setBurning(false);
    }
    cubeFire.setBurning(active, pressure);
  };

  const setSceneBurning = (active: boolean) => {
    setBurning(active, 1);
    if (active) {
      cubeHeatTarget = 1;
      headHeatTarget = 1;
      scene.finalEffects?.setBurning(true);
    }
  };

  const dispose = () => {
    gsap.killTweensOf(interaction);
    gsap.killTweensOf(ambient);
  };

  return {
    update,
    setPointer,
    resetPointer,
    setBurnPoint,
    setSlowMotion,
    setBurning,
    setSceneBurning,
    dispose,
  };
};
