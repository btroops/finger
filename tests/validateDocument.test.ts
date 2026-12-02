import { describe, expect, it } from 'vitest';
import { decodeUtf8, findInvalidUtf8Offset } from '../src/domain/import/decode';
import { detectExtension } from '../src/domain/import/fileMeta';
import { validateDocument } from '../src/domain/validate/validateDocument';

/** 一段刚好合法的英文文本（65 个字符，满足 ≥50 的下限） */
const FILLER = 'The quick brown fox jumps over the lazy dog and keeps running.';

function validate(text: string, extension: '.txt' | '.md' = '.txt') {
  return validateDocument(text, { extension });
}

describe('detectExtension', () => {
  it('识别 .txt / .md 并忽略大小写', () => {
    expect(detectExtension('a.txt')).toBe('.txt');
    expect(detectExtension('B.TXT')).toBe('.txt');
    expect(detectExtension('note.md')).toBe('.md');
    expect(detectExtension('NOTE.MD')).toBe('.md');
  });

  it('拒绝其它扩展名', () => {
    expect(detectExtension('a.pdf')).toBeNull();
    expect(detectExtension('a.markdown')).toBeNull();
    expect(detectExtension('noext')).toBeNull();
  });

  it('以最后一个扩展名为准', () => {
    expect(detectExtension('archive.md.txt')).toBe('.txt');
    expect(detectExtension('v1.2.md')).toBe('.md');
  });
});

describe('validateDocument · 合法文档', () => {
  it('通过纯文本', () => {
    const result = validate(`${FILLER}\n${FILLER}`);
    expect(result.ok).toBe(true);
    expect(result.errors).toHaveLength(0);
  });

  it('允许首尾空行（会被自动修剪）', () => {
    const result = validate(`\n\n${FILLER}\n\n`);
    expect(result.ok).toBe(true);
  });

  it('允许段落之间恰好一个空行', () => {
    const result = validate(`${FILLER}\n\n${FILLER}`);
    expect(result.ok).toBe(true);
  });
});

describe('validateDocument · 空内容与篇幅', () => {
  it('空字符串报 E004', () => {
    const result = validate('');
    expect(result.ok).toBe(false);
    expect(result.errors[0]?.code).toBe('E004');
  });

  it('纯空白报 E004', () => {
    const result = validate('   \n\n\t\n  ');
    expect(result.errors[0]?.code).toBe('E004');
  });

  it('字符过少报 E005', () => {
    const result = validate('Too short.');
    expect(result.ok).toBe(false);
    expect(result.errors.map((error) => error.code)).toContain('E005');
  });

  it('超过上限时拒绝（E006）', () => {
    const longLine = 'a'.repeat(201);
    const result = validate(`${FILLER}\n${longLine}`);
    const error = result.errors.find((item) => item.code === 'E006');
    expect(error?.line).toBe(2);
    expect(error?.column).toBe(201);
  });
});

describe('validateDocument · 字符白名单', () => {
  it('Tab 报 E007 并定位到列', () => {
    const result = validate(`${FILLER}\n\tIndented with a tab.`);
    const error = result.errors.find((item) => item.code === 'E007');
    expect(error).toBeDefined();
    expect(error?.line).toBe(2);
    expect(error?.column).toBe(1);
  });

  it('弯引号报 E008 并给出替换建议', () => {
    const result = validate(`He said \u201chello\u201d to the team.\n${FILLER}`);
    const error = result.errors[0];
    expect(error?.code).toBe('E008');
    expect(error?.line).toBe(1);
    expect(error?.column).toBe(9);
    expect(error?.suggestion).toContain('"');
  });

  it('NBSP 建议替换为普通空格', () => {
    const result = validate(`Word\u00a0boundary and the rest of this sentence.\n${FILLER}`);
    const error = result.errors[0];
    expect(error?.code).toBe('E008');
    expect(error?.column).toBe(5);
    expect(error?.suggestion).toContain('普通空格');
  });

  it('em dash 建议替换为 -', () => {
    const result = validate(`Fast\u2014but accurate needs practice.\n${FILLER}`);
    expect(result.errors[0]?.suggestion).toContain('-');
  });

  it('全角标点与省略号都被拒绝', () => {
    const result = validate(`Wait\u2026 really\uff1f And more text here.\n${FILLER}`);
    const codes = result.errors.map((error) => error.code);
    expect(codes.filter((code) => code === 'E008').length).toBe(2);
  });

  it('一次收集多个错误，并按行列排序', () => {
    const result = validate(`${FILLER}\nBad \u201cquote\u201d here\n\tTab line`);
    expect(result.errors.length).toBeGreaterThanOrEqual(2);
    const lines = result.errors.map((error) => error.line ?? 0);
    expect([...lines].sort((a, b) => a - b)).toEqual(lines);
    expect(lines).toContain(2);
    expect(lines).toContain(3);
  });
});

describe('validateDocument · 结构规则', () => {
  it('行尾空格报 E010', () => {
    const result = validate(`${FILLER}   \n${FILLER}`);
    const error = result.errors.find((item) => item.code === 'E010');
    expect(error?.line).toBe(1);
    expect(error?.column).toBe(FILLER.length + 1);
  });

  it('连续空行报 E009', () => {
    const result = validate(`${FILLER}\n\n\n${FILLER}`);
    const error = result.errors.find((item) => item.code === 'E009');
    expect(error?.line).toBe(3);
  });

  it('代码块内的连续空行不算违规', () => {
    const text = ['# Title', '', '```', 'line one', '', '', 'line two', '```', ''].join('\n');
    const result = validate(text, '.md');
    expect(result.errors.some((item) => item.code === 'E009')).toBe(false);
  });
});

describe('decodeUtf8', () => {
  it('拒绝非法 UTF-8 字节', () => {
    const bytes = new Uint8Array([0x41, 0x42, 0xff, 0x43]);
    expect(findInvalidUtf8Offset(bytes)).toBe(2);
    const result = decodeUtf8(bytes);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error.code).toBe('E002');
  });

  it('拒绝被截断的多字节序列', () => {
    const bytes = new Uint8Array([0xe4, 0xb8]);
    expect(findInvalidUtf8Offset(bytes)).toBe(0);
  });

  it('接受合法多字节字符（之后再被字符合法性规则拒绝）', () => {
    const bytes = new TextEncoder().encode('中文');
    expect(findInvalidUtf8Offset(bytes)).toBeNull();
  });

  it('剥离 BOM 并统一换行', () => {
    const bytes = new TextEncoder().encode('\ufeffHello\r\nWorld');
    const result = decodeUtf8(bytes);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.text).toBe('Hello\nWorld');
      expect(result.warnings).toHaveLength(2);
    }
  });
});
