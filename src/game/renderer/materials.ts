import * as THREE from 'three';
import type { ChapterState } from '../state';
import type { RenderInteraction } from './interaction';
import {
  vertexShader,
  headVertexShader,
  fragmentShader,
  sludgeVertexShader,
  sludgeFragmentShader,
} from '../shaders';

export const createSceneMaterials = (state: ChapterState) => {
  const fallbackTexture = new THREE.DataTexture(
    new Uint8Array([72, 86, 67, 255]),
    1,
    1,
  );
  fallbackTexture.needsUpdate = true;
  fallbackTexture.colorSpace = THREE.SRGBColorSpace;

  // The cube and head share the same light rig and animation clock.
  const lighting = {
    uKeyDirection: {
      value: new THREE.Vector3(state.keyX, state.keyY, state.keyZ),
    },
    uKeyIntensity: { value: state.keyIntensity },
    uFillIntensity: { value: state.fillIntensity },
    uRimIntensity: { value: state.rimIntensity },
    uSpecular: { value: state.specular },
  };
  const shared = {
    ...lighting,
    uTime: { value: 0 },
    uColorPhase: { value: state.colorPhase },
    uTexture: { value: fallbackTexture as THREE.Texture },
    uGlitch: { value: 0 },
    uGlitchSeed: { value: 0 },
  };
  const meshUniforms = {
    ...shared,
    uMorph: { value: state.morph },
    uWarp: { value: state.warp },
    uChaos: { value: state.chaos },
    uBurn: { value: 0 },
    uOpacity: { value: state.cubeOpacity },
  };
  const meshMaterial = new THREE.ShaderMaterial({
    uniforms: meshUniforms,
    vertexShader,
    fragmentShader,
    side: THREE.DoubleSide,
    transparent: true,
  });
  const headUniforms = {
    ...shared,
    uMorph: { value: 1 },
    uWarp: { value: state.warp },
    uHeadWarp: { value: state.headWarp },
    uChaos: { value: state.chaos },
    uBurn: { value: 0 },
    uOpacity: { value: state.headOpacity },
    uFinalMorph: { value: 0 },
    uTear: { value: 0 },
  };
  const headMaterial = new THREE.ShaderMaterial({
    uniforms: headUniforms,
    vertexShader: headVertexShader,
    fragmentShader,
    side: THREE.DoubleSide,
    transparent: true,
  });
  const sludgeUniforms = {
    uTime: { value: 0 },
    uIntensity: { value: state.sludge },
  };
  const sludgeMaterial = new THREE.ShaderMaterial({
    uniforms: sludgeUniforms,
    vertexShader: sludgeVertexShader,
    fragmentShader: sludgeFragmentShader,
    transparent: true,
    depthWrite: false,
  });

  const skullMaterials: THREE.ShaderMaterial[] = [];
  let skullTexture: THREE.Texture | null = null;
  const setTexture = (image: HTMLImageElement, maxAnisotropy: number) => {
    const texture = new THREE.Texture(image);
    texture.needsUpdate = true;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.MirroredRepeatWrapping;
    texture.wrapT = THREE.MirroredRepeatWrapping;
    texture.anisotropy = Math.min(8, maxAnisotropy);
    shared.uTexture.value = texture;
    skullTexture = texture.clone();
    skullTexture.needsUpdate = true;
    fallbackTexture.dispose();
    return texture;
  };

  const bindSkull = (skull: THREE.Group) => {
    const materials: unknown = skull.userData.materials;
    if (!Array.isArray(materials)) return;
    for (const material of materials) {
      if (!(material instanceof THREE.ShaderMaterial)) continue;
      Object.assign(material.uniforms, lighting, {
        uGlitchSeed: shared.uGlitchSeed,
        uOpacity: headUniforms.uOpacity,
        uFinalMorph: headUniforms.uFinalMorph,
        uTear: headUniforms.uTear,
      });
      material.uniforms.uTexture.value = skullTexture ?? fallbackTexture;
      skullMaterials.push(material);
    }
  };

  let glitchIntensity = 0;
  let glitchSeed = 0;
  let glitchEndsAt = 0;
  let nextGlitchAt = 0;

  const update = (
    time: number,
    interaction: RenderInteraction,
    reducedMotion: boolean,
    finalGlitchBoost: number,
    finalMorph: { intensity: number; tear: number },
  ) => {
    const { burnIntensity, cubeHeat, headHeat } = interaction;
    shared.uTime.value = time;
    meshUniforms.uMorph.value = state.morph;
    meshUniforms.uWarp.value = state.warp + cubeHeat * 0.48;
    meshUniforms.uChaos.value = state.chaos + cubeHeat * 1.15;
    const colorPhase =
      state.hueCycleRate > 0.001
        ? Math.sin(
            (time * state.hueCycleRate + state.colorPhase) * Math.PI * 2,
          ) *
            0.5 +
          0.5
        : state.colorPhase;
    const effectiveGlitchStrength = state.glitchStrength + finalGlitchBoost;
    const effectiveGlitchRate = state.glitchRate + finalGlitchBoost * 2.5;
    if (
      effectiveGlitchStrength > 0.01 &&
      effectiveGlitchRate > 0.01 &&
      time >= nextGlitchAt
    ) {
      glitchSeed = Math.random() * 1000;
      glitchIntensity = effectiveGlitchStrength * (0.72 + Math.random() * 0.38);
      glitchEndsAt = time + 0.034 + Math.random() * 0.036;
      const baseInterval = 1 / effectiveGlitchRate;
      nextGlitchAt = time + baseInterval * (0.62 + Math.random() * 1.4);
    }
    if (time >= glitchEndsAt) glitchIntensity = 0;
    if (effectiveGlitchStrength <= 0.01) {
      glitchIntensity = 0;
      nextGlitchAt = time + 0.18;
    }
    shared.uColorPhase.value = colorPhase;
    meshUniforms.uBurn.value = Math.min(1, burnIntensity * 0.62 + cubeHeat);
    shared.uGlitch.value = glitchIntensity;
    shared.uGlitchSeed.value = glitchSeed;
    meshUniforms.uOpacity.value = state.cubeOpacity;
    headUniforms.uWarp.value = state.warp;
    headUniforms.uHeadWarp.value = state.headWarp + headHeat * 0.12;
    headUniforms.uChaos.value = state.chaos + headHeat * 0.7;
    headUniforms.uBurn.value = Math.min(1, burnIntensity * 0.5 + headHeat);
    headUniforms.uOpacity.value = state.headOpacity;
    headUniforms.uFinalMorph.value = finalMorph.intensity;
    headUniforms.uTear.value = finalMorph.tear;
    const sweep = time * (1.15 + state.lightSweep * 1.8);
    lighting.uKeyDirection.value.set(
      state.keyX + Math.sin(sweep) * state.lightSweep * 0.62,
      state.keyY + Math.cos(sweep * 0.73) * state.lightSweep * 0.25,
      state.keyZ,
    );
    const restless =
      1 +
      Math.sin(time * 7.1) * state.lightSweep * 0.07 +
      Math.sin(time * 3.7) * state.lightSweep * 0.05;
    lighting.uKeyIntensity.value = state.keyIntensity * restless;
    lighting.uFillIntensity.value = state.fillIntensity;
    lighting.uRimIntensity.value = state.rimIntensity;
    lighting.uSpecular.value = state.specular;
    for (const { uniforms } of skullMaterials) {
      uniforms.uTime.value = reducedMotion ? 0 : time;
      uniforms.uWarp.value = reducedMotion ? 0 : 0.055;
      uniforms.uHeat.value = reducedMotion ? 0 : headHeat;
      uniforms.uGlitch.value = reducedMotion ? 0 : glitchIntensity;
    }
    sludgeUniforms.uTime.value = time;
    sludgeUniforms.uIntensity.value = state.sludge;
  };

  const dispose = () => {
    meshMaterial.dispose();
    headMaterial.dispose();
    sludgeMaterial.dispose();
    skullMaterials.forEach((material) => material.dispose());
    skullTexture?.dispose();
    shared.uTexture.value.dispose();
  };

  return {
    meshMaterial,
    headMaterial,
    sludgeMaterial,
    bindSkull,
    setTexture,
    get skullTexture() {
      return skullTexture;
    },
    update,
    dispose,
  };
};
