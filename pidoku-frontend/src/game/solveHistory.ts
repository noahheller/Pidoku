import type { MoveLog } from './moveLog';

/**
 * This browser's record of how its player solved puzzles (game/moveLog.ts), in IndexedDB: room for
 * full logs with notes, which localStorage's few megabytes wouldn't hold. One finished log per
 * puzzle (the latest solve) and one in progress, keyed by share code (only puzzles from the API are
 * logged). Kept within caps (see `toDrop`).
 *
 * It's a nice extra, so it never gets in the way: without IndexedDB (prerendering in Node, some
 * private modes) or on any error, it does nothing and reads come back empty. Browsers may clear it
 * (Safari after a week without a visit, any browser short on space), which is why a supporter's
 * digits are also kept on the server.
 */

export interface SolveRecord extends MoveLog {
  /** `shareCode` for a finished solve, `shareCode:open` for one in progress. */
  key: string;
  shareCode: string;
  finished: boolean;
  /** Date.now() of the last save. */
  updatedAt: number;
}

/** Finished solves kept, newest first. */
export const MAX_FINISHED = 100;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Finished solves older than this go. */
export const FINISHED_MAX_AGE_MS = 365 * DAY_MS;
/** Unfinished solves untouched for this long go. */
export const OPEN_MAX_AGE_MS = 30 * DAY_MS;

const DB_NAME = 'pidoku-solves';
const STORE = 'solves';

/** The records past the caps: beyond the newest MAX_FINISHED finished ones, or too old. */
export function toDrop(records: readonly Pick<SolveRecord, 'key' | 'finished' | 'updatedAt'>[], now: number): string[] {
  const drop: string[] = [];
  const finished = records.filter((r) => r.finished).sort((a, b) => b.updatedAt - a.updatedAt);
  finished.forEach((r, i) => {
    if (i >= MAX_FINISHED || now - r.updatedAt > FINISHED_MAX_AGE_MS) drop.push(r.key);
  });
  for (const r of records) if (!r.finished && now - r.updatedAt > OPEN_MAX_AGE_MS) drop.push(r.key);
  return drop;
}

let opening: Promise<IDBDatabase | null> | null = null;

function database(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  opening ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'key' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}

/** Runs one request in a transaction; null on any failure. */
async function run<T>(mode: IDBTransactionMode, make: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await database();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const request = make(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Saves a record; on a full disk, drops the older half of the finished solves and tries once more. */
async function put(record: SolveRecord): Promise<boolean> {
  const db = await database();
  if (!db) return false;
  const attempt = () =>
    new Promise<'ok' | 'full' | 'failed'>((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(record);
        tx.oncomplete = () => resolve('ok');
        tx.onabort = () => resolve(tx.error?.name === 'QuotaExceededError' ? 'full' : 'failed');
      } catch (e) {
        resolve(e instanceof DOMException && e.name === 'QuotaExceededError' ? 'full' : 'failed');
      }
    });
  const first = await attempt();
  if (first !== 'full') return first === 'ok';
  const finished = ((await run('readonly', (s) => s.getAll())) ?? []).filter((r: SolveRecord) => r.finished);
  finished.sort((a, b) => a.updatedAt - b.updatedAt);
  for (const r of finished.slice(0, Math.ceil(finished.length / 2))) await run('readwrite', (s) => s.delete(r.key));
  return (await attempt()) === 'ok';
}

const openKey = (shareCode: string) => `${shareCode}:open`;

/** The solve in progress of this puzzle, if this browser has one. */
export async function loadOpenSolve(shareCode: string): Promise<SolveRecord | null> {
  return run<SolveRecord | undefined>('readonly', (s) => s.get(openKey(shareCode))).then((r) => r ?? null);
}

/** The latest finished solve of this puzzle, if this browser has one. */
export async function loadFinishedSolve(shareCode: string): Promise<SolveRecord | null> {
  return run<SolveRecord | undefined>('readonly', (s) => s.get(shareCode)).then((r) => r ?? null);
}

export async function saveOpenSolve(shareCode: string, log: MoveLog): Promise<void> {
  await put({ ...log, key: openKey(shareCode), shareCode, finished: false, updatedAt: Date.now() });
}

export async function discardOpenSolve(shareCode: string): Promise<void> {
  await run('readwrite', (s) => s.delete(openKey(shareCode)));
}

/** The solve is finished: it replaces the puzzle's earlier finished one, and the caps are applied. */
export async function finishSolve(shareCode: string, log: MoveLog): Promise<void> {
  await put({ ...log, key: shareCode, shareCode, finished: true, updatedAt: Date.now() });
  await discardOpenSolve(shareCode);
  const all = (await run<SolveRecord[]>('readonly', (s) => s.getAll())) ?? [];
  for (const key of toDrop(all, Date.now())) await run('readwrite', (s) => s.delete(key));
}

/**
 * Files a finished solve logged under one key under another: a party race's, logged under the
 * party's puzzle until its share code is known (see components/party/useCarryRaceSolves.ts).
 */
export async function moveFinishedSolve(from: string, to: string): Promise<void> {
  const record = await loadFinishedSolve(from);
  if (!record) return;
  const { events, notesTruncated, partial } = record;
  await finishSolve(to, { events, notesTruncated, partial });
  await run('readwrite', (s) => s.delete(from));
}

/** Forgets every solve: on signing out or deleting the account, so the next person can't see them. */
export async function clearSolves(): Promise<void> {
  await run('readwrite', (s) => s.clear());
}

/**
 * Asks the browser not to clear this site's storage when space runs low. Firefox asks the player,
 * so it's only called when a supporter opens their comparison, where it makes sense.
 */
export function requestPersistence(): void {
  try {
    void navigator.storage?.persist?.().catch(() => {});
  } catch {
    // Not offered here; the history just stays best-effort.
  }
}
