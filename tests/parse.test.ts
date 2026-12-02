import { describe, expect, it } from 'vitest';
import goldenSample from '../samples/valid-basic.md?raw';
import { parseDocument } from '../src/domain/parse/parseDocument';
import { parseMarkdownBlocks } from '../src/domain/parse/markdown';
import { parsePlainTextBlocks } from '../src/domain/parse/plain';
import { sliceLines } from '../src/ui/components/TextViewport';

const EXPECTED_GOLDEN = [
  'Typing Basics',
  '',
  'Keep your hands on the home row. Use asdf and jklf. See the guide.',
  '',
  'Sit upright',
  'Look at the screen',
  '',
  '1. Warm up',
  '2. Type slowly',
  '',
  'Speed comes later.',
  '',
  'const x = 1;',
].join('\n');

describe('黄金样例：samples/valid-basic.md', () => {
  it('解析结果与规范 3.8 完全一致', () => {
    const result = parseDocument(goldenSample, '.md');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.doc.text).toBe(EXPECTED_GOLDEN);
    expect(result.doc.stats.paragraphs).toBe(6);
    expect(result.doc.stats.chars).toBe(EXPECTED_GOLDEN.replace(/\n/g, '').length);
  });

  it('切行信息与文本一致', () => {
    const result = parseDocument(goldenSample, '.md');
    if (!result.ok) throw new Error('示例文档应当解析成功');
    const lines = sliceLines(result.doc.text);
    expect(lines.map((line) => line.text)).toEqual(EXPECTED_GOLDEN.split('\n'));
    expect(lines[0]?.start).toBe(0);
  });
});

describe('Markdown 块级解析', () => {
  it('标题独立成段，段落内的软换行合并为空格', () => {
    const { groups, errors } = parseMarkdownBlocks('# Title\n\nFirst line\nsecond line.');
    expect(errors).toHaveLength(0);
    expect(groups).toEqual([['Title'], ['First line second line.']]);
  });

  it('无序列表支持 2 层缩进', () => {
    const { groups, errors } = parseMarkdownBlocks('- one\n- two\n  - two-a\n');
    expect(errors).toHaveLength(0);
    expect(groups).toEqual([['one', 'two', '  two-a']]);
  });

  it('有序列表保留编号', () => {
    const { groups } = parseMarkdownBlocks('1. first\n2. second\n');
    expect(groups).toEqual([['1. first', '2. second']]);
  });

  it('引用行合并为一个段落', () => {
    const { groups } = parseMarkdownBlocks('> line one\n> line two\n');
    expect(groups).toEqual([['line one line two']]);
  });

  it('代码块原样保留（含缩进）', () => {
    const { groups } = parseMarkdownBlocks('```js\nconst a = 1;\n  const b = 2;\n```\n');
    expect(groups).toEqual([['const a = 1;', '  const b = 2;']]);
  });

  it('代码块内容不做行内解析', () => {
    const { groups } = parseMarkdownBlocks('```\nconst re = /a*b/g;\n```\n');
    expect(groups).toEqual([['const re = /a*b/g;']]);
  });

  it('分隔线只产生段落边界', () => {
    const { groups, errors } = parseMarkdownBlocks('above\n\n---\n\nbelow\n');
    expect(errors).toHaveLength(0);
    expect(groups).toEqual([['above'], ['below']]);
  });
});

describe('Markdown 行内解析', () => {
  const inline = (source: string): string => {
    const { groups, errors } = parseMarkdownBlocks(`${source}\n`);
    expect(errors).toHaveLength(0);
    return (groups[0] ?? []).join('\n');
  };

  it('强调与删除线只保留文字', () => {
    expect(inline('Use **bold** and *italic* and ~~gone~~.')).toBe('Use bold and italic and gone.');
  });

  it('下划线斜体不破坏 snake_case', () => {
    expect(inline('Name it my_var_name and _this_ is italic.')).toBe('Name it my_var_name and this is italic.');
  });

  it('行内代码去掉反引号', () => {
    expect(inline('Type `asdf` now.')).toBe('Type asdf now.');
  });

  it('链接只保留显示文本', () => {
    expect(inline('Read [the guide](https://example.com/a) today.')).toBe('Read the guide today.');
  });

  it('自动链接保留 URL 本身', () => {
    expect(inline('Open <https://example.com/x> now.')).toBe('Open https://example.com/x now.');
  });

  it('图片整张跳过', () => {
    expect(inline('Before ![alt text](pic.png) after.')).toBe('Before after.');
  });

  it('反斜杠转义输出字面字符', () => {
    expect(inline('Literal \\*not italic\\* stars.')).toBe('Literal *not italic* stars.');
  });

  it('嵌套强调最多 2 层', () => {
    expect(inline('So **very *nested* text** here.')).toBe('So very nested text here.');
  });
});

describe('Markdown 语法错误（白名单策略）', () => {
  const codes = (source: string): string[] => parseMarkdownBlocks(source).errors.map((error) => error.code);

  it('未闭合的加粗报 E012', () => {
    expect(codes('This has **unclosed bold.')).toContain('E012');
  });

  it('未闭合的行内代码报 E012', () => {
    expect(codes('This has `unclosed code.')).toContain('E012');
  });

  it('未闭合的围栏代码块报 E012', () => {
    expect(codes('```\nconst a = 1;\n')).toContain('E012');
  });

  it('表格报 E013', () => {
    expect(codes('| a | b |\n| --- | --- |\n')).toContain('E013');
  });

  it('星号列表标记报 E013', () => {
    expect(codes('* item one\n')).toContain('E013');
  });

  it('任务列表报 E013', () => {
    expect(codes('- [ ] todo item\n')).toContain('E013');
  });

  it('HTML 报 E013', () => {
    expect(codes('<div class="note">hi</div>\n')).toContain('E013');
  });

  it('Setext 标题报 E013', () => {
    expect(codes('Title\n=====\n')).toContain('E013');
  });

  it('front matter 报 E013', () => {
    expect(codes('---\ntitle: demo\n---\n')).toContain('E013');
  });

  it('引用式链接报 E013', () => {
    expect(codes('See [text][ref] here.\n')).toContain('E013');
  });

  it('脚注报 E013', () => {
    expect(codes('See this note[^1] here.\n')).toContain('E013');
  });

  it('数学公式报 E013', () => {
    expect(codes('Formula $x + y$ inline.\n')).toContain('E013');
  });

  it('标题缺少空格报 E012', () => {
    expect(codes('#Title\n')).toContain('E012');
  });

  it('超过 6 级标题报 E013', () => {
    expect(codes('####### Too deep\n')).toContain('E013');
  });

  it('错误带有行号定位', () => {
    const errors = parseMarkdownBlocks('ok line\n\nBad **bold\n').errors;
    expect(errors[0]?.line).toBe(3);
  });
});

describe('纯文本解析', () => {
  it('空行分段，行内不合并', () => {
    const { groups } = parsePlainTextBlocks('a\nb\n\nc\n');
    expect(groups).toEqual([['a', 'b'], ['c']]);
  });

  it('保留行首缩进', () => {
    const { groups } = parsePlainTextBlocks('  indented line\n');
    expect(groups).toEqual([['  indented line']]);
  });
});

describe('解析后校验', () => {
  it('只有图片时拒绝（E014）', () => {
    const result = parseDocument('![alt](pic.png)', '.md');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]?.code).toBe('E014');
  });

  it('解析后过短时拒绝（E005）', () => {
    const result = parseDocument('# Hi', '.md');
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors[0]?.code).toBe('E005');
  });
});
