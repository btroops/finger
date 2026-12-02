import { useCallback, useEffect, useReducer, useRef, useState, type JSX } from 'react';
import type { PracticeRecordInput } from '../../data/records';
import { computeStats } from '../../domain/typing/stats';
import { createEngineState, engineReducer } from '../../domain/typing/engine';
import type { TypingDoc } from '../../domain/parse/types';
import { SettingsPanel } from './SettingsPanel';
import { StatsPanel } from './StatsPanel';
import { SummaryDialog } from './SummaryDialog';
import { TextViewport } from './TextViewport';

interface PracticeViewProps {
  readonly doc: TypingDoc;
  readonly fileName: string;
  readonly warnings: readonly string[];
  readonly onExit: () => void;
  readonly onFinish?: (record: PracticeRecordInput) => void;
}

const TICK_INTERVAL_MS = 200;
const TOAST_DURATION_MS = 2600;

export function PracticeView({ doc, fileName, warnings, onExit, onFinish }: PracticeViewProps): JSX.Element {
  const [state, dispatch] = useReducer(engineReducer, doc, (current) =>
    createEngineState(current.text, current.typable),
  );
  const [now, setNow] = useState<number>(() => Date.now());
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);
  const typingAreaRef = useRef<HTMLDivElement | null>(null);
  /** 点击打字区后，由下一次按键恢复计时；单纯点击不恢复。 */
  const resumeOnNextKey = useRef(false);
  /** 完成时只上报一次记录，避免定时刷新导致重复保存。 */
  const finishRecorded = useRef(false);

  const pauseTimer = useCallback((): void => {
    resumeOnNextKey.current = false;
    dispatch({ type: 'pause', now: Date.now() });
  }, []);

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
        const now = Date.now();
        if (resumeOnNextKey.current) {
          resumeOnNextKey.current = false;
          dispatch({ type: 'resume', now });
        }
        dispatch({ type: 'type', char: event.key, now });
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

  // 点击打字区外暂停；点回打字区只做标记，等下一次按键才恢复计时。
  useEffect(() => {
    const onPointerDown = (event: PointerEvent): void => {
      const target = event.target;
      const inside =
        target instanceof Node && typingAreaRef.current !== null && typingAreaRef.current.contains(target);
      if (inside) {
        resumeOnNextKey.current = true;
      } else {
        pauseTimer();
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [pauseTimer]);

  // 窗口失焦 / 页面隐藏也暂停；回来后同样需要点击打字区并输入才继续。
  useEffect(() => {
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') pauseTimer();
    };
    window.addEventListener('blur', pauseTimer);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', pauseTimer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [pauseTimer]);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  const restart = useCallback((): void => {
    resumeOnNextKey.current = false;
    finishRecorded.current = false;
    dispatch({ type: 'reset', text: doc.text, typable: doc.typable });
    setNow(Date.now());
  }, [doc.text]);

  const stats = computeStats(state, now);
  const isPaused = state.pausedAt !== null;
  const finished = state.status === 'finished';

  useEffect(() => {
    if (!finished || finishRecorded.current) return;
    finishRecorded.current = true;
    onFinish?.({
      fileName,
      wpm: stats.wpm,
      accuracy: stats.accuracy,
      mistakes: stats.mistakes,
      elapsedMs: stats.elapsedMs,
      typedChars: stats.typedChars,
    });
  }, [finished, fileName, stats, onFinish]);

  const statusText = finished
    ? '已完成'
    : isPaused
      ? '已暂停：点击打字区并输入以继续'
      : '输入任意字符开始计时';

  return (
    <div className="practice">
      <header className="practice__bar">
        <button type="button" className="btn btn--ghost practice__back" onClick={onExit}>
          <span className="practice__back-icon" aria-hidden="true">
            ‹
          </span>
          切换文档
        </button>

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
          <SettingsPanel />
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

      <div className="practice__stage" ref={typingAreaRef}>
        <TextViewport
          text={doc.text}
          pos={state.pos}
          wrongAt={state.wrongAt}
          paused={isPaused}
          typableLines={doc.typableLines}
        />
      </div>

      <footer className="practice__hint">
        <span className="hint">
          <kbd>Backspace</kbd> 退格修正
        </span>
        <span className="hint">
          {doc.bilingual ? '译文行与换行自动跳过' : '换行自动跳过'}，无需按 <kbd>Enter</kbd>
        </span>
        <span className="hint">打错必须改正才能继续</span>
        <span className="hint">点击打字区外暂停计时</span>
        <span className={`practice__status${isPaused ? ' practice__status--paused' : ''}`}>{statusText}</span>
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
