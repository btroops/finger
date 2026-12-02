/**
 * 打字比对引擎：纯函数 reducer，不依赖 React，可单测。
 *
 * 约定（见规范 D3 / D4）：
 * - 阻断式：打错时光标不前进，必须退格改正；
 * - 换行不参与打字：位置自动跳过 '\n'，空行也自动跳过；
 * - 错误数只增不减（错误击键计入 mistakes），退格不回滚错误数；
 * - 计时从第一次按键开始，窗口失焦可暂停。
 */

export type EngineStatus = 'idle' | 'running' | 'finished';

export interface EngineState {
  readonly text: string;
  /** 已正确输入的字符数（同时是下一个待输入字符的下标） */
  readonly pos: number;
  /** 累计错误击键次数，只增不减 */
  readonly mistakes: number;
  readonly backspaces: number;
  readonly pasteAttempts: number;
  readonly status: EngineStatus;
  readonly startedAt: number | null;
  readonly finishedAt: number | null;
  readonly pausedAt: number | null;
  readonly pausedMs: number;
  /** 当前这个位置被按错的标记，用于把当前字符渲染成红色 */
  readonly wrongAt: number | null;
}

export type EngineAction =
  | { readonly type: 'type'; readonly char: string; readonly now: number }
  | { readonly type: 'backspace'; readonly now: number }
  | { readonly type: 'pause'; readonly now: number }
  | { readonly type: 'resume'; readonly now: number }
  | { readonly type: 'paste-blocked' }
  | { readonly type: 'reset'; readonly text: string };

export function createEngineState(text: string): EngineState {
  return {
    text,
    pos: 0,
    mistakes: 0,
    backspaces: 0,
    pasteAttempts: 0,
    status: 'idle',
    startedAt: null,
    finishedAt: null,
    pausedAt: null,
    pausedMs: 0,
    wrongAt: null,
  };
}

export function characterAt(text: string, index: number): string | undefined {
  return index >= 0 && index < text.length ? text[index] : undefined;
}

/** 跳过当前位置的换行（含空行），让光标永远停在待输入字符上。 */
export function skipNewlines(text: string, from: number): number {
  let index = from;
  while (index < text.length && text[index] === '\n') index += 1;
  return index;
}

function startOf(state: EngineState, now: number): { startedAt: number; status: EngineStatus } {
  if (state.status === 'idle') {
    return { startedAt: state.startedAt ?? now, status: 'running' };
  }
  return { startedAt: state.startedAt ?? now, status: state.status };
}

function applyType(state: EngineState, char: string, now: number): EngineState {
  if (state.status === 'finished') return state;
  if (state.pausedAt !== null) return state;
  if (char.length !== 1) return state;

  const expected = characterAt(state.text, state.pos);
  if (expected === undefined) return state;

  const timing = startOf(state, now);

  if (char === expected) {
    const nextPos = skipNewlines(state.text, state.pos + 1);
    const finished = nextPos >= state.text.length;
    return {
      ...state,
      pos: finished ? state.text.length : nextPos,
      status: finished ? 'finished' : timing.status,
      startedAt: timing.startedAt,
      finishedAt: finished ? now : null,
      wrongAt: null,
    };
  }

  return {
    ...state,
    mistakes: state.mistakes + 1,
    wrongAt: state.pos,
    status: timing.status,
    startedAt: timing.startedAt,
  };
}

function applyBackspace(state: EngineState): EngineState {
  if (state.status === 'finished') return state;
  if (state.pos <= 0) return state;

  let nextPos = state.pos - 1;
  while (nextPos > 0 && state.text[nextPos] === '\n') nextPos -= 1;

  return {
    ...state,
    pos: nextPos,
    backspaces: state.backspaces + 1,
    wrongAt: null,
  };
}

export function engineReducer(state: EngineState, action: EngineAction): EngineState {
  switch (action.type) {
    case 'type':
      return applyType(state, action.char, action.now);
    case 'backspace':
      return applyBackspace(state);
    case 'pause':
      if (state.status !== 'running' || state.pausedAt !== null) return state;
      return { ...state, pausedAt: action.now };
    case 'resume':
      if (state.pausedAt === null) return state;
      return {
        ...state,
        pausedAt: null,
        pausedMs: state.pausedMs + Math.max(0, action.now - state.pausedAt),
      };
    case 'paste-blocked':
      return { ...state, pasteAttempts: state.pasteAttempts + 1 };
    case 'reset':
      return createEngineState(action.text);
    default:
      return state;
  }
}

/** 有效练习时长：开始计时后，扣掉暂停的时长。 */
export function elapsedMs(state: EngineState, now: number): number {
  if (state.startedAt === null) return 0;
  const end = state.finishedAt ?? state.pausedAt ?? now;
  return Math.max(0, end - state.startedAt - state.pausedMs);
}
