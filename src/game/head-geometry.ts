import * as THREE from 'three';
import morphGeometryUrl from '../assets/generated/head-morph-v2.bin?url';
import headGeometryUrl from '../assets/generated/trimmed-head-v1.bin?url';

import {
  createBaseMorphGeometry,
  expandMorphGeometry,
  parseArrays,
  parseMorphGeometry,
} from './geometry-format';

const HEAD_TIMEOUT_MS = 8000;

const proceduralHeadTarget = (direction: THREE.Vector3) => {
  const x = direction.x * 1.22;
  const y = direction.y * 1.66 - 0.06;
  const jaw = THREE.MathUtils.smoothstep(-y, 0.35, 1.45);
  const temple = Math.exp(-(((y - 0.62) / 0.52) ** 2));
  let shapedX = x * (1 + jaw * 0.13 - temple * 0.07);
  let z = direction.z * (1 + Math.abs(y) * 0.035);
  if (direction.z > -0.05) {
    const nose = Math.exp(-((shapedX / 0.24) ** 2 + ((y - 0.02) / 0.36) ** 2));
    const leftEye = Math.exp(
      -(((shapedX + 0.38) / 0.22) ** 2 + ((y - 0.34) / 0.14) ** 2),
    );
    const rightEye = Math.exp(
      -(((shapedX - 0.38) / 0.22) ** 2 + ((y - 0.34) / 0.14) ** 2),
    );
    const brow = Math.exp(
      -((Math.abs(shapedX) / 0.64) ** 4 + ((y - 0.49) / 0.13) ** 2),
    );
    const mouth = Math.exp(-((shapedX / 0.56) ** 2 + ((y + 0.48) / 0.1) ** 2));
    const chin = Math.exp(-((shapedX / 0.5) ** 2 + ((y + 0.91) / 0.28) ** 2));
    z +=
      nose * 0.62 -
      (leftEye + rightEye) * 0.16 +
      brow * 0.09 -
      mouth * 0.1 +
      chin * 0.12;
    shapedX +=
      Math.exp(-(((shapedX + 0.15) / 0.72) ** 2 + ((y + 0.05) / 1.25) ** 2)) *
      0.025;
  }
  return new THREE.Vector3(shapedX, y, z);
};

export const createProceduralMorphGeometry = () => {
  const geometry = createBaseMorphGeometry();
  const position = geometry.getAttribute('position');
  const heads = new Float32Array(position.count * 3);
  const seeds = new Float32Array(position.count);
  const direction = new THREE.Vector3();
  for (let index = 0; index < position.count; index += 1) {
    direction.fromBufferAttribute(position, index).normalize();
    heads.set(proceduralHeadTarget(direction).toArray(), index * 3);
    seeds[index] =
      Math.abs(
        Math.sin(
          direction.x * 12.9898 + direction.y * 78.233 + direction.z * 37.719,
        ),
      ) % 1;
  }
  return expandMorphGeometry(geometry, heads, seeds);
};

const loadBinary = async (url: string, signal: AbortSignal) => {
  const response = await fetch(url, { signal });
  if (!response.ok)
    throw new Error(`Unable to load ${url} (${response.status}).`);
  return response.arrayBuffer();
};

export const loadMorphGeometry = async (signal: AbortSignal) =>
  parseMorphGeometry(await loadBinary(morphGeometryUrl, signal));

const loadHeadGeometry = async (signal: AbortSignal) => {
  const { count, arrays } = parseArrays(
    await loadBinary(headGeometryUrl, signal),
    'WHED',
    [3, 3, 2],
  );
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(arrays[0], 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(arrays[1], 3));
  geometry.setAttribute('uv', new THREE.BufferAttribute(arrays[2], 2));
  if (geometry.getAttribute('position').count !== count)
    throw new Error('Head vertex count is invalid.');
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
};

// Keep one mesh for the entire finale, even if the detailed model arrives
// after a switch or explosion. The morph already has a projected head shape.
export const createDeferredHead = (
  morph: THREE.BufferGeometry,
  material: THREE.ShaderMaterial,
) => {
  const placeholder = new THREE.BufferGeometry();
  // The placeholder is disposed independently of the cube's GPU buffers.
  placeholder.setAttribute('position', morph.getAttribute('aHead').clone());
  placeholder.setAttribute('uv', morph.getAttribute('uv').clone());
  placeholder.computeVertexNormals();
  const mesh = new THREE.Mesh(placeholder, material);
  mesh.scale.setScalar(1.18);
  mesh.position.y = -0.48;
  mesh.visible = false;

  const controller = new AbortController();
  let disposed = false;
  const timeout = window.setTimeout(() => controller.abort(), HEAD_TIMEOUT_MS);
  void loadHeadGeometry(controller.signal)
    .then((geometry) => {
      if (controller.signal.aborted) {
        geometry.dispose();
        return;
      }
      mesh.geometry = geometry;
      placeholder.dispose();
    })
    .catch((error: unknown) => {
      if (!disposed)
        console.warn(
          'Head model unavailable; keeping the morph geometry.',
          error,
        );
    })
    .finally(() => window.clearTimeout(timeout));

  return {
    mesh,
    dispose: () => {
      disposed = true;
      window.clearTimeout(timeout);
      controller.abort();
      mesh.geometry.dispose();
    },
  };
};
