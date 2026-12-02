import { describe, expect, it } from 'vitest';
import invalidHtml from '../samples/invalid-html.md?raw';
import invalidNonAscii from '../samples/invalid-nonascii.md?raw';
import invalidTab from '../samples/invalid-tab.md?raw';
import invalidTable from '../samples/invalid-table.md?raw';
import invalidUnclosed from '../samples/invalid-unclosed.md?raw';
import validBasic from '../samples/valid-basic.md?raw';
import validCode from '../samples/valid-code.md?raw';
import validPlain from '../samples/valid-plain.txt?raw';
import { importFromText } from '../src/domain/import/importFile';

function codesOf(outcome: ReturnType<typeof importFromText>): string[] {
  return outcome.ok ? [] : outcome.errors.map((error) => error.code);
}

describe('samples/ 目录：随仓库交付的验收样例', () => {
  it('valid-basic.md 可导入', () => {
    expect(importFromText('valid-basic.md', validBasic).ok).toBe(true);
  });

  it('valid-code.md 可导入（嵌套列表 / 代码块 / 强调）', () => {
    const outcome = importFromText('valid-code.md', validCode);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.value.doc.text).toContain('  keep wrists level');
      expect(outcome.value.doc.text).toContain('console.log(rows.join(\' \'));');
      expect(outcome.value.doc.text).not.toContain('**');
    }
  });

  it('valid-plain.txt 可导入', () => {
    expect(importFromText('valid-plain.txt', validPlain).ok).toBe(true);
  });

  it('invalid-nonascii.md 因非法字符被拒绝', () => {
    const codes = codesOf(importFromText('invalid-nonascii.md', invalidNonAscii));
    expect(codes).toContain('E008');
  });

  it('invalid-tab.md 因 Tab 被拒绝', () => {
    const codes = codesOf(importFromText('invalid-tab.md', invalidTab));
    expect(codes).toContain('E007');
  });

  it('invalid-unclosed.md 因语法未闭合被拒绝', () => {
    const codes = codesOf(importFromText('invalid-unclosed.md', invalidUnclosed));
    expect(codes).toContain('E012');
  });

  it('invalid-html.md 因 HTML 被拒绝', () => {
    const codes = codesOf(importFromText('invalid-html.md', invalidHtml));
    expect(codes).toContain('E013');
  });

  it('invalid-table.md 因表格被拒绝', () => {
    const codes = codesOf(importFromText('invalid-table.md', invalidTable));
    expect(codes).toContain('E013');
  });
});
