(() => {
  const EDGE_COLORS = {
    success: '#9ed0ff',
    failure: '#ff4f5e',
    'instruction-reference': '#ffbe55',
    unknown: '#aeb8c2',
  };

  const CATEGORY_ACCENTS = {
    craft: '#81c784',
    collect: '#4fc3f7',
    search: '#ffd166',
    verifier: '#b388ff',
    movement: '#64d8cb',
    spatial_analysis: '#f48fb1',
    failure: '#ff4f5e',
    instruction: '#e7edf6',
  };

  const SIGNAL_COLORS = {
    p: '#dff4ff',
    g: '#74f0bd',
    d: '#d8a4ff',
  };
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
    undoStack: [],
    ignoreServerReloadUntil: 0,
    signalRun: {
      id: 0,
      running: false,
      counters: new Map(),
      badges: new Map(),
      timers: [],
      conclusion: null,
    },
  };

  const dom = {
    cy: document.getElementById('cy'),
    serverState: document.getElementById('serverState'),
    fileInput: document.getElementById('fileInput'),
    refreshLatestBtn: document.getElementById('refreshLatestBtn'),
    watchDirInput: document.getElementById('watchDirInput'),
    setWatchDirBtn: document.getElementById('setWatchDirBtn'),
    loadStatus: document.getElementById('loadStatus'),
    layoutMode: document.getElementById('layoutMode'),
    fitBtn: document.getElementById('fitBtn'),
    relayoutBtn: document.getElementById('relayoutBtn'),
    resetViewBtn: document.getElementById('resetViewBtn'),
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
    showReferenceInput: document.getElementById('showReferenceInput'),
    typeFilter: document.getElementById('typeFilter'),
    categoryFilter: document.getElementById('categoryFilter'),
    minDepthInput: document.getElementById('minDepthInput'),
    maxDepthInput: document.getElementById('maxDepthInput'),
    graphTitle: document.getElementById('graphTitle'),
    graphSubtitle: document.getElementById('graphSubtitle'),
    graphStats: document.getElementById('graphStats'),
    signalLayer: document.getElementById('signalLayer'),
    metadataList: document.getElementById('metadataList'),
    selectionPanel: document.getElementById('selectionPanel'),
    signalSummaryPanel: document.getElementById('signalSummaryPanel'),
  };

  document.addEventListener('DOMContentLoaded', init);

  async function init() {
    registerLayouts();
    initCytoscape();
    bindEvents();
    await loadServerStatus();
    connectEvents();

    if (state.serverStatus?.latest) {
      await loadLatestGraphML();
    }
  }

  function registerLayouts() {
    if (window.cytoscapeFcose && window.cytoscape) {
      window.cytoscape.use(window.cytoscapeFcose);
    }
  }

  function initCytoscape() {
    state.cy = cytoscape({
      container: dom.cy,
      minZoom: 0.05,
      maxZoom: 3,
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
            label: 'data(displayLabel)',
            color: '#dce8f4',
            'font-size': 10,
            'font-weight': 600,
            'text-valign': 'bottom',
            'text-halign': 'center',
            'text-margin-y': 5,
            'text-wrap': 'wrap',
            'text-max-width': 104,
            'text-outline-width': 2,
            'text-outline-color': '#111315',
            'overlay-padding': 4,
            'overlay-opacity': 0,
            'z-index': 5,
          },
        },
        {
          selector: 'node[type = "instruction"]',
          style: {
            shape: 'round-rectangle',
            'border-color': '#eef3f8',
            'border-width': 2,
          },
        },
        {
          selector: 'node[type = "failure"]',
          style: {
            'border-color': '#ff4f5e',
            'border-width': 3,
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
            opacity: 0.74,
            'line-cap': 'round',
            'overlay-opacity': 0,
            'z-index': 3,
          },
        },
        {
          selector: 'edge[edgeType = "instruction-reference"]',
          style: {
            'line-style': 'dashed',
            opacity: 0.92,
          },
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
            'border-width': 4,
            'z-index': 30,
          },
        },
        {
          selector: 'node.neighbor',
          style: {
            'border-color': '#8fd8ff',
            'border-width': 3,
            opacity: 1,
            'z-index': 22,
          },
        },
        {
          selector: 'node.focus',
          style: {
            'border-color': '#ffe082',
            'border-width': 5,
            opacity: 1,
            'z-index': 40,
          },
        },
        {
          selector: 'edge.connected',
          style: {
            width: 'data(focusWidth)',
            opacity: 1,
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
          selector: 'node.chunk-ready-node',
          style: {
            'border-color': '#fff4a8',
            'border-width': 5,
            'shadow-blur': 28,
            'shadow-color': '#fff0a0',
            'shadow-opacity': 0.82,
            'z-index': 46,
          },
        },
        {
          selector: 'node.prepare-node',
          style: {
            'border-color': '#d8a4ff',
            'border-width': 5,
            'shadow-blur': 24,
            'shadow-color': '#d8a4ff',
            'shadow-opacity': 0.68,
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
            'shadow-blur': 16,
            'shadow-color': SIGNAL_COLORS.g,
            'shadow-opacity': 0.52,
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
            'shadow-blur': 20,
            'shadow-color': '#fff0a0',
            'shadow-opacity': 0.72,
            'z-index': 44,
          },
        },
        {
          selector: 'node.duplicate-node',
          style: {
            'border-color': '#5de0a3',
            'border-width': 4,
            'background-color': '#249d76',
            'shadow-blur': 22,
            'shadow-color': '#5de0a3',
            'shadow-opacity': 0.66,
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
            'shadow-blur': 30,
            'shadow-color': '#d8a4ff',
            'shadow-opacity': 0.82,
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
            'shadow-blur': 24,
            'shadow-color': '#ffbe55',
            'shadow-opacity': 0.72,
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
            'shadow-blur': 26,
            'shadow-color': '#fff4a8',
            'shadow-opacity': 0.7,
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
            opacity: 0.13,
            'text-opacity': 0.03,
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
    dom.refreshLatestBtn.addEventListener('click', () => loadLatestGraphML());
    dom.setWatchDirBtn.addEventListener('click', setWatchDirectory);
    dom.fitBtn.addEventListener('click', () => fitGraph());
    dom.relayoutBtn.addEventListener('click', () => runLayout(dom.layoutMode.value, { fit: true }));
    dom.resetViewBtn.addEventListener('click', resetView);
    dom.layoutMode.addEventListener('change', () => runLayout(dom.layoutMode.value, { fit: true }));
    dom.neighborhoodOnlyInput.addEventListener('change', () => {
      applyNeighborhoodVisibility();
      updateStats();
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
    dom.sleepStateBtn.addEventListener('click', () => runSignalState('sleep'));
    dom.remStateBtn.addEventListener('click', () => runSignalState('rem'));
    dom.clearSignalsBtn.addEventListener('click', () => clearSignalVisuals({ resetSummary: true }));
    dom.implementSignalsBtn.addEventListener('click', () => implementSignalResult());
    dom.undoGraphBtn.addEventListener('click', () => undoGraphImplementation());
    document.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        undoGraphImplementation();
      }
    });

    [
      dom.showSuccessInput,
      dom.showFailureInput,
      dom.showReferenceInput,
      dom.typeFilter,
      dom.categoryFilter,
      dom.minDepthInput,
      dom.maxDepthInput,
    ].forEach((control) => {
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
      if (!state.selectedElement) {
        focusElement(event.target);
      }
    });

    state.cy.on('mouseout', 'node, edge', () => {
      state.hoveredElement = null;
      if (!state.selectedElement) {
        clearFocus();
      }
    });

    state.cy.on('tap', 'node, edge', (event) => {
      state.selectedElement = event.target;
      state.cy.elements().unselect();
      event.target.select();
      focusElement(event.target);
      renderSelection(event.target);
      applyNeighborhoodVisibility();
      updateStats();
    });

    state.cy.on('tap', (event) => {
      if (event.target !== state.cy) {
        return;
      }
      clearSelection();
    });

    state.cy.on('render pan zoom resize position', updateSignalBadges);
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

  function connectEvents() {
    if (!window.EventSource) {
      return;
    }

    state.eventSource = new EventSource('/api/events');
    state.eventSource.addEventListener('graphml-updated', async (event) => {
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

  async function loadLatestGraphML(options = {}) {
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
    state.graph = graph;
    state.lastLoadSource = sourceInfo.source;
    state.currentGraphMLText = text;
    state.currentSourceInfo = { ...sourceInfo };
    if (!options.preserveUndo) {
      state.undoStack = [];
    }
    state.selectedElement = null;
    clearSignalVisuals({ resetSummary: true });

    state.cy.batch(() => {
      state.cy.elements().remove();
      state.cy.add([...graph.nodes, ...graph.edges]);
    });

    configureFilters(graph);
    renderMetadata(graph);
    renderEmptySelection();
    updateGraphChrome(graph);
    applyFilters();
    applySearch(dom.searchInput.value, false);
    await runLayout(dom.layoutMode.value || 'depth', { fit: true });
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
      classes: node.categoryClass ? [node.categoryClass] : [],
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
    const values = data.values;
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
    const nodeScore = Math.max(activationCount, sharedAcrossChains, 1);
    const nodeSize = clamp(18 + Math.log2(nodeScore + 1) * 7, 20, 44);
    const accent = CATEGORY_ACCENTS[category] || CATEGORY_ACCENTS[type] || '#5db7ff';
    const isFailure = type === 'failure' || category === 'failure';

    return {
      id,
      label,
      displayLabel: abbreviate(label, 34),
      shortId: shortNodeId(id),
      type,
      category,
      detail: stringValue(values.detail),
      raw_command: stringValue(values.raw_command),
      executable: stringValue(values.executable),
      executable_commands: stringValue(values.executable_commands),
      activation_count: activationCount,
      depth: depthValue ?? '',
      depthValue,
      shared_across_chains: sharedAcrossChains,
      chain_ids: stringValue(values.chain_ids),
      p_signal_counter: pSignalCounter,
      g_signal_counter: gSignalCounter,
      d_signal_counter: dSignalCounter,
      prepare_for_chunkizing: prepareForChunkizing ? 'true' : '',
      primaryChain: firstListValue(values.chain_ids),
      nodeSize,
      nodeColor: isFailure ? '#1f67d8' : '#1f7aff',
      borderColor: accent,
      borderWidth: isFailure || type === 'instruction' ? 2.8 : 1.5,
      categoryClass: `category-${cssClassSafe(category || type)}`,
      rawAttributes: {
        id,
        ...data.rawByName,
      },
    };
  }

  function parseEdge(edgeEl, keyMap, index) {
    const data = readData(edgeEl, keyMap);
    const values = data.values;
    const source = edgeEl.getAttribute('source') || '';
    const target = edgeEl.getAttribute('target') || '';
    const type = String(values.type || 'unknown').trim() || 'unknown';
    const weight = toNumber(values.weight, 1);
    const edgeWidth = clamp(1.45 + Math.sqrt(Math.max(weight, 0)) * 0.72, 1.5, 5.5);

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
      focusWidth: Math.min(edgeWidth + 2.25, 8),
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

    clearFocus();
    const start = performance.now();

    if (mode === 'depth' || mode === 'chain') {
      applyPresetPositions(mode);
      await runCytoscapeLayout({
        name: 'preset',
        fit: options.fit ?? false,
        padding: 70,
        animate: false,
      });
    } else if (mode === 'breadthfirst') {
      const roots = state.cy.nodes().filter((node) => node.indegree(false) === 0 || toNumber(node.data('depthValue'), 1) === 0);
      await runCytoscapeLayout({
        name: 'breadthfirst',
        directed: true,
        roots,
        spacingFactor: 1.28,
        nodeDimensionsIncludeLabels: true,
        circle: false,
        fit: options.fit ?? false,
        padding: 70,
        animate: false,
      });
    } else {
      const hasFcose = Boolean(window.cytoscapeFcose);
      await runCytoscapeLayout(hasFcose ? {
        name: 'fcose',
        quality: 'proof',
        randomize: false,
        animate: false,
        fit: options.fit ?? false,
        padding: 70,
        nodeRepulsion: 14500,
        idealEdgeLength: 130,
        edgeElasticity: 0.38,
        nestingFactor: 0.82,
        gravity: 0.32,
        nodeSeparation: 92,
        numIter: 2500,
        tile: true,
        nodeDimensionsIncludeLabels: true,
      } : {
        name: 'cose',
        animate: false,
        fit: options.fit ?? false,
        padding: 70,
        nodeRepulsion: 9000,
        idealEdgeLength: 120,
        nodeOverlap: 24,
        numIter: 1800,
      });
    }

    if (state.selectedElement) {
      focusElement(state.selectedElement);
    }

    applyNeighborhoodVisibility();
    updateStats();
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
    const xGap = 150;
    const yGap = mode === 'chain' ? 160 : 92;

    if (mode === 'chain') {
      const chainDepthCounts = new Map();
      nodeData
        .sort((a, b) => a.depth - b.depth || a.chain.localeCompare(b.chain) || a.label.localeCompare(b.label))
        .forEach((item) => {
          const key = `${item.chain}:${item.depth}`;
          const ordinal = chainDepthCounts.get(key) || 0;
          chainDepthCounts.set(key, ordinal + 1);
          const row = chainIndex.get(item.chain) || 0;
          const x = (depthIndex.get(item.depth) || 0) * xGap;
          const y = row * yGap + ordinal * 38;
          item.node.position({ x, y });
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

  function applyFilters() {
    if (!state.graph) {
      return;
    }

    const filters = {
      success: dom.showSuccessInput.checked,
      failure: dom.showFailureInput.checked,
      reference: dom.showReferenceInput.checked,
      type: dom.typeFilter.value,
      category: dom.categoryFilter.value,
      minDepth: dom.minDepthInput.value === '' ? null : Number(dom.minDepthInput.value),
      maxDepth: dom.maxDepthInput.value === '' ? null : Number(dom.maxDepthInput.value),
    };
    state.filterSignature = getFilterSignature();

    state.cy.nodes().forEach((node) => {
      const depth = toNumber(node.data('depthValue'), null);
      const hidden = Boolean(
        (!filters.failure && isFailureSubgraphNode(node)) ||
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
      const typeHidden = (
        (edgeType === 'success' && !filters.success) ||
        (edgeType === 'failure' && !filters.failure) ||
        (edgeType === 'instruction-reference' && !filters.reference)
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
  }

  function isFailureSubgraphNode(node) {
    const type = stringValue(node.data('type')).toLowerCase();
    const category = stringValue(node.data('category')).toLowerCase();
    const label = stringValue(node.data('label')).toLowerCase();
    return type === 'failure' || category === 'failure' || label === 'failure';
  }

  function getFilterSignature() {
    return JSON.stringify({
      success: dom.showSuccessInput.checked,
      failure: dom.showFailureInput.checked,
      reference: dom.showReferenceInput.checked,
      type: dom.typeFilter.value,
      category: dom.categoryFilter.value,
      minDepth: dom.minDepthInput.value,
      maxDepth: dom.maxDepthInput.value,
    });
  }

  async function runSignalState(mode) {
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
      dom.signalStatus.textContent = `${analysis.modeLabel} complete: ${analysis.signalNodePasses} animated node passes, ${analysis.duplicateGroups.length} duplicate groups, ${analysis.dCandidates.length} D proposals.`;
    }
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
    return isVisibleByFilters(node) && !isFailureSubgraphNode(node);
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
    });

    updateSignalEditButtons();
  }

  function clearSignalResultHighlights(options = {}) {
    state.cy?.elements().removeClass('chunk-ready-node chunk-ready-edge duplicate-node prepare-node g-trace-edge');
    if (options.clearConclusion !== false) {
      state.signalRun.conclusion = null;
    }
    updateSignalEditButtons();
  }

  function setSignalButtonsDisabled(disabled) {
    dom.sleepStateBtn.disabled = disabled;
    dom.remStateBtn.disabled = disabled;
    dom.clearSignalsBtn.disabled = false;
    updateSignalEditButtons();
  }

  function updateSignalEditButtons() {
    const analysis = state.signalRun.conclusion;
    const canImplement = Boolean(
      !state.signalRun.running &&
      analysis &&
      (analysis.dCandidates.length > 0 || analysis.duplicateGroups.length > 0) &&
      canSaveActiveGraph()
    );
    dom.implementSignalsBtn.disabled = !canImplement;
    dom.undoGraphBtn.disabled = state.signalRun.running || state.undoStack.length === 0;
  }

  function canSaveActiveGraph() {
    return Boolean(state.graph && state.graph.source !== 'manual' && state.graph.path);
  }

  async function implementSignalResult() {
    const analysis = state.signalRun.conclusion;
    if (!analysis || (!analysis.dCandidates.length && !analysis.duplicateGroups.length)) {
      dom.signalStatus.textContent = 'Run Sleep State or REM first; there are no duplicate merges or D proposals to implement yet.';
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
        : applyDuplicateMergeImplementation(analysis);
      if (!implementation.createdChunks && !implementation.mergedDuplicates) {
        throw new Error('No non-overlapping signal proposal could be applied.');
      }

      const summaryNote = implementation.createdChunks
        ? `Visualizer implemented ${implementation.appliedProposals} REM D chunk proposal(s).`
        : `Visualizer merged ${implementation.mergedDuplicates} duplicate command node(s) from Sleep.`;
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
      const implementedCount = implementation.appliedProposals || implementation.mergedDuplicates;
      const implementedLabel = implementation.appliedProposals ? 'D proposal' : 'duplicate node merge';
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

  function applyDuplicateMergeImplementation(analysis) {
    let mergedDuplicates = 0;
    let redirectedEdges = 0;
    let skippedGroups = 0;

    state.cy.batch(() => {
      analysis.duplicateGroups.forEach((group) => {
        const nodes = uniqueElements(group.nodes).filter((node) => node && !node.removed() && !node.hasClass('implemented-hidden'));
        const representative = nodes.includes(group.representative) ? group.representative : chooseDuplicateRepresentative(nodes);
        if (!representative || nodes.length < 2) {
          skippedGroups += 1;
          return;
        }
        const duplicateNodes = nodes.filter((node) => node.id() !== representative.id());
        mergeNodeSignalData(representative, duplicateNodes);
        duplicateNodes.forEach((node) => {
          node.connectedEdges().forEach((edge) => {
            if (edge.hasClass('implemented-hidden')) {
              return;
            }
            const source = edge.source().id() === node.id() ? representative.id() : edge.source().id();
            const target = edge.target().id() === node.id() ? representative.id() : edge.target().id();
            if (source === target) {
              edge.addClass('implemented-hidden');
              return;
            }
            const data = buildGraphEdgeData(nextAvailableId(`sleep-merge-edge-${redirectedEdges + 1}`), source, target, edge, edge.data('edgeType') || edge.data('type'));
            state.cy.add({ group: 'edges', data, classes: `edge-type-${cssClassSafe(data.edgeType)}` });
            redirectedEdges += 1;
            edge.addClass('implemented-hidden');
          });
          node.addClass('implemented-hidden');
          mergedDuplicates += 1;
        });
      });
    });

    updateStats();
    return {
      createdChunks: 0,
      appliedProposals: 0,
      mergedDuplicates,
      redirectedEdges,
      skippedGroups,
      hiddenNodes: mergedDuplicates,
      createdEdgeIds: [],
      skippedOverlaps: 0,
    };
  }

  function mergeNodeSignalData(representative, duplicateNodes) {
    const allNodes = [representative, ...duplicateNodes];
    const chainIds = uniqueSorted(allNodes.flatMap((node) => chainIdsForElement(node)));
    const activationCount = allNodes.reduce((total, node) => total + toNumber(node.data('activation_count'), 0), 0);
    const pSignalCounter = Math.max(...allNodes.map((node) => toNumber(node.data('p_signal_counter'), 0)));
    const gSignalCounter = Math.max(...allNodes.map((node) => toNumber(node.data('g_signal_counter'), 0)));
    const dSignalCounter = Math.max(...allNodes.map((node) => toNumber(node.data('d_signal_counter'), 0)));
    representative.data({
      chain_ids: chainIds.join('|'),
      shared_across_chains: chainIds.length,
      activation_count: activationCount,
      p_signal_counter: pSignalCounter,
      g_signal_counter: gSignalCounter,
      d_signal_counter: dSignalCounter,
    });
    representative.data('rawAttributes', {
      ...(representative.data('rawAttributes') || {}),
      chain_ids: chainIds.join('|'),
      shared_across_chains: String(chainIds.length),
      activation_count: String(activationCount),
      p_signal_counter: String(pSignalCounter),
      g_signal_counter: String(gSignalCounter),
      d_signal_counter: String(dSignalCounter),
    });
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
            shortId: shortNodeId(templateId),
            type: 'instruction',
            category: 'rem-template',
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
            nodeSize: 44,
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
            displayLabel: 'chunk call',
            shortId: shortNodeId(callId),
            type: 'instruction',
            category: 'rem-call',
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
            nodeSize: 42,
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
    return {
      ...data,
      id,
      shortId: shortNodeId(id),
      label: data.label,
      displayLabel: abbreviate(data.label, 34),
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
    const edgeWidth = clamp(1.45 + Math.sqrt(weight) * 0.72, 1.5, 5.5);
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
      focusWidth: Math.min(edgeWidth + 2.25, 8),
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
    const edgeWidth = clamp(1.45 + Math.sqrt(Math.max(weight, 0)) * 0.72, 1.5, 5.5);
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
      focusWidth: Math.min(edgeWidth + 2.25, 8),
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

  function buildChunkEdgeData(id, source, target, sourceEdge, fallbackChainIds) {
    const sourceChains = splitList(sourceEdge?.data('chain_ids'));
    const chainIds = sourceChains.length ? sourceChains : fallbackChainIds;
    const weight = clamp(toNumber(sourceEdge?.data('weight'), 1), 1, 5);
    const edgeWidth = clamp(1.45 + Math.sqrt(Math.max(weight, 0)) * 0.72, 1.5, 5.5);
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
      focusWidth: Math.min(edgeWidth + 2.25, 8),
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
      '  <key id="node_type" for="node" attr.name="type" attr.type="string"/>',
      '  <key id="node_category" for="node" attr.name="category" attr.type="string"/>',
      '  <key id="node_detail" for="node" attr.name="detail" attr.type="string"/>',
      '  <key id="node_raw_command" for="node" attr.name="raw_command" attr.type="string"/>',
      '  <key id="node_executable" for="node" attr.name="executable" attr.type="int"/>',
      '  <key id="node_executable_commands" for="node" attr.name="executable_commands" attr.type="string"/>',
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
      appendGraphMLData(lines, 'node_type', data.type);
      appendGraphMLData(lines, 'node_category', data.category);
      appendGraphMLData(lines, 'node_detail', data.detail);
      appendGraphMLData(lines, 'node_raw_command', data.raw_command);
      appendGraphMLData(lines, 'node_executable', data.executable);
      appendGraphMLData(lines, 'node_executable_commands', data.executable_commands);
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

    const wrapper = document.createElement('div');
    wrapper.className = 'signal-summary';
    const summary = document.createElement('p');
    const statusLabel = status === 'complete' ? 'complete' : status === 'implemented' ? 'implemented' : 'running';
    summary.innerHTML = `<strong>${analysis.modeLabel} ${statusLabel}</strong>`;
    wrapper.append(summary);
    appendSignalSummaryText(wrapper, `Runtime memory mutated: ${analysis.runtimeMemoryMutated ? 'true' : 'false'}. Counters and pulses are visual-only overlays.`);
    appendSignalSummaryText(wrapper, `P storage cells: ${analysis.storageCells.length} across ${analysis.chainsScanned} chains. Exact-command duplicate groups: ${analysis.duplicateGroups.length}.`);
    appendSignalSummaryText(wrapper, `Prepare nodes with p>${analysis.threshold}: ${analysis.prepareNodes.length}. G traces: ${analysis.gTraces.length}. D proposals: ${analysis.dCandidates.length}.`);
    if (status === 'complete') {
      appendSignalSummaryText(wrapper, analysis.mode === 'sleep'
        ? 'Green nodes are exact-command duplicates found in temporary P storage and can be merged with Implement.'
        : 'Purple nodes entered prepare-for-chunkizing, green traces are G hormone paths, and bright yellow sub-chains are D duplication proposals.');
    }
    if (status === 'implemented' && implementation) {
      appendSignalSummaryText(wrapper, `Applied D proposals: ${implementation.appliedProposals}. Created REM nodes: ${implementation.createdChunks}. Merged duplicate nodes: ${implementation.mergedDuplicates}. Hidden source nodes: ${implementation.hiddenNodes}. New edges: ${implementation.createdEdgeIds.length || implementation.redirectedEdges || 0}. Skipped overlaps: ${implementation.skippedOverlaps}.`);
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

  function applySearch(query, focusFirst) {
    const trimmed = query.trim().toLowerCase();
    state.cy.elements().removeClass('search-match');

    if (!trimmed) {
      dom.searchStatus.textContent = 'No active search.';
      return;
    }

    const matches = state.cy.nodes().filter((node) => {
      const haystack = `${node.id()} ${node.data('label') || ''} ${node.data('detail') || ''}`.toLowerCase();
      return haystack.includes(trimmed);
    });

    matches.addClass('search-match');
    dom.searchStatus.textContent = `${matches.length} match${matches.length === 1 ? '' : 'es'}.`;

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
      state.cy.elements().not(neighborhood).addClass('faded');
      element.addClass('focus');
      connectedEdges.addClass('connected');
      neighborhood.nodes().not(element).addClass('neighbor');
    } else if (element.isEdge()) {
      const connected = element.connectedNodes().union(element);
      state.cy.elements().not(connected).addClass('faded');
      element.addClass('focus connected');
      element.connectedNodes().addClass('neighbor');
    }
  }

  function clearFocus() {
    state.cy.elements().removeClass('faded focus neighbor connected');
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
      ? selected.closedNeighborhood()
      : selected.connectedNodes().union(selected);
    state.cy.elements().not(visibleSet).addClass('neighborhood-hidden');
  }

  function renderSelection(element) {
    if (element.isNode()) {
      renderNodeSelection(element);
    } else {
      renderEdgeSelection(element);
    }
  }

  function renderNodeSelection(node) {
    const id = node.id();
    const incoming = state.cy.edges().filter((edge) => edge.target().id() === id).length;
    const outgoing = state.cy.edges().filter((edge) => edge.source().id() === id).length;
    renderDetails(node.data('label') || id, [
      ['node ID', id],
      ['label', node.data('label')],
      ['type', node.data('type')],
      ['category', node.data('category')],
      ['detail', node.data('detail')],
      ['raw_command', node.data('raw_command')],
      ['executable', node.data('executable')],
      ['executable_commands', node.data('executable_commands')],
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
    ], node.data('rawAttributes'));
  }

  function renderEdgeSelection(edge) {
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

  function renderEmptySelection() {
    dom.selectionPanel.innerHTML = '<p class="empty-state">Select a node or edge to inspect its attributes.</p>';
  }

  function renderMetadata(graph) {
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
      dom.metadataList.append(dt, dd);
    });
  }

  function updateGraphChrome(graph) {
    dom.graphTitle.textContent = graph.metadata.label || graph.filename;
    dom.graphSubtitle.textContent = graph.filename;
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
    dom.graphStats.textContent = `${visibleNodes}/${totalNodes} nodes / ${visibleEdges}/${totalEdges} edges`;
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

  function fitGraph() {
    if (state.cy.elements().length === 0) {
      return;
    }
    state.cy.fit(state.cy.elements(':visible'), 60);
  }

  function resetView() {
    state.cy.zoom(1);
    state.cy.center();
    clearSelection();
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

  function shortNodeId(id) {
    return String(id).split(':').filter(Boolean).pop() || String(id);
  }

  function abbreviate(value, maxLength) {
    const text = stringValue(value).replace(/\s+/g, ' ').trim();
    if (text.length <= maxLength) {
      return text;
    }
    return `${text.slice(0, Math.max(0, maxLength - 1))}...`;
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
