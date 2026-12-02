import { LIMITS } from '../constants';
import { capErrors, makeError, sortErrors, type DocError } from '../errors';
import { parseDocument } from '../parse/parseDocument';
import type { TypingDoc } from '../parse/types';
import { validateDocument } from '../validate/validateDocument';
import { decodeUtf8 } from './decode';
import { detectExtension, type SupportedExtension } from './fileMeta';

export interface ImportedDocument {
  readonly fileName: string;
  readonly extension: SupportedExtension;
  readonly doc: TypingDoc;
  readonly warnings: readonly string[];
  readonly bytes: number;
}

export type ImportOutcome =
  | { readonly ok: true; readonly value: ImportedDocument }
  | { readonly ok: false; readonly fileName: string; readonly errors: DocError[] };

function failure(fileName: string, errors: readonly DocError[]): ImportOutcome {
  return { ok: false, fileName, errors: capErrors(sortErrors(errors)) };
}

function finish(
  fileName: string,
  extension: SupportedExtension,
  text: string,
  warnings: readonly string[],
  bytes: number,
): ImportOutcome {
  const validated = validateDocument(text, { extension });
  if (!validated.ok) return failure(fileName, validated.errors);

  const parsed = parseDocument(text, extension);
  if (!parsed.ok) return failure(fileName, parsed.errors);

  return {
    ok: true,
    value: {
      fileName,
      extension,
      doc: parsed.doc,
      warnings: [...warnings, ...parsed.doc.warnings],
      bytes,
    },
  };
}

/**
 * 完整导入流水线：
 * 扩展名 → 大小 → 字节 → UTF-8 解码 → 内容校验 → 语法解析 → 打字文本
 */
export async function importFile(file: File): Promise<ImportOutcome> {
  const fileName = file.name;
  const extension = detectExtension(fileName);
  if (extension === null) {
    return failure(fileName, [
      makeError('E001', '只支持 .txt 与 .md 文件', {
        suggestion: '请把文档另存为 .txt 或 .md 后再导入',
      }),
    ]);
  }

  if (file.size > LIMITS.maxFileBytes) {
    const megabytes = (file.size / 1024 / 1024).toFixed(2);
    return failure(fileName, [
      makeError('E003', `文件大小 ${megabytes} MB，超过 ${LIMITS.maxFileBytes / 1024 / 1024} MB 上限`, {
        suggestion: '请拆分或删减文档内容',
      }),
    ]);
  }

  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch {
    return failure(fileName, [
      makeError('E000', '读取文件失败，请重新选择文件', {
        suggestion: '如果文件位于网络盘或正在被其他程序占用，请先复制到本地',
      }),
    ]);
  }

  if (bytes.length === 0) {
    return failure(fileName, [makeError('E004', '文件内容为空')]);
  }

  const decoded = decodeUtf8(bytes);
  if (!decoded.ok) return failure(fileName, [decoded.error]);

  return finish(fileName, extension, decoded.text, decoded.warnings, bytes.length);
}

/**
 * 文本导入（用于内置示例与测试）：跳过字节层，其余校验完全一致。
 */
export function importFromText(fileName: string, text: string): ImportOutcome {
  const extension = detectExtension(fileName);
  if (extension === null) {
    return failure(fileName, [makeError('E001', '只支持 .txt 与 .md 文件')]);
  }
  const normalized = text.replace(/\r\n?/g, '\n');
  return finish(fileName, extension, normalized, [], new TextEncoder().encode(normalized).length);
}
