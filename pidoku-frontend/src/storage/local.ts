/**
 * localStorage, as Pidoku uses it: JSON values, and never an error. Each feature's `storage.ts` says what it
 * keeps; what several features read is beside this file.
 */

/** Every key starts the same, so clearing what Pidoku keeps in this browser (`clearAllLocalData`) misses none. */
export type StorageKey = `pidoku:${string}`;

export function read<T>(key: StorageKey): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  } catch {
    return null;
  }
}

export function write(key: StorageKey, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or disabled (private mode): the game still works, it just won't persist.
  }
}

export function remove(key: StorageKey): void {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage disabled: there was nothing saved to remove.
  }
}

/** The keys kept that start with `prefix`; none when storage is disabled. */
function keysWith(prefix: StorageKey): StorageKey[] {
  try {
    return Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)).filter((k): k is StorageKey => k?.startsWith(prefix) ?? false);
  } catch {
    return [];
  }
}

export function hasAny(prefix: StorageKey): boolean {
  return keysWith(prefix).length > 0;
}

export function removeAll(prefix: StorageKey): void {
  for (const key of keysWith(prefix)) remove(key);
}
