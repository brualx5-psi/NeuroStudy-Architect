import { Node, Edge, Position } from 'reactflow';
import dagre from 'dagre';

const NODE_WIDTH = 164;
const NODE_HEIGHT = 76;
const NODE_SPEC = '(\\w+)(?:\\s*(?:\\[([^\\]]+)\\]|\\(([^)]+)\\)))?';

export const parseMermaidToFlow = (mermaidCode: string): { nodes: Node[], edges: Edge[] } => {
    const definitions = new Map<string, string>();
    const edges: Edge[] = [];
    const connected = new Set<string>();
    const spec = new RegExp(NODE_SPEC, 'g');
    const arrow = /\s*(?:-->\s*(?:\|([^|]+)\|)?|--\s+([^>]+?)\s*-->|---|==>\s*(?:\|([^|]+)\|)?|-\.\s*([^>]*?)\s*\.->)\s*/g;

    for (const line of mermaidCode.split(/[\n;]/).map(item => item.trim())) {
        if (!line || /^(?:graph|flowchart|subgraph|end|classDef|class|style|linkStyle|direction)\b|^%%/i.test(line)) continue;
        const links = [...line.matchAll(arrow)];
        const segments = links.length ? [
            line.slice(0, links[0].index),
            ...links.map((link, i) => line.slice(link.index! + link[0].length, links[i + 1]?.index ?? line.length)),
        ] : [line];
        const ids = segments.map(segment => {
            const match = [...segment.matchAll(spec)][0];
            if (!match) return undefined;
            const label = (match[2] || match[3])?.replace(/^["']|["']$/g, '');
            if (label || !definitions.has(match[1])) definitions.set(match[1], label || match[1]);
            return match[1];
        });
        links.forEach((link, i) => {
            const source = ids[i], target = ids[i + 1];
            if (!source || !target) return;
            connected.add(source);
            connected.add(target);
            const label = (link[1] || link[2] || link[3] || link[4])?.trim().replace(/^["']|["']$/g, '');
            edges.push({
                id: `edge-${edges.length}`, source, target, label,
                labelStyle: { fill: '#1c1917', fontWeight: 700, fontSize: 14 },
                labelBgStyle: { fill: '#fff', fillOpacity: 1 },
                style: { stroke: '#64748b', strokeWidth: 2 },
            });
        });
    }

    const ids = connected.size ? [...connected] : [...definitions.keys()].slice(0, 1);
    const nodes: Node[] = ids.map((id, index) => ({
        id, type: 'mindMap', data: { label: definitions.get(id), level: index === 0 ? 0 : 1 },
        position: { x: 0, y: 0 },
    }));
    return { nodes, edges };
};

export const getLayoutedElements = (nodes: Node[], edges: Edge[], vertical = false) => {
    const graph = new dagre.graphlib.Graph();
    graph.setDefaultEdgeLabel(() => ({}));
    graph.setGraph({ rankdir: vertical ? 'TB' : 'LR', ranksep: vertical ? 48 : 60, nodesep: 24 });
    nodes.forEach(node => graph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT }));
    edges.forEach(edge => graph.setEdge(edge.source, edge.target, {
        width: Math.min(135, String(edge.label ?? '').length * 7), height: edge.label ? 16 : 0,
    }));
    dagre.layout(graph);

    return { edges, nodes: nodes.map(node => {
        const center = graph.node(node.id);
        return {
            ...node,
            data: { ...node.data, vertical },
            position: { x: center.x - NODE_WIDTH / 2, y: center.y - NODE_HEIGHT / 2 },
        };
    }) };
};
