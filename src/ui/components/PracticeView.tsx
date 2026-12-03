import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type JSX } from 'react';
import {
  GUEST_SCOPE,
  clearProgress,
  fileDocKey,
  loadProgress,
  saveProgress,
} from '../../data/progress';
import type { PracticeRecordInput } from '../../data/records';
import { countTypingCharsBefore } from '../../domain/parse/buildDoc';
import type { TypingDoc } from '../../domain/parse/types';
import {
  createEngineState,
  elapsedMs,
  engineReducer,
  nextTypable,
  type EngineStart,
} from '../../domain/typing/engine';
import { paragraphOfPosition, startPoints, type StartPoint } from '../../domain/typing/startPoints';
import { computeStats } from '../../domain/typing/stats';
import { SettingsPanel } from './SettingsPanel';
import { StartPickerDialog } from './StartPickerDialog';
import { StatsPanel } from './StatsPanel';
import { SummaryDialog } from './SummaryDialog';
import { TextViewport } from './TextViewport';

interface PracticeViewProps {
  readonly doc: TypingDoc;
  readonly fileName: string;
  readonly warnings: readonly string[];
  readonly onExit: () => void;
  readonly onFinish?: (record: PracticeRecordInput) => void;
  /** 进度存储桶：登录后是用户名，未登录是 guest */
  readonly progressScope?: string;
  /** 文档身份（lib:<id> 或 file:<名>:<指纹>），决定进度的归属 */
  readonly progressKey?: string;
}

/** 从已保存进度里还原出「从哪继续」；任何可疑数据都退回从头开始。 */
interface ResumeState {
  readonly start: EngineStart;
  readonly percent: number;
  readonly paragraph: number;
}

const TICK_INTERVAL_MS = 200;
const TOAST_DURATION_MS = 2600;
/** 进度写盘的合并窗口：连打时不逐键写 localStorage，暂停 / 离开时立即冲刷 */
const SAVE_DELAY_MS = 350;

function resolveResume(
  doc: TypingDoc,
  points: readonly StartPoint[],
  saved: ReturnType<typeof loadProgress>,
): ResumeState | null {
  if (saved === null || saved.completed) return null;
  // 字数对不上说明文档换过内容，旧下标已经没有意义
  if (saved.totalChars !== doc.stats.chars || saved.pos <= 0) return null;

  const startPos = nextTypable(doc.typable, Math.min(saved.pos, doc.text.length));
  if (startPos >= doc.text.length) return null;

  return {
    start: {
      startPos,
      mistakes: saved.mistakes,
      backspaces: saved.backspaces,
      elapsedMs: saved.elapsedMs,
      carriedChars: saved.correctChars,
    },
    percent: saved.percent,
    paragraph: paragraphOfPosition(points, startPos),
  };
}

export function PracticeView({
  doc,
  fileName,
  warnings,
  onExit,
  onFinish,
  progressScope,
  progressKey,
}: PracticeViewProps): JSX.Element {
  const scope = progressScope ?? GUEST_SCOPE;
  const docKey = progressKey ?? fileDocKey(fileName, doc.text);

  const points = useMemo(() => startPoints(doc), [doc]);
  const resume = useMemo(() => resolveResume(doc, points, loadProgress(scope, docKey)), [doc, points, scope, docKey]);

  const [state, dispatch] = useReducer(engineReducer, resume, (start) =>
    createEngineState(doc.text, doc.typable, start?.start),
  );
  const [now, setNow] = useState<number>(() => Date.now());
  const [toast, setToast] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const toastTimer = useRef<number | null>(null);
  const typingAreaRef = useRef<HTMLDivElement | null>(null);
  /** 点击打字区后，由下一次按键恢复计时；单纯点击不恢复。 */
  const resumeOnNextKey = useRef(false);
  /** 完成时只上报一次记录，避免定时刷新导致重复保存。 */
  const finishRecorded = useRef(false);
  /** 弹层打开时屏蔽逐字输入，免得空格 / 退格作用到背后的正文。 */
  const modalOpen = useRef(false);
  /** 待写入的进度快照与合并写盘用的定时器 */
  const pendingSave = useRef<typeof state | null>(null);
  const saveTimer = useRef<number | null>(null);

  useEffect(() => {
    modalOpen.current = pickerOpen;
  }, [pickerOpen]);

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
      if (modalOpen.current) return;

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

  // 进度落盘：写入按 SAVE_DELAY_MS 合并（连续敲字不必每个键都写 localStorage），
  // 暂停、切换文档、关页面时立即冲刷，最多丢这么一小段窗口。
  const writeProgress = useCallback(
    (snapshot: typeof state): void => {
      // 一进来还没动过（pos 为 0）：不要用空进度覆盖已有的记录
      if (snapshot.startedAt === null && snapshot.status !== 'finished' && snapshot.pos === 0) return;
      const reached = countTypingCharsBefore(doc.text, snapshot.pos, doc.typable);
      const percent = doc.stats.chars === 0 ? 0 : Math.min(1, reached / doc.stats.chars);
      const typed =
        snapshot.baseChars +
        Math.max(0, reached - countTypingCharsBefore(doc.text, snapshot.startPos, doc.typable));
      saveProgress(scope, docKey, {
        fileName,
        pos: snapshot.pos,
        totalChars: doc.stats.chars,
        percent,
        paragraph: paragraphOfPosition(points, snapshot.pos),
        mistakes: snapshot.mistakes,
        backspaces: snapshot.backspaces,
        elapsedMs: elapsedMs(snapshot, Date.now()),
        correctChars: typed,
        completed: snapshot.status === 'finished',
      });
    },
    [doc, scope, docKey, fileName, points],
  );

  const flushSave = useCallback((): void => {
    if (saveTimer.current !== null) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    const snapshot = pendingSave.current;
    pendingSave.current = null;
    if (snapshot !== null) writeProgress(snapshot);
  }, [writeProgress]);

  const scheduleSave = useCallback(
    (snapshot: typeof state): void => {
      pendingSave.current = snapshot;
      if (saveTimer.current !== null) window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => {
        saveTimer.current = null;
        flushSave();
      }, SAVE_DELAY_MS);
    },
    [flushSave],
  );

  useEffect(() => {
    scheduleSave(state);
  }, [scheduleSave, state.pos, state.mistakes, state.backspaces, state.pausedAt, state.status]);

  useEffect(() => {
    const onPageHide = (): void => flushSave();
    window.addEventListener('pagehide', onPageHide);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      flushSave();
    };
  }, [flushSave]);

  // 续打进入时提示一次，免得用户以为「怎么从中间开始了」。
  const resumeAnnounced = useRef(false);
  useEffect(() => {
    if (resume === null || resumeAnnounced.current) return;
    resumeAnnounced.current = true;
    showToast(`已继续上次进度：第 ${resume.paragraph} 段 · ${Math.round(resume.percent * 100)}%`);
  }, [resume, showToast]);

  const restart = useCallback((): void => {
    resumeOnNextKey.current = false;
    finishRecorded.current = false;
    setPickerOpen(false);
    clearProgress(scope, docKey);
    dispatch({ type: 'reset', text: doc.text, typable: doc.typable });
    setNow(Date.now());
  }, [doc.text, doc.typable, scope, docKey]);

  const openPicker = useCallback((): void => {
    pauseTimer();
    setPickerOpen(true);
  }, [pauseTimer]);

  const closePicker = useCallback((): void => {
    setPickerOpen(false);
  }, []);

  const jumpTo = useCallback(
    (pos: number): void => {
      resumeOnNextKey.current = false;
      finishRecorded.current = false;
      setPickerOpen(false);
      dispatch({ type: 'reset', text: doc.text, typable: doc.typable, start: { startPos: pos } });
      setNow(Date.now());
      const point = points.find((item) => item.pos === pos);
      showToast(point === undefined ? '已跳到所选位置' : `已跳到第 ${point.index} 段，从这里开始计时`);
    },
    [doc.text, doc.typable, points, showToast],
  );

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

  // 还停在续打点上（没输入、也没另选起点）时，状态栏说清楚「你是接上的」。
  const resumedHere =
    resume !== null &&
    state.startedAt === null &&
    state.startPos === resume.start.startPos &&
    state.pos === resume.start.startPos;

  const statusText = finished
    ? '已完成'
    : isPaused
      ? '已暂停：点击打字区并输入以继续'
      : resumedHere
        ? `已衔接第 ${resume.paragraph} 段，输入任意字符开始计时`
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
          <button type="button" className="btn" onClick={restart} title="回到开头，并清除这篇已保存的进度">
            重新开始
          </button>
          <button
            type="button"
            className="btn"
            onClick={openPicker}
            disabled={points.length === 0}
            title="从任意段落开始练"
          >
            选择起点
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

      {pickerOpen && (
        <StartPickerDialog
          points={points}
          currentPos={state.pos}
          onPick={jumpTo}
          onClose={closePicker}
        />
      )}

      {finished && <SummaryDialog stats={stats} onRestart={restart} onExit={onExit} />}
    </div>
  );
}
