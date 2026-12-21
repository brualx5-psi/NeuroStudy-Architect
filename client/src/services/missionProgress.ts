import type { StudySession } from '../types';

export function missionProgress(study: StudySession) {
  const checkpoints = study.guide?.checkpoints ?? [];
  const chapters = study.guide?.bookChapters ?? [];
  const questions = study.quiz ?? [];
  const cards = study.flashcards ?? [];
  const checkpointsDone = checkpoints.filter(item => item.completed || item.revealed || item.assessment).length
    + chapters.filter(item => item.completed).length;
  const quizDone = questions.filter(item => study.quizPractice?.firstAttempts?.[item.id]).length;
  const cardsDone = cards.filter(item => item.lastReviewedAt || (item.difficulty && item.difficulty !== 'unrated')).length;
  const total = checkpoints.length + chapters.length + questions.length + cards.length;
  const done = checkpointsDone + quizDone + cardsDone;
  return {
    done, total, percent: total ? Math.round(100 * done / total) : 0,
    checkpointsDone, quizDone, cardsDone,
    checkpoints: checkpoints.length + chapters.length, questions: questions.length, cards: cards.length,
  };
}
