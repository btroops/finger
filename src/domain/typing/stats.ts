import { countTypingChars, countTypingCharsBefore } from '../parse/buildDoc';
import { elapsedMs, type EngineState } from './engine';

export interface TypingStats {
  /** 这篇文档累计已正确输入的字符数（续打会把上次的部分并进来） */
  readonly typedChars: number;
  /** 整篇已到达的位置（含起点之前的部分），用于「已输入 x / y」与进度条 */
  readonly reachedChars: number;
  readonly totalChars: number;
  /** 准确率 0..1：净字符 / (净字符 + 错误击键) */
  readonly accuracy: number;
  readonly mistakes: number;
  readonly backspaces: number;
  readonly pasteAttempts: number;
  /** 净 WPM = 净字符数 / 5 / 分钟 */
  readonly wpm: number;
  readonly elapsedMs: number;
  /** 整篇进度 0..1 */
  readonly progress: number;
  readonly finished: boolean;
  readonly paused: boolean;
}

/**
 * 统计口径（规范 A3）：
 * - 净 WPM  = 正确字符数 / 5 / 分钟；
 * - 准确率  = 正确字符数 / (正确字符数 + 错误击键次数)，退格不回滚错误；
 * - 耗时    = 首次按键到完成，扣除失焦暂停，续打时叠加上次的累计时长。
 *
 * 字段在 startPos 处分两层：位置类（reachedChars / progress）按整篇算，
 * 速度类（typedChars / WPM / 准确率）按「这篇已经打了的部分」算。续打时
 * baseChars 把上次的已打字符带上来；自选起点（没带 baseChars）则只算新打的。
 */
export function computeStats(state: EngineState, now: number): TypingStats {
  const totalChars = countTypingChars(state.text, state.typable);
  const startChars = countTypingCharsBefore(state.text, state.startPos, state.typable);
  const reachedChars = countTypingCharsBefore(state.text, state.pos, state.typable);
  const typedChars = state.baseChars + Math.max(0, reachedChars - startChars);
  const attempts = typedChars + state.mistakes;
  const accuracy = attempts === 0 ? 1 : typedChars / attempts;
  const elapsed = elapsedMs(state, now);
  const minutes = elapsed / 60_000;
  const wpm = minutes > 0 ? typedChars / 5 / minutes : 0;

  return {
    typedChars,
    reachedChars,
    totalChars,
    accuracy,
    mistakes: state.mistakes,
    backspaces: state.backspaces,
    pasteAttempts: state.pasteAttempts,
    wpm,
    elapsedMs: elapsed,
    progress: totalChars === 0 ? 0 : Math.min(1, reachedChars / totalChars),
    finished: state.status === 'finished',
    paused: state.pausedAt !== null,
  };
}
