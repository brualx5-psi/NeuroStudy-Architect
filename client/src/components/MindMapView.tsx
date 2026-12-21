import React, { useState, useEffect } from 'react';
import ReactFlow, {
  Background,
  Controls,
  ReactFlowProvider,
  getNodesBounds,
  getViewportForBounds,
  useNodesState,
  useEdgesState,
  useNodesInitialized,
  useReactFlow,
  useStore,
  ConnectionLineType
} from 'reactflow';
import 'reactflow/dist/style.css';
import { StudyGuide } from '../types';
import { generateDiagram, isUsageLimitError } from '../services/geminiService';
import { Zap, Download, RefreshCw, Maximize } from './Icons';
import { ActionError } from './ActionError';
import { LimitReason } from '../services/usageLimits';
import { parseMermaidToFlow, getLayoutedElements } from './MindMapUtils';
import { MindMapNode } from './MindMapNode';

interface MindMapViewProps {
  guide: StudyGuide;
  onUpdateGuide: (guide: StudyGuide) => void;
  onUsageLimit?: (reason: LimitReason) => void;
}

const nodeTypes = {
  mindMap: MindMapNode,
};

const MindMapContent: React.FC<MindMapViewProps> = ({ guide, onUpdateGuide, onUsageLimit }) => {
  const [loading, setLoading] = useState(false);
  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);
  const { fitView, getNodes, setViewport, setCenter } = useReactFlow();
  const measured = useNodesInitialized();
  const width = useStore(state => state.width);
  const height = useStore(state => state.height);
  const vertical = width < 560;
  const [imageLoaded, setImageLoaded] = useState(false);
  const [failed, setFailed] = useState(false);

  // Inicializa grafo se houver código
  useEffect(() => {
    if (guide.diagramCode) {
      const { nodes: initialNodes, edges: initialEdges } = parseMermaidToFlow(guide.diagramCode);
      const { nodes: layoutedNodes, edges: layoutedEdges } = getLayoutedElements(initialNodes, initialEdges, vertical);
      setNodes(layoutedNodes);
      setEdges(layoutedEdges);
    } else {
      setNodes([]);
      setEdges([]);
    }
  }, [guide.diagramCode, vertical]);

  const handleGenerate = async () => {
    setFailed(false);
    setLoading(true);
    try {
      // Build rich description from guide content
      const concepts = guide.coreConcepts?.map(c => c.concept).slice(0, 6) || [];
      const overview = (guide.overview || '').replace(/\s+/g, ' ').slice(0, 240);
      const description = JSON.stringify({
        subject: guide.subject,
        concepts,
        overview: [overview, ...guide.coreConcepts.map(c => c.definition)].join(' · ').slice(0, 1100)
      });

      // Backend retorna { code, url }
      // O 'code' é o código Mermaid que vamos parsear
      const { url, code } = await generateDiagram(description);
      const { edges: generatedEdges } = parseMermaidToFlow(code || '');
      if (!generatedEdges.length || generatedEdges.some(edge => !edge.label)) throw new Error('Mapa sem relações rotuladas.');

      // Salva ambos. Se code falhar, temos url como backup
      onUpdateGuide({ ...guide, diagramUrl: url, diagramCode: code });

    } catch (e) {
      if (isUsageLimitError(e)) {
        onUsageLimit?.(e.reason as LimitReason);
      } else {
        console.error(e);
        setFailed(true);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!measured || !guide.diagramCode || width < 2 || height < 2) return;
    const frame = requestAnimationFrame(() => {
      const currentNodes = getNodes();
      if (!currentNodes.length) return;
      const viewport = getViewportForBounds(getNodesBounds(currentNodes), width, height, 0.12, 1.1, 0.12);
      if (viewport.zoom >= 0.75) setViewport(viewport);
      else {
        const root = currentNodes[0];
        setCenter(root.position.x + (root.width ?? 164) / 2, root.position.y + (root.height ?? 76) / 2, { zoom: 0.95 });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [guide.diagramCode, measured, width, height, getNodes, setViewport, setCenter]);

  const handleDownloadImage = async () => {
    // Se estiver usando modo interativo, idealmente usaríamos html-to-image
    // Simplificação: Se tiver URL de imagem gerada pelo backend, baixa ela (alta qualidade)
    // Se não, alerta que só screenshot (React Flow export é complexo sem lib extra)

    if (guide.diagramUrl) {
      try {
        const response = await fetch(guide.diagramUrl);
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `mapa-mental-${guide.subject.toLowerCase().replace(/\s/g, '-')}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
      } catch (error) {
        console.error('Download failed:', error);
        alert('Erro ao baixar imagem original.');
      }
    } else {
      alert('Modo interativo: Para baixar, use a captura de tela do seu dispositivo por enquanto (Recurso de exportação HD em breve).');
    }
  };

  // Only show interactive mode if we were able to parse nodes from Mermaid.
  const showInteractive = !!guide.diagramCode && nodes.length > 0;
  const showStatic = !showInteractive && !!guide.diagramUrl;
  const showEmpty = !showInteractive && !showStatic;
  const missingLabels = (showInteractive && (!edges.length || edges.some(edge => !edge.label))) || showStatic;

  return (
    <div className="w-full min-w-0">
      {failed && <ActionError message="Não foi possível gerar o mapa mental agora." onRetry={handleGenerate} onDismiss={() => setFailed(false)} />}
      <div className="w-full h-full max-w-[1600px] bg-white rounded-2xl shadow-lg border border-gray-200 flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 bg-white p-3 sm:p-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gradient-to-br from-purple-500 to-indigo-600 text-white rounded-xl shadow-lg shadow-purple-200">
              <Zap className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-2xl font-bold text-gray-900">Mapa Mental Interativo</h2>
              <p className="text-sm text-gray-600">Relações entre os conceitos do roteiro</p>
            </div>
          </div>
          <div className="flex gap-2">
            {showInteractive && <button type="button" onClick={() => fitView({ padding: 0.12, minZoom: 0.12, maxZoom: 1.3, duration: 200 })}
              aria-label="Enquadrar mapa" title="Enquadrar mapa" className="grid min-h-10 w-10 place-items-center rounded-lg border border-gray-200">
              <Maximize className="h-4 w-4" />
            </button>}
            <button
              onClick={handleGenerate}
              disabled={loading}
              className="px-4 py-2 bg-purple-50 text-purple-700 border border-purple-200 hover:bg-purple-100 rounded-lg text-sm font-bold transition-all flex items-center gap-2 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              {loading ? 'Gerando…' : showInteractive || showStatic ? 'Regerar mapa' : 'Gerar mapa'}
            </button>
            {(showInteractive || showStatic) && (
              <button
                onClick={handleDownloadImage}
                className="px-4 py-2 bg-indigo-600 text-white hover:bg-indigo-700 rounded-lg text-sm font-bold transition-all flex items-center gap-2 shadow-md"
              >
                <Download className="w-4 h-4" />
                Baixar
              </button>
            )}
          </div>
        </div>
        {missingLabels && <p className="border-b border-gray-100 px-4 py-2 text-sm text-gray-700">Este mapa foi criado sem todos os rótulos. Use “Regerar mapa” para incluir as relações.</p>}

        {/* Content Area */}
        <div className="relative h-[min(56dvh,37rem)] min-h-56 bg-slate-50 overflow-hidden">

          {showInteractive && (
            <div className="absolute inset-0 z-0">
              <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                nodeTypes={nodeTypes}
                connectionLineType={ConnectionLineType.SmoothStep}
                attributionPosition="bottom-right"
                minZoom={0.12}
              >
                <Background color="#e2e8f0" gap={20} size={1} />
                <Controls showInteractive={false} showFitView={false} className="bg-white border border-gray-200 shadow-md rounded-lg p-1" />
              </ReactFlow>

              <div className="absolute bottom-6 right-6 bg-white px-4 py-2 rounded-lg text-xs text-stone-500 border border-stone-200 shadow-sm pointer-events-none">
                Dica: Arraste para navegar • Scroll para zoom
              </div>
            </div>
          )}

          {showStatic && !loading && (
            <div className="w-full h-full flex items-center justify-center p-8">
              <img
                src={guide.diagramUrl}
                alt="Mapa Mental Estático"
                className={`max-w-full max-h-full object-contain shadow-2xl rounded-xl transition-all duration-500 ${imageLoaded ? 'opacity-100' : 'opacity-0'}`}
                onLoad={() => setImageLoaded(true)}
              />
            </div>
          )}

          {showEmpty && !loading && (
            <div className="absolute inset-0 grid place-items-center overflow-y-auto p-4 text-center text-gray-700">
              Use o mapa para visualizar como as ideias do roteiro se relacionam.
            </div>
          )}

          {loading && (
            <div className="absolute inset-0 bg-white/80 backdrop-blur-sm flex flex-col items-center justify-center z-50">
              <RefreshCw className="w-12 h-12 text-purple-600 animate-spin mb-4" />
              <p className="text-purple-900 font-bold text-lg">Desenhando conexões neurais...</p>
              <p className="text-purple-600/70 text-sm">Criando estrutura otimizada para foco</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// Wrapper necessário para usar ReactFlow hooks
export const MindMapView: React.FC<MindMapViewProps> = (props) => (
  <ReactFlowProvider>
    <MindMapContent {...props} />
  </ReactFlowProvider>
);
