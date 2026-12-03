// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GUEST_SCOPE,
  clearProgress,
  fileDocKey,
  libraryDocKey,
  loadProgress,
  loadProgressMap,
  saveProgress,
} from '../src/data/progress';

const PROGRESS = {
  fileName: 'demo.md',
  pos: 12,
  totalChars: 100,
  percent: 0.12,
  paragraph: 2,
  mistakes: 3,
  backspaces: 1,
  elapsedMs: 4000,
  correctChars: 10,
  completed: false,
} as const;

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('练习进度存储', () => {
  it('保存后能按文档读回，并补上 updatedAt', () => {
    expect(loadProgress(GUEST_SCOPE, 'lib:a')).toBeNull();

    const saved = saveProgress(GUEST_SCOPE, 'lib:a', PROGRESS);

    expect(saved.updatedAt).toBeGreaterThan(0);
    expect(loadProgress(GUEST_SCOPE, 'lib:a')).toEqual(saved);
    expect(loadProgress(GUEST_SCOPE, 'lib:b')).toBeNull();
  });

  it('覆盖同一篇文档时只保留最新一份', () => {
    saveProgress(GUEST_SCOPE, 'lib:a', PROGRESS);
    const latest = saveProgress(GUEST_SCOPE, 'lib:a', { ...PROGRESS, pos: 40, percent: 0.4 });

    const map = loadProgressMap(GUEST_SCOPE);
    expect(Object.keys(map)).toEqual(['lib:a']);
    expect(map['lib:a']?.pos).toBe(40);
    expect(latest.pos).toBe(40);
  });

  it('清除进度只影响指定文档', () => {
    saveProgress(GUEST_SCOPE, 'lib:a', PROGRESS);
    saveProgress(GUEST_SCOPE, 'lib:b', PROGRESS);

    clearProgress(GUEST_SCOPE, 'lib:a');

    expect(loadProgress(GUEST_SCOPE, 'lib:a')).toBeNull();
    expect(loadProgress(GUEST_SCOPE, 'lib:b')).not.toBeNull();
  });

  it('游客与账号各自的进度互不干扰', () => {
    saveProgress(GUEST_SCOPE, 'lib:a', { ...PROGRESS, pos: 5, percent: 0.05 });
    saveProgress('alice', 'lib:a', { ...PROGRESS, pos: 80, percent: 0.8 });

    expect(loadProgress(GUEST_SCOPE, 'lib:a')?.pos).toBe(5);
    expect(loadProgress('alice', 'lib:a')?.pos).toBe(80);
    expect(loadProgress(GUEST_SCOPE, 'lib:a')?.correctChars).toBe(10);
  });

  it('损坏或不合法的条目被丢弃，不影响其它文档', () => {
    window.localStorage.setItem('finger.progress.v1.guest', '{"lib:good": {"pos": 1}}');
    expect(loadProgressMap(GUEST_SCOPE)).toEqual({});

    window.localStorage.setItem(
      'finger.progress.v1.guest',
      JSON.stringify({
        'lib:ok': { ...PROGRESS, updatedAt: 10 },
        'lib:negative': { ...PROGRESS, pos: -3, updatedAt: 10 },
        'lib:text': { ...PROGRESS, percent: 'x', updatedAt: 10 },
        'lib:zero': { ...PROGRESS, totalChars: 0, updatedAt: 10 },
      }),
    );

    expect(Object.keys(loadProgressMap(GUEST_SCOPE))).toEqual(['lib:ok']);

    window.localStorage.setItem('finger.progress.v1.guest', 'not json');
    expect(loadProgressMap(GUEST_SCOPE)).toEqual({});
  });

  it('条目超过上限时丢掉最久没更新的', () => {
    let clock = 1_000;
    vi.spyOn(Date, 'now').mockImplementation(() => clock++);

    for (let index = 0; index < 121; index += 1) {
      saveProgress(GUEST_SCOPE, `lib:${index}`, { ...PROGRESS, pos: 1, percent: 0.01 });
    }

    const map = loadProgressMap(GUEST_SCOPE);
    expect(Object.keys(map)).toHaveLength(120);
    expect(map['lib:0']).toBeUndefined();
    expect(map['lib:120']).not.toBeUndefined();
  });

  it('文档键稳定：同名不同文、同文不同名都是不同身份', () => {
    const text = 'Typing Basics\n\nKeep your hands on the home row.';
    expect(fileDocKey('a.md', text)).toBe(fileDocKey('a.md', text));
    expect(fileDocKey('a.md', text)).not.toBe(fileDocKey('a.md', `${text}!`));
    expect(fileDocKey('a.md', text)).not.toBe(fileDocKey('b.md', text));
    expect(libraryDocKey('../../datasets/01.md')).toBe('lib:../../datasets/01.md');
  });
});
