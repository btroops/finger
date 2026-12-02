/** 只接受这两种扩展名，判定时忽略大小写。 */
export type SupportedExtension = '.txt' | '.md';

/**
 * 依据文件名判定扩展名。
 * 只看扩展名：浏览器给出的 MIME 往往不可靠（.md 常被识别成 text/plain 或空）。
 */
export function detectExtension(fileName: string): SupportedExtension | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.txt')) return '.txt';
  if (lower.endsWith('.md')) return '.md';
  return null;
}
