/**
 * 全局常量：限额、错误码。
 * 这些值是「文档格式规范」的机器可执行版本，规范文档见 docs/document-format-spec.md。
 */

export const LIMITS = {
  /** 单个文件最大字节数（1 MiB） */
  maxFileBytes: 1024 * 1024,
  /** 解析后可打字字符上限 */
  maxTypingChars: 20_000,
  /** 单行可打印字符上限 */
  maxLineChars: 200,
  /** 双语语料单行上限（英文原句较长，且译文占一行） */
  maxLineCharsBilingual: 400,
  /** 文件最大行数 */
  maxLines: 500,
  /** 双语语料行数上限（英文/译文交替，行数翻倍） */
  maxLinesBilingual: 1200,
  /** 可打字字符下限，防止导入空白练习 */
  minTypingChars: 50,
  /** 一次最多展示多少条错误 */
  maxErrorsReported: 50,
  /** 行内强调最大嵌套层数 */
  maxInlineDepth: 2,
} as const;

export type Limits = typeof LIMITS;

export type ErrorCode =
  | 'E000'
  | 'E001'
  | 'E002'
  | 'E003'
  | 'E004'
  | 'E005'
  | 'E006'
  | 'E007'
  | 'E008'
  | 'E009'
  | 'E010'
  | 'E011'
  | 'E012'
  | 'E013'
  | 'E014';

export const ERROR_TITLES: Record<ErrorCode, string> = {
  E000: '读取失败',
  E001: '文件类型不支持',
  E002: '编码不是 UTF-8',
  E003: '文件过大',
  E004: '内容为空',
  E005: '有效字符过少',
  E006: '内容超长',
  E007: '存在 Tab 字符',
  E008: '存在非法字符',
  E009: '空行过多',
  E010: '行尾有空白',
  E011: '缺少段落',
  E012: '语法不完整',
  E013: '不支持的语法',
  E014: '没有可练习的文本',
};
