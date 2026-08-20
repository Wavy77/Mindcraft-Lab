import * as skills from '../library/skills.js';
import { existsSync, readFileSync } from 'fs';
import path from 'path';
import Vec3 from 'vec3';
import settings from '../settings.js';
import convoManager from '../conversation.js';
import {
    buildRelativeTemplateFromLog,
    buildReplayFromLog,
    buildReplayFromRelativeLog,
    buildRotatifiedLogFromRelativeTemplate,
    rotatifyRelativeActionLog,
} from '../log_replayer.js';
import {
    findNetherPortalBlocksNear,
    formatPin,
    isLavaSourceBlock,
} from '../../utils/portal_lava_anchor.js';
import { resolveBotLogPath as resolveCategorizedBotLogPath } from '../../utils/log_paths.js';


function runAsAction (actionFn, resume = false, timeout = -1) {
    let actionLabel = null;  // Will be set on first use
    
    const wrappedAction = async function (agent, ...args) {
        // Set actionLabel only once, when the action is first created
        if (!actionLabel) {
            const actionObj = actionsList.find(a => a.perform === wrappedAction);
            actionLabel = actionObj.name.substring(1); // Remove the ! prefix
        }

        const actionFnWithAgent = async () => {
            await actionFn(agent, ...args);
        };
        const code_return = await agent.actions.runAction(`action:${actionLabel}`, actionFnWithAgent, { timeout, resume });
        if (code_return.interrupted && !code_return.timedout)
            return;
        return code_return.message;
    }

    return wrappedAction;
}

async function runTrustedCode(agent, code, label = 'action:runCode') {
    if (!settings.allow_insecure_coding) {
        agent.openChat('Trusted code execution is disabled. Enable with allow_insecure_coding=true in settings.js');
        return 'Trusted code execution not allowed! Code writing is disabled in settings.';
    }

    let result = '';
    const actionFn = async () => {
        const staged = await agent.coder._stageCode(code);
        if (!staged?.func) {
            result = 'Failed to stage trusted code.';
            return;
        }

        const lintResult = await agent.coder._lintCode(staged.src_lint_copy);
        if (lintResult) {
            result = `Error: Code lint error:\n${lintResult}`;
            return;
        }

        try {
            await staged.func.main(agent.bot);
            result = `Trusted code ran.\n${agent.actions.getBotOutputSummary()}`;
        } catch (error) {
            result = `Trusted code execution failed: ${error.toString()}\n${agent.actions.getBotOutputSummary()}`;
        }
    };

    await agent.actions.runAction(label, actionFn, { timeout: settings.code_timeout_mins });
    return result;
}

async function runTrustedReplayCode(agent, code, label) {
    const previousAgentReplayMode = Boolean(agent.isReplaying);
    const previousBotReplayMode = Boolean(agent.bot?.replayMode);

    agent.isReplaying = true;
    if (agent.bot) {
        agent.bot.replayMode = true;
    }
    console.log(`[REPLAY] replay mode enabled for ${label}`);

    try {
        return await runTrustedCode(agent, code, label);
    } finally {
        agent.isReplaying = previousAgentReplayMode;
        if (agent.bot) {
            agent.bot.replayMode = previousBotReplayMode;
        }
        console.log(`[REPLAY] replay mode disabled for ${label}`);
    }
}

function resolveBotLogPath(agent, fileName, options = {}) {
    return resolveCategorizedBotLogPath(agent.name, fileName, {
        kind: 'functional',
        forWrite: Boolean(options.forWrite),
    });
}

function parseRelativeReplayCommandOptions(...optionValues) {
    const options = { rot: 'rot=0' };
    const aliases = {
        debugindex: 'debugIndex',
        debug_index: 'debugIndex',
        debug: 'debugIndex',
        activedebug: 'activeDebug',
        active_debug: 'activeDebug',
        strictutilitymovement: 'strictUtilityMovement',
        strict_utility_movement: 'strictUtilityMovement',
        strictutility: 'strictUtilityMovement',
        maxutilityposerror: 'maxUtilityPosError',
        max_utility_pos_error: 'maxUtilityPosError',
        utilitymovementabortthreshold: 'utilityMovementAbortThreshold',
        utility_movement_abort_threshold: 'utilityMovementAbortThreshold',
        utilityabortthreshold: 'utilityMovementAbortThreshold',
        utilitywarningthreshold: 'utilityMovementWarningThreshold',
        utility_movement_warning_threshold: 'utilityMovementWarningThreshold',
        utilitymovementwarningthreshold: 'utilityMovementWarningThreshold',
        failstop: 'failStop',
        fail_stop: 'failStop',
        startline: 'startLine',
        start_line: 'startLine',
        fromline: 'startLine',
        from_line: 'startLine',
        endline: 'endLine',
        end_line: 'endLine',
        toline: 'endLine',
        to_line: 'endLine',
    };

    const assignOption = (rawOption) => {
        if (rawOption === undefined || rawOption === null || rawOption === '') {
            return;
        }
        const pieces = String(rawOption)
            .split(',')
            .map((piece) => piece.trim())
            .filter(Boolean);
        for (const piece of pieces) {
            if (/^(?:--)?(?:rot|rotation)=/i.test(piece) || /^-?\d+(?:\.\d+)?$/.test(piece)) {
                options.rot = piece;
                continue;
            }

            const match = piece.match(/^(?:--)?([A-Za-z_][A-Za-z0-9_]*)=(.+)$/);
            if (!match) {
                continue;
            }

            const key = match[1].toLowerCase();
            const value = match[2].trim();
            if (key === 'rot' || key === 'rotation') {
                options.rot = piece;
            } else if (key === 'passivedebug' || key === 'passive_debug') {
                options.activeDebug = value.toLowerCase() === 'true' ? 'false' : 'true';
            } else if (aliases[key]) {
                options[aliases[key]] = value;
            }
        }
    };

    for (const optionValue of optionValues) {
        assignOption(optionValue);
    }

    return options;
}

function formatActionLinePreview(lines) {
    const first = lines.slice(0, 3);
    const last = lines.length > 3 ? lines.slice(-3) : [];
    const parts = [];
    if (first.length > 0) {
        parts.push('First 3 output ACTION lines:');
        parts.push(...first);
    }
    if (last.length > 0) {
        parts.push('Last 3 output ACTION lines:');
        parts.push(...last);
    }
    return parts.join('\n');
}

function formatRotationDebugLines(lines) {
    if (!Array.isArray(lines) || lines.length === 0) {
        return '';
    }
    return ['Rotation debug:', ...lines].join('\n');
}

function parsePositiveInt(value, fallback) {
    const parsed = Number.parseInt(value, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function getStoredPortalAnchor(agent) {
    return agent.portal_lava_anchor || agent.portal_replay_log?.anchor || null;
}

function buildPortalRotatifyCommand(anchor, templateFile = 'portal_template_conditional.txt', outputFile = 'tempreplay.txt') {
    const pin = formatPin(anchor.pin);
    const rotation = `rot=${anchor.rot}`;
    return {
        pin,
        rotation,
        command: `!rotatifyLog("${templateFile}","${pin}","${rotation}","${outputFile}")`,
    };
}

function generatePortalReplayLogFromAnchor(agent, templateFile = 'portal_template_conditional.txt', outputFile = 'tempreplay.txt') {
    const anchor = getStoredPortalAnchor(agent);
    if (!anchor) {
        return {
            success: false,
            message: 'Could not generate portal replay log: no stored lava anchor. Run !runChain("find portal lava anchor") first.',
        };
    }

    const inputPath = resolveBotLogPath(agent, templateFile);
    if (!existsSync(inputPath)) {
        return {
            success: false,
            message: `Relative template file not found: ${inputPath}`,
        };
    }

    const outputPath = resolveBotLogPath(agent, outputFile, { forWrite: true });
    const commandInfo = buildPortalRotatifyCommand(anchor, templateFile, outputFile);
    let result;
    try {
        result = buildRotatifiedLogFromRelativeTemplate(inputPath, outputPath, {
            pinResult: commandInfo.pin,
            rot: commandInfo.rotation,
        });
    } catch (error) {
        return {
            success: false,
            message: `Failed to rotatify portal template: ${error.message}`,
        };
    }

    if (!result.log || result.actionCount === 0) {
        return {
            success: false,
            message: `No replayable relative ACTION lines found in ${templateFile}.`,
        };
    }

    agent.portal_replay_log = {
        anchor,
        command: commandInfo.command,
        outputFile,
        outputPath: result.outputPath,
        actionCount: result.actionCount,
    };

    return {
        success: true,
        command: commandInfo.command,
        outputPath: result.outputPath,
        actionCount: result.actionCount,
        message: [
            `Generated rotated portal replay log.`,
            `Command: ${commandInfo.command}`,
            `Output file: ${result.outputPath}`,
            `Actions written: ${result.actionCount}`,
            formatActionLinePreview(result.previewLines),
            formatRotationDebugLines(result.rotationDebugLines),
        ].filter(Boolean).join('\n'),
    };
}

function verifyNetherPortalNearStoredAnchor(agent, range = 12) {
    const anchor = getStoredPortalAnchor(agent);
    const center = anchor?.pin || agent.bot?.entity?.position || null;
    const portalBlocks = findNetherPortalBlocksNear(agent.bot, center, range);
    if (portalBlocks.length === 0) {
        return {
            success: false,
            message: `Could not verify nether_portal near ${center ? formatPin(center) : 'unknown anchor'}.`,
        };
    }
    return {
        success: true,
        portalBlocks,
        message: `Verified nether_portal near ${formatPin(center)} count=${portalBlocks.length} first=${formatPin(portalBlocks[0])}.`,
    };
}

function blockCoordKey(pos) {
    return `${Math.floor(pos.x)},${Math.floor(pos.y)},${Math.floor(pos.z)}`;
}

function distanceSquared(left, right) {
    const dx = left.x - right.x;
    const dy = left.y - right.y;
    const dz = left.z - right.z;
    return dx * dx + dy * dy + dz * dz;
}

function blockAtPosition(bot, pos) {
    return bot.blockAt(new Vec3(Math.floor(pos.x), Math.floor(pos.y), Math.floor(pos.z)));
}

function findSourceLavaBlocksNear(bot, origin, range = 64, count = 64) {
    if (!bot) {
        return [];
    }
    const center = new Vec3(Math.floor(origin.x), Math.floor(origin.y), Math.floor(origin.z));
    const seen = new Set();
    const blocks = [];

    if (typeof bot.findBlocks === 'function') {
        const positions = bot.findBlocks({
            point: center,
            maxDistance: range,
            count,
            matching: block => isLavaSourceBlock(block),
        }) || [];
        for (const pos of positions) {
            const block = blockAtPosition(bot, pos);
            if (!isLavaSourceBlock(block)) {
                continue;
            }
            const key = blockCoordKey(block.position);
            if (!seen.has(key)) {
                seen.add(key);
                blocks.push(block);
            }
        }
    }

    if (!blocks.length && typeof bot.blockAt === 'function') {
        const scanRadius = Math.min(Math.max(1, Number.parseInt(range, 10) || 16), 16);
        for (let dx = -scanRadius; dx <= scanRadius; dx += 1) {
            for (let dy = -Math.min(scanRadius, 8); dy <= Math.min(scanRadius, 8); dy += 1) {
                for (let dz = -scanRadius; dz <= scanRadius; dz += 1) {
                    const pos = { x: center.x + dx, y: center.y + dy, z: center.z + dz };
                    if (distanceSquared(center, pos) > range * range) {
                        continue;
                    }
                    const block = blockAtPosition(bot, pos);
                    if (!isLavaSourceBlock(block)) {
                        continue;
                    }
                    const key = blockCoordKey(block.position);
                    if (!seen.has(key)) {
                        seen.add(key);
                        blocks.push(block);
                    }
                }
            }
        }
    }

    return blocks
        .sort((left, right) => distanceSquared(left.position, center) - distanceSquared(right.position, center))
        .slice(0, count);
}

function quoteChainOutput(text) {
    return `"${String(text ?? '').replace(/\r?\n/g, ' | ').replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
}

export const actionsList = [
    {
        name: '!newAction',
        description: 'Perform new and unknown custom behaviors that are not available as a command.', 
        params: {
            'prompt': { type: 'string', description: 'A natural language prompt to guide code generation. Make a detailed step-by-step plan.' }
        },
        perform: async function(agent, prompt) {
            // just ignore prompt - it is now in context in chat history
            if (!settings.allow_insecure_coding) { 
                agent.openChat('newAction is disabled. Enable with allow_insecure_coding=true in settings.js');
                return "newAction not allowed! Code writing is disabled in settings. Notify the user.";
            }
            let result = "";
            const actionFn = async () => {
                try {
                    result = await agent.coder.generateCode(agent.history);
                } catch (e) {
                    result = 'Error generating code: ' + e.toString();
                }
            };
            await agent.actions.runAction('action:newAction', actionFn, {timeout: settings.code_timeout_mins});
            return result;
        }
    },
    {
        name: '!runCodeFile',
        description: 'Execute trusted JavaScript directly from a local file path using the same sandboxed bot-code runtime as newAction.',
        params: {
            'file_path': { type: 'string', description: 'Absolute or repo-relative path to a JavaScript file.' }
        },
        perform: async function(agent, file_path) {
            let code = '';
            try {
                code = readFileSync(file_path, 'utf8');
            } catch (error) {
                return `Failed to read trusted code file ${file_path}: ${error.message}`;
            }
            return await runTrustedCode(agent, code, 'action:runCodeFile');
        }
    },
    {
        name: '!replayLog',
        description: 'Replay structured ACTION lines from a player-action log using the recorded item, clicked block face, position, look direction, and sneaking state.',
        params: {
            'log_name': { type: 'string', description: 'Log filename (e.g. "chat_2026-04-10T01-23-08-694Z.txt") or full path.' },
            'options': { type: 'string', optional: true, description: 'Optional replay flags, e.g. "failStop=true".' }
        },
        perform: async function(agent, log_name, options = null) {
            if (!settings.allow_insecure_coding) {
                agent.openChat('replayLog requires allow_insecure_coding=true in settings.');
                return 'Replay blocked: code execution is disabled in settings.';
            }

            const logFilePath = resolveBotLogPath(agent, log_name);
            if (!existsSync(logFilePath)) {
                return `Log file not found: ${logFilePath}`;
            }

            const actionCodeDir = path.join('.', 'bots', agent.name, 'action-code');
            const replayOptions = parseRelativeReplayCommandOptions(options);
            let result;
            try {
                result = buildReplayFromLog(logFilePath, actionCodeDir, replayOptions);
            } catch (error) {
                return `Failed to build replay from log: ${error.message}`;
            }

            if (!result.code || result.actionCount === 0) {
                return `No replayable player actions found in ${log_name}.`;
            }

            agent.openChat(`Replaying ${result.actionCount} actions from ${path.basename(log_name)}…`);
            return await runTrustedReplayCode(agent, result.code, 'action:replayLog');
        }
    },
    {
        name: '!relatifyLog',
        description: 'Convert an absolute structured ACTION log into a relocatable ACTION PIN template.',
        params: {
            'absolute_log_file': { type: 'string', description: 'Absolute log filename or full path.' },
            'output_template_file': { type: 'string', description: 'Output template filename or full path.' }
        },
        perform: async function(agent, absolute_log_file, output_template_file) {
            const inputPath = resolveBotLogPath(agent, absolute_log_file);
            if (!existsSync(inputPath)) {
                return `Log file not found: ${inputPath}`;
            }

            const outputPath = resolveBotLogPath(agent, output_template_file, { forWrite: true });
            let result;
            try {
                result = buildRelativeTemplateFromLog(inputPath, outputPath);
            } catch (error) {
                return `Failed to build relative ACTION template: ${error.message}`;
            }

            if (!result.template || result.actionCount === 0) {
                return `No replayable ACTION lines found in ${absolute_log_file}.`;
            }

            return `Wrote ${result.actionCount} relative ACTION template lines to ${result.outputPath}.`;
        }
    },
    {
        name: '!rotatifyLog',
        description: 'Convert a relative ACTION PIN template into a rotated absolute ACTION log that can be replayed with !replayLog.',
        params: {
            'relative_template_file': { type: 'string', description: 'Relative template filename or full path.' },
            'pin_result': { type: 'string', description: 'New absolute pin result coordinate, e.g. "[-1,-61,-16]".' },
            'rotation': { type: 'string', description: 'Horizontal rotation, e.g. "rot=0", "rot=90", "rot=180", or "rot=270".' },
            'output_log_file': { type: 'string', description: 'Output ACTION log filename or full path.' }
        },
        perform: async function(agent, relative_template_file, pin_result, rotation, output_log_file) {
            const inputPath = resolveBotLogPath(agent, relative_template_file);
            if (!existsSync(inputPath)) {
                return `Relative template file not found: ${inputPath}`;
            }

            const outputPath = resolveBotLogPath(agent, output_log_file, { forWrite: true });
            let result;
            try {
                result = buildRotatifiedLogFromRelativeTemplate(inputPath, outputPath, {
                    pinResult: pin_result,
                    rot: rotation,
                });
            } catch (error) {
                return `Failed to rotatify relative ACTION template: ${error.message}`;
            }

            if (!result.log || result.actionCount === 0) {
                return `No replayable relative ACTION lines found in ${relative_template_file}.`;
            }

            return [
                `Rotatified relative ACTION template.`,
                `Input template: ${inputPath}`,
                `Output file: ${result.outputPath}`,
                `Anchor: ${pin_result}`,
                `Rotation: ${rotation}`,
                `Actions written: ${result.actionCount}`,
                formatActionLinePreview(result.previewLines),
                formatRotationDebugLines(result.rotationDebugLines),
            ].filter(Boolean).join('\n');
        }
    },
    {
        name: '!previewRotatifyLog',
        description: 'Preview the absolute ACTION log that !rotatifyLog would write, without creating a file.',
        params: {
            'relative_template_file': { type: 'string', description: 'Relative template filename or full path.' },
            'pin_result': { type: 'string', description: 'New absolute pin result coordinate, e.g. "[-1,-61,-16]".' },
            'rotation': { type: 'string', description: 'Horizontal rotation, e.g. "rot=0", "rot=90", "rot=180", or "rot=270".' }
        },
        perform: async function(agent, relative_template_file, pin_result, rotation) {
            const inputPath = resolveBotLogPath(agent, relative_template_file);
            if (!existsSync(inputPath)) {
                return `Relative template file not found: ${inputPath}`;
            }

            let result;
            try {
                const logContent = readFileSync(inputPath, 'utf8');
                result = rotatifyRelativeActionLog(logContent, {
                    pinResult: pin_result,
                    rot: rotation,
                });
            } catch (error) {
                return `Failed to preview rotatified relative ACTION template: ${error.message}`;
            }

            if (!result.log || result.actionCount === 0) {
                return `No replayable relative ACTION lines found in ${relative_template_file}.`;
            }

            return [
                `Preview rotatified relative ACTION template.`,
                `Input template: ${inputPath}`,
                `Anchor: ${pin_result}`,
                `Rotation: ${rotation}`,
                `Actions transformed: ${result.actionCount}`,
                formatActionLinePreview(result.previewLines),
                formatRotationDebugLines(result.rotationDebugLines),
            ].filter(Boolean).join('\n');
        }
    },
    {
        name: '!replayRelativeLog',
        description: 'Replay a relocatable ACTION PIN template by anchoring its pin result_coord to a new absolute coordinate.',
        params: {
            'relative_template_file': { type: 'string', description: 'Relative template filename or full path.' },
            'pin_result': { type: 'string', description: 'New absolute pin result coordinate, e.g. "[20,-61,-8]".' },
            'rotation': { type: 'string', optional: true, description: 'Optional horizontal rotation, e.g. "rot=0", "rot=90", "rot=180", or "rot=270".' },
            'debug': { type: 'string', optional: true, description: 'Optional debug stop index, e.g. "debugIndex=11".' },
            'options': { type: 'string', optional: true, description: 'Optional replay flags, e.g. "failStop=true", "activeDebug=true", or "strictUtilityMovement=true,maxUtilityPosError=0.5".' }
        },
        perform: async function(agent, relative_template_file, pin_result, rotation = 'rot=0', debug = null, options = null) {
            if (!settings.allow_insecure_coding) {
                agent.openChat('replayRelativeLog requires allow_insecure_coding=true in settings.');
                return 'Relative replay blocked: code execution is disabled in settings.';
            }

            const logFilePath = resolveBotLogPath(agent, relative_template_file);
            if (!existsSync(logFilePath)) {
                return `Relative template file not found: ${logFilePath}`;
            }

            const actionCodeDir = path.join('.', 'bots', agent.name, 'action-code');
            const replayOptions = parseRelativeReplayCommandOptions(rotation, debug, options);
            let result;
            try {
                result = buildReplayFromRelativeLog(logFilePath, actionCodeDir, { pinResult: pin_result, ...replayOptions });
            } catch (error) {
                return `Failed to build relative replay from log: ${error.message}`;
            }

            if (!result.code || result.actionCount === 0) {
                return `No replayable relative ACTION lines found in ${relative_template_file}.`;
            }

            const debugText = replayOptions.debugIndex ? ` ${replayOptions.debugIndex}` : '';
            agent.openChat(`Replaying ${result.actionCount} relative actions from ${path.basename(relative_template_file)} pinned at ${pin_result} ${replayOptions.rot}${debugText}…`);
            return await runTrustedReplayCode(agent, result.code, 'action:replayRelativeLog');
        }
    },
    {
        name: '!rotatifyPortalLogFromAnchor',
        description: 'Generate tempreplay.txt from portal_template_conditional.txt using the currently stored lava-pool anchor and rot.',
        params: {
            'relative_template_file': { type: 'string', optional: true, description: 'Relative portal template filename. Default portal_template_conditional.txt.' },
            'output_log_file': { type: 'string', optional: true, description: 'Output ACTION log filename. Default tempreplay.txt.' },
        },
        perform: function(agent, relative_template_file = 'portal_template_conditional.txt', output_log_file = 'tempreplay.txt') {
            const result = generatePortalReplayLogFromAnchor(agent, relative_template_file, output_log_file);
            return result.message;
        }
    },
    {
        name: '!verifyNetherPortalNearAnchor',
        description: 'Verify that a nether_portal block exists near the stored lava-pool portal anchor.',
        params: {
            'search_range': { type: 'int', optional: true, description: 'Verification radius around the stored anchor. Default 12.' },
        },
        perform: function(agent, search_range = 12) {
            const result = verifyNetherPortalNearStoredAnchor(agent, parsePositiveInt(search_range, 12));
            return result.message;
        }
    },
    {
        name: '!buildNetherPortalFromLavaPool',
        description: 'Find a lava pool anchor, generate a rotated portal replay log, replay it, and verify the Nether portal.',
        params: {
            'relative_template_file': { type: 'string', optional: true, description: 'Relative portal template filename. Default portal_template_conditional.txt.' },
            'output_log_file': { type: 'string', optional: true, description: 'Output ACTION log filename. Default tempreplay.txt.' },
            'search_range': { type: 'int', optional: true, description: 'How far to search for a lava pool. Default 511.' },
        },
        perform: async function(agent, relative_template_file = 'portal_template_conditional.txt', output_log_file = 'tempreplay.txt', search_range = 511) {
            if (!settings.allow_insecure_coding) {
                agent.openChat('buildNetherPortalFromLavaPool requires allow_insecure_coding=true in settings.');
                return 'Portal build blocked: code execution is disabled in settings.';
            }

            const lines = [];
            const signal = (from, to) => lines.push(`[SIGNAL] ${quoteChainOutput(from)} → ${quoteChainOutput(to)} ✔`);
            const nodeState = (state) => lines.push(`  [STATE] ${quoteChainOutput(state)}`);

            lines.push('[NODE] "locate_lava_pool"');
            lines.push(`  [COMMAND] ${quoteChainOutput('!runChain("find portal lava anchor")')}`);
            const anchorOutput = await agent.task_memory.runChain('find portal lava anchor', agent.last_sender || 'ADMIN');
            lines.push(`  [OUTPUT] ${quoteChainOutput(anchorOutput || '')}`);
            if (!agent.portal_lava_anchor) {
                nodeState('FAIL find portal lava anchor did not produce pin/rot');
                return lines.join('\n');
            }
            nodeState(`SUCCESS pin=${formatPin(agent.portal_lava_anchor.pin)} rot=${agent.portal_lava_anchor.rot}`);
            signal('locate_lava_pool', 'generate_rotated_portal_log');

            lines.push('[NODE] "generate_rotated_portal_log"');
            const rotateResult = generatePortalReplayLogFromAnchor(agent, relative_template_file, output_log_file);
            lines.push(`  [COMMAND] ${quoteChainOutput(rotateResult.command || '')}`);
            lines.push(`  [OUTPUT] ${quoteChainOutput(rotateResult.message)}`);
            if (!rotateResult.success) {
                nodeState('FAIL tempreplay generation did not produce replayable ACTION lines');
                return lines.join('\n');
            }
            nodeState(`SUCCESS actions=${rotateResult.actionCount}`);
            signal('generate_rotated_portal_log', 'replay_portal_log');

            lines.push('[NODE] "replay_portal_log"');
            const replayCommand = `!replayLog("${output_log_file}")`;
            lines.push(`  [COMMAND] ${quoteChainOutput(replayCommand)}`);
            const replayOptions = parseRelativeReplayCommandOptions();
            let replayBuild;
            try {
                replayBuild = buildReplayFromLog(rotateResult.outputPath, path.join('.', 'bots', agent.name, 'action-code'), replayOptions);
            } catch (error) {
                const message = `Failed to build replay from generated portal log: ${error.message}`;
                lines.push(`  [OUTPUT] ${quoteChainOutput(message)}`);
                nodeState('FAIL generated replay log could not be compiled');
                return lines.join('\n');
            }
            if (!replayBuild.code || replayBuild.actionCount === 0) {
                lines.push(`  [OUTPUT] ${quoteChainOutput(`No replayable player actions found in ${output_log_file}.`)}`);
                nodeState('FAIL generated replay log contained no ACTION lines');
                return lines.join('\n');
            }
            agent.openChat(`Replaying ${replayBuild.actionCount} actions from ${path.basename(output_log_file)}…`);
            const replayFeedback = await runTrustedReplayCode(agent, replayBuild.code, 'action:buildNetherPortalFromLavaPool:replayLog');
            lines.push(`  [OUTPUT] ${quoteChainOutput(replayFeedback)}`);
            const replaySucceeded = agent.task_memory?.isSuccessfulFeedback?.(String(replayFeedback || '')) ?? !/fail|could not|error/i.test(String(replayFeedback || ''));
            if (!replaySucceeded) {
                nodeState('FAIL replay did not complete cleanly');
                return lines.join('\n');
            }
            nodeState('SUCCESS replay completed; verifying portal block');
            signal('replay_portal_log', 'verify_nether_portal');

            lines.push('[NODE] "verify_nether_portal"');
            lines.push(`  [COMMAND] ${quoteChainOutput('!verifyNetherPortalNearAnchor(12)')}`);
            const verifyResult = verifyNetherPortalNearStoredAnchor(agent, 12);
            lines.push(`  [OUTPUT] ${quoteChainOutput(verifyResult.message)}`);
            nodeState(verifyResult.success ? 'SUCCESS nether_portal block verified near generated frame' : 'FAIL nether_portal block not found near generated frame');
            return lines.join('\n');
        }
    },
    {
        name: '!stop',
        description: 'Force stop all actions and commands that are currently executing.',
        perform: async function (agent) {
            await agent.actions.stop();
            agent.clearBotLogs();
            agent.actions.cancelResume();
            agent.bot.emit('idle');
            let msg = 'Agent stopped.';
            if (agent.self_prompter.isActive())
                msg += ' Self-prompting still active.';
            return msg;
        }
    },
    {
        name: '!stfu',
        description: 'Stop all chatting and self prompting, but continue current action.',
        perform: async function (agent) {
            agent.openChat('Shutting up.');
            agent.shutUp();
            return;
        }
    },
    {
        name: '!restart',
        description: 'Restart the agent process.',
        perform: async function (agent) {
            agent.cleanKill();
        }
    },
    {
        name: '!clearChat',
        description: 'Clear the chat history.',
        perform: async function (agent) {
            agent.history.clear();
            return agent.name + "'s chat history was cleared, starting new conversation from scratch.";
        }
    },
    {
        name: '!learn',
        description: 'Start, stop, or inspect v1 learning mode for player demonstrations. Use !learn start, then !learn stop "explanation".',
        params: {
            'action': { type: 'string', optional: true, description: 'Learning action: start, stop, or status.' },
            'explanation': { type: 'string', optional: true, description: 'Natural-language explanation for the observed player action when stopping.' },
        },
        perform: async function (agent, action = 'status', explanation = '') {
            if (!agent.learning_mode) {
                return 'Learning mode is unavailable.';
            }
            return await agent.learning_mode.handleCommand(action, explanation, {
                source_player: agent.current_command_sender || agent.last_sender || null,
                raw_message: agent.current_command_message || `!learn ${action}`,
            });
        }
    },
    {
        name: '!saveTaskMemory',
        description: 'Save the current recorded task as a reusable task memory.',
        perform: async function (agent) {
            return await agent.task_memory.saveActiveTaskMemory();
        }
    },
    {
        name: '!startTaskMemory',
        description: 'Manually start recording a reusable task memory for a direct-command task.',
        params: {
            'instruction': { type: 'string', description: 'The natural-language task that this direct command chain is solving.' },
            'source_player': { type: 'string', description: 'The player who requested the task.' }
        },
        perform: async function (agent, instruction, source_player) {
            if (!settings.enable_task_memory) {
                return 'Task memory is disabled in settings.';
            }
            agent.task_memory.startTask(source_player, instruction);
            return `Started task memory recording for "${instruction}" from ${source_player}.`;
        }
    },
    {
        name: '!runChain',
        description: 'Execute a stored task-memory chain directly as an ordered macro without using the LLM planner.',
        params: {
            'instruction_name': { type: 'string', description: 'Instruction, goal, item, or chain id to run.' },
            'options': { type: 'string', optional: true, description: 'Optional flags, e.g. "verbose=true" or "mirrorToChat=false".' },
        },
        perform: async function (agent, instruction_name, options = '') {
            if (!agent.task_memory) {
                return '[RUN_CHAIN] Task memory is unavailable.';
            }
            const source_player = agent.current_command_sender || agent.last_sender || null;
            return await agent.task_memory.runChain(instruction_name, source_player, options);
        }
    },
    {
        name: '!sleepMemory',
        description: 'Run a deterministic memory-only Sleep/REM pass to preview or apply executable chain chunkization.',
        params: {
            'options': { type: 'string', optional: true, description: 'Optional flags, e.g. "apply=true". Default is dry-run.' },
        },
        perform: function (agent, options = '') {
            if (!agent.task_memory) {
                return '[SLEEP_MEMORY] Task memory is unavailable.';
            }
            return agent.task_memory.sleepMemory(options);
        }
    },
    {
        name: '!deleteChain',
        description: 'Preview or confirm deletion of a stored task-memory chain while preserving shared nodes.',
        params: {
            'instruction_name': { type: 'string', description: 'Instruction, goal, item, or chain id to delete.' },
            'confirm': { type: 'string', optional: true, description: 'Use "confirm=true" to actually delete. Omit for dry-run preview.' },
        },
        perform: function (agent, instruction_name, confirm = '') {
            if (!agent.task_memory) {
                return '[DELETE_CHAIN] Task memory is unavailable.';
            }
            return agent.task_memory.deleteChain(instruction_name, confirm);
        }
    },
    {
        name: '!goToPlayer',
        description: 'Go to the given player.',
        params: {
            'player_name': {type: 'string', description: 'The name of the player to go to.'},
            'closeness': {type: 'float', description: 'How close to get to the player.', domain: [0, Infinity]}
        },
        perform: runAsAction(async (agent, player_name, closeness) => {
            await skills.goToPlayer(agent.bot, player_name, closeness);
        })
    },
    {
        name: '!followPlayer',
        description: 'Endlessly follow the given player.',
        params: {
            'player_name': {type: 'string', description: 'name of the player to follow.'},
            'follow_dist': {type: 'float', description: 'The distance to follow from.', domain: [0, Infinity]}
        },
        perform: runAsAction(async (agent, player_name, follow_dist) => {
            await skills.followPlayer(agent.bot, player_name, follow_dist);
        }, true)
    },
    {
        name: '!goToCoordinates',
        description: 'Go to the given x, y, z location.',
        params: {
            'x': {type: 'float', description: 'The x coordinate.', domain: [-Infinity, Infinity]},
            'y': {type: 'float', description: 'The y coordinate.', domain: [-64, 320]},
            'z': {type: 'float', description: 'The z coordinate.', domain: [-Infinity, Infinity]},
            'closeness': {type: 'float', description: 'How close to get to the location.', domain: [0, Infinity]}
        },
        perform: runAsAction(async (agent, x, y, z, closeness) => {
            await skills.goToPosition(agent.bot, x, y, z, closeness);
        })
    },
    {
        name: '!searchForBlock',
        description: 'Find and go to the nearest block of a given type in a given range. Use "any_log" to resolve minecraft:logs as one upstream-bound family search.',
        params: {
            'type': { type: 'BlockName', description: 'The block type to go to.' },
            'search_range': { type: 'float', description: 'The range to search for the block. Minimum 32.', domain: [10, 512] }
        },
        perform: runAsAction(async (agent, block_type, range) => {
            if (range < 32) {
                skills.log(agent.bot, `Minimum search range is 32.`);
                range = 32;
            }
            await skills.goToNearestBlock(agent.bot, block_type, 4, range);
        })
    },
    {
        name: '!searchForEntity',
        description: 'Find and go to the nearest entity of a given type in a given range.',
        params: {
            'type': { type: 'string', description: 'The type of entity to go to.' },
            'search_range': { type: 'float', description: 'The range to search for the entity.', domain: [32, 512] }
        },
        perform: runAsAction(async (agent, entity_type, range) => {
            await skills.goToNearestEntity(agent.bot, entity_type, 4, range);
        })
    },
    {
        name: '!moveAway',
        description: 'Move away from the current location using bounded novelty-driven exploration: prefer dry forward progress, avoid looping through recent search corridors, and choose an alternate heading when blocked.',
        params: {'distance': { type: 'float', description: 'The distance to move away.', domain: [0, Infinity] }},
        perform: runAsAction(async (agent, distance) => {
            await skills.moveAway(agent.bot, distance);
        })
    },
    {
        name: '!rememberHere',
        description: 'Save the current location with a given name.',
        params: {'name': { type: 'string', description: 'The name to remember the location as.' }},
        perform: async function (agent, name) {
            const pos = agent.bot.entity.position;
            agent.memory_bank.rememberPlace(name, pos.x, pos.y, pos.z);
            return `Location saved as "${name}".`;
        }
    },
    {
        name: '!goToRememberedPlace',
        description: 'Go to a saved location.',
        params: {'name': { type: 'string', description: 'The name of the location to go to.' }},
        perform: runAsAction(async (agent, name) => {
            const pos = agent.memory_bank.recallPlace(name);
            if (!pos) {
            skills.log(agent.bot, `No location named "${name}" saved.`);
            return;
            }
            await skills.goToPosition(agent.bot, pos[0], pos[1], pos[2], 1);
        })
    },
    {
        name: '!givePlayer',
        description: 'Give the specified item to the given player.',
        params: { 
            'player_name': { type: 'string', description: 'The name of the player to give the item to.' }, 
            'item_name': { type: 'ItemName', description: 'The name of the item to give.' },
            'num': { type: 'int', description: 'The number of items to give.', domain: [1, Number.MAX_SAFE_INTEGER] }
        },
        perform: runAsAction(async (agent, player_name, item_name, num) => {
            await skills.giveToPlayer(agent.bot, item_name, player_name, num);
        })
    },
    {
        name: '!consume',
        description: 'Eat/drink the given item.',
        params: {'item_name': { type: 'ItemName', description: 'The name of the item to consume.' }},
        perform: runAsAction(async (agent, item_name) => {
            await skills.consume(agent.bot, item_name);
        })
    },
    {
        name: '!equip',
        description: 'Equip the given item.',
        params: {'item_name': { type: 'ItemName', description: 'The name of the item to equip.' }},
        perform: runAsAction(async (agent, item_name) => {
            await skills.equip(agent.bot, item_name);
        })
    },
    {
        name: '!putInChest',
        description: 'Put the given item in the nearest chest.',
        params: {
            'item_name': { type: 'ItemName', description: 'The name of the item to put in the chest.' },
            'num': { type: 'int', description: 'The number of items to put in the chest.', domain: [1, Number.MAX_SAFE_INTEGER] }
        },
        perform: runAsAction(async (agent, item_name, num) => {
            await skills.putInChest(agent.bot, item_name, num);
        })
    },
    {
        name: '!takeFromChest',
        description: 'Take the given items from the nearest chest.',
        params: {
            'item_name': { type: 'ItemName', description: 'The name of the item to take.' },
            'num': { type: 'int', description: 'The number of items to take.', domain: [1, Number.MAX_SAFE_INTEGER] }
        },
        perform: runAsAction(async (agent, item_name, num) => {
            await skills.takeFromChest(agent.bot, item_name, num);
        })
    },
    {
        name: '!viewChest',
        description: 'View the items/counts of the nearest chest.',
        params: { },
        perform: runAsAction(async (agent) => {
            await skills.viewChest(agent.bot);
        })
    },
    {
        name: '!discard',
        description: 'Discard the given item from the inventory.',
        params: {
            'item_name': { type: 'ItemName', description: 'The name of the item to discard.' },
            'num': { type: 'int', description: 'The number of items to discard.', domain: [1, Number.MAX_SAFE_INTEGER] }
        },
        perform: runAsAction(async (agent, item_name, num) => {
            const start_loc = agent.bot.entity.position;
            await skills.moveAway(agent.bot, 5);
            await skills.discard(agent.bot, item_name, num);
            await skills.goToPosition(agent.bot, start_loc.x, start_loc.y, start_loc.z, 0);
        })
    },
    {
        name: '!collectBlocks',
        description: 'Collect the nearest blocks of a given type.',
        params: {
            'type': { type: 'BlockName', description: 'The block type to collect.' },
            'num': { type: 'int', description: 'The number of blocks to collect.', domain: [1, Number.MAX_SAFE_INTEGER] }
        },
        perform: runAsAction(async (agent, type, num) => {
            await skills.collectBlock(agent.bot, type, num);
        }, false, 10) // 10 minute timeout
    },
    {
        name: '!craftRecipe',
        description: 'Craft the given recipe a given number of times.',
        params: {
            'recipe_name': { type: 'ItemName', description: 'The name of the output item to craft.' },
            'num': { type: 'int', description: 'The number of times to craft the recipe. This is NOT the number of output items, as it may craft many more items depending on the recipe.', domain: [1, Number.MAX_SAFE_INTEGER] }
        },
        perform: runAsAction(async (agent, recipe_name, num) => {
            await skills.craftRecipe(agent.bot, recipe_name, num);
        })
    },
    {
        name: '!smeltItem',
        description: 'Smelt the given item the given number of times.',
        params: {
            'item_name': { type: 'ItemName', description: 'The name of the input item to smelt.' },
            'num': { type: 'int', description: 'The number of times to smelt the item.', domain: [1, Number.MAX_SAFE_INTEGER] }
        },
        perform: runAsAction(async (agent, item_name, num) => {
            let success = await skills.smeltItem(agent.bot, item_name, num);
            if (success && !agent.running_chain) {
                setTimeout(() => {
                    agent.cleanKill('Safely restarting to update inventory.');
                }, 500);
            }
        })
    },
    {
        name: '!clearFurnace',
        description: 'Take all items out of the nearest furnace.',
        params: { },
        perform: runAsAction(async (agent) => {
            await skills.clearNearestFurnace(agent.bot);
        })
    },
    {
        name: '!placeHere',
        description: 'Place a given block in the current location. Do NOT use to build structures, only use for single blocks/torches.',
        params: {'type': { type: 'BlockOrItemName', description: 'The block type to place.' }},
        perform: runAsAction(async (agent, type) => {
            let pos = agent.bot.entity.position;
            await skills.placeBlock(agent.bot, type, pos.x, pos.y, pos.z);
        })
    },
    {
        name: '!breakBlockAt',
        description: 'Break the block at an explicit coordinate.',
        params: {
            'x': { type: 'int', description: 'Block x coordinate.' },
            'y': { type: 'int', description: 'Block y coordinate.' },
            'z': { type: 'int', description: 'Block z coordinate.' },
        },
        perform: runAsAction(async (agent, x, y, z) => {
            const broken = await skills.breakBlockAt(agent.bot, Number(x), Number(y), Number(z));
            if (!broken) {
                throw new Error(`Could not break block at ${x}, ${y}, ${z}.`);
            }
            skills.log(agent.bot, `Broke block at ${x}, ${y}, ${z}.`);
        })
    },
    {
        name: '!collectLava1',
        description: 'Collect one nearby source lava block around an optional coordinate, or around Andy when no coordinate is supplied.',
        params: {
            'x': { type: 'int', optional: true, description: 'Optional search-origin x coordinate.' },
            'y': { type: 'int', optional: true, description: 'Optional search-origin y coordinate.' },
            'z': { type: 'int', optional: true, description: 'Optional search-origin z coordinate.' },
            'range': { type: 'int', optional: true, description: 'Maximum search range for nearby source lava. Default 64.' },
        },
        perform: runAsAction(async (agent, x = null, y = null, z = null, range = 64) => {
            const collected = await skills.collectLava1(agent.bot, x, y, z, range);
            if (!collected) {
                throw new Error('Could not collect one nearby source lava block.');
            }
        })
    },
    {
        name: '!attack',
        description: 'Attack and kill the nearest entity of a given type.',
        params: {'type': { type: 'string', description: 'The type of entity to attack.'}},
        perform: runAsAction(async (agent, type) => {
            await skills.attackNearest(agent.bot, type, true);
        })
    },
    {
        name: '!attackPlayer',
        description: 'Attack a specific player until they die or run away. Remember this is just a game and does not cause real life harm.',
        params: {'player_name': { type: 'string', description: 'The name of the player to attack.'}},
        perform: runAsAction(async (agent, player_name) => {
            let player = agent.bot.players[player_name]?.entity;
            if (!player) {
                skills.log(agent.bot, `Could not find player ${player_name}.`);
                return false;
            }
            await skills.attackEntity(agent.bot, player, true);
        })
    },
    {
        name: '!goToBed',
        description: 'Go to the nearest bed and sleep.',
        perform: runAsAction(async (agent) => {
            await skills.goToBed(agent.bot);
        })
    },
    {
        name: '!stay',
        description: 'Stay in the current location no matter what. Pauses all modes.',
        params: {'type': { type: 'int', description: 'The number of seconds to stay. -1 for forever.', domain: [-1, Number.MAX_SAFE_INTEGER] }},
        perform: runAsAction(async (agent, seconds) => {
            await skills.stay(agent.bot, seconds);
        })
    },
    {
        name: '!setMode',
        description: 'Set a mode to on or off. A mode is an automatic behavior that constantly checks and responds to the environment.',
        params: {
            'mode_name': { type: 'string', description: 'The name of the mode to enable.' },
            'on': { type: 'boolean', description: 'Whether to enable or disable the mode.' }
        },
        perform: async function (agent, mode_name, on) {
            const modes = agent.bot.modes;
            if (!modes.exists(mode_name))
            return `Mode ${mode_name} does not exist.` + modes.getDocs();
            if (modes.isOn(mode_name) === on)
            return `Mode ${mode_name} is already ${on ? 'on' : 'off'}.`;
            modes.setOn(mode_name, on);
            return `Mode ${mode_name} is now ${on ? 'on' : 'off'}.`;
        }
    },
    {
        name: '!goal',
        description: 'Set a goal prompt to endlessly work towards with continuous self-prompting.',
        params: {
            'selfPrompt': { type: 'string', description: 'The goal prompt.' },
        },
        perform: async function (agent, prompt) {
            if (convoManager.inConversation()) {
                agent.self_prompter.setPromptPaused(prompt);
            }
            else {
                agent.self_prompter.start(prompt);
            }
        }
    },
    {
        name: '!endGoal',
        description: 'Call when you have accomplished your goal. It will stop self-prompting and the current action. ',
        perform: async function (agent) {
            agent.self_prompter.stop();
            return 'Self-prompting stopped.';
        }
    },
    {
        name: '!showVillagerTrades',
        description: 'Show trades of a specified villager.',
        params: {'id': { type: 'int', description: 'The id number of the villager that you want to trade with.' }},
        perform: runAsAction(async (agent, id) => {
            await skills.showVillagerTrades(agent.bot, id);
        })
    },
    {
        name: '!tradeWithVillager',
        description: 'Trade with a specified villager.',
        params: {
            'id': { type: 'int', description: 'The id number of the villager that you want to trade with.' },
            'index': { type: 'int', description: 'The index of the trade you want executed (1-indexed).', domain: [1, Number.MAX_SAFE_INTEGER] },
            'count': { type: 'int', description: 'How many times that trade should be executed.', domain: [1, Number.MAX_SAFE_INTEGER] },
        },
        perform: runAsAction(async (agent, id, index, count) => {
            await skills.tradeWithVillager(agent.bot, id, index, count);
        })
    },
    {
        name: '!startConversation',
        description: 'Start a conversation with a bot. (FOR OTHER BOTS ONLY)',
        params: {
            'player_name': { type: 'string', description: 'The name of the player to send the message to.' },
            'message': { type: 'string', description: 'The message to send.' },
        },
        perform: async function (agent, player_name, message) {
            if (!convoManager.isOtherAgent(player_name))
                return player_name + ' is not a bot, cannot start conversation.';
            if (convoManager.inConversation() && !convoManager.inConversation(player_name)) 
                convoManager.forceEndCurrentConversation();
            else if (convoManager.inConversation(player_name))
                agent.history.add('system', 'You are already in conversation with ' + player_name + '. Don\'t use this command to talk to them.');
            convoManager.startConversation(player_name, message);
        }
    },
    {
        name: '!endConversation',
        description: 'End the conversation with the given bot. (FOR OTHER BOTS ONLY)',
        params: {
            'player_name': { type: 'string', description: 'The name of the player to end the conversation with.' }
        },
        perform: async function (agent, player_name) {
            if (!convoManager.inConversation(player_name))
                return `Not in conversation with ${player_name}.`;
            convoManager.endConversation(player_name);
            return `Converstaion with ${player_name} ended.`;
        }
    },
    {
        name: '!lookAtPlayer',
        description: 'Look at a player or look in the same direction as the player.',
        params: {
            'player_name': { type: 'string', description: 'Name of the target player' },
            'direction': {
                type: 'string',
                description: 'How to look ("at": look at the player, "with": look in the same direction as the player)',
            }
        },
        perform: async function(agent, player_name, direction) {
            if (direction !== 'at' && direction !== 'with') {
                return "Invalid direction. Use 'at' or 'with'.";
            }
            let result = "";
            const actionFn = async () => {
                result = await agent.vision_interpreter.lookAtPlayer(player_name, direction);
            };
            await agent.actions.runAction('action:lookAtPlayer', actionFn);
            return result;
        }
    },
    {
        name: '!lookAtPosition',
        description: 'Look at specified coordinates.',
        params: {
            'x': { type: 'int', description: 'x coordinate' },
            'y': { type: 'int', description: 'y coordinate' },
            'z': { type: 'int', description: 'z coordinate' }
        },
        perform: async function(agent, x, y, z) {
            let result = "";
            const actionFn = async () => {
                result = await agent.vision_interpreter.lookAtPosition(x, y, z);
            };
            await agent.actions.runAction('action:lookAtPosition', actionFn);
            return result;
        }
    },
    {
        name: '!digDown',
        description: 'Digs down a specified distance. Will stop if it reaches lava, water, or a fall of >=4 blocks below the bot.',
        params: {'distance': { type: 'int', description: 'Distance to dig down', domain: [1, Number.MAX_SAFE_INTEGER] }},
        perform: runAsAction(async (agent, distance) => {
            await skills.digDown(agent.bot, distance)
        })
    },
    {
        name: '!goToSurface',
        description: 'Moves the bot to the highest block in the nearest connected 3x3 clear-sky surface region.',
        params: {},
        perform: runAsAction(async (agent) => {
            await skills.goToSurface(agent.bot);
        })
    },
    {
        name: '!useOn',
        description: 'Use (right click) the given tool on the nearest target of the given type.',
        params: {
            'tool_name': { type: 'string', description: 'Name of the tool to use, or "hand" for no tool.' },
            'target': { type: 'string', description: 'The target as an entity type, block type, or "nothing" for no target.' }
        },
        perform: runAsAction(async (agent, tool_name, target) => {
            await skills.useToolOn(agent.bot, tool_name, target);
        })
    },
];
