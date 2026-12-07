/**
 * 输入判定规则：大小写与标点符号的宽严设置。
 *
 * - `ignoreCase`：开启后 `a` 命中 `A`，用户不必按 Shift（配置开关，默认开启）；
 * - `skipSymbols`：开启后标点与其他 ASCII 符号不需要输入，由会话掩码自动跳过
 *   （默认开启）；关闭后回到「逐字符严格比对」。
 *
 * 规则只影响「是否算命中 / 是否要输入」，不改写原文，也不改变进度下标：
 * 掩码与 text 等长，pos 始终是 text 中的下标，因此切换规则后仍能续打。
 */

export interface InputRules {
  /** 不区分大小写 */
  readonly ignoreCase: boolean;
  /** 标点与符号免输入，自动跳过 */
  readonly skipSymbols: boolean;
}

/** 默认宽松：可直接打小写，标点无需输入。 */
export const DEFAULT_INPUT_RULES: InputRules = Object.freeze({
  ignoreCase: true,
  skipSymbols: true,
});

/**
 * 可打印 ASCII 中「标点与其他符号」：除空格、字母、数字以外的一切。
 * 空格不算符号（它分隔单词，必须输入），数字也不算符号。
 */
export function isSkippableSymbol(character: string): boolean {
  const code = character.charCodeAt(0);
  // 0x21 '!' ~ 0x7e '~'，排除 0x20 空格与不可打印字符
  if (code < 0x21 || code > 0x7e) return false;
  const isUppercase = code >= 0x41 && code <= 0x5a;
  const isLowercase = code >= 0x61 && code <= 0x7a;
  const isDigit = code >= 0x30 && code <= 0x39;
  return !isUppercase && !isLowercase && !isDigit;
}

/** 一次按键是否命中期望字符；大小写不敏感时把两侧统一成小写再比。 */
export function typedMatches(expected: string, typed: string, ignoreCase: boolean): boolean {
  if (typed === expected) return true;
  if (!ignoreCase) return false;
  return typed.toLowerCase() === expected.toLowerCase();
}

/**
 * 生成本次会话实际使用的可输入掩码。
 *
 * `skipSymbols` 关闭时直接返回调用方的掩码（保持引用相等，便于 memo）；
 * 开启时把标点与符号位置标记为「不需要输入」，其余判断（换行、译文行、
 * 非 ASCII）仍由上游掩码负责。
 */
export function applyInputRules(
  text: string,
  typable: readonly boolean[],
  rules: InputRules,
): readonly boolean[] {
  if (!rules.skipSymbols) return typable;

  let skipped = false;
  const mask = typable.map((value, index) => {
    if (!value) return false;
    const keep = !isSkippableSymbol(text[index] ?? '');
    if (!keep) skipped = true;
    return keep;
  });
  return skipped ? mask : typable;
}

/**
 * 按会话掩码重算「这一行是否需要输入」。
 * 整行都是标点（被跳过）时不再算活动行，界面上按只读行展示。
 */
export function typableLinesOf(text: string, typable: readonly boolean[]): boolean[] {
  const flags: boolean[] = [];
  let offset = 0;
  for (const line of text.split('\n')) {
    let any = false;
    for (let index = 0; index < line.length; index += 1) {
      if (typable[offset + index] === true) {
        any = true;
        break;
      }
    }
    flags.push(any);
    offset += line.length + 1;
  }
  return flags;
}
