import { LIMITS } from '../constants';
import { atLine, makeError, type DocError } from '../errors';

export interface StructureOptions {
  readonly isMarkdown: boolean;
  readonly bilingual?: boolean;
}

function isBlank(line: string): boolean {
  return line.trim().length === 0;
}

function isFenceLine(line: string): boolean {
  return /^\s*```/.test(line);
}

function countCodePoints(line: string): number {
  let count = 0;
  for (const _character of line) count += 1;
  return count;
}

/**
 * 结构规则：
 * - 文件行数上限；
 * - 单行长度上限；
 * - 行尾不允许空白；
 * - 段落之间最多 1 个空行（代码块内部除外，首尾空行自动修剪不算错）。
 */
export function checkStructure(text: string, options: StructureOptions): DocError[] {
  const errors: DocError[] = [];
  const lines = text.split('\n');
  const maxLines = options.bilingual === true ? LIMITS.maxLinesBilingual : LIMITS.maxLines;
  const maxLineChars = options.bilingual === true ? LIMITS.maxLineCharsBilingual : LIMITS.maxLineChars;

  if (lines.length > maxLines) {
    errors.push(
      makeError('E006', `文件共 ${lines.length} 行，超过单文件上限 ${maxLines} 行`, {
        line: maxLines + 1,
        suggestion: '请把文档拆分成多个文件，或删除多余内容',
      }),
    );
  }

  // 标记出代码块区间：围栏内的空行不参与「连续空行」判定。
  const inCode: boolean[] = [];
  let fenceOpen = false;
  for (const line of lines) {
    if (options.isMarkdown && isFenceLine(line)) {
      inCode.push(true);
      fenceOpen = !fenceOpen;
      continue;
    }
    inCode.push(fenceOpen);
  }

  let firstContent = -1;
  let lastContent = -1;
  for (let index = 0; index < lines.length; index += 1) {
    if (!isBlank(lines[index] ?? '')) {
      if (firstContent === -1) firstContent = index;
      lastContent = index;
    }
  }

  let blankRun = 0;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    const lineNo = index + 1;

    if (isBlank(line)) {
      blankRun += 1;
      const insideCode = inCode[index] === true;
      // 只报告「段落之间」的第 2 个空行；首尾空行会被自动修剪，不算违规。
      if (
        !insideCode &&
        blankRun === 2 &&
        index > firstContent &&
        index < lastContent
      ) {
        errors.push(
          makeError('E009', '段落之间最多允许 1 个空行', {
            line: lineNo,
            excerpt: '（空行）',
            suggestion: '请删除多余的空行',
          }),
        );
      }
      continue;
    }
    blankRun = 0;

    const trailing = /[ ]+$/.exec(line);
    if (trailing !== null) {
      const column = line.length - trailing[0].length + 1;
      errors.push(
        makeError('E010', '行尾存在多余空格', {
          ...atLine(lineNo, column, line),
          suggestion: '请删除行尾空格',
        }),
      );
    }

    const length = countCodePoints(line);
    if (length > maxLineChars) {
      errors.push(
        makeError('E006', `该行有 ${length} 个字符，超过单行上限 ${maxLineChars}`, {
          line: lineNo,
          column: maxLineChars + 1,
          suggestion: `请手动断行，每行不超过 ${maxLineChars} 个字符`,
        }),
      );
    }

    if (errors.length >= LIMITS.maxErrorsReported) break;
  }

  return errors;
}
