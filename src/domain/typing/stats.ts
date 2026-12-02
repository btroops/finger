import { countTypingChars, countTypingCharsBefore } from '../parse/buildDoc';
import { elapsedMs, type EngineState } from './engine';

export interface TypingStats {
  /** 已正确输入的字符数（净字符数） */
  readonly typedChars: number;
  readonly totalChars: number;
  /** 准确率 0..1：净字符 / (净字符 + 错误击键) */
  readonly accuracy: number;
  readonly mistakes: number;
  readonly backspaces: number;
  readonly pasteAttempts: number;
  /** 净 WPM = 净字符数 / 5 / 分钟 */
  readonly wpm: number;
  readonly elapsedMs: number;
  readonly progress: number;
  readonly finished: boolean;
  readonly paused: boolean;
}

/**
 * 统计口径（规范 A3）：
 * - 净 WPM  = 正确字符数 / 5 / 分钟；
 * - 准确率  = 正确字符数 / (正确字符数 + 错误击键次数)，退格不回滚错误；
 * - 耗时    = 首次按键到完成，扣除失焦暂停。
 */
export function computeStats(state: EngineState, now: number): TypingStats {
  const totalChars = countTypingChars(state.text, state.typable);
  const typedChars = countTypingCharsBefore(state.text, state.pos, state.typable);
  const attempts = typedChars + state.mistakes;
  const accuracy = attempts === 0 ? 1 : typedChars / attempts;
  const elapsed = elapsedMs(state, now);
  const minutes = elapsed / 60_000;
  const wpm = minutes > 0 ? typedChars / 5 / minutes : 0;

  return {
    typedChars,
    totalChars,
    accuracy,
    mistakes: state.mistakes,
    backspaces: state.backspaces,
    pasteAttempts: state.pasteAttempts,
    wpm,
    elapsedMs: elapsed,
    progress: totalChars === 0 ? 0 : Math.min(1, typedChars / totalChars),
    finished: state.status === 'finished',
    paused: state.pausedAt !== null,
  };
}
