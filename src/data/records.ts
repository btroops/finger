/** 练习记录按用户名隔离，保存在当前浏览器；游客模式不写入。 */

export interface PracticeRecord {
  readonly id: string;
  readonly at: number;
  readonly fileName: string;
  readonly wpm: number;
  readonly accuracy: number;
  readonly mistakes: number;
  readonly elapsedMs: number;
  readonly typedChars: number;
}

export type PracticeRecordInput = Omit<PracticeRecord, 'id' | 'at'>;

const KEY_PREFIX = 'finger.records.v1.';
const MAX_RECORDS = 100;

function storageKey(username: string): string {
  return `${KEY_PREFIX}${encodeURIComponent(username)}`;
}

export function loadRecords(username: string): PracticeRecord[] {
  try {
    const raw = window.localStorage.getItem(storageKey(username));
    if (raw === null) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return (parsed as PracticeRecord[]).slice().sort((left, right) => right.at - left.at);
  } catch {
    return [];
  }
}

export function saveRecord(username: string, input: PracticeRecordInput): PracticeRecord[] {
  const id =
    globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
  const record: PracticeRecord = { ...input, id, at: Date.now() };
  const records = [record, ...loadRecords(username)].slice(0, MAX_RECORDS);
  window.localStorage.setItem(storageKey(username), JSON.stringify(records));
  return records;
}
