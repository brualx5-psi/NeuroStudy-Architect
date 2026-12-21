import type { StudySession } from '../types';

// Removing or replacing a format never reduces its contribution to the mission goal.
export function practiceCapacity(study: StudySession, quiz = 0, flashcards = 0) {
  return {
    quiz: Math.max(study.practiceCapacity?.quiz ?? 0, study.quiz?.length ?? 0, quiz),
    flashcards: Math.max(study.practiceCapacity?.flashcards ?? 0, study.flashcards?.length ?? 0, flashcards),
  };
}

export function missionProgress(study: StudySession) {
  const checkpoints = study.guide?.checkpoints ?? [];
  const chapters = study.guide?.bookChapters ?? [];
  const questions = study.quiz ?? [];
  const cards = study.flashcards ?? [];
  const checkpointsDone = checkpoints.filter(item => item.completed || item.revealed || item.assessment).length
    + chapters.filter(item => item.completed).length;
  const quizDone = questions.filter(item => study.quizPractice?.firstAttempts?.[item.id]).length;
  const cardsDone = cards.filter(item => item.lastReviewedAt || (item.difficulty && item.difficulty !== 'unrated')).length;
  const capacity = practiceCapacity(study);
  const total = checkpoints.length + chapters.length + capacity.quiz + capacity.flashcards;
  const done = checkpointsDone + quizDone + cardsDone;
  return {
    done, total, percent: total ? Math.round(100 * done / total) : 0,
    checkpointsDone, quizDone, cardsDone,
    checkpoints: checkpoints.length + chapters.length, questions: questions.length, cards: cards.length,
  };
}
