import Vec3 from 'vec3';

export const PORTAL_FACING_TO_ROT = Object.freeze({
    '-X': 0,
    '-Z': 90,
    '+X': 180,
    '+Z': 270,
});

export const HORIZONTAL_DIRECTIONS = Object.freeze([
    { name: '-X', dx: -1, dz: 0 },
    { name: '+X', dx: 1, dz: 0 },
    { name: '-Z', dx: 0, dz: -1 },
    { name: '+Z', dx: 0, dz: 1 },
]);

const AIR_BLOCKS = new Set([
    'air',
    'cave_air',
    'void_air',
    'short_grass',
    'tall_grass',
    'grass',
    'fern',
    'dead_bush',
    'snow',
]);

function posKey(pos) {
    return `${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}`;
}

function clonePosition(pos) {
    return {
        x: Math.floor(pos.x),
        y: Math.floor(pos.y),
        z: Math.floor(pos.z),
    };
}

function offsetPosition(pos, dx = 0, dy = 0, dz = 0) {
    return {
        x: Math.floor(pos.x + dx),
        y: Math.floor(pos.y + dy),
        z: Math.floor(pos.z + dz),
    };
}

function toVec3(pos) {
    return new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z));
}

function distance(left, right) {
    const dx = left.x - right.x;
    const dy = left.y - right.y;
    const dz = left.z - right.z;
    return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function blockLevel(block) {
    const props = typeof block?.getProperties === 'function' ? block.getProperties() : null;
    if (typeof props?.level === 'number') {
        return props.level;
    }
    if (typeof block?.metadata === 'number') {
        return block.metadata;
    }
    return null;
}

export function isLavaSourceBlock(block) {
    if (!block || block.name !== 'lava') {
        return false;
    }
    const level = blockLevel(block);
    return level == null || level === 0;
}

function isAirLike(block) {
    return !block || AIR_BLOCKS.has(block.name);
}

function isHazard(block) {
    return block?.name === 'lava' || block?.name === 'fire' || block?.name === 'magma_block';
}

function isSolidSupport(block) {
    if (!block || isAirLike(block) || isHazard(block) || block.name === 'water') {
        return false;
    }
    if (block.boundingBox) {
        return block.boundingBox !== 'empty';
    }
    return true;
}

function getBlockAt(bot, pos) {
    return bot?.blockAt?.(toVec3(pos)) || { name: 'air', position: clonePosition(pos) };
}

function isStandable(bot, feetPosition) {
    const feet = getBlockAt(bot, feetPosition);
    const head = getBlockAt(bot, offsetPosition(feetPosition, 0, 1, 0));
    const support = getBlockAt(bot, offsetPosition(feetPosition, 0, -1, 0));
    return isAirLike(feet) && isAirLike(head) && isSolidSupport(support);
}

function formatCoord(pos) {
    return `[${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}]`;
}

export function formatPin(pin) {
    return formatCoord(pin);
}

export function formatPortalAnchorLine(line = []) {
    return line.map(formatCoord).join(' -> ');
}

export function rotate90Direction(directionName) {
    switch (directionName) {
        case '-X': return '-Z';
        case '-Z': return '+X';
        case '+X': return '+Z';
        case '+Z': return '-X';
        default: return null;
    }
}

function directionVector(directionName) {
    return HORIZONTAL_DIRECTIONS.find(direction => direction.name === directionName) || null;
}

function axisStep(axis) {
    return axis === 'x'
        ? { dx: 1, dy: 0, dz: 0 }
        : { dx: 0, dy: 0, dz: 1 };
}

function candidateAnchorDirections(axis) {
    return axis === 'x' ? ['-Z', '+Z'] : ['-X', '+X'];
}

function lineSortValue(pos, helperDirection) {
    const helper = directionVector(helperDirection);
    return pos.x * helper.dx + pos.z * helper.dz;
}

function normalizeIgnored(ignored = []) {
    return new Set([...ignored].map((pos) => {
        if (typeof pos !== 'string') {
            return posKey(pos);
        }
        const match = pos.match(/-?\d+/g);
        if (match?.length >= 3) {
            return `${Number.parseInt(match[0], 10)},${Number.parseInt(match[1], 10)},${Number.parseInt(match[2], 10)}`;
        }
        return pos;
    }));
}

export function getSourceLavaBlocks(bot, searchRange = 48, count = 512) {
    const positions = bot?.findBlocks?.({
        matching: (block) => isLavaSourceBlock(block),
        maxDistance: searchRange,
        count,
    }) || [];
    return positions
        .map(position => getBlockAt(bot, position))
        .filter(isLavaSourceBlock);
}

export function findNearestSourceLava(bot, options = {}) {
    const searchRange = Number.parseInt(options.searchRange || 48, 10);
    const count = Number.parseInt(options.count || 512, 10);
    const ignored = normalizeIgnored(options.ignored || []);
    const origin = bot?.entity?.position ? clonePosition(bot.entity.position) : { x: 0, y: 0, z: 0 };
    return getSourceLavaBlocks(bot, searchRange, count)
        .map(block => clonePosition(block.position))
        .filter(pos => !ignored.has(posKey(pos)))
        .sort((left, right) => distance(left, origin) - distance(right, origin))[0] || null;
}

export function verifyLavaPoolCandidate(bot, lavaPosition, options = {}) {
    if (!lavaPosition) {
        return {
            success: false,
            reason: 'no lava coordinate available',
            neighborLavaCount: 0,
        };
    }

    const pos = clonePosition(lavaPosition);
    const block = getBlockAt(bot, pos);
    if (!isLavaSourceBlock(block)) {
        return {
            success: false,
            reason: `${formatCoord(pos)} is not source lava`,
            at: pos,
            neighborLavaCount: 0,
        };
    }

    let neighborLavaCount = 0;
    for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
            if (dx === 0 && dz === 0) {
                continue;
            }
            if (isLavaSourceBlock(getBlockAt(bot, offsetPosition(pos, dx, 0, dz)))) {
                neighborLavaCount += 1;
            }
        }
    }

    const minNeighborLava = Number.parseInt(options.minNeighborLava ?? 2, 10);
    const requireNeighborThreshold = options.requireNeighborThreshold === true;
    const success = requireNeighborThreshold ? neighborLavaCount >= minNeighborLava : true;
    return {
        success,
        reason: requireNeighborThreshold
            ? (neighborLavaCount >= minNeighborLava
            ? `neighbor lava count ${neighborLavaCount} >= ${minNeighborLava}`
            : `neighbor lava count ${neighborLavaCount} < ${minNeighborLava}`)
            : `source lava candidate; neighbor lava count ${neighborLavaCount}`,
        at: pos,
        neighborLavaCount,
    };
}

export function findNearestSafeStandPosition(bot, center, options = {}) {
    if (!center) {
        return null;
    }

    const range = Number.parseInt(options.range || 8, 10);
    const origin = clonePosition(center);
    const candidates = [];
    for (let dx = -range; dx <= range; dx++) {
        for (let dz = -range; dz <= range; dz++) {
            for (const dy of [0, 1, -1, 2, -2]) {
                const feet = offsetPosition(origin, dx, dy + 1, dz);
                if (!isStandable(bot, feet)) {
                    continue;
                }
                const support = offsetPosition(feet, 0, -1, 0);
                const lavaDistance = Math.max(Math.abs(dx), Math.abs(dz));
                if (lavaDistance < 2) {
                    continue;
                }
                candidates.push({
                    feet,
                    support,
                    distance: distance(feet, origin),
                });
            }
        }
    }

    candidates.sort((left, right) => left.distance - right.distance);
    return candidates[0] || null;
}

export function findLavaSurfaceBlock(bot, start, options = {}) {
    const searchRange = Number.parseInt(options.searchRange || 48, 10);
    const ignored = normalizeIgnored(options.ignored || []);
    const candidates = [];
    if (start) {
        candidates.push(clonePosition(start));
    }
    candidates.push(...getSourceLavaBlocks(bot, searchRange, 512).map(block => clonePosition(block.position)));

    const origin = start || bot?.entity?.position || { x: 0, y: 0, z: 0 };
    return candidates
        .filter(pos => !ignored.has(posKey(pos)))
        .filter(pos => isLavaSourceBlock(getBlockAt(bot, pos)))
        .filter(pos => isAirLike(getBlockAt(bot, offsetPosition(pos, 0, 1, 0))))
        .sort((left, right) => distance(left, origin) - distance(right, origin))[0] || null;
}

export function floodFillLavaPool(bot, start, options = {}) {
    if (!start || !isLavaSourceBlock(getBlockAt(bot, start))) {
        return [];
    }

    const maxBlocks = Number.parseInt(options.maxBlocks || 512, 10);
    const y = Math.floor(start.y);
    const queue = [clonePosition(start)];
    const seen = new Set();
    const lava = [];

    while (queue.length && lava.length < maxBlocks) {
        const pos = queue.shift();
        const key = posKey(pos);
        if (seen.has(key)) {
            continue;
        }
        seen.add(key);
        if (pos.y !== y || !isLavaSourceBlock(getBlockAt(bot, pos))) {
            continue;
        }
        lava.push(pos);
        for (const direction of HORIZONTAL_DIRECTIONS) {
            queue.push(offsetPosition(pos, direction.dx, 0, direction.dz));
        }
    }

    return lava;
}

export function identifyEdgeLava(bot, lavaPositions) {
    const lavaSet = new Set(lavaPositions.map(posKey));
    return lavaPositions
        .map((pos) => {
            const edgeDirections = HORIZONTAL_DIRECTIONS
                .filter((direction) => {
                    const neighbor = offsetPosition(pos, direction.dx, 0, direction.dz);
                    return !lavaSet.has(posKey(neighbor)) && !isLavaSourceBlock(getBlockAt(bot, neighbor));
                })
                .map(direction => direction.name);
            return {
                pos,
                edgeDirections,
                edge: edgeDirections.length > 0,
            };
        })
        .filter(item => item.edge);
}

function scoreEdgeLineSide(bot, line, anchorDirection) {
    const side = directionVector(anchorDirection);
    let score = 0;
    let standableCount = 0;
    let adjacentLavaCount = 0;
    const standableSpots = [];
    const notes = [];

    for (const pos of line) {
        const outside = offsetPosition(pos, side.dx, 0, side.dz);
        const outsideBlock = getBlockAt(bot, outside);
        if (isLavaSourceBlock(outsideBlock)) {
            adjacentLavaCount += 1;
            score -= 8;
        } else if (isHazard(outsideBlock)) {
            score -= 4;
        } else {
            score += 2;
        }

        for (const depth of [1, 2, 3]) {
            const feet = offsetPosition(pos, side.dx * depth, 1, side.dz * depth);
            if (isStandable(bot, feet)) {
                standableCount += 1;
                standableSpots.push({
                    feet,
                    depth,
                    sourceLava: clonePosition(pos),
                });
                score += depth === 1 ? 5 : 3;
                break;
            }
        }
    }

    if (standableCount > 0) {
        notes.push(`${standableCount} standable outside spot${standableCount === 1 ? '' : 's'}`);
    } else {
        notes.push('no verified standable outside spot');
        score -= 12;
    }
    if (adjacentLavaCount > 0) {
        notes.push(`${adjacentLavaCount} adjacent lava block${adjacentLavaCount === 1 ? '' : 's'} on outside side`);
    }

    return {
        score,
        valid: standableCount > 0 && adjacentLavaCount === 0,
        reason: notes.join('; '),
        standableCount,
        adjacentLavaCount,
        standableSpots,
    };
}

function scoreSourceStripSupportSide(bot, line, anchorDirection) {
    const side = directionVector(anchorDirection);
    const supportCoords = line.map(pos => offsetPosition(pos, side.dx, 0, side.dz));
    let existingSolidCount = 0;
    let lavaCount = 0;
    let airLikeCount = 0;
    const supportFillCoords = [];
    const supportBlocks = [];

    for (const coord of supportCoords) {
        const block = getBlockAt(bot, coord);
        supportBlocks.push(block?.name || 'missing');
        if (isSolidSupport(block)) {
            existingSolidCount += 1;
            continue;
        }
        if (isLavaSourceBlock(block)) {
            lavaCount += 1;
        } else if (isAirLike(block)) {
            airLikeCount += 1;
        }
        supportFillCoords.push(clonePosition(coord));
    }

    const sideScore = scoreEdgeLineSide(bot, line, anchorDirection);
    const score = existingSolidCount * 10
        + airLikeCount * 2
        - lavaCount * 4
        + sideScore.score;
    const notes = [
        `fallback source strip`,
        `existing_solid=${existingSolidCount}`,
        `support_fill=${supportFillCoords.length}`,
        `support_blocks=${supportBlocks.join(',')}`,
        sideScore.reason,
    ];

    return {
        ...sideScore,
        score,
        valid: true,
        reason: notes.join('; '),
        existingSolidCount,
        supportFillCoords,
        supportCoords,
        supportBlocks,
    };
}

export function findFourEdgeLavaLineCandidates(bot, edgeLava) {
    const edgeMap = new Map(edgeLava.map(item => [posKey(item.pos), item]));
    const sorted = edgeLava
        .map(item => item.pos)
        .sort((left, right) => left.y - right.y || left.z - right.z || left.x - right.x);
    const candidates = [];
    let order = 0;

    for (const start of sorted) {
        for (const axis of ['x', 'z']) {
            const step = axisStep(axis);
            const previous = offsetPosition(start, -step.dx, 0, -step.dz);
            if (edgeMap.has(posKey(previous))) {
                continue;
            }

            const line = [];
            for (let offset = 0; offset < 4; offset++) {
                const pos = offsetPosition(start, step.dx * offset, 0, step.dz * offset);
                const edge = edgeMap.get(posKey(pos));
                if (!edge) {
                    break;
                }
                line.push(edge);
            }
            if (line.length !== 4) {
                continue;
            }

            for (const anchorDirection of candidateAnchorDirections(axis)) {
                if (!line.every(item => item.edgeDirections.includes(anchorDirection))) {
                    continue;
                }
                const rawLine = line.map(item => item.pos);
                const helperDirection = rotate90Direction(anchorDirection);
                const sortedLine = [...rawLine].sort((left, right) =>
                    lineSortValue(left, helperDirection) - lineSortValue(right, helperDirection));
                const sideScore = scoreEdgeLineSide(bot, rawLine, anchorDirection);
                const pin = clonePosition(sortedLine[2]);
                const safeStand = [...sideScore.standableSpots]
                    .sort((left, right) => distance(left.feet, pin) - distance(right.feet, pin))[0]?.feet || null;
                const rot = PORTAL_FACING_TO_ROT[anchorDirection];
                candidates.push({
                    axis,
                    line: rawLine,
                    sortedLine,
                    lineText: formatPortalAnchorLine(rawLine),
                    anchorDirection,
                    helperDirection,
                    pin,
                    pinText: formatCoord(pin),
                    safeStand,
                    safeStandText: safeStand ? formatCoord(safeStand) : null,
                    rot,
                    score: sideScore.score,
                    valid: sideScore.valid,
                    reason: sideScore.reason,
                    standableCount: sideScore.standableCount,
                    adjacentLavaCount: sideScore.adjacentLavaCount,
                    order,
                });
            }
            order += 1;
        }
    }

    return candidates.sort((left, right) => {
        if (left.valid !== right.valid) {
            return left.valid ? -1 : 1;
        }
        if (right.score !== left.score) {
            return right.score - left.score;
        }
        return left.order - right.order;
    });
}

export function findFourSourceLavaLineCandidates(bot, lavaPositions = []) {
    const lavaMap = new Map(lavaPositions.map(pos => [posKey(pos), clonePosition(pos)]));
    const sorted = [...lavaMap.values()]
        .sort((left, right) => left.y - right.y || left.z - right.z || left.x - right.x);
    const candidates = [];
    let order = 0;

    for (const start of sorted) {
        for (const axis of ['x', 'z']) {
            const step = axisStep(axis);
            const previous = offsetPosition(start, -step.dx, 0, -step.dz);
            if (lavaMap.has(posKey(previous))) {
                continue;
            }

            const line = [];
            for (let offset = 0; offset < 4; offset++) {
                const pos = offsetPosition(start, step.dx * offset, 0, step.dz * offset);
                const lava = lavaMap.get(posKey(pos));
                if (!lava) {
                    break;
                }
                line.push(lava);
            }
            if (line.length !== 4) {
                continue;
            }

            const sideCandidates = candidateAnchorDirections(axis)
                .map((anchorDirection) => {
                    const helperDirection = rotate90Direction(anchorDirection);
                    const sortedLine = [...line].sort((left, right) =>
                        lineSortValue(left, helperDirection) - lineSortValue(right, helperDirection));
                    const sideScore = scoreSourceStripSupportSide(bot, line, anchorDirection);
                    const pin = clonePosition(sortedLine[2]);
                    const safeStand = [...sideScore.standableSpots]
                        .sort((left, right) => distance(left.feet, pin) - distance(right.feet, pin))[0]?.feet || null;
                    const rot = PORTAL_FACING_TO_ROT[anchorDirection];
                    return {
                        method: 'source-strip-support-fill',
                        axis,
                        line: line.map(clonePosition),
                        sortedLine,
                        lineText: formatPortalAnchorLine(line),
                        anchorDirection,
                        helperDirection,
                        pin,
                        pinText: formatCoord(pin),
                        safeStand,
                        safeStandText: safeStand ? formatCoord(safeStand) : null,
                        rot,
                        score: sideScore.score,
                        valid: true,
                        reason: sideScore.reason,
                        standableCount: sideScore.standableCount,
                        adjacentLavaCount: sideScore.adjacentLavaCount,
                        existingSolidCount: sideScore.existingSolidCount,
                        supportFillCoords: sideScore.supportFillCoords,
                        supportFillText: sideScore.supportFillCoords.map(formatCoord).join(','),
                        supportCoords: sideScore.supportCoords,
                        supportBlocks: sideScore.supportBlocks,
                        order,
                    };
                })
                .sort((left, right) => {
                    if (right.existingSolidCount !== left.existingSolidCount) {
                        return right.existingSolidCount - left.existingSolidCount;
                    }
                    if (right.score !== left.score) {
                        return right.score - left.score;
                    }
                    return left.anchorDirection.localeCompare(right.anchorDirection);
                });

            candidates.push(sideCandidates[0]);
            order += 1;
        }
    }

    return candidates.sort((left, right) => {
        if (right.existingSolidCount !== left.existingSolidCount) {
            return right.existingSolidCount - left.existingSolidCount;
        }
        if (right.score !== left.score) {
            return right.score - left.score;
        }
        return left.order - right.order;
    });
}

function longestPresentRun(line, lavaMap) {
    let best = { length: 0, startIndex: -1, endIndex: -1, positions: [] };
    let currentStart = -1;
    let current = [];

    for (let index = 0; index < line.length; index++) {
        const pos = line[index];
        if (lavaMap.has(posKey(pos))) {
            if (currentStart < 0) {
                currentStart = index;
            }
            current.push(pos);
            continue;
        }

        if (current.length > best.length) {
            best = {
                length: current.length,
                startIndex: currentStart,
                endIndex: index - 1,
                positions: current.map(clonePosition),
            };
        }
        currentStart = -1;
        current = [];
    }

    if (current.length > best.length) {
        best = {
            length: current.length,
            startIndex: currentStart,
            endIndex: line.length - 1,
            positions: current.map(clonePosition),
        };
    }

    return best;
}

function donorDistanceScore(donor, missingCoords = []) {
    if (!missingCoords.length) {
        return 0;
    }
    return Math.min(...missingCoords.map(coord => distance(donor, coord)));
}

export function findConstructableSourceLavaLineCandidates(bot, lavaPositions = []) {
    const lavaMap = new Map(lavaPositions.map(pos => [posKey(pos), clonePosition(pos)]));
    const lava = [...lavaMap.values()]
        .sort((left, right) => left.y - right.y || left.z - right.z || left.x - right.x);
    const seen = new Set();
    const candidates = [];
    let order = 0;

    for (const seed of lava) {
        for (const axis of ['x', 'z']) {
            const step = axisStep(axis);
            for (let seedOffset = 0; seedOffset < 4; seedOffset++) {
                const start = offsetPosition(seed, -step.dx * seedOffset, 0, -step.dz * seedOffset);
                const line = Array.from({ length: 4 }, (_, offset) =>
                    offsetPosition(start, step.dx * offset, 0, step.dz * offset));
                const windowKey = `${axis}:${line.map(posKey).join('|')}`;
                if (seen.has(windowKey)) {
                    continue;
                }
                seen.add(windowKey);

                const presentLine = line.filter(pos => lavaMap.has(posKey(pos))).map(clonePosition);
                const presentCount = presentLine.length;
                if (presentCount === 0 || presentCount === 4) {
                    continue;
                }

                const run = longestPresentRun(line, lavaMap);
                if (run.length === 0) {
                    continue;
                }

                const lineKeys = new Set(line.map(posKey));
                const missingLavaCoords = line
                    .filter(pos => !lavaMap.has(posKey(pos)))
                    .map(clonePosition);
                const donorLavaCoords = lava
                    .filter(pos => !lineKeys.has(posKey(pos)))
                    .sort((left, right) =>
                        donorDistanceScore(left, missingLavaCoords) - donorDistanceScore(right, missingLavaCoords))
                    .slice(0, missingLavaCoords.length)
                    .map(clonePosition);

                for (const anchorDirection of candidateAnchorDirections(axis)) {
                    const helperDirection = rotate90Direction(anchorDirection);
                    const sortedLine = [...line].sort((left, right) =>
                        lineSortValue(left, helperDirection) - lineSortValue(right, helperDirection));
                    const sideScore = scoreSourceStripSupportSide(bot, line, anchorDirection);
                    const pin = clonePosition(sortedLine[2]);
                    const safeStand = [...sideScore.standableSpots]
                        .sort((left, right) => distance(left.feet, pin) - distance(right.feet, pin))[0]?.feet || null;
                    const rot = PORTAL_FACING_TO_ROT[anchorDirection];
                    const score = run.length * 100
                        + presentCount * 25
                        - missingLavaCoords.length * 18
                        + donorLavaCoords.length * 8
                        + sideScore.score;
                    candidates.push({
                        method: 'partial-source-strip-lava-fill',
                        axis,
                        line: line.map(clonePosition),
                        sortedLine,
                        lineText: formatPortalAnchorLine(line),
                        presentLine,
                        presentLineText: formatPortalAnchorLine(presentLine),
                        longestRunLength: run.length,
                        longestRunText: formatPortalAnchorLine(run.positions),
                        missingLavaCoords,
                        missingLavaText: missingLavaCoords.map(formatCoord).join(','),
                        donorLavaCoords,
                        donorLavaText: donorLavaCoords.map(formatCoord).join(','),
                        anchorDirection,
                        helperDirection,
                        pin,
                        pinText: formatCoord(pin),
                        safeStand,
                        safeStandText: safeStand ? formatCoord(safeStand) : null,
                        rot,
                        score,
                        valid: true,
                        reason: [
                            `partial source strip`,
                            `longest_run=${run.length}`,
                            `present=${presentCount}`,
                            `missing_lava=${missingLavaCoords.length}`,
                            donorLavaCoords.length
                                ? `donors=${donorLavaCoords.length}`
                                : `donors=0`,
                            sideScore.reason,
                        ].join('; '),
                        standableCount: sideScore.standableCount,
                        adjacentLavaCount: sideScore.adjacentLavaCount,
                        existingSolidCount: sideScore.existingSolidCount,
                        supportFillCoords: sideScore.supportFillCoords,
                        supportFillText: sideScore.supportFillCoords.map(formatCoord).join(','),
                        supportCoords: sideScore.supportCoords,
                        supportBlocks: sideScore.supportBlocks,
                        order,
                    });
                }
                order += 1;
            }
        }
    }

    return candidates.sort((left, right) => {
        if (right.longestRunLength !== left.longestRunLength) {
            return right.longestRunLength - left.longestRunLength;
        }
        if (right.presentLine.length !== left.presentLine.length) {
            return right.presentLine.length - left.presentLine.length;
        }
        if (left.missingLavaCoords.length !== right.missingLavaCoords.length) {
            return left.missingLavaCoords.length - right.missingLavaCoords.length;
        }
        if (right.existingSolidCount !== left.existingSolidCount) {
            return right.existingSolidCount - left.existingSolidCount;
        }
        if (right.score !== left.score) {
            return right.score - left.score;
        }
        return left.order - right.order;
    });
}

export function analyzeLavaPoolAnchor(bot, options = {}) {
    const surface = findLavaSurfaceBlock(bot, options.start, {
        searchRange: options.searchRange || 48,
        ignored: options.ignored || [],
    });
    const floodFillStart = options.start && isLavaSourceBlock(getBlockAt(bot, options.start))
        ? clonePosition(options.start)
        : surface;
    const lavaPool = floodFillStart ? floodFillLavaPool(bot, floodFillStart, { maxBlocks: options.maxBlocks || 512 }) : [];
    const edgeLava = identifyEdgeLava(bot, lavaPool);
    const edgeCandidates = findFourEdgeLavaLineCandidates(bot, edgeLava);
    let fallbackCandidates = [];
    let constructionCandidates = [];
    let chosen = edgeCandidates.find(candidate => candidate.valid) || null;
    if (!chosen) {
        fallbackCandidates = findFourSourceLavaLineCandidates(bot, lavaPool);
        chosen = fallbackCandidates[0] || null;
    }
    if (!chosen) {
        constructionCandidates = findConstructableSourceLavaLineCandidates(bot, lavaPool);
    }
    const candidates = [...edgeCandidates, ...fallbackCandidates, ...constructionCandidates];

    return {
        found: Boolean(chosen?.valid),
        surface,
        floodFillStart,
        floodFillCount: lavaPool.length,
        lavaPool,
        edgeLava,
        edgeLavaCount: edgeLava.length,
        candidates,
        edgeCandidates,
        fallbackCandidates,
        constructionCandidates,
        chosen: chosen?.valid ? chosen : null,
        reason: chosen?.valid
            ? `selected ${chosen.anchorDirection} ${chosen.method || 'edge'} anchor with rot=${chosen.rot}`
            : (constructionCandidates.length
                ? 'partial lava strip can be constructed before anchor selection'
                : 'no valid or constructable lava line found'),
    };
}

export function findLavaPoolAnchor(bot, options = {}) {
    const ignored = options.ignored || [];
    const searchRange = Number.parseInt(options.searchRange || 48, 10);
    const foundLava = options.start
        ? clonePosition(options.start)
        : findNearestSourceLava(bot, { searchRange, ignored });
    const verification = verifyLavaPoolCandidate(bot, foundLava);
    const analysis = verification.success
        ? analyzeLavaPoolAnchor(bot, { start: foundLava, searchRange, ignored })
        : {
            found: false,
            surface: null,
            floodFillStart: null,
            floodFillCount: 0,
            lavaPool: [],
            edgeLava: [],
            edgeLavaCount: 0,
            candidates: [],
            chosen: null,
            reason: verification.reason,
        };

    return {
        found: Boolean(analysis.found),
        searchRange,
        foundLava,
        verification,
        ...analysis,
    };
}

export function formatLavaPoolAnchorDebug(result) {
    const lines = [];
    if (result.foundLava) {
        lines.push(`[LAVA_POOL] found lava at=${formatCoord(result.foundLava)}`);
    }
    lines.push(`[LAVA_POOL] neighbor_lava_count=${result.verification?.neighborLavaCount ?? 0}`);
    if (result.floodFillStart) {
        lines.push(`[LAVA_POOL] flood_fill_start=${formatCoord(result.floodFillStart)}`);
    }
    lines.push(`[LAVA_POOL] flood_fill_count=${result.floodFillCount ?? 0}`);
    if (Array.isArray(result.lavaPool)) {
        lines.push(`[LAVA_POOL] lava_blocks=[${result.lavaPool.map(formatCoord).join(',')}]`);
    }
    lines.push(`[LAVA_POOL] edge_lava_count=${result.edgeLavaCount ?? 0}`);
    for (const candidate of (result.candidates || []).slice(0, 12)) {
        lines.push([
            `[LAVA_POOL] candidate_line=${candidate.lineText}`,
            candidate.method ? `method=${candidate.method}` : null,
            `anchor_direction=${candidate.anchorDirection}`,
            `helper_direction=${candidate.helperDirection}`,
            `pin=${candidate.pinText}`,
            candidate.safeStandText ? `safe_stand=${candidate.safeStandText}` : null,
            candidate.supportFillText ? `support_fill=[${candidate.supportFillText}]` : null,
            candidate.missingLavaText ? `missing_lava=[${candidate.missingLavaText}]` : null,
            candidate.donorLavaText ? `donor_lava=[${candidate.donorLavaText}]` : null,
            `rot=${candidate.rot}`,
            `valid=${candidate.valid}`,
            `score=${candidate.score}`,
            `reason="${candidate.reason}"`,
        ].filter(Boolean).join(' '));
    }
    if (result.chosen) {
        lines.push(`[LAVA_POOL] anchor_direction=${result.chosen.anchorDirection}`);
        lines.push(`[LAVA_POOL] helper_direction=${result.chosen.helperDirection}`);
        lines.push(`[LAVA_POOL] pin=${result.chosen.pinText}`);
        if (result.chosen.safeStandText) {
            lines.push(`[LAVA_POOL] safe_stand=${result.chosen.safeStandText}`);
        }
        lines.push(`[LAVA_POOL] rot=${result.chosen.rot}`);
    }
    return lines.join('\n');
}

export function findNetherPortalBlocksNear(bot, center, range = 12) {
    if (!center) {
        return [];
    }
    const found = [];
    for (let dx = -range; dx <= range; dx++) {
        for (let dy = -2; dy <= Math.max(5, range); dy++) {
            for (let dz = -range; dz <= range; dz++) {
                const pos = offsetPosition(center, dx, dy, dz);
                const block = getBlockAt(bot, pos);
                if (block?.name === 'nether_portal') {
                    found.push(clonePosition(block.position || pos));
                }
            }
        }
    }
    return found;
}

export function findFourLavaLineCandidates(bot, sourcePositions = []) {
    const edgeLava = sourcePositions.map(pos => ({
        pos: clonePosition(pos),
        edgeDirections: HORIZONTAL_DIRECTIONS.map(direction => direction.name),
        edge: true,
    }));
    return findFourEdgeLavaLineCandidates(bot, edgeLava);
}

export function formatPortalAnchorResult(result) {
    return formatLavaPoolAnchorDebug(result);
}
