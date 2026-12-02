import { describe, expect, it } from 'vitest';
import sampleMarkdown from '../samples/valid-basic.md?raw';
import { importFile, importFromText } from '../src/domain/import/importFile';

describe('导入流水线', () => {
  it('接受合法的 .md 文件并给出统计', async () => {
    const file = new File([sampleMarkdown], 'demo.md', { type: 'text/markdown' });
    const outcome = await importFile(file);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.value.extension).toBe('.md');
      expect(outcome.value.doc.stats.chars).toBeGreaterThan(50);
      expect(outcome.value.doc.text).toContain('Typing Basics');
      expect(outcome.value.doc.text).not.toContain('#');
    }
  });

  it('拒绝扩展名不符的文件', async () => {
    const file = new File(['plain text'], 'demo.pdf');
    const outcome = await importFile(file);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) {
      expect(outcome.fileName).toBe('demo.pdf');
      expect(outcome.errors[0]?.code).toBe('E001');
    }
  });

  it('拒绝非 UTF-8 编码的文件', async () => {
    const bytes = new Uint8Array([0xd6, 0xd0, 0xce, 0xc4]);
    const file = new File([bytes], 'gbk.txt');
    const outcome = await importFile(file);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.errors[0]?.code).toBe('E002');
  });

  it('拒绝空文件', async () => {
    const file = new File([], 'empty.txt');
    const outcome = await importFile(file);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.errors[0]?.code).toBe('E004');
  });

  it('拒绝含非法字符的合法扩展名文件', async () => {
    const file = new File(['He said \u201chi\u201d to everyone.'], 'quotes.txt');
    const outcome = await importFile(file);
    expect(outcome.ok).toBe(false);
    if (!outcome.ok) expect(outcome.errors.some((error) => error.code === 'E008')).toBe(true);
  });

  it('文本导入同样执行完整校验', () => {
    const bad = importFromText(
      'bad.md',
      'This paragraph starts **bold text but never closes the marker.',
    );
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.errors.some((error) => error.code === 'E012')).toBe(true);

    const good = importFromText('good.md', sampleMarkdown);
    expect(good.ok).toBe(true);
  });
});
