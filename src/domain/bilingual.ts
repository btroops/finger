/**
 * 双语语料识别：含中日韩文字的行视为译文，只显示、不参与打字。
 *
 * 英文行中的非 ASCII 字符（如 em dash、£）同样只显示、不参与打字，
 * 让「用户打英文」在真实语料上成立。没有中日韩文字的文档保持原有的
 * ASCII-only 严格校验，行为完全不变。
 */

const CJK_PATTERN = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/;

export function hasCjk(line: string): boolean {
  return CJK_PATTERN.test(line);
}

export function isBilingualText(text: string): boolean {
  return text.split('\n').some(hasCjk);
}

/** 可打印 ASCII（0x20-0x7E），一个 UTF-16 码元算一个位置。 */
export function isTypableChar(character: string): boolean {
  const code = character.charCodeAt(0);
  return code >= 0x20 && code <= 0x7e;
}

/**
 * 生成与 text 等长的逐字符标记：译文行、非 ASCII 字符、换行都不可打字。
 */
export function buildTypableMask(lines: readonly string[]): boolean[] {
  const mask: boolean[] = [];
  lines.forEach((line, index) => {
    if (index > 0) mask.push(false);
    const translation = hasCjk(line);
    for (let offset = 0; offset < line.length; offset += 1) {
      const character = line[offset] ?? '';
      mask.push(!translation && isTypableChar(character));
    }
  });
  return mask;
}

/** 双语文档中的可打字字符数；非双语文档走原有计数逻辑。 */
export function countTypableChars(text: string): number {
  return buildTypableMask(text.split('\n')).reduce((total, typable) => total + (typable ? 1 : 0), 0);
}
