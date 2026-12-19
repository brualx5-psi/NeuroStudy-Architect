import { ActionError } from './ActionError';
import React, { useEffect, useMemo, useState } from 'react';
import { StudySource, InputType } from '../types';
import { X, FileText, Globe, Video, Image as ImageIcon } from './Icons';
import { fetchLinkPreview, LinkPreview } from '../services/previewService';

const base64ToBlob = (base64: string, mimeType: string): Blob => {
  // Remove data-uri prefix se vier junto
  const raw = base64.startsWith('data:') ? base64.split(',')[1] : base64;
  const byteCharacters = atob(raw);
  const byteNumbers = new Array(byteCharacters.length);
  for (let i = 0; i < byteCharacters.length; i++) {
    byteNumbers[i] = byteCharacters.charCodeAt(i);
  }
  const byteArray = new Uint8Array(byteNumbers);
  return new Blob([byteArray], { type: mimeType });
};

interface SourcePreviewModalProps {
  source: StudySource;
  onClose: () => void;
}

export const SourcePreviewModal: React.FC<SourcePreviewModalProps> = ({ source, onClose }) => {
  const [previewAttempt, setPreviewAttempt] = useState(0);
  const [preview, setPreview] = useState<LinkPreview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // Evita usar data:URI gigante no iframe (muitos browsers falham/ficam em branco em PDFs grandes).
  // Blob URL é mais estável e funciona ao reabrir o modal.
  const pdfObjectUrl = useMemo(() => {
    if (source.type !== InputType.PDF) return null;
    try {
      const mime = source.mimeType || 'application/pdf';
      const blob = base64ToBlob(source.content, mime);
      return URL.createObjectURL(blob);
    } catch {
      return null;
    }
    // Recria quando a fonte mudar
  }, [source.type, source.content, source.mimeType]);

  useEffect(() => {
    return () => {
      if (pdfObjectUrl) URL.revokeObjectURL(pdfObjectUrl);
    };
  }, [pdfObjectUrl]);

  useEffect(() => {
    const isLink = source.type === InputType.URL || source.type === InputType.DOI;
    if (!isLink) {
      setPreview(null);
      setPreviewLoading(false);
      setPreviewError(null);
      return;
    }

    let active = true;
    setPreviewLoading(true);
    setPreviewError(null);
    fetchLinkPreview(source.content, source.type, source.name)
      .then((data) => {
        if (!active) return;
        setPreview(data);
      })
      .catch((error) => {
        if (!active) return;
        console.error('[source.preview]', error);
        setPreviewError('Não conseguimos carregar a prévia. Confira se a fonte está acessível.');
      })
      .finally(() => {
        if (!active) return;
        setPreviewLoading(false);
      });

    return () => {
      active = false;
    };
  }, [source, previewAttempt]);

  const getPreviewPdfLabel = () => {
    const metadata = source.pdfPageSelection;
    if (!metadata) return 'Visualizando PDF';
    const count = metadata.processedPageCount || metadata.selectedPageCount || metadata.originalPageCount;
    if (metadata.mode === 'all' || !metadata.isPageSelectionApplied) {
      return `Visualizando PDF completo${count ? ` • ${count} página(s)` : ''}`;
    }
    return `Visualizando PDF recortado${count ? ` • ${count} página(s)` : ''}${metadata.pageRanges ? ` • páginas ${metadata.pageRanges}` : ''}`;
  };

  const renderContent = () => {
    switch (source.type) {
      case InputType.PDF: {
        const fallbackDataUri = source.content.startsWith('data:')
          ? source.content
          : `data:application/pdf;base64,${source.content}`;

        const src = pdfObjectUrl || fallbackDataUri;

        return (
          <div className="h-full flex flex-col gap-2">
            <div className="shrink-0 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
              <p className="font-bold">{getPreviewPdfLabel()}</p>
              <p>O preview abre na 1ª página; role dentro do PDF para ver as demais páginas salvas.</p>
            </div>
            <iframe
              src={src}
              className="w-full flex-1 min-h-0 rounded-lg border border-gray-200"
              title="PDF Preview"
            />
          </div>
        );
      }

      case InputType.IMAGE:
        const imgSrc = source.content.startsWith('data:')
          ? source.content
          : `data:${source.mimeType || 'image/png'};base64,${source.content}`;
        return (
          <div className="flex items-center justify-center h-full bg-gray-100 rounded-lg overflow-auto p-4">
            <img
              src={imgSrc}
              alt={source.name}
              className="max-w-full max-h-full object-contain shadow-lg"
            />
          </div>
        );

      case InputType.VIDEO:
        // Nota: Videos base64 podem ser pesados, mas mantendo a lógica atual:
        const videoSrc = source.content.startsWith('data:')
          ? source.content
          : `data:${source.mimeType || 'video/mp4'};base64,${source.content}`;
        return (
          <div className="flex items-center justify-center h-full bg-black rounded-lg">
            <video controls className="max-w-full max-h-full">
              <source src={videoSrc} type={source.mimeType || 'video/mp4'} />
              Seu navegador não suporta a tag de vídeo.
            </video>
          </div>
        );

      case InputType.URL:
      case InputType.DOI:
        // Função para detectar se é um DOI (ex: 10.1038/s41586-020-2649-2)
        const isDOI = (text: string) => /^10\.\d{4,}\/[^\s]+$/i.test(text.trim());

        // Função para converter DOI para URL
        const doiToUrl = (doi: string) => `https://doi.org/${doi.trim()}`;

        // Extrai domínio da URL para mostrar
        const getDomain = (url: string) => {
          try {
            const urlObj = new URL(url.startsWith('http') ? url : `https://${url}`);
            return urlObj.hostname.replace('www.', '');
          } catch { return 'site'; }
        };

        // Determina a URL correta baseado no conteúdo
        let finalUrl: string;
        let displayText: string;

        if (isDOI(source.content)) {
          // Conteúdo é um DOI puro
          finalUrl = doiToUrl(source.content);
          displayText = source.content;
        } else if (source.content.startsWith('http')) {
          // Conteúdo é uma URL completa
          finalUrl = source.content;
          displayText = source.content;
        } else if (source.content.includes('doi.org')) {
          // Conteúdo contém doi.org mas pode não ter http
          finalUrl = source.content.startsWith('http') ? source.content : `https://${source.content}`;
          displayText = source.content;
        } else if (source.content.includes('.com') || source.content.includes('.org') || source.content.includes('.edu')) {
          // Parece ser um domínio
          finalUrl = source.content.startsWith('http') ? source.content : `https://${source.content}`;
          displayText = source.content;
        } else {
          // Fallback - tenta extrair do nome
          const nameClean = source.name.replace('Link: ', '').replace('DOI: ', '').replace('...', '').trim();
          if (isDOI(nameClean)) {
            finalUrl = doiToUrl(nameClean);
            displayText = nameClean;
          } else {
            finalUrl = nameClean.startsWith('http') ? nameClean : `https://${nameClean}`;
            displayText = nameClean;
          }
        }

        const previewUrl = preview?.url || finalUrl;
        const domain = getDomain(previewUrl);
        const faviconUrl = `https://www.google.com/s2/favicons?domain=${domain}&sz=64`;
        const isRawUrl = !source.content || source.content.startsWith('http') || isDOI(source.content) || source.content.includes('.com') || source.content.includes('.org');
        const displayTitle = preview?.title || source.name.replace('Link: ', '').replace('DOI: ', '').replace('...', '') || domain;
        const displaySummary = preview?.summary || '';
        const displaySite = preview?.siteName || domain;

        return (
          <div className="flex flex-col h-full p-6 space-y-4">
            {/* Card de Preview do Site */}
            <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
              {/* Header com favicon e domínio */}
              <div className="flex items-center gap-3 p-4 border-b border-gray-100 bg-gray-50">
                <img
                  src={faviconUrl}
                  alt="Site icon"
                  className="w-8 h-8 rounded"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
                <div className="flex-1 min-w-0">
                  <p className="font-bold text-gray-800 truncate">{displayTitle}</p>
                  <p className="text-xs text-gray-500">{displaySite}</p>
                </div>
                <a
                  href={previewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 bg-indigo-600 text-white text-sm font-bold rounded-lg hover:bg-indigo-700 transition-colors"
                >
                  {source.type === InputType.DOI ? 'Abrir DOI ↗' : 'Abrir Site ↗'}
                </a>
              </div>

              {/* URL completa */}
              <div className="p-4 bg-white">
                <p className="text-xs text-gray-400 uppercase font-bold mb-2">{source.type === InputType.DOI ? 'DOI / Link' : 'URL Completa'}</p>
                <p className="text-sm text-indigo-600 break-all bg-indigo-50 p-3 rounded-lg border border-indigo-100">
                  {previewUrl}
                </p>
              </div>
            </div>

            {previewLoading && (
              <div className="text-center py-6 text-gray-400">
                Carregando preview...
              </div>
            )}

            {previewError && !previewLoading && (
              <ActionError message={previewError} onRetry={() => setPreviewAttempt(value => value + 1)} />
            )}

            {!previewLoading && !previewError && displaySummary && (
              <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-gray-100 bg-gray-50">
                  <p className="text-xs text-gray-500 uppercase font-bold">Resumo</p>
                </div>
                <div className="p-4">
                  <p className="text-sm text-gray-700 leading-relaxed">{displaySummary}</p>
                </div>
              </div>
            )}

            {/* Conteúdo extraído (se disponível e não for só URL) */}
            {!isRawUrl && source.content && !preview && (
              <div className="flex-1 bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
                <div className="p-4 border-b border-gray-100 bg-gray-50">
                  <p className="text-xs text-gray-500 uppercase font-bold">Conteúdo Extraído</p>
                </div>
                <div className="p-4 overflow-y-auto max-h-[300px]">
                  <p className="text-sm text-gray-700 whitespace-pre-wrap leading-relaxed">
                    {source.content.slice(0, 2000)}
                    {source.content.length > 2000 && (
                      <span className="text-gray-400">... (conteúdo truncado)</span>
                    )}
                  </p>
                </div>
              </div>
            )}

            {/* Dica se for só URL */}
            {isRawUrl && !previewLoading && !previewError && !displaySummary && (
              <div className="text-center py-8 text-gray-400">
                <Globe className="w-12 h-12 mx-auto mb-2 text-gray-300" />
                <p className="text-sm">O conteúdo deste link será processado ao gerar o roteiro de estudo.</p>
              </div>
            )}
          </div>
        );

      case InputType.TEXT:
      default:
        return (
          <div className="w-full h-full bg-gray-50 p-6 rounded-lg overflow-y-auto border border-gray-200 font-mono text-sm whitespace-pre-wrap text-gray-800">
            {source.content}
          </div>
        );
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-200">
      <div className="bg-white w-full max-w-5xl h-[85vh] rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in zoom-in-95 duration-200">

        {/* Header */}
        <div className="bg-white border-b border-gray-200 p-4 flex justify-between items-center shrink-0">
          <div className="flex items-center gap-3 overflow-hidden">
            <div className="bg-indigo-50 p-2 rounded-lg text-indigo-600 shrink-0">
              {source.type === InputType.PDF ? <FileText className="w-5 h-5" /> :
                source.type === InputType.VIDEO ? <Video className="w-5 h-5" /> :
                  source.type === InputType.IMAGE ? <ImageIcon className="w-5 h-5" /> :
                    source.type === InputType.URL ? <Globe className="w-5 h-5" /> :
                      <FileText className="w-5 h-5" />}
            </div>
            <div>
              <h3 className="font-bold text-gray-800 truncate max-w-md">{source.name}</h3>
              <p className="text-xs text-gray-500 uppercase font-bold tracking-wider">{source.type}</p>
            </div>
          </div>
          <button onClick={onClose} className="bg-gray-100 hover:bg-gray-200 text-gray-600 p-2 rounded-full transition-colors">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex-1 overflow-hidden p-4 bg-gray-100 relative">
          {renderContent()}
        </div>
      </div>
    </div>
  );
};
