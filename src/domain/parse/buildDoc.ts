import type { TypingDoc } from './types';

/** 可打字字符数 = 总字符数 - 换行数 */
export function countTypingChars(text: string): number {
  return countTypingCharsBefore(text, text.length);
}

/**
 * 统计 text[0, end) 区间内的可见字符数（不含换行）。
 * 引擎的 pos 会因为跳过换行而比「已输入字符数」大，这里统一换算。
 */
export function countTypingCharsBefore(text: string, end: number): number {
  const limit = Math.min(Math.max(end, 0), text.length);
  let count = 0;
  for (let index = 0; index < limit; index += 1) {
    if (text[index] !== '\n') count += 1;
  }
  return count;
}

/**
 * 把「分组」拼成最终的打字文本：
 * 组内多行 → '\n' 连接；组与组之间 → 一个空行（'\n\n'）。
 */
export function buildTypingDoc(groups: readonly string[][], warnings: readonly string[] = []): TypingDoc {
  const lines: string[] = [];
  const paragraphOfLine: number[] = [];

  groups.forEach((group, groupIndex) => {
    if (groupIndex > 0) {
      lines.push('');
      paragraphOfLine.push(groupIndex);
    }
    for (const line of group) {
      lines.push(line);
      paragraphOfLine.push(groupIndex);
    }
  });

  const text = lines.join('\n');
  const chars = countTypingChars(text);
  const words = text.split(/\s+/).filter((word) => word.length > 0).length;

  return {
    text,
    lines,
    paragraphOfLine,
    stats: {
      chars,
      words,
      paragraphs: groups.length,
      lineCount: lines.length,
    },
    warnings: [...warnings],
  };
}
