import assert from 'node:assert/strict';
import test from 'node:test';
import { blobHighlightCommand, patchHighlightCommand, rootFromBlobId } from '../public/blob-highlight-command.js';

const dimension = 'minecraft:overworld';
const root = { x: -3, y: 64, z: -9 };

test('copies a detected root or a graph occurrence with one-based, deduplicated links', () => {
  assert.deepEqual(rootFromBlobId('minecraft:oak_log@-3,64,-9'), root);
  assert.equal(blobHighlightCommand(dimension, [root]), '/highlight graph minecraft:overworld -3,64,-9 -');
  const other = { x: -2, y: 69, z: -12 };
  const top = { x: -2, y: 70, z: -12 };
  assert.equal(blobHighlightCommand(dimension, [root, other, top], [{ from: 2, to: 0 }, { from: 0, to: 2 }, { from: 1, to: 2 }]),
    '/highlight graph minecraft:overworld -3,64,-9;-2,69,-12;-2,70,-12 3-1,2-3');
});

test('rejects roots or edges that cannot be represented by the client command', () => {
  assert.equal(rootFromBlobId('minecraft:oak_log'), null);
  assert.equal(blobHighlightCommand(dimension, [null]), null);
  assert.equal(blobHighlightCommand(dimension, [root, root]), null);
  assert.equal(blobHighlightCommand(dimension, [root], [{ from: 0, to: 1 }]), null);
  assert.equal(blobHighlightCommand(dimension, [root], [{ from: 0, to: 0 }]), null);
  assert.equal(blobHighlightCommand(dimension, [{ ...root, x: 2147483648 }]), null);
  assert.equal(blobHighlightCommand('minecraft:overworld; invalid', [root]), null);
  assert.equal(blobHighlightCommand(`test:${'x'.repeat(250)}`, [root]), null);
});

test('copies compact world-space line and ring previews', () => {
  const anchor = { x: -2.5, y: 64.25, z: -8.5 };
  const line = { shape: 'line', anchor, direction: { x: 0, y: 1, z: 0 }, size: 2.5 };
  const ring = { shape: 'ring', anchor, plane: 'xz', size: 4 };
  assert.equal(patchHighlightCommand(dimension, line), '/highlight patch minecraft:overworld line -2.5,64.25,-8.5 0,1,0 2.5');
  assert.equal(patchHighlightCommand(dimension, ring), '/highlight patch minecraft:overworld ring -2.5,64.25,-8.5 xz 4');
  assert.equal(patchHighlightCommand(dimension, { ...line, direction: { x: 0, y: 0, z: 0 } }), null);
  assert.equal(patchHighlightCommand(dimension, { ...ring, size: 65 }), null);
  assert.equal(patchHighlightCommand(dimension, { ...ring, plane: 'y' }), null);
});
