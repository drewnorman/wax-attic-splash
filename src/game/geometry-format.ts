import * as THREE from 'three';

export const GEOMETRY_VERSIONS = { WMOR: 2, WHED: 1 } as const;

export const createBaseMorphGeometry = () =>
  new THREE.BoxGeometry(2.24, 2.24, 2.24, 14, 14, 14);

// WMOR v2 stores one sample per indexed box vertex. The shader and the
// fallback head still need the original triangle order and flat normals.
export const expandMorphGeometry = (
  box: THREE.BoxGeometry,
  heads: Float32Array,
  seeds: Float32Array,
) => {
  box.setAttribute('aHead', new THREE.BufferAttribute(heads, 3));
  box.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 1));
  const geometry = box.toNonIndexed();
  geometry.computeBoundingSphere();
  return geometry;
};

export const parseArrays = (
  buffer: ArrayBuffer,
  magic: keyof typeof GEOMETRY_VERSIONS,
  itemSizes: number[],
) => {
  const headerBytes = 12 + itemSizes.length * 4;
  if (buffer.byteLength < headerBytes)
    throw new Error('Geometry header is truncated.');
  const bytes = new Uint8Array(buffer);
  const actualMagic = String.fromCharCode(...bytes.subarray(0, 4));
  const view = new DataView(buffer);
  const version = view.getUint32(4, true);
  const count = view.getUint32(8, true);
  if (
    actualMagic !== magic ||
    version !== GEOMETRY_VERSIONS[magic] ||
    count === 0
  )
    throw new Error('Geometry header is invalid.');
  const lengths = itemSizes.map((_, index) =>
    view.getUint32(12 + index * 4, true),
  );
  itemSizes.forEach((itemSize, index) => {
    if (lengths[index] !== count * itemSize * Float32Array.BYTES_PER_ELEMENT)
      throw new Error('Geometry array length is invalid.');
  });
  if (
    headerBytes + lengths.reduce((sum, length) => sum + length, 0) !==
    buffer.byteLength
  )
    throw new Error('Geometry file length is invalid.');
  let offset = headerBytes;
  const arrays = lengths.map((length) => {
    const array = new Float32Array(length / Float32Array.BYTES_PER_ELEMENT);
    for (let index = 0; index < array.length; index += 1)
      array[index] = view.getFloat32(
        offset + index * Float32Array.BYTES_PER_ELEMENT,
        true,
      );
    offset += length;
    for (const value of array)
      if (!Number.isFinite(value))
        throw new Error('Geometry contains non-finite values.');
    return array;
  });
  return { count, arrays };
};

export const parseMorphGeometry = (buffer: ArrayBuffer) => {
  const { count, arrays } = parseArrays(buffer, 'WMOR', [3, 1]);
  const box = createBaseMorphGeometry();
  if (box.getAttribute('position').count !== count)
    throw new Error('Morph topology does not match the runtime box.');
  return expandMorphGeometry(box, arrays[0], arrays[1]);
};
