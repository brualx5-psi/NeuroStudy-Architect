export type StudyFormat = 'quiz' | 'flashcards' | 'slides';
export type SourceBudget = Record<StudyFormat, number> & { concepts: number; support: number; checkpoints: number };

export function sourceWordCount(texts: string[]) {
  const distinct = new Set(texts.map(text => text.normalize('NFC').replace(/\s+/g, ' ').trim()).filter(Boolean));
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
