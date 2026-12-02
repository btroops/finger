import { LIMITS, type ErrorCode } from '../constants';
import { makeError, type DocError } from '../errors';

/** 原文字符位置（1 起始），用于把解析错误映射回「第几行第几列」。 */
export interface Position {
  lineNo: number;
  column: number;
}

export type InlineResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly errors: DocError[] };

interface InlineLink {
  readonly text: string;
  readonly end: number;
}

function isWordCharacter(character: string | undefined): boolean {
  return character !== undefined && /[A-Za-z0-9]/.test(character);
}

/** 匹配 `[text](url)`，返回显示文本与结束位置（'(' 之后 ')' 的下一位）。 */
function matchInlineLink(input: string, start: number): InlineLink | null {
  const close = input.indexOf(']', start + 1);
  if (close === -1) return null;
  if (input[close + 1] !== '(') return null;
  const paren = input.indexOf(')', close + 2);
  if (paren === -1) return null;
  return { text: input.slice(start + 1, close), end: paren + 1 };
}

/** 找到下一个独立的 '*'（跳过 '**'）。 */
function findSingleStar(input: string, from: number): number {
  let cursor = from;
  while (cursor < input.length) {
    if (input[cursor] !== '*') {
      cursor += 1;
      continue;
    }
    if (input[cursor + 1] === '*') {
      cursor += 2;
      continue;
    }
    return cursor;
  }
  return -1;
}

/** 找到下划线闭合位置：其后必须是非单词字符（保护 snake_case）。 */
function findUnderscore(input: string, from: number): number {
  let cursor = from;
  while (cursor < input.length) {
    if (input[cursor] !== '_') {
      cursor += 1;
      continue;
    }
    if (!isWordCharacter(input[cursor + 1])) return cursor;
    cursor += 1;
  }
  return -1;
}

/**
 * 行内 Markdown 解析（白名单）。
 *
 * 参与打字：强调/删除线内容、行内代码内容、链接显示文本、自动链接 URL、反斜杠转义结果。
 * 不参与：emphasis 标记、反引号、URL 部分、图片（整张丢弃）。
 * 未列出的语法一律 E013；未闭合的标记 E012。
 */
export function parseInline(
  input: string,
  positions: readonly Position[],
  depth = 0,
): InlineResult {
  const errors: DocError[] = [];
  const output: string[] = [];
  const fallbackPosition: Position = { lineNo: 1, column: 1 };

  const positionAt = (at: number): Position => {
    if (positions.length === 0) return fallbackPosition;
    const clamped = Math.min(Math.max(at, 0), positions.length - 1);
    return positions[clamped] ?? fallbackPosition;
  };

  const report = (at: number, code: ErrorCode, message: string, suggestion?: string): void => {
    const position = positionAt(at);
    errors.push(
      suggestion === undefined
        ? makeError(code, message, { line: position.lineNo, column: position.column })
        : makeError(code, message, {
            line: position.lineNo,
            column: position.column,
            suggestion,
          }),
    );
  };

  const nested = (from: number, to: number): string | null => {
    if (depth + 1 > LIMITS.maxInlineDepth) {
      report(from, 'E013', `行内强调最多嵌套 ${LIMITS.maxInlineDepth} 层，请简化写法`);
      return null;
    }
    const result = parseInline(input.slice(from, to), positions.slice(from, to), depth + 1);
    if (!result.ok) {
      errors.push(...result.errors);
      return null;
    }
    return result.text;
  };

  let index = 0;
  let aborted = false;

  while (index < input.length && !aborted) {
    const character = input[index] ?? '';

    if (character === '\\') {
      const next = input[index + 1];
      if (next === undefined) {
        report(index, 'E012', '反斜杠转义缺少目标字符');
        aborted = true;
        break;
      }
      output.push(next);
      index += 2;
      continue;
    }

    if (character === '`') {
      const close = input.indexOf('`', index + 1);
      if (close === -1) {
        report(index, 'E012', '行内代码的反引号没有闭合', '请补上收尾的 `');
        aborted = true;
        break;
      }
      output.push(input.slice(index + 1, close));
      index = close + 1;
      continue;
    }

    if (character === '!' && input[index + 1] === '[') {
      const link = matchInlineLink(input, index + 1);
      if (link === null) {
        report(index, 'E012', '图片语法不完整，应为 ![替代文本](地址)');
        aborted = true;
        break;
      }
      // 图片整体不参与打字
      index = link.end;
      continue;
    }

    if (character === '[') {
      if (input[index + 1] === '^') {
        report(index, 'E013', '不支持脚注语法');
        aborted = true;
        break;
      }
      const link = matchInlineLink(input, index);
      if (link !== null) {
        const text = nested(index + 1, index + 1 + link.text.length);
        if (text === null) {
          aborted = true;
          break;
        }
        output.push(text);
        index = link.end;
        continue;
      }
      if (/^\[[^\]]*\]\[[^\]]*\]/.test(input.slice(index))) {
        report(index, 'E013', '不支持引用式链接，请改用 [文本](地址) 形式');
        aborted = true;
        break;
      }
      report(index, 'E012', '方括号没有闭合，或链接语法不完整');
      aborted = true;
      break;
    }

    if (character === '<') {
      const target = /^<([^<>\s]+)>/.exec(input.slice(index));
      if (target !== null) {
        const value = target[1] ?? '';
        if (/^[A-Za-z][A-Za-z0-9+.-]*:\S+$/.test(value) || /^[^\s@]+@[^\s@]+$/.test(value)) {
          output.push(value);
          index += target[0].length;
          continue;
        }
        report(index, 'E013', '不支持该尖括号语法，自动链接需为 http(s):// 或 mailto: 地址');
        aborted = true;
        break;
      }
      if (/^<\/?[A-Za-z!]/.test(input.slice(index))) {
        report(index, 'E013', '不支持 HTML 标签或注释');
        aborted = true;
        break;
      }
      output.push(character);
      index += 1;
      continue;
    }

    if (character === '$') {
      const isMath = /^\$\$[^$]+\$\$/.test(input.slice(index)) || /^\$[A-Za-z\\][^$]*\$/.test(input.slice(index));
      if (isMath) {
        report(index, 'E013', '不支持数学公式');
        aborted = true;
        break;
      }
      output.push(character);
      index += 1;
      continue;
    }

    if (character === '~') {
      if (input[index + 1] === '~') {
        const close = input.indexOf('~~', index + 2);
        if (close === -1) {
          report(index, 'E012', '删除线 ~~ 没有闭合');
          aborted = true;
          break;
        }
        const text = nested(index + 2, close);
        if (text === null) {
          aborted = true;
          break;
        }
        output.push(text);
        index = close + 2;
        continue;
      }
      output.push(character);
      index += 1;
      continue;
    }

    if (character === '*') {
      if (input[index + 2] === '*') {
        report(index, 'E013', '不支持 *** 三连星号，请拆分为 **加粗** 或 *斜体*');
        aborted = true;
        break;
      }
      if (input[index + 1] === '*') {
        const close = input.indexOf('**', index + 2);
        if (close === -1) {
          report(index, 'E012', '加粗 ** 没有闭合', '请补上收尾的 **；如果只是想输入星号，请写成 \\*');
          aborted = true;
          break;
        }
        const text = nested(index + 2, close);
        if (text === null) {
          aborted = true;
          break;
        }
        output.push(text);
        index = close + 2;
        continue;
      }
      const close = findSingleStar(input, index + 1);
      if (close === -1) {
        report(index, 'E012', '斜体 * 没有闭合', '如果只是想输入星号，请写成 \\*');
        aborted = true;
        break;
      }
      const text = nested(index + 1, close);
      if (text === null) {
        aborted = true;
        break;
      }
      output.push(text);
      index = close + 1;
      continue;
    }

    if (character === '_') {
      if (input[index + 1] === '_') {
        report(index, 'E013', '不支持 __ 加粗语法，请改用 **加粗**');
        aborted = true;
        break;
      }
      if (isWordCharacter(input[index - 1])) {
        // snake_case 里的下划线是普通字符
        output.push(character);
        index += 1;
        continue;
      }
      const close = findUnderscore(input, index + 1);
      if (close === -1) {
        report(index, 'E012', '斜体 _ 没有闭合');
        aborted = true;
        break;
      }
      const text = nested(index + 1, close);
      if (text === null) {
        aborted = true;
        break;
      }
      output.push(text);
      index = close + 1;
      continue;
    }

    output.push(character);
    index += 1;
  }

  if (aborted || errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, text: output.join('') };
}
