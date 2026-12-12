import {evaluateRepetition,repetitionConfig} from '../repetition_concept.js';
export default {
    id:'REPETITION',label:'REPETITION',color:repetitionConfig.color,description:repetitionConfig.description,
    order:110,kind:'observational',group:'observed',evidence:'perception',inputs:['sensory'],
    evaluate(features,prior,sensory,experience,history,now) {return evaluateRepetition(sensory,history,now);}
};
