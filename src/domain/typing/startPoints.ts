import { countTypingCharsBefore } from '../parse/buildDoc';
import type { TypingDoc } from '../parse/types';
import { nextTypable } from './engine';

/** 一个可选的起始段落。 */
export interface StartPoint {
  /** 段落序号，从 1 开始（跳过空段与纯译文段） */
  readonly index: number;
  /** 该段第一个可输入字符在 text 中的下标 */
  readonly pos: number;
  /** 该段首行摘要，用于选择起点时辨认内容 */
  readonly preview: string;
  /** 0..1：从这里开始之前已经走过的整篇进度 */
  readonly percent: number;
}

const PREVIEW_LENGTH = 72;

/** 把文档拆成「可从这里开始」的段落起点，供起点选择器使用。 */
export function startPoints(doc: TypingDoc): StartPoint[] {
  const lineStarts: number[] = [];
  let offset = 0;
  for (const line of doc.lines) {
    lineStarts.push(offset);
    offset += line.length + 1;
  }

  const visited = new Set<number>();
  const points: StartPoint[] = [];
  for (let lineIndex = 0; lineIndex < doc.lines.length; lineIndex += 1) {
    if (doc.typableLines[lineIndex] !== true) continue;

    const paragraph = doc.paragraphOfLine[lineIndex] ?? lineIndex;
    if (visited.has(paragraph)) continue;
    visited.add(paragraph);

    const line = doc.lines[lineIndex] ?? '';
    const trimmed = line.trim();
    const pos = nextTypable(doc.typable, lineStarts[lineIndex] ?? 0);
    points.push({
      index: points.length + 1,
      pos,
      preview: trimmed.length > PREVIEW_LENGTH ? `${trimmed.slice(0, PREVIEW_LENGTH)}…` : trimmed,
      percent:
        doc.stats.chars === 0 ? 0 : countTypingCharsBefore(doc.text, pos, doc.typable) / doc.stats.chars,
    });
  }
  return points;
}

/** 某个位置属于第几段（用 startPoints 的序号口径，找不到就归到第 1 段）。 */
export function paragraphOfPosition(points: readonly StartPoint[], pos: number): number {
  let current = 1;
  for (const point of points) {
    if (point.pos > pos) break;
    current = point.index;
  }
  return current;
}
