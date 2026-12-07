import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type JSX,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  GUEST_SCOPE,
  clearProgress,
  fileDocKey,
  loadProgress,
  saveProgress,
} from '../../data/progress';
import type { PracticeRecordInput } from '../../data/records';
import { countTypingChars, countTypingCharsBefore } from '../../domain/parse/buildDoc';
import type { TypingDoc } from '../../domain/parse/types';
import {
  createEngineState,
  elapsedMs,
  engineReducer,
  nextTypable,
  type EngineStart,
} from '../../domain/typing/engine';
import { isSkippableSymbol, typableLinesOf } from '../../domain/typing/inputRules';
import { paragraphOfPosition, startPoints, type StartPoint } from '../../domain/typing/startPoints';
import { computeStats } from '../../domain/typing/stats';
import { setMaskEnglish, usePreferences } from '../preferences';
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

  const preferences = usePreferences();
  const rules = preferences.inputRules;

  const points = useMemo(() => startPoints(doc), [doc]);
  const resume = useMemo(() => resolveResume(doc, points, loadProgress(scope, docKey)), [doc, points, scope, docKey]);

  const [state, dispatch] = useReducer(engineReducer, resume, (start) =>
    createEngineState(doc.text, doc.typable, { ...start?.start, rules }),
  );
  const [now, setNow] = useState<number>(() => Date.now());
  const [toast, setToast] = useState<string | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  /** 双语遮挡模式下按住「查看原文」时的临时揭示 */
  const [peeking, setPeeking] = useState(false);
  const toastTimer = useRef<number | null>(null);
  const typingAreaRef = useRef<HTMLDivElement | null>(null);
  /** 点击打字区后，由下一次按键恢复计时；单纯点击不恢复。 */
  const resumeOnNextKey = useRef(false);
  /** 键盘回调注册一次，规则变化通过 ref 读取，避免重新绑定监听 */
  const rulesRef = useRef(rules);
  rulesRef.current = rules;
  /** 标点提示每次会话只说一次 */
  const symbolHinted = useRef(false);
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

  // 设置里改了输入规则：立刻在当前会话生效，已打的字符、错误数与耗时都接上，
  // 不因为切换开关而把进度清零。
  const appliedRules = useRef(rules);
  useEffect(() => {
    if (appliedRules.current === rules) return;
    appliedRules.current = rules;
    if (state.status === 'finished') return;

    const at = Date.now();
    dispatch({
      type: 'reset',
      text: doc.text,
      typable: doc.typable,
      start: {
        startPos: state.pos,
        mistakes: state.mistakes,
        backspaces: state.backspaces,
        elapsedMs: elapsedMs(state, at),
        carriedChars: computeStats(state, at).typedChars,
        rules,
      },
    });
    setNow(at);
  }, [rules, state, doc.text, doc.typable]);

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
        // 符号免输入：用户按了标点直接忽略，不计错误、不推进光标；
        // 本次会话第一次误按时提示一次，免得以为键盘失灵。
        if (rulesRef.current.skipSymbols && isSkippableSymbol(event.key)) {
          if (!symbolHinted.current) {
            symbolHinted.current = true;
            showToast('标点符号无需输入，系统已自动跳过');
          }
          return;
        }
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
  }, [showToast]);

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
      // 一进来还没动过：不要用空进度覆盖已有的记录
      if (
        snapshot.startedAt === null &&
        snapshot.status !== 'finished' &&
        snapshot.pos === snapshot.startPos
      ) {
        return;
      }
      // 进度按「本次会话实际要输入的字符」算：跳过标点后分母会变小，
      // 但落盘的 totalChars 仍是文档口径，切换规则时续打不会被判成换了一篇。
      const sessionChars = countTypingChars(snapshot.text, snapshot.typable);
      const reached = countTypingCharsBefore(snapshot.text, snapshot.pos, snapshot.typable);
      const percent = sessionChars === 0 ? 0 : Math.min(1, reached / sessionChars);
      const typed =
        snapshot.baseChars +
        Math.max(0, reached - countTypingCharsBefore(snapshot.text, snapshot.startPos, snapshot.typable));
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
    dispatch({ type: 'reset', text: doc.text, typable: doc.typable, rules });
    setNow(Date.now());
  }, [doc.text, doc.typable, scope, docKey, rules]);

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
      dispatch({
        type: 'reset',
        text: doc.text,
        typable: doc.typable,
        start: { startPos: pos },
        rules,
      });
      setNow(Date.now());
      const point = points.find((item) => item.pos === pos);
      showToast(point === undefined ? '已跳到所选位置' : `已跳到第 ${point.index} 段，从这里开始计时`);
    },
    [doc.text, doc.typable, points, rules, showToast],
  );

  const stats = computeStats(state, now);
  const isPaused = state.pausedAt !== null;
  const finished = state.status === 'finished';

  // 跳过标点后某些行可能整行都不需要输入（纯标点行），按会话掩码重算活动行
  const sessionTypableLines = useMemo(
    () => typableLinesOf(doc.text, state.typable),
    [doc.text, state.typable],
  );

  // 只有双语文档才有「英文」可遮挡；开关本身持久化，换文档后沿用
  const maskActive = doc.bilingual && preferences.maskEnglish;

  const toggleMask = useCallback((): void => {
    const next = !preferences.maskEnglish;
    setMaskEnglish(next);
    setPeeking(false);
    showToast(
      next
        ? '已遮挡英文：请凭中文译文输入英文，按住「查看原文」可临时显示'
        : '已恢复显示英文原文',
    );
  }, [preferences.maskEnglish, showToast]);

  const beginPeek = useCallback((event: ReactPointerEvent<HTMLButtonElement>): void => {
    // 不抢焦点：松手后继续打字时，空格仍应作为字符输入而不是再次触发按钮
    event.preventDefault();
    setPeeking(true);
  }, []);

  const endPeek = useCallback((): void => {
    setPeeking(false);
  }, []);

  const onPeekKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.preventDefault();
    event.stopPropagation();
    setPeeking(true);
  };

  const onPeekKeyUp = (event: ReactKeyboardEvent<HTMLButtonElement>): void => {
    if (event.key !== ' ' && event.key !== 'Enter') return;
    event.stopPropagation();
    setPeeking(false);
  };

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
        {doc.bilingual && (
          <div className="practice__maskbar">
            <span className="practice__maskbar-note">{maskActive ? '凭译文输入英文' : '双语对照'}</span>
            <button
              type="button"
              className="btn practice__mask"
              aria-pressed={preferences.maskEnglish}
              onClick={toggleMask}
              title="遮住英文原文，只凭中文译文输入英文"
            >
              遮挡英文
            </button>
            {maskActive && (
              <button
                type="button"
                className={`btn practice__peek${peeking ? ' practice__peek--active' : ''}`}
                title="按住临时显示英文原文，松开恢复遮挡"
                onPointerDown={beginPeek}
                onPointerUp={endPeek}
                onPointerLeave={endPeek}
                onPointerCancel={endPeek}
                onBlur={endPeek}
                onKeyDown={onPeekKeyDown}
                onKeyUp={onPeekKeyUp}
              >
                {peeking ? '松开恢复' : '查看原文'}
              </button>
            )}
          </div>
        )}
        <TextViewport
          text={doc.text}
          pos={state.pos}
          wrongAt={state.wrongAt}
          paused={isPaused}
          typableLines={sessionTypableLines}
          masked={maskActive}
          revealed={peeking}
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
        {rules.ignoreCase && <span className="hint">大小写不敏感</span>}
        {rules.skipSymbols && <span className="hint">标点自动跳过</span>}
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
