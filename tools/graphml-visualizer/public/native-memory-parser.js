(() => {
  function parse(snapshot, decorateNode, decorateEdge) {
    if (snapshot.schema !== 'native_memory_view_v1') throw new Error('Unsupported native memory schema');
    const nodes = snapshot.nodes.map(({ id, ...values }) => ({
      group: 'nodes', data: decorateNode(id, values, { ...values, revision: snapshot.revision }),
    }));
    const edges = snapshot.edges.map(edge => ({ group: 'edges', data: decorateEdge(edge) }));
    const depths = nodes.map(node => node.data.depthValue).filter(Number.isFinite);
    return {
      id: 'native-memory', filename: 'Andy native memory', path: snapshot.source_path,
      source: 'native-memory', revision: snapshot.revision, nodes, edges,
      nodeCount: nodes.length, edgeCount: edges.length,
      types: [...new Set(nodes.map(node => node.data.type))].sort(),
      categories: [...new Set(nodes.map(node => node.data.category).filter(Boolean))].sort(),
      minDepth: depths.length ? Math.min(...depths) : null,
      maxDepth: depths.length ? Math.max(...depths) : null,
      metadata: { label: 'Andy native procedural memory',
        summary: 'Native definitions and runtime procedure expansion. Running-process revision is not published.',
        chain_count: snapshot.chain_count, generated_at: snapshot.loaded_at, turn_count: '' },
      rawAttributes: { revision: snapshot.revision, runtime_revision: snapshot.runtime_revision,
        source: snapshot.source_path, read_only: true },
    };
  }
  window.NativeMemoryParser = { parse };
})();
