import { buildTypableMask, hasCjk, isTypableChar } from '../bilingual';
import type { TypingDoc } from './types';

/** 可打字字符数 = 总字符数 - 换行数；双语文档再排除译文行与非 ASCII 字符。 */
export function countTypingChars(text: string, typable?: readonly boolean[]): number {
  return countTypingCharsBefore(text, text.length, typable);
}

/**
 * 统计 text[0, end) 区间内的可输入字符数。
 * 引擎的 pos 会跳过换行与译文，这里统一换算成净字符数。
 */
export function countTypingCharsBefore(
  text: string,
  end: number,
  typable?: readonly boolean[],
): number {
  const limit = Math.min(Math.max(end, 0), text.length);
  let count = 0;
  for (let index = 0; index < limit; index += 1) {
    if (text[index] !== '\n' && (typable === undefined || typable[index] === true)) count += 1;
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
  const typable = buildTypableMask(lines);
  const typableLines = lines.map(
    (line) => !hasCjk(line) && Array.from(line).some((character) => isTypableChar(character)),
  );
  const bilingual = lines.some(hasCjk);
  const chars = countTypingChars(text, typable);

  let cursor = 0;
  const typingText = lines
    .map((line) => {
      const kept: string[] = [];
      for (let offset = 0; offset < line.length; offset += 1) {
        if (typable[cursor + offset] === true) kept.push(line[offset] ?? '');
      }
      cursor += line.length + 1;
      return kept.join('');
    })
    .join('\n');
  const words = typingText.split(/\s+/).filter((word) => word.length > 0).length;

  return {
    text,
    lines,
    paragraphOfLine,
    typable,
    typableLines,
    bilingual,
    stats: {
      chars,
      words,
      paragraphs: groups.length,
      lineCount: lines.length,
    },
    warnings: [...warnings],
  };
}
