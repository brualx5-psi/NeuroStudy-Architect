const publicMessages: Record<string, string> = {
  UNSUPPORTED_LINK_REQUIRES_TRANSCRIPT: 'O link exige login ou não tem transcrição acessível. Use outro link ou cole a transcrição.',
  VIDEO_TOO_LONG: 'O vídeo excede o limite do seu plano. Use um trecho menor.',
  SOURCE_TOO_LONG: 'A fonte está extensa demais. Selecione um trecho menor e tente novamente.',
  ROADMAP_TOO_LARGE: 'O material está extenso demais. Divida-o em partes menores.',
  TOO_MANY_SOURCES: 'O estudo tem mais fontes do que seu plano permite. Remova uma fonte e tente novamente.',
  MONTHLY_LIMIT: 'O limite mensal do seu plano foi atingido. Confira o painel de uso.',
  FETCH_FAILED: 'Não conseguimos obter a transcrição. Confira se o vídeo tem legendas ou cole o texto.',
  gemini_error: 'O serviço de IA não conseguiu gerar o conteúdo agora. Tente novamente em alguns instantes.',
  generation_timeout: 'A IA demorou a responder. Tente novamente ou use um trecho menor da fonte.',
  invalid_input: 'Confira o endereço ou o DOI e tente novamente.',
  preview_failed: 'Não conseguimos abrir a prévia. Confira se o link está acessível.',
  vertex_mode_required: 'A transcrição de arquivos está indisponível. Se tiver a transcrição, adicione-a como texto.',
  invalid_cpf_cnpj: 'Confira os dígitos do CPF ou CNPJ e tente novamente.',
};

export class PublicRequestError extends Error {
  readonly cause?: unknown;

  constructor(message: string, options?: { cause: unknown }) {
    super(message);
    this.cause = options?.cause;
  }
}

export const requestError = (response: Response, payload: { error?: unknown; message?: unknown }, fallback: string) => {
  console.warn('[api]', response.status, typeof payload?.error === 'string' ? payload.error : 'invalid_response');
  const code = typeof payload?.error === 'string' ? payload.error : '';
  if (Object.prototype.hasOwnProperty.call(publicMessages, code)) return publicMessages[code];
  if (response.status === 413) return 'O arquivo é grande demais para enviar de uma vez. Selecione menos páginas ou envie um trecho.';
  if (response.status === 504) return publicMessages.generation_timeout;
  if (response.status === 401) return 'Sua sessão expirou. Entre novamente para continuar.';
  if (response.status === 403) return 'Este recurso não está disponível para sua conta. Confira seu plano ou fale com o suporte.';
  return fallback;
};
