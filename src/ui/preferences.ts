/**
 * 用户偏好：输入判定（大小写 / 标点）与双语遮挡，保存在 localStorage。
 *
 * 用模块级快照 + useSyncExternalStore 让设置面板与练习页共享同一份状态：
 * 在设置里一开一关，正在练习的会话立刻按新规则比对，不需要重新进入文档。
 * 同一浏览器的其它标签页通过 storage 事件同步。
 */

import { useSyncExternalStore } from 'react';
import { DEFAULT_INPUT_RULES, type InputRules } from '../domain/typing/inputRules';

export const IGNORE_CASE_KEY = 'finger.ignoreCase';
export const SKIP_SYMBOLS_KEY = 'finger.skipSymbols';
export const MASK_ENGLISH_KEY = 'finger.maskEnglish';

export interface Preferences {
  readonly inputRules: InputRules;
  /** 双语模式下是否遮挡英文原文 */
  readonly maskEnglish: boolean;
}

function storage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

function readFlag(key: string, fallback: boolean): boolean {
  const raw = storage()?.getItem(key);
  if (raw === '1' || raw === 'true') return true;
  if (raw === '0' || raw === 'false') return false;
  return fallback;
}

function read(): Preferences {
  return {
    inputRules: {
      ignoreCase: readFlag(IGNORE_CASE_KEY, DEFAULT_INPUT_RULES.ignoreCase),
      skipSymbols: readFlag(SKIP_SYMBOLS_KEY, DEFAULT_INPUT_RULES.skipSymbols),
    },
    maskEnglish: readFlag(MASK_ENGLISH_KEY, false),
  };
}

function persist(key: string, value: boolean): void {
  try {
    storage()?.setItem(key, value ? '1' : '0');
  } catch {
    // 隐私模式下 localStorage 不可用：设置仍在当前页面生效
  }
}

let snapshot: Preferences = read();
const listeners = new Set<() => void>();

function same(a: Preferences, b: Preferences): boolean {
  return (
    a.maskEnglish === b.maskEnglish &&
    a.inputRules.ignoreCase === b.inputRules.ignoreCase &&
    a.inputRules.skipSymbols === b.inputRules.skipSymbols
  );
}

function emit(): void {
  for (const listener of listeners) listener();
}

function handleStorage(): void {
  const next = read();
  if (same(next, snapshot)) return;
  snapshot = next;
  emit();
}

/** 当前偏好快照（不变时引用稳定，可直接交给 useSyncExternalStore）。 */
export function getPreferences(): Preferences {
  return snapshot;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) window.addEventListener('storage', handleStorage);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener('storage', handleStorage);
  };
}

/** 组件订阅偏好；设置面板写、练习页读，两边即时同步。 */
export function usePreferences(): Preferences {
  return useSyncExternalStore(subscribe, getPreferences, getPreferences);
}

export function setInputRules(patch: Partial<InputRules>): void {
  const next: InputRules = { ...snapshot.inputRules, ...patch };
  if (
    next.ignoreCase === snapshot.inputRules.ignoreCase &&
    next.skipSymbols === snapshot.inputRules.skipSymbols
  ) {
    return;
  }
  snapshot = { ...snapshot, inputRules: next };
  persist(IGNORE_CASE_KEY, next.ignoreCase);
  persist(SKIP_SYMBOLS_KEY, next.skipSymbols);
  emit();
}

export function setMaskEnglish(value: boolean): void {
  if (snapshot.maskEnglish === value) return;
  snapshot = { ...snapshot, maskEnglish: value };
  persist(MASK_ENGLISH_KEY, value);
  emit();
}
