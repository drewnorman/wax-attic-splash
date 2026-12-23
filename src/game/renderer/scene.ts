import * as THREE from 'three';
import type { ChapterState } from '../state';
import type { BootAssets } from '../loader';
import { QUALITY_TIERS } from '../quality';
import {
  createDeferredHead,
  createProceduralMorphGeometry,
} from '../head-geometry';
import { createDepthField } from '../depth-field';
import { createCubeFireEmitter } from '../cube-fire';
import { createSceneMaterials } from './materials';

type FinalEffects = ReturnType<
  (typeof import('../finale-effects'))['createFinalSceneEffects']
>;

const prepareSkull = (variant: THREE.Group) => {
  const bounds = new THREE.Box3().setFromObject(variant);
  variant.position.y += bounds.getSize(new THREE.Vector3()).y * 0.15;
  return {
    variant,
    basePosition: variant.position.clone(),
    baseRotation: variant.rotation.clone(),
  };
};

export const createRenderScene = async (
  canvas: HTMLCanvasElement,
  state: ChapterState,
  root: HTMLElement,
  assets: BootAssets,
) => {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setClearColor(0x000000, 0);
  const world = new THREE.Scene();
  world.fog = new THREE.FogExp2(0x020503, 0.075);
  const camera = new THREE.PerspectiveCamera(
    38,
    window.innerWidth / window.innerHeight,
    0.1,
    100,
  );
  camera.position.z = 7;

  const materials = createSceneMaterials(state);
  const cubeMesh = new THREE.Mesh(
    (await assets.morph) ?? createProceduralMorphGeometry(),
    materials.meshMaterial,
  );
  const modelGroup = new THREE.Group();
  const contentPivot = new THREE.Group();
  const effectsGroup = new THREE.Group();
  modelGroup.rotation.set(-0.18, -0.38, 0.04);
  contentPivot.add(cubeMesh);
  modelGroup.add(contentPivot);
  world.add(modelGroup, effectsGroup);
  const cubeFire = createCubeFireEmitter(contentPivot);
  const sludgePlane = new THREE.Mesh(
    new THREE.PlaneGeometry(14, 9),
    materials.sludgeMaterial,
  );
  sludgePlane.position.z = -3.5;
  world.add(sludgePlane);
  const depthField = createDepthField(world, state);
  const image = await assets.texture;
  if (image) {
    depthField.setTexture(
      materials.setTexture(image, renderer.capabilities.getMaxAnisotropy()),
    );
  }

  // The finale may finish loading after a chapter or quality change.
  const settings = {
    quality: QUALITY_TIERS.high,
    reducedMotion: false,
    finaleActive: false,
  };
  const headVariants: THREE.Object3D[] = [];
  let head: ReturnType<typeof createDeferredHead> | undefined;
  let skull: ReturnType<typeof prepareSkull> | undefined;
  let finalEffects: FinalEffects | null = null;
  let finalePromise: Promise<void> | null = null;
  let destroyed = false;
  const preloadFinale = () => {
    if (finalePromise) return finalePromise;
    if (destroyed) return Promise.resolve();
    head = createDeferredHead(cubeMesh.geometry, materials.headMaterial);
    headVariants.push(head.mesh);
    contentPivot.add(head.mesh);
    finalePromise = import('../finale-effects')
      .then(({ createProceduralSkull, createFinalSceneEffects }) => {
        if (destroyed) return;
        skull = prepareSkull(createProceduralSkull());
        materials.bindSkull(skull.variant);
        headVariants.push(skull.variant);
        contentPivot.add(skull.variant);
        finalEffects = createFinalSceneEffects(
          effectsGroup,
          contentPivot,
          headVariants,
          root,
          camera,
        );
        if (materials.skullTexture)
          finalEffects.setTexture(materials.skullTexture);
        finalEffects.setQuality(settings.quality);
        finalEffects.setReducedMotion(settings.reducedMotion);
        finalEffects.setActive(settings.finaleActive);
        finalEffects.resize();
      })
      .catch((error: unknown) => {
        console.warn(
          'Finale effects unavailable; keeping the base head.',
          error,
        );
      });
    return finalePromise;
  };

  const dispose = () => {
    if (destroyed) return;
    destroyed = true;
    finalEffects?.dispose();
    cubeFire.dispose();
    cubeMesh.geometry.dispose();
    head?.dispose();
    sludgePlane.geometry.dispose();
    depthField.dispose();
    // The two rows of teeth share one geometry.
    const geometries = new Set<THREE.BufferGeometry>();
    skull?.variant.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        geometries.add((child as THREE.Mesh<THREE.BufferGeometry>).geometry);
      }
    });
    geometries.forEach((geometry) => geometry.dispose());
    materials.dispose();
    renderer.dispose();
  };

  return {
    renderer,
    world,
    camera,
    settings,
    materials,
    modelGroup,
    contentPivot,
    effectsGroup,
    cubeMesh,
    cubeFire,
    sludgePlane,
    depthField,
    headVariants,
    get skull() {
      return skull;
    },
    get finalEffects() {
      return finalEffects;
    },
    preloadFinale,
    dispose,
  };
};

export type RenderScene = Awaited<ReturnType<typeof createRenderScene>>;
