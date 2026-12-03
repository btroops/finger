/**
 * 32 位 FNV-1a：给文档内容算一个稳定的短指纹。
 * 用途是「文档身份」而不是安全哈希：内容一样就得到同一个键，
 * 换了内容或重名文件都能区分开。
 */
export function fnv1a(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
