import { LIMITS } from '../constants';
import { capErrors, makeError, sortErrors } from '../errors';
import type { SupportedExtension } from '../import/fileMeta';
import { buildTypingDoc, countTypingChars } from './buildDoc';
import { parseMarkdownBlocks } from './markdown';
import { parsePlainTextBlocks } from './plain';
import type { ParseResult } from './types';

/**
 * 解析入口：.md 走 Markdown 白名单解析，.txt 逐行保留。
 * 解析后仍会做一次篇幅校验，因为去掉语法标记后的文本可能过短 / 过长。
 */
export function parseDocument(text: string, extension: SupportedExtension): ParseResult {
  const blocks = extension === '.md' ? parseMarkdownBlocks(text) : parsePlainTextBlocks(text);

  if (blocks.errors.length > 0) {
    return { ok: false, errors: capErrors(sortErrors(blocks.errors)) };
  }

  const doc = buildTypingDoc(blocks.groups);
  const chars = countTypingChars(doc.text);

  if (chars === 0) {
    return {
      ok: false,
      errors: [
        makeError('E014', '解析后没有可练习的文本（可能只有标题符号、图片或分隔线）', {
          suggestion: '请保留至少一段正文',
        }),
      ],
    };
  }
  if (chars < LIMITS.minTypingChars) {
    return {
      ok: false,
      errors: [
        makeError('E005', `解析后只有 ${chars} 个可打字字符，至少需要 ${LIMITS.minTypingChars} 个`, {
          suggestion: '请补充更长的练习文本',
        }),
      ],
    };
  }
  if (chars > LIMITS.maxTypingChars) {
    return {
      ok: false,
      errors: [
        makeError('E006', `解析后有 ${chars} 个可打字字符，超过上限 ${LIMITS.maxTypingChars}`, {
          suggestion: '请把文档拆分成多份',
        }),
      ],
    };
  }

  return { ok: true, doc };
}
