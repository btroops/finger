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
import { PracticeView } from './ui/components/PracticeView';
import { SettingsPanel } from './ui/components/SettingsPanel';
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
      <div className="app">
        <SettingsPanel />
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
      <SettingsPanel />
      <header className="hero">
        <p className="hero__badge">纯前端 · 本地处理 · 不上传文件</p>
        <h1 className="hero__title">Finger</h1>
        <p className="hero__subtitle">从语料库点选，或导入自己的 .txt / .md 文档，逐字符练习英文打字。</p>
      </header>

      <main className="import">
        <FileDropZone busy={busy} onFile={(file) => void handleFile(file)} />

        <section className="library">
          <div className="library__head">
            <h2 className="library__title">语料库</h2>
            <span className="library__meta">
              {hasDatasetCorpus ? `datasets/ · ${libraryEntries.length} 篇` : `内置语料 · ${libraryEntries.length} 篇`}
              ，点选即开始
            </span>
          </div>
          <div className="library__list">
            {libraryEntries.map((entry) => (
              <button
                key={entry.id}
                type="button"
                className="library__item"
                disabled={busy}
                onClick={() => void handleLibraryEntry(entry)}
              >
                <span className="library__name" title={entry.title}>
                  {entry.title}
                </span>
                <span className="library__tag">{entry.source === 'datasets' ? 'datasets' : '内置'}</span>
              </button>
            ))}
          </div>
        </section>

        <div className="import__row">
          <button type="button" className="btn btn--primary" onClick={handleSample}>
            载入示例文档
          </button>
          <span className="import__tip">示例文档符合规范，可直接开始练习</span>
        </div>

        <ValidationReport fileName={rejectedName} errors={errors} />

        <AccountPanel
          currentUser={currentUser}
          records={records}
          onRegister={handleRegister}
          onLogin={handleLogin}
          onLogout={handleLogout}
        />

        <section className="spec">
          <h2 className="spec__title">文档规范速查</h2>
          <ul className="spec__list">
            <li>只接受 <code>.txt</code> / <code>.md</code>，UTF-8 编码，单文件 ≤ 1 MB。</li>
            <li>纯英文文档只允许可打印 ASCII；Tab、中文标点、弯引号、em dash、NBSP 都会被拒绝并给出行列定位。</li>
            <li>双语语料（英文行 + 中文译文行交替）自动识别：只打英文，中文与非 ASCII 字符仅显示、不计入统计。</li>
            <li>段落之间最多 1 个空行；行尾不能有空格；单行 ≤ 200 字符（双语 ≤ 400）；可打字字符 ≤ 20000、≥ 50；双语文件 ≤ 1200 行。</li>
            <li><code>.md</code> 支持：<code>#</code> 标题、段落、<code>-</code> 无序列表、<code>1.</code> 有序列表、<code>&gt;</code> 引用、围栏代码块、行内代码、强调、链接、自动链接、反斜杠转义。</li>
            <li>链接只打显示文本，图片整张跳过，代码块原样逐行打字；表格 / HTML / front matter / 脚注 / 数学公式一律报错。</li>
          </ul>
        </section>
      </main>

      <footer className="footer">Keyboard-first · WPM 按「正确字符 / 5 / 分钟」计算</footer>
    </div>
  );
}
