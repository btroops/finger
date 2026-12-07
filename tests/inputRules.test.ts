import { describe, expect, it } from 'vitest';
import {
  DEFAULT_INPUT_RULES,
  applyInputRules,
  isSkippableSymbol,
  typableLinesOf,
  typedMatches,
} from '../src/domain/typing/inputRules';

describe('符号识别', () => {
  it('标点与符号算符号，空格、字母、数字不算', () => {
    for (const character of ['!', '"', '#', '%', '&', "'", '(', ')', '*', '+', ',', '-', '.', '/',
      ':', ';', '<', '=', '>', '?', '@', '[', '\\', ']', '^', '_', '`', '{', '|', '}', '~']) {
      expect(isSkippableSymbol(character), character).toBe(true);
    }
    for (const character of [' ', 'a', 'Z', '0', '9']) {
      expect(isSkippableSymbol(character), character).toBe(false);
    }
  });

  it('非 ASCII 字符（中文、em dash）不算 ASCII 符号', () => {
    expect(isSkippableSymbol('我')).toBe(false);
    expect(isSkippableSymbol('—')).toBe(false);
    expect(isSkippableSymbol('£')).toBe(false);
  });
});

describe('大小写比对', () => {
  it('忽略大小写时双向命中', () => {
    expect(typedMatches('A', 'a', true)).toBe(true);
    expect(typedMatches('a', 'A', true)).toBe(true);
    expect(typedMatches('Q', 'Q', true)).toBe(true);
  });

  it('大小写敏感时严格相等', () => {
    expect(typedMatches('A', 'a', false)).toBe(false);
    expect(typedMatches('A', 'A', false)).toBe(true);
  });

  it('忽略大小写不会把不同字母当成同一个', () => {
    expect(typedMatches('A', 'b', true)).toBe(false);
  });
});

describe('会话掩码', () => {
  it('跳过标点时把符号位置标记为不可输入，空格与字母保留', () => {
    const text = 'Hi, ok. 42%';
    const source = Array.from(text, () => true);
    const mask = applyInputRules(text, source, DEFAULT_INPUT_RULES);
    expect(mask.map((value) => (value ? '1' : '0')).join('')).toBe('11011101110');
  });

  it('关闭跳过标点时原样返回同一份掩码', () => {
    const mask = [true, true, true];
    expect(applyInputRules('a.b', mask, { ignoreCase: true, skipSymbols: false })).toBe(mask);
  });
});

describe('活动行重算', () => {
  it('整行只有标点时不参与输入；有字母的行保留', () => {
    const text = 'Hi\n---\nok';
    const mask = applyInputRules(text, Array.from(text, () => true), DEFAULT_INPUT_RULES);
    expect(typableLinesOf(text, mask)).toEqual([true, false, true]);
  });

  it('译文行本来就不可输入，结果仍为 false', () => {
    const text = 'Hello\n你好';
    const mask = applyInputRules(text, [true, true, true, true, true, false, false], DEFAULT_INPUT_RULES);
    expect(typableLinesOf(text, mask)).toEqual([true, false]);
  });
});
