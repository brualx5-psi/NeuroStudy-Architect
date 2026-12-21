import { budgetForWords, sourceWordCount } from '../../../shared/studyBudget';
import { InputType, type StudySource } from '../types';

export function legacyQuizRecommendation(sources: StudySource[]): number | undefined {
  const texts = sources.flatMap(source => {
    const text = (typeof source.textContent === 'string' && source.textContent.trim()) ||
      (source.type === InputType.TEXT && typeof source.content === 'string' ? source.content.trim() : '');
    if (!text || /^(?:https?:\/\/|www\.|(?:doi:\s*)?10\.\d{4,9}\/)\S+$/i.test(text)) return [];
    return [text];
  });
  if (texts.length) return Math.max(1, budgetForWords(sourceWordCount(texts)).quiz);
}
