import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const repositoryRoot = path.resolve(scriptDirectory, '..');
const defaultOperatorOptions = path.join(
    homedir(),
    'Library',
    'Application Support',
    'minecraft1211',
    'options.txt',
);
const defaultBodyOptions = path.join(
    repositoryRoot,
    'fabric',
    'andy-native-body',
    'run',
    'andy',
    'options.txt',
);

const operatorOptions = path.resolve(process.argv[2] ?? defaultOperatorOptions);
const bodyOptions = path.resolve(process.argv[3] ?? defaultBodyOptions);

function parseOption(line) {
    const separator = line.indexOf(':');
    if (separator < 1) return null;
    return {
        key: line.slice(0, separator),
        value: line.slice(separator + 1),
    };
}

function keybindings(lines) {
    const result = new Map();
    for (const line of lines) {
        const option = parseOption(line);
        if (option?.key.startsWith('key_')) result.set(option.key, option.value);
    }
    return result;
}

function safeTimestamp() {
    return new Date().toISOString().replaceAll(':', '-');
}

const [operatorText, bodyText] = await Promise.all([
    readFile(operatorOptions, 'utf8'),
    readFile(bodyOptions, 'utf8'),
]);
const operatorLines = operatorText.split(/\r?\n/);
const bodyLines = bodyText.split(/\r?\n/);
const operatorKeys = keybindings(operatorLines);
const bodyKeys = keybindings(bodyLines);
const changed = [];

const synchronizedLines = bodyLines.map((line) => {
    const option = parseOption(line);
    if (!option?.key.startsWith('key_') || !operatorKeys.has(option.key)) return line;
    const nextValue = operatorKeys.get(option.key);
    if (nextValue !== option.value) {
        changed.push({ key: option.key, before: option.value, after: nextValue });
    }
    return `${option.key}:${nextValue}`;
});

const backupDirectory = path.join(
    path.dirname(bodyOptions),
    'andy-native',
    'backups',
    `keybindings-${safeTimestamp()}`,
);
await mkdir(backupDirectory, { recursive: true });
await Promise.all([
    copyFile(operatorOptions, path.join(backupDirectory, 'operator-options.txt')),
    copyFile(bodyOptions, path.join(backupDirectory, 'body-options.txt')),
]);

const output = synchronizedLines.join('\n');
const temporaryPath = `${bodyOptions}.andy-native.tmp`;
await writeFile(temporaryPath, output, 'utf8');
await rename(temporaryPath, bodyOptions);

const sourceOnly = [...operatorKeys.keys()].filter((key) => !bodyKeys.has(key)).sort();
const targetOnly = [...bodyKeys.keys()].filter((key) => !operatorKeys.has(key)).sort();
console.log(`[andy-keybinds] operator=${operatorOptions}`);
console.log(`[andy-keybinds] body=${bodyOptions}`);
console.log(`[andy-keybinds] backup=${backupDirectory}`);
for (const item of changed) {
    console.log(`[andy-keybinds] changed ${item.key}: ${item.before} -> ${item.after}`);
}
console.log(`[andy-keybinds] synchronized=${bodyKeys.size - targetOnly.length} changed=${changed.length}`);
console.log(`[andy-keybinds] operator_only=${sourceOnly.length} body_only=${targetOnly.length}`);
if (sourceOnly.length) console.log(`[andy-keybinds] unavailable_in_body=${sourceOnly.join(',')}`);
if (targetOnly.length) console.log(`[andy-keybinds] unavailable_in_operator=${targetOnly.join(',')}`);
