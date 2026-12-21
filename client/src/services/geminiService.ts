import { PublicRequestError, requestError } from './requestError';
import { ChatMessage, StudyGuide, SlideContent as Slide, QuizQuestion, OpenEvaluation, Flashcard, StudyMode, StudySource, InputType } from '../types';
import { supabase } from './supabase';

export class UsageLimitError extends Error {
  reason: string;
  actions: string[];
  status: number;

  constructor(reason: string, message: string, actions: string[], status: number) {
    super(message);
    this.name = 'UsageLimitError';
    this.reason = reason;
    this.actions = actions;
    this.status = status;
  }
}

export const isUsageLimitError = (error: unknown): error is UsageLimitError => {
  return error instanceof UsageLimitError;
};

const getAuthHeaders = async (): Promise<Record<string, string>> => {
  if (!supabase) return {};
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const roadmapEndpoint = '/api/ai?action=roadmap';
const roadmapSourceMessages: Record<string, string> = {
  UNSUPPORTED_LINK_REQUIRES_TRANSCRIPT: 'O link exige login ou não tem transcrição acessível. Use outro link ou cole a transcrição.',
  FETCH_FAILED: 'Não conseguimos ler a fonte pelo link. Confira o endereço ou cole o conteúdo como texto.',
  VIDEO_TOO_LONG: 'O vídeo excede o limite do plano. Use um trecho menor.',
  ROADMAP_TOO_LARGE: 'O material está extenso demais. Divida-o em partes menores.',
  TOO_MANY_SOURCES: 'O estudo tem mais fontes do que o plano permite. Remova uma fonte e tente novamente.',
  missing_sources: 'Adicione uma fonte ao estudo e tente novamente.',
};

const roadmapFailure = 'Não foi possível gerar o roteiro agora. O estudo e suas fontes continuam na biblioteca. Tente novamente em alguns minutos.';

const postJson = async <T>(path: string, body: unknown, options?: { timeoutMs?: number }): Promise<T> => {
  const authHeaders = await getAuthHeaders();
  const controller = options?.timeoutMs ? new AbortController() : null;
  const timeoutId = options?.timeoutMs
    ? window.setTimeout(() => controller?.abort(), options.timeoutMs)
    : null;

  try {
    const response = await fetch(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...authHeaders
      },
      body: JSON.stringify(body),
      signal: controller?.signal
    });

    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      if (path === roadmapEndpoint && response.status !== 402) {
        const code = typeof payload?.error === 'string' ? payload.error : '';
        const sourceMessage = Object.prototype.hasOwnProperty.call(roadmapSourceMessages, code)
          ? roadmapSourceMessages[code] : undefined;
        const message = response.status === 401
          ? 'Sua sessão expirou. Entre novamente para continuar.'
          : response.status === 413 ? 'O arquivo é grande demais. Selecione menos páginas ou envie um trecho.'
            : sourceMessage || roadmapFailure;
        throw new PublicRequestError(message);
      }
      if (response.status === 402 || response.status === 429) {
        throw new UsageLimitError(
          path === roadmapEndpoint ? 'monthly_limit' : payload?.reason || (response.status === 429 ? 'rate_limited' : 'monthly_limit'),
          'O limite de uso foi atingido. Confira o painel ou tente novamente em alguns instantes.',
          Array.isArray(payload?.actions) ? payload.actions : [],
          response.status
        );
      }
      throw new PublicRequestError(requestError(response, payload, 'Não conseguimos concluir esta ação. Confira sua conexão e tente novamente.'));
    }

    if (!payload) throw new Error('A resposta do serviço veio incompleta. Tente novamente.');
    return payload as T;
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      throw new PublicRequestError('O serviço demorou a responder. Tente novamente em instantes.', { cause: error });
    }
    throw error;
  } finally {
    if (timeoutId) window.clearTimeout(timeoutId);
  }
};

export async function uploadFileForTranscription(
  file: Blob | File,
  mimeType: string,
  durationMinutes?: number
): Promise<{ fileUri: string; fileName: string }> {
  const start = await postJson<{
    uploadUrl: string;
    provider?: 'vertex' | 'gemini';
    fileUri?: string;
    fileName?: string;
  }>('/api/utils?action=transcribe', {
    action: 'start',
    mimeType,
    fileSize: file.size,
    displayName: 'name' in file ? file.name : 'User Upload',
    durationMinutes
  });

  const isVertexUpload = Boolean(start.fileUri && start.fileName);

  const uploadResponse = await fetch(start.uploadUrl, {
    method: isVertexUpload ? 'PUT' : 'POST',
    headers: {
      ...(isVertexUpload
        ? {
            'Content-Type': mimeType || 'application/octet-stream',
            'Content-Length': file.size.toString()
          }
        : {
            'X-Goog-Upload-Protocol': 'resumable',
            'X-Goog-Upload-Command': 'upload, finalize',
            'X-Goog-Upload-Offset': '0',
            'Content-Length': file.size.toString()
          })
    },
    body: file
  });

  if (!uploadResponse.ok) {
    throw new Error('Falha ao enviar arquivo para transcricao.');
  }

  if (isVertexUpload) {
    return { fileUri: start.fileUri!, fileName: start.fileName! };
  }

  const uploadResult = await uploadResponse.json().catch(() => null);
  if (!uploadResult?.file?.uri || !uploadResult?.file?.name) {
    throw new Error('Falha ao finalizar upload para transcricao.');
  }

  return { fileUri: uploadResult.file.uri, fileName: uploadResult.file.name };
}

export const transcribeMedia = async (
  fileUri: string,
  fileName: string,
  mimeType: string,
  durationMinutes?: number
): Promise<string> => {
  const response = await postJson<{ transcript: string }>('/api/utils?action=transcribe', {
    action: 'transcribe',
    fileUri,
    fileName,
    mimeType,
    durationMinutes
  });
  return response.transcript || '';
};

export const generateStudyGuide = async (
  sources: StudySource[],
  mode: StudyMode = StudyMode.NORMAL,
  _isBinary: boolean = false,
  isBook: boolean = false,
  moduleContext?: string
): Promise<StudyGuide> => {
  const trimmedContext = moduleContext?.trim();
  const body: Record<string, unknown> = {
    sources,
    mode,
    isBook
  };
  if (trimmedContext) {
    body.moduleContext = trimmedContext;
  }
  try {
    const response = await postJson<{ guide: StudyGuide }>(roadmapEndpoint, body);
    if (!response.guide || !Array.isArray(response.guide.coreConcepts)) throw new PublicRequestError(roadmapFailure);
    return response.guide;
  } catch (error) {
    if (isUsageLimitError(error) || error instanceof PublicRequestError) throw error;
    throw new PublicRequestError(roadmapFailure, { cause: error });
  }
};

export const generateTool = async (
  toolType: 'explainLikeIm5' | 'analogy' | 'realWorldApplication' | 'interdisciplinary',
  topic: string,
  context: string,
  targetDomain?: string
): Promise<string> => {
  const response = await postJson<{ content: string }>('/api/ai?action=tool', {
    toolType,
    topic,
    context,
    targetDomain
  });
  return response.content || '';
};

export const generateDiagram = async (desc: string): Promise<{ code: string; url: string }> => {
  return await postJson<{ code: string; url: string }>('/api/ai?action=diagram', {
    description: desc
  });
};

export const generateDiagramSvg = async (desc: string): Promise<{ url: string }> => {
  return await postJson<{ url: string }>('/api/ai?action=diagram-svg', {
    description: desc
  });
};

export const generateSlides = async (guide: StudyGuide): Promise<Slide[]> => {
  const response = await postJson<{ slides: Slide[] }>('/api/ai?action=slides', { guide });
  if (!Array.isArray(response?.slides)) throw new Error('Resposta inválida ao gerar slides.');
  return response.slides;
};

export const generateQuiz = async (
  guide: StudyGuide,
  _mode: StudyMode,
  config?: { quantity: number; difficulty?: 'easy' | 'medium' | 'hard' | 'mixed'; distribution?: { mc: number; open: number } }
): Promise<QuizQuestion[]> => {
  const response = await postJson<{ quiz: QuizQuestion[] }>('/api/ai?action=quiz', {
    guide,
    config
  });
  if (!Array.isArray(response?.quiz)) throw new Error('Resposta inválida ao gerar quiz.');
  return response.quiz;
};

export const evaluateOpenAnswer = async (
  question: string,
  userAnswer: string,
  expectedAnswer: string,
  rubric?: string[]
): Promise<OpenEvaluation> => {
  const response = await postJson<{ result: OpenEvaluation }>(
    '/api/ai?action=evaluate',
    {
      question,
      userAnswer,
      expectedAnswer,
      rubric
    }
  );
  return response.result;
};

export const generateFlashcards = async (guide: StudyGuide): Promise<Flashcard[]> => {
  const response = await postJson<{ flashcards: Flashcard[] }>('/api/ai?action=flashcards', { guide });
  if (!Array.isArray(response?.flashcards)) throw new Error('Resposta inválida ao gerar flashcards.');
  return response.flashcards;
};

const CHAT_SOURCE_TEXT_CHAR_LIMIT = 120_000;

const buildChatSourcePayload = (sources: StudySource[]) => {
  return (sources || []).map((source) => {
    const isTextLike = [InputType.TEXT, InputType.URL, InputType.DOI].includes(source.type);
    const rawText = source.textContent || (isTextLike ? source.content : '') || '';
    const textContent = rawText.slice(0, CHAT_SOURCE_TEXT_CHAR_LIMIT);

    return {
      id: source.id,
      name: source.name,
      type: source.type,
      isPrimary: Boolean(source.isPrimary),
      durationMinutes: source.durationMinutes,
      pdfPageSelection: source.pdfPageSelection,
      textContent,
      isTruncatedForChat: rawText.length > textContent.length
    };
  });
};

export const sendChatMessage = async (
  history: ChatMessage[],
  msg: string,
  _studyGuide: StudyGuide | null = null,
  sources: StudySource[] = []
): Promise<string> => {
  const response = await postJson<{ text: string }>('/api/ai?action=chat', {
    history,
    message: msg,
    guide: _studyGuide,
    sources: buildChatSourcePayload(sources)
  }, { timeoutMs: 75_000 });
  return response.text || '';
};

export interface GuideEditChange {
  op: 'set' | 'insert' | 'remove';
  path: string;
  label: string;
  before: string;
  after: string;
}

export interface GuideEditProposal {
  /** Roteiro já com as alterações aplicadas. `null` quando nada mudou. */
  guide: StudyGuide | null;
  reply: string;
  summary: string;
  changes: GuideEditChange[];
  rejected: Array<{ path: string; reason: string }>;
}

/**
 * Pede ao modelo uma alteração no roteiro. Nada é salvo: a resposta é apenas
 * uma proposta que o usuário precisa aprovar antes de substituir o roteiro.
 */
export const requestGuideEdit = async (
  guide: StudyGuide,
  instruction: string,
  history: ChatMessage[] = []
): Promise<GuideEditProposal> => {
  const response = await postJson<GuideEditProposal>('/api/ai?action=guide-edit', {
    guide,
    instruction,
    history: history.slice(-8).map(({ id, role, text }) => ({ id, role, text }))
  }, { timeoutMs: 75_000 });

  return {
    guide: response.guide || null,
    reply: response.reply || '',
    summary: response.summary || '',
    changes: Array.isArray(response.changes) ? response.changes : [],
    rejected: Array.isArray(response.rejected) ? response.rejected : []
  };
};

export const refineContent = async (text: string, _task: string): Promise<string> => {
  const response = await postJson<{ text: string }>('/api/ai?action=chat', {
    history: [],
    message: `Melhore: "${text}"`
  });
  return response.text || '';
};
