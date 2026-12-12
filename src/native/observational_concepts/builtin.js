// Existing evaluator behavior lives in ConceptActivationObserver; metadata lives here.
const definition = (id, order, color, evidence = 'environment') => ({ id, label: id.replaceAll('_', ' '),
    kind: 'observational', order, color, evidence, inputs: ['sensory'], builtin: true });
export default [
    definition('SURFACE', 0, '#5DCB82', 'view'), definition('CAVE', 1, '#B09BDF', 'view'),
    definition('LAVA_POOL', 2, '#FF9C48', 'LAVA_POOL'),
    ...['SURFACEPOOL','BURIEDPOOL','OPEN','WALL','FLOWDANGER','ISOLATED'].map((id, i) =>
        definition(id, 3+i, id === 'FLOWDANGER' ? '#FF7860' : '#FFC070', 'LAVA_SCENARIOS')),
    ...['LOG','LEAVES','WATER','TREE','RIVER'].map((id, i) => definition(id, 9+i, '#8ABADB', id==='RIVER' ? 'body' : 'view')),
];
