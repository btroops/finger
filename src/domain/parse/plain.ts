import type { BlockResult } from './markdown';

/**
 * .txt 解析：没有语法，逐行保留原文（含行首缩进），空行表示段落分隔。
 */
export function parsePlainTextBlocks(text: string): BlockResult {
  const groups: string[][] = [];
  let current: string[] = [];

  for (const rawLine of text.split('\n')) {
    const line = rawLine.replace(/ +$/, '');
    if (line.trim() === '') {
      if (current.length > 0) {
        groups.push(current);
        current = [];
      }
      continue;
    }
    current.push(line);
  }

  if (current.length > 0) groups.push(current);

  return { groups, errors: [] };
}
