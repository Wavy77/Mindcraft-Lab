(function () {
    const state = {
        snapshot: null,
        selectedAgentName: null,
        selectedChainId: null,
        selectedNodeId: null,
        loading: false,
        error: null,
        viewport: null,
        pan: null,
        dragNode: null,
        contextMenu: null,
        editModal: null,
        edgeDraft: null,
        selectedNodeIds: new Set(),
        chunkSuggestions: [],
        suppressNodeClickUntil: 0,
        showFailureTerminalEdges: true,
    };

    const dom = {};

    function escapeHtml(text) {
        return String(text ?? '')
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;')
            .replaceAll('"', '&quot;')
            .replaceAll("'", '&#39;');
    }

    function average(values) {
        if (!values.length) {
            return 0;
        }
        return values.reduce((sum, value) => sum + value, 0) / values.length;
    }

    function categoryColor(category, fallbackType) {
        const rootStyles = getComputedStyle(document.documentElement);
        const visualizerStyles = getComputedStyle(dom.root);
        const color = (name) => visualizerStyles.getPropertyValue(name).trim() || rootStyles.getPropertyValue(name).trim();

        if (category === 'information' || fallbackType === 'information-output' || fallbackType === 'information-input') {
            return '#2d7dff';
        }

        switch (category || fallbackType) {
            case 'search':
                return color('--memory-search') || '#74d7ff';
            case 'collect':
                return color('--memory-collect') || '#8ce38f';
            case 'craft':
                return color('--memory-craft') || '#ffad49';
            case 'handoff':
                return color('--memory-handoff') || '#ffd66d';
            case 'interact':
                return color('--memory-interact') || '#c99dff';
            case 'spatial-analysis':
            case 'coordinate-extract':
            case 'state-output':
                return '#74d7ff';
            case 'failure':
                return '#ff6b6b';
            case 'pure-action':
            case 'numerical':
            case 'verifier':
            case 'macro-helper':
                return '#ffd66d';
            case 'instruction':
                return '#ff8b7d';
            case 'summary':
                return '#7ce0ff';
            default:
                return color('--memory-system') || '#9cb0c2';
        }
    }

    function semanticConceptColor(group) {
        switch (group) {
            case 'intent':
                return '#7ce0ff';
            case 'material':
                return '#8ce38f';
            case 'object':
                return '#ffd66d';
            case 'process':
                return '#ffad49';
            default:
                return '#9cb0c2';
        }
    }

    function formatDate(value) {
        if (!value) return 'n/a';
        try {
            return new Intl.DateTimeFormat(undefined, {
                month: 'short',
                day: 'numeric',
                hour: 'numeric',
                minute: '2-digit',
            }).format(new Date(value));
        } catch {
            return value;
        }
    }

    function getSelectedAgent() {
        return state.snapshot?.agents?.find((agent) => agent.name === state.selectedAgentName) || null;
    }

    function getSelectedChain(agent) {
        return agent?.chains?.find((chain) => chain.id === state.selectedChainId) || null;
    }

    function getSelectedNode(agent) {
        return agent?.nodes?.find((node) => node.id === state.selectedNodeId) || null;
    }

    function currentEditAgentName() {
        return state.selectedAgentName || getSelectedAgent()?.name || '';
    }

    function edgeId(edge) {
        return edge?.id || `${edge?.source || ''}->${edge?.target || ''}:${edge?.type || 'success'}`;
    }

    function graphPointFromEvent(event) {
        if (!state.viewport || !dom.graph) {
            return { x: 0, y: 0 };
        }
        const rect = dom.graph.getBoundingClientRect();
        return {
            x: state.viewport.x + (((event.clientX - rect.left) / rect.width) * state.viewport.width),
            y: state.viewport.y + (((event.clientY - rect.top) / rect.height) * state.viewport.height),
        };
    }

    function closeTransientUi() {
        state.contextMenu = null;
        state.editModal = null;
    }

    function isFailureTerminalNode(node) {
        return node?.type === 'failure' && String(node?.label || '').toLowerCase() === 'failure';
    }

    function isFailureTerminalEdge(agent, edge) {
        if (edge?.type !== 'failure') {
            return false;
        }
        const targetNode = agent?.nodes?.find((node) => node.id === edge.target);
        return isFailureTerminalNode(targetNode);
    }

    function isFailureRelatedEdge(agent, edge) {
        const sourceNode = agent?.nodes?.find((node) => node.id === edge?.source);
        const targetNode = agent?.nodes?.find((node) => node.id === edge?.target);
        return isFailureTerminalNode(sourceNode) ||
            isFailureTerminalNode(targetNode) ||
            edge?.edgeKind === 'failure_repair_route' ||
            edge?.edgeKind === 'subchain_failure';
    }

    function asArray(value) {
        if (Array.isArray(value)) {
            return value.filter((item) => item != null && item !== '');
        }
        return value == null || value === '' ? [] : [value];
    }

    function getNodeOutgoingIds(agent, node) {
        const explicitChildren = asArray(node?.expandsTo || node?.expands_to);
        const explicitOutgoing = asArray(node?.outgoingEdges || node?.outgoing_edges);
        const graphOutgoing = (agent?.edges || [])
            .filter((edge) => edge.source === node?.id)
            .map((edge) => edge.target);
        return [...new Set([...explicitChildren, ...explicitOutgoing, ...graphOutgoing].filter(Boolean))];
    }

    function hasExecutableDescendant(agent, node, visited = new Set()) {
        if (!node || visited.has(node.id)) {
            return false;
        }
        visited.add(node.id);

        const commands = asArray(node.executableCommands || node.executable_commands);
        if (node.executable || commands.length > 0) {
            return true;
        }

        const nodeMap = new Map((agent?.nodes || []).map((candidate) => [candidate.id, candidate]));
        return getNodeOutgoingIds(agent, node)
            .map((id) => nodeMap.get(id))
            .some((child) => hasExecutableDescendant(agent, child, visited));
    }

    function nodeExecutionStatus(agent, node) {
        const commands = asArray(node?.executableCommands || node?.executable_commands);
        if (node?.executable || commands.length > 0) {
            return {
                status: 'executable',
                executable: true,
                reason: 'has executable_commands',
            };
        }

        const children = getNodeOutgoingIds(agent, node);
        if (children.length && hasExecutableDescendant(agent, node)) {
            return {
                status: 'semantic',
                executable: false,
                reason: 'semantic node with executable descendants',
            };
        }

        return {
            status: 'broken',
            executable: false,
            reason: children.length
                ? 'non-executable branch without executable descendants'
                : 'non-executable leaf',
        };
    }

    function renderPillList(values, emptyText = 'n/a', buttonAttribute = null) {
        const items = asArray(values);
        if (!items.length) {
            return `<span class="memory-muted-value">${escapeHtml(emptyText)}</span>`;
        }
        return `
            <div class="memory-meta is-compact">
                ${items.map((item) => {
                    const value = String(item);
                    if (buttonAttribute) {
                        return `<button class="memory-pill memory-pill-button" ${buttonAttribute}="${escapeHtml(value)}">${escapeHtml(value)}</button>`;
                    }
                    return `<span class="memory-pill">${escapeHtml(value)}</span>`;
                }).join('')}
            </div>
        `;
    }

    function renderCommandList(commands) {
        const items = asArray(commands);
        if (!items.length) {
            return '<span class="memory-muted-value">none</span>';
        }
        return items
            .map((command) => `<code class="memory-command">${escapeHtml(command)}</code>`)
            .join('');
    }

    function renderJsonBlock(value) {
        return `<pre class="memory-json-pre">${escapeHtml(JSON.stringify(value ?? null, null, 2))}</pre>`;
    }

    function renderStructuredList(values, emptyText = 'n/a') {
        const items = asArray(values);
        if (!items.length) {
            return `<span class="memory-muted-value">${escapeHtml(emptyText)}</span>`;
        }
        return items.map((item) => renderJsonBlock(item)).join('');
    }

    function renderDetailCell(label, valueHtml) {
        return `
            <div class="memory-detail-cell">
                <span class="memory-detail-label">${escapeHtml(label)}</span>
                <div class="memory-detail-value">${valueHtml}</div>
            </div>
        `;
    }

    function renderEdgeList(edges, nodeMap, emptyText) {
        if (!edges.length) {
            return `<span class="memory-muted-value">${escapeHtml(emptyText)}</span>`;
        }
        return `
            <div class="memory-step-list is-compact">
                ${edges.map((edge) => {
                    const neighborId = edge.direction === 'incoming' ? edge.source : edge.target;
                    const neighbor = nodeMap.get(neighborId);
                    const category = edge.subchain ? `${edge.type || 'edge'} subchain` : edge.type || 'edge';
                    return `
                        <button class="memory-step-item is-tight" data-node-id="${escapeHtml(neighborId)}">
                            <div class="memory-step-topline">
                                <span class="memory-step-label">${escapeHtml(neighbor?.label || neighborId)}</span>
                                <span class="memory-step-category">${escapeHtml(category)}</span>
                            </div>
                            ${edge.callsChain ? `<div class="memory-edge-id">calls_chain=${escapeHtml(edge.callsChain)} command=${escapeHtml(edge.command || 'n/a')}</div>` : ''}
                            <div class="memory-edge-id">${escapeHtml(edge.source)} -> ${escapeHtml(edge.target)}</div>
                        </button>
                    `;
                }).join('')}
            </div>
        `;
    }

    function renderSelectedNodePanel(agent, selectedChain, chainView, selectedNode) {
        if (!selectedNode) {
            return '';
        }

        const nodeMap = chainView?.nodeMap || new Map(agent.nodes.map((node) => [node.id, node]));
        const status = nodeExecutionStatus(agent, selectedNode);
        const commands = asArray(selectedNode.executableCommands || selectedNode.executable_commands);
        const skills = asArray(selectedNode.skills);
        const requiredItems = asArray(selectedNode.requiredItems || selectedNode.required_items || selectedNode.materials);
        const sourceActionIndices = asArray(selectedNode.sourceActionIndices || selectedNode.source_action_indices);
        const hardFields = asArray(selectedNode.hardFields || selectedNode.hard_fields);
        const softFields = asArray(selectedNode.softFields || selectedNode.soft_fields);
        const macro = selectedNode.macro || null;
        const subchainCalls = asArray(selectedNode.subchainCalls || selectedNode.subchain_calls);
        const signalModes = asArray(selectedNode.signalModeSupported || selectedNode.signal_mode_supported);
        const selectedStep = selectedChain?.steps?.find((step) => step.nodeId === selectedNode.id) || null;
        const incomingEdges = (chainView?.edges || agent.edges || [])
            .filter((edge) => edge.target === selectedNode.id)
            .map((edge) => ({ ...edge, direction: 'incoming' }));
        const outgoingEdges = (chainView?.edges || agent.edges || [])
            .filter((edge) => edge.source === selectedNode.id)
            .map((edge) => ({ ...edge, direction: 'outgoing' }));
        const blueTargetId = selectedNode.blueEdgeTarget || selectedNode.blue_edge_target;
        const redTargetId = selectedNode.redEdgeTarget || selectedNode.red_edge_target;
        const blueTargetNode = blueTargetId ? nodeMap.get(blueTargetId) : null;
        const redTargetNode = redTargetId ? nodeMap.get(redTargetId) : null;
        const connectedChains = asArray(selectedNode.chainIds)
            .map((chainId) => agent.chains.find((chain) => chain.id === chainId))
            .filter(Boolean);

        return `
            <section class="memory-panel-card memory-node-detail-card">
                <div class="memory-card-heading">
                    <h4>Selected Neuron</h4>
                    <span class="memory-exec-badge is-${escapeHtml(status.status)}">${escapeHtml(status.status)}</span>
                </div>
                <div class="memory-detail-grid">
                    ${renderDetailCell('Node Id', `<span class="memory-code-value">${escapeHtml(selectedNode.id)}</span>`)}
                    ${renderDetailCell('Original Label', escapeHtml(selectedNode.originalLabel || selectedNode.label || 'n/a'))}
                    ${renderDetailCell('Visual Label', escapeHtml(selectedNode.normalizedVisualLabel || selectedNode.label || 'n/a'))}
                    ${renderDetailCell('Type', escapeHtml(selectedNode.type || 'n/a'))}
                    ${renderDetailCell('Category', escapeHtml(selectedNode.category || selectedNode.type || 'n/a'))}
                    ${renderDetailCell('Executable', `${status.executable ? 'true' : 'false'}<div class="memory-reason">${escapeHtml(status.reason)}</div>`)}
                    ${renderDetailCell('Success Condition', escapeHtml(selectedNode.successCondition || selectedNode.success_condition || 'n/a'))}
                    ${renderDetailCell('Failure Condition', escapeHtml(selectedNode.failureCondition || selectedNode.failure_condition || 'n/a'))}
                    ${renderDetailCell('Blue Success Target', blueTargetId ? `${escapeHtml(blueTargetNode?.label || blueTargetId)}<div class="memory-reason">${escapeHtml(blueTargetId)}</div>` : '<span class="memory-muted-value">n/a</span>')}
                    ${renderDetailCell('Red Failure Target', redTargetId ? `${escapeHtml(redTargetNode?.label || redTargetId)}<div class="memory-reason">${escapeHtml(redTargetId)}</div>` : '<span class="memory-muted-value">n/a</span>')}
                    ${renderDetailCell('Output Item', escapeHtml(selectedNode.outputItem || selectedNode.output_item || 'n/a'))}
                    ${renderDetailCell('Target Item', escapeHtml(selectedNode.targetItem || selectedNode.target_item || 'n/a'))}
                    ${renderDetailCell('Required Quantity', escapeHtml(selectedNode.requiredQuantity || selectedNode.required_quantity || 'n/a'))}
                    ${renderDetailCell('Max Attempts', escapeHtml(selectedNode.maxAttempts || selectedNode.max_attempts || 'n/a'))}
                    ${renderDetailCell('Signal Modes', renderPillList(signalModes))}
                    ${renderDetailCell('Source Action Indices', renderPillList(sourceActionIndices))}
                    ${renderDetailCell('Stored Outputs', renderPillList(selectedNode.storedOutputs || selectedNode.stored_outputs))}
                </div>
                <div class="memory-node-section">
                    <span class="memory-detail-label">Description / Detail</span>
                    <p class="memory-summary">${escapeHtml(selectedNode.detail || 'No additional detail saved for this node.')}</p>
                </div>
                <div class="memory-node-section">
                    <span class="memory-detail-label">Executable Command(s)</span>
                    ${renderCommandList(commands)}
                </div>
                <div class="memory-node-section">
                    <span class="memory-detail-label">Structured Skills</span>
                    ${renderStructuredList(skills)}
                </div>
                <div class="memory-detail-grid">
                    ${renderDetailCell('Required Items / Materials', renderPillList(requiredItems))}
                    ${renderDetailCell('Repeat Condition', escapeHtml(selectedNode.repeatCondition || selectedNode.repeat_condition || macro?.repeatCondition || 'n/a'))}
                    ${renderDetailCell('Repair Condition', escapeHtml(selectedNode.repairCondition || selectedNode.repair_condition || macro?.repairCondition || 'n/a'))}
                    ${renderDetailCell('Fail Condition', escapeHtml(selectedNode.failCondition || selectedNode.fail_condition || macro?.failCondition || 'n/a'))}
                    ${renderDetailCell('Failure Repair Strategy', escapeHtml(selectedNode.failureRepairStrategy || selectedNode.failure_repair_strategy || 'n/a'))}
                    ${renderDetailCell('Hard Fields', renderPillList(hardFields))}
                    ${renderDetailCell('Soft Fields', renderPillList(softFields))}
                    ${renderDetailCell('Connected Chains', connectedChains.length ? renderPillList(connectedChains.map((chain) => chain.instruction)) : '<span class="memory-muted-value">n/a</span>')}
                </div>
                ${macro || selectedNode.blockToBreak || selectedNode.verifyItem || selectedNode.targetCount ? `
                    <div class="memory-node-section">
                        <span class="memory-detail-label">Collect Node Details</span>
                        <div class="memory-detail-grid">
                            ${renderDetailCell('Target Count', escapeHtml(macro?.targetCount ?? selectedNode.targetCount ?? 'n/a'))}
                            ${renderDetailCell('Verify Item', escapeHtml(macro?.verifyItem || selectedNode.verifyItem || selectedNode.itemName || 'n/a'))}
                            ${renderDetailCell('Block To Break', escapeHtml(macro?.blockToBreak || selectedNode.blockToBreak || 'n/a'))}
                            ${renderDetailCell('Pure Action Command', `<span class="memory-code-value">${escapeHtml(macro?.pureActionCommand || selectedNode.pureActionCommand || 'n/a')}</span>`)}
                        </div>
                    </div>
                ` : ''}
                ${selectedStep?.rawCommand?.startsWith('!runChain(') || subchainCalls.length ? `
                    <div class="memory-node-section">
                        <span class="memory-detail-label">Chain Call Details</span>
                        <div class="memory-detail-grid">
                            ${renderDetailCell('Target Chain', escapeHtml(selectedStep?.targetChainName || subchainCalls[0]?.targetChainName || selectedStep?.callsChain || subchainCalls[0]?.callsChain || 'n/a'))}
                            ${renderDetailCell('Resolved Target Instruction Node', escapeHtml(selectedStep?.targetInstructionNodeId || subchainCalls[0]?.targetInstructionNodeId || selectedNode.targetInstructionNodeId || selectedNode.canonicalInstructionNodeId || selectedNode.id))}
                            ${renderDetailCell('Internal Command', `<span class="memory-code-value">${escapeHtml(selectedStep?.rawCommand || subchainCalls[0]?.command || 'n/a')}</span>`)}
                        </div>
                    </div>
                ` : ''}
                ${selectedNode.type === 'failure' ? `
                    <div class="memory-node-section">
                        <span class="memory-detail-label">Failure Decoder V1</span>
                        <div class="memory-detail-grid">
                            ${renderDetailCell('Decoder Rules', renderPillList(selectedNode.decoderRules || selectedNode.decoder_rules))}
                            ${renderDetailCell('Repair Routes', renderPillList(selectedNode.repairRoutes || selectedNode.repair_routes))}
                            ${renderDetailCell('Last Decoded Reason', escapeHtml(selectedNode.lastDecodedReason || selectedNode.last_decoded_reason || 'n/a'))}
                            ${renderDetailCell('Recent Contexts', renderStructuredList(selectedNode.recentFailureContexts || selectedNode.recent_failure_contexts))}
                        </div>
                    </div>
                ` : ''}
                <div class="memory-node-section">
                    <span class="memory-detail-label">Incoming Edges</span>
                    ${renderEdgeList(incomingEdges, nodeMap, 'none')}
                </div>
                <div class="memory-node-section">
                    <span class="memory-detail-label">Outgoing Edges</span>
                    ${renderEdgeList(outgoingEdges, nodeMap, 'none')}
                </div>
                <div class="memory-node-section">
                    <div class="memory-detail-actions">
                        <span class="memory-detail-label">Raw JSON</span>
                        <span>
                            <button class="memory-copy-btn" data-edit-selected-node type="button">Edit</button>
                            <button class="memory-copy-btn" data-copy-node-json type="button">Copy JSON</button>
                        </span>
                    </div>
                    <details class="memory-json-details">
                        <summary>Open raw node JSON</summary>
                        ${renderJsonBlock(selectedNode)}
                    </details>
                </div>
            </section>
        `;
    }

    function syncSelection() {
        const agents = state.snapshot?.agents || [];
        if (!agents.length) {
            state.selectedAgentName = null;
            state.selectedChainId = null;
            state.selectedNodeId = null;
            return;
        }

        if (!agents.some((agent) => agent.name === state.selectedAgentName)) {
            state.selectedAgentName = agents[0].name;
        }

        const agent = getSelectedAgent();
        if (!agent) {
            state.selectedChainId = null;
            state.selectedNodeId = null;
            return;
        }

        if (agent.chains.length === 0) {
            state.selectedChainId = null;
            if (!agent.nodes.some((node) => node.id === state.selectedNodeId)) {
                state.selectedNodeId = agent.nodes[0]?.id || null;
            }
            return;
        }

        if (!agent.chains.some((chain) => chain.id === state.selectedChainId)) {
            state.selectedChainId = agent.chains[0].id;
        }

        const activeChain = getSelectedChain(agent);
        const nodeIds = new Set(agent.nodes.map((node) => node.id));
        if (!nodeIds.has(state.selectedNodeId)) {
            state.selectedNodeId = activeChain?.instructionNodeId || agent.nodes[0]?.id || null;
        }
    }

    function setStatus(message, type = 'info') {
        dom.status.textContent = message;
        dom.status.dataset.state = type;
    }

    async function saveGraphEdit(operation, successMessage = '[VISUALIZER_EDIT] saved graph change') {
        const agentName = currentEditAgentName();
        if (!agentName) {
            setStatus('Choose an agent before editing the graph.', 'error');
            return null;
        }
        const apiUrl = (window.MINDCRAFT_UI_CONFIG?.buildMindserverUrl?.('/api/memory-graph/edit'))
            || '/api/memory-graph/edit';
        const response = await fetch(apiUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ agentName, operation }),
        });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok || payload.ok === false) {
            throw new Error(payload.error || `Graph edit failed (${response.status})`);
        }
        if (payload.snapshot) {
            state.snapshot = payload.snapshot;
            syncSelection();
            render();
        } else {
            await loadSnapshot();
        }
        setStatus(successMessage);
        return payload;
    }

    function fireAndReportEdit(operation, message) {
        saveGraphEdit(operation, message).catch((error) => {
            setStatus(error.message, 'error');
            render();
        });
    }

    function getFullscreenElement() {
        return document.fullscreenElement || document.webkitFullscreenElement || null;
    }

    function isCanvasFullscreen() {
        return getFullscreenElement() === dom.canvasShell;
    }

    async function requestCanvasFullscreen() {
        if (!dom.canvasShell) {
            return;
        }

        if (typeof dom.canvasShell.requestFullscreen === 'function') {
            await dom.canvasShell.requestFullscreen();
            return;
        }
        if (typeof dom.canvasShell.webkitRequestFullscreen === 'function') {
            dom.canvasShell.webkitRequestFullscreen();
            return;
        }
        throw new Error('Fullscreen is not supported in this browser.');
    }

    async function exitCanvasFullscreen() {
        if (typeof document.exitFullscreen === 'function') {
            await document.exitFullscreen();
            return;
        }
        if (typeof document.webkitExitFullscreen === 'function') {
            document.webkitExitFullscreen();
            return;
        }
        throw new Error('Fullscreen is not supported in this browser.');
    }

    function updateFullscreenButton() {
        if (!dom.fullscreenButton) {
            return;
        }
        const fullscreen = isCanvasFullscreen();
        dom.fullscreenButton.textContent = fullscreen ? 'Exit' : 'Full';
        dom.fullscreenButton.setAttribute('aria-label', fullscreen ? 'Exit fullscreen' : 'Enter fullscreen');
        dom.fullscreenButton.classList.toggle('is-active', fullscreen);
    }

    function updateFailureEdgeToggle() {
        if (!dom.failureEdgeToggleButton) {
            return;
        }
        dom.failureEdgeToggleButton.textContent = state.showFailureTerminalEdges
            ? 'Hide Fail'
            : 'Show Fail';
        dom.failureEdgeToggleButton.setAttribute(
            'aria-label',
            state.showFailureTerminalEdges
                ? 'Hide edges to failure nodes'
                : 'Show edges to failure nodes',
        );
        dom.failureEdgeToggleButton.classList.toggle('is-active', state.showFailureTerminalEdges);
    }

    async function toggleFullscreen() {
        try {
            if (isCanvasFullscreen()) {
                await exitCanvasFullscreen();
                return;
            }
            await requestCanvasFullscreen();
        } catch (error) {
            setStatus(`Could not change fullscreen mode: ${error.message}`, 'error');
        }
    }

    function nowMs() {
        return typeof performance !== 'undefined' && typeof performance.now === 'function'
            ? performance.now()
            : Date.now();
    }

    function clamp(value, min, max) {
        return Math.min(max, Math.max(min, value));
    }

    function clampViewport(viewport) {
        const next = { ...viewport };
        const maxX = Math.max(0, next.baseWidth - next.width);
        const maxY = Math.max(0, next.baseHeight - next.height);
        next.x = clamp(next.x, 0, maxX);
        next.y = clamp(next.y, 0, maxY);
        return next;
    }

    function viewportZoom() {
        if (!state.viewport?.baseWidth || !state.viewport?.width) {
            return 1;
        }
        return state.viewport.baseWidth / state.viewport.width;
    }

    function updateZoomControls() {
        const hasViewport = Boolean(state.viewport);
        const zoom = viewportZoom();
        if (dom.zoomReadout) {
            dom.zoomReadout.textContent = `${Math.round(zoom * 100)}%`;
        }
        if (dom.zoomInButton) {
            dom.zoomInButton.disabled = !hasViewport || zoom >= (state.viewport?.maxZoom || 1) - 0.01;
        }
        if (dom.zoomOutButton) {
            dom.zoomOutButton.disabled = !hasViewport || zoom <= 1.01;
        }
        if (dom.zoomFitButton) {
            dom.zoomFitButton.disabled = !hasViewport || (zoom <= 1.01 && (state.viewport?.x || 0) === 0 && (state.viewport?.y || 0) === 0);
        }
    }

    function applyViewport() {
        if (!state.viewport || !dom.graph) {
            updateZoomControls();
            updateFullscreenButton();
            return;
        }
        const { x, y, width, height } = state.viewport;
        dom.graph.setAttribute('viewBox', `${x} ${y} ${width} ${height}`);
        updateZoomControls();
        updateFullscreenButton();
    }

    function syncViewport(agentName, baseWidth, baseHeight) {
        const previous = state.viewport;
        if (!previous || previous.agentName !== agentName) {
            state.viewport = {
                agentName,
                baseWidth,
                baseHeight,
                x: 0,
                y: 0,
                width: baseWidth,
                height: baseHeight,
                maxZoom: 5.5,
            };
            applyViewport();
            return;
        }

        const zoom = clamp(previous.baseWidth / previous.width, 1, previous.maxZoom || 5.5);
        const centerX = (previous.x + (previous.width / 2)) / previous.baseWidth;
        const centerY = (previous.y + (previous.height / 2)) / previous.baseHeight;
        const nextWidth = clamp(baseWidth / zoom, baseWidth / (previous.maxZoom || 5.5), baseWidth);
        const nextHeight = clamp(baseHeight / zoom, baseHeight / (previous.maxZoom || 5.5), baseHeight);
        state.viewport = clampViewport({
            agentName,
            baseWidth,
            baseHeight,
            width: nextWidth,
            height: nextHeight,
            x: (centerX * baseWidth) - (nextWidth / 2),
            y: (centerY * baseHeight) - (nextHeight / 2),
            maxZoom: previous.maxZoom || 5.5,
        });
        applyViewport();
    }

    function resetViewport() {
        if (!state.viewport) {
            return;
        }
        state.viewport = {
            ...state.viewport,
            x: 0,
            y: 0,
            width: state.viewport.baseWidth,
            height: state.viewport.baseHeight,
        };
        applyViewport();
    }

    function zoomViewport(multiplier, origin = { x: 0.5, y: 0.5 }) {
        if (!state.viewport) {
            return;
        }

        const currentZoom = viewportZoom();
        const nextZoom = clamp(currentZoom * multiplier, 1, state.viewport.maxZoom || 5.5);
        if (Math.abs(nextZoom - currentZoom) < 0.001) {
            return;
        }

        const nextWidth = state.viewport.baseWidth / nextZoom;
        const nextHeight = state.viewport.baseHeight / nextZoom;
        const focusX = state.viewport.x + (origin.x * state.viewport.width);
        const focusY = state.viewport.y + (origin.y * state.viewport.height);

        state.viewport = clampViewport({
            ...state.viewport,
            width: nextWidth,
            height: nextHeight,
            x: focusX - (origin.x * nextWidth),
            y: focusY - (origin.y * nextHeight),
        });
        applyViewport();
    }

    function eventViewportOrigin(event) {
        const rect = dom.graph.getBoundingClientRect();
        const originX = clamp((event.clientX - rect.left) / rect.width, 0, 1);
        const originY = clamp((event.clientY - rect.top) / rect.height, 0, 1);
        return { x: originX, y: originY };
    }

    function beginPan(event) {
        if (!state.viewport || event.button !== 0) {
            return;
        }

        state.pan = {
            pointerId: event.pointerId,
            startClientX: event.clientX,
            startClientY: event.clientY,
            startViewportX: state.viewport.x,
            startViewportY: state.viewport.y,
            moved: false,
        };
        dom.graph.classList.add('is-panning');
        try {
            dom.graph.setPointerCapture(event.pointerId);
        } catch {}
    }

    function updatePan(event) {
        if (!state.pan || !state.viewport || state.pan.pointerId !== event.pointerId) {
            return;
        }

        const rect = dom.graph.getBoundingClientRect();
        const deltaX = event.clientX - state.pan.startClientX;
        const deltaY = event.clientY - state.pan.startClientY;
        if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) {
            state.pan.moved = true;
        }

        state.viewport = clampViewport({
            ...state.viewport,
            x: state.pan.startViewportX - ((deltaX / rect.width) * state.viewport.width),
            y: state.pan.startViewportY - ((deltaY / rect.height) * state.viewport.height),
        });
        applyViewport();
    }

    function endPan(event) {
        if (!state.pan || state.pan.pointerId !== event.pointerId) {
            return;
        }

        if (state.pan.moved) {
            state.suppressNodeClickUntil = nowMs() + 160;
        }

        try {
            dom.graph.releasePointerCapture(event.pointerId);
        } catch {}
        state.pan = null;
        dom.graph.classList.remove('is-panning');
    }

    function downloadSelectedGraph() {
        const agent = getSelectedAgent();
        if (!agent?.exportGraphMLPath) {
            setStatus('No GraphML export is available for the current graph.', 'error');
            return;
        }

        const anchor = document.createElement('a');
        anchor.href = agent.exportGraphMLPath;
        anchor.download = `${agent.name}-memory.graphml`;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
        setStatus(`Exported ${agent.name} as GraphML.`);
    }

    async function loadSnapshot() {
        state.loading = true;
        state.error = null;
        const apiUrl = (window.MINDCRAFT_UI_CONFIG?.buildMindserverUrl?.('/api/memory-graph'))
            || '/api/memory-graph';
        setStatus(`Loading static memory graph from ${apiUrl}...`);
        dom.layout.hidden = true;

        try {
            const response = await fetch(apiUrl, { cache: 'no-store' });
            if (!response.ok) {
                throw new Error(`Request failed with ${response.status}`);
            }

            state.snapshot = await response.json();
            syncSelection();
            render();
        } catch (error) {
            const fallbackSnapshot = window.MINDCRAFT_STATIC_SNAPSHOT;
            if (fallbackSnapshot && Array.isArray(fallbackSnapshot.agents)) {
                state.error = null;
                state.snapshot = fallbackSnapshot;
                syncSelection();
                render();
                const generatedAt = fallbackSnapshot.generatedAt
                    ? formatDate(fallbackSnapshot.generatedAt)
                    : 'an earlier run';
                setStatus(`MindServer is unreachable, showing bundled snapshot from ${generatedAt}.`);
                return;
            }

            state.error = error.message;
            state.snapshot = null;
            dom.inspector.innerHTML = '';
            dom.graph.replaceChildren();
            setStatus(`Could not load memory snapshot: ${error.message}`, 'error');
        } finally {
            state.loading = false;
        }
    }

    function getChainEdges(agent, chainId) {
        return (agent?.edges || []).filter((edge) =>
            (edge.type === 'success' || edge.type === 'failure' || edge.type === 'instruction-reference' || edge.type === 'information-reference') &&
            edge.chainIds?.includes(chainId),
        );
    }

    function buildSelectedChainView(agent, selectedChain) {
        const nodeMap = new Map((agent?.nodes || []).map((node) => [node.id, node]));
        const edges = getChainEdges(agent, selectedChain.id);
        const visibleNodeIds = new Set(selectedChain.visibleNodeIds || [
            selectedChain.instructionNodeId,
            ...(selectedChain.steps || []).map((step) => step.nodeId),
        ]);
        edges.forEach((edge) => {
            visibleNodeIds.add(edge.source);
            visibleNodeIds.add(edge.target);
        });

        const nodes = [...visibleNodeIds]
            .map((nodeId) => nodeMap.get(nodeId))
            .filter(Boolean);
        const outgoingSuccess = new Map();
        edges
            .filter((edge) => edge.type === 'success')
            .forEach((edge) => {
                if (!outgoingSuccess.has(edge.source)) {
                    outgoingSuccess.set(edge.source, []);
                }
                outgoingSuccess.get(edge.source).push(edge);
            });

        const successPath = [];
        const visited = new Set();
        let cursor = selectedChain.instructionNodeId;
        while (cursor && !visited.has(cursor) && nodeMap.has(cursor) && visibleNodeIds.has(cursor)) {
            successPath.push(cursor);
            visited.add(cursor);
            const nextEdge = (outgoingSuccess.get(cursor) || [])[0];
            if (!nextEdge || visited.has(nextEdge.target)) {
                break;
            }
            cursor = nextEdge.target;
        }

        return {
            edges,
            nodes,
            nodeMap,
            successPath,
            successPathSet: new Set(successPath),
            orderedStepMap: new Map((selectedChain.steps || []).map((step) => [step.nodeId, step])),
        };
    }

    function buildAllChainViews(agent) {
        return new Map((agent?.chains || []).map((chain) => [chain.id, buildSelectedChainView(agent, chain)]));
    }

    function buildLayout(agent, allChainViews) {
        const positions = new Map();
        const desiredPositions = new Map();
        const rowStart = 180;
        const rowGap = 190;
        const instructionX = 150;
        const mainStartX = 360;
        const mainGap = 210;
        const repairYOffset = 96;
        const failureYOffset = 118;
        const repairXOffset = 132;
        const minVerticalGap = 88;

        const addDesiredPosition = (nodeId, x, y) => {
            if (!desiredPositions.has(nodeId)) {
                desiredPositions.set(nodeId, []);
            }
            desiredPositions.get(nodeId).push({ x, y });
        };

        allChainViews.forEach((chainView, chainId) => {
            const chainIndex = agent.chains.findIndex((chain) => chain.id === chainId);
            const rowY = rowStart + (Math.max(chainIndex, 0) * rowGap);
            const successXByNodeId = new Map();

            chainView.successPath.forEach((nodeId, index) => {
                const x = index === 0 ? instructionX : mainStartX + ((index - 1) * mainGap);
                successXByNodeId.set(nodeId, x);
                addDesiredPosition(nodeId, x, rowY);
            });

            const repairNodes = chainView.nodes.filter((node) =>
                node.type !== 'failure' && !chainView.successPathSet.has(node.id)
            );
            const repairSlotsByAnchor = new Map();

            repairNodes.forEach((node) => {
                const relatedEdges = chainView.edges.filter((edge) => edge.source === node.id || edge.target === node.id);
                const anchorCandidates = relatedEdges
                    .flatMap((edge) => [edge.source, edge.target])
                    .filter((nodeId) => nodeId !== node.id && successXByNodeId.has(nodeId));
                const anchorX = anchorCandidates.length
                    ? average(anchorCandidates.map((nodeId) => successXByNodeId.get(nodeId)))
                    : mainStartX;
                const bucketKey = Math.round(anchorX / 100);
                const slot = repairSlotsByAnchor.get(bucketKey) || 0;
                repairSlotsByAnchor.set(bucketKey, slot + 1);
                addDesiredPosition(node.id, anchorX + (slot * repairXOffset), rowY + repairYOffset);
            });

            const failureNodes = chainView.nodes.filter((node) => node.type === 'failure');
            const rightMostMainX = Math.max(...[...successXByNodeId.values(), mainStartX]);
            failureNodes.forEach((node, index) => {
                addDesiredPosition(node.id, rightMostMainX + 150 + (index * 96), rowY + failureYOffset);
            });
        });

        const provisional = [...desiredPositions.entries()].map(([nodeId, samples]) => ({
            nodeId,
            x: average(samples.map((sample) => sample.x)),
            y: average(samples.map((sample) => sample.y)),
        }));

        const columns = new Map();
        provisional.forEach((item) => {
            const bucket = Math.round(item.x / 120);
            if (!columns.has(bucket)) {
                columns.set(bucket, []);
            }
            columns.get(bucket).push(item);
        });

        let maxX = mainStartX;
        let maxY = rowStart;
        columns.forEach((items) => {
            items.sort((left, right) => left.y - right.y);
            items.forEach((item, index) => {
                const previous = index > 0 ? positions.get(items[index - 1].nodeId) : null;
                const y = previous ? Math.max(item.y, previous.y + minVerticalGap) : item.y;
                positions.set(item.nodeId, { x: item.x, y });
                maxX = Math.max(maxX, item.x);
                maxY = Math.max(maxY, y);
            });
        });

        const nodeById = new Map((agent?.nodes || []).map((node) => [node.id, node]));
        positions.forEach((point, nodeId) => {
            const visualPosition = nodeById.get(nodeId)?.visualPosition;
            if (!visualPosition) {
                return;
            }
            const x = Number(visualPosition.x);
            const y = Number(visualPosition.y);
            if (Number.isFinite(x) && Number.isFinite(y)) {
                positions.set(nodeId, { x, y });
                maxX = Math.max(maxX, x);
                maxY = Math.max(maxY, y);
            }
        });

        const canonicalInstructionIds = new Map((agent?.chains || [])
            .map((chain, index) => [chain.instructionNodeId, index]));
        canonicalInstructionIds.forEach((chainIndex, nodeId) => {
            const node = nodeById.get(nodeId);
            if (!node || node.visualPositionLocked) {
                return;
            }
            const y = rowStart + (chainIndex * rowGap);
            positions.set(nodeId, { x: instructionX, y });
            maxX = Math.max(maxX, instructionX);
            maxY = Math.max(maxY, y);
        });

        const width = Math.max(1440, maxX + 240);
        const height = Math.max(680, maxY + 150);
        return { positions, width, height };
    }

    function edgePath(source, target, edgeType = 'success') {
        const dx = target.x - source.x;
        const dy = target.y - source.y;

        if (Math.abs(dy) < 6) {
            const curve = Math.max(58, Math.abs(dx) * 0.3);
            return `M ${source.x} ${source.y} C ${source.x + curve} ${source.y}, ${target.x - curve} ${target.y}, ${target.x} ${target.y}`;
        }

        if (edgeType === 'failure') {
            const bend = Math.max(80, Math.abs(dx) * 0.18);
            return `M ${source.x} ${source.y} C ${source.x + bend} ${source.y + 18}, ${target.x - bend} ${target.y - 28}, ${target.x} ${target.y}`;
        }
        if (edgeType === 'instruction-reference') {
            const bend = Math.max(44, Math.abs(dx) * 0.12);
            return `M ${source.x} ${source.y} C ${source.x - bend} ${source.y - 42}, ${target.x + bend} ${target.y + 42}, ${target.x} ${target.y}`;
        }
        if (edgeType === 'information-reference') {
            const bend = Math.max(58, Math.abs(dx) * 0.14);
            return `M ${source.x} ${source.y} C ${source.x - bend} ${source.y - 26}, ${target.x + bend} ${target.y + 26}, ${target.x} ${target.y}`;
        }

        const bend = Math.max(74, Math.abs(dx) * 0.22);
        return `M ${source.x} ${source.y} C ${source.x + bend} ${source.y}, ${target.x - bend} ${target.y}, ${target.x} ${target.y}`;
    }

    function edgeTooltip(edge) {
        const edgeKind = edge.type === 'failure'
            ? 'failure edge / red dotted'
            : edge.type === 'instruction-reference'
                ? 'instruction-chain reference / faint yellow'
            : edge.type === 'information-reference'
                ? 'information channel / dashed purple'
            : edge.type === 'success'
                ? (edge.subchain ? 'success subchain edge / blue dotted' : 'success edge / blue dotted')
                : `${edge.type || 'edge'} edge`;
        return [
            edgeKind,
            `${edge.source} -> ${edge.target}`,
            edge.callsChain ? `calls_chain: ${edge.callsChain}` : null,
            edge.command ? `command: ${edge.command}` : null,
            edge.targetInstructionNodeId ? `target_instruction_node_id: ${edge.targetInstructionNodeId}` : null,
        ].filter(Boolean).join('\n');
    }

    function nodeEditPayloadFromForm(form, existingNode = null) {
        let rawMetadata = {};
        const rawValue = form.elements.rawMetadata?.value?.trim();
        if (rawValue) {
            try {
                rawMetadata = JSON.parse(rawValue);
            } catch (error) {
                throw new Error(`Raw metadata JSON is invalid: ${error.message}`);
            }
        }
        const command = form.elements.command?.value?.trim() || '';
        const label = form.elements.label?.value?.trim() || 'new node';
        return {
            ...rawMetadata,
            id: form.elements.nodeId?.value?.trim() || existingNode?.id,
            label,
            name: label,
            type: form.elements.type?.value?.trim() || 'memory-unit',
            category: form.elements.type?.value?.trim() || existingNode?.category || 'manual',
            command,
            rawCommand: command,
            description: form.elements.description?.value || '',
            detail: form.elements.description?.value || '',
            successCondition: form.elements.successCondition?.value || '',
            failureCondition: form.elements.failureCondition?.value || '',
            outputItem: form.elements.outputItem?.value?.trim() || null,
            requiredQuantity: form.elements.requiredQuantity?.value?.trim() || null,
            targetItem: form.elements.targetItem?.value?.trim() || null,
            chainIds: existingNode?.chainIds || (state.selectedChainId ? [state.selectedChainId] : []),
            visualPosition: existingNode?.visualPosition || rawMetadata.visualPosition || null,
        };
    }

    function openNodeEditor(node = null, position = null) {
        const id = node?.id || `custom:${currentEditAgentName() || 'agent'}:${Date.now()}`;
        state.editModal = {
            kind: 'node',
            node,
            position,
            id,
        };
        state.contextMenu = null;
        render();
    }

    function openContextMenu(event, items) {
        event.preventDefault();
        event.stopPropagation();
        state.contextMenu = {
            x: event.clientX,
            y: event.clientY,
            items: items.filter(Boolean),
        };
        render();
    }

    function deleteNode(node) {
        if (!node) return;
        if (!window.confirm(`Delete node "${node.label}" and connected editable edges?`)) {
            return;
        }
        fireAndReportEdit({
            type: 'delete_node',
            nodeId: node.id,
        }, `[VISUALIZER_EDIT] saved node delete ${node.label}`);
    }

    function deleteEdge(edge) {
        if (!edge) return;
        fireAndReportEdit({
            type: 'delete_edge',
            edgeId: edgeId(edge),
        }, `[VISUALIZER_EDIT] saved edge delete ${edge.source} -> ${edge.target}`);
    }

    function setEdgeType(edge, nextType) {
        if (!edge) return;
        fireAndReportEdit({
            type: 'set_edge_type',
            edgeId: edgeId(edge),
            edgeType: nextType,
        }, `[VISUALIZER_EDIT] saved edge type ${nextType}`);
    }

    function createEdge(sourceId, targetId, type = 'success') {
        if (!sourceId || !targetId || sourceId === targetId) {
            state.edgeDraft = null;
            render();
            return;
        }
        fireAndReportEdit({
            type: 'upsert_edge',
            edge: {
                source: sourceId,
                target: targetId,
                type,
                chainIds: state.selectedChainId ? [state.selectedChainId] : [],
            },
        }, `[VISUALIZER_EDIT] saved ${type} edge`);
        state.edgeDraft = null;
    }

    function createInstructionChunkFromSelection() {
        const nodeIds = [...state.selectedNodeIds];
        if (!nodeIds.length && state.selectedNodeId) {
            nodeIds.push(state.selectedNodeId);
        }
        if (!nodeIds.length) {
            setStatus('Select one or more nodes before creating a chunk.', 'error');
            return;
        }
        const chunkName = window.prompt('Instruction chunk name', 'new instruction chunk');
        if (!chunkName) {
            return;
        }
        fireAndReportEdit({
            type: 'manual_chunk',
            chunkName,
            nodeIds,
            chainId: state.selectedChainId,
        }, `[VISUALIZER_EDIT] saved manual chunk ${chunkName}`);
    }

    function suggestChunks() {
        const agent = getSelectedAgent();
        const chain = getSelectedChain(agent);
        if (!agent || !chain) {
            setStatus('Choose a chain before asking for chunk suggestions.', 'error');
            return;
        }
        const commandGroups = new Map();
        for (const step of chain.steps || []) {
            const command = String(step.rawCommand || '').trim();
            if (!command) continue;
            if (!commandGroups.has(command)) commandGroups.set(command, []);
            commandGroups.get(command).push(step.nodeId);
        }
        const repeated = [...commandGroups.entries()]
            .filter(([, nodeIds]) => nodeIds.length > 1)
            .map(([command, nodeIds]) => ({
                name: `chunk ${command.replace(/^!/, '').replace(/\(.*/, '').replaceAll('_', ' ')}`,
                reason: 'repeated command in selected chain',
                nodeIds,
                parentChains: [chain.instruction],
                replacementInstructionNode: command,
            }));
        const loopEdges = (agent.edges || [])
            .filter((edge) => edge.chainIds?.includes(chain.id) && edge.type === 'failure')
            .filter((edge) => {
                const sourceIndex = (chain.steps || []).findIndex((step) => step.nodeId === edge.source);
                const targetIndex = (chain.steps || []).findIndex((step) => step.nodeId === edge.target);
                return sourceIndex >= 0 && targetIndex >= 0 && targetIndex <= sourceIndex;
            })
            .map((edge) => ({
                name: `chunk loop around ${agent.nodes.find((node) => node.id === edge.target)?.label || edge.target}`,
                reason: 'failure loop detected',
                nodeIds: [...new Set([edge.target, edge.source])],
                parentChains: [chain.instruction],
                replacementInstructionNode: 'loop instruction',
            }));
        state.chunkSuggestions = [...repeated, ...loopEdges].slice(0, 6);
        if (!state.chunkSuggestions.length) {
            setStatus('No conservative chunk suggestions found for this chain.');
            render();
            return;
        }
        render();
        setStatus(`Suggest chunks found ${state.chunkSuggestions.length} conservative candidate${state.chunkSuggestions.length === 1 ? '' : 's'}.`);
    }

    function renderEditorChrome() {
        const parts = [];
        if (state.contextMenu) {
            parts.push(`
                <div class="memory-context-menu" style="left:${state.contextMenu.x}px; top:${state.contextMenu.y}px;">
                    ${state.contextMenu.items.map((item, index) => `
                        <button type="button" data-menu-action="${index}">${escapeHtml(item.label)}</button>
                    `).join('')}
                </div>
            `);
        }
        if (state.editModal?.kind === 'node') {
            const node = state.editModal.node;
            const raw = node
                ? { ...node }
                : {
                    visualPosition: state.editModal.position || null,
                    chainIds: state.selectedChainId ? [state.selectedChainId] : [],
                };
            delete raw.id;
            delete raw.label;
            delete raw.name;
            delete raw.type;
            delete raw.rawCommand;
            delete raw.command;
            delete raw.detail;
            delete raw.description;
            delete raw.successCondition;
            delete raw.failureCondition;
            parts.push(`
                <div class="memory-modal-backdrop">
                    <form class="memory-edit-modal" data-node-edit-form>
                        <div class="memory-card-heading">
                            <h4>${node ? 'Edit Node' : 'Create Node'}</h4>
                            <button class="memory-copy-btn" type="button" data-close-editor>Close</button>
                        </div>
                        <label>Id<input name="nodeId" value="${escapeHtml(state.editModal.id || node?.id || '')}" ${node ? 'readonly' : ''}></label>
                        <label>Label<input name="label" value="${escapeHtml(node?.label || '')}"></label>
                        <label>Type<input name="type" value="${escapeHtml(node?.type || 'memory-unit')}"></label>
                        <label>Command<input name="command" value="${escapeHtml(node?.rawCommand || '')}"></label>
                        <label>Description<textarea name="description">${escapeHtml(node?.description || node?.detail || '')}</textarea></label>
                        <label>Success Condition<textarea name="successCondition">${escapeHtml(node?.successCondition || node?.success_condition || '')}</textarea></label>
                        <label>Failure Condition<textarea name="failureCondition">${escapeHtml(node?.failureCondition || node?.failure_condition || '')}</textarea></label>
                        <div class="memory-edit-grid">
                            <label>Output Item<input name="outputItem" value="${escapeHtml(node?.outputItem || node?.output_item || '')}"></label>
                            <label>Required Qty<input name="requiredQuantity" value="${escapeHtml(node?.requiredQuantity || node?.required_quantity || '')}"></label>
                            <label>Target Item/Block<input name="targetItem" value="${escapeHtml(node?.targetItem || node?.target_item || node?.blockToBreak || '')}"></label>
                        </div>
                        <label>Raw Metadata JSON<textarea name="rawMetadata" class="memory-raw-metadata">${escapeHtml(JSON.stringify(raw, null, 2))}</textarea></label>
                        <div class="memory-detail-actions">
                            <button class="memory-copy-btn" type="submit">Save</button>
                            <button class="memory-copy-btn" type="button" data-close-editor>Cancel</button>
                        </div>
                    </form>
                </div>
            `);
        }
        if (state.chunkSuggestions.length) {
            parts.push(`
                <div class="memory-chunk-preview">
                    <div class="memory-card-heading">
                        <h4>Suggested Chunks</h4>
                        <button type="button" class="memory-copy-btn" data-clear-chunks>Close</button>
                    </div>
                    ${state.chunkSuggestions.map((suggestion, index) => `
                        <div class="memory-chunk-item">
                            <strong>${escapeHtml(suggestion.name)}</strong>
                            <p>${escapeHtml(suggestion.reason)}</p>
                            <div class="memory-edge-id">nodes=${escapeHtml(suggestion.nodeIds.join(', '))}</div>
                            <div class="memory-edge-id">parents=${escapeHtml((suggestion.parentChains || []).join(', '))}</div>
                            <button type="button" class="memory-copy-btn" data-accept-chunk="${index}">Create Chunk</button>
                        </div>
                    `).join('')}
                </div>
            `);
        }
        return parts.join('');
    }

    function semanticEdgePath(source, target) {
        const start = source.y <= target.y ? source : target;
        const end = start === source ? target : source;
        const curve = Math.max(38, Math.abs(end.y - start.y) * 0.44);
        return `M ${start.x} ${start.y} C ${start.x} ${start.y + curve}, ${end.x} ${end.y - curve}, ${end.x} ${end.y}`;
    }

    function visualLinkPath(source, target, index = 0) {
        const start = source.x < target.x || (source.x === target.x && source.y <= target.y)
            ? source
            : target;
        const end = start === source ? target : source;
        const dx = end.x - start.x;
        const dy = end.y - start.y;
        const distance = Math.hypot(dx, dy) || 1;
        const polarity = index % 2 === 0 ? 1 : -1;

        if (Math.abs(dx) < 120 || Math.abs(dy) > Math.abs(dx) * 1.15) {
            const bow = polarity * Math.min(168, 84 + distance * 0.12);
            const control1X = start.x + bow;
            const control2X = end.x + bow;
            const control1Y = start.y + (dy * 0.2);
            const control2Y = end.y - (dy * 0.2);
            return `M ${start.x} ${start.y} C ${control1X} ${control1Y}, ${control2X} ${control2Y}, ${end.x} ${end.y}`;
        }

        const midX = (start.x + end.x) / 2;
        const minY = Math.min(start.y, end.y);
        const archHeight = Math.min(240, 90 + distance * 0.18 + Math.abs(dx) * 0.08);
        const lateralOffset = Math.max(-72, Math.min(72, dy * 0.16));
        const controlX = midX + lateralOffset;
        const controlY = minY - archHeight;
        return `M ${start.x} ${start.y} Q ${controlX} ${controlY}, ${end.x} ${end.y}`;
    }

    function wrapLabel(text, maxChars) {
        const words = String(text || '').split(/\s+/).filter(Boolean);
        if (words.length <= 1 && String(text || '').length <= maxChars) {
            return [String(text || '')];
        }

        const lines = [];
        let current = '';
        for (const word of words) {
            const candidate = current ? `${current} ${word}` : word;
            if (candidate.length <= maxChars) {
                current = candidate;
                continue;
            }
            if (current) {
                lines.push(current);
            }
            current = word;
        }
        if (current) {
            lines.push(current);
        }
        return lines.slice(0, 3);
    }

    function semanticNodeWidth(node) {
        return Math.max(82, 26 + (String(node?.label || '').length * 7.2));
    }

    function helperNodeWidth(node) {
        return Math.max(72, 28 + (String(node?.label || '').length * 7));
    }

    function isInformationNode(node) {
        return node?.type === 'information-output' || node?.type === 'information-input';
    }

    function nodeVisualRole(node) {
        if (node?.visualRole) return node.visualRole;
        if (node?.type === 'instruction' || node?.type === 'failure') return 'instruction';
        if (Array.isArray(node?.actionLines) && node.actionLines.length) return 'action-line';
        if (isInformationNode(node) || node?.category === 'information') return 'info-processing';
        if (node?.internalSkill) return 'high-level-function';
        if (/clock|constant|always|mode/.test(`${node?.type || ''} ${node?.category || ''}`)) return 'clock-runtime';
        return 'command';
    }

    function nodeVisualColor(node) {
        switch (nodeVisualRole(node)) {
            case 'high-level-function': return '#19775e';
            case 'instruction': return '#98313c';
            case 'action-line': return '#b86622';
            case 'info-processing': return '#6f49b6';
            case 'clock-runtime': return '#168b8f';
            case 'command':
            default: return '#246fb5';
        }
    }

    function nodeVisualShape(node) {
        if (node?.visualShape) return node.visualShape;
        if (node?.type === 'instruction') return 'square';
        if (node?.type === 'information-output') return 'forward-triangle';
        if (node?.type === 'information-input' || node?.type === 'upstream-bound-command') return 'backward-triangle';
        if (node?.type === 'information-bidirectional') return 'double-triangle';
        return 'circle';
    }

    function informationTrianglePoints(node, radius) {
        const sideX = radius * 0.86;
        const sideY = radius * 0.96;
        if (node?.type === 'information-input') {
            return `${-radius},0 ${sideX},${-sideY} ${sideX},${sideY}`;
        }
        return `${radius},0 ${-sideX},${-sideY} ${-sideX},${sideY}`;
    }

    function createNodeShape(node, className, radius) {
        const shape = nodeVisualShape(node);
        if (shape === 'square') {
            const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
            rect.setAttribute('class', className);
            rect.setAttribute('x', String(-radius));
            rect.setAttribute('y', String(-radius));
            rect.setAttribute('width', String(radius * 2));
            rect.setAttribute('height', String(radius * 2));
            rect.setAttribute('rx', String(Math.max(5, radius * 0.22)));
            return rect;
        }
        if (shape === 'forward-triangle' || shape === 'backward-triangle') {
            const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
            polygon.setAttribute('class', className);
            polygon.setAttribute('points', informationTrianglePoints({
                ...node,
                type: shape === 'backward-triangle' ? 'information-input' : 'information-output',
            }, radius));
            return polygon;
        }
        if (shape === 'double-triangle') {
            const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
            polygon.setAttribute('class', className);
            polygon.setAttribute('points', `${-radius},0 ${-radius * 0.18},${-radius} 0,0 ${radius * 0.18},${-radius} ${radius},0 ${radius * 0.18},${radius} 0,0 ${-radius * 0.18},${radius}`);
            return polygon;
        }
        const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
        circle.setAttribute('class', className);
        circle.setAttribute('r', String(radius));
        return circle;
    }

    function appendTextLines(group, lines, startY, className) {
        lines.forEach((line, index) => {
            const text = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            text.setAttribute('x', '0');
            text.setAttribute('y', String(startY + index * 16));
            text.setAttribute('class', className);
            text.textContent = line;
            group.appendChild(text);
        });
    }

    function renderGraph(agent) {
        const selectedChain = getSelectedChain(agent);
        const selectedNode = getSelectedNode(agent);
        const allChainViews = buildAllChainViews(agent);
        const chainView = selectedChain ? allChainViews.get(selectedChain.id) : null;
        const { positions, width, height } = buildLayout(agent, allChainViews);
        const renderedNodes = new Set();
        allChainViews.forEach((view) => view.nodes.forEach((node) => renderedNodes.add(node.id)));
        const renderedEdges = [];
        allChainViews.forEach((view) => {
            view.edges.forEach((edge) => {
                if (!renderedEdges.some((existing) => existing.source === edge.source && existing.target === edge.target && existing.type === edge.type && existing.command === edge.command)) {
                    renderedEdges.push(edge);
                }
            });
        });
        const visibleEdges = state.showFailureTerminalEdges
            ? renderedEdges
            : renderedEdges.filter((edge) => !isFailureRelatedEdge(agent, edge));
        const visibleNodes = [...renderedNodes]
            .map((nodeId) => agent.nodes.find((node) => node.id === nodeId))
            .filter(Boolean)
            .filter((node) => {
                if (!state.showFailureTerminalEdges && isFailureTerminalNode(node)) {
                    return false;
                }
                return true;
            });

        dom.graph.replaceChildren();
        dom.graph.classList.remove('is-panning');

        const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
        const appendArrowMarker = (id, fill) => {
            const marker = document.createElementNS('http://www.w3.org/2000/svg', 'marker');
            marker.setAttribute('id', id);
            marker.setAttribute('viewBox', '0 0 10 10');
            marker.setAttribute('refX', '8');
            marker.setAttribute('refY', '5');
            marker.setAttribute('markerWidth', '6');
            marker.setAttribute('markerHeight', '6');
            marker.setAttribute('orient', 'auto-start-reverse');
            const arrow = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            arrow.setAttribute('d', 'M 0 0 L 10 5 L 0 10 z');
            arrow.setAttribute('fill', fill);
            marker.appendChild(arrow);
            defs.appendChild(marker);
        };
        appendArrowMarker('memory-arrow-success', 'rgba(116, 215, 255, 0.78)');
        appendArrowMarker('memory-arrow-failure', 'rgba(255, 107, 107, 0.78)');
        appendArrowMarker('memory-arrow-context', 'rgba(255, 214, 109, 0.42)');
        appendArrowMarker('memory-arrow-info', 'rgba(167, 139, 250, 0.72)');
        const surfaceGradient = document.createElementNS('http://www.w3.org/2000/svg', 'linearGradient');
        surfaceGradient.setAttribute('id', 'memory-surface-gradient');
        surfaceGradient.setAttribute('x1', '0%');
        surfaceGradient.setAttribute('y1', '0%');
        surfaceGradient.setAttribute('x2', '100%');
        surfaceGradient.setAttribute('y2', '100%');
        [
            { offset: '0%', color: '#081722', opacity: '1' },
            { offset: '45%', color: '#0c2131', opacity: '1' },
            { offset: '100%', color: '#07131d', opacity: '1' },
        ].forEach((stopConfig) => {
            const stop = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
            stop.setAttribute('offset', stopConfig.offset);
            stop.setAttribute('stop-color', stopConfig.color);
            stop.setAttribute('stop-opacity', stopConfig.opacity);
            surfaceGradient.appendChild(stop);
        });
        defs.appendChild(surfaceGradient);

        const vignetteGradient = document.createElementNS('http://www.w3.org/2000/svg', 'radialGradient');
        vignetteGradient.setAttribute('id', 'memory-vignette');
        vignetteGradient.setAttribute('cx', '50%');
        vignetteGradient.setAttribute('cy', '50%');
        vignetteGradient.setAttribute('r', '70%');
        [
            { offset: '0%', color: '#07131d', opacity: '0' },
            { offset: '72%', color: '#07131d', opacity: '0.08' },
            { offset: '100%', color: '#02070b', opacity: '0.42' },
        ].forEach((stopConfig) => {
            const stop = document.createElementNS('http://www.w3.org/2000/svg', 'stop');
            stop.setAttribute('offset', stopConfig.offset);
            stop.setAttribute('stop-color', stopConfig.color);
            stop.setAttribute('stop-opacity', stopConfig.opacity);
            vignetteGradient.appendChild(stop);
        });
        defs.appendChild(vignetteGradient);

        const pattern = document.createElementNS('http://www.w3.org/2000/svg', 'pattern');
        pattern.setAttribute('id', 'memory-grid');
        pattern.setAttribute('width', '44');
        pattern.setAttribute('height', '44');
        pattern.setAttribute('patternUnits', 'userSpaceOnUse');

        const patternPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        patternPath.setAttribute('d', 'M 44 0 L 0 0 0 44');
        patternPath.setAttribute('fill', 'none');
        patternPath.setAttribute('stroke', 'rgba(124, 224, 255, 0.06)');
        patternPath.setAttribute('stroke-width', '1');
        pattern.appendChild(patternPath);
        defs.appendChild(pattern);
        dom.graph.appendChild(defs);

        const baseBackground = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        baseBackground.setAttribute('x', '0');
        baseBackground.setAttribute('y', '0');
        baseBackground.setAttribute('width', String(width));
        baseBackground.setAttribute('height', String(height));
        baseBackground.setAttribute('fill', 'url(#memory-surface-gradient)');
        dom.graph.appendChild(baseBackground);

        const auroraOne = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
        auroraOne.setAttribute('cx', String(width * 0.18));
        auroraOne.setAttribute('cy', String(height * 0.24));
        auroraOne.setAttribute('rx', String(Math.max(180, width * 0.16)));
        auroraOne.setAttribute('ry', String(Math.max(120, height * 0.18)));
        auroraOne.setAttribute('fill', 'rgba(124, 224, 255, 0.09)');
        dom.graph.appendChild(auroraOne);

        const auroraTwo = document.createElementNS('http://www.w3.org/2000/svg', 'ellipse');
        auroraTwo.setAttribute('cx', String(width * 0.76));
        auroraTwo.setAttribute('cy', String(height * 0.68));
        auroraTwo.setAttribute('rx', String(Math.max(260, width * 0.2)));
        auroraTwo.setAttribute('ry', String(Math.max(150, height * 0.2)));
        auroraTwo.setAttribute('fill', 'rgba(255, 185, 66, 0.06)');
        dom.graph.appendChild(auroraTwo);

        const gridOverlay = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        gridOverlay.setAttribute('x', '0');
        gridOverlay.setAttribute('y', '0');
        gridOverlay.setAttribute('width', String(width));
        gridOverlay.setAttribute('height', String(height));
        gridOverlay.setAttribute('fill', 'url(#memory-grid)');
        dom.graph.appendChild(gridOverlay);

        const vignette = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
        vignette.setAttribute('x', '0');
        vignette.setAttribute('y', '0');
        vignette.setAttribute('width', String(width));
        vignette.setAttribute('height', String(height));
        vignette.setAttribute('fill', 'url(#memory-vignette)');
        dom.graph.appendChild(vignette);

        const edgeLayer = document.createElementNS('http://www.w3.org/2000/svg', 'g');
        const nodeLayer = document.createElementNS('http://www.w3.org/2000/svg', 'g');

        visibleEdges.forEach((edge) => {
            const source = positions.get(edge.source);
            const target = positions.get(edge.target);
            if (!source || !target) return;

            const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
            const chainActive = selectedChain ? edge.chainIds?.includes(selectedChain.id) : true;
            const nodeActive = selectedNode ? edge.source === selectedNode.id || edge.target === selectedNode.id : false;
            path.setAttribute('d', edgePath(source, target, edge.type));
            if (edge.type === 'success') {
                path.setAttribute('marker-end', 'url(#memory-arrow-success)');
            } else if (edge.type === 'failure') {
                path.setAttribute('marker-end', 'url(#memory-arrow-failure)');
            } else if (edge.type === 'instruction-reference') {
                path.setAttribute('marker-end', 'url(#memory-arrow-context)');
            } else if (edge.type === 'information-reference') {
                path.setAttribute('marker-end', 'url(#memory-arrow-info)');
            }
            path.dataset.edgeId = edgeId(edge);
            path.addEventListener('contextmenu', (event) => {
                openContextMenu(event, [
                    { label: 'Turn into blue edge', handler: () => setEdgeType(edge, 'success') },
                    { label: 'Turn into red edge', handler: () => setEdgeType(edge, 'failure') },
                    { label: 'Delete edge', handler: () => deleteEdge(edge) },
                ]);
            });
            const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
            title.textContent = edgeTooltip(edge);
            path.appendChild(title);
            path.setAttribute(
                'class',
                [
                    'memory-edge',
                    edge.type === 'success' ? 'is-success' : '',
                    edge.type === 'failure' ? 'is-failure' : '',
                    edge.type === 'instruction-reference' ? 'is-instruction-reference' : '',
                    edge.type === 'information-reference' ? 'is-information-reference' : '',
                    edge.subchain ? 'is-subchain' : '',
                    chainActive || nodeActive ? 'is-active' : '',
                ].filter(Boolean).join(' '),
            );
            edgeLayer.appendChild(path);
        });

        visibleNodes.forEach((node) => {
            const point = positions.get(node.id);
            if (!point) return;

            const radius = node.type === 'summary'
                ? 30
                : node.type === 'instruction'
                    ? 24
                    : 17 + Math.min(7, node.activationCount * 1.3);
            const executionStatus = nodeExecutionStatus(agent, node);
            const chainActive = selectedChain ? node.chainIds?.includes(selectedChain.id) : true;

            const group = document.createElementNS('http://www.w3.org/2000/svg', 'g');
            group.setAttribute(
                'class',
                [
                    'memory-node',
                    `is-${executionStatus.status}-node`,
                    (node.sharedAcrossChains || 0) > 1 ? 'is-shared' : '',
                    chainActive ? 'is-active' : '',
                    state.selectedNodeIds.has(node.id) ? 'is-multi-selected' : '',
                    selectedNode?.id === node.id ? 'is-active' : '',
                    selectedNode?.id === node.id ? 'is-selected' : '',
                    node.type === 'information-output' ? 'is-information-output-node' : '',
                    node.type === 'information-input' ? 'is-information-input-node' : '',
                ].filter(Boolean).join(' '),
            );
            group.setAttribute('transform', `translate(${point.x}, ${point.y})`);
            group.dataset.nodeId = node.id;
            group.addEventListener('pointerdown', (event) => {
                if (event.button !== 0) {
                    return;
                }
                event.stopPropagation();
                if (state.edgeDraft) {
                    return;
                }
                state.dragNode = {
                    pointerId: event.pointerId,
                    nodeId: node.id,
                    startClientX: event.clientX,
                    startClientY: event.clientY,
                    startPoint: point,
                    moved: false,
                };
                try {
                    group.setPointerCapture(event.pointerId);
                } catch {}
            });
            group.addEventListener('pointermove', (event) => {
                if (!state.dragNode || state.dragNode.pointerId !== event.pointerId || state.dragNode.nodeId !== node.id || !state.viewport) {
                    return;
                }
                const rect = dom.graph.getBoundingClientRect();
                const dx = ((event.clientX - state.dragNode.startClientX) / rect.width) * state.viewport.width;
                const dy = ((event.clientY - state.dragNode.startClientY) / rect.height) * state.viewport.height;
                if (Math.abs(dx) > 2 || Math.abs(dy) > 2) {
                    state.dragNode.moved = true;
                    group.setAttribute('transform', `translate(${state.dragNode.startPoint.x + dx}, ${state.dragNode.startPoint.y + dy})`);
                }
            });
            group.addEventListener('pointerup', (event) => {
                if (!state.dragNode || state.dragNode.pointerId !== event.pointerId || state.dragNode.nodeId !== node.id) {
                    return;
                }
                const drag = state.dragNode;
                state.dragNode = null;
                try {
                    group.releasePointerCapture(event.pointerId);
                } catch {}
                if (drag.moved && state.viewport) {
                    const rect = dom.graph.getBoundingClientRect();
                    const dx = ((event.clientX - drag.startClientX) / rect.width) * state.viewport.width;
                    const dy = ((event.clientY - drag.startClientY) / rect.height) * state.viewport.height;
                    state.suppressNodeClickUntil = nowMs() + 180;
                    fireAndReportEdit({
                        type: 'move_node',
                        nodeId: node.id,
                        x: drag.startPoint.x + dx,
                        y: drag.startPoint.y + dy,
                    }, `[VISUALIZER_EDIT] saved node position ${node.label}`);
                }
            });
            group.addEventListener('contextmenu', (event) => {
                if (event.shiftKey) {
                    event.preventDefault();
                    event.stopPropagation();
                    state.edgeDraft = { sourceId: node.id, type: 'success' };
                    setStatus(`Creating blue edge from "${node.label}". Click a target node.`);
                    render();
                    return;
                }
                openContextMenu(event, [
                    { label: 'Edit node', handler: () => openNodeEditor(node) },
                    { label: 'Delete node', handler: () => deleteNode(node) },
                    { label: state.selectedNodeIds.has(node.id) ? 'Unselect for chunk' : 'Select for chunk', handler: () => {
                        if (state.selectedNodeIds.has(node.id)) {
                            state.selectedNodeIds.delete(node.id);
                        } else {
                            state.selectedNodeIds.add(node.id);
                        }
                        render();
                    } },
                    { label: 'Create instruction chunk from selection', handler: createInstructionChunkFromSelection },
                ]);
            });
            group.addEventListener('click', (event) => {
                if (nowMs() < state.suppressNodeClickUntil) {
                    return;
                }
                if (state.edgeDraft) {
                    createEdge(state.edgeDraft.sourceId, node.id, state.edgeDraft.type);
                    return;
                }
                if (event.metaKey || event.ctrlKey) {
                    if (state.selectedNodeIds.has(node.id)) {
                        state.selectedNodeIds.delete(node.id);
                    } else {
                        state.selectedNodeIds.add(node.id);
                    }
                    render();
                    return;
                }
                if (!selectedChain || !node.chainIds?.includes(selectedChain.id)) {
                    state.selectedChainId = node.chainIds?.[0] || state.selectedChainId;
                }
                if (node.type === 'instruction') {
                    state.selectedChainId = node.chainIds?.[0] || state.selectedChainId;
                }
                state.selectedNodeId = node.id;
                render();
            });

            const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
            title.textContent = node.rawCommand || node.detail || node.label;
            group.appendChild(title);

            const aura = createNodeShape(node, 'memory-node-aura', radius + 18);
            aura.setAttribute('fill', nodeVisualColor(node));
            aura.setAttribute('fill-opacity', selectedNode?.id === node.id ? '0.28' : '0.14');
            group.appendChild(aura);

            const ring = createNodeShape(node, 'memory-node-ring', radius + 10);
            group.appendChild(ring);

            const core = createNodeShape(node, 'memory-node-core', radius);
            core.setAttribute('fill', nodeVisualColor(node));
            core.setAttribute('fill-opacity', node.type === 'failure' ? '0.78' : '0.82');
            group.appendChild(core);

            const highlight = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
            highlight.setAttribute('class', 'memory-node-highlight');
            highlight.setAttribute('cx', String(-radius * 0.34));
            highlight.setAttribute('cy', String(-radius * 0.42));
            highlight.setAttribute('r', String(Math.max(4, radius * 0.34)));
            group.appendChild(highlight);

            const visualLabel = node.normalizedVisualLabel || node.label;
            const labelLines = wrapLabel(visualLabel, node.type === 'instruction' ? 22 : 16);
            appendTextLines(group, labelLines, radius + 24, 'memory-node-label');

            const sublabel = document.createElementNS('http://www.w3.org/2000/svg', 'text');
            sublabel.setAttribute('class', 'memory-node-sublabel');
            sublabel.setAttribute('x', '0');
            sublabel.setAttribute('y', String(-radius - 16));
            sublabel.textContent = node.type === 'memory-unit' ? node.category : node.type;
            group.appendChild(sublabel);

            if (node.displayQuantity) {
                const quantityBadge = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
                quantityBadge.setAttribute('class', 'memory-node-quantity-badge');
                quantityBadge.setAttribute('cx', String(radius * 0.54));
                quantityBadge.setAttribute('cy', String(radius * 0.5));
                quantityBadge.setAttribute('r', '12');
                group.appendChild(quantityBadge);

                const quantityText = document.createElementNS('http://www.w3.org/2000/svg', 'text');
                quantityText.setAttribute('class', 'memory-node-quantity-text');
                quantityText.setAttribute('x', String(radius * 0.54));
                quantityText.setAttribute('y', String((radius * 0.5) + 4));
                quantityText.textContent = node.displayQuantity;
                group.appendChild(quantityText);
            }

            nodeLayer.appendChild(group);
        });

        dom.graph.appendChild(edgeLayer);
        dom.graph.appendChild(nodeLayer);
        syncViewport(agent.name, width, height);
    }

    function renderInspector(agent) {
        const selectedChain = getSelectedChain(agent);
        const selectedNode = getSelectedNode(agent);
        const chainView = selectedChain ? buildSelectedChainView(agent, selectedChain) : null;
        const strongestScore = selectedChain?.lastScore == null
            ? 'n/a'
            : `${(selectedChain.lastScore * 100).toFixed(1)}%`;
        const chainTypeLabel = selectedChain?.chainType === 'latest-session'
            ? 'latest session'
            : 'task memory';

        dom.inspector.innerHTML = `
            <section class="memory-panel-card">
                <h3>${escapeHtml(agent.name)} Memory Snapshot</h3>
                <div class="memory-stat-grid">
                    <div class="memory-stat">
                        <span class="memory-stat-value">${agent.chainCount}</span>
                        <span class="memory-stat-label">Task Chains</span>
                    </div>
                    <div class="memory-stat">
                        <span class="memory-stat-value">${agent.memoryUnitCount}</span>
                        <span class="memory-stat-label">Memory Units</span>
                    </div>
                    <div class="memory-stat">
                        <span class="memory-stat-value">${agent.turnCount}</span>
                        <span class="memory-stat-label">Saved Turns</span>
                    </div>
                </div>
                <p class="memory-summary">${escapeHtml(agent.summary || 'No episodic summary saved yet. Task chains will still appear here as they are recorded.')}</p>
                <div class="memory-meta">
                    <span class="memory-pill">snapshot ${escapeHtml(formatDate(state.snapshot.generatedAt))}</span>
                    <span class="memory-pill">depth ${agent.maxDepth}</span>
                    ${agent.lastSender ? `<span class="memory-pill">last sender ${escapeHtml(agent.lastSender)}</span>` : ''}
                </div>
            </section>
            <section class="memory-panel-card">
                <h4>Activation Chains</h4>
                <div class="memory-chain-list">
                    ${agent.chains.length
                        ? agent.chains.map((chain) => `
                            <button class="memory-chain-chip ${chain.id === state.selectedChainId ? 'is-active' : ''}" data-chain-id="${escapeHtml(chain.id)}">
                                <span class="memory-chain-count">${chain.stepCount}</span>
                                <span class="memory-chain-text">${escapeHtml(chain.instruction)}</span>
                            </button>
                        `).join('')
                        : '<div class="memory-empty-copy">No saved task chains yet. Once task memory is recorded, they will appear here as linked neurons.</div>'}
                </div>
            </section>
            ${selectedChain ? `
                <section class="memory-panel-card">
                    <h4>Selected Chain</h4>
                    <div class="memory-detail-grid">
                        <div class="memory-detail-cell">
                            <span class="memory-detail-label">Instruction</span>
                            <div class="memory-detail-value">${escapeHtml(selectedChain.instruction)}</div>
                        </div>
                        <div class="memory-detail-cell">
                            <span class="memory-detail-label">Replay Strength</span>
                            <div class="memory-detail-value">${escapeHtml(strongestScore)}</div>
                        </div>
                        <div class="memory-detail-cell">
                            <span class="memory-detail-label">Recorded</span>
                            <div class="memory-detail-value">${escapeHtml(formatDate(selectedChain.createdAt))}</div>
                        </div>
                        <div class="memory-detail-cell">
                            <span class="memory-detail-label">Replay Count</span>
                            <div class="memory-detail-value">${selectedChain.replayCount}</div>
                        </div>
                        <div class="memory-detail-cell">
                            <span class="memory-detail-label">Source</span>
                            <div class="memory-detail-value">${escapeHtml(chainTypeLabel)}</div>
                        </div>
                        <div class="memory-detail-cell">
                            <span class="memory-detail-label">Visible Nodes</span>
                            <div class="memory-detail-value">${selectedChain.visibleNodeIds?.length || selectedChain.orderedNodeIds?.length || selectedChain.stepCount}</div>
                        </div>
                        <div class="memory-detail-cell">
                            <span class="memory-detail-label">Visible Edges</span>
                            <div class="memory-detail-value">${selectedChain.edgeCount || 0}</div>
                        </div>
                    </div>
                    <div class="memory-step-list" style="margin-top:12px;">
                        ${selectedChain.steps.map((step) => `
                            <button class="memory-step-item ${step.nodeId === state.selectedNodeId ? 'is-selected' : ''}" data-node-id="${escapeHtml(step.nodeId)}">
                                <div class="memory-step-topline">
                                    <span class="memory-step-index">${step.index}</span>
                                    <span class="memory-step-label">${escapeHtml(step.normalizedVisualLabel || step.label)}</span>
                                    <span class="memory-step-category">${escapeHtml(step.category)}</span>
                                </div>
                                ${step.displayQuantity ? `<div class="memory-edge-id">${escapeHtml(step.displayQuantity)}</div>` : ''}
                                <code class="memory-command">${escapeHtml(step.rawCommand)}</code>
                            </button>
                        `).join('')}
                    </div>
                </section>
            ` : ''}
            ${renderSelectedNodePanel(agent, selectedChain, chainView, selectedNode)}
        `;

        dom.inspector.querySelectorAll('[data-chain-id]').forEach((button) => {
            button.addEventListener('click', () => {
                state.selectedChainId = button.dataset.chainId;
                const agentForChain = getSelectedAgent();
                const activeChain = getSelectedChain(agentForChain);
                state.selectedNodeId = activeChain?.instructionNodeId || state.selectedNodeId;
                render();
            });
        });

        dom.inspector.querySelectorAll('[data-node-id]').forEach((button) => {
            button.addEventListener('click', () => {
                state.selectedNodeId = button.dataset.nodeId;
                render();
            });
        });

        const copyNodeButton = dom.inspector.querySelector('[data-copy-node-json]');
        const editNodeButton = dom.inspector.querySelector('[data-edit-selected-node]');
        if (editNodeButton) {
            editNodeButton.addEventListener('click', () => {
                const activeNode = getSelectedNode(getSelectedAgent());
                if (activeNode) {
                    openNodeEditor(activeNode);
                }
            });
        }
        if (copyNodeButton) {
            copyNodeButton.addEventListener('click', async () => {
                const activeNode = getSelectedNode(getSelectedAgent());
                if (!activeNode) {
                    return;
                }
                const rawJson = JSON.stringify(activeNode, null, 2);
                try {
                    await navigator.clipboard.writeText(rawJson);
                    copyNodeButton.textContent = 'Copied';
                } catch {
                    const scratch = document.createElement('textarea');
                    scratch.value = rawJson;
                    scratch.setAttribute('readonly', '');
                    scratch.style.position = 'fixed';
                    scratch.style.opacity = '0';
                    document.body.appendChild(scratch);
                    scratch.select();
                    document.execCommand('copy');
                    document.body.removeChild(scratch);
                    copyNodeButton.textContent = 'Copied';
                }
                window.setTimeout(() => {
                    copyNodeButton.textContent = 'Copy JSON';
                }, 1200);
            });
        }
    }

    function renderAgentOptions() {
        const agents = state.snapshot?.agents || [];
        dom.agentSelect.innerHTML = agents
            .map((agent) => `<option value="${escapeHtml(agent.name)}">${escapeHtml(agent.name)}</option>`)
            .join('');
        if (state.selectedAgentName) {
            dom.agentSelect.value = state.selectedAgentName;
        }
        dom.agentSelect.disabled = agents.length === 0;
        dom.exportButton.disabled = agents.length === 0 || !getSelectedAgent()?.exportGraphMLPath;
        updateFailureEdgeToggle();
    }

    function bindEditorChrome() {
        if (!dom.editorLayer) {
            return;
        }
        dom.editorLayer.querySelectorAll('[data-menu-action]').forEach((button) => {
            button.addEventListener('click', () => {
                const item = state.contextMenu?.items?.[Number(button.dataset.menuAction)];
                state.contextMenu = null;
                render();
                item?.handler?.();
            });
        });
        dom.editorLayer.querySelectorAll('[data-close-editor]').forEach((button) => {
            button.addEventListener('click', () => {
                closeTransientUi();
                render();
            });
        });
        dom.editorLayer.querySelector('[data-node-edit-form]')?.addEventListener('submit', (event) => {
            event.preventDefault();
            try {
                const node = nodeEditPayloadFromForm(event.currentTarget, state.editModal?.node || null);
                if (!node.visualPosition && state.editModal?.position) {
                    node.visualPosition = state.editModal.position;
                }
                closeTransientUi();
                fireAndReportEdit({
                    type: 'upsert_node',
                    node,
                }, `[VISUALIZER_EDIT] saved node ${node.label}`);
            } catch (error) {
                setStatus(error.message, 'error');
            }
        });
        dom.editorLayer.querySelector('[data-clear-chunks]')?.addEventListener('click', () => {
            state.chunkSuggestions = [];
            render();
        });
        dom.editorLayer.querySelectorAll('[data-accept-chunk]').forEach((button) => {
            button.addEventListener('click', () => {
                const suggestion = state.chunkSuggestions[Number(button.dataset.acceptChunk)];
                if (!suggestion) return;
                fireAndReportEdit({
                    type: 'manual_chunk',
                    chunkName: suggestion.name,
                    nodeIds: suggestion.nodeIds,
                    chainId: state.selectedChainId,
                }, `[VISUALIZER_EDIT] saved suggested chunk ${suggestion.name}`);
                state.chunkSuggestions = [];
            });
        });
    }

    function render() {
        renderAgentOptions();
        const agents = state.snapshot?.agents || [];

        if (state.error) {
            dom.layout.hidden = true;
            state.viewport = null;
            updateZoomControls();
            setStatus(`Could not load memory snapshot: ${state.error}`, 'error');
            return;
        }

        if (!agents.length) {
            dom.layout.hidden = true;
            dom.inspector.innerHTML = '';
            dom.graph.replaceChildren();
            state.viewport = null;
            updateZoomControls();
            setStatus('No bot memory files were found yet. Save task memories to light up the visualizer.');
            return;
        }

        const agent = getSelectedAgent();
        if (!agent) {
            dom.layout.hidden = true;
            state.viewport = null;
            updateZoomControls();
            setStatus('Choose an agent to inspect its saved memory graph.');
            return;
        }

        dom.layout.hidden = false;
        const selectedChain = getSelectedChain(agent);
        if (selectedChain) {
            const failureLabel = state.showFailureTerminalEdges ? 'failure terminals visible' : 'failure terminals hidden';
            setStatus(`Showing all ${agent.chainCount} chains for ${agent.name}; highlighting "${selectedChain.instruction}" with ${selectedChain.visibleNodeIds?.length || selectedChain.orderedNodeIds?.length || selectedChain.stepCount} visible nodes and ${selectedChain.edgeCount || 0} executable edges, ${failureLabel}.`);
        } else {
            setStatus(`Rendering ${agent.chainCount} chain${agent.chainCount === 1 ? '' : 's'} for ${agent.name}.`);
        }
        renderGraph(agent);
        renderInspector(agent);
        if (dom.editorLayer) {
            dom.editorLayer.innerHTML = renderEditorChrome();
            bindEditorChrome();
        }
    }

    function init() {
        dom.root = document.getElementById('memoryVisualizer');
        if (!dom.root) {
            return;
        }

        dom.status = document.getElementById('memoryGraphStatus');
        dom.layout = document.getElementById('memoryGraphLayout');
        dom.graph = document.getElementById('memoryGraphSvg');
        dom.inspector = document.getElementById('memoryInspector');
        dom.agentSelect = document.getElementById('memoryAgentSelect');
        dom.reloadButton = document.getElementById('refreshMemoryGraphBtn');
        dom.exportButton = document.getElementById('exportMemoryGraphBtn');
        dom.canvasShell = dom.graph?.closest('.memory-canvas-shell') || null;
        dom.zoomInButton = document.getElementById('memoryZoomInBtn');
        dom.zoomOutButton = document.getElementById('memoryZoomOutBtn');
        dom.zoomFitButton = document.getElementById('memoryZoomFitBtn');
        dom.zoomReadout = document.getElementById('memoryZoomReadout');
        dom.fullscreenButton = document.getElementById('memoryFullscreenBtn');
        dom.failureEdgeToggleButton = document.getElementById('memoryFailureEdgeToggleBtn');
        dom.suggestChunksButton = document.getElementById('memorySuggestChunksBtn');
        dom.editorLayer = document.createElement('div');
        dom.editorLayer.className = 'memory-editor-layer';
        dom.root.appendChild(dom.editorLayer);

        dom.agentSelect.addEventListener('change', () => {
            state.selectedAgentName = dom.agentSelect.value;
            state.selectedChainId = null;
            state.selectedNodeId = null;
            state.selectedNodeIds = new Set();
            syncSelection();
            render();
        });

        dom.reloadButton.addEventListener('click', loadSnapshot);
        dom.exportButton.addEventListener('click', downloadSelectedGraph);
        dom.zoomInButton.addEventListener('click', () => zoomViewport(1.22));
        dom.zoomOutButton.addEventListener('click', () => zoomViewport(1 / 1.22));
        dom.zoomFitButton.addEventListener('click', resetViewport);
        dom.fullscreenButton.addEventListener('click', toggleFullscreen);
        dom.suggestChunksButton?.addEventListener('click', suggestChunks);
        dom.failureEdgeToggleButton?.addEventListener('click', () => {
            state.showFailureTerminalEdges = !state.showFailureTerminalEdges;
            render();
        });
        document.addEventListener('click', (event) => {
            if (state.contextMenu && !event.target.closest?.('.memory-context-menu')) {
                state.contextMenu = null;
                render();
            }
        });
        dom.graph.addEventListener('wheel', (event) => {
            if (!state.viewport) {
                return;
            }
            event.preventDefault();
            zoomViewport(event.deltaY < 0 ? 1.16 : 1 / 1.16, eventViewportOrigin(event));
        }, { passive: false });
        dom.graph.addEventListener('contextmenu', (event) => {
            if (event.target.closest?.('.memory-node') || event.target.closest?.('.memory-edge')) {
                return;
            }
            const point = graphPointFromEvent(event);
            openContextMenu(event, [
                { label: 'Create node', handler: () => openNodeEditor(null, point) },
            ]);
        });
        dom.graph.addEventListener('pointerdown', beginPan);
        dom.graph.addEventListener('pointermove', updatePan);
        dom.graph.addEventListener('pointerup', endPan);
        dom.graph.addEventListener('pointercancel', endPan);
        document.addEventListener('fullscreenchange', updateFullscreenButton);
        document.addEventListener('webkitfullscreenchange', updateFullscreenButton);
        updateZoomControls();
        updateFullscreenButton();
        updateFailureEdgeToggle();
        loadSnapshot();
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
        init();
    }
})();
