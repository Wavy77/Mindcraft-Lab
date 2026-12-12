// BODY owns these activations. Cognition publishes the same sample without another filter.
export function embodiedConcept(id, order, color = '#E7BB73') {
    return {
        id, label:id.replaceAll('_',' '), order, color, kind:'observational', group:'internal',
        description:'Shared concept activation owned by Andy’s body; evaluated immediately from actual perception and movement.',
        evidence:'perception', inputs:['sensory'], immediate:true,
        evaluate(features, prior, state, experience, history, now) {
            const sample=state?.embodied_concepts;
            const value=sample?.values?.[id];
            const age=now-sample?.observation_at_ms;
            const evidence=sample?.concept_observations?.[id];
            const valid=Boolean(state?.connected_to_world && sample?.valid && sample.owner==='andy'
                && evidence?.valid!==false && Number.isFinite(value) && value>=0 && value<=1 && age>=-1000 && age<=1500);
            return {raw:valid?value:0, unavailable:!valid,
                observation:{valid,coverage:valid?(evidence?.coverage??sample.coverage):0,observation_at_ms:sample?.observation_at_ms??null},
                target_scope:sample?.goal_concept??null, contributions:{body:valid?value:0},
                cost:sample?.costs?.[id]??0};
        },
    };
}
