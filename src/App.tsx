import { useCallback, useState, type JSX } from 'react';
import sampleMarkdown from '../samples/valid-basic.md?raw';
import { currentUsername, login, logout, register } from './data/accounts';
import { libraryEntries, hasDatasetCorpus, type LibraryEntry } from './data/library';
import { loadRecords, saveRecord, type PracticeRecord, type PracticeRecordInput } from './data/records';
import { makeError, type DocError } from './domain/errors';
import {
  importFile,
  importFromText,
  type ImportOutcome,
  type ImportedDocument,
} from './domain/import/importFile';
import { AccountPanel } from './ui/components/AccountPanel';
import { FileDropZone } from './ui/components/FileDropZone';
import { LibraryPanel } from './ui/components/LibraryPanel';
import { PracticeView } from './ui/components/PracticeView';
import { SiteHeader } from './ui/components/SiteHeader';
import { ValidationReport } from './ui/components/ValidationReport';

export default function App(): JSX.Element {
  const [imported, setImported] = useState<ImportedDocument | null>(null);
  const [errors, setErrors] = useState<readonly DocError[]>([]);
  const [rejectedName, setRejectedName] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [currentUser, setCurrentUser] = useState<string | null>(() => currentUsername());
  const [records, setRecords] = useState<readonly PracticeRecord[]>(() => {
    const username = currentUsername();
    return username === null ? [] : loadRecords(username);
  });

  const handleAccountResult = useCallback(
    (result: Awaited<ReturnType<typeof register>>): string | null => {
      if (!result.ok) return result.error;
      setCurrentUser(result.username);
      setRecords(loadRecords(result.username));
      return null;
    },
    [],
  );

  const handleRegister = useCallback(
    async (username: string, password: string): Promise<string | null> =>
      handleAccountResult(await register(username, password)),
    [handleAccountResult],
  );

  const handleLogin = useCallback(
    async (username: string, password: string): Promise<string | null> =>
      handleAccountResult(await login(username, password)),
    [handleAccountResult],
  );

  const handleLogout = useCallback((): void => {
    logout();
    setCurrentUser(null);
    setRecords([]);
  }, []);

  const handleFinish = useCallback(
    (input: PracticeRecordInput): void => {
      if (currentUser === null) return;
      setRecords(saveRecord(currentUser, input));
    },
    [currentUser],
  );

  const applyOutcome = useCallback((outcome: ImportOutcome): void => {
    if (outcome.ok) {
      setErrors([]);
      setRejectedName('');
      setImported(outcome.value);
    } else {
      setImported(null);
      setRejectedName(outcome.fileName);
      setErrors(outcome.errors);
    }
  }, []);

  const handleFile = useCallback(
    async (file: File): Promise<void> => {
      setBusy(true);
      try {
        applyOutcome(await importFile(file));
      } catch {
        setImported(null);
        setRejectedName(file.name);
        setErrors([makeError('E000', '导入时发生未知错误，请重试或换一个文件')]);
      } finally {
        setBusy(false);
      }
    },
    [applyOutcome],
  );

  const handleLibraryEntry = useCallback(
    async (entry: LibraryEntry): Promise<void> => {
      setBusy(true);
      try {
        const content = await entry.load();
        applyOutcome(importFromText(entry.name, content));
      } catch {
        setImported(null);
        setRejectedName(entry.name);
        setErrors([makeError('E000', '读取语料失败，请重试')]);
      } finally {
        setBusy(false);
      }
    },
    [applyOutcome],
  );

  const handleSample = useCallback((): void => {
    applyOutcome(importFromText('valid-basic.md', sampleMarkdown));
  }, [applyOutcome]);

  const handleExit = useCallback((): void => {
    setImported(null);
    setErrors([]);
  }, []);

  if (imported !== null) {
    return (
      <div className="app app--practice">
        <PracticeView
          doc={imported.doc}
          fileName={imported.fileName}
          warnings={imported.warnings}
          onExit={handleExit}
          onFinish={handleFinish}
        />
      </div>
    );
  }

  return (
    <div className="app">
      <SiteHeader />

      <main className="page">
        <header className="page__head">
          <h1 className="page__title">选择一篇，开始练习</h1>
          <p className="page__sub">
            选中语料即刻进入练习；也可以拖入自己的文档。英文逐字符比对，打错必须改正才能继续。
          </p>
        </header>

        <ValidationReport fileName={rejectedName} errors={errors} />

        <div className="workspace">
          <div className="workspace__main">
            <LibraryPanel
              entries={libraryEntries}
              busy={busy}
              sourceLabel={hasDatasetCorpus ? 'datasets/' : '内置语料'}
              onPick={(entry) => void handleLibraryEntry(entry)}
            />
          </div>

          <aside className="workspace__rail">
            <section className="panel rail__card">
              <h2 className="panel__title">从文件开始</h2>
              <FileDropZone busy={busy} onFile={(file) => void handleFile(file)} />
              <button type="button" className="btn btn--block" onClick={handleSample}>
                载入示例文档
              </button>
              <p className="rail__hint">示例文档符合规范，可直接开始练习</p>
            </section>

            <AccountPanel
              currentUser={currentUser}
              records={records}
              onRegister={handleRegister}
              onLogin={handleLogin}
              onLogout={handleLogout}
            />
          </aside>
        </div>

        <details className="panel spec">
          <summary className="spec__summary">
            文档规范速查
            <span className="spec__hint">.txt / .md · ASCII · 50–20000 字符</span>
          </summary>
          <ul className="spec__list">
            <li>
              只接受 <code>.txt</code> / <code>.md</code>，UTF-8 编码，单文件 ≤ 1 MB。
            </li>
            <li>
              纯英文文档只允许可打印 ASCII；Tab、中文标点、弯引号、em dash、NBSP 都会被拒绝并给出行列定位。
            </li>
            <li>
              双语语料（英文行 + 中文译文行交替）自动识别：只打英文，中文与非 ASCII 字符仅显示、不计入统计。
            </li>
            <li>
              段落之间最多 1 个空行；行尾不能有空格；单行 ≤ 200 字符（双语 ≤ 400）；可打字字符 ≤ 20000、≥ 50；双语文件 ≤ 1200 行。
            </li>
            <li>
              <code>.md</code> 支持：<code>#</code> 标题、段落、<code>-</code> 无序列表、<code>1.</code>{' '}
              有序列表、<code>&gt;</code> 引用、围栏代码块、行内代码、强调、链接、自动链接、反斜杠转义。
            </li>
            <li>
              链接只打显示文本，图片整张跳过，代码块原样逐行打字；表格 / HTML / front matter / 脚注 / 数学公式一律报错。
            </li>
          </ul>
        </details>

        <footer className="footer">
          Keyboard-first · WPM 按「正确字符 / 5 / 分钟」计算 · 文档只在浏览器内存中处理
        </footer>
      </main>
    </div>
  );
}
