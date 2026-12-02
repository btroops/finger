import { useCallback, useState, type JSX } from 'react';
import sampleMarkdown from '../samples/valid-basic.md?raw';
import { makeError, type DocError } from './domain/errors';
import { importFile, importFromText, type ImportedDocument } from './domain/import/importFile';
import { FileDropZone } from './ui/components/FileDropZone';
import { PracticeView } from './ui/components/PracticeView';
import { ValidationReport } from './ui/components/ValidationReport';

export default function App(): JSX.Element {
  const [imported, setImported] = useState<ImportedDocument | null>(null);
  const [errors, setErrors] = useState<readonly DocError[]>([]);
  const [rejectedName, setRejectedName] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const handleFile = useCallback(async (file: File): Promise<void> => {
    setBusy(true);
    try {
      const outcome = await importFile(file);
      if (outcome.ok) {
        setErrors([]);
        setRejectedName('');
        setImported(outcome.value);
      } else {
        setImported(null);
        setRejectedName(outcome.fileName);
        setErrors(outcome.errors);
      }
    } catch {
      setImported(null);
      setRejectedName(file.name);
      setErrors([makeError('E000', '导入时发生未知错误，请重试或换一个文件')]);
    } finally {
      setBusy(false);
    }
  }, []);

  const handleSample = useCallback((): void => {
    const outcome = importFromText('valid-basic.md', sampleMarkdown);
    if (outcome.ok) {
      setErrors([]);
      setRejectedName('');
      setImported(outcome.value);
    } else {
      setErrors(outcome.errors);
      setRejectedName('valid-basic.md');
    }
  }, []);

  const handleExit = useCallback((): void => {
    setImported(null);
    setErrors([]);
  }, []);

  if (imported !== null) {
    return (
      <div className="app">
        <PracticeView
          doc={imported.doc}
          fileName={imported.fileName}
          warnings={imported.warnings}
          onExit={handleExit}
        />
      </div>
    );
  }

  return (
    <div className="app">
      <header className="hero">
        <p className="hero__badge">纯前端 · 本地处理 · 不上传文件</p>
        <h1 className="hero__title">Finger</h1>
        <p className="hero__subtitle">导入符合规范的 .txt / .md 文档，逐字符练习英文打字。</p>
      </header>

      <main className="import">
        <FileDropZone busy={busy} onFile={(file) => void handleFile(file)} />

        <div className="import__row">
          <button type="button" className="btn btn--primary" onClick={handleSample}>
            载入示例文档
          </button>
          <span className="import__tip">示例文档符合规范，可直接开始练习</span>
        </div>

        <ValidationReport fileName={rejectedName} errors={errors} />

        <section className="spec">
          <h2 className="spec__title">文档规范速查</h2>
          <ul className="spec__list">
            <li>只接受 <code>.txt</code> / <code>.md</code>，UTF-8 编码，单文件 ≤ 1 MB。</li>
            <li>只允许可打印 ASCII（空格 + 0x21–0x7E）与换行；Tab、中文标点、弯引号、em dash、NBSP 都会被拒绝并给出行列定位。</li>
            <li>段落之间最多 1 个空行；行尾不能有空格；单行 ≤ 200 字符；全文 ≤ 20000 字符、≥ 50 字符。</li>
            <li><code>.md</code> 支持：<code>#</code> 标题、段落、<code>-</code> 无序列表、<code>1.</code> 有序列表、<code>&gt;</code> 引用、围栏代码块、行内代码、强调、链接、自动链接、反斜杠转义。</li>
            <li>链接只打显示文本，图片整张跳过，代码块原样逐行打字；表格 / HTML / front matter / 脚注 / 数学公式一律报错。</li>
          </ul>
        </section>
      </main>

      <footer className="footer">Keyboard-first · WPM 按「正确字符 / 5 / 分钟」计算</footer>
    </div>
  );
}
