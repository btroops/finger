import { describe, expect, it } from 'vitest';
import { selectLibraryEntries, titleFromFileName } from '../src/data/library';

type Modules = Record<string, () => Promise<string>>;

function fakeModules(paths: readonly string[]): Modules {
  return Object.fromEntries(paths.map((path) => [path, () => Promise.resolve('content')]));
}

describe('语料库扫描', () => {
  it('datasets 存在时只列出 datasets，并按文件名排序', async () => {
    const entries = selectLibraryEntries(
      fakeModules(['../../datasets/02_second.md', '../../datasets/01_first.md']),
      fakeModules(['../../samples/valid-basic.md']),
    );

    expect(entries.map((entry) => entry.name)).toEqual(['01_first.md', '02_second.md']);
    expect(entries.every((entry) => entry.source === 'datasets')).toBe(true);
    expect(await entries[0]?.load()).toBe('content');
  });

  it('datasets 不存在时回退到内置语料，且内置双语示例排在首位', async () => {
    const entries = selectLibraryEntries(
      {},
      fakeModules(['../../samples/valid-basic.md', '../../samples/valid-plain.txt']),
    );

    expect(entries.map((entry) => entry.name)).toEqual([
      'builtin-bilingual.md',
      'valid-basic.md',
      'valid-plain.txt',
    ]);
    expect(entries[0]?.source).toBe('builtin');
    expect(entries[0]?.title).toBe('内置双语示例');
    expect(await entries[0]?.load()).toContain('我在日出前醒来');
  });

  it('展示标题从文件名推导', () => {
    expect(titleFromFileName('01_Moving_to_Tokyo_alone_bilingual.md')).toBe('Moving To Tokyo Alone');
    expect(titleFromFileName('valid-plain.txt')).toBe('Plain');
  });
});
