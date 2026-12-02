import { isBilingualText } from '../bilingual';
import { LIMITS, type ErrorCode } from '../constants';
import { atLine, makeError, type DocError } from '../errors';

/** 常见「看着像 ASCII」的非 ASCII 字符 → 建议替换值。 */
const REPLACEMENTS: ReadonlyMap<number, string> = new Map<number, string>([
  [0x00a0, '普通空格'],
  [0x2000, '普通空格'],
  [0x2007, '普通空格'],
  [0x2009, '普通空格'],
  [0x202f, '普通空格'],
  [0x3000, '普通空格'],
  [0x2018, "'"],
  [0x2019, "'"],
  [0x201a, "'"],
  [0x201c, '"'],
  [0x201d, '"'],
  [0x201e, '"'],
  [0x2013, '-'],
  [0x2014, '-'],
  [0x2212, '-'],
  [0x2026, '...'],
  [0x200b, '（删除该字符）'],
  [0x200c, '（删除该字符）'],
  [0x200d, '（删除该字符）'],
  [0xfeff, '（删除该字符）'],
  [0xff0c, ','],
  [0xff0e, '.'],
  [0xff1a, ':'],
  [0xff1b, ';'],
  [0xff01, '!'],
  [0xff1f, '?'],
  [0xff08, '('],
  [0xff09, ')'],
  [0xff02, '"'],
  [0xff07, "'"],
  [0x2032, "'"],
  [0x2033, '"'],
  [0x00b4, "'"],
  [0x00b7, '.'],
]);

function hex(codePoint: number): string {
  return codePoint.toString(16).toUpperCase().padStart(4, '0');
}

function describeCharacter(codePoint: number, character: string): string {
  if (codePoint === 0x09) return 'Tab';
  if (codePoint < 0x20 || codePoint === 0x7f) return `控制字符 U+${hex(codePoint)}`;
  return `"${character}"（U+${hex(codePoint)}）`;
}

function suggestionFor(codePoint: number): string {
  const replacement = REPLACEMENTS.get(codePoint);
  if (replacement === undefined) return '请删除该字符，或改写为等价的 ASCII 字符';
  return `请替换为 ${replacement}`;
}

export interface CharacterCheckResult {
  errors: DocError[];
  /** 单行内出现的第一个非法字符列号，便于后续判断是否继续做结构校验 */
  invalidCount: number;
}

/**
 * 打字文本的字符白名单：可打印 ASCII（0x20-0x7E）+ 换行。
 * 这里逐行、逐码点检查，并给出 line:column 定位与替换建议。
 */
export function checkCharacters(text: string): CharacterCheckResult {
  const errors: DocError[] = [];
  const lines = text.split('\n');
  const bilingual = isBilingualText(text);
  let invalidCount = 0;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex] ?? '';
    if (line.length === 0) continue;
    let column = 0;

    for (const character of line) {
      column += 1;
      const codePoint = character.codePointAt(0) ?? 0;
      let code: ErrorCode | null = null;
      let message = '';
      let suggestion: string | undefined;

      if (codePoint === 0x09) {
        code = 'E007';
        message = `发现 Tab 字符，打字文本只允许空格`;
        suggestion = '请把 Tab 改为空格（推荐 2 个）';
      } else if (codePoint < 0x20 || codePoint === 0x7f) {
        code = 'E008';
        message = `发现不允许的${describeCharacter(codePoint, character)}`;
      } else if (codePoint > 0x7e && !bilingual) {
        code = 'E008';
        message = `发现非 ASCII 字符 ${describeCharacter(codePoint, character)}，打字文本只允许可打印 ASCII`;
        suggestion = suggestionFor(codePoint);
      }

      if (code !== null) {
        invalidCount += 1;
        const options = atLine(lineIndex + 1, column, line);
        errors.push(
          suggestion === undefined
            ? makeError(code, message, options)
            : makeError(code, message, { ...options, suggestion }),
        );
        if (errors.length >= LIMITS.maxErrorsReported) {
          return { errors, invalidCount };
        }
      }
    }
  }

  return { errors, invalidCount };
}
