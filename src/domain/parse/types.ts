import type { DocError } from '../errors';

export interface DocStats {
  /** 可打字字符数（不含换行） */
  readonly chars: number;
  readonly words: number;
  readonly paragraphs: number;
  readonly lineCount: number;
}

/**
 * 解析结果：练习界面唯一需要用到的数据。
 * text 以 '\n' 分隔逻辑行，空行（'\n\n'）表示段落分隔。
 */
export interface TypingDoc {
  readonly text: string;
  readonly lines: readonly string[];
  readonly paragraphOfLine: readonly number[];
  readonly stats: DocStats;
  readonly warnings: readonly string[];
}

export type ParseResult = { readonly ok: true; readonly doc: TypingDoc } | { readonly ok: false; readonly errors: DocError[] };
