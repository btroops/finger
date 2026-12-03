import { describe, expect, it } from 'vitest';
import { buildTypingDoc } from '../src/domain/parse/buildDoc';
import { paragraphOfPosition, startPoints } from '../src/domain/typing/startPoints';

describe('起点抽取', () => {
  it('每个可打字段落给出一个起点，序号递增、进度递增', () => {
    const doc = buildTypingDoc([
      ['Alpha one is the first line of this document.'],
      ['Beta two follows as the second paragraph.'],
      ['Gamma three closes the whole thing down.'],
    ]);

    const points = startPoints(doc);
    expect(points).toHaveLength(3);
    expect(points.map((point) => point.index)).toEqual([1, 2, 3]);
    expect(points.map((point) => point.preview.split(' ')[0])).toEqual(['Alpha', 'Beta', 'Gamma']);
    expect(points[0]?.pos).toBe(0);
    expect(points[0]?.percent).toBe(0);
    expect(points[1]?.percent).toBeGreaterThan(0);
    expect(points[2]?.percent).toBeGreaterThan(points[1]?.percent ?? 0);
    expect(points[2]?.percent).toBeLessThan(1);

    for (const point of points) {
      expect(doc.typable[point.pos]).toBe(true);
      expect(doc.text.startsWith(point.preview.slice(0, 12), point.pos)).toBe(true);
    }
  });

  it('双语语料只把英文段当起点，中文译文不参与', () => {
    const doc = buildTypingDoc([
      ['Good morning everyone.', '早上好各位。'],
      ['We start with typing practice.', '我们开始打字练习。'],
      ['Please keep your hands relaxed.', '请让双手保持放松。'],
    ]);
    expect(doc.bilingual).toBe(true);

    const points = startPoints(doc);
    expect(points).toHaveLength(3);
    expect(points.every((point) => /^[\x20-\x7e]+$/.test(point.preview))).toBe(true);
    expect(points.map((point) => doc.typable[point.pos])).toEqual([true, true, true]);
  });

  it('超长首行会被截断成摘要', () => {
    const long = 'This paragraph starts with a very long sentence that certainly will not fit into one picker row at all.';
    const doc = buildTypingDoc([[long]]);

    const point = startPoints(doc)[0];
    expect(point?.preview.endsWith('…')).toBe(true);
    expect(point?.preview.length).toBeLessThanOrEqual(73);
  });

  it('按位置反查段落序号', () => {
    const doc = buildTypingDoc([['First paragraph.'], ['Second paragraph.'], ['Third paragraph.']]);
    const points = startPoints(doc);

    expect(paragraphOfPosition(points, 0)).toBe(1);
    expect(paragraphOfPosition(points, points[1]?.pos ?? 0)).toBe(2);
    expect(paragraphOfPosition(points, doc.text.length)).toBe(3);
  });
});
