import { loadObservationalConcepts } from '../../src/native/observational_concepts.js';
import { LAVA_SCENARIOS } from '../../src/native/lava_pool_scenarios.js';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const base = 'fabric/andy-native-body/src/client/java/com/wavy/andynative/';
const grow = `${base}conceptgrow/`;
const motor = `${base}motor/`;
const routeReasons = {
  SURFACE: 'Sky and terrain evidence along a proposed route. Context only; no direct motor association.',
  CAVE: 'Burial and enclosure evidence along a proposed route. Context only; no direct motor association.',
  DOWNHILL: 'Descending travel strengthens activation over the episode. A route preference, not a motor command.',
  UPHILL: 'Ascending travel strengthens activation over the episode. GOINGUP carries the actual ascending association.',
  GOINGUP: 'Ascent trend activates the registered ASCENDING association, independently of cost dominance.',
  DIGDOWN: 'Sustained same-column descent activates DIG_DOWN.',
  DIGSIDE: 'Straight horizontal excavation activates DIG_SIDE.',
  BRIDGE: 'Missing floor support on a bridge edge activates BRIDGE; placement needs material and valid geometry.',
  TUNNELING: 'Compound excavation or a change in digging direction. A route preference, with no direct motor association.',
  OFFDIRECTION: 'Movement increases distance from the goal. Raises route cost; does not itself drive a motor.',
  CLOSE: 'CLOSE(attended concept), such as TREE: accumulated related evidence in one attended perception region. Guides front selection and reaches the shared goal threshold at a usable approach; no motor dispatch.',
  OFF: 'Goal-related activation inhibits OFF. At OFF ≥ 0.65 and without an active applicable instruction, turn vision at the current body; follow an observed reduction ≥ 0.03, otherwise walk randomly. Fresh CLOSE completes the goal.',
  SWITCHMOTOR: 'The skill family changes between adjacent edges. A route preference and possible decision boundary.',
  UNCERTAINTY: 'Low confidence in route evidence. Raises route cost; does not select a motor.',
};
const observerReasons = {
  LOG: 'Observed log evidence.', LEAVES: 'Observed leaf evidence.', WATER: 'Observed water evidence.',
  TREE: 'Observed TREE uses its saved Structure Dotting graph.',
  RIVER: 'Requires river_context evidence. Water alone does not identify a river.',
  SURFACE: 'Observed sky or overhead leaf canopy with terrain support; solid burial and submersion inhibit.',
  CAVE: 'Enclosure gates burial and geology evidence; sky inhibits.',
  LAVA_POOL: 'Known connected lava source area and breadth. Evidence used by the explicit portal anchor trial.',
  SURFACEPOOL: 'Exposed lava and open-view evidence; inhibits BURIEDPOOL. No route or motor effect.',
  BURIEDPOOL: 'Enclosed lava and raised-land evidence; inhibited by SURFACEPOOL. No route or motor effect.',
  OPEN: 'Open-view evidence and few raised walls; contributes to FLOWDANGER. No route or motor effect.',
  WALL: 'Raised visible land and enclosure; inhibits OPEN and FLOWDANGER. No route or motor effect.',
  ISOLATED: 'Lava dominates nearby visible samples; excites FLOWDANGER. Approximate view evidence only.',
  FLOWDANGER: 'OPEN and ISOLATED excite; WALL and BURIEDPOOL inhibit. Its only action effect is the latched portal containment gate at 0.60.',
};

// Group public functions and their muscles into one node; do not imply every skill is executable by conceptgrow.
const motors = [
  ['RUN', 'RUN', 'wired', ['W','LOOK'], ['conceptgrow/TravelIntent.java','conceptgrow/ConceptApproachTrial.java'], 'Default travel motor: face the target, then hold W when aligned.'],
  ['ASCENDING', 'ASCENDING', 'wired', ['W','SPRINT','JUMP','LOOK'], ['conceptgrow/TravelIntent.java','conceptgrow/ConceptApproachTrial.java'], 'Face target and hold W + sprint + jump when aligned. An adapter may forbid sprint.'],
  ['BRIDGE', 'bridge', 'wired', ['S','SNEAK','USE','LOOK','SLOT'], ['motor/BridgeFunction.java','task/NativeBridgeTask.java'], 'Backward, sneaking placement. Heading, support, inventory and completion are checked by the adapter.'],
  ['DIG_DOWN', 'digdown', 'wired', ['ATTACK','W','LOOK','SLOT'], ['motor/DigDownFunction.java','motor/DownwardMiningMotor.java','task/NativeDigDownTask.java'], 'Align to the column, latch attack downward, accept tool changes. W is only for centering.'],
  ['DIG_SIDE', 'digSide', 'wired', ['W','ATTACK','LOOK','SLOT'], ['motor/DigSideFunction.java','motor/SideMiningMotor.java'], 'Straight horizontal digging. The concept executor currently accepts level cardinal segments.'],
  ['DIG_UP', 'digUp', 'unwired', ['ATTACK','W','LOOK','SLOT'], ['motor/DigUpFunction.java','motor/UpwardMiningMotor.java'], 'Raw function exists: align upward and latch attack. DIG_UP has no concept executor bridge.'],
  ['DIG_STAIR_DOWN', 'DIG_STAIR_DOWN', 'unwired', [], ['conceptgrow/GrowEdge.java','conceptgrow/ConceptApproachTrial.java'], 'Planner skill exists; concept execution reports CONCEPT_MOTOR_NOT_WIRED.'],
  ['DIG_STAIR_UP', 'DIG_STAIR_UP', 'unwired', [], ['conceptgrow/GrowEdge.java','conceptgrow/ConceptApproachTrial.java'], 'Planner skill exists; concept execution reports CONCEPT_MOTOR_NOT_WIRED.'],
  ['SWIM', 'SWIM', 'unwired', [], ['conceptgrow/GrowEdge.java','conceptgrow/ConceptApproachTrial.java'], 'Declared planner skill; no concept executor bridge.'],
  ['PLACE', 'PLACE', 'unwired', [], ['conceptgrow/GrowEdge.java','conceptgrow/ConceptApproachTrial.java'], 'Declared planner skill; no concept executor bridge.'],
  ['TOWER_UP', 'towerUp', 'standalone', ['W','JUMP','USE','LOOK'], ['motor/TowerUpFunction.java','motor/TowerUpMotor.java','task/NativeTowerUpTask.java'], 'Align with W and aim, then hold jump + use continuously. The adapter supplies alignment and termination evidence.'],
  ['ADAPTIVE_TOWER_UP', 'adaptiveTowerUp', 'standalone', ['W','JUMP','USE','LOOK'], ['motor/AdaptiveTowerUpFunction.java','motor/TowerRhythmMotor.java','control/AdaptiveTowerLearner.java'], 'W and aim align first. TowerRhythmMotor alternates jump, gap, use, gap with adaptive phase timing. No GOINGUP association is declared for this function.'],
  ['MINE_UP', 'mineUp', 'standalone', [], ['motor/MineUpFunction.java','control/TowerToDig.java'], 'Composes upward digging and towering with phase signals.'],
  ['ALIGN', 'align', 'standalone', ['W','LOOK'], ['motor/AlignFunction.java','task/NativeAlignTask.java'], 'Adapter supplies centering feedback; the muscle turns and advances toward center.'],
  ['SPRINT_JUMP', 'sprint jump follower', 'standalone', ['W','S','SPRINT','JUMP','SNEAK','LOOK'], ['motor/SprintJumpSkillFollower.java'], 'Existing route follower: may back up while sneaking to prepare a runway, then sprint and jump forward. Separate from the concept ASCENDING bridge.'],
  ['TOWER_BLOCK', 'tower block follower', 'standalone', ['JUMP','SNEAK','USE','LOOK'], ['motor/TowerBlockSkillFollower.java','motor/PlannedTowerUp.java'], 'Existing route follower wraps the tower muscle and validates support/arrival.'],
  ['SLOW_BRIDGE', 'slow bridge follower', 'standalone', ['W','SNEAK','USE','LOOK'], ['motor/SlowBridgeSkillFollower.java'], 'Existing route follower; separate from the backward BRIDGE primitive.'],
  ['IS_ALIGNED', 'isAligned', 'check', [], ['motor/IsAlignedFunction.java'], 'Read-only footprint containment check; emits no motor input.'],
  ['RETURN_TO_SURFACE', 'returnToSurface', 'stub', [], ['motor/ReturnToSurfaceFunction.java'], 'Empty extension point in current source; emits no motor input.'],
];

export async function routeConceptDefinitions(repoRoot) {
  const model=await readFile(path.join(repoRoot,`${grow}ConceptModel.java`),'utf8');
  const files=[...new Set([...model.matchAll(/(\w+Concept)\.definition\(\)/g)].map(m=>m[1]))];
  const definitions=await Promise.all(files.map(async file=>{
    const source=await readFile(path.join(repoRoot,`${grow}${file}.java`),'utf8');
    const match=source.match(/new ConceptModel\.Definition\("([A-Z_]+)",([\s\S]*?),(null|GrowEdge\.Skill\.([A-Z_]+))\)/);
    if(!match)throw new Error(`Missing isolated concept definition: ${file}`);
    return {name:match[1],associated:match[4],file:`${grow}${file}.java`};
  }));
  return definitions;
}

export async function buildConceptCatalog(repoRoot, graphletRules = new Map()) {
  const read = file => readFile(path.join(repoRoot, file), 'utf8');
  const [model, observer, edge] = await Promise.all([
    read(`${grow}ConceptModel.java`), read('src/native/concept_activation.js'), read(`${grow}GrowEdge.java`),
  ]);
  const nodes = [], edges = [];
  const wire = (source, target, kind, reason, sources) => edges.push({ id: `wire:${edges.length}`, source, target, kind, reason, sources });
  const defs = await routeConceptDefinitions(repoRoot);
  if (!defs.length) throw new Error('ConceptModel registry could not be read');
  for (const {name,associated,file} of defs) {
    const id = `route:${name}`;
    nodes.push({id, label:name, kind:'route', status:'registered', detail:routeReasons[name] || 'Registered route evaluator.', sources:[file,`${grow}ConceptModel.java`,`${grow}RouteConcepts.java`]});
    wire(id, 'policy:route', 'context', 'Contributes to route assessment. Changes to the requested motor or bearing create route boundaries.', [`${grow}RouteConcepts.java`,`${grow}NodeBoundaryRule.java`]);
    if (associated) wire(id, `motor:${associated}`, 'association', `${name} declares ${associated} as its motor association. Strongest active associated concept wins; otherwise travel defaults to RUN.`, [`${grow}ConceptModel.java`]);
  }
  const definitions = await loadObservationalConcepts(path.join(repoRoot, 'src/native/observational_concepts'));
  const observed = definitions.filter(d=>d.group!=='internal').map(d=>d.id);
  if (!observed.length) throw new Error('Observer registry could not be read');
  for (const d of definitions) {
    const internal = d.group==='internal', name=d.id;
    nodes.push({id:`${internal?'internal':'observe'}:${name}`,concept_id:name,label:d.label,kind:internal?'internal':'observe',
      status:d.immediate?'embodied activation':internal?'episodic observation':'observational',detail:d.immediate?d.description:internal
        ? {FEAR:'Low air, recent health loss, or emergency water safety taking control.',FRUSTRATION:'Repeated unresolved failures toward the same goal.',RELIEF:'Observed breathing recovery after a recorded danger.',SATISFACTION:'An observed task attempt reports confirmed completion.'}[name]
        : d.description || observerReasons[name] || 'Registered observer concept.',
      sources:d.immediate ? [`src/native/observational_concepts/${d.source}`,'src/native/embodied_concept.js',`${grow}EmbodiedConceptObserver.java`,...(defs.filter(v=>v.name===name).map(v=>v.file))] : internal ? ['src/native/observational_concepts/internal.js','src/native/experience_stream.js']
        : [`src/native/observational_concepts/${d.source}`,'src/native/concept_activation.js',...(d.id==='REPETITION'?['src/native/repetition_concept.js','src/native/repetition_concept.json']:d.evidence==='perception'?['src/native/scene_concepts.js','src/native/scene_concept.json',`${base}perception/SceneGeometry.java`]:[]),...(LAVA_SCENARIOS.includes(name)?['src/native/lava_pool_scenarios.js']:[]),...(['SURFACE','CAVE','LAVA_POOL'].includes(name)?[`src/native/${name.toLowerCase()}_concept.js`]:[])]});
  }
  nodes.push({id:'experience:recent',label:'Recent embodied events',kind:'experience',status:'factual input',detail:'Applied controls, body observations, system transitions and recording gaps. Separate from concept activation.',sources:['src/native/experience_stream.js',`${base}record/ExperienceEventBuffer.java`]});
  nodes.push({id:'experience:branch-view',label:'Branch perception history',kind:'experience',status:'hypothetical',
    detail:'Independent predicted views and recognition per diffuser. The named goal is an attention parameter; supporting evidence can guide it before an interaction target is reachable.',
    sources:[`${grow}DiffuserPerception.java`,`${grow}ConceptAttention.java`,`${grow}ConceptField.java`,'src/native/diffusion_concepts.json']});
  for(const name of ['CLOSE','OFF']) wire('experience:branch-view',`route:${name}`,'evidence',
    name==='CLOSE' ? 'Related visible blocks combine within one attended region to activate CLOSE(attended concept). The same threshold defines named approach completion.'
      : 'Goal-related concepts inhibit OFF in this branch. Deteriorating evidence adds a regression penalty.',
    [`${grow}ConceptAttention.java`,`${grow}ConceptGrowSearch.java`]);
  nodes.push({id:'experience:episodes',label:'Goal episodes / outcomes',kind:'experience',status:'factual input',detail:'Related task attempts and their observed outcomes, bounded and scoped by world, player and dimension.',sources:['src/native/experience_stream.js']});
  nodes.push({id:'experience:body-concepts',label:'Andy perception and movement',kind:'experience',status:'actual body',
    detail:'Actual eye observations and executed movement feed the same isolated evaluators as the diffuser.',sources:[`${grow}EmbodiedConceptObserver.java`]});
  nodes.push({id:'experience:goal-cells',label:'Attributed goal cells',kind:'experience',status:'actual eye support',
    detail:'Transient 7×7 view cells link to session-scoped observed world blocks and shared feature-to-concept associations. One visible region supplies the supported aim bearing.',
    sources:[`${grow}ConceptCellAttribution.java`,`${grow}GoalCellAttention.java`]});
  nodes.push({id:'policy:explore-alignment',label:'Follow attended cell bearing',kind:'policy',status:'continuous flat-ground steering',
    detail:'Current observed target bearing guides LOOK and forward movement through a checked swept body corridor. Misalignment adds bounded goal-relative OFF. Region commitment rejects transient target switches.',
    sources:[`${grow}EmbodiedConceptNavigation.java`,`${base}conceptcore/AlignmentPolicy.java`]});
  wire('experience:goal-cells','policy:explore-alignment','evidence','Observed support supplies a continuous bearing without hidden target coordinates.',[`${grow}GoalCellAttention.java`]);
  wire('experience:goal-cells','internal:OFF','evidence','Crosshair error adds goal-relative OFF without changing recognition or CLOSE.',[`${base}conceptcore/AlignmentPolicy.java`]);
  for(const input of ['W','LOOK'])wire('policy:explore-alignment',`input:${input}`,'control','Applicable local motor/safety ownership and body corridor checks keep priority.',[`${grow}EmbodiedConceptNavigation.java`]);
  const explorationSource=`${base}conceptcore/ExplorationPolicy.java`;
  nodes.push({id:'policy:geto',label:'Goal exploration',kind:'policy',status:'embodied navigation',
    detail:'Named getto/geto follow an attended observed-cell bearing continuously on safe flat ground. Crosshair misalignment increases OFF; missing evidence or blocked travel yields to the shared turn/scan/explore policy. Active motors keep priority; fresh CLOSE completes the goal.',sources:[explorationSource,`${grow}EmbodiedConceptNavigation.java`]});
  for(const [id,label,detail] of [
    ['instruction','Immediate instruction','An active applicable instruction keeps control until its finite motor step completes; do not interrupt it with an exploration scan.'],
    ['scan','Turn vision · OFF ≥ 0.65','Without an immediate instruction, high OFF, regression, stalling, or a blocked forward step starts a bounded same-position scan.'],
    ['follow','Follow OFF reduction','Choose a safe observed direction with current concept activation and OFF at least 0.03 below the scan baseline.'],
    ['random','Random exploratory walk','If no scanned direction reduces OFF, randomly choose among the least-visited safe neighbors and walk a bounded local step.'],
  ])nodes.push({id:`policy:explore-${id}`,label,kind:'policy',status:'exploration policy',detail,sources:[explorationSource,`${grow}EmbodiedConceptNavigation.java`]});
  wire('policy:geto','policy:explore-scan','gate','OFF ≥ 0.65 and no immediate instruction starts turning the actual view.',[explorationSource]);
  wire('policy:explore-instruction','policy:explore-scan','inhibition','An active finite instruction takes priority over exploratory turning.',[explorationSource]);
  wire('policy:explore-scan','policy:explore-follow','gate','Current concept activation produces an OFF decrease ≥ 0.03 from the saved baseline.',[explorationSource]);
  wire('policy:explore-scan','policy:explore-random','gate','No safe observed direction satisfies the concept-supported OFF reduction.',[explorationSource]);
  for(const id of ['follow','random'])for(const input of ['W','LOOK'])wire(`policy:explore-${id}`,`input:${input}`,'control','Safe native local walking and alignment; one bounded step at a time.',[`${grow}EmbodiedConceptNavigation.java`]);
  wire('policy:explore-scan','input:LOOK','control','Rotate without forward movement and wait for a fresh aligned body observation.',[`${grow}EmbodiedConceptNavigation.java`]);
  for(const name of ['GOINGUP','DIGDOWN','DIGSIDE','BRIDGE'])wire(`internal:${name}`,'policy:explore-instruction','context','Motor-associated activation is instructional only while the corresponding applicable motor step is active.',[`${grow}ConceptModel.java`,`${grow}EmbodiedConceptNavigation.java`]);
  for(const d of definitions.filter(d=>d.immediate)) {
    wire('experience:body-concepts',`${d.group==='internal'?'internal':'observe'}:${d.id}`,'evidence','Shared isolated evaluator applied to actual Andy observations.',[`${grow}EmbodiedConceptObserver.java`]);
  }
  nodes.push({id:'policy:dig-worksite',label:'Surface dig worksite',kind:'policy',status:'observed local ground',
    detail:'Actual-heading OFF rises toward observed edges and falls toward supported ground. Turn and take short checked steps while concepts update; no candidate worksite destination is scored. DIGSITE/GOAL evaluate current feet only, then the starter chain invokes descent.',
    sources:[`${grow}ObservedTerrainConcepts.java`,`${grow}DigWorksiteNavigation.java`,`${base}conceptcore/DigWorksitePolicy.java`]});
  for(const name of ['SURFACE','CAVE','EDGE','ELEVATION','DIGSITE','GOAL'])wire(`observe:${name}`,'policy:dig-worksite',
    ['CAVE','EDGE','ELEVATION'].includes(name)?'inhibition':'evidence','Observed regional evidence supports the current-feet goal; unknown support cannot qualify.',[`${base}conceptcore/DigWorksitePolicy.java`]);
  wire('internal:OFF','policy:dig-worksite','attention','Current-heading OFF gates turning versus short forward exploration; a complete worksite is not needed to explore.',[`${grow}WorksiteHeading.java`,`${grow}DigWorksiteNavigation.java`]);
  for(const input of ['W','LOOK'])wire('policy:dig-worksite',`input:${input}`,'control','Observe, turn away from high OFF, take a short supported step, and update concepts.',[`${grow}DigWorksiteNavigation.java`]);
  for(const name of ['OFF','CLOSE'])wire(`internal:${name}`,'policy:geto','attention',name==='OFF'?'Threshold gates same-body vision turning; a concept-supported decrease selects a direction.':'Fresh regional evidence must reach the goal threshold.',[`${grow}EmbodiedConceptNavigation.java`,explorationSource]);
  for (const d of definitions.filter(d=>d.group==='internal'&&!d.immediate)) {
    wire(['FRUSTRATION','SATISFACTION'].includes(d.id)?'experience:episodes':'experience:recent',`internal:${d.id}`,'evidence','Requested factual experience and current perception support this internal concept. No motor dispatch.',['src/native/observational_concepts/internal.js']);
  }
  for (const [source,target,kind,strength] of [
    ['SURFACEPOOL','BURIEDPOOL','inhibition',.65], ['BURIEDPOOL','SURFACEPOOL','inhibition',.2],
    ['OPEN','WALL','inhibition',.25], ['WALL','OPEN','inhibition',.3],
    ['ISOLATED','FLOWDANGER','evidence',.5], ['OPEN','FLOWDANGER','evidence',.25],
    ['WALL','FLOWDANGER','inhibition',.2], ['BURIEDPOOL','FLOWDANGER','inhibition',.1],
  ]) wire(`observe:${source}`,`observe:${target}`,kind,`${source} ${kind==='inhibition' ? 'suppresses' : 'excites'} ${target} with strength ${strength}, scaled by current perceptual availability.`, ['src/native/lava_pool_scenarios.js']);
  nodes.push({id:'policy:portal-containment',label:'Portal containment ≥ 0.60',kind:'policy',status:'gated',
    detail:'Only FLOWDANGER can enable this group. Check three pin-relative solid cells before upper casting water; reuse scaffold repair. Low, stale or unrelated pool evidence skips the group. Decision is latched for this replay.',
    sources:['src/native/portal_symbolic_plan.js',`${base}replay/PortalFlowDangerGate.java`]});
  wire('observe:FLOWDANGER','policy:portal-containment','gate','Fresh pool activation ≥ 0.60 enables the three-cell containment group. No route, stance, or motor-ranking effects.', ['src/native/portal_symbolic_plan.js',`${base}replay/PortalFlowDangerGate.java`]);
  nodes.push({ id: 'experience:graphlet', label: 'Live graph match', kind: 'experience', status: 'Structure Dotting',
    detail: 'A connected graph found in the current vision sample can activate a concept wired in Structure Dotting.',
    sources: ['tools/graphml-visualizer/graphlet-matcher.js'] });
  for (const id of new Set(['TREE', ...graphletRules.keys()])) {
    const target = nodes.find(node => node.id === `observe:${id}`);
    if (!target) continue;
    target.status = graphletRules.has(id) ? 'Saved structure' : 'Awaiting structure';
    target.detail = 'Full graph matches give 100% observed activation. Partial matches are capped at 75%. Live graph analysis is required.';
    if (graphletRules.has(id)) wire('experience:graphlet', target.id, 'evidence', 'The saved structure supplies the observed activation.',
      ['tools/graphml-visualizer/graphlet-matcher.js','src/native/concept_activation.js']);
  }
  nodes.push({id:'policy:route',label:'Route assessment',kind:'policy',status:'decision',detail:'All route concepts can co-activate. Dominant concept proposes the charged preference cost. Named-concept diffusion accepts its first usable prefix without a second world validation pass; coordinate conceptgrow remains a preview.',sources:[`${grow}RouteConcepts.java`,`${grow}ConceptGrowSearch.java`,`${grow}NodeBoundaryRule.java`]});
  nodes.push({id:'policy:execute',label:'Explicit execution',kind:'policy',status:'opt-in',detail:'conceptgrowto / conceptgrowexecute and the portal approach trial execute finalized routes. Geometry, protected blocks and arrival checks remain in adapters.',sources:[`${grow}ConceptGrowNavigation.java`,`${grow}ConceptApproachTrial.java`]});
  wire('policy:route','policy:execute','dispatch','A finalized route plus an explicit execution request hands macro phases to the executor; named-concept routes are ready at first acceptance.',[`${grow}ConceptApproachTrial.java`]);
  for (const [name,label,status,controls,files,detail] of motors) {
    const sources=files.map(file=>base+file);
    nodes.push({id:`motor:${name}`,label,kind:'motor',status,detail,sources});
    if (status==='wired') wire('policy:execute',`motor:${name}`,'dispatch',name==='RUN' ? 'Default travel when no active motor-associated concept selects another skill.' : 'Executes an accepted route phase of this skill after applicability checks.',[`${grow}ConceptApproachTrial.java`]);
    for (const key of controls) wire(`motor:${name}`,`input:${key}`,'control',`${label} can emit ${key}; aim, phase and adapter readiness determine when it is held.`,sources);
  }
  const physics = `${base}diffuser/`;
  nodes.push({id:'policy:physics-diffuser',label:'Physics diffuser',kind:'policy',status:'ghost preview',
    detail:'Hypothetical eye observations and goal-relative route concepts rank candidate motors. Each proposal must earn a valid trajectory in collision physics. Nodes mark motor switches and steering changes.',
    sources:[`${physics}DiffuserMotorPolicy.java`,`${physics}DiffuserSearch.java`,`${physics}PhysicsDiffuserSession.java`]});
  for (const name of ['CLOSE','OFF','GOINGUP','DIGDOWN','DIGSIDE','UPHILL','DOWNHILL','BRIDGE','SWITCHMOTOR','OFFDIRECTION','TUNNELING','UNCERTAINTY'])
    wire(`route:${name}`, 'policy:physics-diffuser', 'context', 'The coordinate route reports goal-relative and motor evidence at each decision.',
      [`${physics}DiffuserSearch.java`]);
  for (const name of ['OPEN','SURFACE','CAVE','WATER'])
    wire(`observe:${name}`, 'policy:physics-diffuser', 'evidence', 'A sampled hypothetical eye view contributes evidence alongside geometry and material availability.',
      [`${grow}DiffuserNodeConcepts.java`,`${physics}DiffuserMotorPolicy.java`]);
  for (const [name, effect] of [
    ['RUN','a continuous sprint-jump on supported ground with full headroom'], ['ASCENDING','a supported jump to higher terrain'],
    ['ALIGN','centering and stopping the footprint'], ['SPRINT_JUMP','a sprint-jump across a gap with a live landing check'],
    ['DIG_SIDE','breaking a reachable side contact'], ['DIG_UP','breaking reachable overhead blocks'],
    ['DIG_DOWN','breaking support above a safe landing'], ['DIG_STAIR_DOWN','opening a descending stair'],
    ['DIG_STAIR_UP','opening an ascending stair'], ['SWIM','moving through supported still water'],
    ['PLACE','placing one reachable support'], ['BRIDGE','backward sneaking over new support'],
    ['SLOW_BRIDGE','forward sneaking over new support'], ['TOWER_UP','jumping and placing support below the feet'],
    ['ADAPTIVE_TOWER_UP','a timed jump and placement'], ['TOWER_BLOCK','a jump and placement after excavation'],
    ['MINE_UP','clearing reachable overhead blocks and towering'], ['IS_ALIGNED','assessing footprint containment'],
  ]) wire('policy:physics-diffuser', `motor:${name}`, 'simulation', `Ghost checks ${effect} against branch-local terrain and inventory.`,
    [`${physics}DiffuserMotorPolicy.java`,`${physics}DiffuserSearch.java`]);

  nodes.push({id:'motor:GATHER_SCAFFOLD',label:'Gather scaffold',kind:'motor',status:'ghost preparation',
    detail:'If a climb needs material, the ghost can mine reachable dirt without removing its own support and predict picking up that dirt.',
    sources:[`${physics}DiffuserMotorPolicy.java`,`${physics}DiffuserSearch.java`]});
  wire('route:GOINGUP','motor:GATHER_SCAFFOLD','simulation','A shortage can motivate gathering before the climb.',
    [`${physics}DiffuserMotorPolicy.java`]);
  wire('motor:GATHER_SCAFFOLD','policy:physics-diffuser','context','Predicted drops add to the branch inventory.',
    [`${physics}DiffuserSearch.java`]);
  wire('motor:MINE_UP','motor:DIG_UP','composition','Digging phase delegates to digUp.',[`${motor}MineUpFunction.java`]);
  wire('motor:MINE_UP','motor:TOWER_UP','composition','Towering phase delegates to towerUp.',[`${motor}MineUpFunction.java`]);
  const keys={W:'W · forward',S:'S · backward',A:'A · left',D:'D · right',JUMP:'Space · jump',SPRINT:'Sprint',SNEAK:'Shift · sneak',ATTACK:'LMB · attack',USE:'RMB · use',LOOK:'Mouse · aim',SLOT:'Hotbar slot'};
  for (const [name,label] of Object.entries(keys)) nodes.push({id:`input:${name}`,label,kind:'input',status:'primitive input',detail:'Native motor input. Wires show possible outputs, not a currently held key.',sources:[`${base}control/MotorSnapshot.java`]});
  const skills=edge.match(/enum Skill \{([^}]+)\}/)?.[1].match(/[A-Z_]+/g) || [];
  for (const skill of skills) if (!nodes.some(n=>n.id===`motor:${skill}`)) throw new Error(`Missing motor documentation: ${skill}`);
  await Promise.all([...new Set(nodes.flatMap(n=>n.sources).concat(edges.flatMap(e=>e.sources)))].map(read));
  return {nodes,edges,source:'Current native checkout',conceptCount:defs.length+definitions.length};
}
