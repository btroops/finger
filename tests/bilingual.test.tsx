// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { hasCjk, isBilingualText } from '../src/domain/bilingual';
import { importFromText } from '../src/domain/import/importFile';
import type { TypingDoc } from '../src/domain/parse/types';
import { createEngineState, engineReducer } from '../src/domain/typing/engine';
import type { InputRules } from '../src/domain/typing/inputRules';
import { computeStats } from '../src/domain/typing/stats';
import { TextViewport } from '../src/ui/components/TextViewport';

afterEach(cleanup);

const BILINGUAL_MD = `**My Day**

---

I went to Tokyo — it was a truly unforgettable trip, and I loved every single moment of it.
我去了东京——这是一次真正难忘的旅行，我非常喜欢其中的每一刻。

We had amazing food and met some lovely people along the way, so I felt very happy.
我们一路上吃了很棒的食物，还遇到了一些很可爱的人，所以我感到非常开心。
`;

function lineStarts(text: string): number[] {
  const starts = [0];
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '\n') starts.push(index + 1);
  }
  return starts;
}

function typedThrough(doc: TypingDoc, until: number, rules?: InputRules) {
  let state = createEngineState(doc.text, doc.typable, rules === undefined ? {} : { rules });
  for (let index = 0; index < until; index += 1) {
    if (!doc.typable[index]) continue;
    state = engineReducer(state, { type: 'type', char: doc.text[index] ?? '', now: 1_000 + index });
  }
  return state;
}

describe('双语语料识别与导入', () => {
  it('只有含中日韩文字的文档才进入双语模式', () => {
    expect(isBilingualText(BILINGUAL_MD)).toBe(true);
    expect(isBilingualText('Hello world\nplain English')).toBe(false);
  });

  it('导入后保留英汉交替行，译文不混入打字文本', () => {
    const outcome = importFromText('bilingual.md', BILINGUAL_MD);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const { doc } = outcome.value;
    expect(doc.bilingual).toBe(true);
    expect(doc.lines.some(hasCjk)).toBe(true);
    expect(doc.lines.find((line) => line.startsWith('I went'))).toMatch(/^I went to Tokyo/);
    expect(doc.lines.find((line) => line.startsWith('I went'))).not.toContain('我去了');

    const cnIndex = doc.lines.findIndex(hasCjk);
    expect(cnIndex).toBeGreaterThan(0);
    expect(doc.typableLines[cnIndex]).toBe(false);
    expect(doc.typableLines[cnIndex - 1]).toBe(true);
    expect(doc.stats.chars).toBe(doc.typable.filter(Boolean).length);
  });

  it('英文行里的非 ASCII 标点只显示，不计入可打字字符', () => {
    const outcome = importFromText('bilingual.md', BILINGUAL_MD);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const { doc } = outcome.value;
    const dash = doc.text.indexOf('—');
    expect(dash).toBeGreaterThan(0);
    expect(doc.typable[dash]).toBe(false);
    expect(doc.text.slice(dash - 1, dash + 2)).toContain('—');
    expect(doc.stats.chars).not.toBe(doc.text.replace(/\n/g, '').length);
  });

  it('纯英文文档仍走原有严格 ASCII 校验', () => {
    const outcome = importFromText('plain.md', 'I went to Tokyo — it was great.');
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.errors.some((error) => error.code === 'E008')).toBe(true);
    }
  });
});

describe('双语语料的打字引擎', () => {
  it('打完英文行后光标直接跳到下一英文行，不要求输入中文', () => {
    const outcome = importFromText('bilingual.md', BILINGUAL_MD);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const { doc } = outcome.value;
    const starts = lineStarts(doc.text);
    const nextEnLine = starts.findIndex((start, index) => index > 0 && doc.text[start] === 'W');
    expect(nextEnLine).toBeGreaterThan(0);

    const state = typedThrough(doc, starts[nextEnLine] ?? doc.text.length);
    expect(state.pos).toBe(starts[nextEnLine]);
    expect(state.mistakes).toBe(0);
    expect(doc.text[state.pos]).toBe('W');
  });

  it('在英文行位置输入中文算错，光标不前进', () => {
    const outcome = importFromText('bilingual.md', BILINGUAL_MD);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const state = typedThrough(outcome.value.doc, 1);
    const wrong = engineReducer(state, { type: 'type', char: '我', now: 2_000 });
    expect(wrong.pos).toBe(state.pos);
    expect(wrong.mistakes).toBe(1);
  });

  it('WPM 与准确率只按英文可打字字符计算，完成后进度为 100%', () => {
    const outcome = importFromText('bilingual.md', BILINGUAL_MD);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const { doc } = outcome.value;
    // 这一条验证的是「统计只看英文」，标点是否跳过另有用例覆盖，这里按严格规则打字
    const state = typedThrough(doc, doc.text.length, { ignoreCase: false, skipSymbols: false });
    expect(state.status).toBe('finished');
    const stats = computeStats(state, 61_000);
    expect(stats.typedChars).toBe(doc.stats.chars);
    expect(stats.totalChars).toBe(doc.stats.chars);
    expect(stats.progress).toBe(1);
    expect(stats.accuracy).toBe(1);
    expect(stats.mistakes).toBe(0);
  });
});

describe('双语语料的界面渲染', () => {
  it('中文行以只读对照展示，光标只落在英文行', () => {
    const outcome = importFromText('bilingual.md', BILINGUAL_MD);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const { doc } = outcome.value;
    const { container } = render(
      <TextViewport text={doc.text} pos={0} wrongAt={null} paused={false} typableLines={doc.typableLines} />,
    );

    const translations = Array.from(container.querySelectorAll('.line--translation')).map(
      (line) => line.textContent ?? '',
    );
    expect(translations).toHaveLength(2);
    expect(translations[0]).toContain('我去了东京');
    expect(container.querySelector('.line--translation .ch--current')).toBeNull();
    expect(container.querySelector('.line--active .ch--current')).not.toBeNull();
  });
});

describe('dataset 目录中的真实语料', () => {
  it('35 份双语语料全部可以导入', () => {
    const datasets = import.meta.glob('../datasets/*.md', {
      query: '?raw',
      import: 'default',
      eager: true,
    }) as Record<string, string>;
    const files = Object.entries(datasets);
    expect(files.length).toBeGreaterThanOrEqual(35);

    for (const [file, text] of files) {
      const outcome = importFromText(file, text);
      expect(outcome.ok, `${file}: ${outcome.ok ? '' : JSON.stringify(outcome.errors.slice(0, 2))}`).toBe(true);
      if (outcome.ok) {
        expect(outcome.value.doc.bilingual).toBe(true);
        expect(outcome.value.doc.stats.chars).toBeGreaterThan(50);
      }
    }
  });
});
