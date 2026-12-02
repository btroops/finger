import { countTypableChars, isBilingualText } from '../bilingual';
import { LIMITS } from '../constants';
import type { SupportedExtension } from '../import/fileMeta';
import { capErrors, makeError, sortErrors, type DocError } from '../errors';
import { checkCharacters } from './charRules';
import { checkStructure } from './structureRules';

export interface ValidateOptions {
  readonly extension: SupportedExtension;
}

export interface ValidationResult {
  readonly ok: boolean;
  readonly errors: DocError[];
}

function countNewlines(text: string): number {
  let count = 0;
  for (let index = 0; index < text.length; index += 1) {
    if (text[index] === '\n') count += 1;
  }
  return count;
}

/**
 * 内容校验入口：只做「与语法无关」的检查（字符、结构、篇幅）。
 * Markdown 语法合法性在解析阶段产出 E012 / E013，由导入流水线合并。
 */
export function validateDocument(text: string, options: ValidateOptions): ValidationResult {
  if (text.trim().length === 0) {
    return {
      ok: false,
      errors: [
        makeError('E004', '文件内容为空（只有空白字符）', {
          suggestion: `请导入至少 ${LIMITS.minTypingChars} 个字符的英文练习材料`,
        }),
      ],
    };
  }

  const errors: DocError[] = [];
  const bilingual = isBilingualText(text);
  const characterResult = checkCharacters(text);
  errors.push(...characterResult.errors);
  errors.push(...checkStructure(text, { isMarkdown: options.extension === '.md', bilingual }));

  const typingCharCount = bilingual ? countTypableChars(text) : text.length - countNewlines(text);
  if (typingCharCount > LIMITS.maxTypingChars) {
    errors.push(
      makeError(
        'E006',
        `文件包含 ${typingCharCount} 个字符，超过单次练习上限 ${LIMITS.maxTypingChars}`,
        { suggestion: '请把文档拆分成多份，每次练习一份' },
      ),
    );
  }

  const visibleCount = bilingual ? typingCharCount : text.replace(/\s+/g, '').length;
  if (visibleCount < LIMITS.minTypingChars) {
    errors.push(
      makeError(
        'E005',
        `有效字符只有 ${visibleCount} 个，至少需要 ${LIMITS.minTypingChars} 个`,
        { suggestion: '请补充更长的练习文本' },
      ),
    );
  }

  const sorted = capErrors(sortErrors(errors));
  return { ok: sorted.length === 0, errors: sorted };
}
