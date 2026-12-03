import { useMemo, useState, type JSX } from 'react';
import type { LibraryEntry } from '../../data/library';

export interface LibraryEntryProgress {
  /** 展示文案：`续 30%` 或 `已完成` */
  readonly label: string;
  readonly completed: boolean;
  /** 悬停提示：上次停在哪一段 */
  readonly detail: string;
}

interface LibraryPanelProps {
  readonly entries: readonly LibraryEntry[];
  readonly busy: boolean;
  /** 语料来源文案，例如 `datasets/` 或 `内置语料` */
  readonly sourceLabel: string;
  /** 按 entry.id 索引的进度标记，没有进度的文档不出现 */
  readonly progress?: Readonly<Record<string, LibraryEntryProgress>>;
  readonly onPick: (entry: LibraryEntry) => void;
}

function isBilingual(entry: LibraryEntry): boolean {
  return /bilingual/i.test(entry.name) || entry.source === 'builtin';
}

/**
 * 语料库：搜索 + 紧凑列表。
 * 35 篇语料平铺成 35 张等重卡片会让视线无处落脚，改成带序号的单列清单，
 * 一屏能扫到更多标题，也便于键盘逐项 Tab。
 */
export function LibraryPanel({ entries, busy, sourceLabel, progress, onPick }: LibraryPanelProps): JSX.Element {
  const [query, setQuery] = useState('');
  const keyword = query.trim().toLowerCase();

  const visible = useMemo(() => {
    if (keyword === '') return entries;
    return entries.filter(
      (entry) =>
        entry.title.toLowerCase().includes(keyword) || entry.name.toLowerCase().includes(keyword),
    );
  }, [entries, keyword]);

  return (
    <section className="panel library" aria-labelledby="library-title">
      <header className="panel__head">
        <div className="panel__titles">
          <h2 className="panel__title" id="library-title">
            语料库
          </h2>
          <p className="panel__meta">
            {sourceLabel} · 共 {entries.length} 篇
          </p>
        </div>

        <label className="search">
          <span className="search__icon" aria-hidden="true">
            ⌕
          </span>
          <input
            className="search__input"
            type="search"
            value={query}
            placeholder="搜索标题…"
            aria-label="搜索语料"
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </header>

      <ul className="library__list">
        {visible.map((entry, index) => {
          const saved = progress?.[entry.id];
          return (
            <li key={entry.id}>
              <button
                type="button"
                className="library__item"
                disabled={busy}
                title={entry.title}
                onClick={() => onPick(entry)}
              >
                <span className="library__index" aria-hidden="true">
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span className="library__name">{entry.title}</span>
                <span className="library__tags">
                  {isBilingual(entry) && <span className="tag">双语</span>}
                  {entry.source === 'builtin' && <span className="tag tag--quiet">内置</span>}
                  {saved !== undefined && (
                    <span
                      className={`tag tag--progress${saved.completed ? ' tag--done' : ''}`}
                      title={saved.detail}
                    >
                      {saved.label}
                    </span>
                  )}
                </span>
                <span className="library__chevron" aria-hidden="true">
                  ›
                </span>
              </button>
            </li>
          );
        })}

        {visible.length === 0 && <li className="library__empty">没有匹配「{query.trim()}」的语料</li>}
      </ul>

      {keyword !== '' && visible.length > 0 && (
        <p className="library__foot">
          匹配 {visible.length} 篇 ·{' '}
          <button type="button" className="link" onClick={() => setQuery('')}>
            清除搜索
          </button>
        </p>
      )}
    </section>
  );
}
