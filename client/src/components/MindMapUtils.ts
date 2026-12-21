
import { Node, Edge, Position } from 'reactflow';
import dagre from 'dagre';

// Paleta categorica dos nos. Liderada pelo teal da marca; tons escolhidos para
// permanecerem distinguiveis entre si sobre o fundo papel (#fdfbf7).
const COLORS = [
    { bg: '#0f766e', border: '#115e59', text: '#ffffff' }, // Teal (Central)
    { bg: '#15803d', border: '#166534', text: '#ffffff' }, // Verde
    { bg: '#b45309', border: '#92400e', text: '#ffffff' }, // Ambar
    { bg: '#57534e', border: '#44403c', text: '#ffffff' }, // Pedra
    { bg: '#b91c1c', border: '#991b1b', text: '#ffffff' }, // Vermelho
    { bg: '#be185d', border: '#9d174d', text: '#ffffff' }, // Rosa
    { bg: '#0e7490', border: '#155e75', text: '#ffffff' }, // Ciano
];

const NODE_WIDTH = 180;
const NODE_HEIGHT = 80;

// Extrai nós e conexões de uma string Mermaid simples
// Suporta: A[Label] --> B[Label]
//          A --> B
export const parseMermaidToFlow = (mermaidCode: string): { nodes: Node[], edges: Edge[] } => {
    const nodes: Record<string, Node> = {};
    const edges: Edge[] = [];
    const lines = mermaidCode.split('\n');

    // Regex para capturar padrões: ID[Label] ou ID
    // Ex: "A[Inteligência Artificial]"
    const nodeRegex = /([a-zA-Z0-9_]+)\s*(?:\[(.+?)\]|\((.+?)\))?/;

    // Regex para conexões: A --> B
    // const connectionRegex = /([a-zA-Z0-9_]+)\s*-+>\s*([a-zA-Z0-9_]+)/; // Simples
    // Mais robusto para capturar labels juntos com conexoes na mesma linha

    let colorIndex = 1; // 0 é central
    const rootId = 'root'; // Tentativa de identificar root

    lines.forEach(line => {
        line = line.trim();
        if (!line || line.startsWith('graph') || line.startsWith('%%')) return;

        if (line.includes('-->') || line.includes('---')) {
            const parts = line.split(/[-=]+>/); // Split por setas
            if (parts.length >= 2) {
                let sourceRaw = parts[0].trim();
                let targetRaw = parts[1].trim();

                // Handle Mermaid labeled arrows: A -->|label| B
                const label = targetRaw.match(/^\|([^|]+)\|/)?.[1]?.trim();
                sourceRaw = sourceRaw.replace(/\|[^|]*\|\s*$/g, '').trim();
                targetRaw = targetRaw.replace(/^\|[^|]*\|\s*/g, '').trim();

                const sourceMatch = sourceRaw.match(nodeRegex);
                const targetMatch = targetRaw.match(nodeRegex);

                if (sourceMatch && targetMatch) {
                    const sourceId = sourceMatch[1];
                    const sourceLabel = (sourceMatch[2] || sourceMatch[3] || sourceId).replace(/["']/g, '');

                    const targetId = targetMatch[1];
                    const targetLabel = (targetMatch[2] || targetMatch[3] || targetId).replace(/["']/g, '');

                    // Helper cria nó
                    const addNode = (id: string, label: string) => {
                        if (!nodes[id]) {
                            // Tenta detectar se é nó raiz (geralmente o primeiro ou tem muitas conexões de saída)
                            // Logica simplificada: Ordem de aparecimento
                            const isRoot = Object.keys(nodes).length === 0;

                            // Determina cor
                            let styleIdx = isRoot ? 0 : colorIndex % (COLORS.length - 1) + 1;
                            if (isRoot) {/* Mantem 0 */ }
                            else {
                                // Se este nó é filho direto do root, ganha nova cor. Se é neto, herda?
                                // Simplificação: Random colors para filhos
                                colorIndex++;
                            }

                            nodes[id] = {
                                id,
                                type: 'mindMap', // Nosso tipo custom
                                data: { label, level: isRoot ? 0 : 1 },
                                position: { x: 0, y: 0 }, // Será calculado pelo Dagre
                            };
                        } else {
                            // Atualiza label se achou uma melhor agora
                            if (label !== id && nodes[id].data.label === id) {
                                nodes[id].data.label = label;
                            }
                        }
                    };

                    addNode(sourceId, sourceLabel);
                    addNode(targetId, targetLabel);

                    edges.push({
                        id: `e${sourceId}-${targetId}`,
                        source: sourceId,
                        target: targetId,
                        type: 'default', // Bezier curvo (orgânico)
                        label,
                        labelStyle: { fill: '#1c1917', fontWeight: 600, fontSize: 13 },
                        labelBgStyle: { fill: '#fff', fillOpacity: 0.94 },
                        style: { stroke: '#94a3b8', strokeWidth: 3 },
                    });
                }
            }
        }
    });

    return { nodes: Object.values(nodes), edges };
};

export const getLayoutedElements = (nodes: Node[], edges: Edge[]) => {
    const dagreGraph = new dagre.graphlib.Graph();
    dagreGraph.setDefaultEdgeLabel(() => ({}));

    dagreGraph.setGraph({ rankdir: 'LR', ranksep: 90 }); // Left to Right layout (Mind Map style)

    nodes.forEach((node) => {
        dagreGraph.setNode(node.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
    });

    edges.forEach((edge) => {
        dagreGraph.setEdge(edge.source, edge.target, { width: Math.min(150, (String(edge.label || '').length * 7)), height: 16 });
    });

    dagre.layout(dagreGraph);

    const layoutedNodes = nodes.map((node) => {
        const nodeWithPosition = dagreGraph.node(node.id);

        // Assign colors based on clusters/branches logic roughly
        // Se o nó for root (level 0), cor azul.
        // Filhos diretos do root ganham cores diferentes.
        // Netos herdam cor do pai. (Complexo sem percorrer árvore).
        // Vou usar cores simples cíclicas na criação por enquanto.

        // Ajuste fino para centralizar
        node.targetPosition = Position.Left;
        node.sourcePosition = Position.Right;

        // We are shifting the dagre node position (anchor=center center) to the top left
        // so it matches the React Flow node anchor point (top left).
        return {
            ...node,
            position: {
                x: nodeWithPosition.x - NODE_WIDTH / 2,
                y: nodeWithPosition.y - NODE_HEIGHT / 2,
            },
        };
    });

    return { nodes: layoutedNodes, edges };
};
