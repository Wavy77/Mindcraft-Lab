import { blobHighlightCommand, patchHighlightCommand, rootFromBlobId } from './blob-highlight-command.js';
import { mountSpatialGraph } from './spatial-graph-view.js';
import { addLearningExamples } from './learning.js';
import { mountGraphletRanking, mountSimilarGraphLibrary } from './similar-graph-library.js';

const PAGE_SIZE = 12;
const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });

export function mountBlobMotifMonitor(panel) {
  const select = selector => panel.querySelector(selector);
  const analyze = select('[data-motif-analyze]');
  const live = select('[data-motif-live]');
  const status = select('[data-motif-status]');
  const stats = select('[data-motif-stats]');
  const recordingStatus = select('[data-motif-recording]');
  const copyStatus = select('[data-motif-copy-status]');
  const manualCommand = select('[data-motif-command]');
  const blobSection = select('[data-motif-blobs]');
  const patchSection = select('[data-motif-patches]');
  const resetPatches = select('[data-patches-reset]');
  const list = select('[data-motif-list]');
  const more = select('[data-motif-more]');
  const open = new Set();
  let visible = false, timer, request, data, changing = false, shown = PAGE_SIZE;
  let rendered = '', failure = '', selectedComponent = null;

  function copyButton(label, command) {
    const button = el('button', label);
    button.type = 'button';
    button.disabled = !command;
    if (command) button.title = command;
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(command);
        manualCommand.hidden = true;
        copyStatus.textContent = 'Highlight command copied.';
      } catch {
        copyStatus.textContent = 'Select and copy this highlight command.';
        manualCommand.value = command;
        manualCommand.hidden = false;
        manualCommand.select();
      }
    });
    return button;
  }

  const spatialGraph = mountSpatialGraph(select('[data-spatial-graph]'), copyButton, addLearningExamples);
  const library = mountSimilarGraphLibrary(select('[data-similar-library]'));
  const ranking = mountGraphletRanking(select('[data-graphlet-ranking]'));

  function renderBlobs(result) {
    const blobs = result?.blobs ?? [];
    blobSection.hidden = !blobs.length;
    blobSection.querySelector('summary').textContent = `World blobs and edges (${blobs.length})`;
    const context = new Set(result?.contextBlobIds);
    blobSection.querySelector('ul').replaceChildren(...blobs.map(blob => {
      const { x, y, z } = blob.anchor;
      const row = el('li', '');
      const isEdge = blob.kind === 'edge';
      row.append(el('code', `${blob.blockId} [${x}, ${y}, ${z}] · ${isEdge ? 'edge' : 'blob'} · ${blob.voxelCount} blocks${context.has(blob.id) ? ' · ground context' : ''}${blob.observedThisFrame === false ? ' · remembered' : ''}`),
        isEdge ? copyButton('Copy edge highlight', patchHighlightCommand(result.dimension, blob.preview))
          : copyButton('Copy blob highlight', blobHighlightCommand(result.dimension, [blob.anchor])));
      if (result.gridPatches?.some(patch => patch.worldComponentIds.includes(blob.id))) {
        const button = el('button', 'Show grid patches');
        button.type = 'button';
        button.onclick = () => {
          selectedComponent = blob.id;
          renderGridPatches(result);
          patchSection.open = true;
          patchSection.scrollIntoView({ block: 'nearest' });
        };
        row.append(button);
      }
      return row;
    }));
  }

  function renderGridPatches(result) {
    const patches = (result?.gridPatches ?? []).filter(patch => !selectedComponent || patch.worldComponentIds.includes(selectedComponent));
    patchSection.hidden = !result;
    patchSection.querySelector('summary').textContent = `Grid patches (${patches.length})`;
    resetPatches.hidden = !selectedComponent;
    patchSection.querySelector('ul').replaceChildren(...(patches.length ? patches.map(patch => {
      const row = el('li', '');
      const label = patch.kind === 'edge' ? `${patch.axis} edge` : 'area patch';
      row.append(el('code', `${patch.blockId} · ${label} · ${patch.voxelCount} distinct blocks · ${patch.worldComponentIds.length} world components`),
        copyButton('Copy patch highlight', patchHighlightCommand(result.dimension, patch.preview)));
      return row;
    }) : [el('li', 'No matching grid patches in this view.')]));
  }

  function renderList(result) {
    const patterns = result?.patterns ?? [];
    const blobsById = new Map((result?.blobs ?? []).map(blob => [blob.id, blob]));
    const blobLabel = id => {
      const blob = blobsById.get(id);
      return blob ? `${blob.blockId}@${blob.anchor.x},${blob.anchor.y},${blob.anchor.z}` : id;
    };
    more.hidden = patterns.length <= shown;
    if (!patterns.length) {
      list.replaceChildren(...(result ? [el('p', 'No recurring graphs in this view.')] : []));
      return;
    }
    list.replaceChildren(...patterns.slice(0, shown).map(pattern => {
      const key = `${pattern.matchType}:${pattern.key}`;
      const item = el('details', '');
      item.open = open.has(key);
      const type = pattern.matchType === 'attributed' ? 'Material and shape' : 'Relations';
      const names = pattern.nodes.map((node, i) => node ? node.blockId : `Blob ${i + 1}`);
      item.append(el('summary', `${type} · ${names.join(' / ')} · ${pattern.support} copies (${pattern.exactSupport} exact)`));
      const edges = el('ul', '');
      for (const edge of pattern.edges) edges.append(el('li', `Blob ${edge.from + 1} → ${edge.direction} + ${edge.distance} → Blob ${edge.to + 1}`));
      item.append(edges);
      const matches = el('ol', '');
      for (const occurrence of pattern.occurrences) {
        const diff = occurrence.difference;
        const change = diff ? ` · ${blobLabel(diff.from)} → ${blobLabel(diff.to)} is ${diff.observedDistance}, expected ${diff.expectedDistance}` : '';
        const row = el('li', '');
        const roots = occurrence.nodeIds.map(id => blobsById.get(id)?.anchor ?? rootFromBlobId(id));
        row.append(el('span', occurrence.nodeIds.map(blobLabel).join(' / ') + change),
          copyButton('Copy graph highlight', blobHighlightCommand(result.dimension, roots, pattern.edges)));
        matches.append(row);
      }
      item.append(matches);
      item.addEventListener('toggle', () => {
        if (item.open) open.add(key);
        else open.delete(key);
      });
      return item;
    }));
  }

  function render() {
    library.update(data?.graphletRevision, data?.libraryError);
    ranking.update(data?.graphletRevision);
    const processing = ['waiting', 'processing'].includes(data?.state);
    analyze.disabled = changing || data?.live === true || processing;
    live.disabled = changing;
    live.setAttribute('aria-pressed', String(data?.manualLive === true));
    status.textContent = failure || data?.error || ({ waiting: 'Waiting for a fresh Andy view…', processing: 'Analyzing…',
      ready: data?.live ? 'Live view' : 'Analyzed snapshot', stale: 'Waiting for a newer view' }[data?.state] ?? 'Off');
    const recording = data?.recording;
    recordingStatus.title = recording?.fileName ?? '';
    recordingStatus.textContent = recording?.error || (recording?.savedFrames
      ? `Short-term memory · ${recording.savedFrames} saved ${recording.savedFrames === 1 ? 'analysis' : 'analyses'}`
      : recording?.pending ? 'Saving analysis to short-term memory…' : '');
    const result = data?.result;
    const blobSummary = result?.memory ? `${result.frameBlobCount} blobs in view · ${result.blobCount} remembered blobs` : `${result?.blobCount} blobs`;
    const featureSummary = result?.edgeCount !== undefined
      ? ` · ${result.edgeCount} edges · ${result.singleBlockCount} single-block observations` : '';
    const memorySummary = result?.memory
      ? ` · ${result.memory.observedBlocks} remembered blocks · ${result.memory.mergedCount} merges · ${result.memory.worldEdges.length} tracked boundaries`
      : '';
    stats.textContent = result
      ? `Sample ${result.sampleId} · ${blobSummary}${featureSummary} · ${result.patterns.length} recurring graphs · ${result.processingMs} ms · ${data.skippedSamples} skipped · ${result.contextBlobIds.length ? 'Ground detected' : 'No ground tagged'}${result.truncated ? ' · Candidate limit reached' : ''}${memorySummary}`
      : data?.live ? `${data.skippedSamples} skipped` : '';
    const frame = result ? JSON.stringify([result.contextId, result.sampleId, result.observedAtMs]) : '';
    if (rendered !== frame) {
      rendered = frame;
      const keys = new Set(result?.patterns.map(pattern => `${pattern.matchType}:${pattern.key}`));
      for (const key of open) if (!keys.has(key)) open.delete(key);
      if (!result?.blobs.some(blob => blob.id === selectedComponent)) selectedComponent = null;
      spatialGraph.update(result);
      renderBlobs(result);
      renderGridPatches(result);
      renderList(result);
    }
  }

  function cancelRequest() {
    clearTimeout(timer);
    const previous = request;
    request = null;
    previous?.abort();
  }

  async function sync(action) {
    cancelRequest();
    if (!visible || document.hidden) return;
    const controller = new AbortController();
    request = controller;
    changing = Boolean(action);
    failure = '';
    render();
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const options = action ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(action) } : {};
      const response = await fetch('/api/blob-motifs', { ...options, cache: 'no-store', signal: controller.signal });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || 'Recurring graphs unavailable.');
      if (request === controller) data = payload;
    } catch (error) {
      if (request === controller) failure = error.name === 'AbortError' ? 'Recurring graph request timed out.' : error.message;
    } finally {
      clearTimeout(timeout);
      if (request === controller) {
        request = null;
        changing = false;
        render();
        if (data?.live || data?.recording?.pending || ['waiting', 'processing'].includes(data?.state)) timer = setTimeout(sync, 500);
      }
    }
  }

  analyze.addEventListener('click', () => sync({ operation: 'analyze' }));
  resetPatches.addEventListener('click', () => { selectedComponent = null; renderGridPatches(data?.result); });
  live.addEventListener('click', () => sync({ operation: 'set_live', enabled: !data?.manualLive }));
  more.addEventListener('click', () => { shown += PAGE_SIZE; renderList(data?.result); });
  function updateVisibility() {
    const shown = visible && !document.hidden;
    library.setVisible(shown);
    ranking.setVisible(shown);
    if (shown) void sync();
    else cancelRequest();
  }
  document.addEventListener('visibilitychange', updateVisibility);
  return { setVisible(next) {
    if (visible === next) return;
    visible = next;
    updateVisibility();
  } };
}
