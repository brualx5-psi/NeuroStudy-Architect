import type { Folder, StudySession } from '../types';

export type StudySnapshot = { studies: StudySession[]; folders: Folder[] };
export type StoredSnapshot = StudySnapshot & { revision: number };
export type RecoveryCopy = StudySnapshot & { id: string; label: string; updatedAt: number; unclaimed?: boolean };
export type SaveResult = { localSaved: boolean; cloudSaved: boolean; retryable?: boolean; error?: string };
type CacheWrite = (key: string, value: StudySnapshot & {
  userId: string; updatedAt: number; pending: boolean; baseRevision: number;
}) => Promise<void>;

export class StudyConflict extends Error {}

// Postgres jsonb can reorder object keys. Array order still matters.
const canonical = (json: string) => JSON.stringify(JSON.parse(json), (_, value) =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);

export interface StudyTransport {
  load(userId: string): Promise<StoredSnapshot>;
  save(userId: string, snapshot: StudySnapshot, revision: number): Promise<number>;
}

export function parseSnapshot(value: unknown): StudySnapshot {
  if (!value || typeof value !== 'object') throw new Error('Cópia de estudos inválida.');
  const { studies = [], folders = [] } = value as Partial<StudySnapshot>;
  if (!Array.isArray(studies) || !Array.isArray(folders)) throw new Error('Formato de estudos inválido.');
  const validIds = (items: { id: string }[]) => items.every(item => item && typeof item.id === 'string' && item.id.length > 0)
    && new Set(items.map(item => item.id)).size === items.length;
  if (!validIds(studies) || !validIds(folders)
    || studies.some(study => !Array.isArray(study.sources) || typeof study.title !== 'string' || typeof study.folderId !== 'string')
    || folders.some(folder => typeof folder.name !== 'string')) throw new Error('Cópia incompleta ou com identificadores repetidos.');
  return { studies, folders };
}

const serialize = (snapshot: StudySnapshot) => JSON.stringify(snapshot);
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Falha de comunicação com a nuvem.';

/** A session belongs to exactly one mounted account. Never reuse it after logout. */
export class StudyPersistence {
  private disposed = false;
  private ready = false;
  private blocked: string | null = null;
  private revision = 0;
  private lastCloud = '';
  private pendingJson = '';
  private latestLocal = '';
  private localWrite: Promise<boolean> = Promise.resolve(false);
  private conflict = false;
  private sequence = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private readonly key: string;

  constructor(readonly userId: string, private transport: StudyTransport, private storage: Storage | null, writerId: string, private cache?: CacheWrite) {
    this.key = `neurostudy_data:${userId}:${writerId}`;
  }

  dispose() { this.disposed = true; this.ready = false; }

  async load(): Promise<StudySnapshot> {
    const data = await this.transport.load(this.userId);
    if (this.disposed) throw new Error('Sessão encerrada.');
    const snapshot = parseSnapshot(data);
    if (!Number.isSafeInteger(data.revision) || data.revision < 0) throw new Error('Versão dos estudos inválida.');
    this.revision = data.revision;
    this.lastCloud = serialize(snapshot);
    this.ready = true;
    // Loading is read-only: never promote an unverified local copy to the cloud.
    return snapshot;
  }

  // Each tab owns one pending record. Never acknowledge a write before its transaction commits.
  private writeLocal(copy: StudySnapshot, pending: boolean) {
    const value = { ...copy, userId: this.userId, schemaVersion: 1, updatedAt: Date.now(),
      baseRevision: this.revision, pending };
    const fallback = () => {
      if (!this.storage) return false;
      try { this.storage.setItem(this.key, JSON.stringify(value)); return true; }
      catch { return false; }
    };
    if (!this.cache) return Promise.resolve(fallback());
    return this.cache(this.key, value).then(() => true, () => pending && fallback());
  }

  backup(snapshot: StudySnapshot): Promise<boolean> {
    if (!this.ready || this.disposed) return Promise.resolve(false);
    const json = serialize(parseSnapshot(snapshot));
    if (json === this.latestLocal) return this.localWrite;
    this.latestLocal = json;
    const write = this.writeLocal(JSON.parse(json), true);
    this.localWrite = write;
    void write.then(ok => { if (!ok && this.localWrite === write) this.latestLocal = ''; });
    return write;
  }

  save(snapshot: StudySnapshot, retry = false): Promise<SaveResult> {
    if (!this.ready || this.disposed) return Promise.resolve({ localSaved: false, cloudSaved: false, error: 'Estudos ainda não carregados nesta conta.' });
    const json = serialize(parseSnapshot(snapshot));
    const copy = JSON.parse(json) as StudySnapshot;
    const local = this.backup(copy);
    const sequence = ++this.sequence;
    const run = async (): Promise<SaveResult> => {
      const failed = async (error: string, retryable = false) =>
        ({ localSaved: await local, cloudSaved: false, error, retryable });
      if (this.disposed) return failed('Sessão encerrada.');
      if (this.blocked && (!retry || this.conflict)) return failed(this.blocked, !this.conflict);
      try {
        if (this.blocked) {
          const remote = await this.transport.load(this.userId);
          if (this.disposed || sequence !== this.sequence) return failed('Tentativa cancelada.', true);
          const actual = canonical(serialize(parseSnapshot(remote)));
          // An uncertain request may already have committed. Accept only that exact
          // revision or our unchanged base; every subsequent write still uses CAS.
          if (remote.revision === this.revision + 1 && this.pendingJson && actual === canonical(this.pendingJson)) {
            this.revision = remote.revision;
            this.lastCloud = this.pendingJson;
          } else if (remote.revision !== this.revision || actual !== canonical(this.lastCloud)) {
            throw new StudyConflict('Há outra versão na nuvem.');
          }
          this.blocked = null;
          this.pendingJson = '';
        }
        if (json !== this.lastCloud) {
          this.pendingJson = json;
          const revision = await this.transport.save(this.userId, copy, this.revision);
          if (revision !== this.revision && revision !== this.revision + 1) throw new Error('Versão inesperada.');
          this.revision = revision;
          this.lastCloud = json;
          this.pendingJson = '';
        }
        const localSaved = await local;
        if (localSaved && sequence === this.sequence && this.latestLocal === json && !this.disposed) {
          await this.writeLocal(copy, false);
        }
        return { localSaved, cloudSaved: true };
      } catch (error) {
        this.conflict = error instanceof StudyConflict;
        this.blocked = errorMessage(error) + (this.conflict
          ? ' Baixe uma cópia antes de reabrir e comparar as versões.'
          : ' A sincronização será repetida após conferir a versão da nuvem.');
        return failed(this.blocked, !this.conflict);
      }
    };
    const result = this.queue.then(run);
    this.queue = result.catch(() => undefined);
    return result;
  }
}

export function readLocalCopies(storage: Storage | null, userId: string): RecoveryCopy[] {
  const copies: RecoveryCopy[] = [];
  if (!storage) return copies;
  try {
    for (let index = 0; index < storage.length; index++) {
      const key = storage.key(index);
      if (!key || !(key.startsWith(`neurostudy_data:${userId}:`) || key === 'neurostudy_data')) continue;
      try {
        const raw = JSON.parse(storage.getItem(key) || 'null');
        if (key !== 'neurostudy_data' && raw?.userId !== userId) continue;
        copies.push({ ...parseSnapshot(raw), id: key, updatedAt: Number(raw.updatedAt) || 0,
          unclaimed: key === 'neurostudy_data', label: key === 'neurostudy_data' ? 'Backup antigo deste navegador (conta não identificada)' : raw.pending ? 'Cópia local pendente' : 'Cópia local sincronizada' });
      } catch { /* One damaged copy must not hide other copies or cloud data. */ }
    }
  } catch { /* Storage can be disabled by browser policy. */ }
  return copies.sort((a, b) => b.updatedAt - a.updatedAt);
}

/** Recovery is additive. Never replace the current collection with an old snapshot. */
export function importAsCopies(current: StudySnapshot, recovered: StudySnapshot, id = () => crypto.randomUUID()): StudySnapshot {
  parseSnapshot(recovered);
  const folderIds = new Map(recovered.folders.map(folder => [folder.id, id()]));
  return {
    folders: [...current.folders, ...recovered.folders.map(folder => ({ ...folder, id: folderIds.get(folder.id)!,
      name: `${folder.name} (recuperado)`, parentId: folder.parentId ? folderIds.get(folder.parentId) || folder.parentId : undefined }))],
    studies: [...current.studies, ...recovered.studies.map(study => ({ ...study, id: id(),
      title: `${study.title} (recuperado)`, folderId: folderIds.get(study.folderId) || study.folderId, updatedAt: Date.now() }))],
  };
}
