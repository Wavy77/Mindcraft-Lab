import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';

const clientSource = path.resolve('fabric/andy-native-body/src/client/java');

async function javaSources(directory) {
    const result = [];
    for (const entry of await readdir(directory, { withFileTypes: true })) {
        const file = path.join(directory, entry.name);
        if (entry.isDirectory()) result.push(...await javaSources(file));
        else if (entry.name.endsWith('.java')) result.push(file);
    }
    return result;
}

test('native world interaction is driven only through vanilla keybindings', async () => {
    const executorPath = path.join(clientSource, 'com/wavy/andynative/control/MotorExecutor.java');
    const executor = await readFile(executorPath, 'utf8');
    assert.match(executor, /attackKey\.setPressed\(state\.attack\(\)\)/);
    assert.match(executor, /NativeGuiInput\.pressKeyBinding\(client\.options\.useKey\)/);
    assert.match(executor, /useKey\.setPressed\(state\.use\(\)\)/);

    const combined = (await Promise.all(
        (await javaSources(clientSource)).map((file) => readFile(file, 'utf8')),
    )).join('\n');
    for (const forbidden of [
        'andyNativeBody$doAttack',
        'andyNativeBody$handleBlockBreaking',
        'andyNativeBody$doItemUse',
        '.attackBlock(',
        '.updateBlockBreakingProgress(',
        '.interactBlock(',
        'org.spongepowered.asm.mixin.gen.Invoker',
    ]) {
        assert.equal(combined.includes(forbidden), false, `forbidden direct interaction channel: ${forbidden}`);
    }
});

test('background attack and use relax only vanilla cursor-lock gating', async () => {
    const inputMixin = await readFile(
        path.join(clientSource, 'com/wavy/andynative/mixin/MinecraftClientInputMixin.java'),
        'utf8',
    );
    const mixinConfig = await readFile(
        path.resolve('fabric/andy-native-body/src/main/resources/andy_native_body.client.mixins.json'),
        'utf8',
    );
    assert.match(inputMixin, /@ModifyExpressionValue/);
    assert.match(inputMixin, /method = "handleInputEvents"/);
    assert.match(inputMixin, /Mouse;isCursorLocked\(\)Z/);
    assert.match(inputMixin, /allowBackgroundWorldInputKey\(\)/);
    assert.match(mixinConfig, /MinecraftClientInputMixin/);
});
