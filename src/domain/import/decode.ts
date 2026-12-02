import { makeError, type DocError } from '../errors';

export interface DecodeSuccess {
  ok: true;
  text: string;
  warnings: string[];
}

export interface DecodeFailure {
  ok: false;
  error: DocError;
}

export type DecodeResult = DecodeSuccess | DecodeFailure;

const UTF8_BOM = [0xef, 0xbb, 0xbf] as const;

function hasBom(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 3 &&
    bytes[0] === UTF8_BOM[0] &&
    bytes[1] === UTF8_BOM[1] &&
    bytes[2] === UTF8_BOM[2]
  );
}

/**
 * 严格校验 UTF-8 字节序列，返回第一个非法序列的起始偏移。
 * TextDecoder 的 fatal 模式也能判错，但不会告诉我们在哪里出错，
 * 所以这里先自己扫一遍，把定位信息拿到手。
 */
export function findInvalidUtf8Offset(bytes: Uint8Array): number | null {
  let index = 0;
  while (index < bytes.length) {
    const first = bytes[index] ?? 0;
    if (first <= 0x7f) {
      index += 1;
      continue;
    }

    let need: number;
    let minCodePoint: number;
    let codePoint: number;

    if (first >= 0xc2 && first <= 0xdf) {
      need = 1;
      minCodePoint = 0x80;
      codePoint = first & 0x1f;
    } else if (first >= 0xe0 && first <= 0xef) {
      need = 2;
      minCodePoint = 0x800;
      codePoint = first & 0x0f;
    } else if (first >= 0xf0 && first <= 0xf4) {
      need = 3;
      minCodePoint = 0x10000;
      codePoint = first & 0x07;
    } else {
      // 0x80-0xC1：多余 / 过长的起始字节；0xF5-0xFF：UTF-8 不允许
      return index;
    }

    if (index + need >= bytes.length) return index; // 被截断

    for (let offset = 1; offset <= need; offset += 1) {
      const next = bytes[index + offset] ?? 0;
      if ((next & 0xc0) !== 0x80) return index;
      codePoint = (codePoint << 6) | (next & 0x3f);
    }

    if (codePoint < minCodePoint) return index; // 过长编码
    if (codePoint > 0x10ffff) return index;
    if (codePoint >= 0xd800 && codePoint <= 0xdfff) return index; // 代理区

    index += need + 1;
  }
  return null;
}

function safeDecode(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * ArrayBuffer 字节 → 字符串。
 * 1. 剥离 UTF-8 BOM（允许但会记一条 warning）；
 * 2. 严格校验编码，失败时给出字节偏移与大致行号；
 * 3. 把 CRLF / CR 统一为 LF。
 */
export function decodeUtf8(bytes: Uint8Array): DecodeResult {
  const warnings: string[] = [];
  let body = bytes;

  if (hasBom(bytes)) {
    body = bytes.subarray(3);
    warnings.push('已剥离文件开头的 UTF-8 BOM');
  }

  const invalidOffset = findInvalidUtf8Offset(body);
  if (invalidOffset !== null) {
    const prefix = safeDecode(body.subarray(0, invalidOffset));
    const line = prefix.split('\n').length;
    return {
      ok: false,
      error: makeError('E002', `文件不是合法的 UTF-8 编码（第 ${invalidOffset} 字节处无法解码）`, {
        line,
        suggestion: '请用编辑器把文件另存为 UTF-8 编码后重新导入',
      }),
    };
  }

  const decoded = safeDecode(body);
  const normalized = decoded.replace(/\r\n?/g, '\n');
  if (normalized !== decoded) {
    warnings.push('已把 CRLF / CR 换行统一为 LF');
  }

  return { ok: true, text: normalized, warnings };
}
