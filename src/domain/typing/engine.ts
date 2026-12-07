/**
 * 打字比对引擎：纯函数 reducer，不依赖 React，可单测。
 *
 * 约定（见规范 D3 / D4）：
 * - 阻断式：打错时光标不前进，必须退格改正；
 * - 只有标记为 typable 的字符参与输入：换行、译文行、非 ASCII 字符自动跳过；
 * - 输入判定遵循 rules：忽略大小写时 a 命中 A；跳过符号时标点既不进掩码，
 *   用户误按符号也直接忽略（不计错误、不推进光标）；
 * - 错误数只增不减（错误击键计入 mistakes），退格不回滚错误数；
 * - 计时从第一次按键开始，窗口失焦可暂停；
 * - 支持「续打 / 自选起点」：startPos 之前的字符视为已完成，退格退不回去；
 *   统计 = baseChars（续打带上来的已打字符）+ pos 相对 startPos 的增量，
 *   baseMs 承接上次会话的有效耗时。
 */

import {
  DEFAULT_INPUT_RULES,
  applyInputRules,
  isSkippableSymbol,
  typedMatches,
  type InputRules,
} from './inputRules';

export type EngineStatus = 'idle' | 'running' | 'finished';

/** 续打或自选起点时注入的初始状态，字段全部可省略（省略即从零开始）。 */
export interface EngineStart {
  /** 起点在 text 中的下标，会向前吸附到第一个可输入字符 */
  readonly startPos?: number;
  readonly mistakes?: number;
  readonly backspaces?: number;
  /** 上次会话累计的有效练习时长，作为计时基线 */
  readonly elapsedMs?: number;
  /** 上次会话已正确输入的字符数，续打时并回统计，保证速度 / 准确率口径一致 */
  readonly carriedChars?: number;
  /** 输入判定规则；省略时用 DEFAULT_INPUT_RULES（忽略大小写 + 跳过符号） */
  readonly rules?: InputRules;
}

export interface EngineState {
  readonly text: string;
  /** 与 text 等长：true 表示该位置需要用户输入 */
  readonly typable: readonly boolean[];
  /** 本次会话的起点（必然是可输入下标）：它之前的字符不可退格、不计入本次统计 */
  readonly startPos: number;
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
  /** 续打前的累计耗时（毫秒），只进入统计，不参与当前计时器 */
  readonly baseMs: number;
  /** 续打前的已打字符数，只进入统计 */
  readonly baseChars: number;
  /** 当前这个位置被按错的标记，用于把当前字符渲染成红色 */
  readonly wrongAt: number | null;
  /** 本次会话的判定规则（大小写 / 符号），换起点时沿用 */
  readonly rules: InputRules;
}

export type EngineAction =
  | { readonly type: 'type'; readonly char: string; readonly now: number }
  | { readonly type: 'backspace'; readonly now: number }
  | { readonly type: 'pause'; readonly now: number }
  | { readonly type: 'resume'; readonly now: number }
  | { readonly type: 'paste-blocked' }
  | {
      readonly type: 'reset';
      readonly text: string;
      readonly typable?: readonly boolean[];
      readonly start?: EngineStart;
      /** 只换规则（保留起点与统计）时单独给出 */
      readonly rules?: InputRules;
    };

function defaultTypableMask(text: string): boolean[] {
  const mask: boolean[] = [];
  for (let index = 0; index < text.length; index += 1) {
    mask.push(text[index] !== '\n');
  }
  return mask;
}

function clampIndex(value: number, max: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(Math.max(0, Math.trunc(value)), Math.max(0, max));
}

function nonNegativeInt(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.trunc(value)) : 0;
}

/** 从 from 起找下一个可打字位置；返回 typable.length 表示已到末尾。 */
export function nextTypable(typable: readonly boolean[], from: number): number {
  let index = Math.max(0, from);
  while (index < typable.length && typable[index] !== true) index += 1;
  return index;
}

/** 从 from 往前找上一个可打字位置；返回 -1 表示没有。 */
export function prevTypable(typable: readonly boolean[], from: number): number {
  let index = from - 1;
  while (index >= 0 && typable[index] !== true) index -= 1;
  return index;
}

export function createEngineState(
  text: string,
  typable?: readonly boolean[],
  start: EngineStart = {},
): EngineState {
  const rules = start.rules ?? DEFAULT_INPUT_RULES;
  const mask = applyInputRules(text, typable ?? defaultTypableMask(text), rules);
  const startPos = nextTypable(mask, clampIndex(start.startPos ?? 0, text.length));
  return {
    text,
    typable: mask,
    startPos,
    pos: startPos,
    mistakes: nonNegativeInt(start.mistakes),
    backspaces: nonNegativeInt(start.backspaces),
    pasteAttempts: 0,
    status: 'idle',
    startedAt: null,
    finishedAt: null,
    pausedAt: null,
    pausedMs: 0,
    baseMs: nonNegativeInt(start.elapsedMs),
    baseChars: nonNegativeInt(start.carriedChars),
    wrongAt: null,
    rules,
  };
}

export function characterAt(text: string, index: number): string | undefined {
  return index >= 0 && index < text.length ? text[index] : undefined;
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
  // 符号免输入：用户仍按了标点就直接忽略，不算错误、不推进光标
  if (state.rules.skipSymbols && isSkippableSymbol(char)) return state;

  const expected = state.typable[state.pos] === true ? characterAt(state.text, state.pos) : undefined;
  if (expected === undefined) return state;

  const timing = startOf(state, now);

  if (typedMatches(expected, char, state.rules.ignoreCase)) {
    const nextPos = nextTypable(state.typable, state.pos + 1);
    const finished = nextPos >= state.typable.length;
    return {
      ...state,
      pos: finished ? state.typable.length : nextPos,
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

  const nextPos = prevTypable(state.typable, state.pos);
  // 起点之前的字符属于「已完成」的部分，不能退回去重打
  if (nextPos < state.startPos) return state;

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
    case 'reset': {
      // 换起点 / 重新开始时沿用当前规则；只在规则变化时显式覆盖
      const rules = action.start?.rules ?? action.rules ?? state.rules;
      return createEngineState(action.text, action.typable, { ...action.start, rules });
    }
    default:
      return state;
  }
}

/** 有效练习时长：上次累计 + 当前会话（开始计时后扣掉暂停的时长）。 */
export function elapsedMs(state: EngineState, now: number): number {
  if (state.startedAt === null) return state.baseMs;
  const end = state.finishedAt ?? state.pausedAt ?? now;
  return state.baseMs + Math.max(0, end - state.startedAt - state.pausedMs);
}
