/**
 * 练习进度：记住每篇文档「打到哪了」，刷新、切换文档、关掉页面之后都能接着打。
 *
 * - 只存在当前浏览器的 localStorage，和练习记录一样按账号隔离（未登录用 guest 桶）；
 * - 文档身份由 docKey 决定：语料库用 `lib:<id>`，导入的文件用「文件名 + 内容指纹」，
 *   这样同名不同文、改了内容的旧文件都不会串进度；
 * - 全部字段读回时都会做一次校验，损坏的条目直接丢弃，宁可从头开始也不要崩。
 */

import { fnv1a } from './hash';

export interface PracticeProgress {
  readonly fileName: string;
  /** 引擎下标：下一个待输入字符在 text 中的位置 */
  readonly pos: number;
  /** 整篇可输入字符数，用来识别「内容已经变了」的旧进度 */
  readonly totalChars: number;
  /** 整篇进度 0..1 */
  readonly percent: number;
  /** 所在段落序号（从 1 开始），用于提示文案 */
  readonly paragraph: number;
  readonly mistakes: number;
  readonly backspaces: number;
  readonly elapsedMs: number;
  /** 已正确输入的字符数，续打时并回统计 */
  readonly correctChars: number;
  readonly completed: boolean;
  readonly updatedAt: number;
}

export type ProgressMap = Record<string, PracticeProgress>;

/** 未登录时的进度桶，和练习记录一样区分游客与账号。 */
export const GUEST_SCOPE = 'guest';

const KEY_PREFIX = 'finger.progress.v1.';
const MAX_ENTRIES = 120;

function storageKey(scope: string): string {
  return `${KEY_PREFIX}${encodeURIComponent(scope)}`;
}

/** 语料库文档的身份：路径稳定，重命名才会换键。 */
export function libraryDocKey(entryId: string): string {
  return `lib:${entryId}`;
}

/** 导入文档的身份：同名文件只要内容不同就各算各的。 */
export function fileDocKey(fileName: string, text: string): string {
  return `file:${fileName}:${fnv1a(text)}`;
}

function nonNegativeNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function sanitize(value: unknown): PracticeProgress | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as Record<string, unknown>;

  const pos = nonNegativeNumber(record['pos']);
  const totalChars = nonNegativeNumber(record['totalChars']);
  const mistakes = nonNegativeNumber(record['mistakes']);
  const backspaces = nonNegativeNumber(record['backspaces']);
  const elapsedMs = nonNegativeNumber(record['elapsedMs']);
  if (pos === null || totalChars === null || mistakes === null || backspaces === null || elapsedMs === null) {
    return null;
  }
  if (totalChars <= 0) return null;

  // 字段存在但类型不对，说明这条数据被改坏了，直接丢弃；字段缺失则按旧格式推导
  const rawPercent = record['percent'];
  if (rawPercent !== undefined && nonNegativeNumber(rawPercent) === null) return null;

  const percent = nonNegativeNumber(rawPercent) ?? Math.min(1, pos / totalChars);
  const paragraph = nonNegativeNumber(record['paragraph']) ?? 1;
  const updatedAt = nonNegativeNumber(record['updatedAt']) ?? 0;
  const fileName = typeof record['fileName'] === 'string' ? record['fileName'] : '';

  return {
    fileName,
    pos: Math.trunc(pos),
    totalChars: Math.trunc(totalChars),
    percent: Math.min(1, percent),
    paragraph: Math.max(1, Math.trunc(paragraph)),
    mistakes: Math.trunc(mistakes),
    backspaces: Math.trunc(backspaces),
    elapsedMs: Math.trunc(elapsedMs),
    // 旧版本没有这个字段，缺失时按「已打字符 = 已到达位置 - 换算不回来」保守取 0
    correctChars: Math.trunc(nonNegativeNumber(record['correctChars']) ?? 0),
    completed: record['completed'] === true,
    updatedAt: Math.trunc(updatedAt),
  };
}

export function loadProgressMap(scope: string): ProgressMap {
  try {
    const raw = window.localStorage.getItem(storageKey(scope));
    if (raw === null) return {};
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};

    const map: ProgressMap = {};
    for (const [docKey, value] of Object.entries(parsed as Record<string, unknown>)) {
      const progress = sanitize(value);
      if (progress !== null) map[docKey] = progress;
    }
    return map;
  } catch {
    return {};
  }
}

export function loadProgress(scope: string, docKey: string): PracticeProgress | null {
  return loadProgressMap(scope)[docKey] ?? null;
}

function writeProgressMap(scope: string, map: ProgressMap): void {
  try {
    window.localStorage.setItem(storageKey(scope), JSON.stringify(map));
  } catch {
    // 隐私模式 / 配额不足时写不进去：本次练习照常可用，只是不会留下进度。
  }
}

/** 超出上限时先丢最久没动过的条目，避免 localStorage 无限膨胀。 */
function prune(map: ProgressMap): ProgressMap {
  const keys = Object.keys(map);
  if (keys.length <= MAX_ENTRIES) return map;

  const sorted = keys.sort((left, right) => (map[left]?.updatedAt ?? 0) - (map[right]?.updatedAt ?? 0));
  const kept: ProgressMap = {};
  for (const key of sorted.slice(keys.length - MAX_ENTRIES)) {
    const value = map[key];
    if (value !== undefined) kept[key] = value;
  }
  return kept;
}

export function saveProgress(
  scope: string,
  docKey: string,
  input: Omit<PracticeProgress, 'updatedAt'>,
): PracticeProgress {
  const progress: PracticeProgress = { ...input, updatedAt: Date.now() };
  const map = loadProgressMap(scope);
  map[docKey] = progress;
  writeProgressMap(scope, prune(map));
  return progress;
}

export function clearProgress(scope: string, docKey: string): void {
  const map = loadProgressMap(scope);
  if (!(docKey in map)) return;
  delete map[docKey];
  writeProgressMap(scope, map);
}
