import * as THREE from 'three';
import { QUALITY_TIERS } from '../quality';

export type FinalePhase = 'calm' | 'burst' | 'hold' | 'reassemble';
const maxFragments = QUALITY_TIERS.high.finaleFragments;
const FRAGMENT_STEP = 1 / 12;
export const createFragments = (
  contentPivot: THREE.Group,
  camera: THREE.PerspectiveCamera,
  dummy: THREE.Object3D,
  initialHead: THREE.Object3D,
) => {
  const fragmentGeometry = new THREE.BoxGeometry(0.075, 0.075, 0.075);
  const fragmentBaseColor = new THREE.Color(0x8446a8);
  const fragmentBurnColor = new THREE.Color(0xffb52e);
  const fragmentMaterial = new THREE.MeshBasicMaterial({
    color: fragmentBaseColor,
    transparent: true,
  });
  const fragments = new THREE.InstancedMesh(
    fragmentGeometry,
    fragmentMaterial,
    maxFragments,
  );
  fragments.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  fragments.visible = false;
  fragments.frustumCulled = false;
  contentPivot.add(fragments);
  const collectOrigins = (variant: THREE.Object3D) => {
    const candidates: THREE.Vector3[] = [];
    contentPivot.updateMatrixWorld(true);
    const inverseModel = new THREE.Matrix4()
      .copy(contentPivot.matrixWorld)
      .invert();
    variant.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      const geometry = (child as THREE.Mesh<THREE.BufferGeometry>).geometry;
      if (!geometry.getAttribute('position')) return;
      const positions = geometry.getAttribute('position');
      const matrix = new THREE.Matrix4().multiplyMatrices(
        inverseModel,
        child.matrixWorld,
      );
      const stride = Math.max(1, Math.floor(positions.count / maxFragments));
      for (let index = 0; index < positions.count; index += stride) {
        candidates.push(
          new THREE.Vector3()
            .fromBufferAttribute(positions, index)
            .applyMatrix4(matrix),
        );
      }
    });
    if (!candidates.length) candidates.push(new THREE.Vector3());
    return Array.from({ length: maxFragments }, (_, index) =>
      candidates[
        Math.floor((index * candidates.length) / maxFragments) %
          candidates.length
      ].clone(),
    );
  };
  let origins = collectOrigins(initialHead);
  const fragmentState = origins.map((origin) => ({
    position: origin.clone(),
    velocity: new THREE.Vector3(),
    reassembleFrom: origin.clone(),
    rotation: new THREE.Euler(),
  }));
  let fragmentAccumulator = 0;
  let fragmentBurnTarget = 0;
  let fragmentBurnIntensity = 0;

  const reset = () => {
    fragmentAccumulator = 0;
    fragmentBurnTarget = 0;
    fragmentBurnIntensity = 0;
    fragmentMaterial.color.copy(fragmentBaseColor);
    fragmentMaterial.opacity = 1;
    fragments.position.x = 0;
    fragments.visible = false;
    fragmentState.forEach((piece, index) => {
      piece.position.copy(origins[index]);
      piece.rotation.set(0, 0, 0);
    });
  };

  const explode = (variant: THREE.Object3D, centerOnMobile: boolean) => {
    fragments.visible = true;
    origins = collectOrigins(variant);
    fragments.position.x = 0;
    if (centerOnMobile && window.innerWidth <= 720) {
      contentPivot.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      let minX = Infinity;
      let maxX = -Infinity;
      origins.forEach((origin) => {
        const projectedX = origin
          .clone()
          .applyMatrix4(contentPivot.matrixWorld)
          .project(camera).x;
        minX = Math.min(minX, projectedX);
        maxX = Math.max(maxX, projectedX);
      });
      const projectedOrigin = new THREE.Vector3()
        .applyMatrix4(contentPivot.matrixWorld)
        .project(camera).x;
      const projectedUnitX = new THREE.Vector3(1, 0, 0)
        .applyMatrix4(contentPivot.matrixWorld)
        .project(camera).x;
      const unitsToNdc = projectedUnitX - projectedOrigin;
      if (
        Number.isFinite(minX) &&
        Number.isFinite(maxX) &&
        Math.abs(unitsToNdc) > 0.0001
      )
        fragments.position.x = -((minX + maxX) * 0.5) / unitsToNdc;
    }
    fragmentState.forEach((piece, index) =>
      piece.position.copy(origins[index]),
    );
    for (let index = 0; index < fragments.count; index += 1) {
      const piece = fragmentState[index];
      piece.position.copy(origins[index]);
      piece.velocity
        .copy(origins[index])
        .normalize()
        .multiplyScalar(2.45 + Math.random() * 3.35);
      piece.velocity.x += (Math.random() - 0.5) * 2;
      piece.velocity.y += 1.8 + Math.random() * 2.8;
      if (index % 4 === 0) piece.velocity.z += 0.65 + Math.random() * 0.85;
      piece.rotation.set(
        Math.random() * 3,
        Math.random() * 3,
        Math.random() * 3,
      );
    }
  };

  const update = (
    safeDelta: number,
    phase: FinalePhase,
    rawProgress: number,
  ) => {
    fragmentBurnIntensity = THREE.MathUtils.lerp(
      fragmentBurnIntensity,
      fragmentBurnTarget,
      1 -
        Math.exp(
          -safeDelta * (fragmentBurnTarget > fragmentBurnIntensity ? 14 : 3.5),
        ),
    );
    fragmentMaterial.color.lerpColors(
      fragmentBaseColor,
      fragmentBurnColor,
      fragmentBurnIntensity,
    );
    fragmentMaterial.opacity = 0.86 + fragmentBurnIntensity * 0.14;
    fragmentAccumulator = Math.min(
      fragmentAccumulator + safeDelta,
      FRAGMENT_STEP * 2,
    );
    if (!fragments.visible || fragmentAccumulator < FRAGMENT_STEP) return false;
    fragmentAccumulator -= FRAGMENT_STEP;
    const reassemblyProgress =
      phase === 'reassemble'
        ? Math.floor(THREE.MathUtils.clamp(rawProgress, 0, 1) * 7) / 7
        : 0;
    for (let index = 0; index < fragments.count; index += 1) {
      const piece = fragmentState[index];
      if (phase === 'burst') {
        piece.velocity.y -= 7.4 * FRAGMENT_STEP;
        piece.position.addScaledVector(piece.velocity, FRAGMENT_STEP);
        if (piece.position.y < -2.1) {
          piece.position.y = -2.1;
          if (piece.velocity.y < 0) piece.velocity.y *= -0.28;
          piece.velocity.x *= 0.78;
          piece.velocity.z *= 0.78;
        }
        piece.rotation.x += FRAGMENT_STEP * (2 + (index % 7));
        piece.rotation.y += FRAGMENT_STEP * (1.5 + (index % 5));
      } else if (phase === 'reassemble') {
        piece.position.lerpVectors(
          piece.reassembleFrom,
          origins[index],
          reassemblyProgress,
        );
        piece.rotation.x *= 1 - reassemblyProgress;
        piece.rotation.y *= 1 - reassemblyProgress;
      }
      dummy.position.copy(piece.position);
      dummy.rotation.copy(piece.rotation);
      dummy.scale.setScalar(
        (0.75 + (index % 6) * 0.08) *
          (1 + fragmentBurnIntensity * (0.08 + (index % 3) * 0.035)),
      );
      dummy.updateMatrix();
      fragments.setMatrixAt(index, dummy.matrix);
    }
    fragments.instanceMatrix.needsUpdate = true;
    return true;
  };
  return {
    reset,
    explode,
    update,
    beginReassembly: () => {
      fragmentState.forEach((piece) =>
        piece.reassembleFrom.copy(piece.position),
      );
    },
    hide: () => {
      fragments.visible = false;
      fragments.position.x = 0;
    },
    setCount: (count: number) => {
      fragments.count = count;
    },
    setBurnPoint: (raycaster: THREE.Raycaster) => {
      fragmentBurnTarget =
        fragments.visible && raycaster.intersectObject(fragments, false).length
          ? 1
          : 0;
    },
    setBurning: (burning: boolean) => {
      fragmentBurnTarget = burning ? 1 : 0;
    },
    setTexture: (texture: THREE.Texture) => {
      fragmentMaterial.map = texture;
      fragmentMaterial.color.copy(fragmentBaseColor);
      fragmentMaterial.needsUpdate = true;
    },
    isFragmented: () => fragments.visible,
    dispose: () => {
      fragments.removeFromParent();
      fragments.dispose();
      fragmentGeometry.dispose();
      fragmentMaterial.dispose();
    },
  };
};
