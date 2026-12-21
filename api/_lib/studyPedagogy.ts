export type Evidence = { source: string; quote: string; locator?: string };
type GroundingSource = { key: string; name: string; type: string; text: string };
type Format = 'quiz' | 'flashcards' | 'slides';
export type SourceBudget = Record<Format, number> & { concepts: number; support: number; checkpoints: number };

const compact = (value: string) => value.normalize('NFC').replace(/\s+/g, ' ').trim();

export function sourceBudget(texts: string[]): SourceBudget {
  const words = new Set(texts.map(compact).filter(Boolean));
  const count = [...words].reduce((total, text) => total + text.split(/\s+/).length, 0);
  if (count < 15) return { concepts: 1, support: 0, checkpoints: 0, quiz: 0, flashcards: 1, slides: 0 };
  if (count < 180) return { concepts: 2, support: 0, checkpoints: 1, quiz: 2, flashcards: 2, slides: 3 };
  if (count < 700) return { concepts: 4, support: 1, checkpoints: 3, quiz: 4, flashcards: 5, slides: 5 };
  return { concepts: 12, support: 5, checkpoints: 18, quiz: 12, flashcards: 14, slides: 12 };
}

function passages(source: GroundingSource) {
  const marker = source.type === 'PDF'
    ? /(?:^|\n)\s*\[((?:página|pagina|slide)\s+\d+(?:\s*[-–]\s*\d+)?)\]/gi
    : source.type === 'VIDEO'
      ? /(?:^|\n)\s*\[?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?(?:\s*(?:-->|[-–])\s*(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)?)\]?/g
      : /$^/g;
  const matches = [...source.text.matchAll(marker)];
  if (!matches.length) return [{ text: compact(source.text), locator: undefined }];
  return [
    { text: compact(source.text.slice(0, matches[0].index)), locator: undefined },
    ...matches.map((match, index) => ({
      text: compact(source.text.slice(match.index! + match[0].length, matches[index + 1]?.index ?? source.text.length)),
      locator: compact(match[1])
    }))
  ];
}

export function buildEvidenceVerifier(sources: GroundingSource[]) {
  const indexed = sources.map(source => ({ ...source, passages: passages(source) }));
  return (candidate?: { sourceKey?: unknown; quote?: unknown }): Evidence | undefined => {
    if (typeof candidate?.quote !== 'string' || typeof candidate.sourceKey !== 'string') return;
    const quote = compact(candidate.quote);
    if (quote.length < 12 || quote.length > 360) return;
    const source = indexed.find(item => item.key === candidate.sourceKey);
    const passage = source?.passages.find(item => item.text.includes(quote));
    if (source && passage) return { source: source.name, quote, locator: passage.locator };
  };
}

export function itemKey(value: unknown) {
  return String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '')
    .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

export function uniqueBy<T>(items: T[], value: (item: T) => unknown) {
  const seen = new Set<string>();
  return items.filter(item => {
    const key = itemKey(value(item));
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function formatBudget(guide: { sourceBudget?: Partial<SourceBudget> }, format: Format, limit: number) {
  const requested = guide.sourceBudget?.[format];
  return typeof requested === 'number' && Number.isSafeInteger(requested)
    ? Math.min(limit, Math.max(0, requested))
    : limit;
}
