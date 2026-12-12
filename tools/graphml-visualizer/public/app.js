(() => {
  const EDGE_COLORS = {
    success: '#78c6ff',
    failure: '#e05d68',
    'instruction-reference': '#e4a94f',
    dependency: '#5fbcae',
    'information-reference': '#a78bfa',
    'duplicate-reference': '#9099a3',
    suppression: '#ff6b9a',
    unknown: '#aeb8c2',
  };

  const CATEGORY_ACCENTS = {
    craft: '#43c59e',
    collect: '#4da3ff',
    search: '#e4a94f',
    verifier: '#e4a94f',
    movement: '#59d4d8',
    spatial_analysis: '#a78bfa',
    failure: '#e05d68',
    instruction: '#78c6ff',
    command: '#4da3ff',
    action: '#59d4d8',
    semantic: '#a78bfa',
    proposal: '#43c59e',
    information: '#a78bfa',
    'rem-template': '#43c59e',
    'rem-call': '#43c59e',
    pin_finder: '#43c59e',
    'pin-finder': '#43c59e',
  };

  const LAYOUT_LABELS = {
    chain: 'Chain-oriented',
    depth: 'Layered by depth',
    force: 'Force / Organic',
    breadthfirst: 'Breadthfirst',
  };

  const NODE_VISUALS = {
    normalMin: 52,
    normalBase: 56,
    importantMax: 86,
    selected: 96,
  };

  const NODE_KIND_DEFINITIONS = [
    ['direct-command', 'Direct command bound'],
    ['upstream-template', 'Upstream command-template bound'],
    ['action-line', 'Action-line bound'],
    ['internal-skill', 'Internal-skill algorithm bound'],
    ['pin-finder', 'Pin-finder algorithm bound'],
    ['information-output', 'Information output'],
    ['information-input', 'Information input'],
    ['instruction-chain', 'Instruction / chain entry'],
    ['failure-router', 'Failure / repair router'],
    ['system-runtime', 'System / memory runtime'],
  ];
  const NODE_KIND_LABELS = Object.fromEntries(NODE_KIND_DEFINITIONS);
  const LEFT_TRIANGLE_POINTS = '-0.857 -0.072 -0.888 -0.054 -0.911 -0.036 -0.924 -0.018 -0.928 0 -0.924 0.018 -0.911 0.036 -0.888 0.054 -0.857 0.072 0.767 0.884 0.822 0.907 0.869 0.918 0.909 0.918 0.942 0.906 0.967 0.882 0.985 0.846 0.996 0.799 1 0.74 1 -0.74 0.996 -0.799 0.985 -0.846 0.967 -0.882 0.942 -0.906 0.909 -0.918 0.869 -0.918 0.822 -0.907 0.767 -0.884';
  const RIGHT_TRIANGLE_POINTS = '0.857 0.072 0.888 0.054 0.911 0.036 0.924 0.018 0.928 0 0.924 -0.018 0.911 -0.036 0.888 -0.054 0.857 -0.072 -0.767 -0.884 -0.822 -0.907 -0.869 -0.918 -0.909 -0.918 -0.942 -0.906 -0.967 -0.882 -0.985 -0.846 -0.996 -0.799 -1 -0.74 -1 0.74 -0.996 0.799 -0.985 0.846 -0.967 0.882 -0.942 0.906 -0.909 0.918 -0.869 0.918 -0.822 0.907 -0.767 0.884';
  const DOUBLE_TRIANGLE_POINTS = '-1 0 -0.18 -1 0 0 0.18 -1 1 0 0.18 1 0 0 -0.18 1';

  const GRAPH_MIN_ZOOM = 0.05;
  const GRAPH_MAX_ZOOM = 3;

  const LABEL_ZOOM = {
    far: 0.28,
    medium: 0.56,
  };

  const SIGNAL_COLORS = {
    p: '#b86cff',
    s: '#53a8ff',
    g: '#74f0bd',
    d: '#ffb45b',
  };
  const LOG_REPLAY_SIGNAL_INTERVAL_MS = 280;
  const LOG_REPLAY_EDGE_MS = 380;
  const LOG_REPLAY_NODE_RING_MS = 300;
  const SIGNAL_THRESHOLD = 3;

  const state = {
    cy: null,
    graph: null,
    selectedElement: null,
    hoveredElement: null,
    serverStatus: null,
    eventSource: null,
    lastLoadSource: null,
    filterSignature: '',
    currentGraphMLText: '',
    currentSourceInfo: null,
    internalSkillDocs: new Map(),
    sourceSnippetCache: new Map(),
    undoStack: [],
    ignoreServerReloadUntil: 0,
    activeView: 'graph',
    signalRun: {
      id: 0,
      running: false,
      counters: new Map(),
      badges: new Map(),
      timers: [],
      conclusion: null,
    },
    logReplay: {
      id: 0,
      running: false,
      timers: [],
      animationFrame: 0,
      activeSignals: [],
      events: [],
      filename: '',
      currentIndex: -1,
      currentMotion: 0,
      motionCount: 0,
      cursorNodeId: '',
      matchedMotionCount: 0,
      unmatchedMotionCount: 0,
    },
    hippocampalGate: {
      active: false,
      pending: [],
      busy: false,
    },
    graphEditBusy: false,
    chainDeleteBusy: false,
    labelVisibilityMode: '',
    labelUpdateFrame: 0,
    sidebarResizeTimer: null,
    systemNodeMarks: new Map(),
    layoutSettings: {
      chainSpacing: 84,
      nodeDistance: 78,
    },
    spacingRelayoutTimer: null,
    sidebarResize: {
      active: false,
      pointerId: null,
    },
    graphGesture: {
      lastScale: 1,
    },
    renameGuard: {
      id: '',
      at: 0,
    },
  };

  const dom = {
    appShell: document.querySelector('.app-shell'),
    leftSidebar: document.getElementById('leftSidebar'),
    leftDefaultContent: document.getElementById('leftDefaultContent'),
    leftSelectionContent: document.getElementById('leftSelectionContent'),
    leftResizeHandle: document.getElementById('leftResizeHandle'),
    cy: document.getElementById('cy'),
    graphStage: document.querySelector('.graph-stage'),
    conceptWebView: document.getElementById('conceptWebView'),
    conceptMonitorView: document.getElementById('conceptMonitorView'),
    conceptMonitorViewTab: document.getElementById('conceptMonitorViewTab'),
    graphViewTab: document.getElementById('graphViewTab'),
    conceptViewTab: document.getElementById('conceptViewTab'),
    motorViewTab: document.getElementById('motorViewTab'),
    primitiveMotorView: document.getElementById('primitiveMotorView'),
    conceptReplayViewTab: document.getElementById('conceptReplayViewTab'),
    conceptReplayView: document.getElementById('conceptReplayView'),
    serverState: document.getElementById('serverState'),
    fileInput: document.getElementById('fileInput'),
    logInput: document.getElementById('logInput'),
    refreshLatestBtn: document.getElementById('refreshLatestBtn'),
    watchDirInput: document.getElementById('watchDirInput'),
    setWatchDirBtn: document.getElementById('setWatchDirBtn'),
    loadStatus: document.getElementById('loadStatus'),
    layoutMode: document.getElementById('layoutMode'),
    fitBtn: document.getElementById('fitBtn'),
    relayoutBtn: document.getElementById('relayoutBtn'),
    resetViewBtn: document.getElementById('resetViewBtn'),
    chainSpacingInput: document.getElementById('chainSpacingInput'),
    nodeDistanceInput: document.getElementById('nodeDistanceInput'),
    neighborhoodOnlyInput: document.getElementById('neighborhoodOnlyInput'),
    searchInput: document.getElementById('searchInput'),
    clearSearchBtn: document.getElementById('clearSearchBtn'),
    searchStatus: document.getElementById('searchStatus'),
    sleepStateBtn: document.getElementById('sleepStateBtn'),
    remStateBtn: document.getElementById('remStateBtn'),
    clearSignalsBtn: document.getElementById('clearSignalsBtn'),
    implementSignalsBtn: document.getElementById('implementSignalsBtn'),
    undoGraphBtn: document.getElementById('undoGraphBtn'),
    signalStatus: document.getElementById('signalStatus'),
    showSuccessInput: document.getElementById('showSuccessInput'),
    showFailureInput: document.getElementById('showFailureInput'),
    showRepairsInput: document.getElementById('showRepairsInput'),
    showPlaceholderFailuresInput: document.getElementById('showPlaceholderFailuresInput'),
    showReferenceInput: document.getElementById('showReferenceInput'),
    showDuplicateReferenceInput: document.getElementById('showDuplicateReferenceInput'),
    nodeKindFilters: [...document.querySelectorAll('[data-node-kind-filter]')],
    typeFilter: document.getElementById('typeFilter'),
    categoryFilter: document.getElementById('categoryFilter'),
    minDepthInput: document.getElementById('minDepthInput'),
    maxDepthInput: document.getElementById('maxDepthInput'),
    graphTitle: document.getElementById('graphTitle'),
    graphSubtitle: document.getElementById('graphSubtitle'),
    graphStats: document.getElementById('graphStats'),
    graphWatchStatus: document.getElementById('graphWatchStatus'),
    graphLayoutStatus: document.getElementById('graphLayoutStatus'),
    toggleLeftSidebarBtn: document.getElementById('toggleLeftSidebarBtn'),
    signalLayer: document.getElementById('signalLayer'),
    logReplayPanel: document.getElementById('logReplayPanel'),
    snapshotSummary: document.getElementById('snapshotSummary'),
    metadataList: document.getElementById('metadataList'),
    selectionPanel: document.getElementById('selectionPanel'),
    closeSelectionBtn: document.getElementById('closeSelectionBtn'),
    hippocampalProposalPanel: document.getElementById('hippocampalProposalPanel'),
    signalSummaryPanel: document.getElementById('signalSummaryPanel'),
  };

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    dom.showFailureInput.checked = false;
    dom.showPlaceholderFailuresInput.checked = false;
    registerLayouts();
    initCytoscape();
    initSidebarWidth();
    syncLayoutSettingControls();
    initResponsiveSidebars();
    bindEvents();
    renderConceptWeb();
    setMainView(isConceptMonitorHash() ? 'concept-monitor' : location.hash === '#concept-web' ? 'concept' : location.hash === '#concept-replay' ? 'concept-replay' : location.hash === '#primitive-motor' ? 'motor' : 'graph');
    await loadServerStatus();
    await loadInternalSkillDocs();
    connectEvents();

    state.lastLoadSource = 'native-memory';
    await loadNativeMemory();
    setInterval(() => {
      if (state.lastLoadSource === 'native-memory' && !document.hidden) void loadNativeMemory();
    }, 1500);
    dom.refreshLatestBtn.textContent = 'Reload Native Memory';
    [dom.sleepStateBtn, dom.remStateBtn, dom.implementSignalsBtn].forEach(button => {
      button.disabled = true;
      button.title = 'Sleep / REM processing is temporarily disabled.';
    });
    dom.signalStatus.textContent = 'Sleep / REM processing temporarily disabled.';
  }

  function registerLayouts() {
    if (window.cytoscapeFcose && window.cytoscape) {
      window.cytoscape.use(window.cytoscapeFcose);
    }
  }

  function initCytoscape() {
    state.cy = cytoscape({
      container: dom.cy,
      minZoom: GRAPH_MIN_ZOOM,
      maxZoom: GRAPH_MAX_ZOOM,
      wheelSensitivity: 0,
      autoungrabify: false,
      style: [
        {
          selector: 'node',
          style: {
            width: 'data(nodeSize)',
            height: 'data(nodeSize)',
            'background-color': 'data(nodeColor)',
            'background-opacity': 0.98,
            'border-width': 'data(borderWidth)',
            'border-color': 'data(borderColor)',
            label: 'data(visibleLabel)',
            color: '#f3f8fc',
            'font-size': 9,
            'font-weight': 700,
            'text-valign': 'center',
            'text-halign': 'center',
            'text-margin-x': 'data(labelOffsetX)',
            'text-margin-y': 0,
            'text-wrap': 'wrap',
            'text-max-width': 'data(labelWidth)',
            'text-outline-width': 0,
            'overlay-padding': 4,
            'overlay-opacity': 0,
            'z-index': 5,
          },
        },
        {
          selector: 'node[nodeKind = "direct-command"]',
          style: {
            shape: 'ellipse',
            'background-color': '#246fb5',
            'border-color': 'data(borderColor)',
            'border-width': 'data(borderWidth)',
          },
        },
        {
          selector: 'node[nodeKind = "upstream-template"]',
          style: {
            shape: 'polygon',
            'shape-polygon-points': LEFT_TRIANGLE_POINTS,
            'background-color': '#246fb5',
            'border-color': 'data(borderColor)',
            'border-width': 'data(borderWidth)',
          },
        },
        {
          selector: 'node[nodeKind = "action-line"]',
          style: {
            shape: 'hexagon',
            'background-color': '#b86622',
            'border-color': '#ffd08a',
            'border-width': 2.4,
          },
        },
        {
          selector: 'node[nodeKind = "internal-skill"]',
          style: {
            shape: 'hexagon',
            'background-color': '#19775e',
            'border-color': '#74f0bd',
            'border-width': 2.4,
          },
        },
        {
          selector: 'node[nodeKind = "pin-finder"]',
          style: {
            shape: 'tag',
            'background-color': '#19775e',
            'border-color': '#43c59e',
            'border-width': 2.4,
          },
        },
        {
          selector: 'node[nodeKind = "information-output"]',
          style: {
            shape: 'polygon',
            'shape-polygon-points': RIGHT_TRIANGLE_POINTS,
            'background-color': '#246fb5',
            'border-color': '#a78bfa',
            'border-width': 2.6,
          },
        },
        {
          selector: 'node[nodeKind = "information-input"]',
          style: {
            shape: 'polygon',
            'shape-polygon-points': LEFT_TRIANGLE_POINTS,
            'background-color': '#246fb5',
            'border-color': '#c4b5fd',
            'border-width': 2.6,
          },
        },
        {
          selector: 'node[nodeKind = "instruction-chain"]',
          style: {
            shape: 'round-rectangle',
            'background-color': '#98313c',
            'border-color': '#ff9aa4',
            'border-width': 2.6,
          },
        },
        {
          selector: 'node[nodeKind = "failure-router"]',
          style: {
            shape: 'ellipse',
            'background-color': '#8f2f3b',
            'border-color': '#ff4f5e',
            'border-width': 2.7,
          },
        },
        {
          selector: 'node[nodeKind = "system-runtime"]',
          style: {
            shape: 'polygon',
            'shape-polygon-points': LEFT_TRIANGLE_POINTS,
            'background-color': '#246fb5',
            'border-color': 'data(borderColor)',
            'border-width': 'data(borderWidth)',
          },
        },
        {
          selector: 'node[visualRole = "command"]',
          style: {
            'background-color': '#246fb5',
          },
        },
        {
          selector: 'node[visualRole = "high-level-function"]',
          style: {
            'background-color': '#19775e',
            'border-color': '#74f0bd',
          },
        },
        {
          selector: 'node[visualRole = "instruction"]',
          style: {
            'background-color': '#98313c',
            'border-color': '#ff9aa4',
          },
        },
        {
          selector: 'node[visualRole = "action-line"]',
          style: {
            'background-color': '#b86622',
            'border-color': '#ffd08a',
          },
        },
        {
          selector: 'node[visualRole = "info-processing"]',
          style: {
            'background-color': '#6f49b6',
            'border-color': '#c4b5fd',
          },
        },
        {
          selector: 'node[visualRole = "clock-runtime"]',
          style: {
            'background-color': '#168b8f',
            'border-color': '#73e3df',
          },
        },
        {
          selector: 'node[visualShape = "circle"]',
          style: {
            shape: 'ellipse',
          },
        },
        {
          selector: 'node[visualShape = "forward-triangle"]',
          style: {
            shape: 'polygon',
            'shape-polygon-points': RIGHT_TRIANGLE_POINTS,
          },
        },
        {
          selector: 'node[visualShape = "backward-triangle"]',
          style: {
            shape: 'polygon',
            'shape-polygon-points': LEFT_TRIANGLE_POINTS,
          },
        },
        {
          selector: 'node[visualShape = "double-triangle"]',
          style: {
            shape: 'polygon',
            'shape-polygon-points': DOUBLE_TRIANGLE_POINTS,
          },
        },
        {
          selector: 'node[visualShape = "square"]',
          style: {
            shape: 'round-rectangle',
          },
        },
        {
          selector: 'node[usesShortTermMemory = "true"]',
          style: {
            'border-color': '#ffffff',
            'border-width': 3.4,
          },
        },
        {
          selector: 'edge',
          style: {
            width: 'data(edgeWidth)',
            'curve-style': 'unbundled-bezier',
            'control-point-distances': 'data(curveDistance)',
            'control-point-weights': 0.5,
            'line-color': 'data(edgeColor)',
            'target-arrow-color': 'data(edgeColor)',
            'target-arrow-shape': 'triangle',
            'arrow-scale': 1.18,
            opacity: 0.24,
            'line-cap': 'round',
            'overlay-opacity': 0,
            'z-index': 3,
          },
        },
        {
          selector: 'edge[edgeType = "instruction-reference"]',
          style: {
            'line-style': 'dashed',
            opacity: 0.34,
          },
        },
        {
          selector: 'edge[edgeType = "information-reference"]',
          style: {
            'line-style': 'dashed',
            'line-color': EDGE_COLORS['information-reference'],
            'target-arrow-color': EDGE_COLORS['information-reference'],
            opacity: 0.46,
          },
        },
        {
          selector: 'edge[edgeType = "duplicate-reference"]',
          style: {
            'line-style': 'dotted',
            'line-color': EDGE_COLORS['duplicate-reference'],
            'target-arrow-shape': 'none',
            opacity: 0.58,
            width: 2.2,
            'z-index': 2,
          },
        },
        {
          selector: 'edge[edgeType = "suppression"]',
          style: { 'line-style': 'dashed', opacity: 0.85, 'target-arrow-shape': 'tee', width: 2.5 },
        },
        {
          selector: 'edge.signal-p',
          style: {
            'line-color': SIGNAL_COLORS.p,
            'target-arrow-color': SIGNAL_COLORS.p,
            width: 'data(focusWidth)',
            opacity: 1,
            'arrow-scale': 1.45,
            'z-index': 38,
          },
        },
        {
          selector: 'edge.signal-g',
          style: {
            'line-color': SIGNAL_COLORS.g,
            'target-arrow-color': SIGNAL_COLORS.g,
            width: 'data(focusWidth)',
            opacity: 1,
            'arrow-scale': 1.4,
            'z-index': 37,
          },
        },
        {
          selector: 'edge.signal-d',
          style: {
            'line-color': SIGNAL_COLORS.d,
            'target-arrow-color': SIGNAL_COLORS.d,
            width: 'data(focusWidth)',
            opacity: 1,
            'arrow-scale': 1.4,
            'z-index': 37,
          },
        },
        {
          selector: 'node.search-match',
          style: {
            'border-color': '#ffe082',
            'border-width': 3,
            'z-index': 30,
          },
        },
        {
          selector: 'node.neighbor',
          style: {
            'border-color': '#8fd8ff',
            'border-width': 2.5,
            opacity: 1,
            'z-index': 22,
          },
        },
        {
          selector: 'node.focus',
          style: {
            width: NODE_VISUALS.selected,
            height: NODE_VISUALS.selected,
            'font-size': 10,
            'text-margin-x': 'data(selectedLabelOffsetX)',
            'text-max-width': 'data(selectedLabelWidth)',
            'border-color': '#ffe082',
            'border-width': 4,
            opacity: 1,
            'z-index': 40,
          },
        },
        {
          selector: 'node.hovered',
          style: {
            'border-color': '#d7ecff',
            'border-width': 3,
            opacity: 1,
            'z-index': 39,
          },
        },
        {
          selector: 'edge.connected',
          style: {
            width: 'data(focusWidth)',
            opacity: 0.92,
            'arrow-scale': 1.45,
            'z-index': 28,
          },
        },
        {
          selector: 'edge.focus',
          style: {
            width: 'data(focusWidth)',
            opacity: 1,
            'arrow-scale': 1.55,
            'z-index': 35,
          },
        },
        {
          selector: 'node.log-visited',
          style: {
            'border-color': '#9ed0ff',
            'border-width': 4,
            'z-index': 41,
          },
        },
        {
          selector: 'node.log-active',
          style: {
            'border-color': '#fff4a8',
            'border-width': 6,
            opacity: 1,
            'z-index': 50,
          },
        },
        {
          selector: 'node.log-substep',
          style: {
            'border-color': '#ffbe55',
            'border-width': 6,
            'z-index': 51,
          },
        },
        {
          selector: 'node.log-p-signal',
          style: {
            'border-color': SIGNAL_COLORS.p,
            'border-width': 6,
            'z-index': 52,
          },
        },
        {
          selector: 'node.log-s-signal',
          style: {
            'border-color': SIGNAL_COLORS.s,
            'border-width': 7,
            'z-index': 53,
          },
        },
        {
          selector: 'node.log-success',
          style: {
            'border-color': '#5de0a3',
            'border-width': 5,
            'z-index': 48,
          },
        },
        {
          selector: 'node.log-fail',
          style: {
            'border-color': '#ff4f5e',
            'border-width': 5,
            'z-index': 49,
          },
        },
        {
          selector: 'edge.log-signal-success',
          style: {
            'line-color': EDGE_COLORS.success,
            'target-arrow-color': EDGE_COLORS.success,
            width: 'data(focusWidth)',
            opacity: 1,
            'arrow-scale': 1.6,
            'z-index': 48,
          },
        },
        {
          selector: 'edge.log-signal-failure',
          style: {
            'line-color': EDGE_COLORS.failure,
            'target-arrow-color': EDGE_COLORS.failure,
            width: 'data(focusWidth)',
            opacity: 1,
            'arrow-scale': 1.65,
            'z-index': 49,
          },
        },
        {
          selector: 'node.chunk-ready-node',
          style: {
            'border-color': '#fff4a8',
            'border-width': 5,
            'z-index': 46,
          },
        },
        {
          selector: 'node.prepare-node',
          style: {
            'border-color': '#d8a4ff',
            'border-width': 5,
            'z-index': 45,
          },
        },
        {
          selector: 'edge.g-trace-edge',
          style: {
            'line-color': SIGNAL_COLORS.g,
            'target-arrow-color': SIGNAL_COLORS.g,
            width: 'data(focusWidth)',
            opacity: 1,
            'arrow-scale': 1.5,
            'z-index': 42,
          },
        },
        {
          selector: 'edge.chunk-ready-edge',
          style: {
            'line-color': '#fff4a8',
            'target-arrow-color': '#fff4a8',
            width: 'data(focusWidth)',
            opacity: 1,
            'arrow-scale': 1.62,
            'z-index': 44,
          },
        },
        {
          selector: 'node.duplicate-node',
          style: {
            'border-color': '#5de0a3',
            'border-width': 4,
            'background-color': '#249d76',
            'z-index': 43,
          },
        },
        {
          selector: 'node.empty-content-node',
          style: {
            'border-color': '#ff8aad',
            'border-width': 4,
            'background-color': '#7a2446',
            'z-index': 43,
          },
        },
        {
          selector: 'node.implemented-chunk-node',
          style: {
            shape: 'round-rectangle',
            'background-color': '#7d6bff',
            'border-color': '#fff4a8',
            'border-width': 4,
            'z-index': 48,
          },
        },
        {
          selector: 'node.rem-template-node',
          style: {
            shape: 'round-rectangle',
            'background-color': '#10151d',
            'border-color': '#ffbe55',
            'border-width': 4,
            'z-index': 49,
          },
        },
        {
          selector: 'node.rem-call-node',
          style: {
            shape: 'round-rectangle',
            'background-color': '#5548c8',
            'border-color': '#fff4a8',
            'border-width': 4,
            'z-index': 49,
          },
        },
        {
          selector: 'node.rem-duplicate-node',
          style: {
            'background-color': '#165d9c',
            'border-color': '#74f0bd',
            'border-width': 3,
            'z-index': 47,
          },
        },
        {
          selector: '.faded',
          style: {
            opacity: 0.14,
            'text-opacity': 0.02,
          },
        },
        {
          selector: '.filtered-hidden, .neighborhood-hidden, .implemented-hidden',
          style: {
            display: 'none',
          },
        },
      ],
    });
  }

  function bindEvents() {
    dom.fileInput.addEventListener('change', onManualFile);
    dom.logInput?.addEventListener('change', onManualLogFile);
    dom.refreshLatestBtn.addEventListener('click', () => loadNativeMemory());
    dom.setWatchDirBtn.addEventListener('click', setWatchDirectory);
    dom.toggleLeftSidebarBtn?.addEventListener('click', () => toggleSidebar('left'));
    dom.graphViewTab?.addEventListener('click', () => setMainView('graph'));
    dom.conceptViewTab?.addEventListener('click', () => setMainView('concept'));
    dom.conceptMonitorViewTab?.addEventListener('click', () => setMainView('concept-monitor'));
    dom.motorViewTab?.addEventListener('click', () => setMainView('motor'));
    dom.conceptReplayViewTab?.addEventListener('click', () => setMainView('concept-replay'));
    window.addEventListener('hashchange', () => {
      if (location.hash === '#concept-web') setMainView('concept');
      if (isConceptMonitorHash()) setMainView('concept-monitor');
      if (location.hash === '#primitive-motor') setMainView('motor');
      if (location.hash === '#concept-replay') setMainView('concept-replay');
    });
    dom.fitBtn.addEventListener('click', () => fitGraph());
    dom.relayoutBtn.addEventListener('click', () => runLayout(dom.layoutMode.value, { fit: true }));
    dom.resetViewBtn.addEventListener('click', resetView);
    dom.layoutMode.addEventListener('change', () => {
      updateLayoutStatus();
      void runLayout(dom.layoutMode.value, { fit: true });
    });
    dom.chainSpacingInput?.addEventListener('input', scheduleSpacingRelayout);
    dom.chainSpacingInput?.addEventListener('change', scheduleSpacingRelayout);
    dom.nodeDistanceInput?.addEventListener('input', scheduleSpacingRelayout);
    dom.nodeDistanceInput?.addEventListener('change', scheduleSpacingRelayout);
    dom.neighborhoodOnlyInput.addEventListener('change', () => {
      applyNeighborhoodVisibility();
      updateStats();
      updateLabelVisibility(true);
      updateSignalBadges();
    });
    dom.searchInput.addEventListener('input', () => applySearch(dom.searchInput.value, false));
    dom.searchInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') {
        applySearch(dom.searchInput.value, true);
      }
    });
    dom.clearSearchBtn.addEventListener('click', () => {
      dom.searchInput.value = '';
      applySearch('', false);
    });
    dom.sleepStateBtn.addEventListener('click', () => startSleepStateWithProposalGate());
    dom.remStateBtn.addEventListener('click', () => runSignalState('rem'));
    dom.clearSignalsBtn.addEventListener('click', () => clearSignalVisuals({ resetSummary: true }));
    dom.implementSignalsBtn.addEventListener('click', () => implementSignalResult());
    dom.undoGraphBtn.addEventListener('click', () => undoGraphImplementation());
    dom.hippocampalProposalPanel?.addEventListener('click', onHippocampalProposalPanelClick);
    dom.closeSelectionBtn?.addEventListener('click', clearSelection);
    bindSidebarResizeEvents();
    bindGraphGestureEvents();
    window.addEventListener('resize', () => scheduleGraphResizeAndFit({ fit: false, delay: 120 }));
    document.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undoGraphImplementation();
        return;
      }
      if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !isTextEntryTarget(event.target)
      ) {
        event.preventDefault();
        void deleteSelectedNodeOrChain();
      }
    });

    [
      dom.showSuccessInput,
      dom.showFailureInput,
      dom.showRepairsInput,
      dom.showPlaceholderFailuresInput,
      dom.showReferenceInput,
      dom.showDuplicateReferenceInput,
      ...dom.nodeKindFilters,
      dom.typeFilter,
      dom.categoryFilter,
      dom.minDepthInput,
      dom.maxDepthInput,
    ].filter(Boolean).forEach((control) => {
      control.addEventListener('input', applyFilters);
      control.addEventListener('change', applyFilters);
      control.addEventListener('click', () => setTimeout(applyFilters, 0));
    });

    state.filterSignature = getFilterSignature();
    setInterval(() => {
      const signature = getFilterSignature();
      if (signature === state.filterSignature) {
        return;
      }
      state.filterSignature = signature;
      applyFilters();
    }, 250);

    state.cy.on('mouseover', 'node, edge', (event) => {
      state.hoveredElement = event.target;
      event.target.addClass('hovered');
      if (!state.selectedElement) {
        focusElement(event.target);
      }
      updateLabelVisibility(true);
    });

    state.cy.on('mouseout', 'node, edge', (event) => {
      event.target.removeClass('hovered');
      state.hoveredElement = null;
      if (!state.selectedElement) {
        clearFocus();
      }
      updateLabelVisibility(true);
    });

    state.cy.on('tap', 'node, edge', (event) => {
      state.selectedElement = event.target;
      state.cy.elements().unselect();
      event.target.select();
      focusElement(event.target);
      renderSelection(event.target);
      applyNeighborhoodVisibility();
      updateStats();
      updateLabelVisibility(true);
    });

    state.cy.on('dbltap dblclick', 'node', (event) => {
      const node = event.target;
      const now = performance.now();
      if (state.renameGuard.id === node.id() && now - state.renameGuard.at < 650) {
        return;
      }
      state.renameGuard = { id: node.id(), at: now };
      void renameNode(node);
    });

    state.cy.on('tap', (event) => {
      if (event.target !== state.cy) {
        return;
      }
      clearSelection();
    });

    state.cy.on('render pan zoom resize position', updateSignalBadges);
    state.cy.on('zoom resize', () => scheduleLabelVisibilityUpdate(false));
  }

  function initResponsiveSidebars() {
    const narrow = window.matchMedia?.('(max-width: 960px)').matches;
    if (narrow) {
      dom.appShell?.classList.add('left-collapsed');
    }
    syncSidebarToggleButtons();
  }

  function initSidebarWidth() {
    const savedWidth = Number(window.localStorage?.getItem('graphVizLeftSidebarWidth'));
    if (Number.isFinite(savedWidth) && savedWidth > 0) {
      setSidebarWidth(savedWidth, { persist: false, resizeGraph: false });
    }
  }

  function toggleSidebar() {
    dom.appShell?.classList.toggle('left-collapsed');
    syncSidebarToggleButtons();
    scheduleGraphResizeAndFit({ fit: false, delay: 210 });
  }

  function syncSidebarToggleButtons() {
    const leftExpanded = !dom.appShell?.classList.contains('left-collapsed');
    dom.toggleLeftSidebarBtn?.setAttribute('aria-expanded', String(leftExpanded));
  }

  function bindSidebarResizeEvents() {
    if (!dom.leftResizeHandle) {
      return;
    }

    const resizeToClientX = (clientX) => {
      const shellLeft = dom.appShell?.getBoundingClientRect().left || 0;
      setSidebarWidth(clientX - shellLeft, { persist: false, resizeGraph: true });
    };

    dom.leftResizeHandle.addEventListener('pointerdown', (event) => {
      if (dom.appShell?.classList.contains('left-collapsed')) {
        dom.appShell.classList.remove('left-collapsed');
        syncSidebarToggleButtons();
      }
      state.sidebarResize.active = true;
      state.sidebarResize.pointerId = event.pointerId;
      document.body.classList.add('resizing-sidebar');
      dom.leftResizeHandle.setPointerCapture?.(event.pointerId);
      event.preventDefault();
    });

    const moveResize = (event) => {
      if (!state.sidebarResize.active || state.sidebarResize.pointerId !== event.pointerId) {
        return;
      }
      resizeToClientX(event.clientX);
    };

    const endResize = (event) => {
      if (!state.sidebarResize.active || state.sidebarResize.pointerId !== event.pointerId) {
        return;
      }
      state.sidebarResize.active = false;
      state.sidebarResize.pointerId = null;
      document.body.classList.remove('resizing-sidebar');
      dom.leftResizeHandle.releasePointerCapture?.(event.pointerId);
      const width = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--left-sidebar-width'));
      setSidebarWidth(width, { persist: true, resizeGraph: true });
    };

    dom.leftResizeHandle.addEventListener('pointermove', moveResize);
    dom.leftResizeHandle.addEventListener('pointerup', endResize);
    dom.leftResizeHandle.addEventListener('pointercancel', endResize);
    document.addEventListener('pointermove', moveResize);
    document.addEventListener('pointerup', endResize);
    document.addEventListener('pointercancel', endResize);
    dom.leftResizeHandle.addEventListener('keydown', (event) => {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') {
        return;
      }
      const current = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--left-sidebar-width')) || 340;
      setSidebarWidth(current + (event.key === 'ArrowRight' ? 18 : -18), { persist: true, resizeGraph: true });
      event.preventDefault();
    });
  }

  function setSidebarWidth(width, options = {}) {
    const { persist = true, resizeGraph = true } = options;
    const nextWidth = clamp(Math.round(width), 260, 560);
    document.documentElement.style.setProperty('--left-sidebar-width', `${nextWidth}px`);
    if (persist) {
      window.localStorage?.setItem('graphVizLeftSidebarWidth', String(nextWidth));
    }
    if (resizeGraph) {
      scheduleGraphResizeAndFit({ fit: false, delay: 0 });
    }
  }

  function bindGraphGestureEvents() {
    const container = state.cy?.container?.();
    if (!container) {
      return;
    }

    container.addEventListener('wheel', onGraphWheel, { passive: false });
    container.addEventListener('gesturestart', (event) => {
      state.graphGesture.lastScale = event.scale || 1;
      event.preventDefault();
    }, { passive: false });
    container.addEventListener('gesturechange', (event) => {
      const nextScale = event.scale || 1;
      const previousScale = state.graphGesture.lastScale || nextScale;
      state.graphGesture.lastScale = nextScale;
      zoomGraphAtRenderedPoint(nextScale / previousScale, graphRenderedCenter());
      event.preventDefault();
    }, { passive: false });
    container.addEventListener('gestureend', () => {
      state.graphGesture.lastScale = 1;
    }, { passive: true });
  }

  function onGraphWheel(event) {
    if (!state.cy || state.activeView !== 'graph') {
      return;
    }

    event.preventDefault();
    if (event.ctrlKey || event.metaKey) {
      const factor = Math.exp(-event.deltaY * 0.01);
      zoomGraphAtRenderedPoint(factor, eventRenderedPosition(event));
      return;
    }

    const pan = state.cy.pan();
    state.cy.pan({
      x: pan.x - event.deltaX,
      y: pan.y - event.deltaY,
    });
    updateSignalBadges();
    updateLabelVisibility(true);
  }

  function zoomGraphAtRenderedPoint(factor, renderedPosition) {
    if (!state.cy || !Number.isFinite(factor) || factor <= 0) {
      return;
    }
    const nextZoom = clamp(state.cy.zoom() * factor, GRAPH_MIN_ZOOM, GRAPH_MAX_ZOOM);
    state.cy.zoom({
      level: nextZoom,
      renderedPosition,
    });
    updateSignalBadges();
    updateLabelVisibility(true);
  }

  function eventRenderedPosition(event) {
    const rect = state.cy.container().getBoundingClientRect();
    return {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    };
  }

  function graphRenderedCenter() {
    const rect = state.cy.container().getBoundingClientRect();
    return {
      x: rect.width / 2,
      y: rect.height / 2,
    };
  }

  function scheduleGraphResizeAndFit(options = {}) {
    const { fit = false, delay = 180 } = options;
    if (!state.cy) {
      return;
    }
    window.clearTimeout(state.sidebarResizeTimer);
    requestAnimationFrame(() => {
      state.cy.resize();
      updateSignalBadges();
      updateLabelVisibility(true);
    });
    state.sidebarResizeTimer = window.setTimeout(() => {
      state.cy.resize();
      updateSignalBadges();
      if (fit && state.graph) {
        fitGraph();
      }
    }, delay);
  }

  function syncLayoutSettingControls() {
    if (dom.chainSpacingInput) {
      dom.chainSpacingInput.value = String(state.layoutSettings.chainSpacing);
    }
    if (dom.nodeDistanceInput) {
      dom.nodeDistanceInput.value = String(state.layoutSettings.nodeDistance);
    }
  }

  function readLayoutSettingsFromControls() {
    const chainSpacing = Number(dom.chainSpacingInput?.value);
    const nodeDistance = Number(dom.nodeDistanceInput?.value);
    state.layoutSettings.chainSpacing = clamp(Number.isFinite(chainSpacing) ? chainSpacing : state.layoutSettings.chainSpacing, 72, 180);
    state.layoutSettings.nodeDistance = clamp(Number.isFinite(nodeDistance) ? nodeDistance : state.layoutSettings.nodeDistance, 78, 210);
  }

  function scheduleSpacingRelayout() {
    readLayoutSettingsFromControls();
    window.clearTimeout(state.spacingRelayoutTimer);
    if (!state.graph || !state.cy) {
      return;
    }
    state.spacingRelayoutTimer = window.setTimeout(() => {
      void runLayout(dom.layoutMode.value || 'chain', { fit: false });
    }, 120);
  }

  async function loadServerStatus() {
    try {
      const response = await fetch('/api/status', { cache: 'no-store' });
      const payload = await response.json();
      state.serverStatus = payload;
      dom.watchDirInput.value = payload.watchDir || '';
      setServerState(payload.ok ? 'ready' : 'error', payload.watching ? 'watching' : 'ready');
    } catch (error) {
      setServerState('error', 'offline');
      setStatus(`Server status failed: ${error.message}`);
    }
  }

  async function loadInternalSkillDocs() {
    state.internalSkillDocs.clear();
    try {
      const response = await fetch('/api/internal-skill-docs', { cache: 'no-store' });
      if (!response.ok) {
        return;
      }
      const payload = await response.json();
      (payload.docs || []).forEach((doc) => {
        if (doc?.skill) {
          state.internalSkillDocs.set(doc.skill, doc);
        }
      });
    } catch {
      // Keep the visualizer usable when opened against an older server.
    }
  }

  function isTextEntryTarget(target) {
    if (!(target instanceof Element)) {
      return false;
    }
    return Boolean(target.closest('input, textarea, select, button, [contenteditable="true"]'));
  }

  async function deleteSelectedNodeOrChain() {
    if (state.graph?.source === 'native-memory') {
      setStatus('Native memory is read-only during this migration.');
      return;
    }
    const selected = state.selectedElement;
    if (!selected || !selected.isNode?.()) {
      setStatus('Select a node before deleting.');
      return;
    }

    if (selected.data('type') === 'instruction') {
      await deleteSelectedInstructionChain();
      return;
    }

    await deleteSelectedOrdinaryNode(selected);
  }

  async function renameNode(node) {
    if (state.graphEditBusy || state.signalRun.running) {
      return;
    }

    if (!node || !node.isNode?.()) {
      return;
    }

    if (!canSaveActiveGraph()) {
      setStatus('Rename needs a server-loaded GraphML export; manually opened files are view-only.');
      return;
    }

    const currentLabel = stringValue(node.data('label') || node.id());
    const nextLabel = window.prompt('Rename node', currentLabel);
    if (nextLabel === null) {
      return;
    }

    const label = nextLabel.trim();
    if (!label) {
      setStatus('Rename cancelled: node labels cannot be empty.');
      return;
    }

    if (label === currentLabel) {
      return;
    }

    state.graphEditBusy = true;

    try {
      const result = await persistNodeEdit(node, 'rename', label);
      await loadLatestGraphML();
      setStatus(`Renamed ${node.id()} to "${label}" and saved it ${result.coreUpdated ? "to Andy's task memory" : 'as a persistent graph edit'}.`);
    } catch (error) {
      setStatus(`Rename failed: ${error.message || String(error)}`);
    } finally {
      state.graphEditBusy = false;
    }
  }

  async function deleteSelectedOrdinaryNode(node) {
    if (state.graphEditBusy || state.signalRun.running) {
      return;
    }

    if (!node || !node.isNode?.()) {
      setStatus('Select an ordinary node before deleting.');
      return;
    }

    if (node.data('type') === 'instruction') {
      await deleteSelectedInstructionChain();
      return;
    }

    if (!canSaveActiveGraph()) {
      setStatus('Deleting nodes needs a server-loaded GraphML export; manually opened files are view-only.');
      return;
    }

    const nodeId = node.id();
    const label = stringValue(node.data('label') || nodeId);
    const incoming = serializableEdges().filter((edge) =>
      edge.target().id() === nodeId && edge.source().id() !== nodeId
    );
    const outgoing = serializableEdges().filter((edge) =>
      edge.source().id() === nodeId && edge.target().id() !== nodeId
    );
    const possibleRewires = incoming.length * outgoing.length;
    const rewireText = possibleRewires
      ? ` It will preserve paths by creating up to ${possibleRewires} direct connection${possibleRewires === 1 ? '' : 's'}.`
      : ' Its incident connections will be removed.';

    if (!window.confirm(`Delete node "${label}" from the GraphML file?${rewireText}`)) {
      return;
    }

    state.graphEditBusy = true;

    try {
      const result = await persistNodeEdit(node, 'delete');
      await loadLatestGraphML();
      setStatus(`Deleted "${label}" permanently ${result.coreUpdated ? "from Andy's task memory" : 'through the persistent graph overlay'}.`);
    } catch (error) {
      setStatus(`Node deletion failed: ${error.message || String(error)}`);
    } finally {
      state.graphEditBusy = false;
    }
  }

  async function persistNodeEdit(node, operation, label = null) {
    const response = await fetch('/api/nodes/edit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        operation,
        nodeId: node.id(),
        label,
        rawCommand: stringValue(node.data('raw_command')),
        chainIds: splitList(node.data('chain_ids')),
        expectedPath: state.graph?.path || '',
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) {
      if (response.status === 404 && /not found:\s*edit/i.test(stringValue(data.error))) {
        throw new Error('The GraphML server is running older code. Restart npm run graph-viz, then reload this page.');
      }
      throw new Error(data.error || `Node ${operation} failed with HTTP ${response.status}.`);
    }
    return data;
  }

  function rewireAndHideNode(node, incoming, outgoing) {
    const nodeId = node.id();
    let created = 0;
    let merged = 0;

    state.cy.batch(() => {
      const reusableEdges = new Map();
      serializableEdges().forEach((edge) => {
        if (edge.source().id() === nodeId || edge.target().id() === nodeId) {
          return;
        }
        reusableEdges.set(edgeSignature(edge.source().id(), edge.target().id(), edge.data('edgeType') || edge.data('type')), edge);
      });

      incoming.forEach((inEdge) => {
        outgoing.forEach((outEdge) => {
          const source = inEdge.source().id();
          const target = outEdge.target().id();
          if (!source || !target || source === target) {
            return;
          }

          const type = chooseRewireEdgeType(inEdge, outEdge);
          const signature = edgeSignature(source, target, type);
          const chainIds = rewireChainIds(node, inEdge, outEdge);
          const existing = reusableEdges.get(signature);

          if (existing) {
            mergeRewiredEdgeData(existing, chainIds, inEdge, outEdge);
            merged += 1;
            return;
          }

          const id = nextAvailableId(`rewire:${slugify(shortNodeId(source))}:to:${slugify(shortNodeId(target))}`);
          const added = state.cy.add({
            group: 'edges',
            data: buildRewireEdgeData(id, source, target, inEdge, outEdge, type, chainIds),
            classes: `edge-type-${cssClassSafe(type)}`,
          }).first();
          reusableEdges.set(signature, added);
          created += 1;
        });
      });

      node.connectedEdges().addClass('implemented-hidden');
      node.addClass('implemented-hidden');
    });

    recalculateCurrentEdgeCurves();
    return { created, merged };
  }

  async function deleteSelectedInstructionChain() {
    if (state.chainDeleteBusy) {
      return;
    }

    const selected = state.selectedElement;
    if (!selected || !selected.isNode?.() || selected.data('type') !== 'instruction') {
      setStatus('Select an instruction node before deleting a chain.');
      return;
    }

    const chainIds = splitList(selected.data('chain_ids'));
    if (chainIds.length !== 1) {
      setStatus('The selected instruction node does not identify exactly one chain.');
      return;
    }

    const chainId = chainIds[0];
    const label = selected.data('label') || chainId;
    if (!window.confirm(`Delete the chain "${label}" (${chainId}) from Andy's long-term memory?`)) {
      return;
    }

    state.chainDeleteBusy = true;
    setStatus(`Deleting chain ${label}...`);
    try {
      const response = await fetch(`/api/chains/${encodeURIComponent(chainId)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ expectedPath: state.graph?.path || '' }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.ok === false) {
        throw new Error(data.error || `Delete request failed with HTTP ${response.status}.`);
      }

      await loadLatestGraphML();
      setStatus(`Deleted chain ${data.instruction || label}.`);
    } catch (error) {
      setStatus(`Chain deletion failed: ${error.message || String(error)}`);
    } finally {
      state.chainDeleteBusy = false;
    }
  }

  function connectEvents() {
    if (!window.EventSource) {
      return;
    }

    state.eventSource = new EventSource('/api/events');
    state.eventSource.addEventListener('graphml-updated', async (event) => {
      if (state.lastLoadSource === 'native-memory') return;
      const payload = JSON.parse(event.data);
      if (!payload.latest) {
        return;
      }

      if (state.ignoreServerReloadUntil > performance.now() && payload.latest.path === state.graph?.path) {
        await loadServerStatus();
        return;
      }

      if (state.lastLoadSource === 'manual') {
        setStatus(`New export detected: ${payload.latest.filename}. Press Refresh Latest Export to switch.`);
        return;
      }

      await loadLatestGraphML({ reason: payload.reason || 'watch' });
    });
  }

  async function onManualFile(event) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    const text = await file.text();
    await renderGraphML(text, {
      filename: file.name,
      path: file.name,
      source: 'manual',
    });
  }

  async function onManualLogFile(event) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }
    if (!state.graph || !state.cy || state.cy.nodes().empty()) {
      setStatus('Load a GraphML graph before replaying a chain log.');
      event.target.value = '';
      return;
    }

    const text = await file.text();
    const events = parseChainLogReplay(text);
    if (!events.length) {
      setStatus(`No replayable chain-log events found in ${file.name}.`);
      event.target.value = '';
      return;
    }
    startLogReplay(events, file.name);
    event.target.value = '';
  }

  async function loadLatestGraphML(options = {}) {
    if (state.lastLoadSource === 'native-memory') return;
    setStatus(options.reason === 'watch' ? 'New export detected. Loading latest GraphML...' : 'Loading latest GraphML export...');

    try {
      const response = await fetch('/api/graphml', { cache: 'no-store' });
      if (!response.ok) {
        const error = await readError(response);
        throw new Error(error);
      }

      const filename = decodeURIComponent(response.headers.get('X-GraphML-Filename') || 'latest.graphml');
      const filePath = decodeURIComponent(response.headers.get('X-GraphML-Path') || filename);
      const text = await response.text();

      await renderGraphML(text, {
        filename,
        path: filePath,
        source: 'latest',
      });
    } catch (error) {
      setStatus(`Latest export load failed: ${error.message}`);
    }
  }

  async function setWatchDirectory() {
    const watchDir = dom.watchDirInput.value.trim();
    setStatus('Updating export directory...');

    try {
      const response = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ watchDir }),
      });

      const payload = await response.json();
      if (!response.ok || !payload.ok) {
        throw new Error(payload.error || 'Could not update export directory.');
      }

      state.serverStatus = payload;
      setServerState(payload.watching ? 'ready' : 'error', payload.watching ? 'watching' : 'not watching');
      if (payload.latest) {
        await loadLatestGraphML();
      } else {
        setStatus('Directory is configured, but no .graphml file was found.');
      }
    } catch (error) {
      setServerState('error', 'error');
      setStatus(`Export directory update failed: ${error.message}`);
    }
  }

  async function renderGraphML(text, sourceInfo, options = {}) {
    const start = performance.now();
    const graph = parseGraphML(text, sourceInfo);
    await renderGraph(graph, text, sourceInfo, options, start);
  }

  async function loadNativeMemory() {
    if (state.nativeMemoryLoading) return;
    state.nativeMemoryLoading = true;
    try {
      const revision = state.graph?.source === 'native-memory' ? state.graph.revision : '';
      const response = await fetch(`/api/native-memory?revision=${encodeURIComponent(revision || '')}`, { cache: 'no-store' });
      if (response.status === 204) {
        if (state.nativeMemoryLoadError) setStatus('Native memory is valid again; last valid view retained.');
        state.nativeMemoryLoadError = false;
        return;
      }
      const snapshot = await response.json();
      if (!response.ok) throw new Error(snapshot.error || 'Native memory unavailable');
      state.nativeMemoryLoadError = false;
      if (state.graph?.source === 'native-memory' && state.graph.revision === snapshot.revision) return;
      const graph = window.NativeMemoryParser.parse(snapshot, decorateNodeValues, edge => {
        const width = visualEdgeWidth(edge.weight || 1);
        return { ...edge, edgeType: edge.type, edgeColor: EDGE_COLORS[edge.type] || EDGE_COLORS.unknown,
          edgeWidth: width, focusWidth: visualFocusEdgeWidth(width), curveDistance: 0,
          rawAttributes: edge };
      });
      applyEdgeCurves(graph.edges.map(edge => edge.data));
      const preserve = state.graph?.source === 'native-memory';
      const camera = preserve ? { zoom: state.cy.zoom(), pan: { ...state.cy.pan() } } : null;
      const positions = new Map(state.cy.nodes().map(node => [node.id(), { ...node.position() }]));
      const selectedId = state.selectedElement?.id();
      await renderGraph(graph, '', { source: 'native-memory', filename: graph.filename, path: graph.path });
      if (camera) {
        const sameTopology = state.cy.nodes().length === positions.size && state.cy.nodes().every(node => positions.has(node.id()));
        if (sameTopology) state.cy.nodes().forEach(node => node.position(positions.get(node.id())));
        state.cy.viewport(camera);
        const selected = state.cy.getElementById(selectedId || '');
        if (selected.nonempty()) { state.selectedElement = selected; selected.select(); focusElement(selected); renderSelection(selected); }
      }
      setStatus(`Native memory: ${snapshot.chain_count} chains · revision ${snapshot.revision.slice(0, 10)} · read-only`);
    } catch (error) {
      state.nativeMemoryLoadError = true;
      setStatus(`Native memory update rejected; last valid view retained: ${error.message}`);
    } finally { state.nativeMemoryLoading = false; }
  }

  async function renderGraph(graph, text, sourceInfo, options = {}, start = performance.now()) {
    state.graph = graph;
    state.lastLoadSource = sourceInfo.source;
    state.currentGraphMLText = text;
    state.currentSourceInfo = { ...sourceInfo };
    if (!options.preserveUndo) {
      state.undoStack = [];
    }
    state.selectedElement = null;
    clearSignalVisuals({ resetSummary: true });
    clearLogReplay({ resetSummary: false });

    state.cy.batch(() => {
      state.cy.elements().remove();
      state.cy.add([...graph.nodes, ...graph.edges]);
    });
    refreshSystemNodeMarks();

    configureFilters(graph);
    renderMetadata(graph);
    renderConceptWeb();
    renderEmptySelection();
    updateGraphChrome(graph);
    applyFilters();
    applySearch(dom.searchInput.value, false);
    await runLayout(dom.layoutMode.value || 'depth', { fit: true });
    updateSystemNodeMarks();
    updateLabelVisibility(true);
    updateSignalEditButtons();

    const elapsed = Math.round(performance.now() - start);
    setStatus(`Loaded ${graph.nodes.length} nodes and ${graph.edges.length} directed edges from ${graph.filename} in ${elapsed} ms.`);
  }

  function parseGraphML(text, sourceInfo = {}) {
    const documentXml = new DOMParser().parseFromString(text, 'application/xml');
    const parserError = findFirst(documentXml, 'parsererror');
    if (parserError) {
      throw new Error(parserError.textContent.trim() || 'Invalid GraphML XML.');
    }

    const keyMap = new Map();
    findAll(documentXml, 'key').forEach((key) => {
      const id = key.getAttribute('id');
      if (!id) {
        return;
      }
      keyMap.set(id, {
        id,
        target: key.getAttribute('for') || '',
        name: key.getAttribute('attr.name') || id,
        type: key.getAttribute('attr.type') || 'string',
      });
    });

    const graphEl = findFirst(documentXml, 'graph');
    if (!graphEl) {
      throw new Error('No <graph> element found.');
    }

    const graphData = readData(graphEl, keyMap);
    const graphRaw = {
      id: graphEl.getAttribute('id') || '',
      edgedefault: graphEl.getAttribute('edgedefault') || '',
      ...graphData.rawByName,
    };

    const nodeElements = childElements(graphEl, 'node');
    const edgeElements = childElements(graphEl, 'edge');
    const rawNodes = nodeElements.map((nodeEl) => parseNode(nodeEl, keyMap));
    const rawEdges = edgeElements.map((edgeEl, index) => parseEdge(edgeEl, keyMap, index));

    applyEdgeCurves(rawEdges);

    const nodes = rawNodes.map((node) => ({
      group: 'nodes',
      data: node,
      classes: [node.categoryClass, node.nodeKindClass].filter(Boolean),
    }));

    const edges = rawEdges.map((edge) => ({
      group: 'edges',
      data: edge,
      classes: `edge-type-${cssClassSafe(edge.edgeType)}`,
    }));

    const depthValues = rawNodes
      .map((node) => node.depthValue)
      .filter((value) => Number.isFinite(value));

    return {
      id: graphRaw.id,
      filename: sourceInfo.filename || 'graph.graphml',
      path: sourceInfo.path || '',
      source: sourceInfo.source || 'unknown',
      generatedAt: graphData.values.generated_at || '',
      metadata: {
        label: graphData.values.label || graphRaw.id || 'GraphML graph',
        summary: graphData.values.summary || '',
        turn_count: graphData.values.turn_count ?? '',
        chain_count: graphData.values.chain_count ?? '',
        generated_at: graphData.values.generated_at || '',
      },
      rawAttributes: graphRaw,
      nodes,
      edges,
      nodeCount: rawNodes.length,
      edgeCount: rawEdges.length,
      types: uniqueSorted(rawNodes.map((node) => node.type).filter(Boolean)),
      categories: uniqueSorted(rawNodes.map((node) => node.category).filter(Boolean)),
      minDepth: depthValues.length ? Math.min(...depthValues) : null,
      maxDepth: depthValues.length ? Math.max(...depthValues) : null,
    };
  }

  function parseNode(nodeEl, keyMap) {
    const id = nodeEl.getAttribute('id') || crypto.randomUUID();
    const data = readData(nodeEl, keyMap);
    return decorateNodeValues(id, data.values, data.rawByName);
  }

  function decorateNodeValues(id, values, rawByName = values) {
    const type = String(values.type || 'unknown').trim() || 'unknown';
    const category = String(values.category || '').trim();
    const activationCount = toNumber(values.activation_count, 0);
    const sharedAcrossChains = toNumber(values.shared_across_chains, 0);
    const depthValue = toNumber(values.depth, null);
    const pSignalCounter = toNumber(values.p_signal_counter, 0);
    const gSignalCounter = toNumber(values.g_signal_counter, 0);
    const dSignalCounter = toNumber(values.d_signal_counter, 0);
    const prepareForChunkizing = parseBoolean(values.prepare_for_chunkizing);
    const label = String(values.label || shortNodeId(id));
    const name = stringValue(values.name || label);
    const nodeScore = Math.max(activationCount, sharedAcrossChains, 1);
    const nodeSize = visualNodeSize(nodeScore, type, category);
    const nodeKind = classifyNodeKind(values, type, category);
    const visualRole = classifyVisualRole(values, type, category, nodeKind);
    const visualShape = classifyVisualShape(values, type, category, nodeKind);
    const displayLabelLength = displayLabelLimit(nodeSize, visualShape);
    const displayLabelSource = displayNodeLabelSource(label);
    const accent = CATEGORY_ACCENTS[category] || CATEGORY_ACCENTS[type] ||
      CATEGORY_ACCENTS[category.toLowerCase()] || CATEGORY_ACCENTS[type.toLowerCase()] || '#5db7ff';
    const isFailure = type === 'failure' || category === 'failure';
    const isShared = sharedAcrossChains > 1;
    const usesShortTermMemory = isShortTermMemoryNode(values, type, category);

    return {
      id,
      label,
      name,
      displayLabel: abbreviate(displayLabelSource, displayLabelLength),
      visibleLabel: '',
      shortId: shortNodeId(id),
      type,
      category,
      nodeKind,
      nodeKindLabel: NODE_KIND_LABELS[nodeKind] || nodeKind,
      visualRole,
      visualShape,
      detail: stringValue(values.detail),
      raw_command: stringValue(values.raw_command),
      program_owner: stringValue(values.program_owner),
      repair_source: stringValue(values.repair_source),
      repair_circuit: stringValue(values.repair_circuit),
      max_count: values.max_count ?? '',
      counter_scope: stringValue(values.counter_scope),
      command_template: stringValue(values.command_template),
      last_resolved_command: stringValue(values.last_resolved_command),
      binding_key: stringValue(values.binding_key),
      output_family: stringValue(values.output_family),
      internal_skill: stringValue(values.internal_skill),
      executable: stringValue(values.executable),
      executable_commands: stringValue(values.executable_commands),
      skills: stringValue(values.skills),
      action_lines: stringValue(values.action_lines),
      action_coordinate_mode: stringValue(values.action_coordinate_mode),
      pin_source: stringValue(values.pin_source),
      pin_output: stringValue(values.pin_output),
      pin_finder: stringValue(values.pin_finder),
      natural_language_algorithm: stringValue(values.natural_language_algorithm),
      semantic_text: stringValue(values.semantic_text),
      origin: stringValue(values.origin),
      activation_count: activationCount,
      depth: depthValue ?? '',
      depthValue,
      shared_across_chains: sharedAcrossChains,
      chain_ids: stringValue(values.chain_ids),
      p_signal_counter: pSignalCounter,
      g_signal_counter: gSignalCounter,
      d_signal_counter: dSignalCounter,
      prepare_for_chunkizing: prepareForChunkizing ? 'true' : '',
      usesShortTermMemory: usesShortTermMemory ? 'true' : '',
      primaryChain: firstListValue(values.chain_ids),
      nodeSize,
      labelWidth: labelWidthForNode(nodeSize, visualShape),
      labelOffsetX: labelOffsetXForShape(nodeSize, visualShape),
      selectedLabelWidth: labelWidthForNode(NODE_VISUALS.selected, visualShape),
      selectedLabelOffsetX: labelOffsetXForShape(NODE_VISUALS.selected, visualShape),
      nodeColor: nodeColorForKind(nodeKind),
      borderColor: borderColorForKind(nodeKind, accent, isShared, usesShortTermMemory),
      borderWidth: borderWidthForNode(nodeKind, type, category, isFailure, isShared, usesShortTermMemory, accent),
      categoryClass: `category-${cssClassSafe(category || type)}`,
      nodeKindClass: `node-kind-${cssClassSafe(nodeKind)}`,
      rawAttributes: {
        id,
        ...rawByName,
      },
    };
  }

  function classifyNodeKind(values, type, category) {
    const typeKey = stringValue(type).toLowerCase();
    const categoryKey = stringValue(category).toLowerCase();
    if (typeKey === 'repeat-detector') return 'system-runtime';
    if (typeKey === 'suppress-source') return 'failure-router';
    if (typeKey === 'call-chain') return 'instruction-chain';

    if (isInstructionType(typeKey, categoryKey)) {
      return 'instruction-chain';
    }
    if (typeKey === 'failure' || categoryKey === 'failure') {
      return 'failure-router';
    }
    if (isSystemRuntimeNodeType(typeKey, categoryKey)) {
      return 'system-runtime';
    }
    if (typeKey === 'information-output' || categoryKey === 'information-output') {
      return 'information-output';
    }
    if (typeKey === 'information-input' || categoryKey === 'information-input') {
      return 'information-input';
    }
    if (
      typeKey === 'pin_finder' ||
      typeKey === 'pin-finder' ||
      categoryKey === 'pin_finder' ||
      categoryKey === 'pin-finder' ||
      hasNodePayload(values.pin_finder)
    ) {
      return 'pin-finder';
    }
    if (typeKey === 'action' || categoryKey === 'action' || hasNodePayload(values.action_lines)) {
      return 'action-line';
    }
    if (typeKey === 'upstream-bound-command' || hasNodePayload(values.command_template) || hasNodePayload(values.binding_key)) {
      return 'upstream-template';
    }
    if (hasNodePayload(values.internal_skill)) {
      return 'internal-skill';
    }
    return 'direct-command';
  }

  function classifyVisualRole(values, type, category, nodeKind) {
    const explicit = stringValue(values.visual_role).trim().toLowerCase();
    if (explicit) return explicit;
    const typeKey = stringValue(type).toLowerCase();
    const categoryKey = stringValue(category).toLowerCase();
    if (nodeKind === 'instruction-chain' || nodeKind === 'failure-router') return 'instruction';
    if (nodeKind === 'action-line') return 'action-line';
    if (
      nodeKind === 'information-output' ||
      nodeKind === 'information-input' ||
      ['information', 'spatial_analysis', 'spatial-analysis', 'coordinate_extract', 'coordinate-extract', 'state_output', 'state-output'].includes(typeKey) ||
      ['information', 'spatial_analysis', 'spatial-analysis', 'coordinate_extract', 'coordinate-extract', 'state_output', 'state-output'].includes(categoryKey)
    ) return 'info-processing';
    if (nodeKind === 'system-runtime' && /clock|constant|always|mode/.test(`${typeKey} ${categoryKey}`)) return 'clock-runtime';
    if (nodeKind === 'internal-skill' || nodeKind === 'pin-finder') return 'high-level-function';
    return 'command';
  }

  function classifyVisualShape(values, type, category, nodeKind) {
    const explicit = stringValue(values.visual_shape).trim().toLowerCase();
    if (explicit) return explicit;
    if (nodeKind === 'instruction-chain') return 'square';
    if (nodeKind === 'information-output') return 'forward-triangle';
    if (nodeKind === 'information-input' || nodeKind === 'upstream-template' || nodeKind === 'system-runtime') return 'backward-triangle';
    const typeKey = stringValue(type).toLowerCase();
    const categoryKey = stringValue(category).toLowerCase();
    if (typeKey === 'information-bidirectional' || categoryKey === 'information-bidirectional') return 'double-triangle';
    return 'circle';
  }

  function isSystemRuntimeNodeType(typeKey, categoryKey) {
    return typeKey === 'system' ||
      typeKey === 'short-term-memory-usage-function' ||
      categoryKey === 'actual-short-term-memory' ||
      categoryKey === 'short-term-memory-usage';
  }

  function isShortTermMemoryNode(values, type, category) {
    const haystack = [
      type,
      category,
      values.label,
      values.name,
      values.detail,
      values.internal_skill,
      values.raw_command,
      values.command_template,
    ].map((value) => stringValue(value).toLowerCase()).join(' ');
    return /short[-_\s]?term[-_\s]?memory|actual[-_\s]?short[-_\s]?term[-_\s]?memory/.test(haystack);
  }

  function hasNodePayload(value) {
    const text = stringValue(value).trim();
    return Boolean(text && text !== '[]' && text !== '{}');
  }

  function displayLabelLimit(nodeSize, visualShape) {
    if (isTriangleShape(visualShape)) {
      return nodeSize >= 76 ? 28 : nodeSize >= 64 ? 24 : 21;
    }
    if (visualShape === 'square') {
      return nodeSize >= 76 ? 46 : nodeSize >= 64 ? 38 : 32;
    }
    return nodeSize >= 76 ? 40 : nodeSize >= 64 ? 34 : 28;
  }

  function labelWidthForNode(nodeSize, visualShape) {
    if (visualShape === 'backward-triangle' || visualShape === 'forward-triangle') {
      return Math.max(34, Math.round(nodeSize * 0.54));
    }
    if (visualShape === 'double-triangle') {
      return Math.max(36, Math.round(nodeSize * 0.58));
    }
    if (visualShape === 'square') {
      return Math.max(46, Math.round(nodeSize * 0.8));
    }
    return Math.max(42, Math.round(nodeSize * 0.72));
  }

  function labelOffsetXForShape(nodeSize, visualShape) {
    if (visualShape === 'backward-triangle') {
      return Math.round(nodeSize * 0.14);
    }
    if (visualShape === 'forward-triangle') {
      return -Math.round(nodeSize * 0.14);
    }
    return 0;
  }

  function isTriangleShape(visualShape = '') {
    return String(visualShape).includes('triangle');
  }

  function nodeColorForKind(nodeKind) {
    switch (nodeKind) {
      case 'action-line':
        return '#b86622';
      case 'internal-skill':
      case 'pin-finder':
        return '#19775e';
      case 'information-output':
      case 'information-input':
        return '#246fb5';
      case 'instruction-chain':
        return '#98313c';
      case 'failure-router':
        return '#8f2f3b';
      case 'direct-command':
      case 'upstream-template':
      case 'system-runtime':
      default:
        return '#246fb5';
    }
  }

  function borderColorForKind(nodeKind, accent, isShared, usesShortTermMemory = false) {
    if (usesShortTermMemory) {
      return '#ffffff';
    }
    if (nodeKind === 'direct-command' || nodeKind === 'upstream-template') {
      return isShared ? '#a78bfa' : (accent || nodeColorForKind(nodeKind));
    }
    switch (nodeKind) {
      case 'action-line':
        return '#ffd08a';
      case 'internal-skill':
        return '#74f0bd';
      case 'pin-finder':
        return '#43c59e';
      case 'information-output':
        return '#a78bfa';
      case 'information-input':
        return '#c4b5fd';
      case 'instruction-chain':
        return '#ff9aa4';
      case 'failure-router':
        return '#ff4f5e';
      case 'system-runtime':
        return accent || '#246fb5';
      default:
        return accent || nodeColorForKind(nodeKind);
    }
  }

  function borderWidthForNode(nodeKind, type, category, isFailure, isShared, usesShortTermMemory, accent) {
    if (usesShortTermMemory) {
      return 3.4;
    }
    if (nodeKind === 'direct-command' || nodeKind === 'upstream-template' || nodeKind === 'system-runtime') {
      if (isFailure || type === 'instruction' || category === 'instruction' || isShared) {
        return 2.3;
      }
      return 1.4;
    }
    return 2.4;
  }

  function parseEdge(edgeEl, keyMap, index) {
    const data = readData(edgeEl, keyMap);
    const values = data.values;
    const source = edgeEl.getAttribute('source') || '';
    const target = edgeEl.getAttribute('target') || '';
    const type = String(values.type || 'unknown').trim() || 'unknown';
    const weight = toNumber(values.weight, 1);
    const edgeWidth = visualEdgeWidth(weight);

    return {
      id: edgeEl.getAttribute('id') || `edge-${index}`,
      source,
      target,
      type,
      edgeType: type,
      weight,
      chain_ids: stringValue(values.chain_ids),
      edgeColor: EDGE_COLORS[type] || EDGE_COLORS.unknown,
      edgeWidth,
      focusWidth: visualFocusEdgeWidth(edgeWidth),
      curveDistance: 0,
      rawAttributes: {
        id: edgeEl.getAttribute('id') || `edge-${index}`,
        source,
        target,
        ...data.rawByName,
      },
    };
  }

  function readData(element, keyMap) {
    const values = {};
    const rawByKey = {};
    const rawByName = {};

    childElements(element, 'data').forEach((dataEl) => {
      const key = dataEl.getAttribute('key') || '';
      const keyInfo = keyMap.get(key);
      const name = keyInfo?.name || key || 'value';
      const rawValue = dataEl.textContent ?? '';
      const value = coerceValue(rawValue, keyInfo?.type);
      rawByKey[key] = rawValue;
      rawByName[name] = rawValue;
      values[name] = value;
    });

    return { values, rawByKey, rawByName };
  }

  function applyEdgeCurves(edges) {
    const groups = new Map();
    edges.forEach((edge) => {
      const key = [edge.source, edge.target].sort().join('||');
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key).push(edge);
    });

    groups.forEach((group) => {
      group.sort((a, b) => `${a.source}:${a.target}:${a.id}`.localeCompare(`${b.source}:${b.target}:${b.id}`));
      group.forEach((edge, index) => {
        if (edge.source === edge.target) {
          edge.curveDistance = 48;
          return;
        }

        const center = (group.length - 1) / 2;
        let distance = (index - center) * 30;
        if (group.length > 1 && Math.abs(distance) < 1) {
          distance = index % 2 === 0 ? -18 : 18;
        }

        edge.curveDistance = clamp(distance, -96, 96);
      });
    });
  }

  async function runLayout(mode, options = {}) {
    if (!state.graph || state.cy.elements().length === 0) {
      return;
    }

    readLayoutSettingsFromControls();
    clearFocus();
    const start = performance.now();
    const nodeDistance = state.layoutSettings.nodeDistance;
    const spacingFactor = clamp(nodeDistance / 108, 0.82, 1.7);

    if (mode === 'depth' || mode === 'chain') {
      applyPresetPositions(mode);
      await runCytoscapeLayout({
        name: 'preset',
        fit: false,
        padding: 48,
        animate: false,
      });
    } else if (mode === 'breadthfirst') {
      const roots = state.cy.nodes().filter((node) => node.indegree(false) === 0 || toNumber(node.data('depthValue'), 1) === 0);
      await runCytoscapeLayout({
        name: 'breadthfirst',
        directed: true,
        roots,
        spacingFactor,
        nodeDimensionsIncludeLabels: true,
        circle: false,
        fit: false,
        padding: 48,
        animate: false,
      });
    } else {
      const hasFcose = Boolean(window.cytoscapeFcose);
      await runCytoscapeLayout(hasFcose ? {
        name: 'fcose',
        quality: 'proof',
        randomize: false,
        animate: false,
        fit: false,
        padding: 48,
        nodeRepulsion: Math.round(10500 + nodeDistance * 28),
        idealEdgeLength: nodeDistance,
        edgeElasticity: 0.38,
        nestingFactor: 0.82,
        gravity: 0.32,
        nodeSeparation: Math.max(64, Math.round(nodeDistance * 0.62)),
        numIter: 2500,
        tile: true,
        nodeDimensionsIncludeLabels: true,
      } : {
        name: 'cose',
        animate: false,
        fit: false,
        padding: 48,
        nodeRepulsion: 9000,
        idealEdgeLength: nodeDistance,
        nodeOverlap: 24,
        numIter: 1800,
      });
    }

    if (state.selectedElement) {
      focusElement(state.selectedElement);
    }

    applyNeighborhoodVisibility();
    updateStats();
    updateLabelVisibility(true);
    if (options.fit) {
      fitGraph({ padding: 42 });
    }
    const elapsed = Math.round(performance.now() - start);
    dom.graphStats.dataset.layoutTime = String(elapsed);
  }

  function runCytoscapeLayout(options) {
    return new Promise((resolve) => {
      const layout = state.cy.layout(options);
      layout.one('layoutstop', resolve);
      layout.run();
    });
  }

  function applyPresetPositions(mode) {
    const nodes = state.cy.nodes().filter((node) => !node.hasClass('filtered-hidden'));
    const nodeData = nodes.map((node) => ({
      node,
      id: node.id(),
      depth: toNumber(node.data('depthValue'), 0),
      chain: node.data('primaryChain') || 'unknown',
      label: node.data('label') || node.id(),
      shared: toNumber(node.data('shared_across_chains'), 0),
    }));

    const depths = uniqueSorted(nodeData.map((item) => item.depth));
    const chains = uniqueSorted(nodeData.map((item) => item.chain));
    const depthIndex = new Map(depths.map((depth, index) => [depth, index]));
    const chainIndex = new Map(chains.map((chain, index) => [chain, index]));
    const xGap = state.layoutSettings.nodeDistance;
    const yGap = mode === 'chain'
      ? state.layoutSettings.chainSpacing
      : Math.max(68, Math.round(state.layoutSettings.chainSpacing * 0.76));
    const ordinalGap = Math.max(24, Math.round(state.layoutSettings.chainSpacing * 0.28));

    if (mode === 'chain') {
      const repairNodes = nodeData.filter(item => item.node.data('repair_source'));
      const ordinary = nodeData.filter(item => !item.node.data('repair_source'));
      const circuitsByChain = new Map();
      repairNodes.forEach(item => {
        if (!circuitsByChain.has(item.chain)) circuitsByChain.set(item.chain, new Set());
        circuitsByChain.get(item.chain).add(item.node.data('repair_circuit'));
      });
      const offsets = new Map();
      let nextY = 0;
      chains.forEach(chain => {
        offsets.set(chain, nextY);
        nextY += yGap * (1 + (circuitsByChain.get(chain)?.size || 0) * 3);
      });
      const chainDepthCounts = new Map();
      ordinary
        .sort((a, b) => a.depth - b.depth || a.chain.localeCompare(b.chain) || a.label.localeCompare(b.label))
        .forEach((item) => {
          const key = `${item.chain}:${item.depth}`;
          const ordinal = chainDepthCounts.get(key) || 0;
          chainDepthCounts.set(key, ordinal + 1);
          const x = (depthIndex.get(item.depth) || 0) * xGap;
          const y = (offsets.get(item.chain) || 0) + ordinal * ordinalGap;
          item.node.position({ x, y });
        });
      const circuitPositions = new Map();
      repairNodes.forEach(item => {
        const circuit = item.node.data('repair_circuit');
        const source = state.cy.getElementById(item.node.data('repair_source'));
        if (!circuitPositions.has(circuit)) {
          const lane = [...circuitsByChain.get(item.chain)].indexOf(circuit);
          circuitPositions.set(circuit, { x: source.position('x'), y: (offsets.get(item.chain) || 0) + yGap * (1.6 + lane * 3), index: 0 });
        }
        const position = circuitPositions.get(circuit);
        const suppress = item.node.data('type') === 'suppress-source';
        item.node.position({ x: position.x + (suppress ? 1.5 : position.index++) * Math.max(100, xGap),
          y: position.y + (suppress ? yGap : 0) });
      });
      return;
    }

    const buckets = new Map();
    nodeData.forEach((item) => {
      const key = item.depth;
      if (!buckets.has(key)) {
        buckets.set(key, []);
      }
      buckets.get(key).push(item);
    });

    buckets.forEach((bucket, depth) => {
      bucket.sort((a, b) => {
        const chainDelta = (chainIndex.get(a.chain) || 0) - (chainIndex.get(b.chain) || 0);
        return chainDelta || b.shared - a.shared || a.label.localeCompare(b.label);
      });
      const x = (depthIndex.get(depth) || 0) * xGap;
      const offset = ((bucket.length - 1) * yGap) / 2;
      bucket.forEach((item, index) => {
        const chainNudge = ((chainIndex.get(item.chain) || 0) % 3 - 1) * 18;
        item.node.position({
          x,
          y: index * yGap - offset + chainNudge,
        });
      });
    });
  }

  function configureFilters(graph) {
    fillSelect(dom.typeFilter, 'All types', graph.types);
    fillSelect(dom.categoryFilter, 'All categories', graph.categories);

    if (graph.minDepth !== null && graph.maxDepth !== null) {
      dom.minDepthInput.min = String(Math.floor(graph.minDepth));
      dom.minDepthInput.max = String(Math.ceil(graph.maxDepth));
      dom.minDepthInput.placeholder = String(Math.floor(graph.minDepth));
      dom.maxDepthInput.min = String(Math.floor(graph.minDepth));
      dom.maxDepthInput.max = String(Math.ceil(graph.maxDepth));
      dom.maxDepthInput.placeholder = String(Math.ceil(graph.maxDepth));
      if (!dom.minDepthInput.value) {
        dom.minDepthInput.value = String(Math.floor(graph.minDepth));
      }
      if (!dom.maxDepthInput.value) {
        dom.maxDepthInput.value = String(Math.ceil(graph.maxDepth));
      }
    }
  }

  function selectedNodeKinds() {
    if (!dom.nodeKindFilters.length) {
      return new Set(NODE_KIND_DEFINITIONS.map(([id]) => id));
    }
    const checked = dom.nodeKindFilters
      .filter((input) => input.checked)
      .map((input) => input.dataset.nodeKindFilter)
      .filter(Boolean);
    return new Set(checked);
  }

  function applyFilters() {
    if (!state.graph) {
      return;
    }

    const filters = {
      success: dom.showSuccessInput.checked,
      failure: dom.showFailureInput.checked,
      repairs: dom.showRepairsInput?.checked ?? true,
      placeholderFailures: dom.showPlaceholderFailuresInput.checked,
      reference: dom.showReferenceInput.checked,
      duplicateReference: dom.showDuplicateReferenceInput.checked,
      nodeKinds: selectedNodeKinds(),
      type: dom.typeFilter.value,
      category: dom.categoryFilter.value,
      minDepth: dom.minDepthInput.value === '' ? null : Number(dom.minDepthInput.value),
      maxDepth: dom.maxDepthInput.value === '' ? null : Number(dom.maxDepthInput.value),
    };
    state.filterSignature = getFilterSignature();

    state.cy.nodes().forEach((node) => {
      const depth = toNumber(node.data('depthValue'), null);
      const hidden = Boolean(
        (node.data('program_owner') && !state.nativeProgramOpen?.has(node.data('program_owner'))) ||
        (node.data('repair_circuit') && !filters.repairs) ||
        (!filters.placeholderFailures && isPlaceholderFailureNode(node)) ||
        !filters.nodeKinds.has(node.data('nodeKind')) ||
        (filters.type && node.data('type') !== filters.type) ||
        (filters.category && node.data('category') !== filters.category) ||
        (filters.minDepth !== null && depth !== null && depth < filters.minDepth) ||
        (filters.maxDepth !== null && depth !== null && depth > filters.maxDepth)
      );
      node.toggleClass('filtered-hidden', hidden);
    });

    state.cy.edges().forEach((edge) => {
      const type = edge.data('type');
      const edgeType = edge.data('edgeType') || type;
      const typeHidden = edge.data('repair_circuit') ? !filters.repairs : (
        (edgeType === 'success' && !filters.success) ||
        (edgeType === 'failure' && !filters.failure) ||
        ((edgeType === 'instruction-reference' || edgeType === 'information-reference') && !filters.reference) ||
        (edgeType === 'duplicate-reference' && !filters.duplicateReference)
      );
      const endpointHidden = edge.source().hasClass('filtered-hidden') || edge.target().hasClass('filtered-hidden');
      edge.toggleClass('filtered-hidden', typeHidden || endpointHidden);
    });

    if (state.selectedElement && !isVisibleByFilters(state.selectedElement)) {
      state.selectedElement = null;
      state.cy.elements().unselect();
      clearFocus();
      renderEmptySelection();
    }

    applyNeighborhoodVisibility();
    applySearch(dom.searchInput.value, false);
    updateStats();
    updateSystemNodeMarks();
  }

  let motorView = null;
  let motorViewLoading = null;
  let conceptReplayView = null;
  let conceptReplayLoading = null;
  let conceptMonitor = null;
  let conceptMonitorLoading = null;
  const isConceptMonitorHash = () => /^#concept-monitor(?:\/(?:action|stm|skill-dotter))?$/.test(location.hash);
  const linkedMonitorPanel = () => isConceptMonitorHash() ? location.hash.split('/')[1] : undefined;
  function setMainView(view) {
    const nextView = ['concept', 'motor', 'concept-replay', 'concept-monitor'].includes(view) ? view : 'graph';
    state.activeView = nextView;
    dom.graphStage?.classList.toggle('concept-mode', nextView === 'concept');
    dom.graphStage?.classList.toggle('motor-mode', nextView === 'motor');
    dom.graphStage?.classList.toggle('concept-monitor-mode', nextView === 'concept-monitor');
    if (dom.conceptMonitorView) dom.conceptMonitorView.hidden = nextView !== 'concept-monitor';
    dom.conceptMonitorViewTab?.classList.toggle('active', nextView === 'concept-monitor');
    dom.conceptMonitorViewTab?.setAttribute('aria-selected', String(nextView === 'concept-monitor'));
    if (nextView === 'concept-monitor') conceptMonitor?.selectPanel(linkedMonitorPanel());
    conceptMonitor?.setVisible(nextView === 'concept-monitor');
    if (nextView === 'concept-monitor' && !conceptMonitor && !conceptMonitorLoading) {
      dom.conceptMonitorView.textContent = 'Loading Concept Monitor…';
      conceptMonitorLoading = import('./concept-monitor.js?v=stm').then(async module => {
        conceptMonitor = await module.mountConceptMonitor(dom.conceptMonitorView);
        conceptMonitor.selectPanel(linkedMonitorPanel());
        conceptMonitor.setVisible(state.activeView === 'concept-monitor');
      }).catch(error => {
        dom.conceptMonitorView.textContent = `Could not load Concept Monitor: ${error.message}. Switch tabs to retry.`;
      }).finally(() => { conceptMonitorLoading = null; });
    }
    if (dom.primitiveMotorView) dom.primitiveMotorView.hidden = nextView !== 'motor';
    motorView?.setVisible(nextView === 'motor');
    dom.graphStage?.classList.toggle('concept-replay-mode', nextView === 'concept-replay');
    if (dom.conceptReplayView) dom.conceptReplayView.hidden = nextView !== 'concept-replay';
    conceptReplayView?.setVisible(nextView === 'concept-replay');
    dom.conceptReplayViewTab?.classList.toggle('active', nextView === 'concept-replay');
    dom.conceptReplayViewTab?.setAttribute('aria-selected', String(nextView === 'concept-replay'));
    if (nextView === 'concept-replay' && !conceptReplayView && !conceptReplayLoading) {
      dom.conceptReplayView.textContent = 'Loading Concept Replay…';
      conceptReplayLoading = import('./concept-replay-view.js?v=20261013-2').then(module => {
        conceptReplayView = module.mountConceptReplay(dom.conceptReplayView);
        conceptReplayView.setVisible(state.activeView === 'concept-replay');
      }).catch(error => {
        dom.conceptReplayView.textContent = `Could not load concept replay: ${error.message}. Switch tabs to retry.`;
      }).finally(() => { conceptReplayLoading = null; });
    }
    if (nextView === 'motor' && !motorView && !motorViewLoading) {
      dom.primitiveMotorView.textContent = 'Loading Primitive Motor…';
      motorViewLoading = import('./primitive-motor.js?v=20261127-demo-delete').then(module => {
        motorView = module.mountPrimitiveMotor(dom.primitiveMotorView);
        motorView.setVisible(state.activeView === 'motor');
      }).catch(error => {
        dom.primitiveMotorView.textContent = `Could not load motor viewer: ${error.message}. Switch tabs to retry.`;
      }).finally(() => { motorViewLoading = null; });
    }
    if (dom.conceptWebView) {
      dom.conceptWebView.hidden = nextView !== 'concept';
      if (nextView === 'concept') renderConceptWeb();
      conceptWeb?.setVisible(nextView === 'concept');
    }
    if (dom.signalLayer) {
      dom.signalLayer.hidden = nextView !== 'graph';
    }
    dom.graphViewTab?.classList.toggle('active', nextView === 'graph');
    dom.conceptViewTab?.classList.toggle('active', nextView === 'concept');
    dom.graphViewTab?.setAttribute('aria-selected', String(nextView === 'graph'));
    dom.conceptViewTab?.setAttribute('aria-selected', String(nextView === 'concept'));
    dom.motorViewTab?.classList.toggle('active', nextView === 'motor');
    dom.motorViewTab?.setAttribute('aria-selected', String(nextView === 'motor'));
    if (nextView === 'graph' && state.cy) {
      requestAnimationFrame(() => {
        state.cy.resize();
        updateSignalBadges();
        updateLabelVisibility(true);
      });
      scheduleGraphResizeAndFit({ fit: false, delay: 120 });
    }
  }

  let conceptWeb = null;
  let conceptWebLoading = null;
  function renderConceptWeb() {
    if (!dom.conceptWebView || conceptWeb || conceptWebLoading) return;
    dom.conceptWebView.textContent = 'Loading implemented concepts…';
    conceptWebLoading = import('./concept-web.js?v=20261210-physics').then(async module => {
      conceptWeb = await module.mountConceptWeb(dom.conceptWebView);
      conceptWeb.setVisible(state.activeView === 'concept');
    }).catch(error => {
      dom.conceptWebView.textContent = `Could not load Concept Web: ${error.message}. Switch tabs to retry.`;
    }).finally(() => { conceptWebLoading = null; });
  }

  function isPlaceholderFailureNode(node) {
    const label = stringValue(node.data('label')).trim().toLowerCase();
    const id = stringValue(node.id?.()).trim().toLowerCase();
    return label === 'failure' || id.endsWith(':failure');
  }

  function isFailureLikeNode(node) {
    const type = stringValue(node.data('type')).toLowerCase();
    const category = stringValue(node.data('category')).toLowerCase();
    const label = stringValue(node.data('label')).trim().toLowerCase();
    return type === 'failure' || category === 'failure' || label === 'failure';
  }

  function getFilterSignature() {
    return JSON.stringify({
      success: dom.showSuccessInput.checked,
      failure: dom.showFailureInput.checked,
      repairs: dom.showRepairsInput?.checked ?? true,
      placeholderFailures: dom.showPlaceholderFailuresInput.checked,
      reference: dom.showReferenceInput.checked,
      duplicateReference: dom.showDuplicateReferenceInput.checked,
      nodeKinds: [...selectedNodeKinds()].sort(),
      type: dom.typeFilter.value,
      category: dom.categoryFilter.value,
      minDepth: dom.minDepthInput.value,
      maxDepth: dom.maxDepthInput.value,
    });
  }

  async function runSignalState(mode) {
    setStatus('Sleep / REM processing is temporarily disabled.');
    return;
    if (!state.graph || state.cy.elements().length === 0) {
      dom.signalStatus.textContent = 'Load a GraphML graph before running signals.';
      return;
    }

    clearSignalVisuals({ resetSummary: false });
    const runId = state.signalRun.id;
    const analysis = buildSignalAnalysis(mode);
    state.signalRun.running = true;
    setSignalButtonsDisabled(true);
    renderSignalSummary(analysis, 'running');
    dom.signalStatus.textContent = analysis.mode === 'sleep'
      ? `${analysis.modeLabel} sending P through all chains and filling temporary storage...`
      : `${analysis.modeLabel} releasing hormone, G traces, and D duplication signals...`;

    const events = buildSignalEvents(analysis);
    for (const event of events) {
      if (runId !== state.signalRun.id) {
        break;
      }
      playSignalEvent(event, runId);
      await wait(event.signal === 'p' ? 34 : 48);
    }

    if (runId === state.signalRun.id) {
      state.signalRun.running = false;
      setSignalButtonsDisabled(false);
      applySignalResultHighlights(analysis);
      renderSignalSummary(analysis, 'complete');
      dom.signalStatus.textContent = `${analysis.modeLabel} complete: ${analysis.signalNodePasses} animated node passes, ${analysis.duplicateGroups.length} duplicate groups, ${analysis.emptyContentNodes.length} empty-content nodes, ${analysis.dCandidates.length} D proposals.`;
    }
  }

  async function startSleepStateWithProposalGate() {
    setStatus('Sleep / REM processing is temporarily disabled.');
    return;
    if (!state.graph || state.cy.elements().length === 0) {
      dom.signalStatus.textContent = 'Load a GraphML graph before running signals.';
      return;
    }
    if (state.hippocampalGate.active || state.hippocampalGate.busy) {
      return;
    }

    dom.signalStatus.textContent = 'Checking hippocampal proposals before Sleep...';
    try {
      const proposals = await fetchReadyHippocampalProposals();
      if (!proposals.length) {
        renderHippocampalProposalIdle('No ready hippocampal proposals.');
        await runSignalState('sleep');
        return;
      }

      if (!canSaveActiveGraph()) {
        renderHippocampalProposalError('Load GraphML through the local server before approving hippocampal proposals.');
        dom.signalStatus.textContent = 'Hippocampal proposals are ready, but GraphML cannot be saved from a browser-only file load.';
        return;
      }

      state.hippocampalGate.active = true;
      state.hippocampalGate.pending = proposals;
      state.hippocampalGate.busy = false;
      setSignalButtonsDisabled(true);
      renderHippocampalProposalGate();
      dom.signalStatus.textContent = `Review ${proposals.length} hippocampal proposal${proposals.length === 1 ? '' : 's'} before Sleep starts.`;
    } catch (error) {
      renderHippocampalProposalError(error.message || String(error));
      dom.signalStatus.textContent = `Could not load hippocampal proposals: ${error.message || String(error)}`;
    }
  }

  async function fetchReadyHippocampalProposals() {
    const response = await fetch('/api/hippocampal/proposals?status=ready_for_wire', { cache: 'no-store' });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) {
      throw new Error(data.error || `Proposal request failed with HTTP ${response.status}.`);
    }
    return Array.isArray(data.proposals) ? data.proposals : [];
  }

  function proposalTitle(entry) {
    const proposal = entry?.proposal || {};
    const chain = proposal.chain || {};
    return chain.label || chain.name || chain.instruction || proposal.learned_concept?.name || proposal.proposal_id || entry.filename;
  }

  function proposalSummary(entry) {
    const proposal = entry?.proposal || {};
    return proposal.decision_reason || proposal.learned_concept?.observed_pattern_summary || proposal.learned_concept?.explanation || 'No proposal summary provided.';
  }

  function proposalCommands(entry) {
    const nodes = entry?.proposal?.chain?.instruction_chain_nodes;
    if (!Array.isArray(nodes)) {
      return [];
    }
    return nodes
      .map((node) => {
        if (node.command) return node.command;
        const type = String(node.type || node.category || '').trim();
        if (Array.isArray(node.action_lines) && node.action_lines.length) {
          return `[action] ${node.label || node.key || 'ACTION node'} (${node.action_lines.length} ACTION lines)`;
        }
        if (node.pin_finder || type === 'pin_finder') {
          return `[pin_finder] ${node.label || node.key || 'pin finder'}`;
        }
        if (node.semantic_text || type === 'semantic') {
          return `[semantic] ${node.semantic_text || node.label || node.key || 'semantic node'}`;
        }
        return node.label || node.key || '';
      })
      .filter(Boolean)
      .slice(0, 5);
  }

  function renderHippocampalProposalIdle(message = 'Sleep will check for ready hippocampal proposals before P-signal scanning.') {
    if (!dom.hippocampalProposalPanel) {
      return;
    }
    dom.hippocampalProposalPanel.textContent = '';
    const paragraph = document.createElement('p');
    paragraph.className = 'empty-state';
    paragraph.textContent = message;
    dom.hippocampalProposalPanel.append(paragraph);
  }

  function renderHippocampalProposalError(message) {
    if (!dom.hippocampalProposalPanel) {
      return;
    }
    openContainingDisclosure(dom.hippocampalProposalPanel);
    dom.hippocampalProposalPanel.textContent = '';
    const paragraph = document.createElement('p');
    paragraph.className = 'proposal-error';
    paragraph.textContent = message;
    dom.hippocampalProposalPanel.append(paragraph);
  }

  function renderHippocampalProposalGate() {
    if (!dom.hippocampalProposalPanel) {
      return;
    }
    const pending = state.hippocampalGate.pending || [];
    dom.hippocampalProposalPanel.textContent = '';
    openContainingDisclosure(dom.hippocampalProposalPanel);

    if (!state.hippocampalGate.active || !pending.length) {
      renderHippocampalProposalIdle();
      return;
    }

    const header = document.createElement('div');
    header.className = 'proposal-gate-header';
    const title = document.createElement('strong');
    title.textContent = `${pending.length} ready for wire`;
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.dataset.action = 'cancel';
    cancel.textContent = 'Cancel Sleep';
    cancel.disabled = state.hippocampalGate.busy;
    header.append(title, cancel);
    dom.hippocampalProposalPanel.append(header);

    pending.forEach((entry) => {
      const card = document.createElement('article');
      card.className = 'proposal-card';

      const cardTitle = document.createElement('h3');
      cardTitle.textContent = proposalTitle(entry);
      card.append(cardTitle);

      const meta = document.createElement('p');
      meta.className = 'proposal-meta';
      meta.textContent = `${entry.filename} · ${entry.legacy_status_inferred ? 'legacy ready' : entry.status}`;
      card.append(meta);

      const summary = document.createElement('p');
      summary.className = 'proposal-summary-text';
      summary.textContent = proposalSummary(entry);
      card.append(summary);

      const commands = proposalCommands(entry);
      if (commands.length) {
        const list = document.createElement('ul');
        list.className = 'proposal-command-list';
        commands.forEach((command) => {
          const item = document.createElement('li');
          item.textContent = command;
          list.append(item);
        });
        card.append(list);
      }

      const controls = document.createElement('div');
      controls.className = 'proposal-actions';
      const approve = document.createElement('button');
      approve.type = 'button';
      approve.dataset.action = 'approve';
      approve.dataset.filename = entry.filename;
      approve.textContent = 'Approve';
      approve.disabled = state.hippocampalGate.busy;
      const reject = document.createElement('button');
      reject.type = 'button';
      reject.dataset.action = 'reject';
      reject.dataset.filename = entry.filename;
      reject.textContent = 'Reject';
      reject.disabled = state.hippocampalGate.busy;
      controls.append(approve, reject);
      card.append(controls);

      dom.hippocampalProposalPanel.append(card);
    });
  }

  async function onHippocampalProposalPanelClick(event) {
    const clickTarget = event.target instanceof Element ? event.target : event.target?.parentElement;
    const button = clickTarget?.closest('button[data-action]');
    if (!button || !dom.hippocampalProposalPanel?.contains(button)) {
      return;
    }

    const action = button.dataset.action;
    if (action === 'cancel') {
      state.hippocampalGate.active = false;
      state.hippocampalGate.pending = [];
      state.hippocampalGate.busy = false;
      setSignalButtonsDisabled(false);
      renderHippocampalProposalIdle('Sleep canceled. Ready proposals were left unchanged.');
      dom.signalStatus.textContent = 'Sleep canceled before P-signal scanning.';
      return;
    }

    if (!state.hippocampalGate.active || state.hippocampalGate.busy) {
      return;
    }

    const filename = button.dataset.filename;
    const entry = state.hippocampalGate.pending.find(proposal => proposal.filename === filename);
    if (!entry) {
      return;
    }

    state.hippocampalGate.busy = true;
    renderHippocampalProposalGate();
    try {
      if (action === 'approve') {
        const result = await approveHippocampalProposal(filename);
        dom.signalStatus.textContent = `Wired ${result.chainId || proposalTitle(entry)} into GraphML.`;
      } else if (action === 'reject') {
        await rejectHippocampalProposal(filename);
        dom.signalStatus.textContent = `Rejected ${proposalTitle(entry)}.`;
      }

      state.hippocampalGate.pending = state.hippocampalGate.pending.filter(proposal => proposal.filename !== filename);
      state.hippocampalGate.busy = false;
      if (!state.hippocampalGate.pending.length) {
        state.hippocampalGate.active = false;
        renderHippocampalProposalIdle('All ready hippocampal proposals reviewed. Starting Sleep...');
        setSignalButtonsDisabled(false);
        await runSignalState('sleep');
        return;
      }
      renderHippocampalProposalGate();
    } catch (error) {
      state.hippocampalGate.busy = false;
      renderHippocampalProposalGate();
      dom.signalStatus.textContent = `Hippocampal proposal action failed: ${error.message || String(error)}`;
    }
  }

  async function approveHippocampalProposal(filename) {
    const response = await fetch(`/api/hippocampal/proposals/${encodeURIComponent(filename)}/wire`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ expectedPath: state.graph?.path || '' }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) {
      throw new Error(data.error || `Wire request failed with HTTP ${response.status}.`);
    }
    await loadLatestGraphML();
    return data;
  }

  async function rejectHippocampalProposal(filename) {
    const response = await fetch(`/api/hippocampal/proposals/${encodeURIComponent(filename)}/status`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'rejected', note: 'Rejected from Sleep v2 hippocampal proposal gate.' }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) {
      throw new Error(data.error || `Reject request failed with HTTP ${response.status}.`);
    }
    return data;
  }

  function buildSignalEvents(analysis) {
    const events = [];

    if (analysis.mode === 'sleep') {
      analysis.pPaths.forEach((path) => {
        path.steps.forEach((step) => {
          if (step.node) {
            events.push({ signal: 'p', type: 'node', node: step.node, chainId: path.chainId });
          }
          if (step.edge) {
            events.push({ signal: 'p', type: 'edge', edge: step.edge, chainId: path.chainId });
          }
        });
      });
    }

    analysis.gTraces.forEach((trace) => {
      trace.steps.forEach((step) => {
        if (step.node) {
          events.push({ signal: 'g', type: 'node', node: step.node, traceId: trace.id });
        }
        if (step.edge) {
          events.push({ signal: 'g', type: 'edge', edge: step.edge, reverse: step.reverse, traceId: trace.id });
        }
      });
    });

    analysis.dCandidates.forEach((candidate) => {
      candidate.steps.forEach((step) => {
        if (step.node) {
          events.push({ signal: 'd', type: 'node', node: step.node, proposalId: candidate.id });
        }
        if (step.edge) {
          events.push({ signal: 'd', type: 'edge', edge: step.edge, proposalId: candidate.id });
        }
      });
    });

    return events;
  }

  function playSignalEvent(event, runId) {
    if (event.type === 'node') {
      incrementSignalCounter(event.node, event.signal, runId);
      return;
    }
    pulseEdge(event.edge, event.signal, runId, event.reverse);
  }

  function parseChainLogReplay(text = '') {
    const events = [];
    let currentNode = '';
    stringValue(text).split(/\r?\n/).forEach((rawLine, index) => {
      const depth = Math.floor((rawLine.match(/^ */)?.[0].length || 0) / 2);
      const line = rawLine.trim();
      if (!line.startsWith('[')) {
        return;
      }

      const sourceTag = line.match(/^\[([^\]]+)\]/)?.[1] || '';
      const tag = sourceTag.replace(/^CHAIN_/, '');
      const eventBase = { line, rawLine, lineNumber: index + 1, depth };
      if (tag === 'NODE') {
        const node = parseStandaloneQuotedLogValue(line);
        if (node) {
          currentNode = node;
          events.push({ type: 'node', node, ...eventBase });
        }
        return;
      }

      if (tag === 'SIGNAL') {
        const quoted = parseQuotedLogValues(line);
        const from = parseQuotedLogField(line, 'from') || quoted[0] || '';
        const to = parseQuotedLogField(line, 'to') || quoted[1] || '';
        if (from && to) {
          const edgeType = line.includes('fired_red_dotted_edge') || line.endsWith('✘') ? 'failure' : 'success';
          events.push({ type: 'signal', from, to, edgeType, signal: '', ...eventBase });
        }
        return;
      }

      if (tag === 'SIGNAL_IN') {
        const node = parseQuotedLogField(line, 'node') || parseQuotedLogValues(line)[0] || currentNode;
        const signal = line.match(/\bsignal=([A-Z])\b/)?.[1] || line.match(/←\s*([A-Z])\b/)?.[1] || '';
        if (node) {
          events.push({ type: 'signal-in', node, signal, text: `incoming ${signal || 'signal'}`, ...eventBase });
        }
        return;
      }

      if (tag === 'STATE' || tag === 'NODE_STATE') {
        const textValue = parseStandaloneQuotedLogValue(line) || stripLogTag(line);
        const stateName = textValue.split(/\s+/)[0] || 'STATE';
        if (currentNode) {
          events.push({ type: 'state', node: currentNode, state: stateName.toLowerCase(), text: textValue, ...eventBase });
        }
        return;
      }

      if (tag === 'NODE_DETAIL') {
        const node = parseQuotedLogField(line, 'node') || currentNode;
        const kind = parseQuotedLogField(line, 'kind') || 'detail';
        const step = line.match(/\bline=(\d+)/)?.[1] || '';
        const textValue = parseQuotedLogField(line, 'text') || stripLogTag(line);
        if (node) {
          events.push({ type: 'detail', node, detailKind: kind, step, text: textValue, ...eventBase });
        }
        return;
      }

      if (tag === 'COMMAND' || tag === 'OUTPUT') {
        const textValue = parseStandaloneQuotedLogValue(line) || stripLogTag(line);
        if (currentNode) {
          events.push({ type: 'detail', node: currentNode, detailKind: tag === 'COMMAND' ? 'command' : 'output', text: textValue, ...eventBase });
        }
        return;
      }

      if (tag === 'S_START') {
        const node = parseStandaloneQuotedLogValue(line) || currentNode;
        if (node) {
          events.push({ type: 'signal-in', node, signal: 'S', text: 'S start', ...eventBase });
        }
        return;
      }

      if (tag === 'PIN_SCAN' || tag === 'PIN_CANDIDATE' || tag === 'ACTION_LOG' || tag === 'ACTION_PIN') {
        const node = parseQuotedLogField(line, 'node') || currentNode;
        if (node) {
          events.push({ type: 'detail', node, detailKind: tag.toLowerCase().replaceAll('_', ' '), text: stripLogTag(line), ...eventBase });
        }
        return;
      }

      if (tag === 'P' || tag === 'P+' || tag === 'P_END' || tag === 'P_SCAN_START' || tag === 'P_SCAN' || tag === 'P_SCAN_END') {
        const node = parseQuotedLogField(line, 'node') || parseQuotedLogField(line, 'start') || parseQuotedLogField(line, 'start_s_signal_at') || currentNode;
        if (node) {
          if (tag === 'P') {
            events.push({ type: 'signal-in', node: currentNode || node, signal: 'P', text: 'incoming P', ...eventBase });
          }
          events.push({ type: 'detail', node, detailKind: tag.toLowerCase().replaceAll('_', ' '), text: stripLogTag(line), ...eventBase });
        }
        return;
      }

      if (tag === 'SEMANTIC' || tag === 'TOOL' || tag === 'CRAFT_REPAIR' || tag === 'CRAFT_VERIFY' || tag === 'VERIFY_BY_P_SIGNAL' || tag === 'CONTEXT_RESET' || tag === 'BACKWARD_P') {
        const node = parseQuotedLogField(line, 'node') || currentNode;
        if (node) {
          events.push({ type: 'detail', node, detailKind: tag.toLowerCase().replaceAll('_', ' '), text: stripLogTag(line), ...eventBase });
        }
        return;
      }

      if (tag === 'FAILURE_NODE') {
        const node = currentNode || 'failure';
        events.push({ type: 'detail', node, detailKind: 'failure', text: stripLogTag(line), ...eventBase });
      }
    });
    return bindLogReplaySignals(events);
  }

  function bindLogReplaySignals(events) {
    events.forEach((event, index) => {
      if (event.type !== 'signal') {
        return;
      }
      for (let lookahead = index + 1; lookahead < events.length; lookahead += 1) {
        const candidate = events[lookahead];
        if (candidate.type === 'signal') {
          break;
        }
        if (candidate.type !== 'signal-in' || normalizeLogLabel(candidate.node) !== normalizeLogLabel(event.to)) {
          continue;
        }
        event.signal = normalizeReplaySignal(candidate.signal);
        candidate.pairedWithEdge = true;
        break;
      }
      event.signal ||= 's';
    });
    return events;
  }

  function normalizeReplaySignal(value = '') {
    const signal = stringValue(value).trim().toLowerCase();
    return ['p', 's', 'g', 'd'].includes(signal) ? signal : 's';
  }

  function buildLogReplayTimeline(events) {
    const timeline = [];
    let context = [];
    events.forEach((event, index) => {
      const isMotion = event.type === 'signal' || (event.type === 'signal-in' && !event.pairedWithEdge);
      if (!isMotion) {
        context.push({ event, index });
        return;
      }
      timeline.push({ event, index, context });
      context = [];
    });
    if (context.length) {
      if (timeline.length) {
        timeline[timeline.length - 1].after = context;
      } else {
        timeline.push({ event: null, index: events.length - 1, context });
      }
    }
    return timeline;
  }

  function startLogReplay(events, filename) {
    clearLogReplay({ resetSummary: true });
    clearSignalVisuals({ resetSummary: false, keepLogReplay: true });
    const runId = state.logReplay.id;
    const timeline = buildLogReplayTimeline(events);
    state.logReplay.running = true;
    state.logReplay.events = events;
    state.logReplay.filename = filename;
    state.logReplay.currentIndex = -1;
    state.logReplay.currentMotion = 0;
    state.logReplay.motionCount = timeline.filter((step) => step.event).length;
    state.logReplay.cursorNodeId = '';
    state.logReplay.matchedMotionCount = 0;
    state.logReplay.unmatchedMotionCount = 0;

    if (events.some(event => event.edgeType === 'failure' || event.state === 'fail')) {
      dom.showFailureInput.checked = true;
      dom.showPlaceholderFailuresInput.checked = true;
      applyFilters();
    }

    renderLogReplayPanel();
    setStatus(`Replaying ${state.logReplay.motionCount} signal traversals from ${filename}. Pan and zoom remain available.`);
    timeline.forEach((step, motionIndex) => {
      const timer = setTimeout(() => {
        if (runId !== state.logReplay.id) {
          return;
        }
        playLogReplayStep(step, motionIndex, runId);
      }, motionIndex * LOG_REPLAY_SIGNAL_INTERVAL_MS);
      state.logReplay.timers.push(timer);
    });
    const finishTimer = setTimeout(() => {
      if (runId !== state.logReplay.id) {
        return;
      }
      state.logReplay.running = false;
      const unmatched = state.logReplay.unmatchedMotionCount;
      setStatus(unmatched
        ? `Finished replaying ${filename}: ${state.logReplay.matchedMotionCount} signals shown, ${unmatched} could not be matched to this graph.`
        : `Finished replaying ${filename}: ${state.logReplay.matchedMotionCount} signals shown.`);
      renderLogReplayPanel();
    }, Math.max(1, timeline.length) * LOG_REPLAY_SIGNAL_INTERVAL_MS + LOG_REPLAY_EDGE_MS + LOG_REPLAY_NODE_RING_MS);
    state.logReplay.timers.push(finishTimer);
  }

  function playLogReplayStep(step, motionIndex, runId) {
    applyLogReplayContext(step.context || []);
    state.logReplay.currentMotion = step.event ? motionIndex + 1 : motionIndex;
    state.logReplay.currentIndex = step.index;
    state.cy.nodes().removeClass('log-active log-substep log-p-signal log-s-signal log-g-signal log-d-signal');
    state.cy.edges().removeClass('log-signal-success log-signal-failure');

    const event = step.event;
    if (!event) {
      renderLogReplayPanel();
      return;
    }

    if (event.type === 'signal') {
      const edge = findEdgeByLogLabels(event.from, event.to, event.edgeType, state.logReplay.cursorNodeId);
      if (edge && edge.nonempty()) {
        state.logReplay.cursorNodeId = edge.target().id();
        state.logReplay.matchedMotionCount += 1;
        const target = edge.target();
        pulseLogReplayEdge(edge, event.signal, runId, () => markLogReplayNodeSignal(target, event.signal, runId));
      } else {
        state.logReplay.cursorNodeId = '';
        state.logReplay.unmatchedMotionCount += 1;
      }
      applyLogReplayContext(step.after || []);
      renderLogReplayPanel();
      return;
    }

    const cursorNode = state.logReplay.cursorNodeId
      ? state.cy.getElementById(state.logReplay.cursorNodeId)
      : state.cy.collection();
    const node = cursorNode.nonempty() && normalizeLogLabel(cursorNode.data('label')) === normalizeLogLabel(event.node)
      ? cursorNode
      : findNodeByLogLabel(event.node);
    if (node && node.nonempty()) {
      state.logReplay.cursorNodeId = node.id();
      state.logReplay.matchedMotionCount += 1;
      playLogReplayNodeSignal(node, event.signal, runId);
    } else {
      state.logReplay.unmatchedMotionCount += 1;
    }
    applyLogReplayContext(step.after || []);
    renderLogReplayPanel();
  }

  function applyLogReplayContext(entries) {
    entries.forEach(({ event, index }) => {
      state.logReplay.currentIndex = index;
      if (!event.node) {
        return;
      }
      const node = findNodeByLogLabel(event.node);
      if (!node || node.empty()) {
        return;
      }
      node.addClass('log-visited');
      if (event.type === 'state' && event.state === 'success') {
        node.addClass('log-success');
      } else if (event.type === 'state' && event.state === 'fail') {
        node.addClass('log-fail');
      }
    });
  }

  function playLogReplayNodeSignal(node, signalValue, runId) {
    markLogReplayNodeSignal(node, signalValue, runId);
    pulseLogReplayNodeSignal(node, signalValue, runId);
  }

  function markLogReplayNodeSignal(node, signalValue, runId) {
    if (!node || node.removed?.() || runId !== state.logReplay.id) {
      return;
    }
    const signal = normalizeReplaySignal(signalValue);
    node.addClass(`log-${signal}-signal log-visited`);
    if (signal === 'p') {
      incrementSignalCounter(node, 'p', state.signalRun.id);
    }
    const clearTimer = setTimeout(() => {
      if (runId === state.logReplay.id) {
        node.removeClass(`log-${signal}-signal`);
      }
    }, LOG_REPLAY_NODE_RING_MS + 80);
    state.logReplay.timers.push(clearTimer);
  }

  function pulseLogReplayNodeSignal(node, signalValue, runId) {
    if (!node || node.removed?.() || !isVisibleByFilters(node)) {
      return;
    }
    queueLogReplaySignal({
      runId,
      signal: normalizeReplaySignal(signalValue),
      nodeId: node.id(),
      edgeId: '',
      edgeDuration: 0,
      nodeDuration: LOG_REPLAY_NODE_RING_MS,
    });
  }

  function pulseLogReplayEdge(edge, signal, runId, onArrive) {
    if (!edge || edge.removed?.() || !isVisibleByFilters(edge)) {
      return;
    }
    queueLogReplaySignal({
      runId,
      signal: normalizeReplaySignal(signal),
      nodeId: edge.target().id(),
      edgeId: edge.id(),
      edgeDuration: LOG_REPLAY_EDGE_MS,
      nodeDuration: LOG_REPLAY_NODE_RING_MS,
      onArrive,
    });
  }

  function queueLogReplaySignal(signal) {
    if (signal.runId !== state.logReplay.id) {
      return;
    }
    state.logReplay.activeSignals.push({
      ...signal,
      startedAt: performance.now(),
      arrived: false,
    });
    ensureSignalTraceCanvas().hidden = false;
    scheduleSignalCanvasFrame(signal.runId);
  }

  function ensureSignalTraceCanvas() {
    let canvas = dom.signalLayer?.querySelector('.signal-trace-canvas');
    if (canvas) {
      return canvas;
    }
    canvas = document.createElement('canvas');
    canvas.className = 'signal-trace-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    dom.signalLayer?.prepend(canvas);
    return canvas;
  }

  function scheduleSignalCanvasFrame(runId) {
    if (state.logReplay.animationFrame || runId !== state.logReplay.id) {
      return;
    }
    state.logReplay.animationFrame = requestAnimationFrame((timestamp) => {
      state.logReplay.animationFrame = 0;
      if (runId === state.logReplay.id) {
        renderSignalCanvasFrame(timestamp, runId);
      }
    });
  }

  function renderSignalCanvasFrame(timestamp, runId) {
    const surface = prepareSignalCanvas();
    if (!surface) {
      state.logReplay.activeSignals = [];
      return;
    }

    state.logReplay.activeSignals = state.logReplay.activeSignals.filter((signal) => {
      if (signal.runId !== runId) {
        return false;
      }
      const elapsed = timestamp - signal.startedAt;
      const totalDuration = signal.edgeDuration + signal.nodeDuration;
      if (elapsed >= totalDuration) {
        if (!signal.arrived) {
          signal.arrived = true;
          signal.onArrive?.();
        }
        return false;
      }

      if (signal.edgeDuration > 0 && elapsed < signal.edgeDuration) {
        const progress = clamp(elapsed / signal.edgeDuration, 0, 1);
        drawSignalOnEdge(surface, signal.edgeId, signal.signal, progress);
      } else {
        if (!signal.arrived) {
          signal.arrived = true;
          signal.onArrive?.();
        }
        const nodeElapsed = Math.max(0, elapsed - signal.edgeDuration);
        const progress = clamp(nodeElapsed / signal.nodeDuration, 0, 1);
        drawSignalOnNodeUpperArc(surface, signal, progress);
      }
      return true;
    });

    if (state.logReplay.activeSignals.length) {
      scheduleSignalCanvasFrame(runId);
    } else {
      surface.canvas.hidden = true;
    }
  }

  function prepareSignalCanvas() {
    if (!dom.signalLayer || !dom.cy) {
      return null;
    }
    const canvas = ensureSignalTraceCanvas();
    const layerBounds = dom.signalLayer.getBoundingClientRect();
    const graphBounds = dom.cy.getBoundingClientRect();
    if (layerBounds.width <= 0 || layerBounds.height <= 0) {
      return null;
    }
    const pixelRatio = Math.max(1, window.devicePixelRatio || 1);
    const pixelWidth = Math.round(layerBounds.width * pixelRatio);
    const pixelHeight = Math.round(layerBounds.height * pixelRatio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const context = canvas.getContext('2d');
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, layerBounds.width, layerBounds.height);
    return {
      canvas,
      context,
      offsetX: graphBounds.left - layerBounds.left,
      offsetY: graphBounds.top - layerBounds.top,
    };
  }

  function drawSignalOnEdge(surface, edgeId, signal, progress) {
    const edge = state.cy.getElementById(edgeId);
    if (!edge || edge.empty() || edge.removed?.()) {
      return;
    }
    const head = clamp(progress, 0, 1);
    const tail = Math.max(0, head - 0.2);
    const points = [];
    const samples = 18;
    for (let index = 0; index <= samples; index += 1) {
      const position = tail + (head - tail) * (index / samples);
      points.push(renderedEdgePoint(edge, position, surface));
    }
    const width = renderedEdgeWidth(edge);
    drawGlowingSignalPath(surface.context, points, signal, width);
  }

  function renderedEdgePoint(edge, progress, surface) {
    const source = safeRenderedPoint(edge, 'renderedSourceEndpoint', edge.source().renderedPosition());
    const target = safeRenderedPoint(edge, 'renderedTargetEndpoint', edge.target().renderedPosition());
    const controls = safeRenderedPoints(edge, 'renderedControlPoints');
    const t = clamp(progress, 0, 1);
    let point;
    if (controls.length === 1) {
      const inverse = 1 - t;
      point = {
        x: inverse * inverse * source.x + 2 * inverse * t * controls[0].x + t * t * target.x,
        y: inverse * inverse * source.y + 2 * inverse * t * controls[0].y + t * t * target.y,
      };
    } else if (controls.length >= 2) {
      const inverse = 1 - t;
      const first = controls[0];
      const last = controls[controls.length - 1];
      point = {
        x: inverse ** 3 * source.x + 3 * inverse ** 2 * t * first.x + 3 * inverse * t ** 2 * last.x + t ** 3 * target.x,
        y: inverse ** 3 * source.y + 3 * inverse ** 2 * t * first.y + 3 * inverse * t ** 2 * last.y + t ** 3 * target.y,
      };
    } else {
      point = {
        x: source.x + (target.x - source.x) * t,
        y: source.y + (target.y - source.y) * t,
      };
    }
    return {
      x: point.x + surface.offsetX,
      y: point.y + surface.offsetY,
    };
  }

  function safeRenderedPoint(element, method, fallback) {
    try {
      return element[method]?.() || fallback;
    } catch {
      return fallback;
    }
  }

  function safeRenderedPoints(element, method) {
    try {
      const points = element[method]?.();
      return Array.isArray(points) ? points : [];
    } catch {
      return [];
    }
  }

  function renderedEdgeWidth(edge) {
    const rendered = Number.parseFloat(edge.renderedStyle?.('width'));
    if (Number.isFinite(rendered) && rendered > 0) {
      return Math.max(3, rendered);
    }
    const modelWidth = Number.parseFloat(edge.style?.('width')) || 2;
    return Math.max(3, modelWidth * state.cy.zoom());
  }

  function drawSignalOnNodeUpperArc(surface, signal, progress) {
    const node = state.cy.getElementById(signal.nodeId);
    if (!node || node.empty() || node.removed?.() || !isVisibleByFilters(node)) {
      return;
    }
    const renderedCenter = node.renderedPosition();
    const center = {
      x: renderedCenter.x + surface.offsetX,
      y: renderedCenter.y + surface.offsetY,
    };
    const radiusX = Math.max(14, node.renderedOuterWidth() / 2 + 5);
    const radiusY = Math.max(14, node.renderedOuterHeight() / 2 + 5);
    const edge = signal.edgeId ? state.cy.getElementById(signal.edgeId) : state.cy.collection();
    const sourceX = edge.nonempty()
      ? safeRenderedPoint(edge, 'renderedSourceEndpoint', edge.source().renderedPosition()).x + surface.offsetX
      : center.x - radiusX;
    const direction = sourceX <= center.x ? 1 : -1;
    const startAngle = direction > 0 ? Math.PI : 0;
    const headProgress = clamp(progress, 0, 1);
    const tailProgress = Math.max(0, headProgress - 0.34);
    const points = [];
    const samples = 18;
    for (let index = 0; index <= samples; index += 1) {
      const arcProgress = tailProgress + (headProgress - tailProgress) * (index / samples);
      const angle = startAngle + direction * Math.PI * arcProgress;
      points.push({
        x: center.x + Math.cos(angle) * radiusX,
        y: center.y + Math.sin(angle) * radiusY,
      });
    }
    drawGlowingSignalPath(surface.context, points, signal.signal, 4);
  }

  function drawGlowingSignalPath(context, points, signalValue, width) {
    if (points.length < 2) {
      return;
    }
    const signal = normalizeReplaySignal(signalValue);
    const color = SIGNAL_COLORS[signal] || SIGNAL_COLORS.s;
    context.save();
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.beginPath();
    context.moveTo(points[0].x, points[0].y);
    points.slice(1).forEach((point) => context.lineTo(point.x, point.y));
    context.strokeStyle = color;
    context.globalAlpha = 0.26;
    context.lineWidth = width * 4.2;
    context.shadowColor = color;
    context.shadowBlur = 20;
    context.stroke();
    context.globalAlpha = 1;
    context.lineWidth = width;
    context.shadowBlur = 10;
    context.stroke();
    context.restore();
  }

  function clearLogReplay(options = {}) {
    state.logReplay.id += 1;
    state.logReplay.running = false;
    state.logReplay.timers.forEach((timer) => clearTimeout(timer));
    state.logReplay.timers = [];
    if (state.logReplay.animationFrame) {
      cancelAnimationFrame(state.logReplay.animationFrame);
      state.logReplay.animationFrame = 0;
    }
    state.logReplay.activeSignals = [];
    state.logReplay.events = [];
    state.logReplay.currentIndex = -1;
    state.logReplay.currentMotion = 0;
    state.logReplay.motionCount = 0;
    state.logReplay.cursorNodeId = '';
    state.logReplay.matchedMotionCount = 0;
    state.logReplay.unmatchedMotionCount = 0;
    const signalCanvas = dom.signalLayer?.querySelector('.signal-trace-canvas');
    if (signalCanvas) {
      signalCanvas.width = signalCanvas.width;
      signalCanvas.hidden = true;
    }
    dom.signalLayer?.querySelectorAll('.signal-trace-svg, .log-replay-trace').forEach((trace) => trace.remove());
    state.cy?.elements().removeClass('log-visited log-active log-substep log-p-signal log-s-signal log-g-signal log-d-signal log-success log-fail log-signal-success log-signal-failure');
    updateLabelVisibility(true);
    if (options.resetSummary) {
      renderLogReplayPanel();
    }
  }

  function renderLogReplayPanel() {
    if (!dom.logReplayPanel) {
      return;
    }
    const events = state.logReplay.events;
    if (!events.length) {
      dom.logReplayPanel.innerHTML = '';
      return;
    }

    const currentIndex = state.logReplay.currentIndex;
    const current = events[currentIndex] || events[0];
    const wrapper = document.createElement('div');
    wrapper.className = 'log-replay-card';

    const title = document.createElement('p');
    title.className = 'log-replay-title';
    title.textContent = `${state.logReplay.running ? 'Replaying' : 'Replay'} ${state.logReplay.filename || 'chain log'}`;
    wrapper.append(title);

    const meta = document.createElement('p');
    meta.className = 'log-replay-meta';
    meta.textContent = `${state.logReplay.currentMotion}/${state.logReplay.motionCount} signal traversals · ${state.logReplay.matchedMotionCount} shown · ${events.length} log events`;
    wrapper.append(meta);

    const currentLine = document.createElement('p');
    currentLine.className = `log-replay-current ${logReplayEventClass(current)}`.trim();
    currentLine.textContent = describeLogReplayEvent(current);
    wrapper.append(currentLine);

    const list = document.createElement('ol');
    list.className = 'log-replay-list';
    const start = Math.max(0, currentIndex - 3);
    events.slice(start, start + 7).forEach((event, offset) => {
      const absoluteIndex = start + offset;
      const item = document.createElement('li');
      if (absoluteIndex === currentIndex) {
        item.classList.add('active');
      }
      const eventClass = logReplayEventClass(event);
      if (eventClass) {
        item.classList.add(eventClass);
      }
      item.style.setProperty('--log-depth', String(event.depth || 0));
      item.textContent = describeLogReplayEvent(event);
      list.append(item);
    });
    wrapper.append(list);

    dom.logReplayPanel.textContent = '';
    dom.logReplayPanel.append(wrapper);
  }

  function describeLogReplayEvent(event = {}) {
    if (!event) {
      return 'Waiting to start.';
    }
    if (event.type === 'node') {
      return `node: ${event.node}`;
    }
    if (event.type === 'signal') {
      return `${event.signal.toUpperCase()} signal: ${event.from} -> ${event.to}`;
    }
    if (event.type === 'state') {
      return `${event.node}: ${event.text}`;
    }
    if (event.type === 'signal-in') {
      return `${event.node}: ${event.text}`;
    }
    const prefix = event.step ? `${event.detailKind} ${event.step}` : event.detailKind;
    return `${event.node}: ${prefix}: ${event.text}`;
  }

  function logReplayEventClass(event = {}) {
    if (event.edgeType === 'failure' || event.state === 'fail' || event.line?.endsWith('✘')) {
      return 'failure';
    }
    if (event.state === 'repeat' || event.line?.endsWith('↻')) {
      return 'repeat';
    }
    if (event.edgeType === 'success' || event.state === 'success' || event.line?.endsWith('✔')) {
      return 'success';
    }
    if (event.detailKind === 'command' || event.detailKind === 'output') {
      return event.detailKind;
    }
    return '';
  }

  function findNodesByLogLabel(label = '') {
    const normalized = normalizeLogLabel(label);
    if (!normalized || !state.cy) {
      return state.cy?.collection() || null;
    }
    const exact = state.cy.nodes().filter((node) => [
      node.data('label'),
      node.data('name'),
      node.data('originalLabel'),
      node.id(),
    ].some(value => normalizeLogLabel(value) === normalized));
    if (exact.nonempty()) {
      return exact;
    }
    const fuzzy = state.cy.nodes().filter((node) => normalizeLogLabel(node.data('label')).includes(normalized));
    return fuzzy.nonempty() ? fuzzy : state.cy.collection();
  }

  function findNodeByLogLabel(label = '') {
    const matches = findNodesByLogLabel(label);
    return matches?.nonempty() ? matches.first() : state.cy?.collection();
  }

  function findEdgeByLogLabels(fromLabel = '', toLabel = '', edgeType = 'success', preferredSourceId = '') {
    const sources = findNodesByLogLabel(fromLabel);
    const targets = findNodesByLogLabel(toLabel);
    if (!sources || !targets || sources.empty() || targets.empty()) {
      return state.cy.collection();
    }

    const targetIds = new Set(targets.map((node) => node.id()));
    const preferredSources = preferredSourceId
      ? sources.filter((node) => node.id() === preferredSourceId)
      : state.cy.collection();
    const sourceGroups = preferredSources.nonempty() ? [preferredSources, sources] : [sources];

    for (const sourceGroup of sourceGroups) {
      const sourceIds = new Set(sourceGroup.map((node) => node.id()));
      const exact = state.cy.edges().filter((edge) =>
        sourceIds.has(edge.source().id()) &&
        targetIds.has(edge.target().id()) &&
        signalEdgeType(edge) === edgeType
      );
      if (exact.nonempty()) {
        return exact.first();
      }
      const any = state.cy.edges().filter((edge) =>
        sourceIds.has(edge.source().id()) && targetIds.has(edge.target().id())
      );
      if (any.nonempty()) {
        return any.first();
      }
    }
    return state.cy.collection();
  }

  function normalizeLogLabel(value = '') {
    return stringValue(value).trim().toLowerCase().replace(/\s+/g, ' ');
  }

  function parseStandaloneQuotedLogValue(line = '') {
    const match = stringValue(line).match(/^\[[^\]]+\]\s+"((?:\\.|[^"\\])*)"/);
    return match ? decodeLogString(match[1]) : '';
  }

  function parseQuotedLogField(line = '', key = '') {
    const pattern = new RegExp(`\\b${escapeRegex(key)}="((?:\\\\.|[^"\\\\])*)"`);
    const match = stringValue(line).match(pattern);
    return match ? decodeLogString(match[1]) : '';
  }

  function parseQuotedLogValues(line = '') {
    return [...stringValue(line).matchAll(/"((?:\\.|[^"\\])*)"/g)]
      .map(match => decodeLogString(match[1]));
  }

  function decodeLogString(value = '') {
    return stringValue(value).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
  }

  function stripLogTag(line = '') {
    return stringValue(line).replace(/^\[[^\]]+\]\s*/, '').trim();
  }

  function escapeRegex(value = '') {
    return stringValue(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function buildSignalAnalysis(mode) {
    const eligibleNodes = state.cy.nodes().filter((node) => isSignalEligibleNode(node));
    const eligibleNodeIds = new Set(eligibleNodes.map((node) => node.id()));
    const chainEdges = state.cy.edges().filter((edge) =>
      eligibleNodeIds.has(edge.source().id()) &&
      eligibleNodeIds.has(edge.target().id()) &&
      ['success', 'instruction-reference'].includes(signalEdgeType(edge)) &&
      isVisibleByFilters(edge)
    );
    const chainIds = collectSignalChainIds(eligibleNodes, chainEdges);
    const pPaths = chainIds.map((chainId) => buildPPathForChain(chainId, eligibleNodes, chainEdges)).filter((path) => path.steps.length > 0);
    const storageCells = buildPStorageCells(pPaths, eligibleNodes);
    const pSignalCounts = buildPSignalCounts(storageCells);
    const duplicateGroups = buildExactCommandDuplicateGroups(storageCells);
    const chainStartNodeIds = new Set(pPaths.flatMap(path => path.startNodeIds || []));
    const emptyContentNodes = mode === 'sleep'
      ? eligibleNodes.filter(node =>
          node.data('type') !== 'instruction' &&
          !chainStartNodeIds.has(node.id()) &&
          !nodeHasExecutableContent(node)
        )
      : state.cy.collection();
    const prepareNodes = mode === 'rem'
      ? eligibleNodes.filter((node) => pSignalCountForNode(node, pSignalCounts) > SIGNAL_THRESHOLD)
      : state.cy.collection();
    const adjacency = buildSignalAdjacency(chainEdges);
    const gTraces = mode === 'rem' ? buildHormoneGTraces(prepareNodes, adjacency, pSignalCounts) : [];
    const gSignalCounts = buildTraceSignalCounts(gTraces);
    const dCandidates = mode === 'rem' ? buildDSignalCandidates(prepareNodes, adjacency, pSignalCounts, gSignalCounts) : [];
    const pNodePasses = mode === 'sleep'
      ? pPaths.reduce((total, path) => total + path.steps.filter((step) => step.node).length, 0)
      : 0;
    const signalNodePasses = pNodePasses +
      gTraces.reduce((total, trace) => total + (trace.touches || trace.nodes).length, 0) +
      dCandidates.reduce((total, candidate) => total + candidate.nodes.length, 0);

    return {
      mode,
      modeLabel: mode === 'rem' ? 'REM' : 'Sleep State',
      threshold: SIGNAL_THRESHOLD,
      chainsScanned: chainIds.length,
      nodeOccurrences: eligibleNodes.length,
      storageCells,
      pPaths,
      pSignalCounts,
      duplicateGroups,
      emptyContentNodes: [...emptyContentNodes],
      prepareNodes: [...prepareNodes],
      prepareNodeIds: new Set(prepareNodes.map((node) => node.id())),
      gSignalCounts,
      gTraces,
      dCandidates,
      signalNodePasses,
      runtimeMemoryMutated: false,
    };
  }

  function buildPStorageCells(pPaths, eligibleNodes) {
    const cells = [];
    const seen = new Set();
    const pushCell = (node, chainId, chain, nodeIndex) => {
      const command = exactNodeCommand(node);
      if (!command) {
        return;
      }
      const key = `${node.id()}::${chainId}`;
      if (seen.has(key)) {
        return;
      }
      seen.add(key);
      cells.push({
        id: `p-cell-${cells.length + 1}`,
        node,
        nodeId: node.id(),
        chainId,
        chain,
        command,
        commandKey: exactNodeCommandKey(node),
        location: {
          chainId,
          nodeIndex,
          depth: toNumber(node.data('depthValue'), null),
        },
      });
    };

    pPaths.forEach((path) => {
      let nodeIndex = 0;
      path.steps.forEach((step) => {
        if (!step.node) {
          return;
        }
        pushCell(step.node, path.chainId, path.chain, nodeIndex);
        nodeIndex += 1;
      });
    });

    eligibleNodes.forEach((node) => {
      const chainIds = chainIdsForElement(node);
      const nodeChains = chainIds.length ? chainIds : ['graph'];
      nodeChains.forEach((chainId) => {
        pushCell(node, chainId, chainId, toNumber(node.data('depthValue'), 0));
      });
    });
    return cells;
  }

  function buildPSignalCounts(storageCells) {
    const counts = new Map();
    storageCells.forEach((cell) => {
      counts.set(cell.nodeId, (counts.get(cell.nodeId) || 0) + 1);
    });
    return counts;
  }

  function pSignalCountForNode(node, pSignalCounts) {
    return toNumber(node.data('p_signal_counter'), 0) + (pSignalCounts.get(node.id()) || 0);
  }

  function buildExactCommandDuplicateGroups(storageCells) {
    const byCommand = new Map();
    storageCells.forEach((cell) => {
      if (!cell.commandKey) {
        return;
      }
      if (!byCommand.has(cell.commandKey)) {
        byCommand.set(cell.commandKey, {
          key: cell.commandKey,
          command: cell.command,
          cells: [],
          nodeMap: new Map(),
          chainIds: new Set(),
        });
      }
      const group = byCommand.get(cell.commandKey);
      group.cells.push(cell);
      group.nodeMap.set(cell.nodeId, cell.node);
      group.chainIds.add(cell.chainId);
    });

    return [...byCommand.values()]
      .map((group) => ({
        ...group,
        nodes: uniqueElements([...group.nodeMap.values()]),
        occurrences: group.cells.map((cell) => cell.nodeId),
        distinctChainCount: group.chainIds.size,
        representative: chooseDuplicateRepresentative([...group.nodeMap.values()]),
        representativeLabel: [...group.nodeMap.values()][0]?.data('label') || group.command,
      }))
      .filter((group) => group.nodes.length > 1)
      .sort((left, right) =>
        right.nodes.length - left.nodes.length ||
        right.cells.length - left.cells.length ||
        left.command.localeCompare(right.command)
      );
  }

  function chooseDuplicateRepresentative(nodes) {
    return [...nodes].sort((left, right) =>
      splitList(right.data('chain_ids')).length - splitList(left.data('chain_ids')).length ||
      toNumber(right.data('activation_count'), 0) - toNumber(left.data('activation_count'), 0) ||
      left.id().localeCompare(right.id())
    )[0] || null;
  }

  function exactNodeCommand(node) {
    return stringValue(node.data('executable_commands')).trim();
  }

  function exactNodeCommandKey(node) {
    const command = exactNodeCommand(node);
    return command;
  }

  function nodeHasExecutableContent(node) {
    return Boolean(
      stringValue(node.data('raw_command')).trim() ||
      stringValue(node.data('internal_skill')).trim() ||
      stringValue(node.data('executable_commands')).trim() ||
      stringValue(node.data('skills')).trim() ||
      stringValue(node.data('pin_finder')).trim() ||
      splitActionText(node.data('action_lines')).length
    );
  }

  function buildSignalAdjacency(edges) {
    const outgoing = new Map();
    const incoming = new Map();
    edges.forEach((edge) => {
      const sourceId = edge.source().id();
      const targetId = edge.target().id();
      if (!outgoing.has(sourceId)) {
        outgoing.set(sourceId, []);
      }
      if (!incoming.has(targetId)) {
        incoming.set(targetId, []);
      }
      outgoing.get(sourceId).push(edge);
      incoming.get(targetId).push(edge);
    });
    [...outgoing.values(), ...incoming.values()].forEach((list) => list.sort(compareSignalEdges));
    return { outgoing, incoming };
  }

  function buildHormoneGTraces(prepareNodes, adjacency, pSignalCounts) {
    const traces = [];
    prepareNodes.forEach((sender) => {
      ['backward', 'forward'].forEach((direction) => {
        const trace = buildGTrace(sender, direction, adjacency, pSignalCounts, traces.length + 1);
        if (trace) {
          traces.push(trace);
        }
      });
    });
    return traces;
  }

  function buildGTrace(sender, direction, adjacency, pSignalCounts, ordinal) {
    const firstEdges = directionalEdges(sender, direction, adjacency);
    if (firstEdges.length <= 1) {
      return null;
    }

    const nodes = [sender];
    const touches = [sender];
    const edges = [];
    const steps = [{ node: sender }];
    const visitedNodes = new Set([sender.id()]);
    const visitedEdges = new Set();
    const expandedNodes = new Set([sender.id()]);
    const queue = firstEdges.map((edge) => ({ edge, node: nextNodeForDirection(edge, direction) }));

    while (queue.length) {
      const { edge, node } = queue.shift();
      if (!edge || !node || node.removed() || !isSignalEligibleNode(node)) {
        continue;
      }
      if (!visitedEdges.has(edge.id())) {
        visitedEdges.add(edge.id());
        edges.push(edge);
        steps.push({ edge, reverse: direction === 'backward' });
      }
      touches.push(node);
      steps.push({ node });
      if (!visitedNodes.has(node.id())) {
        visitedNodes.add(node.id());
        nodes.push(node);
      }
      if (node.id() !== sender.id() && pSignalCountForNode(node, pSignalCounts) > SIGNAL_THRESHOLD) {
        continue;
      }
      if (expandedNodes.has(node.id())) {
        continue;
      }
      expandedNodes.add(node.id());
      directionalEdges(node, direction, adjacency).forEach((nextEdge) => {
        if (!visitedEdges.has(nextEdge.id())) {
          queue.push({ edge: nextEdge, node: nextNodeForDirection(nextEdge, direction) });
        }
      });
    }

    return {
      id: `g_${direction}_${ordinal}`,
      origin: sender.data('label') || sender.id(),
      direction,
      sender,
      strength: firstEdges.length,
      nodes,
      touches,
      edges,
      steps,
      usedBy: uniqueSorted(edges.flatMap((edge) => signalEdgeChainIds(edge))),
    };
  }

  function buildTraceSignalCounts(traces) {
    const counts = new Map();
    traces.forEach((trace) => {
      (trace.touches || trace.nodes).forEach((node) => {
        counts.set(node.id(), (counts.get(node.id()) || 0) + 1);
      });
    });
    return counts;
  }

  function buildDSignalCandidates(prepareNodes, adjacency, pSignalCounts, gSignalCounts) {
    const candidates = [];
    prepareNodes.forEach((sender) => {
      if ((gSignalCounts.get(sender.id()) || 0) <= SIGNAL_THRESHOLD) {
        return;
      }
      const candidate = buildDSignalCandidate(sender, adjacency, pSignalCounts, gSignalCounts, candidates.length + 1);
      if (candidate) {
        candidates.push(candidate);
      }
    });
    return candidates;
  }

  function buildDSignalCandidate(sender, adjacency, pSignalCounts, gSignalCounts, ordinal) {
    const nodes = [sender];
    const edges = [];
    const steps = [{ node: sender }];
    const visitedNodes = new Set([sender.id()]);
    const visitedEdges = new Set();
    const queue = directionalEdges(sender, 'forward', adjacency)
      .map((edge) => ({ edge, node: edge.target() }));
    let boundaryReached = false;

    while (queue.length) {
      const { edge, node } = queue.shift();
      if (!edge || !node || node.removed() || !isSignalEligibleNode(node)) {
        continue;
      }
      if ((gSignalCounts.get(node.id()) || 0) <= 0) {
        continue;
      }
      if (!visitedEdges.has(edge.id())) {
        visitedEdges.add(edge.id());
        edges.push(edge);
        steps.push({ edge });
      }
      if (!visitedNodes.has(node.id())) {
        visitedNodes.add(node.id());
        nodes.push(node);
        steps.push({ node });
      }
      if (node.id() !== sender.id() && pSignalCountForNode(node, pSignalCounts) > SIGNAL_THRESHOLD) {
        boundaryReached = true;
        continue;
      }
      directionalEdges(node, 'forward', adjacency).forEach((nextEdge) => {
        if (!visitedEdges.has(nextEdge.id())) {
          queue.push({ edge: nextEdge, node: nextEdge.target() });
        }
      });
    }

    if (!boundaryReached || nodes.length < 2 || edges.length < 1) {
      return null;
    }

    return {
      id: `d_path${ordinal}`,
      proposedName: `empty instruction duplicating ${sender.data('label') || sender.id()}`,
      strength: gSignalCounts.get(sender.id()) || 0,
      startNode: sender,
      nodes,
      edges,
      steps,
      usedBy: uniqueSorted(edges.flatMap((edge) => signalEdgeChainIds(edge))),
    };
  }

  function directionalEdges(node, direction, adjacency) {
    const map = direction === 'forward' ? adjacency.outgoing : adjacency.incoming;
    return map.get(node.id()) || [];
  }

  function nextNodeForDirection(edge, direction) {
    return direction === 'forward' ? edge.target() : edge.source();
  }

  function buildPPathForChain(chainId, nodes, edges) {
    const nodeById = new Map();
    const chainEdges = edges.filter((edge) => elementHasChain(edge, chainId));
    chainEdges.forEach((edge) => {
      nodeById.set(edge.source().id(), edge.source());
      nodeById.set(edge.target().id(), edge.target());
    });
    nodes.filter((node) => elementHasChain(node, chainId)).forEach((node) => nodeById.set(node.id(), node));

    const outgoing = new Map();
    const incomingCount = new Map();
    chainEdges.forEach((edge) => {
      const sourceId = edge.source().id();
      const targetId = edge.target().id();
      if (!outgoing.has(sourceId)) {
        outgoing.set(sourceId, []);
      }
      outgoing.get(sourceId).push(edge);
      incomingCount.set(targetId, (incomingCount.get(targetId) || 0) + 1);
    });
    outgoing.forEach((list) => list.sort(compareSignalEdges));

    const orderedNodes = [...nodeById.values()].sort(compareSignalNodes);
    const starts = orderedNodes
      .filter((node) => !incomingCount.has(node.id()) || node.data('type') === 'instruction')
      .sort(compareSignalNodes);
    const roots = starts.length ? starts : orderedNodes;
    const visitedNodes = new Set();
    const visitedEdges = new Set();
    const steps = [];

    const visit = (node) => {
      if (!node || !nodeById.has(node.id())) {
        return;
      }
      if (!visitedNodes.has(node.id())) {
        visitedNodes.add(node.id());
        steps.push({ node });
      }
      for (const edge of outgoing.get(node.id()) || []) {
        if (visitedEdges.has(edge.id())) {
          continue;
        }
        visitedEdges.add(edge.id());
        steps.push({ edge });
        visit(edge.target());
      }
    };

    roots.forEach(visit);
    orderedNodes.forEach(visit);

    const instruction = orderedNodes.find((node) => node.data('type') === 'instruction');
    return {
      chainId,
      chain: instruction?.data('label') || chainId,
      startNodeIds: roots.map(node => node.id()),
      steps,
      nodeCount: visitedNodes.size,
      edgeCount: visitedEdges.size,
    };
  }

  function buildCanonicalSignalNodes(nodes) {
    const canonicalNodes = new Map();
    nodes.forEach((node) => {
      const key = canonicalSignalNodeKey(node);
      if (!canonicalNodes.has(key)) {
        canonicalNodes.set(key, {
          key,
          representative: node,
          representativeLabel: node.data('label') || node.id(),
          chainIds: new Set(),
          occurrences: [],
          nodes: [],
          spatial: isSpatialOrContextSpecific(node),
        });
      }
      const canonical = canonicalNodes.get(key);
      chainIdsForElement(node).forEach((chainId) => canonical.chainIds.add(chainId));
      canonical.occurrences.push(node.id());
      canonical.nodes.push(node);
    });

    canonicalNodes.forEach((node) => {
      node.distinctChainCount = Math.max(node.chainIds.size, 1);
    });
    return canonicalNodes;
  }

  function buildCanonicalSignalEdges(edges) {
    const canonicalEdges = new Map();
    edges.forEach((edge) => {
      const fromKey = canonicalSignalNodeKey(edge.source());
      const toKey = canonicalSignalNodeKey(edge.target());
      const key = JSON.stringify({ from: fromKey, to: toKey, type: 'success' });
      if (!canonicalEdges.has(key)) {
        canonicalEdges.set(key, {
          key,
          fromKey,
          toKey,
          from: edge.source(),
          to: edge.target(),
          fromLabel: edge.source().data('label') || edge.source().id(),
          toLabel: edge.target().data('label') || edge.target().id(),
          chainIds: new Set(),
          actualEdges: [],
        });
      }
      const canonical = canonicalEdges.get(key);
      signalEdgeChainIds(edge).forEach((chainId) => canonical.chainIds.add(chainId));
      canonical.actualEdges.push(edge);
    });
    canonicalEdges.forEach((edge) => {
      edge.distinctChainCount = Math.max(edge.chainIds.size, 1);
    });
    return canonicalEdges;
  }

  function buildStrongSignalPaths(canonicalNodes, canonicalEdges, threshold) {
    const strongEdges = [...canonicalEdges.values()].filter((edge) => edge.distinctChainCount >= threshold);
    const outgoing = new Map();
    const incoming = new Map();
    strongEdges.forEach((edge) => {
      if (!outgoing.has(edge.fromKey)) {
        outgoing.set(edge.fromKey, []);
      }
      if (!incoming.has(edge.toKey)) {
        incoming.set(edge.toKey, []);
      }
      outgoing.get(edge.fromKey).push(edge);
      incoming.get(edge.toKey).push(edge);
    });
    [...outgoing.values(), ...incoming.values()].forEach((list) => {
      list.sort((left, right) => right.distinctChainCount - left.distinctChainCount || left.toLabel.localeCompare(right.toLabel));
    });

    const pathBySignature = new Map();
    strongEdges.forEach((edge) => {
      const path = buildStrongPathFromEdge(edge, outgoing, incoming, threshold);
      const signature = JSON.stringify(path.nodeKeys);
      if (!pathBySignature.has(signature)) {
        pathBySignature.set(signature, path);
      }
    });

    const paths = [...pathBySignature.values()]
      .map((path) => {
        const nodeGroups = path.nodeKeys
          .map((key) => canonicalNodes.get(key))
          .filter(Boolean);
        const representativeNodes = nodeGroups.map((node) => node.representative).filter(Boolean);
        const nodes = uniqueElements(nodeGroups.flatMap((node) => node.nodes || [node.representative]));
        const actualEdges = uniqueElements(path.edges.flatMap((edge) => edge.actualEdges || []));
        return {
          nodeKeys: path.nodeKeys,
          nodes,
          representativeNodes,
          edges: actualEdges,
          strength: Math.min(...path.edges.map((edge) => edge.distinctChainCount)),
          usedBy: intersectEdgeChainIds(path.edges),
          spatial: path.nodeKeys.some((key) => canonicalNodes.get(key)?.spatial),
        };
      })
      .filter((path) => path.representativeNodes.length >= 2 && path.edges.length >= 1 && !path.spatial)
      .sort((left, right) =>
        right.nodeKeys.length - left.nodeKeys.length ||
        right.strength - left.strength ||
        (left.representativeNodes[0]?.data('label') || '').localeCompare(right.representativeNodes[0]?.data('label') || '')
      );

    const selected = [];
    paths.forEach((path) => {
      const contained = selected.some((existing) => pathContainedBy(existing.nodeKeys, path.nodeKeys));
      if (!contained) {
        selected.push(path);
      }
    });
    return selected.slice(0, 12);
  }

  function buildStrongPathFromEdge(seed, outgoing, incoming, threshold) {
    const edges = [seed];
    const nodeKeys = [seed.fromKey, seed.toKey];
    const seen = new Set(nodeKeys);
    let extended = true;

    while (extended) {
      extended = false;
      const first = nodeKeys[0];
      const inEdges = incoming.get(first) || [];
      if (inEdges.length === 1 && !seen.has(inEdges[0].fromKey) && intersectEdgeChainIds([inEdges[0], ...edges]).length >= threshold) {
        edges.unshift(inEdges[0]);
        nodeKeys.unshift(inEdges[0].fromKey);
        seen.add(inEdges[0].fromKey);
        extended = true;
      }

      const last = nodeKeys.at(-1);
      const outEdges = outgoing.get(last) || [];
      if (outEdges.length === 1 && !seen.has(outEdges[0].toKey) && intersectEdgeChainIds([...edges, outEdges[0]]).length >= threshold) {
        edges.push(outEdges[0]);
        nodeKeys.push(outEdges[0].toKey);
        seen.add(outEdges[0].toKey);
        extended = true;
      }
    }

    return { nodeKeys, edges };
  }

  function collectSignalChainIds(nodes, edges) {
    const ids = new Set();
    nodes.forEach((node) => chainIdsForElement(node).forEach((chainId) => ids.add(chainId)));
    edges.forEach((edge) => signalEdgeChainIds(edge).forEach((chainId) => ids.add(chainId)));
    if (!ids.size) {
      ids.add('graph');
    }
    return uniqueSorted([...ids]);
  }

  function isSignalEligibleNode(node) {
    return isVisibleByFilters(node) && !isFailureLikeNode(node);
  }

  function signalEdgeType(edge) {
    return edge.data('edgeType') || edge.data('type') || 'unknown';
  }

  function canonicalSignalNodeKey(node) {
    const command = stringValue(node.data('raw_command') || node.data('executable_commands')).trim();
    if (command) {
      return `command:${command}`;
    }
    const semantic = [
      node.data('type'),
      node.data('category'),
      node.data('label'),
    ].map((value) => stringValue(value).toLowerCase().trim()).join('|');
    return `semantic:${semantic || node.id()}`;
  }

  function isSpatialOrContextSpecific(node) {
    const text = [
      node.data('label'),
      node.data('detail'),
      node.data('raw_command'),
      node.data('type'),
      node.data('category'),
    ].filter(Boolean).join(' ').toLowerCase();
    return /\bportal\b|\blava_anchor\b|\breplaylog\b|\brotatify\b|\bcoordinate\b|\bspatial\b|\blava[_ -]?pool\b/.test(text);
  }

  function chainIdsForElement(element) {
    return splitList(element.data('chain_ids'));
  }

  function signalEdgeChainIds(edge) {
    const direct = chainIdsForElement(edge);
    if (direct.length) {
      return direct;
    }
    const sourceIds = new Set(chainIdsForElement(edge.source()));
    const targetIds = chainIdsForElement(edge.target());
    const intersection = targetIds.filter((id) => sourceIds.has(id));
    return intersection.length ? intersection : ['graph'];
  }

  function elementHasChain(element, chainId) {
    if (chainId === 'graph') {
      return true;
    }
    if (element.isEdge?.()) {
      return signalEdgeChainIds(element).includes(chainId);
    }
    return chainIdsForElement(element).includes(chainId);
  }

  function compareSignalNodes(left, right) {
    const leftInstruction = left.data('type') === 'instruction' ? 0 : 1;
    const rightInstruction = right.data('type') === 'instruction' ? 0 : 1;
    return leftInstruction - rightInstruction ||
      toNumber(left.data('depthValue'), 0) - toNumber(right.data('depthValue'), 0) ||
      stringValue(left.data('label')).localeCompare(stringValue(right.data('label'))) ||
      left.id().localeCompare(right.id());
  }

  function compareSignalEdges(left, right) {
    return toNumber(left.target().data('depthValue'), 0) - toNumber(right.target().data('depthValue'), 0) ||
      signalEdgeType(left).localeCompare(signalEdgeType(right)) ||
      stringValue(left.target().data('label')).localeCompare(stringValue(right.target().data('label'))) ||
      left.id().localeCompare(right.id());
  }

  function intersectEdgeChainIds(edges) {
    if (!edges.length) {
      return [];
    }
    let ids = new Set(edges[0].chainIds || []);
    edges.slice(1).forEach((edge) => {
      const next = new Set(edge.chainIds || []);
      ids = new Set([...ids].filter((id) => next.has(id)));
    });
    return [...ids].sort();
  }

  function pathContainedBy(longKeys, shortKeys) {
    if (!shortKeys.length || shortKeys.length > longKeys.length) {
      return false;
    }
    for (let start = 0; start <= longKeys.length - shortKeys.length; start += 1) {
      if (shortKeys.every((key, offset) => key === longKeys[start + offset])) {
        return true;
      }
    }
    return false;
  }

  function incrementSignalCounter(node, signal, runId) {
    if (!node || node.removed() || !isVisibleByFilters(node)) {
      return;
    }
    const id = node.id();
    const counters = state.signalRun.counters.get(id) || { p: 0, g: 0, d: 0 };
    counters[signal] = (counters[signal] || 0) + 1;
    state.signalRun.counters.set(id, counters);

    const badge = ensureSignalBadge(id);
    badge.textContent = signalCounterText(counters);
    updateSignalBadgePosition(id, badge);
    badge.classList.add('bump');
    const timer = setTimeout(() => {
      if (runId === state.signalRun.id) {
        badge.classList.remove('bump');
      }
    }, 180);
    state.signalRun.timers.push(timer);
  }

  function ensureSignalBadge(nodeId) {
    if (state.signalRun.badges.has(nodeId)) {
      return state.signalRun.badges.get(nodeId);
    }
    const badge = document.createElement('div');
    badge.className = 'signal-badge';
    dom.signalLayer.append(badge);
    state.signalRun.badges.set(nodeId, badge);
    return badge;
  }

  function signalCounterText(counters) {
    return ['p', 'g', 'd']
      .filter((signal) => counters[signal] > 0)
      .map((signal) => `${signal}:${counters[signal]}`)
      .join(' ');
  }

  function updateSignalBadges() {
    state.signalRun.badges.forEach((badge, nodeId) => updateSignalBadgePosition(nodeId, badge));
  }

  function updateSignalBadgePosition(nodeId, badge) {
    const node = state.cy?.getElementById(nodeId);
    if (!node || node.empty() || !isVisibleByFilters(node)) {
      badge.style.display = 'none';
      return;
    }
    const position = node.renderedPosition();
    badge.style.display = '';
    badge.style.left = `${position.x}px`;
    badge.style.top = `${position.y}px`;
  }

  function refreshSystemNodeMarks() {
    state.systemNodeMarks.forEach((mark) => mark.remove());
    state.systemNodeMarks.clear();
  }

  function updateSystemNodeMarks() {
    refreshSystemNodeMarks();
  }

  function pulseEdge(edge, signal, runId, reverse = false) {
    if (!edge || edge.removed() || !isVisibleByFilters(edge)) {
      return;
    }

    edge.addClass(`signal-${signal}`);
    const source = reverse ? edge.target().renderedPosition() : edge.source().renderedPosition();
    const target = reverse ? edge.source().renderedPosition() : edge.target().renderedPosition();
    const pulse = document.createElement('div');
    pulse.className = `signal-pulse ${signal}`;
    pulse.style.left = `${source.x}px`;
    pulse.style.top = `${source.y}px`;
    pulse.style.opacity = '0';
    pulse.style.transform = 'translate(-50%, -50%) scale(0.45)';
    dom.signalLayer.append(pulse);

    requestAnimationFrame(() => {
      pulse.style.transition = 'left 620ms linear, top 620ms linear, opacity 180ms ease, transform 620ms ease';
      pulse.style.left = `${target.x}px`;
      pulse.style.top = `${target.y}px`;
      pulse.style.opacity = '1';
      pulse.style.transform = 'translate(-50%, -50%) scale(1.15)';
    });

    const fadeTimer = setTimeout(() => {
      pulse.style.opacity = '0';
    }, 500);
    const removeTimer = setTimeout(() => {
      pulse.remove();
      if (runId === state.signalRun.id) {
        edge.removeClass(`signal-${signal}`);
      }
    }, 740);
    state.signalRun.timers.push(fadeTimer, removeTimer);
  }

  function clearSignalVisuals(options = {}) {
    if (!options.keepLogReplay) {
      clearLogReplay({ resetSummary: true });
    }
    state.signalRun.id += 1;
    state.signalRun.running = false;
    state.signalRun.timers.forEach((timer) => clearTimeout(timer));
    state.signalRun.timers = [];
    state.signalRun.counters.clear();
    state.signalRun.badges.forEach((badge) => badge.remove());
    state.signalRun.badges.clear();
    dom.signalLayer?.querySelectorAll('.signal-pulse').forEach((pulse) => pulse.remove());
    state.cy?.edges().removeClass('signal-p signal-g signal-d');
    clearSignalResultHighlights();
    setSignalButtonsDisabled(false);
    dom.signalStatus.textContent = 'Signal overlay is idle.';
    if (options.resetSummary) {
      renderSignalSummary(null, 'idle');
    }
  }

  function applySignalResultHighlights(analysis) {
    clearSignalResultHighlights({ clearConclusion: false });
    state.signalRun.conclusion = analysis;

    state.cy.batch(() => {
      (analysis.prepareNodes || []).forEach((node) => {
        if (node && !node.removed()) {
          node.addClass('prepare-node');
        }
      });

      analysis.gTraces.forEach((trace) => {
        trace.edges.forEach((edge) => {
          if (edge && !edge.removed()) {
            edge.addClass('g-trace-edge');
          }
        });
      });

      analysis.dCandidates.forEach((candidate) => {
        candidate.nodes.forEach((node) => {
          if (node && !node.removed()) {
            node.addClass('chunk-ready-node');
          }
        });
        candidate.edges.forEach((edge) => {
          if (edge && !edge.removed()) {
            edge.addClass('chunk-ready-edge');
          }
        });
      });

      analysis.duplicateGroups.forEach((group) => {
        (group.nodes || []).forEach((node) => {
          if (node && !node.removed()) {
            node.addClass('duplicate-node');
          }
        });
      });

      analysis.emptyContentNodes.forEach((node) => {
        if (node && !node.removed()) {
          node.addClass('empty-content-node');
        }
      });
    });

    updateSignalEditButtons();
    updateLabelVisibility(true);
  }

  function clearSignalResultHighlights(options = {}) {
    state.cy?.elements().removeClass('chunk-ready-node chunk-ready-edge duplicate-node empty-content-node prepare-node g-trace-edge');
    if (options.clearConclusion !== false) {
      state.signalRun.conclusion = null;
    }
    updateSignalEditButtons();
    updateLabelVisibility(true);
  }

  function setSignalButtonsDisabled(disabled) {
    dom.sleepStateBtn.disabled = true;
    dom.remStateBtn.disabled = true;
    updateSignalEditButtons();
    return;
    const gateActive = state.hippocampalGate.active;
    dom.sleepStateBtn.disabled = disabled || gateActive;
    dom.remStateBtn.disabled = disabled || gateActive;
    dom.clearSignalsBtn.disabled = false;
    updateSignalEditButtons();
  }

  function updateSignalEditButtons() {
    const analysis = state.signalRun.conclusion;
    const canImplement = Boolean(
      !state.signalRun.running &&
      !state.hippocampalGate.active &&
      analysis &&
      (analysis.dCandidates.length > 0 || analysis.duplicateGroups.length > 0) &&
      canSaveActiveGraph()
    );
    dom.implementSignalsBtn.disabled = !canImplement;
    dom.undoGraphBtn.disabled = state.signalRun.running || state.hippocampalGate.active || state.undoStack.length === 0;
  }

  function canSaveActiveGraph() {
    return Boolean(state.graph && !['manual', 'native-memory'].includes(state.graph.source) && state.graph.path);
  }

  async function implementSignalResult() {
    setStatus('Sleep / REM processing is temporarily disabled.');
    return;
    const analysis = state.signalRun.conclusion;
    if (!analysis || (!analysis.dCandidates.length && !analysis.duplicateGroups.length)) {
      dom.signalStatus.textContent = 'Run Sleep State or REM first; there are no duplicate links or D proposals to implement yet.';
      return;
    }
    if (!canSaveActiveGraph()) {
      dom.signalStatus.textContent = 'Implement saves through the local server. Load with --file or --watch-dir, not the browser-only file picker.';
      return;
    }

    const beforeText = state.currentGraphMLText || serializeCurrentGraphML();
    const beforeSourceInfo = { ...(state.currentSourceInfo || {}) };
    const expectedPath = state.graph.path;

    try {
      applySignalCountersToNodes(analysis);
      const implementation = analysis.dCandidates.length
        ? applyChunkImplementation(analysis)
        : applyDuplicateReferenceImplementation(analysis);
      if (!implementation.createdChunks && !implementation.linkedDuplicates) {
        throw new Error('No non-overlapping signal proposal could be applied.');
      }

      const summaryNote = implementation.createdChunks
        ? `Visualizer implemented ${implementation.appliedProposals} REM D chunk proposal(s).`
        : `Visualizer linked ${implementation.linkedDuplicates} duplicate command node(s) from Sleep.`;
      const afterText = serializeCurrentGraphML({ summaryNote });
      await saveGraphMLText(afterText, expectedPath);

      state.undoStack.push({
        graphml: beforeText,
        sourceInfo: beforeSourceInfo,
        path: expectedPath,
        label: `${analysis.modeLabel} implementation`,
      });
      state.currentGraphMLText = afterText;
      state.graph.nodeCount = countSerializableNodes();
      state.graph.edgeCount = countSerializableEdges();
      state.graph.metadata.summary = appendSummaryNote(state.graph.metadata.summary, summaryNote);
      renderMetadata(state.graph);
      updateGraphChrome(state.graph);
      clearSignalResultHighlights({ clearConclusion: false });
      renderSignalSummary(analysis, 'implemented', implementation);
      state.signalRun.conclusion = null;
      const implementedCount = implementation.appliedProposals || implementation.linkedDuplicates;
      const implementedLabel = implementation.appliedProposals ? 'D proposal' : 'duplicate node link';
      dom.signalStatus.textContent = `Implemented ${implementedCount} ${implementedLabel}${implementedCount === 1 ? '' : 's'} into ${state.graph.filename}. Press Ctrl+Z to undo.`;
    } catch (error) {
      await renderGraphML(beforeText, beforeSourceInfo, { preserveUndo: true });
      dom.signalStatus.textContent = `Implementation failed: ${error.message}`;
    } finally {
      updateSignalEditButtons();
    }
  }

  function applySignalCountersToNodes(analysis) {
    state.cy.nodes().forEach((node) => {
      const pCount = pSignalCountForNode(node, analysis.pSignalCounts || new Map());
      const gCount = (analysis.gSignalCounts || new Map()).get(node.id()) || toNumber(node.data('g_signal_counter'), 0);
      const dCount = analysis.dCandidates
        .filter((candidate) => candidate.nodes.some((candidateNode) => candidateNode.id() === node.id()))
        .length + toNumber(node.data('d_signal_counter'), 0);
      const prepare = analysis.prepareNodeIds?.has(node.id()) || false;
      node.data({
        p_signal_counter: pCount,
        g_signal_counter: gCount,
        d_signal_counter: dCount,
        prepare_for_chunkizing: prepare ? 'true' : stringValue(node.data('prepare_for_chunkizing')),
      });
      const raw = {
        ...(node.data('rawAttributes') || {}),
        p_signal_counter: String(pCount),
        g_signal_counter: String(gCount),
        d_signal_counter: String(dCount),
        prepare_for_chunkizing: prepare ? 'true' : stringValue(node.data('prepare_for_chunkizing')),
      };
      node.data('rawAttributes', raw);
    });
  }

  function applyDuplicateReferenceImplementation(analysis) {
    let linkedDuplicates = 0;
    let skippedGroups = 0;
    const createdEdgeIds = [];

    state.cy.batch(() => {
      const existingPairs = new Set(
        state.cy.edges('[edgeType = "duplicate-reference"]').map((edge) => duplicateReferenceSignature(edge.source().id(), edge.target().id()))
      );
      analysis.duplicateGroups.forEach((group) => {
        const nodes = uniqueElements(group.nodes).filter((node) => node && !node.removed() && !node.hasClass('implemented-hidden'));
        const representative = nodes.includes(group.representative) ? group.representative : chooseDuplicateRepresentative(nodes);
        if (!representative || nodes.length < 2) {
          skippedGroups += 1;
          return;
        }
        const duplicateNodes = nodes.filter((node) => node.id() !== representative.id());
        duplicateNodes.forEach((node) => {
          const signature = duplicateReferenceSignature(representative.id(), node.id());
          if (existingPairs.has(signature)) {
            return;
          }
          const id = nextAvailableId(`sleep-duplicate-reference-${createdEdgeIds.length + 1}`);
          const data = buildDuplicateReferenceEdgeData(id, representative, node);
          state.cy.add({ group: 'edges', data, classes: 'edge-type-duplicate-reference' });
          existingPairs.add(signature);
          createdEdgeIds.push(id);
          linkedDuplicates += 1;
        });
      });
    });

    recalculateCurrentEdgeCurves();
    applyFilters();
    return {
      createdChunks: 0,
      appliedProposals: 0,
      mergedDuplicates: 0,
      linkedDuplicates,
      redirectedEdges: 0,
      skippedGroups,
      hiddenNodes: 0,
      createdEdgeIds,
      skippedOverlaps: 0,
    };
  }

  function duplicateReferenceSignature(sourceId, targetId) {
    return [sourceId, targetId].sort().join('\u0000');
  }

  function buildDuplicateReferenceEdgeData(id, representative, duplicate) {
    const chainIds = uniqueSorted([
      ...chainIdsForElement(representative),
      ...chainIdsForElement(duplicate),
    ]);
    const type = 'duplicate-reference';
    const weight = 1;
    const edgeWidth = visualEdgeWidth(weight);
    return {
      id,
      source: representative.id(),
      target: duplicate.id(),
      type,
      edgeType: type,
      weight,
      chain_ids: chainIds.join('|'),
      edgeColor: EDGE_COLORS[type],
      edgeWidth,
      focusWidth: visualFocusEdgeWidth(edgeWidth),
      curveDistance: 0,
      rawAttributes: {
        id,
        source: representative.id(),
        target: duplicate.id(),
        type,
        weight: String(weight),
        chain_ids: chainIds.join('|'),
      },
    };
  }

  function applyChunkImplementation(analysis) {
    const consumedNodeIds = new Set();
    const createdChunkIds = [];
    const createdEdgeIds = [];
    const duplicatedNodeIds = [];
    let skippedOverlaps = 0;

    state.cy.batch(() => {
      analysis.dCandidates.forEach((candidate, index) => {
        const originalCandidateNodes = uniqueElements(candidate.nodes)
          .filter((node) => node && !node.removed());
        if (originalCandidateNodes.some((node) => consumedNodeIds.has(node.id()))) {
          skippedOverlaps += 1;
          return;
        }
        const candidateNodes = originalCandidateNodes.filter((node) => !node.hasClass('implemented-hidden'));
        if (candidateNodes.length < 2) {
          return;
        }

        const nodeIds = new Set(candidateNodes.map((node) => node.id()));
        const candidateEdges = uniqueElements(candidate.edges)
          .filter((edge) => edge && !edge.removed() && nodeIds.has(edge.source().id()) && nodeIds.has(edge.target().id()));
        const externalIncoming = state.cy.edges().filter((edge) =>
          !edge.hasClass('implemented-hidden') &&
          !edge.source().hasClass('implemented-hidden') &&
          nodeIds.has(edge.target().id()) &&
          !nodeIds.has(edge.source().id())
        );
        const externalOutgoing = state.cy.edges().filter((edge) =>
          !edge.hasClass('implemented-hidden') &&
          !edge.target().hasClass('implemented-hidden') &&
          nodeIds.has(edge.source().id()) &&
          !nodeIds.has(edge.target().id())
        );

        const templateId = nextAvailableId(`agent:andy:rem-template:${slugify(candidate.id || `chunk-${index + 1}`)}`);
        const callId = nextAvailableId(`agent:andy:rem-call:${slugify(candidate.id || `chunk-${index + 1}`)}`);
        const chunkPosition = averageNodePosition(candidateNodes);
        const chunkChains = uniqueSorted(candidate.usedBy?.length ? candidate.usedBy : candidateNodes.flatMap((node) => chainIdsForElement(node)));
        const chunkDepth = averageDepth(candidateNodes);
        state.cy.add({
          group: 'nodes',
          data: {
            id: templateId,
            label: '',
            displayLabel: '(empty instruction)',
            visibleLabel: '',
            shortId: shortNodeId(templateId),
            type: 'instruction',
            category: 'rem-template',
            nodeKind: 'instruction-chain',
            nodeKindLabel: NODE_KIND_LABELS['instruction-chain'],
            nodeKindClass: 'node-kind-instruction-chain',
            detail: `Visualizer-applied REM template. D duplicated ${candidateNodes.length} nodes from ${candidate.startNode?.data('label') || 'prepare node'}.`,
            raw_command: '',
            executable: '0',
            executable_commands: '',
            activation_count: Math.max(1, candidate.strength || chunkChains.length || 1),
            depth: -1,
            depthValue: -1,
            shared_across_chains: Math.max(candidate.strength || 0, chunkChains.length, 1),
            chain_ids: chunkChains.join('|'),
            primaryChain: chunkChains[0] || '',
            nodeSize: NODE_VISUALS.importantMax,
            labelWidth: NODE_VISUALS.importantMax - 12,
            labelOffsetX: 0,
            selectedLabelWidth: NODE_VISUALS.selected - 12,
            selectedLabelOffsetX: 0,
            nodeColor: '#10151d',
            borderColor: '#ffbe55',
            borderWidth: 4,
            rawAttributes: {
              id: templateId,
              label: '',
              type: 'instruction',
              category: 'rem-template',
              detail: 'Visualizer-applied REM empty-name instructional template.',
              raw_command: '',
              executable: '0',
              executable_commands: '',
              activation_count: String(Math.max(1, candidate.strength || 1)),
              depth: '-1',
              shared_across_chains: String(Math.max(candidate.strength || 0, chunkChains.length, 1)),
              chain_ids: chunkChains.join('|'),
            },
          },
          position: { x: chunkPosition.x - 320, y: chunkPosition.y + index * 90 },
          classes: 'rem-template-node chunk-ready-node',
        });
        createdChunkIds.push(templateId);

        state.cy.add({
          group: 'nodes',
          data: {
            id: callId,
            label: 'chunk call',
            displayLabel: 'Chunk call',
            visibleLabel: '',
            shortId: shortNodeId(callId),
            type: 'instruction',
            category: 'rem-call',
            nodeKind: 'instruction-chain',
            nodeKindLabel: NODE_KIND_LABELS['instruction-chain'],
            nodeKindClass: 'node-kind-instruction-chain',
            detail: `Replacement instruction node for REM duplicated circuit ${templateId}.`,
            raw_command: '',
            executable: '0',
            executable_commands: '',
            activation_count: Math.max(1, candidate.strength || 1),
            depth: Number.isFinite(chunkDepth) ? Number(chunkDepth.toFixed(2)) : '',
            depthValue: Number.isFinite(chunkDepth) ? chunkDepth : 0,
            shared_across_chains: Math.max(candidate.strength || 0, chunkChains.length, 1),
            chain_ids: chunkChains.join('|'),
            primaryChain: chunkChains[0] || '',
            nodeSize: NODE_VISUALS.importantMax,
            labelWidth: NODE_VISUALS.importantMax - 12,
            labelOffsetX: 0,
            selectedLabelWidth: NODE_VISUALS.selected - 12,
            selectedLabelOffsetX: 0,
            nodeColor: '#5548c8',
            borderColor: '#fff4a8',
            borderWidth: 4,
            rawAttributes: {
              id: callId,
              label: 'chunk call',
              type: 'instruction',
              category: 'rem-call',
              detail: `Replacement instruction node for REM duplicated circuit ${templateId}.`,
              raw_command: '',
              executable: '0',
              executable_commands: '',
              activation_count: String(Math.max(1, candidate.strength || 1)),
              depth: Number.isFinite(chunkDepth) ? String(Number(chunkDepth.toFixed(2))) : '',
              shared_across_chains: String(Math.max(candidate.strength || 0, chunkChains.length, 1)),
              chain_ids: chunkChains.join('|'),
            },
          },
          position: chunkPosition,
          classes: 'rem-call-node chunk-ready-node',
        });
        createdChunkIds.push(callId);

        const duplicateByOriginalId = new Map();
        candidateNodes.forEach((node, nodeIndex) => {
          const duplicateId = nextAvailableId(`${templateId}:dup:${slugify(shortNodeId(node.id())) || nodeIndex + 1}`);
          duplicateByOriginalId.set(node.id(), duplicateId);
          duplicatedNodeIds.push(duplicateId);
          state.cy.add({
            group: 'nodes',
            data: buildDuplicatedNodeData(duplicateId, node, chunkChains),
            position: {
              x: chunkPosition.x - 120 + nodeIndex * 52,
              y: chunkPosition.y + index * 90 + nodeIndex * 20,
            },
            classes: 'rem-duplicate-node',
          });
        });

        const edgeSignatures = new Set();
        const startDuplicate = duplicateByOriginalId.get(candidate.startNode?.id() || candidateNodes[0].id());
        if (startDuplicate) {
          const edgeId = nextAvailableId(`rem-template-edge-${createdEdgeIds.length + 1}`);
          if (addChunkEdge(buildInstructionReferenceEdgeData(edgeId, templateId, startDuplicate, chunkChains), edgeSignatures)) {
            createdEdgeIds.push(edgeId);
          }
        }

        candidateEdges.forEach((edge) => {
          const source = duplicateByOriginalId.get(edge.source().id());
          const target = duplicateByOriginalId.get(edge.target().id());
          if (!source || !target) {
            return;
          }
          const edgeId = nextAvailableId(`rem-duplicate-edge-${createdEdgeIds.length + 1}`);
          if (addChunkEdge(buildGraphEdgeData(edgeId, source, target, edge), edgeSignatures)) {
            createdEdgeIds.push(edgeId);
          }
        });

        const templateLinkId = nextAvailableId(`rem-call-template-edge-${createdEdgeIds.length + 1}`);
        if (addChunkEdge(buildInstructionReferenceEdgeData(templateLinkId, callId, templateId, chunkChains), edgeSignatures)) {
          createdEdgeIds.push(templateLinkId);
        }

        externalIncoming.forEach((edge) => {
          const edgeId = nextAvailableId(`rem-call-in-${createdEdgeIds.length + 1}`);
          const data = buildGraphEdgeData(edgeId, edge.source().id(), callId, edge);
          if (addChunkEdge(data, edgeSignatures)) {
            createdEdgeIds.push(edgeId);
          }
        });
        externalOutgoing.forEach((edge) => {
          const edgeId = nextAvailableId(`rem-call-out-${createdEdgeIds.length + 1}`);
          const data = buildGraphEdgeData(edgeId, callId, edge.target().id(), edge);
          if (addChunkEdge(data, edgeSignatures)) {
            createdEdgeIds.push(edgeId);
          }
        });

        candidateNodes.forEach((node) => {
          consumedNodeIds.add(node.id());
          node.addClass('implemented-hidden');
        });
        candidateEdges.forEach((edge) => edge.addClass('implemented-hidden'));
      });
    });

    updateStats();
    return {
      createdChunks: createdChunkIds.length,
      appliedProposals: createdChunkIds.length ? createdChunkIds.length / 2 : 0,
      mergedDuplicates: 0,
      linkedDuplicates: 0,
      createdChunkIds,
      createdEdgeIds,
      duplicatedNodeIds,
      hiddenNodes: consumedNodeIds.size,
      skippedOverlaps,
    };
  }

  function addChunkEdge(data, edgeSignatures) {
    const signature = `${data.source}->${data.target}:${data.edgeType}`;
    if (edgeSignatures.has(signature) || state.cy.getElementById(data.id).nonempty()) {
      return false;
    }
    edgeSignatures.add(signature);
    state.cy.add({
      group: 'edges',
      data,
      classes: 'chunk-ready-edge',
    });
    return true;
  }

  function buildDuplicatedNodeData(id, sourceNode, fallbackChainIds) {
    const data = sourceNode.data();
    const chainIds = uniqueSorted([...chainIdsForElement(sourceNode), ...(fallbackChainIds || [])]);
    const nodeSize = toNumber(data.nodeSize, NODE_VISUALS.normalBase);
    return {
      ...data,
      id,
      shortId: shortNodeId(id),
      label: data.label,
      displayLabel: abbreviate(displayNodeLabelSource(data.label), displayLabelLimit(nodeSize, data.visualShape)),
      visibleLabel: '',
      labelWidth: labelWidthForNode(nodeSize, data.visualShape),
      labelOffsetX: labelOffsetXForShape(nodeSize, data.visualShape),
      selectedLabelWidth: labelWidthForNode(NODE_VISUALS.selected, data.visualShape),
      selectedLabelOffsetX: labelOffsetXForShape(NODE_VISUALS.selected, data.visualShape),
      chain_ids: chainIds.join('|'),
      primaryChain: chainIds[0] || '',
      nodeColor: '#165d9c',
      borderColor: '#74f0bd',
      borderWidth: 3,
      rawAttributes: {
        ...(data.rawAttributes || {}),
        id,
        chain_ids: chainIds.join('|'),
      },
    };
  }

  function buildInstructionReferenceEdgeData(id, source, target, chainIds = []) {
    const weight = 1;
    const edgeWidth = visualEdgeWidth(weight);
    return {
      id,
      source,
      target,
      type: 'instruction-reference',
      edgeType: 'instruction-reference',
      weight,
      chain_ids: uniqueSorted(chainIds).join('|'),
      edgeColor: EDGE_COLORS['instruction-reference'],
      edgeWidth,
      focusWidth: visualFocusEdgeWidth(edgeWidth),
      curveDistance: 0,
      rawAttributes: {
        id,
        source,
        target,
        type: 'instruction-reference',
        weight: String(weight),
        chain_ids: uniqueSorted(chainIds).join('|'),
      },
    };
  }

  function buildGraphEdgeData(id, source, target, sourceEdge, overrideType = null) {
    const type = overrideType || sourceEdge?.data('edgeType') || sourceEdge?.data('type') || 'success';
    const weight = clamp(toNumber(sourceEdge?.data('weight'), 1), 1, 5);
    const edgeWidth = visualEdgeWidth(weight);
    const chainIds = splitList(sourceEdge?.data('chain_ids'));
    return {
      id,
      source,
      target,
      type,
      edgeType: type,
      weight,
      chain_ids: uniqueSorted(chainIds).join('|'),
      edgeColor: EDGE_COLORS[type] || EDGE_COLORS.unknown,
      edgeWidth,
      focusWidth: visualFocusEdgeWidth(edgeWidth),
      curveDistance: 0,
      rawAttributes: {
        id,
        source,
        target,
        type,
        weight: String(weight),
        chain_ids: uniqueSorted(chainIds).join('|'),
      },
    };
  }

  function buildRewireEdgeData(id, source, target, incomingEdge, outgoingEdge, type, chainIds) {
    const weight = rewireWeight(incomingEdge, outgoingEdge);
    const edgeWidth = visualEdgeWidth(weight);
    const chainText = uniqueSorted(chainIds).join('|');
    return {
      id,
      source,
      target,
      type,
      edgeType: type,
      weight,
      chain_ids: chainText,
      edgeColor: EDGE_COLORS[type] || EDGE_COLORS.unknown,
      edgeWidth,
      focusWidth: visualFocusEdgeWidth(edgeWidth),
      curveDistance: 0,
      rawAttributes: {
        id,
        source,
        target,
        type,
        weight: String(weight),
        chain_ids: chainText,
      },
    };
  }

  function chooseRewireEdgeType(incomingEdge, outgoingEdge) {
    const incomingType = incomingEdge?.data('edgeType') || incomingEdge?.data('type') || 'unknown';
    const outgoingType = outgoingEdge?.data('edgeType') || outgoingEdge?.data('type') || 'unknown';
    if (incomingType === outgoingType) {
      return outgoingType;
    }
    if (incomingType === 'failure' || outgoingType === 'failure') {
      return 'failure';
    }
    if (incomingType === 'instruction-reference' || outgoingType === 'instruction-reference') {
      return 'instruction-reference';
    }
    if (incomingType === 'information-reference' || outgoingType === 'information-reference') {
      return 'information-reference';
    }
    return outgoingType !== 'unknown' ? outgoingType : incomingType;
  }

  function rewireWeight(incomingEdge, outgoingEdge) {
    return clamp(Math.max(
      toNumber(incomingEdge?.data('weight'), 1),
      toNumber(outgoingEdge?.data('weight'), 1),
      1
    ), 1, 5);
  }

  function rewireChainIds(node, incomingEdge, outgoingEdge) {
    const incomingIds = chainIdsForElement(incomingEdge);
    const outgoingIds = chainIdsForElement(outgoingEdge);
    const outgoingSet = new Set(outgoingIds);
    const intersection = incomingIds.filter((id) => outgoingSet.has(id));
    if (intersection.length) {
      return uniqueSorted(intersection);
    }
    return uniqueSorted([
      ...incomingIds,
      ...outgoingIds,
      ...chainIdsForElement(node),
    ]);
  }

  function mergeRewiredEdgeData(edge, chainIds, incomingEdge, outgoingEdge) {
    const mergedChainIds = uniqueSorted([
      ...splitList(edge.data('chain_ids')),
      ...chainIds,
    ]);
    const weight = clamp(Math.max(
      toNumber(edge.data('weight'), 1),
      rewireWeight(incomingEdge, outgoingEdge)
    ), 1, 5);
    const edgeWidth = visualEdgeWidth(weight);
    edge.data({
      weight,
      chain_ids: mergedChainIds.join('|'),
      edgeWidth,
      focusWidth: visualFocusEdgeWidth(edgeWidth),
      rawAttributes: {
        ...(edge.data('rawAttributes') || {}),
        weight: String(weight),
        chain_ids: mergedChainIds.join('|'),
      },
    });
  }

  function edgeSignature(source, target, type) {
    return `${source}\u0000${target}\u0000${type || 'unknown'}`;
  }

  function recalculateCurrentEdgeCurves() {
    const groups = new Map();
    state.cy.edges().forEach((edge) => {
      const key = [edge.source().id(), edge.target().id()].sort().join('||');
      if (!groups.has(key)) {
        groups.set(key, []);
      }
      groups.get(key).push(edge);
    });

    groups.forEach((group) => {
      group.sort((a, b) =>
        `${a.source().id()}:${a.target().id()}:${a.id()}`
          .localeCompare(`${b.source().id()}:${b.target().id()}:${b.id()}`)
      );
      group.forEach((edge, index) => {
        if (edge.source().id() === edge.target().id()) {
          edge.data('curveDistance', 48);
          return;
        }

        const center = (group.length - 1) / 2;
        let distance = (index - center) * 30;
        if (group.length > 1 && Math.abs(distance) < 1) {
          distance = index % 2 === 0 ? -18 : 18;
        }
        edge.data('curveDistance', clamp(distance, -96, 96));
      });
    });
  }

  function buildChunkEdgeData(id, source, target, sourceEdge, fallbackChainIds) {
    const sourceChains = splitList(sourceEdge?.data('chain_ids'));
    const chainIds = sourceChains.length ? sourceChains : fallbackChainIds;
    const weight = clamp(toNumber(sourceEdge?.data('weight'), 1), 1, 5);
    const edgeWidth = visualEdgeWidth(weight);
    return {
      id,
      source,
      target,
      type: 'instruction-reference',
      edgeType: 'instruction-reference',
      weight,
      chain_ids: uniqueSorted(chainIds).join('|'),
      edgeColor: EDGE_COLORS['instruction-reference'],
      edgeWidth,
      focusWidth: visualFocusEdgeWidth(edgeWidth),
      curveDistance: 0,
      rawAttributes: {
        id,
        source,
        target,
        type: 'instruction-reference',
        weight: String(weight),
        chain_ids: uniqueSorted(chainIds).join('|'),
      },
    };
  }

  async function undoGraphImplementation() {
    if (state.signalRun.running) {
      return;
    }
    const snapshot = state.undoStack.at(-1);
    if (!snapshot) {
      dom.signalStatus.textContent = 'There is no visualizer implementation to undo.';
      updateSignalEditButtons();
      return;
    }

    try {
      await saveGraphMLText(snapshot.graphml, snapshot.path);
      state.undoStack.pop();
      await renderGraphML(snapshot.graphml, snapshot.sourceInfo, { preserveUndo: true });
      dom.signalStatus.textContent = `Undo restored ${state.graph.filename}.`;
    } catch (error) {
      dom.signalStatus.textContent = `Undo failed: ${error.message}`;
    } finally {
      updateSignalEditButtons();
    }
  }

  async function saveGraphMLText(graphml, expectedPath) {
    state.ignoreServerReloadUntil = performance.now() + 3000;
    const response = await fetch('/api/graphml/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ graphml, expectedPath }),
    });
    const payload = await response.json();
    if (!response.ok || !payload.ok) {
      state.ignoreServerReloadUntil = 0;
      throw new Error(payload.error || 'GraphML save failed.');
    }
    await loadServerStatus();
    return payload;
  }

  function serializeCurrentGraphML(options = {}) {
    const metadata = {
      ...state.graph.metadata,
      summary: appendSummaryNote(state.graph.metadata.summary, options.summaryNote),
      generated_at: new Date().toISOString(),
    };
    const graphId = state.graph.id || 'mindcraft-graph';
    const lines = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<graphml xmlns="http://graphml.graphdrawing.org/xmlns">',
      '  <key id="graph_label" for="graph" attr.name="label" attr.type="string"/>',
      '  <key id="graph_summary" for="graph" attr.name="summary" attr.type="string"/>',
      '  <key id="graph_turn_count" for="graph" attr.name="turn_count" attr.type="int"/>',
      '  <key id="graph_chain_count" for="graph" attr.name="chain_count" attr.type="int"/>',
      '  <key id="graph_generated_at" for="graph" attr.name="generated_at" attr.type="string"/>',
      '  <key id="node_label" for="node" attr.name="label" attr.type="string"/>',
      '  <key id="node_name" for="node" attr.name="name" attr.type="string"/>',
      '  <key id="node_type" for="node" attr.name="type" attr.type="string"/>',
      '  <key id="node_category" for="node" attr.name="category" attr.type="string"/>',
      '  <key id="node_detail" for="node" attr.name="detail" attr.type="string"/>',
      '  <key id="node_raw_command" for="node" attr.name="raw_command" attr.type="string"/>',
      '  <key id="node_command_template" for="node" attr.name="command_template" attr.type="string"/>',
      '  <key id="node_last_resolved_command" for="node" attr.name="last_resolved_command" attr.type="string"/>',
      '  <key id="node_binding_key" for="node" attr.name="binding_key" attr.type="string"/>',
      '  <key id="node_output_family" for="node" attr.name="output_family" attr.type="string"/>',
      '  <key id="node_internal_skill" for="node" attr.name="internal_skill" attr.type="string"/>',
      '  <key id="node_executable" for="node" attr.name="executable" attr.type="int"/>',
      '  <key id="node_executable_commands" for="node" attr.name="executable_commands" attr.type="string"/>',
      '  <key id="node_skills" for="node" attr.name="skills" attr.type="string"/>',
      '  <key id="node_action_lines" for="node" attr.name="action_lines" attr.type="string"/>',
      '  <key id="node_action_coordinate_mode" for="node" attr.name="action_coordinate_mode" attr.type="string"/>',
      '  <key id="node_pin_source" for="node" attr.name="pin_source" attr.type="string"/>',
      '  <key id="node_pin_output" for="node" attr.name="pin_output" attr.type="string"/>',
      '  <key id="node_pin_finder" for="node" attr.name="pin_finder" attr.type="string"/>',
      '  <key id="node_natural_language_algorithm" for="node" attr.name="natural_language_algorithm" attr.type="string"/>',
      '  <key id="node_semantic_text" for="node" attr.name="semantic_text" attr.type="string"/>',
      '  <key id="node_origin" for="node" attr.name="origin" attr.type="string"/>',
      '  <key id="node_activation_count" for="node" attr.name="activation_count" attr.type="int"/>',
      '  <key id="node_depth" for="node" attr.name="depth" attr.type="double"/>',
      '  <key id="node_shared_across_chains" for="node" attr.name="shared_across_chains" attr.type="int"/>',
      '  <key id="node_chain_ids" for="node" attr.name="chain_ids" attr.type="string"/>',
      '  <key id="node_p_signal_counter" for="node" attr.name="p_signal_counter" attr.type="int"/>',
      '  <key id="node_g_signal_counter" for="node" attr.name="g_signal_counter" attr.type="int"/>',
      '  <key id="node_d_signal_counter" for="node" attr.name="d_signal_counter" attr.type="int"/>',
      '  <key id="node_prepare_for_chunkizing" for="node" attr.name="prepare_for_chunkizing" attr.type="string"/>',
      '  <key id="edge_type" for="edge" attr.name="type" attr.type="string"/>',
      '  <key id="edge_weight" for="edge" attr.name="weight" attr.type="double"/>',
      '  <key id="edge_chain_ids" for="edge" attr.name="chain_ids" attr.type="string"/>',
      `  <graph id="${escapeXmlAttribute(graphId)}" edgedefault="directed">`,
      `    <data key="graph_label">${escapeXmlText(metadata.label)}</data>`,
      `    <data key="graph_summary">${escapeXmlText(metadata.summary)}</data>`,
      `    <data key="graph_turn_count">${escapeXmlText(metadata.turn_count)}</data>`,
      `    <data key="graph_chain_count">${escapeXmlText(metadata.chain_count)}</data>`,
      `    <data key="graph_generated_at">${escapeXmlText(metadata.generated_at)}</data>`,
    ];

    serializableNodes().forEach((node) => {
      const data = node.data();
      lines.push(`    <node id="${escapeXmlAttribute(node.id())}">`);
      appendGraphMLData(lines, 'node_label', data.label);
      appendGraphMLData(lines, 'node_name', data.name);
      appendGraphMLData(lines, 'node_type', data.type);
      appendGraphMLData(lines, 'node_category', data.category);
      appendGraphMLData(lines, 'node_detail', data.detail);
      appendGraphMLData(lines, 'node_raw_command', data.raw_command);
      appendGraphMLData(lines, 'node_command_template', data.command_template);
      appendGraphMLData(lines, 'node_last_resolved_command', data.last_resolved_command);
      appendGraphMLData(lines, 'node_binding_key', data.binding_key);
      appendGraphMLData(lines, 'node_output_family', data.output_family);
      appendGraphMLData(lines, 'node_internal_skill', data.internal_skill);
      appendGraphMLData(lines, 'node_executable', data.executable);
      appendGraphMLData(lines, 'node_executable_commands', data.executable_commands);
      appendGraphMLData(lines, 'node_skills', data.skills);
      appendGraphMLData(lines, 'node_action_lines', data.action_lines);
      appendGraphMLData(lines, 'node_action_coordinate_mode', data.action_coordinate_mode);
      appendGraphMLData(lines, 'node_pin_source', data.pin_source);
      appendGraphMLData(lines, 'node_pin_output', data.pin_output);
      appendGraphMLData(lines, 'node_pin_finder', data.pin_finder);
      appendGraphMLData(lines, 'node_natural_language_algorithm', data.natural_language_algorithm);
      appendGraphMLData(lines, 'node_semantic_text', data.semantic_text);
      appendGraphMLData(lines, 'node_origin', data.origin);
      appendGraphMLData(lines, 'node_activation_count', data.activation_count);
      appendGraphMLData(lines, 'node_depth', data.depth);
      appendGraphMLData(lines, 'node_shared_across_chains', data.shared_across_chains);
      appendGraphMLData(lines, 'node_chain_ids', data.chain_ids);
      appendGraphMLData(lines, 'node_p_signal_counter', data.p_signal_counter);
      appendGraphMLData(lines, 'node_g_signal_counter', data.g_signal_counter);
      appendGraphMLData(lines, 'node_d_signal_counter', data.d_signal_counter);
      appendGraphMLData(lines, 'node_prepare_for_chunkizing', data.prepare_for_chunkizing);
      lines.push('    </node>');
    });

    serializableEdges().forEach((edge) => {
      const data = edge.data();
      lines.push(`    <edge id="${escapeXmlAttribute(edge.id())}" source="${escapeXmlAttribute(edge.source().id())}" target="${escapeXmlAttribute(edge.target().id())}">`);
      appendGraphMLData(lines, 'edge_type', data.edgeType || data.type);
      appendGraphMLData(lines, 'edge_weight', data.weight);
      appendGraphMLData(lines, 'edge_chain_ids', data.chain_ids);
      lines.push('    </edge>');
    });

    lines.push('  </graph>', '</graphml>', '');
    return lines.join('\n');
  }

  function appendGraphMLData(lines, key, value) {
    lines.push(`      <data key="${key}">${escapeXmlText(value)}</data>`);
  }

  function appendSummaryNote(summary, note) {
    const current = stringValue(summary).trim();
    const next = stringValue(note).trim();
    if (!next || current.includes(next)) {
      return current;
    }
    return current ? `${current} | ${next}` : next;
  }

  function serializableNodes() {
    return state.cy.nodes().filter((node) => !node.hasClass('implemented-hidden'));
  }

  function serializableEdges() {
    return state.cy.edges().filter((edge) =>
      !edge.hasClass('implemented-hidden') &&
      !edge.source().hasClass('implemented-hidden') &&
      !edge.target().hasClass('implemented-hidden')
    );
  }

  function countSerializableNodes() {
    return serializableNodes().length;
  }

  function countSerializableEdges() {
    return serializableEdges().length;
  }

  function nextAvailableId(base) {
    let id = base;
    let suffix = 2;
    while (state.cy.getElementById(id).nonempty()) {
      id = `${base}-${suffix}`;
      suffix += 1;
    }
    return id;
  }

  function averageNodePosition(nodes) {
    const totals = nodes.reduce((sum, node) => ({
      x: sum.x + node.position('x'),
      y: sum.y + node.position('y'),
    }), { x: 0, y: 0 });
    return {
      x: totals.x / Math.max(nodes.length, 1),
      y: totals.y / Math.max(nodes.length, 1),
    };
  }

  function averageDepth(nodes) {
    const depths = nodes
      .map((node) => toNumber(node.data('depthValue'), null))
      .filter((value) => Number.isFinite(value));
    if (!depths.length) {
      return null;
    }
    return depths.reduce((sum, value) => sum + value, 0) / depths.length;
  }

  function slugify(value) {
    return stringValue(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'chunk';
  }

  function renderSignalSummary(analysis, status, implementation = null) {
    dom.signalSummaryPanel.textContent = '';
    if (!analysis) {
      dom.signalSummaryPanel.innerHTML = '<p class="empty-state">Run Sleep State or REM to visualize transient P/G/D signal traces.</p>';
      return;
    }
    openContainingDisclosure(dom.signalSummaryPanel);

    const wrapper = document.createElement('div');
    wrapper.className = 'signal-summary';
    const summary = document.createElement('p');
    const statusLabel = status === 'complete' ? 'complete' : status === 'implemented' ? 'implemented' : 'running';
    summary.innerHTML = `<strong>${analysis.modeLabel} ${statusLabel}</strong>`;
    wrapper.append(summary);
    appendSignalSummaryText(wrapper, `Runtime memory mutated: ${analysis.runtimeMemoryMutated ? 'true' : 'false'}. Counters and pulses are visual-only overlays.`);
    appendSignalSummaryText(wrapper, `P storage cells: ${analysis.storageCells.length} across ${analysis.chainsScanned} chains. Exact-command duplicate groups: ${analysis.duplicateGroups.length}. Empty-content nodes: ${analysis.emptyContentNodes.length}.`);
    appendSignalSummaryText(wrapper, `Prepare nodes with p>${analysis.threshold}: ${analysis.prepareNodes.length}. G traces: ${analysis.gTraces.length}. D proposals: ${analysis.dCandidates.length}.`);
    if (status === 'complete') {
      appendSignalSummaryText(wrapper, analysis.mode === 'sleep'
        ? 'Green nodes are exact-command duplicates. Pink-red nodes have no executable command or ACTION payload; instruction and chain-start nodes are excluded.'
        : 'Purple nodes entered prepare-for-chunkizing, green traces are G hormone paths, and bright yellow sub-chains are D duplication proposals.');
    }
    if (status === 'implemented' && implementation) {
      appendSignalSummaryText(wrapper, `Applied D proposals: ${implementation.appliedProposals}. Created REM nodes: ${implementation.createdChunks}. Linked duplicate nodes: ${implementation.linkedDuplicates || 0}. Hidden source nodes: ${implementation.hiddenNodes}. New edges: ${implementation.createdEdgeIds.length || implementation.redirectedEdges || 0}. Skipped overlaps: ${implementation.skippedOverlaps}.`);
    }

    const list = document.createElement('ul');
    const items = analysis.dCandidates.length
      ? analysis.dCandidates.slice(0, 4).map((candidate) => `${candidate.id}: ${candidate.proposedName} (g ${candidate.strength}, nodes ${candidate.nodes.length})`)
      : analysis.duplicateGroups.slice(0, 4).map((group) => `${abbreviate(group.command, 48)} (${group.nodes.length} nodes, ${group.cells.length} P hits)`);
    items.forEach((text) => {
      const item = document.createElement('li');
      item.textContent = text;
      list.append(item);
    });
    if (!items.length) {
      const item = document.createElement('li');
      item.textContent = analysis.mode === 'sleep'
        ? 'No exact-command duplicate nodes were found in P storage.'
        : 'No prepare node received enough G signals to emit a D duplication proposal.';
      list.append(item);
    }
    wrapper.append(list);
    dom.signalSummaryPanel.append(wrapper);
  }

  function appendSignalSummaryText(wrapper, text) {
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    wrapper.append(paragraph);
  }

  function openContainingDisclosure(element) {
    const disclosure = element?.closest?.('details');
    if (disclosure) {
      disclosure.open = true;
    }
  }

  function applySearch(query, focusFirst) {
    const trimmed = query.trim().toLowerCase();
    state.cy.elements().removeClass('search-match');

    if (!trimmed) {
      dom.searchStatus.textContent = 'No active search.';
      updateLabelVisibility(true);
      return;
    }

    const matches = state.cy.nodes().filter((node) => {
      const haystack = `${node.id()} ${node.data('label') || ''} ${node.data('detail') || ''}`.toLowerCase();
      return haystack.includes(trimmed);
    });

    matches.addClass('search-match');
    dom.searchStatus.textContent = `${matches.length} match${matches.length === 1 ? '' : 'es'}.`;
    updateLabelVisibility(true);

    if (focusFirst && matches.length > 0) {
      const first = matches[0];
      state.selectedElement = first;
      state.cy.elements().unselect();
      first.select();
      focusElement(first);
      renderSelection(first);
      applyNeighborhoodVisibility();
      state.cy.animate({
        center: { eles: first },
        zoom: Math.max(state.cy.zoom(), 1.1),
        duration: 180,
      });
    }
  }

  function focusElement(element) {
    clearFocus();
    if (!element || element.empty?.()) {
      return;
    }

    if (element.isNode()) {
      const neighborhood = element.closedNeighborhood();
      const connectedEdges = element.connectedEdges();
      const instructionChain = instructionChainFocusElements(element);
      const focusSet = neighborhood.union(instructionChain).union(repairCircuitFocusElements(element));
      state.cy.elements().not(focusSet).addClass('faded');
      element.addClass('focus');
      connectedEdges.addClass('connected');
      instructionChain.edges().addClass('connected');
      repairCircuitFocusElements(element).edges().addClass('connected');
      focusSet.nodes().not(element).addClass('neighbor');
    } else if (element.isEdge()) {
      const connected = element.connectedNodes().union(element);
      state.cy.elements().not(connected).addClass('faded');
      element.addClass('focus connected');
      element.connectedNodes().addClass('neighbor');
    }
    updateLabelVisibility(true);
  }

  function clearFocus() {
    state.cy.elements().removeClass('faded focus neighbor connected');
    updateLabelVisibility(true);
  }

  function repairCircuitFocusElements(node) {
    const circuits = new Set();
    if (node.data('repair_circuit')) circuits.add(node.data('repair_circuit'));
    state.cy.nodes().forEach(candidate => {
      if (candidate.data('repair_source') === node.id()) circuits.add(candidate.data('repair_circuit'));
    });
    const elements = state.cy.elements().filter(element => circuits.has(element.data('repair_circuit')));
    return elements.union(elements.edges().connectedNodes());
  }

  function clearSelection() {
    state.selectedElement = null;
    state.cy.elements().unselect();
    clearFocus();
    applyNeighborhoodVisibility();
    renderEmptySelection();
    updateStats();
  }

  function applyNeighborhoodVisibility() {
    state.cy.elements().removeClass('neighborhood-hidden');

    if (!dom.neighborhoodOnlyInput.checked || !state.selectedElement) {
      return;
    }

    const selected = state.selectedElement;
    const visibleSet = selected.isNode()
      ? selected.closedNeighborhood().union(instructionChainFocusElements(selected)).union(repairCircuitFocusElements(selected))
      : selected.connectedNodes().union(selected);
    state.cy.elements().not(visibleSet).addClass('neighborhood-hidden');
  }

  function instructionChainFocusElements(node) {
    if (!state.cy || !node?.isNode?.() || !isInstructionLikeNode(node)) {
      return state.cy?.collection() || null;
    }

    const targetChainIds = new Set();
    node.connectedEdges()
      .filter(edge =>
        edge.source().id() === node.id() &&
        stringValue(edge.data('edgeType') || edge.data('type')) === 'instruction-reference'
      )
      .forEach((edge) => {
        chainIdsForElement(edge.target()).forEach(id => targetChainIds.add(id));
        const parsed = instructionChainIdFromNodeId(edge.target().id());
        if (parsed) {
          targetChainIds.add(parsed);
        }
      });

    if (!targetChainIds.size && instructionChainIdFromNodeId(node.id())) {
      targetChainIds.add(instructionChainIdFromNodeId(node.id()));
    }

    if (!targetChainIds.size) {
      return state.cy.collection();
    }

    return state.cy.elements().filter((element) =>
      chainIdsForElement(element).some(chainId => targetChainIds.has(chainId))
    );
  }

  function isInstructionLikeNode(node) {
    const type = stringValue(node.data('type')).toLowerCase();
    const category = stringValue(node.data('category')).toLowerCase();
    return type === 'instruction' || category === 'instruction';
  }

  function instructionChainIdFromNodeId(id = '') {
    const match = String(id || '').match(/^agent:[^:]+:instruction:(.+)$/);
    return match?.[1] || null;
  }

  function renderSelection(element) {
    document.body.classList.toggle('node-selection-active', element.isNode());
    showSelectionMode();
    if (element.isNode()) {
      renderNodeSelection(element);
    } else {
      renderEdgeSelection(element);
    }
  }

  function showSelectionMode() {
    if (dom.appShell?.classList.contains('left-collapsed')) {
      dom.appShell.classList.remove('left-collapsed');
      syncSidebarToggleButtons();
      scheduleGraphResizeAndFit({ fit: false, delay: 120 });
    }
    if (dom.leftDefaultContent) {
      dom.leftDefaultContent.hidden = true;
      dom.leftDefaultContent.classList.remove('active');
    }
    if (dom.leftSelectionContent) {
      dom.leftSelectionContent.hidden = false;
      dom.leftSelectionContent.classList.add('active');
      dom.leftSelectionContent.scrollTop = 0;
    }
  }

  function showDefaultMode() {
    if (dom.leftSelectionContent) {
      dom.leftSelectionContent.hidden = true;
      dom.leftSelectionContent.classList.remove('active');
    }
    if (dom.leftDefaultContent) {
      dom.leftDefaultContent.hidden = false;
      dom.leftDefaultContent.classList.add('active');
    }
  }

  function renderNodeSelection(node) {
    const id = node.id();
    const incoming = state.cy.edges().filter((edge) => edge.target().id() === id).length;
    const outgoing = state.cy.edges().filter((edge) => edge.source().id() === id).length;
    const codeSection = codeSectionForNode(node);
    const codeLines = codeSection.lines;
    const showCode = codeLines.length > 0;
    const detail = actionLinesForNode(node).length ? detailWithoutActionEvidence(node.data('detail')) : node.data('detail');
    const rows = [
      ['node ID', id],
      ['label', node.data('label')],
      ['node kind', node.data('nodeKindLabel')],
      ['type', node.data('type')],
      ['category', node.data('category')],
      ['origin', node.data('origin')],
      ['detail', detail],
      ['executable', node.data('executable')],
      ...(node.data('repair_circuit') ? [['repair circuit', node.data('repair_circuit')],
        ['maximum repair entries', node.data('max_count')], ['counter scope', node.data('counter_scope')]] : []),
      ['command_template', node.data('command_template')],
      ['last_resolved_command', node.data('last_resolved_command')],
      ['binding_key', node.data('binding_key')],
      ['output_family', node.data('output_family')],
      ...(!showCode ? [
        ['raw_command', node.data('raw_command')],
        ['internal_skill', node.data('internal_skill')],
        ['executable_commands', node.data('executable_commands')],
      ] : [
        [`${codeSection.title.toLowerCase()} lines`, codeLines.length],
      ]),
      ['activation_count', node.data('activation_count')],
      ['depth', node.data('depth')],
      ['shared_across_chains', node.data('shared_across_chains')],
      ['chain_ids', node.data('chain_ids')],
      ['p_signal_counter', node.data('p_signal_counter')],
      ['g_signal_counter', node.data('g_signal_counter')],
      ['d_signal_counter', node.data('d_signal_counter')],
      ['prepare_for_chunkizing', node.data('prepare_for_chunkizing')],
      ['incoming edges', incoming],
      ['outgoing edges', outgoing],
    ];
    renderDetails(node.data('label') || id, rows, node.data('rawAttributes'));
    if (state.graph?.source === 'native-memory' && /^!replayMotorProgram\b/.test(node.data('raw_command') || '')) {
      const toggle = document.createElement('button');
      const expanded = Boolean(state.nativeProgramOpen?.has(id));
      toggle.textContent = expanded ? 'Collapse program steps' : 'Expand program steps';
      toggle.type = 'button';
      toggle.addEventListener('click', () => {
        state.nativeProgramOpen ??= new Set();
        if (state.nativeProgramOpen.has(id)) state.nativeProgramOpen.delete(id);
        else state.nativeProgramOpen.add(id);
        applyFilters();
        renderSelection(node);
        void runLayout(dom.layoutMode.value, { fit: true });
      });
      dom.selectionPanel.append(toggle);
    }
    if (showCode) {
      renderNodeCodeSection(codeSection);
    }
  }

  function renderEdgeSelection(edge) {
    document.body.classList.remove('node-selection-active');
    renderDetails(`${edge.source().data('label') || edge.source().id()} -> ${edge.target().data('label') || edge.target().id()}`, [
      ['source node', edge.source().id()],
      ['target node', edge.target().id()],
      ['edge type', edge.data('type')],
      ['weight', edge.data('weight')],
      ['chain_ids', edge.data('chain_ids')],
    ], edge.data('rawAttributes'));
  }

  function renderDetails(title, rows, rawAttributes) {
    dom.selectionPanel.textContent = '';
    const heading = document.createElement('p');
    heading.className = 'selection-title';
    heading.textContent = title || 'Selection';
    dom.selectionPanel.append(heading);

    const dl = document.createElement('dl');
    rows.forEach(([key, value]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = key;
      dd.textContent = formatValue(value);
      if (isMonospaceDetailKey(key)) {
        dd.classList.add('mono-value');
      }
      dl.append(dt, dd);
    });

    const details = document.createElement('details');
    const summary = document.createElement('summary');
    const pre = document.createElement('pre');
    summary.textContent = 'All raw attributes';
    pre.textContent = JSON.stringify(rawAttributes || {}, null, 2);
    details.append(summary, pre);
    dl.append(details);
    dom.selectionPanel.append(dl);
  }

  function renderNodeCodeSection(payload) {
    const actionLines = Array.isArray(payload) ? payload : payload.lines;
    const title = Array.isArray(payload) ? 'Code' : payload.title || 'Code';
    const section = document.createElement('section');
    section.className = `node-code-section ${title.toLowerCase()}-section`;
    const heading = document.createElement('h3');
    heading.textContent = title;
    const list = document.createElement('ol');
    list.className = 'action-code-list';

    actionLines.forEach((line, index) => {
      const item = document.createElement('li');
      const hasCodeRefs = hasAlgorithmCodeRefs(line);
      const ordinal = document.createElement('span');
      ordinal.className = 'action-code-index';
      ordinal.textContent = String(index + 1).padStart(2, '0');
      const code = document.createElement('code');
      code.className = 'action-code-line';
      code.textContent = algorithmLineText(line);
      if (hasCodeRefs) {
        item.classList.add('has-code-preview');
        item.tabIndex = 0;
        item.setAttribute('aria-haspopup', 'dialog');
        item.title = 'Hover or focus to inspect supporting source code.';
        item.addEventListener('mouseenter', () => showAlgorithmCodePreview(item, line));
        item.addEventListener('focusin', () => showAlgorithmCodePreview(item, line));
        item.addEventListener('mouseleave', () => hideAlgorithmCodePreview(item));
        item.addEventListener('focusout', (event) => {
          if (!item.contains(event.relatedTarget)) {
            hideAlgorithmCodePreview(item);
          }
        });
      }
      item.append(ordinal, code);
      list.append(item);
    });

    section.append(heading, list);
    dom.selectionPanel.append(section);
  }

  function hasAlgorithmCodeRefs(line) {
    return Boolean(line && typeof line === 'object' && Array.isArray(line.codeRefs) && line.codeRefs.length);
  }

  function algorithmLineText(line) {
    if (line && typeof line === 'object') {
      return stringValue(line.text || line.label || '');
    }
    return stringValue(line);
  }

  async function showAlgorithmCodePreview(item, line) {
    if (!hasAlgorithmCodeRefs(line)) {
      return;
    }
    const preview = ensureAlgorithmPreview(item);
    preview.textContent = '';
    const loading = document.createElement('p');
    loading.className = 'algorithm-preview-status';
    loading.textContent = 'Loading source...';
    preview.append(loading);

    try {
      const snippets = await Promise.all(line.codeRefs.map((_, index) => fetchAlgorithmSnippet(line, index)));
      if (!item.isConnected || !item.matches(':hover, :focus-within')) {
        return;
      }
      renderAlgorithmPreview(preview, snippets);
    } catch (error) {
      preview.textContent = '';
      const failure = document.createElement('p');
      failure.className = 'algorithm-preview-status error';
      failure.textContent = `Code reference unavailable: ${error.message || String(error)}`;
      preview.append(failure);
    }
  }

  function hideAlgorithmCodePreview(item) {
    item.querySelector('.algorithm-code-preview')?.remove();
  }

  function ensureAlgorithmPreview(item) {
    let preview = item.querySelector('.algorithm-code-preview');
    if (preview) {
      return preview;
    }
    preview = document.createElement('div');
    preview.className = 'algorithm-code-preview';
    preview.setAttribute('role', 'dialog');
    preview.setAttribute('aria-label', 'Supporting source code');
    item.append(preview);
    return preview;
  }

  async function fetchAlgorithmSnippet(line, refIndex) {
    const key = `${line.skill}:${line.id}:${refIndex}`;
    if (state.sourceSnippetCache.has(key)) {
      return state.sourceSnippetCache.get(key);
    }
    const params = new URLSearchParams({
      skill: line.skill,
      step: line.id,
      ref: String(refIndex),
    });
    const response = await fetch(`/api/source-snippet?${params.toString()}`, { cache: 'no-store' });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || payload.ok === false) {
      throw new Error(payload.error || `snippet request failed with HTTP ${response.status}`);
    }
    state.sourceSnippetCache.set(key, payload.snippet);
    return payload.snippet;
  }

  function renderAlgorithmPreview(preview, snippets) {
    preview.textContent = '';
    snippets.forEach((snippet) => {
      const block = document.createElement('section');
      block.className = 'algorithm-snippet-block';

      const header = document.createElement('p');
      header.className = 'algorithm-snippet-header';
      header.textContent = `${snippet.label || 'source'} - ${snippet.file}:${snippet.startLine}`;
      block.append(header);

      const code = document.createElement('pre');
      code.className = 'algorithm-snippet-code';
      (snippet.lines || []).forEach((line) => {
        const row = document.createElement('span');
        row.className = 'algorithm-snippet-row';
        const number = document.createElement('span');
        number.className = 'algorithm-snippet-line-number';
        number.textContent = String(line.number).padStart(4, ' ');
        const text = document.createElement('span');
        text.className = 'algorithm-snippet-line-text';
        text.textContent = line.text || ' ';
        row.append(number, text);
        code.append(row);
      });
      if (snippet.truncated) {
        const truncated = document.createElement('span');
        truncated.className = 'algorithm-snippet-row';
        truncated.textContent = '... truncated ...';
        code.append(truncated);
      }
      block.append(code);
      preview.append(block);
    });
  }

  function renderEmptySelection() {
    document.body.classList.remove('node-selection-active');
    showDefaultMode();
    dom.selectionPanel.innerHTML = '<p class="empty-state">Select a node or edge to inspect its attributes.</p>';
  }

  function renderMetadata(graph) {
    renderSnapshotSummary(graph);
    const rows = [
      ['graph label', graph.metadata.label],
      ['summary', graph.metadata.summary],
      ['turn_count', graph.metadata.turn_count],
      ['chain_count', graph.metadata.chain_count],
      ['generated_at', graph.metadata.generated_at],
      ['nodes', graph.nodeCount],
      ['edges', graph.edgeCount],
      ['filename', graph.filename],
      ['path', graph.path],
    ];

    dom.metadataList.textContent = '';
    rows.forEach(([key, value]) => {
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = key;
      dd.textContent = formatValue(value);
      if (key === 'path' || key === 'filename' || key.endsWith('_at')) {
        dd.classList.add('mono-value');
      }
      dom.metadataList.append(dt, dd);
    });
  }

  function renderSnapshotSummary(graph) {
    if (!dom.snapshotSummary) {
      return;
    }
    dom.snapshotSummary.textContent = '';

    const title = document.createElement('div');
    title.className = 'snapshot-title';
    const label = document.createElement('strong');
    label.textContent = graph.metadata.label || 'GraphML graph';
    const filename = document.createElement('span');
    filename.textContent = graph.filename || 'graph.graphml';
    title.append(label, filename);

    const metrics = document.createElement('div');
    metrics.className = 'snapshot-metrics';
    [
      ['Nodes', graph.nodeCount],
      ['Edges', graph.edgeCount],
      ['Chains', graph.metadata.chain_count || '0'],
    ].forEach(([name, value]) => {
      const metric = document.createElement('div');
      metric.className = 'snapshot-metric';
      const metricValue = document.createElement('strong');
      metricValue.textContent = formatValue(value) || '0';
      const metricLabel = document.createElement('span');
      metricLabel.textContent = name;
      metric.append(metricValue, metricLabel);
      metrics.append(metric);
    });

    const meta = document.createElement('div');
    meta.className = 'snapshot-meta';
    [
      ['Turns', graph.metadata.turn_count ? `${graph.metadata.turn_count} turns` : 'unknown'],
      ['Generated', compactTime(graph.metadata.generated_at)],
      ['State', watchStatusText()],
    ].forEach(([name, value]) => {
      const item = document.createElement('div');
      const itemValue = document.createElement('strong');
      itemValue.textContent = value || 'unknown';
      const itemLabel = document.createElement('span');
      itemLabel.textContent = name;
      item.append(itemValue, itemLabel);
      meta.append(item);
    });

    dom.snapshotSummary.append(title, metrics, meta);
  }

  function updateGraphChrome(graph) {
    if (!graph) {
      dom.graphTitle.textContent = 'No graph loaded';
      dom.graphSubtitle.textContent = 'Open a file or load the latest export.';
      updateWatchStatus();
      updateLayoutStatus();
      updateStats();
      return;
    }
    dom.graphTitle.textContent = graph.filename || graph.metadata.label || 'GraphML graph';
    dom.graphSubtitle.textContent = graph.metadata.label || graph.metadata.summary || 'GraphML graph';
    updateWatchStatus();
    updateLayoutStatus();
    updateStats();
  }

  function updateStats() {
    if (!state.cy) {
      dom.graphStats.textContent = '0 nodes / 0 edges';
      return;
    }

    const visibleNodes = state.cy.nodes().filter((node) => isVisibleByFilters(node)).length;
    const visibleEdges = state.cy.edges().filter((edge) => isVisibleByFilters(edge)).length;
    const totalNodes = state.graph?.nodeCount || 0;
    const totalEdges = state.graph?.edgeCount || 0;
    const allVisible = visibleNodes === totalNodes && visibleEdges === totalEdges;
    dom.graphStats.textContent = allVisible
      ? `${totalNodes} nodes / ${totalEdges} edges`
      : `${visibleNodes}/${totalNodes} nodes / ${visibleEdges}/${totalEdges} edges`;
  }

  function isVisibleByFilters(element) {
    if (element.hasClass('filtered-hidden') || element.hasClass('neighborhood-hidden') || element.hasClass('implemented-hidden')) {
      return false;
    }

    if (element.isEdge()) {
      return isVisibleByFilters(element.source()) && isVisibleByFilters(element.target());
    }

    return true;
  }

  function fitGraph(options = {}) {
    if (!state.cy || state.cy.elements().length === 0) {
      return;
    }
    const padding = options.padding ?? 42;
    state.cy.resize();
    const elements = preferredFitElements();
    if (!elements || elements.empty()) {
      return;
    }
    state.cy.fit(elements, padding);
    if (elements.length <= 3 && state.cy.zoom() > 1.35) {
      state.cy.zoom(1.35);
      state.cy.center(elements);
    }
    updateSignalBadges();
    updateLabelVisibility(true);
  }

  function resetView() {
    state.cy.zoom(1);
    state.cy.center();
    clearSelection();
  }

  function preferredFitElements() {
    const visible = visibleGraphElements();
    const selected = state.selectedElement;
    if (!selected || !isVisibleByFilters(selected)) {
      return visible;
    }

    if (dom.neighborhoodOnlyInput.checked) {
      return visible.nonempty() ? visible : selected;
    }

    const focusSet = selected.isNode()
      ? selected.closedNeighborhood().union(instructionChainFocusElements(selected)).union(repairCircuitFocusElements(selected))
      : selected.connectedNodes().union(selected);
    const visibleFocus = focusSet.filter((element) => isVisibleByFilters(element));
    if (visibleFocus.nonempty()) {
      return visibleFocus;
    }

    const chainSet = selectedChainElements(selected).filter((element) => isVisibleByFilters(element));
    return chainSet.nonempty() ? chainSet : visible;
  }

  function visibleGraphElements() {
    return state.cy.elements().filter((element) => isVisibleByFilters(element));
  }

  function selectedChainElements(element) {
    const chainIds = new Set(element.isEdge?.() ? signalEdgeChainIds(element) : chainIdsForElement(element));
    if (!chainIds.size) {
      return state.cy.collection();
    }
    return state.cy.elements().filter((candidate) => {
      const candidateIds = candidate.isEdge?.() ? signalEdgeChainIds(candidate) : chainIdsForElement(candidate);
      return candidateIds.some((chainId) => chainIds.has(chainId));
    });
  }

  function scheduleLabelVisibilityUpdate(force = false) {
    if (!state.cy || state.labelUpdateFrame) {
      return;
    }
    state.labelUpdateFrame = requestAnimationFrame(() => {
      state.labelUpdateFrame = 0;
      updateLabelVisibility(force);
    });
  }

  function updateLabelVisibility(force = false) {
    if (!state.cy) {
      return;
    }
    const zoom = state.cy.zoom();
    const mode = zoom < LABEL_ZOOM.far
      ? 'far'
      : zoom < LABEL_ZOOM.medium
        ? 'medium'
        : 'close';
    if (!force && mode === state.labelVisibilityMode) {
      return;
    }
    state.labelVisibilityMode = mode;
    state.cy.batch(() => {
      state.cy.nodes().forEach((node) => {
        const nextLabel = shouldShowNodeLabel(node, mode)
          ? node.data('displayLabel')
          : '';
        if (node.data('visibleLabel') !== nextLabel) {
          node.data('visibleLabel', nextLabel);
        }
      });
    });
  }

  function shouldShowNodeLabel(node, mode) {
    if (!node || node.empty?.() || !isVisibleByFilters(node)) {
      return false;
    }
    if (
      node.selected() ||
      node.hasClass('focus') ||
      node.hasClass('hovered') ||
      node.hasClass('search-match') ||
      node.hasClass('log-active') ||
      node.hasClass('log-substep')
    ) {
      return true;
    }
    if (mode === 'close') {
      return true;
    }
    const activation = toNumber(node.data('activation_count'), 0);
    const shared = toNumber(node.data('shared_across_chains'), 0);
    const important = isInstructionLikeNode(node) || shared > 1 || activation >= 3;
    if (mode === 'medium') {
      return important || node.hasClass('neighbor');
    }
    return isInstructionLikeNode(node) || shared > 2 || activation >= 6;
  }

  function fillSelect(select, allLabel, values) {
    const previous = select.value;
    select.textContent = '';
    const all = document.createElement('option');
    all.value = '';
    all.textContent = allLabel;
    select.append(all);

    values.forEach((value) => {
      const option = document.createElement('option');
      option.value = value;
      option.textContent = value;
      select.append(option);
    });

    if (values.includes(previous)) {
      select.value = previous;
    }
  }

  function setServerState(kind, text) {
    dom.serverState.className = `status-pill ${kind === 'error' ? 'error' : 'ready'}`;
    dom.serverState.textContent = text;
    updateWatchStatus();
    if (state.graph) {
      renderSnapshotSummary(state.graph);
    }
  }

  function updateWatchStatus() {
    if (!dom.graphWatchStatus) {
      return;
    }
    const text = watchStatusText();
    dom.graphWatchStatus.classList.toggle('ready', text === 'Watching');
    dom.graphWatchStatus.classList.toggle('idle', text !== 'Watching');
    const dot = dom.graphWatchStatus.querySelector('.watch-dot');
    dom.graphWatchStatus.textContent = '';
    if (dot) {
      dom.graphWatchStatus.append(dot);
    }
    dom.graphWatchStatus.append(document.createTextNode(text));
  }

  function watchStatusText() {
    if (state.graph?.source === 'native-memory') return `Memory ${state.graph.revision.slice(0, 8)}`;
    if (state.serverStatus?.watching) {
      return 'Watching';
    }
    if (state.graph?.source === 'manual') {
      return 'Manual file';
    }
    return state.serverStatus ? 'Ready' : 'Idle';
  }

  function updateLayoutStatus() {
    if (dom.graphLayoutStatus) {
      dom.graphLayoutStatus.textContent = LAYOUT_LABELS[dom.layoutMode.value] || dom.layoutMode.value || 'Layout';
    }
  }

  function compactTime(value) {
    const text = stringValue(value).trim();
    if (!text) {
      return 'unknown';
    }
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) {
      return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }
    const timeMatch = text.match(/\b\d{1,2}:\d{2}(?::\d{2})?\b/);
    return timeMatch?.[0] || text;
  }

  function isMonospaceDetailKey(key) {
    return /(^|_|\s)(id|path|command|chain|key|raw|template|executable)(_|$|\s)/i.test(stringValue(key));
  }

  function setStatus(message) {
    dom.loadStatus.textContent = message;
  }

  async function readError(response) {
    try {
      const payload = await response.json();
      return payload.error || response.statusText;
    } catch {
      return response.statusText;
    }
  }

  function findFirst(root, localName) {
    return findAll(root, localName)[0] || null;
  }

  function findAll(root, localName) {
    return Array.from(root.getElementsByTagName('*')).filter((element) => element.localName === localName);
  }

  function childElements(element, localName) {
    return Array.from(element.children).filter((child) => child.localName === localName);
  }

  function coerceValue(value, type = 'string') {
    if (type === 'int' || type === 'long') {
      const parsed = Number.parseInt(value, 10);
      return Number.isFinite(parsed) ? parsed : value;
    }

    if (type === 'float' || type === 'double') {
      const parsed = Number.parseFloat(value);
      return Number.isFinite(parsed) ? parsed : value;
    }

    return value;
  }

  function toNumber(value, fallback) {
    if (value === null || value === undefined || value === '') {
      return fallback;
    }
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  function stringValue(value) {
    return value === null || value === undefined ? '' : String(value);
  }

  function parseBoolean(value) {
    const text = stringValue(value).trim().toLowerCase();
    return text === 'true' || text === '1' || text === 'yes';
  }

  function firstListValue(value) {
    return stringValue(value).split('|').find(Boolean) || '';
  }

  function splitList(value) {
    return stringValue(value)
      .split(/[|,]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  function parseJsonValue(value, fallback = null) {
    const text = stringValue(value).trim();
    if (!text) {
      return fallback;
    }
    try {
      return JSON.parse(text);
    } catch {
      return fallback;
    }
  }

  function arrayValue(value, fallback = []) {
    if (Array.isArray(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim()) {
      return value.split(/[,\s|]+/).map(item => item.trim()).filter(Boolean);
    }
    return fallback;
  }

  function splitAlgorithmText(value) {
    return stringValue(value)
      .split(/\n+|(?<=\.)\s+/)
      .map(line => line.replace(/\.$/, '').trim())
      .filter(Boolean);
  }

  function documentedAlgorithmLine(skill, id, text) {
    const step = state.internalSkillDocs.get(skill)?.steps?.find(candidate => candidate.id === id);
    return {
      text,
      id,
      skill,
      codeRefs: step?.codeRefs || [],
    };
  }

  function normalizeInternalSkillKey(skill) {
    return stringValue(skill)
      .replace(/&quot;/g, '"')
      .replace(/\\"/g, '"')
      .trim();
  }

  function internalSkillDocForSkill(skill) {
    const normalized = normalizeInternalSkillKey(skill);
    return state.internalSkillDocs.get(normalized) || state.internalSkillDocs.get(skill) || null;
  }

  function pinFinderAlgorithmLines(node) {
    const finder = parseJsonValue(node.data('pin_finder'), {});
    const kind = stringValue(finder.kind || finder.name || finder.type || 'pin_finder.execute').trim();
    const blockNames = arrayValue(finder.block_names || finder.blockNames || finder.log_blocks || finder.logBlocks || finder.block_name || finder.blockName || finder.blocks, ['target block']);
    const searchRange = finder.search_range || finder.searchRange || 32;
    const output = stringValue(node.data('pin_output')).trim() || 'last_pin';

    if ([
      'tree.vertical_log_stack_second_from_bottom',
      'tree.vertical_log_stack_pin',
      'block.vertical_stack_second_from_bottom',
      'vertical_log_stack_second_from_bottom',
    ].includes(kind)) {
      const skill = 'pin_finder.tree.vertical_log_stack_second_from_bottom';
      const minHeight = finder.min_stack_height || finder.minStackHeight || 3;
      const idealHeight = finder.ideal_stack_height || finder.idealStackHeight || 4;
      const pinYOffset = finder.pin_y_offset || finder.pinYOffset || 1;
      return [
        documentedAlgorithmLine(skill, 'kind', `pin_finder kind: ${kind}`),
        documentedAlgorithmLine(skill, 'search', `Search for ${blockNames.join(', ')} within ${searchRange} blocks.`),
        documentedAlgorithmLine(skill, 'group-stack', 'Group matching logs by x/z and measure consecutive vertical y+1 stacks.'),
        documentedAlgorithmLine(skill, 'prefer-stack', `Prefer stacks with at least ${idealHeight} logs; require at least ${minHeight}.`),
        documentedAlgorithmLine(skill, 'choose-pin', 'Choose the best stack by ideal height, taller height, then nearest pin.'),
        documentedAlgorithmLine(skill, 'store-pin', `Store the coordinate bottom+${pinYOffset}Y as ${output}.`),
      ];
    }

    if (['block.nearest', 'nearest_block', 'block_nearest'].includes(kind)) {
      return [
        `pin_finder kind: ${kind}`,
        `Search for ${blockNames.join(', ')} within ${searchRange} blocks.`,
        'Sort matching blocks by distance from Andy.',
        `Store the nearest coordinate as ${output}.`,
      ];
    }

    if ([
      'tree.lowest_log_in_leaf_cluster',
      'tree.lowest_log_near_leaf_cluster',
      'lowest_log_in_leaf_cluster',
    ].includes(kind)) {
      return [
        `pin_finder kind: ${kind}`,
        `Search nearby logs within ${searchRange} blocks.`,
        'Score candidate logs by nearby leaf count.',
        'Descend each selected log column to the lowest connected log.',
        `Store the best lowest log as ${output}.`,
      ];
    }

    const natural = splitAlgorithmText(node.data('natural_language_algorithm'));
    return [
      `pin_finder kind: ${kind}`,
      ...natural,
      `Store result as ${output}.`,
    ].filter(Boolean);
  }

  function internalSkillAlgorithmLines(node, skill) {
    const doc = internalSkillDocForSkill(skill);
    const documentedSkill = doc?.skill || normalizeInternalSkillKey(skill);
    const primaryStep = doc?.steps?.find(step => (step.codeRefs || []).some(ref => ref.symbol?.startsWith('execute'))) || doc?.steps?.[0] || null;
    const referenceLine = (text) => ({
      text,
      id: primaryStep?.id,
      skill: documentedSkill,
      codeRefs: primaryStep?.codeRefs || [],
    });
    const commandLines = commandLinesForNode(node).map(command => referenceLine(`Command: ${command}`));
    const mapped = doc?.steps?.length
      ? doc.steps.map(step => ({
          text: step.text,
          id: step.id,
          skill: documentedSkill,
          codeRefs: step.codeRefs || [],
        }))
      : splitAlgorithmText(node.data('detail')).map(text => ({ text }));
    const natural = splitAlgorithmText(node.data('natural_language_algorithm')).map(text => ({ text }));
    return [
      referenceLine(`internal skill: ${normalizeInternalSkillKey(skill)}`),
      ...commandLines,
      ...natural,
      ...mapped,
    ].filter(Boolean);
  }

  function firstSkillCommand(node) {
    const skills = parseJsonValue(node.data('skills'), []);
    if (!Array.isArray(skills)) {
      return '';
    }
    return stringValue(skills.find(skill => skill?.command)?.command).trim();
  }

  function actionLinesForNode(node) {
    const explicitActionLines = splitActionText(node.data('action_lines'));
    if (explicitActionLines.length) {
      return explicitActionLines;
    }

    const fields = [
      node.data('raw_command'),
      node.data('executable_commands'),
      node.data('detail'),
    ];
    const seen = new Set();
    const lines = [];
    fields.flatMap(splitActionText).forEach((line) => {
      const normalized = line.trim();
      if (!normalized || seen.has(normalized)) {
        return;
      }
      seen.add(normalized);
      lines.push(normalized);
    });
      return lines;
  }

  function codeSectionForNode(node) {
    const algorithmLines = algorithmLinesForNode(node);
    if (algorithmLines.length) {
      return {
        title: 'Algorithm',
        lines: algorithmLines,
      };
    }

    return {
      title: commandLinesForNode(node).length && !splitActionText(node.data('action_lines')).length
        ? 'Command' : 'Code',
      lines: codeLinesForNode(node),
    };
  }

  function algorithmLinesForNode(node) {
    const type = stringValue(node.data('type')).trim().toLowerCase();
    const pinFinder = stringValue(node.data('pin_finder')).trim();
    if (pinFinder || ['pin_finder', 'pin-finder', 'pin finder'].includes(type)) {
      return pinFinderAlgorithmLines(node);
    }

    const internalSkill = stringValue(node.data('internal_skill')).trim();
    if (internalSkill) {
      return internalSkillAlgorithmLines(node, internalSkill);
    }

    const hasDisplayedCode = Boolean(
      stringValue(node.data('raw_command')).trim() ||
      stringValue(node.data('executable_commands')).trim() ||
      splitActionText(node.data('action_lines')).length
    );
    const skillCommand = !hasDisplayedCode ? firstSkillCommand(node) : '';
    if (skillCommand) {
      return internalSkillAlgorithmLines(node, skillCommand);
    }

    const natural = splitAlgorithmText(node.data('natural_language_algorithm'));
    if (natural.length) {
      return natural.map(text => ({ text }));
    }

    return [];
  }

  function codeLinesForNode(node) {
    const explicitActionLines = splitActionText(node.data('action_lines'));
    if (explicitActionLines.length) {
      return explicitActionLines;
    }

    const commandLines = commandLinesForNode(node);
    if (commandLines.length) {
      return commandLines;
    }

    return actionLinesForNode(node);
  }

  function commandLinesForNode(node) {
    const seen = new Set();
    return [node.data('raw_command'), node.data('executable_commands')]
      .flatMap(value => stringValue(value).split('|'))
      .map(line => line.trim())
      .filter((line) => {
        if (!line || seen.has(line)) {
          return false;
        }
        seen.add(line);
        return true;
      });
  }

  function splitActionText(value) {
    const text = stringValue(value).trim();
    if (!text) {
      return [];
    }

    const parsed = parseJsonActionLines(text);
    if (parsed.length) {
      return parsed;
    }

    const candidates = text
      .split(/\r?\n|\s+\|\s+/)
      .map((part) => part.trim())
      .map((part) => {
        const actionIndex = part.indexOf('ACTION ');
        return actionIndex >= 0 ? part.slice(actionIndex) : part;
      })
      .filter((part) => part.startsWith('ACTION '));

    if (candidates.length) {
      return candidates;
    }

    const actionIndex = text.indexOf('ACTION ');
    return actionIndex >= 0 ? [text.slice(actionIndex)] : [];
  }

  function parseJsonActionLines(text) {
    if (!text.startsWith('[')) {
      return [];
    }
    try {
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        return [];
      }
      return parsed
        .map((line) => stringValue(line).trim())
        .filter((line) => line.startsWith('ACTION '));
    } catch {
      return [];
    }
  }

  function detailWithoutActionEvidence(value) {
    const text = stringValue(value).trim();
    if (!text) {
      return '';
    }
    const evidenceIndex = text.search(/\bEvidence:\s*ACTION\s/);
    if (evidenceIndex < 0) {
      return text;
    }
    return text.slice(0, evidenceIndex).trim();
  }

  function shortNodeId(id) {
    return String(id).split(':').filter(Boolean).pop() || String(id);
  }

  function abbreviate(value, maxLength) {
    const text = stringValue(value).replace(/\s+/g, ' ').trim();
    if (text.length <= maxLength) {
      return text;
    }
    const sliceLength = Math.max(0, maxLength - 3);
    const clipped = text.slice(0, sliceLength).replace(/\s+\S*$/, '').trim();
    return `${clipped || text.slice(0, sliceLength).trim()}...`;
  }

  function sentenceCaseNodeLabel(value) {
    const text = stringValue(value).replace(/\s+/g, ' ').trim();
    if (!text) {
      return text;
    }
    return `${text.charAt(0).toUpperCase()}${text.slice(1)}`;
  }

  function displayNodeLabelSource(value) {
    return sentenceCaseNodeLabel(simplifyPortalActionLineLabel(value));
  }

  function simplifyPortalActionLineLabel(value) {
    const text = stringValue(value).replace(/\s+/g, ' ').trim();
    const match = text.match(/^portal\s+(?:condition|action)\s+0*(\d+)(?:\s+(.+))?$/i);
    if (!match) {
      return text;
    }
    const ordinal = String(Number.parseInt(match[1], 10));
    return [ordinal, match[2]].filter(Boolean).join(' ');
  }

  function visualNodeSize(score, type = '', category = '') {
    const emphasis = isInstructionType(type, category) ? 1.8 : 0;
    const size = NODE_VISUALS.normalBase + Math.log2(Math.max(score, 1) + 1) * 1.35 + emphasis;
    return clamp(size, NODE_VISUALS.normalMin, NODE_VISUALS.importantMax);
  }

  function visualEdgeWidth(weight) {
    return clamp(0.95 + Math.sqrt(Math.max(weight, 0)) * 0.46, 1.1, 3.2);
  }

  function visualFocusEdgeWidth(edgeWidth) {
    return Math.min(edgeWidth + 2.2, 5.8);
  }

  function isInstructionType(type = '', category = '') {
    return stringValue(type).toLowerCase() === 'instruction' || stringValue(category).toLowerCase() === 'instruction';
  }

  function formatValue(value) {
    if (value === null || value === undefined || value === '') {
      return '';
    }
    return String(value);
  }

  function escapeXmlText(value) {
    return stringValue(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function escapeHtml(value) {
    return escapeXmlText(value)
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function escapeXmlAttribute(value) {
    return escapeXmlText(value)
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function uniqueSorted(values) {
    return Array.from(new Set(values)).sort((a, b) => {
      if (typeof a === 'number' && typeof b === 'number') {
        return a - b;
      }
      return String(a).localeCompare(String(b));
    });
  }

  function uniqueElements(elements) {
    const seen = new Set();
    const unique = [];
    elements.filter(Boolean).forEach((element) => {
      const id = typeof element.id === 'function' ? element.id() : element.id;
      if (!id || seen.has(id)) {
        return;
      }
      seen.add(id);
      unique.push(element);
    });
    return unique;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function cssClassSafe(value) {
    return String(value || 'unknown').toLowerCase().replace(/[^a-z0-9_-]+/g, '-');
  }

  function wait(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  window.graphViz = {
    get cy() {
      return state.cy;
    },
    get graph() {
      return state.graph;
    },
    loadLatestGraphML,
    parseGraphML,
  };
})();
