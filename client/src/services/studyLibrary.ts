import type { Folder, StudySession, StudyGuide, StudySource } from '../types';
import type { StudySnapshot } from './studyPersistence';

const roots = new Set(['root-neuro', 'root-books', 'root-pareto']);

// Do not disconnect a subtree or create a cycle, even with a malformed backup.
export function validDestination(folders: Folder[], target?: string, moving?: string): target is string {
  const seen = new Set([moving]);
  const parents = new Map(folders.map(f => [f.id, f.parentId]));
  while (target && !seen.has(target)) {
    if (roots.has(target)) return true;
    seen.add(target);
    target = parents.get(target);
  }
  return false;
}

// A read-only projection for legacy orphans. Opening the app must never overwrite cloud data.
export function visibleLibrary({ studies, folders }: StudySnapshot): StudySnapshot {
  const ids = new Set(folders.map(f => f.id));
  return {
    folders: folders.map(f => validDestination(folders, f.parentId, f.id) ? f : { ...f, parentId: 'root-neuro' }),
    studies: studies.map(s => ids.has(s.folderId) || roots.has(s.folderId) ? s : { ...s, folderId: 'root-neuro' }),
  };
}

export function withoutFolder({ studies, folders }: StudySnapshot, id: string) {
  const removed = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const current = stack.pop()!;
    if (removed.has(current)) continue;
    removed.add(current);
    for (const f of folders) if (f.parentId === current) stack.push(f.id);
  }
  return { studies: studies.filter(s => !removed.has(s.folderId)), folders: folders.filter(f => !removed.has(f.id)) };
}

function newVersion(study: StudySession, suffix: string, sources: StudySource[], guide: StudyGuide | null) {
  const now = Date.now();
  return { ...study, id: crypto.randomUUID(), title: study.title + suffix, sources,
    guide, quiz: null, slides: null, flashcards: null, reviewStep: 0, nextReviewDate: undefined,
    createdAt: now, updatedAt: now };
}

export function splitStudy(study: StudySession, length: (source: StudySource) => number) {
  const groups: StudySource[][] = [[], []];
  const sizes = [0, 0];
  for (const source of [...study.sources].sort((a,b) => length(b) - length(a))) {
    const i = sizes[0] <= sizes[1] ? 0 : 1;
    groups[i].push(source);
    sizes[i] += Math.max(1, length(source));
  }
  if (groups.some(group => !group.length)) return [];
  return groups.map((group,i) => newVersion(study, ' (Parte ' + (i+1) + ')',
    group.map((source,j) => ({ ...source, isPrimary: j === 0 })), null));
}

export function withGeneratedGuide(studies: StudySession[], original: StudySession, guide: StudyGuide) {
  const current = studies.find(s => s.id === original.id);
  const separate = !current || current.guide || current.slides || current.quiz || current.flashcards
    || current.sources !== original.sources || current.mode !== original.mode;
  const result = separate
    ? newVersion({ ...original, folderId: current?.folderId ?? 'root-neuro' }, ' (nova versão)', original.sources, guide)
    : { ...current, guide, updatedAt: Date.now() };
  return { result, studies: separate ? [...studies, result] : studies.map(s => s.id === result.id ? result : s) };
}
