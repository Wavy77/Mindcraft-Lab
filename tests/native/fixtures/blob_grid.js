import assert from 'node:assert/strict';
import { detectBlobs } from '../../../src/native/blob_detector.js';

// Orthographic labeled fixtures with optional explicit projection cells.
export function grid(groups, yaw = 0, pitch = 0) {
    const width = 15;
    const rays = Array.from({ length: width ** 2 }, () => ({ type: 'miss' }));
    const blocks = [];
    for (const [material, points] of groups) {
        for (const [x, y, z, column = x + 3, row = 12 - y] of points) {
            assert.ok(column >= 0 && column < width && row >= 0 && row < width);
            const index = row * width + column;
            assert.equal(rays[index].type, 'miss', 'fixture projects two voxels onto the same ray');
            const distance = Math.hypot(x, y, z);
            rays[index] = { type: 'block', block: { x, y, z }, distance };
            blocks.push({ x, y, z, block: material, distance });
        }
    }
    return detectBlobs({ valid: true, grid_width: width, yaw, pitch, observed_at_ms: 1, blocks, rays });
}
