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

test('focused BODY teleoperation observes physical keys and overlays panel keys without writing physical state', async () => {
    const executor = await readFile(
        path.join(clientSource, 'com/wavy/andynative/control/MotorExecutor.java'),
        'utf8',
    );
    const body = await readFile(
        path.join(clientSource, 'com/wavy/andynative/BodyRuntime.java'),
        'utf8',
    );
    const keyboardMixin = await readFile(
        path.join(clientSource, 'com/wavy/andynative/mixin/KeyboardMixin.java'),
        'utf8',
    );
    const mixinConfig = await readFile(
        path.resolve('fabric/andy-native-body/src/main/resources/andy_native_body.client.mixins.json'),
        'utf8',
    );

    const directStart = executor.indexOf('public MotorSnapshot tickDirect');
    const directEnd = executor.indexOf('public boolean directKeyHeld', directStart);
    const directMethod = executor.slice(directStart, directEnd);
    assert.match(directMethod, /options\.forwardKey\.isPressed\(\)/);
    assert.match(directMethod, /physical\.withPanelInput\(panel\)/);
    assert.match(directMethod, /applied\.extraKeysOver\(physical\)/);
    assert.match(directMethod, /observe\(client, clientTick, MotorSource\.TELEOP, applied\)/);
    assert.doesNotMatch(directMethod, /setPressed\(/);
    assert.equal(directMethod.includes('apply('), false);
    assert.match(body, /if \(!teleoperation\.isLocal\(\)\) \{[\s\S]*?woodCollector\.tick/u);
    assert.match(body, /executor\.tickDirect\(client, clientTick, directMouseDx, directMouseDy, panel\)/);
    assert.match(keyboardMixin, /handleBodyKeyInput\(input, action\)/);
    assert.match(mixinConfig, /KeyboardMixin/);
    assert.match(mixinConfig, /TeleopKeyBindingMixin/);
});

test('BODY recording registers GUI crafting and command semantic hooks', async () => {
    const mixinConfig = await readFile(
        path.resolve('fabric/andy-native-body/src/main/resources/andy_native_body.client.mixins.json'),
        'utf8',
    );
    for (const mixin of [
        'ClientPlayNetworkHandlerMixin',
        'ClientPlayerEntityMixin',
        'ClientPlayerInteractionManagerMixin',
        'CraftingResultSlotMixin',
        'MinecraftClientScreenMixin',
    ]) {
        assert.match(mixinConfig, new RegExp(mixin));
    }
});

test('operator registers both /andy and /nd instruction forwarders', async () => {
    const source = await readFile(
        path.join(clientSource, 'com/wavy/andynative/AndyNativeBodyClient.java'),
        'utf8',
    );
    assert.match(source, /literal\("andy"\)/);
    assert.match(source, /literal\("nd"\)/);
});
