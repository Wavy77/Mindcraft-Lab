import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { experienceFromTelemetry } from '../../src/native/perception_features.js';
import { ConceptActivationObserver } from '../../src/native/concept_activation.js';

test('canonical eye features drive live concepts instead of crosshair, held item or hidden terrain summaries',()=> {
    const state={connected_to_world:true,client_keys:{attack:true,use:true},selected_item:{item:'minecraft:oak_log'},
        raycast:{type:'block',block:'minecraft:stone'},
        environment_perception:{valid:true,features:{sky:1,neighbor_sky:1,terrain:1,burial:0},
            view:{valid:true,features_source:'eye_ray_grid_v1',coverage:1,
                features:{log:.65,leaves:.65,water:0,sky:0,neighbor_sky:0,terrain:0,burial:1,enclosure:1,geology:1}}}};
    const features=experienceFromTelemetry(state,1000);
    assert.equal(features.log,.65);assert.equal(features.leaves,.65);assert.equal(features.sky,0);assert.equal(features.burial,1);
    const observer=new ConceptActivationObserver();observer.update(features,0);observer.update(features,500);
    assert.equal(observer.values.TREE,.487);assert.equal(observer.values.SURFACE,0);assert.ok(observer.values.CAVE>.6);
    state.environment_perception.view.features.log=0;state.environment_perception.view.features.leaves=0;
    assert.equal(experienceFromTelemetry(state,1000).log,0,'a held log cannot inject visual evidence');
});

const fixture=new URL('../../fabric/andy-native-body/build/diffuser-observer-parity.json',import.meta.url);
test('native branch observer and live JS observer agree on the same visual stream',
    {skip:!existsSync(fixture) && 'Run DiffuserVisionTest first to generate the native observer fixture'},()=> {
        const observer=new ConceptActivationObserver();
        for(const frame of JSON.parse(readFileSync(fixture,'utf8'))) {
            observer.update(frame.features,frame.now);
            for(const [name,expected] of Object.entries(frame.expected))
                assert.ok(Math.abs(observer.values[name]-expected)<1e-9,`${name}: native=${expected} live=${observer.values[name]}`);
        }
    });
