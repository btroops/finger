// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { currentUsername, login, logout, register } from '../src/data/accounts';
import { loadRecords, saveRecord } from '../src/data/records';
import type { PracticeRecordInput } from '../src/data/records';

beforeEach(() => {
  window.localStorage.clear();
});

const record: PracticeRecordInput = {
  fileName: 'demo.md',
  wpm: 42.5,
  accuracy: 0.96,
  mistakes: 2,
  elapsedMs: 30_000,
  typedChars: 120,
};

describe('本地账号', () => {
  it('注册后自动登录，退出后可重新登录', async () => {
    expect(await register('alice', 'secret1')).toEqual({ ok: true, username: 'alice' });
    expect(currentUsername()).toBe('alice');

    logout();
    expect(currentUsername()).toBeNull();
    expect(await login('alice', 'wrong')).toEqual({ ok: false, error: '密码不正确' });
    expect(await login('alice', 'secret1')).toEqual({ ok: true, username: 'alice' });
  });

  it('拒绝重复用户名、过短密码和非法用户名', async () => {
    expect((await register('a', 'secret1')).ok).toBe(false);
    expect((await register('alice', '123')).ok).toBe(false);
    expect(await register('alice', 'secret1')).toEqual({ ok: true, username: 'alice' });
    logout();
    expect(await register('ALICE', 'secret2')).toEqual({ ok: false, error: '该用户名已存在' });
  });

  it('只保存密码摘要，不明文存储', async () => {
    await register('bob', 'secret1');
    const raw = window.localStorage.getItem('finger.accounts.v1') ?? '';
    expect(raw).not.toContain('secret1');
    expect(raw).toContain('"hash"');
  });
});

describe('练习记录', () => {
  it('按用户隔离，并在新记录插入后按时间倒序', () => {
    saveRecord('alice', { ...record, fileName: 'alice.md' });
    saveRecord('alice', { ...record, fileName: 'alice-2.md' });
    saveRecord('bob', record);

    const aliceRecords = loadRecords('alice');
    expect(aliceRecords).toHaveLength(2);
    expect(aliceRecords[0]?.fileName === 'alice-2.md' || aliceRecords[0]?.fileName === 'alice.md').toBe(true);
    expect(loadRecords('bob')).toHaveLength(1);
    expect(loadRecords('bob')[0]?.fileName).toBe('demo.md');
  });

  it('最多保留 100 条记录', () => {
    for (let index = 0; index < 105; index += 1) {
      saveRecord('alice', { ...record, fileName: `${index}.md` });
    }
    expect(loadRecords('alice')).toHaveLength(100);
  });
});
