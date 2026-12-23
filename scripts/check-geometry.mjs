import assert from 'node:assert/strict';
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  generateGeometry,
  HEAD_FILE,
  MORPH_FILE,
  sampleMorph,
} from './geometry-pipeline.mjs';
import {
  createBaseMorphGeometry,
  parseMorphGeometry,
} from '../src/game/geometry-format.ts';

const temporary = await mkdtemp(path.join(tmpdir(), 'wax-attic-geometry-'));
const fitted = await generateGeometry(temporary);
const tracked = path.resolve(import.meta.dirname, '../src/assets/generated');
for (const file of [MORPH_FILE, HEAD_FILE]) {
  const digest = async (directory) =>
    createHash('sha256')
      .update(await readFile(path.join(directory, file)))
      .digest('hex');
  const [expected, actual] = await Promise.all([
    digest(tracked),
    digest(temporary),
  ]);
  if (expected !== actual)
    throw new Error(`${file} is stale. Run yarn generate:geometry.`);
  console.log(`${file} ${actual}`);
}

// Check the runtime decoder against an independent raycast for every corner
// of every triangle, including repeated vertices at box edges and UV seams.
const binary = await readFile(path.join(temporary, MORPH_FILE));
const expanded = parseMorphGeometry(
  binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength),
);
const triangles = createBaseMorphGeometry().toNonIndexed();
const reference = sampleMorph(fitted, triangles);
assert.deepStrictEqual(expanded.getAttribute('aHead').array, reference.head);
assert.deepStrictEqual(expanded.getAttribute('aSeed').array, reference.seeds);
for (const name of ['position', 'normal', 'uv']) {
  assert.deepStrictEqual(
    expanded.getAttribute(name).array,
    triangles.getAttribute(name).array,
  );
}
console.log(`Verified ${reference.seeds.length} expanded morph vertices.`);
