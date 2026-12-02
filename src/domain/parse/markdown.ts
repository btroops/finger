import { hasCjk, isBilingualText } from '../bilingual';
import type { ErrorCode } from '../constants';
import { makeError, type DocError } from '../errors';
import { parseInline, type Position } from './inline';

interface Segment {
  readonly text: string;
  readonly lineNo: number;
  readonly columnOffset: number;
}

interface ParagraphPending {
  readonly kind: 'paragraph';
  readonly segments: Segment[];
}

interface QuotePending {
  readonly kind: 'quote';
  readonly segments: Segment[];
}

interface ListItemRaw {
  readonly text: string;
  readonly lineNo: number;
  readonly columnOffset: number;
  readonly marker: string;
  readonly ordered: boolean;
  readonly indent: number;
}

interface ListPending {
  readonly kind: 'list';
  readonly items: ListItemRaw[];
}

type Pending = ParagraphPending | QuotePending | ListPending;

export interface BlockResult {
  readonly groups: string[][];
  readonly errors: DocError[];
}

const HR_PATTERN = /^(\*{3,}|_{3,}|-{3,})$/;
const SETEXT_PATTERN = /^(=+|-+)$/;
const HEADING_PATTERN = /^(#{1,6})(.*)$/;
const LIST_PATTERN = /^([ ]*)([-*+]|\d{1,9}[.)])( +)(.*)$/;
const AUTOLINK_PATTERN = /^<[A-Za-z][A-Za-z0-9+.-]*:[^<>\s]+>/;

function collapseSpaces(text: string): string {
  return text.replace(/ {2,}/g, ' ');
}

function buildPositions(lineNo: number, columnOffset: number, text: string): Position[] {
  const positions: Position[] = [];
  for (let offset = 0; offset < text.length; offset += 1) {
    positions.push({ lineNo, column: columnOffset + offset + 1 });
  }
  return positions;
}

function joinSegments(segments: readonly Segment[]): { joined: string; positions: Position[] } {
  const parts: string[] = [];
  const positions: Position[] = [];
  segments.forEach((segment, order) => {
    if (order > 0) {
      parts.push(' ');
      positions.push({ lineNo: segment.lineNo, column: segment.columnOffset + 1 });
    }
    parts.push(segment.text);
    for (let offset = 0; offset < segment.text.length; offset += 1) {
      positions.push({ lineNo: segment.lineNo, column: segment.columnOffset + offset + 1 });
    }
  });
  return { joined: parts.join(''), positions };
}

function trimBlankEdges(lines: readonly string[]): string[] {
  let start = 0;
  let end = lines.length;
  while (start < end && (lines[start] ?? '').trim() === '') start += 1;
  while (end > start && (lines[end - 1] ?? '').trim() === '') end -= 1;
  return lines.slice(start, end);
}

function excerptOf(line: string): string {
  return line.length > 120 ? `${line.slice(0, 120)}…` : line;
}

/**
 * Markdown → 打字分组（每组 = 一个段落，组内每项 = 一行打字内容）。
 *
 * 只支持规范里列出的语法，其余一律报错，不做「尽量剥离」。
 */
export function parseMarkdownBlocks(text: string): BlockResult {
  const lines = text.split('\n');
  const bilingual = isBilingualText(text);
  const groups: string[][] = [];
  const errors: DocError[] = [];
  let pending: Pending | null = null;
  let codeBuffer: string[] | null = null;
  let codeOpenLine = 0;

  const pushError = (
    lineNo: number,
    column: number,
    lineText: string,
    code: ErrorCode,
    message: string,
    suggestion?: string,
  ): void => {
    const options = { line: lineNo, column, excerpt: excerptOf(lineText) };
    errors.push(
      suggestion === undefined
        ? makeError(code, message, options)
        : makeError(code, message, { ...options, suggestion }),
    );
  };

  const emitParagraph = (segments: readonly Segment[]): void => {
    if (segments.length === 0) return;

    // 双语语料：英文行 + 中文译文行是一个段落，但必须逐行保留，
    // 否则 joinSegments 会把两行合并成一行，译文就混进打字内容。
    if (bilingual && segments.some((segment) => hasCjk(segment.text))) {
      const outLines: string[] = [];
      for (const segment of segments) {
        if (hasCjk(segment.text)) {
          const translation = segment.text.trim();
          if (translation.length > 0) outLines.push(translation);
          continue;
        }
        const positions = buildPositions(segment.lineNo, segment.columnOffset, segment.text);
        const parsed = parseInline(segment.text, positions, 0);
        if (!parsed.ok) {
          errors.push(...parsed.errors);
          continue;
        }
        const body = collapseSpaces(parsed.text.trim());
        if (body.length > 0) outLines.push(body);
      }
      if (outLines.length > 0) groups.push(outLines);
      return;
    }

    const { joined, positions } = joinSegments(segments);
    const parsed = parseInline(joined, positions, 0);
    if (!parsed.ok) {
      errors.push(...parsed.errors);
      return;
    }
    const outputText = collapseSpaces(parsed.text.trim());
    if (outputText.length > 0) groups.push([outputText]);
  };

  const emitList = (items: readonly ListItemRaw[]): void => {
    const outLines: string[] = [];
    for (const item of items) {
      const positions = buildPositions(item.lineNo, item.columnOffset, item.text);
      const parsed = parseInline(item.text, positions, 0);
      if (!parsed.ok) {
        errors.push(...parsed.errors);
        continue;
      }
      const body = collapseSpaces(parsed.text.trim());
      if (body.length === 0) continue;
      const prefix = ' '.repeat(item.indent) + (item.ordered ? `${item.marker} ` : '');
      outLines.push(prefix + body);
    }
    if (outLines.length > 0) groups.push(outLines);
  };

  const flush = (): void => {
    const current = pending;
    if (current === null) return;
    pending = null;
    if (current.kind === 'paragraph' || current.kind === 'quote') {
      emitParagraph(current.segments);
      return;
    }
    emitList(current.items);
  };

  for (let index = 0; index < lines.length; index += 1) {
    const rawLine = lines[index] ?? '';
    const lineNo = index + 1;

    // 1) 代码块内部：原样收集，直到闭合围栏
    if (codeBuffer !== null) {
      if (rawLine.trim().startsWith('```')) {
        const codeLines = trimBlankEdges(codeBuffer);
        if (codeLines.length > 0) groups.push(codeLines);
        codeBuffer = null;
      } else {
        codeBuffer.push(rawLine.replace(/ +$/, ''));
      }
      continue;
    }

    const content = rawLine.replace(/ +$/, '');
    const trimmed = content.trim();

    // 2) 空行 = 块结束
    if (trimmed === '') {
      flush();
      continue;
    }

    // 3) 文件首行的 --- 视为 front matter（不支持）
    if (index === 0 && trimmed === '---') {
      pushError(lineNo, 1, content, 'E013', '不支持 front matter，请删除文件开头的 --- 配置块');
      continue;
    }

    // 4) 围栏代码块开始
    if (trimmed.startsWith('```')) {
      const info = trimmed.slice(3).trim();
      if (!/^[A-Za-z0-9_+#.-]*$/.test(info)) {
        pushError(lineNo, 1, content, 'E012', '代码块的语言标记不合法');
        continue;
      }
      flush();
      codeBuffer = [];
      codeOpenLine = lineNo;
      continue;
    }

    if (trimmed.startsWith('~~~')) {
      pushError(lineNo, 1, content, 'E013', '不支持 ~~~ 围栏，请改用 ``` 围栏代码块');
      continue;
    }

    // 5) Setext 标题（不支持）与分隔线
    if (SETEXT_PATTERN.test(trimmed)) {
      if (pending !== null && (pending.kind === 'paragraph' || pending.kind === 'quote')) {
        pushError(lineNo, 1, content, 'E013', '不支持 Setext 标题，请改用 # 表示标题');
        continue;
      }
      if (trimmed.startsWith('-')) {
        flush();
        continue;
      }
      pushError(lineNo, 1, content, 'E013', '不支持 === 分隔线');
      continue;
    }

    if (HR_PATTERN.test(trimmed)) {
      // *** / ___ 分隔线：只产生段落边界
      flush();
      continue;
    }

    // 6) 标题
    if (trimmed.startsWith('#')) {
      if (/^#{7,}/.test(trimmed)) {
        pushError(lineNo, 1, content, 'E013', '最多支持 6 级标题');
        continue;
      }
      const match = HEADING_PATTERN.exec(trimmed);
      if (match === null) {
        pushError(lineNo, 1, content, 'E012', '标题写法不正确');
        continue;
      }
      const rest = match[2] ?? '';
      if (rest.length === 0) {
        pushError(lineNo, 1, content, 'E012', '标题内容不能为空');
        continue;
      }
      if (!rest.startsWith(' ')) {
        pushError(lineNo, 1, content, 'E012', '标题的 # 之后必须有一个空格');
        continue;
      }
      const headingText = rest.slice(1).trim();
      if (headingText === '') {
        pushError(lineNo, 1, content, 'E012', '标题内容不能为空');
        continue;
      }
      flush();
      const columnOffset = Math.max(content.indexOf(headingText), 0);
      const parsed = parseInline(headingText, buildPositions(lineNo, columnOffset, headingText), 0);
      if (!parsed.ok) {
        errors.push(...parsed.errors);
        continue;
      }
      const outputText = collapseSpaces(parsed.text.trim());
      if (outputText.length > 0) groups.push([outputText]);
      continue;
    }

    // 7) 表格（不支持）
    const looksLikeTable =
      trimmed.startsWith('|') ||
      (/^[|\-: ]+$/.test(trimmed) && trimmed.includes('|') && trimmed.includes('-'));
    if (looksLikeTable) {
      pushError(lineNo, 1, content, 'E013', '不支持表格，请改写为普通段落或列表');
      continue;
    }

    // 8) HTML（不支持），但允许 <https://...> 自动链接
    if (
      !AUTOLINK_PATTERN.test(trimmed) &&
      (/^<\/?[A-Za-z!]/.test(trimmed) || trimmed.includes('<!--'))
    ) {
      pushError(lineNo, 1, content, 'E013', '不支持 HTML 标签或注释');
      continue;
    }

    // 9) 引用
    if (trimmed.startsWith('>')) {
      const body = trimmed.slice(1).trim();
      if (body === '') {
        flush();
        continue;
      }
      if (pending === null || pending.kind !== 'quote') {
        flush();
        pending = { kind: 'quote', segments: [] };
      }
      const columnOffset = Math.max(content.indexOf(body), 0);
      pending.segments.push({ text: body, lineNo, columnOffset });
      continue;
    }

    // 10) 列表
    const listMatch = LIST_PATTERN.exec(content);
    if (listMatch !== null) {
      const indent = (listMatch[1] ?? '').length;
      const marker = listMatch[2] ?? '';
      const spaces = listMatch[3] ?? ' ';
      const body = (listMatch[4] ?? '').trim();

      if (marker === '*' || marker === '+') {
        pushError(lineNo, indent + 1, content, 'E013', '无序列表只支持 - 标记，请把 * / + 改为 -');
        continue;
      }
      if (marker.endsWith(')')) {
        pushError(lineNo, indent + 1, content, 'E013', '有序列表只支持 1. 形式，请把 ) 改为 .');
        continue;
      }
      if (indent !== 0 && indent !== 2) {
        pushError(lineNo, indent + 1, content, 'E013', '列表缩进只能是 0 或 2 个空格（最多 2 层）');
        continue;
      }
      if (body === '') {
        pushError(lineNo, indent + 1, content, 'E012', '列表项内容不能为空');
        continue;
      }
      if (/^\[[ xX]\]/.test(body)) {
        pushError(lineNo, indent + 1, content, 'E013', '不支持任务列表 - [ ]');
        continue;
      }

      if (pending === null || pending.kind !== 'list') {
        flush();
        pending = { kind: 'list', items: [] };
      }
      pending.items.push({
        text: body,
        lineNo,
        columnOffset: indent + marker.length + spaces.length,
        marker,
        ordered: !marker.startsWith('-'),
        indent,
      });
      continue;
    }

    // 11) 普通段落（软换行稍后合并为 1 个空格）
    if (pending !== null && pending.kind === 'paragraph') {
      pending.segments.push({ text: trimmed, lineNo, columnOffset: Math.max(content.indexOf(trimmed), 0) });
      continue;
    }
    flush();
    pending = {
      kind: 'paragraph',
      segments: [{ text: trimmed, lineNo, columnOffset: Math.max(content.indexOf(trimmed), 0) }],
    };
  }

  if (codeBuffer !== null) {
    pushError(
      codeOpenLine,
      1,
      lines[codeOpenLine - 1] ?? '',
      'E012',
      '代码块没有闭合，请补上收尾的 ```',
    );
  }
  flush();

  return { groups, errors };
}
