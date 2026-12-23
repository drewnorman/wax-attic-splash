import * as THREE from 'three';
import type { AmbientState, ChapterState } from '../state';
import type { RenderInteraction } from './interaction';
import type { RenderScene } from './scene';

export const createSceneFrame = (
  scene: RenderScene,
  state: ChapterState,
  ambient: AmbientState,
) => {
  const {
    camera,
    modelGroup,
    contentPivot,
    effectsGroup,
    depthField,
    sludgePlane,
    headVariants,
    cubeMesh,
    materials,
  } = scene;
  const emptyMorph = { intensity: 0, tear: 0 };
  let spinX = 0;
  let spinY = 0;
  let spinZ = 0;
  let renderedFov = camera.fov;
  let nextShowcaseAt = 4 + Math.random() * 4;
  let showcaseStartedAt = -1;
  let showcaseDuration = 0;
  let showcaseAxis = 'y';
  const showcaseAxisWorld = new THREE.Vector3();
  const showcaseAxisLocal = new THREE.Vector3();
  const inverseModelQuaternion = new THREE.Quaternion();

  const resetShowcase = (reschedule = true) => {
    showcaseStartedAt = -1;
    contentPivot.quaternion.identity();
    if (reschedule) nextShowcaseAt = ambient.sceneTime + 4 + Math.random() * 4;
  };

  const updateShowcase = (time: number, allowed: boolean) => {
    if (!allowed) {
      if (showcaseStartedAt >= 0) resetShowcase();
      return;
    }
    if (showcaseStartedAt < 0) {
      if (time < nextShowcaseAt) return;
      showcaseStartedAt = time;
      showcaseDuration = 0.65 + Math.random() * 0.25;
      showcaseAxis = Math.random() < 0.5 ? 'x' : 'y';
    }
    const progress = THREE.MathUtils.clamp(
      (time - showcaseStartedAt) / showcaseDuration,
      0,
      1,
    );
    const eased =
      progress < 0.5
        ? 4 * progress * progress * progress
        : 1 - (-2 * progress + 2) ** 3 / 2;
    showcaseAxisWorld.set(
      showcaseAxis === 'x' ? 1 : 0,
      showcaseAxis === 'y' ? 1 : 0,
      0,
    );
    inverseModelQuaternion.copy(modelGroup.quaternion).invert();
    showcaseAxisLocal
      .copy(showcaseAxisWorld)
      .applyQuaternion(inverseModelQuaternion)
      .normalize();
    contentPivot.quaternion.setFromAxisAngle(
      showcaseAxisLocal,
      eased * Math.PI * 2,
    );
    if (progress >= 1) resetShowcase();
  };

  const update = (
    delta: number,
    interaction: RenderInteraction,
    viewportScale: number,
    reducedMotion: boolean,
  ) => {
    const { cubeHeat, headHeat } = interaction;
    const { finalEffects, skull } = scene;
    const time = ambient.sceneTime;
    const finalGlitchBoost =
      finalEffects?.update(delta * ambient.timeScale) ?? 0;
    updateShowcase(time, !reducedMotion && !!finalEffects?.canShowcase());

    if (skull?.variant.visible) {
      const { variant, basePosition, baseRotation } = skull;
      const motion = finalEffects?.isActive() && !reducedMotion ? 1 : 0;
      variant.position.set(
        basePosition.x + Math.sin(time * 0.53) * 0.035 * motion,
        basePosition.y + Math.sin(time * 0.84) * 0.045 * motion,
        basePosition.z,
      );
      variant.rotation.set(
        baseRotation.x + Math.sin(time * 0.66) * 0.055 * motion,
        baseRotation.y + Math.sin(time * 0.49) * 0.085 * motion,
        baseRotation.z + Math.cos(time * 0.58) * 0.025 * motion,
      );
    }

    materials.update(
      time,
      interaction,
      reducedMotion,
      finalGlitchBoost,
      finalEffects?.getMorphState() ?? emptyMorph,
    );
    cubeMesh.visible = state.cubeOpacity > 0.004;
    if (
      !(finalEffects?.isActive() ?? false) &&
      !(finalEffects?.isFragmented() ?? false)
    ) {
      headVariants.forEach((variant, index) => {
        variant.visible = index === 0 && state.headOpacity > 0.004;
      });
    }
    spinX += delta * state.rotationRate * (0.43 + cubeHeat * 1.6);
    spinY += delta * state.rotationRate * (1 + cubeHeat * 3.8);
    spinZ += delta * state.rotationRate * (0.16 + cubeHeat * 1.25);
    modelGroup.rotation.set(
      state.baseRotX +
        spinX * state.spinMix +
        Math.sin(time * 0.41) * state.idlePitch +
        interaction.pitch,
      state.baseRotY +
        spinY * state.spinMix +
        Math.sin(time * 0.58) * state.idleYaw +
        interaction.yaw,
      state.baseRotZ +
        spinZ * state.spinMix +
        Math.cos(time * 0.33) * state.idleRoll,
    );
    const heatShake = cubeHeat * 0.16 + headHeat * 0.13;
    modelGroup.position.set(
      Math.sin(time * 31) * (state.shake + heatShake),
      Math.cos(time * 27) * (state.shake + heatShake),
      Math.sin(time * 23) * (state.shake + heatShake) * 0.55,
    );
    camera.position.set(
      Math.sin(time * 0.19) * state.cameraDrift,
      Math.cos(time * 0.16) * state.cameraDrift * 0.55,
      state.cameraZ,
    );
    if (Math.abs(renderedFov - state.cameraFov) > 0.001) {
      renderedFov = state.cameraFov;
      camera.fov = renderedFov;
      camera.updateProjectionMatrix();
    }
    const basePerspective = Math.tan(THREE.MathUtils.degToRad(38 / 2)) * 7;
    const currentPerspective =
      Math.tan(THREE.MathUtils.degToRad(state.cameraFov / 2)) * state.cameraZ;
    // Fade the larger opening scale out with the chapter, including direct jumps.
    const wide = THREE.MathUtils.smoothstep(camera.aspect, 1, 1.5);
    modelGroup.scale.setScalar(
      ((viewportScale * currentPerspective) / basePerspective) *
        (state.modelScale + wide * state.wideScaleBoost),
    );
    effectsGroup.position.copy(modelGroup.position);
    effectsGroup.scale.copy(modelGroup.scale);
    sludgePlane.position.set(
      interaction.parallaxX * -0.08,
      interaction.parallaxY * 0.06,
      -3.5 - state.fieldForm * 0.28,
    );
    depthField.setParallax(interaction.parallaxX, interaction.parallaxY);
    depthField.update(time);
  };

  return { update, resetShowcase };
};
