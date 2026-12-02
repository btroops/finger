/**
 * 语料库：构建时扫描项目根目录下的 datasets/*.md，用户可点选任意一篇直接练习。
 * 若 datasets/ 不存在或为空，则回退到内置语料（内置双语示例 + samples/valid-*）。
 *
 * 内容按需加载（import.meta.glob 不带 eager），避免 35 篇语料全部打进首屏 JS。
 */

export interface LibraryEntry {
  readonly id: string;
  /** 传给导入流水线的文件名，决定扩展名 */
  readonly name: string;
  readonly title: string;
  readonly source: 'datasets' | 'builtin';
  readonly load: () => Promise<string>;
}

type RawModules = Record<string, () => Promise<string>>;

const BUILTIN_BILINGUAL_NAME = 'builtin-bilingual.md';
const BUILTIN_BILINGUAL_TITLE = '内置双语示例';
const BUILTIN_BILINGUAL = `**A Quiet Morning**

---

I woke up before sunrise — the whole city was still asleep, and for once nothing felt urgent.
我在日出前醒来——整座城市还在沉睡，难得一切都显得不那么急迫。

I made a cup of coffee and sat by the window, watching the streets slowly come to life.
我泡了一杯咖啡，坐在窗边，看着街道慢慢苏醒。

It was a simple morning, but it gave me the energy to face the rest of the day.
那是一个简单的早晨，却给了我面对接下来一天的力气。
`;

const datasetModules = import.meta.glob('../../datasets/*.md', {
  query: '?raw',
  import: 'default',
}) as RawModules;

const builtinModules = import.meta.glob('../../samples/valid-*.{md,txt}', {
  query: '?raw',
  import: 'default',
}) as RawModules;

function fileNameOf(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

export function titleFromFileName(name: string): string {
  return name
    .replace(/\.(md|txt)$/i, '')
    .replace(/^\d+[_\-\s]*/, '')
    .replace(/_bilingual$/i, '')
    .replace(/[_\-]+/g, ' ')
    .replace(/\bvalid\s*/i, '')
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function makeEntry(path: string, load: () => Promise<string>, source: LibraryEntry['source']): LibraryEntry {
  const name = fileNameOf(path);
  return { id: path, name, title: titleFromFileName(name), source, load };
}

/** 抽取成纯函数，便于单测「没有 datasets 时回退内置」。 */
export function selectLibraryEntries(datasetFiles: RawModules, builtinFiles: RawModules): LibraryEntry[] {
  const datasets = Object.entries(datasetFiles)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([path, load]) => makeEntry(path, load, 'datasets'));
  if (datasets.length > 0) return datasets;

  const builtin: LibraryEntry[] = [
    {
      id: BUILTIN_BILINGUAL_NAME,
      name: BUILTIN_BILINGUAL_NAME,
      title: BUILTIN_BILINGUAL_TITLE,
      source: 'builtin',
      load: () => Promise.resolve(BUILTIN_BILINGUAL),
    },
  ];
  for (const [path, load] of Object.entries(builtinFiles).sort(([left], [right]) => left.localeCompare(right))) {
    builtin.push(makeEntry(path, load, 'builtin'));
  }
  return builtin;
}

export const libraryEntries: readonly LibraryEntry[] = selectLibraryEntries(datasetModules, builtinModules);
export const hasDatasetCorpus = Object.keys(datasetModules).length > 0;
