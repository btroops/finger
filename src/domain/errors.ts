import { ERROR_TITLES, LIMITS, type ErrorCode } from './constants';

/**
 * 一条可定位的文档错误。
 * line / column 均为 1 起始；全文级错误不带定位信息。
 */
export interface DocError {
  code: ErrorCode;
  message: string;
  line?: number;
  column?: number;
  excerpt?: string;
  suggestion?: string;
}

export interface ErrorOptions {
  line?: number;
  column?: number;
  excerpt?: string;
  suggestion?: string;
}

/**
 * 构造错误对象。
 * 之所以不用对象字面量直接带 undefined，是为了配合 exactOptionalPropertyTypes。
 */
export function makeError(code: ErrorCode, message: string, options: ErrorOptions = {}): DocError {
  const error: DocError = { code, message };
  if (options.line !== undefined) error.line = options.line;
  if (options.column !== undefined) error.column = options.column;
  if (options.excerpt !== undefined) error.excerpt = options.excerpt;
  if (options.suggestion !== undefined) error.suggestion = options.suggestion;
  return error;
}

export function errorTitle(error: DocError): string {
  return ERROR_TITLES[error.code];
}

export function locationLabel(error: DocError): string {
  if (error.line === undefined) return '全文';
  if (error.column === undefined) return `第 ${error.line} 行`;
  return `第 ${error.line} 行第 ${error.column} 列`;
}

/** 按行、列排序，让用户从上往下改文档。 */
export function sortErrors(errors: readonly DocError[]): DocError[] {
  return [...errors].sort((left, right) => {
    const lineDiff = (left.line ?? 0) - (right.line ?? 0);
    if (lineDiff !== 0) return lineDiff;
    return (left.column ?? 0) - (right.column ?? 0);
  });
}

export function capErrors(
  errors: readonly DocError[],
  max: number = LIMITS.maxErrorsReported,
): DocError[] {
  return errors.length <= max ? [...errors] : errors.slice(0, max);
}

/** 错误发生在某行时的定位辅助，同时附带该行原文片段。 */
export function atLine(lineNo: number, column: number, lineText: string): ErrorOptions {
  return {
    line: lineNo,
    column,
    excerpt: lineText.length > 120 ? `${lineText.slice(0, 120)}…` : lineText,
  };
}
