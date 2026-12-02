import { useCallback, useEffect, useReducer, useRef, useState, type JSX } from 'react';
import { computeStats } from '../../domain/typing/stats';
import { createEngineState, engineReducer } from '../../domain/typing/engine';
import type { TypingDoc } from '../../domain/parse/types';
import { StatsPanel } from './StatsPanel';
import { SummaryDialog } from './SummaryDialog';
import { TextViewport } from './TextViewport';

interface PracticeViewProps {
  readonly doc: TypingDoc;
  readonly fileName: string;
  readonly warnings: readonly string[];
  readonly onExit: () => void;
}

const TICK_INTERVAL_MS = 200;
const TOAST_DURATION_MS = 2600;

export function PracticeView({ doc, fileName, warnings, onExit }: PracticeViewProps): JSX.Element {
  const [state, dispatch] = useReducer(engineReducer, doc, (current) =>
    createEngineState(current.text, current.typable),
  );
  const [now, setNow] = useState<number>(() => Date.now());
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((message: string): void => {
    setToast(message);
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => {
      setToast(null);
      toastTimer.current = null;
    }, TOAST_DURATION_MS);
  }, []);

  // 计时器：只在 running 时以 200ms 刷新一次界面，避免每帧重渲染整篇文本。
  useEffect(() => {
    if (state.status !== 'running') return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), TICK_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [state.status]);

  // 键盘输入：keydown 逐字符处理，天然屏蔽输入法与粘贴。
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.isComposing || event.key === 'Process') return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      const target = event.target;
      if (target instanceof HTMLElement && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) {
        return;
      }

      if (event.key === 'Backspace') {
        event.preventDefault();
        dispatch({ type: 'backspace', now: Date.now() });
        return;
      }
      if (event.key === 'Enter' || event.key === 'Tab') {
        // 换行由引擎自动跳过，这里只负责阻止默认行为（滚动 / 切焦点）
        event.preventDefault();
        return;
      }
      if (event.key.length === 1) {
        event.preventDefault();
        dispatch({ type: 'type', char: event.key, now: Date.now() });
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // 粘贴与拖拽：拦截 + 明确提示
  useEffect(() => {
    const onPaste = (event: ClipboardEvent): void => {
      event.preventDefault();
      dispatch({ type: 'paste-blocked' });
      showToast('已忽略粘贴内容：打字练习必须逐字输入');
    };
    const onDragOver = (event: DragEvent): void => {
      event.preventDefault();
    };
    const onDrop = (event: DragEvent): void => {
      event.preventDefault();
      showToast('练习中不支持拖拽导入，请先点「切换文档」');
    };

    window.addEventListener('paste', onPaste);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('drop', onDrop);
    return () => {
      window.removeEventListener('paste', onPaste);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('drop', onDrop);
    };
  }, [showToast]);

  // 失焦暂停计时，回来继续
  useEffect(() => {
    const pause = (): void => dispatch({ type: 'pause', now: Date.now() });
    const resume = (): void => dispatch({ type: 'resume', now: Date.now() });
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') pause();
      else resume();
    };
    window.addEventListener('blur', pause);
    window.addEventListener('focus', resume);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', pause);
      window.removeEventListener('focus', resume);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, []);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  const restart = useCallback((): void => {
    dispatch({ type: 'reset', text: doc.text, typable: doc.typable });
    setNow(Date.now());
  }, [doc.text]);

  const stats = computeStats(state, now);
  const isPaused = state.pausedAt !== null;
  const finished = state.status === 'finished';

  return (
    <div className="practice">
      <header className="practice__bar">
        <div className="practice__file" title={fileName}>
          <span className="practice__file-name">{fileName}</span>
          <span className="practice__meta">
            {doc.stats.chars} 字符 · {doc.stats.words} 词 · {doc.stats.paragraphs} 段
          </span>
        </div>
        <div className="practice__actions">
          <button type="button" className="btn" onClick={restart}>
            重新开始
          </button>
          <button type="button" className="btn btn--ghost" onClick={onExit}>
            切换文档
          </button>
        </div>
      </header>

      {warnings.length > 0 && (
        <ul className="practice__warnings">
          {warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}

      <StatsPanel stats={stats} paused={isPaused} pasteAttempts={state.pasteAttempts} />

      <TextViewport
        text={doc.text}
        pos={state.pos}
        wrongAt={state.wrongAt}
        paused={isPaused}
        typableLines={doc.typableLines}
      />

      <footer className="practice__hint">
        <span>
          <kbd>Backspace</kbd> 退格修正
        </span>
        <span>
          {doc.bilingual ? '译文行与换行自动跳过' : '换行自动跳过'}，无需按 <kbd>Enter</kbd>
        </span>
        <span>打错必须改正才能继续</span>
        <span>{finished ? '已完成' : isPaused ? '已暂停（窗口失焦）' : '输入任意字符开始计时'}</span>
      </footer>

      {toast !== null && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}

      {finished && <SummaryDialog stats={stats} onRestart={restart} onExit={onExit} />}
    </div>
  );
}
