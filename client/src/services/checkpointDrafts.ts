import type { Checkpoint, StudySession } from '../types';

const draftKey = (userId: string, studyId: string, checkpointId: string) =>
  `neurostudy:checkpoint-draft:${userId}:${studyId}:${checkpointId}`;

type Draft = { answer: string; base: string; editedAt: number };

function readDraft(key: string): Draft | undefined {
  try {
    const data = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (typeof data?.answer === 'string' && typeof data.base === 'string' && Number.isFinite(data.editedAt)) return data;
  } catch { /* The cloud save still works with local storage blocked. */ }
}

export function saveCheckpointDraft(userId: string, studyId: string, checkpoint: Checkpoint, answer: string) {
  const key = draftKey(userId, studyId, checkpoint.id);
  const previous = readDraft(key);
  const editedAt = Math.max(Date.now(), (checkpoint.answerEditedAt ?? 0) + 1);
  try {
    localStorage.setItem(key, JSON.stringify({ answer, base: previous?.base ?? checkpoint.answer ?? '', editedAt }));
  } catch { /* Fall back to the normal study snapshot. */ }
  return editedAt;
}

export function restoreCheckpointDrafts(userId: string, studies: StudySession[]) {
  let restored = false;
  const next = studies.map(study => {
    let changed = false;
    const checkpoints = study.guide?.checkpoints?.map(checkpoint => {
      const draft = readDraft(draftKey(userId, study.id, checkpoint.id));
      if (!draft || draft.answer === (checkpoint.answer ?? '')) return checkpoint;
      const newer = checkpoint.answerEditedAt === undefined ? draft.base === (checkpoint.answer ?? '') : draft.editedAt > checkpoint.answerEditedAt;
      if (!newer) return checkpoint;
      changed = true;
      return { ...checkpoint, answer: draft.answer, answerEditedAt: draft.editedAt };
    });
    if (!changed || !study.guide) return study;
    restored = true;
    return { ...study, guide: { ...study.guide, checkpoints }, updatedAt: Date.now() };
  });
  return restored ? next : studies;
}

export function acknowledgeCheckpointDrafts(userId: string, studies: StudySession[]) {
  for (const study of studies) for (const checkpoint of study.guide?.checkpoints ?? []) {
    if (!checkpoint.answerEditedAt) continue;
    const key = draftKey(userId, study.id, checkpoint.id);
    const draft = readDraft(key);
    if (draft && draft.editedAt <= checkpoint.answerEditedAt) {
      try { localStorage.removeItem(key); } catch { /* Storage is optional. */ }
    }
  }
}
