import {sceneConfig,evaluateSceneConcept} from '../scene_concepts.js';

export default sceneConfig.concepts.map((definition,index)=>({
    id:definition.id,label:definition.label,color:definition.color,description:definition.description,
    order:100+index,kind:'observational',group:'observed',evidence:'perception',inputs:['sensory'],
    evaluate(features,prior,sensory,experience,history,now) {
        return evaluateSceneConcept(definition.id,sensory,history,now);
    }
}));
