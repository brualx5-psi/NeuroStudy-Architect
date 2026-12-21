export type Evidence = { source: string; quote: string; locator?: string };
type GroundingSource = { key: string; name: string; type: string; text: string };
type Format = 'quiz' | 'flashcards' | 'slides';
export type SourceBudget = Record<Format, number> & { concepts: number; support: number; checkpoints: number };

const compact = (value: string) => value.normalize('NFC').replace(/\s+/g, ' ').trim();

export function sourceWordCount(texts: string[]) {
  const distinct = new Set(texts.map(compact).filter(Boolean));
  return [...distinct].reduce((total, text) => total + (text.match(/[\p{L}\p{N}]+/gu)?.length ?? 0), 0);
}

export function budgetForWords(count: number): SourceBudget {
  if (count < 15) return { concepts: 1, support: 0, checkpoints: 0, quiz: 0, flashcards: 1, slides: 0 };
  if (count < 180) return { concepts: 2, support: 0, checkpoints: 1, quiz: 2, flashcards: 2, slides: 3 };
  const additional = (every: number) => Math.floor((count - 180) / every);
  return {
    concepts: Math.min(12, 3 + additional(320)), support: Math.min(5, additional(480)),
    checkpoints: Math.min(18, 2 + additional(260)), quiz: Math.min(12, 3 + additional(230)),
    flashcards: Math.min(14, 3 + additional(200)), slides: Math.min(12, 4 + additional(270)),
  };
}

function passages(source: GroundingSource) {
  const marker = source.type === 'PDF'
    ? /(?:^|\n)\s*\[((?:página|pagina|slide)\s+\d+(?:\s*[-–]\s*\d+)?)\]/gi
    : source.type === 'VIDEO'
      ? /(?:^|\n)\s*\[?((?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?(?:\s*(?:-->|[-–])\s*(?:\d{1,2}:)?\d{1,2}:\d{2}(?:[.,]\d{1,3})?)?)\]?/g
      : /$^/g;
  const matches = [...source.text.matchAll(marker)];
  if (!matches.length) return [{ text: source.text, locator: undefined }];
  return [
    { text: source.text.slice(0, matches[0].index), locator: undefined },
    ...matches.map((match, index) => ({
      text: source.text.slice(match.index! + match[0].length, matches[index + 1]?.index ?? source.text.length),
      locator: compact(match[1])
    }))
  ];
}

function wordsWithOffsets(text: string) {
  return [...text.matchAll(/[\p{L}\p{N}\p{M}]+(?:[-\u00ad][ \t]*\r?\n[ \t]*[\p{L}\p{N}\p{M}]+)*/gu)].map(match => ({
    token: itemKey(match[0].replace(/[-\u00ad][ \t]*\r?\n[ \t]*/g, '')),
    start: match.index!, end: match.index! + match[0].length,
  }));
}

function indexPassage(passage: ReturnType<typeof passages>[number]) {
  const words = wordsWithOffsets(passage.text);
  const positions = new Map<number, number>();
  let cursor = 0;
  words.forEach((word, index) => { positions.set(cursor, index); cursor += word.token.length + 1; });
  return { ...passage, words, positions, literal: compact(passage.text), search: ' ' + words.map(word => word.token).join(' ') + ' ' };
}

export function buildEvidenceVerifier(sources: GroundingSource[]) {
  const indexed = new Map(sources.map(source => [source.key, { ...source, passages: passages(source).map(indexPassage) }]));
  return (candidate?: { sourceKey?: unknown; quote?: unknown }): Evidence | undefined => {
    if (typeof candidate?.quote !== 'string' || typeof candidate.sourceKey !== 'string') return;
    const raw = candidate.quote.trim();
    if (compact(raw).length < 12 || raw.length > 700) return;
    const source = indexed.get(candidate.sourceKey);
    if (!source) return;
    // Preserve punctuation of a literal match, and only return words that exist in the source.
    const quote = compact(raw);
    for (const passage of source.passages) {
      if (passage.literal.includes(quote)) return { source: source.name, quote, locator: passage.locator };
    }
    const tokens = wordsWithOffsets(raw).map(word => word.token);
    if (tokens.length < 2) return;
    const minimum = Math.min(tokens.length, Math.max(8, Math.ceil(tokens.length * 0.8)));
    for (let count = tokens.length; count >= minimum; count--) {
      for (let offset = 0; offset + count <= tokens.length; offset++) {
        const snippet = tokens.slice(offset, offset + count).join(' ');
        if (snippet.length < (count === tokens.length ? 12 : 45)) continue;
        const pattern = ' ' + snippet + ' ';
        for (const passage of source.passages) {
          const first = passage.positions.get(passage.search.indexOf(pattern));
          if (first === undefined) continue;
          const last = passage.words[first + count - 1];
          const end = passage.text.slice(last.end).match(/^[.!?;:,]+/)?.[0].length ?? 0;
          const original = passage.text.slice(passage.words[first].start, last.end + end)
            .replace(/[-\u00ad][ \t]*\r?\n[ \t]*/g, '');
          return { source: source.name, quote: compact(original), locator: passage.locator };
        }
      }
    }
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
