import { describe, expect, it } from 'vitest';
import {
  createEngineState,
  elapsedMs,
  engineReducer,
  type EngineState,
} from '../src/domain/typing/engine';
import type { InputRules } from '../src/domain/typing/inputRules';
import { computeStats } from '../src/domain/typing/stats';

const TEXT = 'abc\ndef';
/** 逐字符严格比对：关掉两个宽松开关后的旧行为 */
const STRICT: InputRules = { ignoreCase: false, skipSymbols: false };

function typeChars(state: EngineState, chars: string, now: number): EngineState {
  let next = state;
  for (const char of chars) {
    next = engineReducer(next, { type: 'type', char, now });
  }
  return next;
}

describe('逐字符比对 · 命中', () => {
  it('正确字符使位置前移，并自动跳过换行', () => {
    const state = typeChars(createEngineState(TEXT), 'abc', 1_000);
    expect(state.pos).toBe(4);
    expect(state.status).toBe('running');
    expect(state.startedAt).toBe(1_000);
    expect(state.mistakes).toBe(0);
    expect(state.wrongAt).toBeNull();
  });

  it('默认忽略大小写：输入小写 a 也命中大写 A', () => {
    const state = typeChars(createEngineState('A'), 'a', 1_000);
    expect(state.pos).toBe(1);
    expect(state.mistakes).toBe(0);
  });

  it('默认跳过标点：标点不必输入，误按也不算错', () => {
    const state = typeChars(createEngineState('End.'), 'End;', 2_000);
    expect(state.pos).toBe(4);
    expect(state.status).toBe('finished');
    expect(state.mistakes).toBe(0);
  });

  it('大小写开关关闭后 A 与 a 不相等', () => {
    const state = typeChars(createEngineState('A', undefined, { rules: STRICT }), 'a', 1_000);
    expect(state.pos).toBe(0);
    expect(state.mistakes).toBe(1);
  });

  it('标点开关关闭后标点必须一致', () => {
    const state = typeChars(createEngineState('End.', undefined, { rules: STRICT }), 'End,', 1_000);
    expect(state.pos).toBe(3);
    expect(state.mistakes).toBe(1);
  });
});

describe('逐字符比对 · 失配（阻断式）', () => {
  it('打错时光标不前进，错误数 +1，并标记出错位置', () => {
    const state = typeChars(createEngineState(TEXT), 'ax', 1_000);
    expect(state.pos).toBe(1);
    expect(state.mistakes).toBe(1);
    expect(state.wrongAt).toBe(1);
  });

  it('改正后清除错误标记，但错误数保留', () => {
    let state = typeChars(createEngineState(TEXT), 'ax', 1_000);
    state = typeChars(state, 'b', 1_000);
    expect(state.pos).toBe(2);
    expect(state.wrongAt).toBeNull();
    expect(state.mistakes).toBe(1);
  });

  it('同一位置连续按错多次会累计', () => {
    const state = typeChars(createEngineState(TEXT), 'aXXX', 1_000);
    expect(state.pos).toBe(1);
    expect(state.mistakes).toBe(3);
  });

  it('多字符输入（死键 / 输入法）被忽略', () => {
    const state = engineReducer(createEngineState(TEXT), { type: 'type', char: 'ab', now: 1_000 });
    expect(state.pos).toBe(0);
    expect(state.mistakes).toBe(0);
  });
});

describe('逐字符比对 · 退格', () => {
  it('退格回退一个可见字符', () => {
    let state = typeChars(createEngineState(TEXT), 'abcd', 1_000);
    expect(state.pos).toBe(5);
    state = engineReducer(state, { type: 'backspace', now: 1_100 });
    expect(state.pos).toBe(4);
    expect(state.backspaces).toBe(1);
  });

  it('退格跨行时不落在换行符上', () => {
    let state = typeChars(createEngineState(TEXT), 'abc', 1_000);
    expect(state.pos).toBe(4);
    state = engineReducer(state, { type: 'backspace', now: 1_100 });
    expect(state.pos).toBe(2);
    expect(TEXT[state.pos]).toBe('c');
  });

  it('在起点退格不会越界', () => {
    const state = engineReducer(createEngineState(TEXT), { type: 'backspace', now: 1 });
    expect(state.pos).toBe(0);
    expect(state.backspaces).toBe(0);
  });

  it('退格不回滚错误数', () => {
    let state = typeChars(createEngineState(TEXT), 'ax', 1_000);
    state = engineReducer(state, { type: 'backspace', now: 1_100 });
    state = engineReducer(state, { type: 'backspace', now: 1_100 });
    expect(state.pos).toBe(0);
    expect(state.mistakes).toBe(1);
  });
});

describe('逐字符比对 · 完成', () => {
  it('输入最后一个字符后进入 finished', () => {
    const state = typeChars(createEngineState(TEXT), 'abcdef', 1_000);
    expect(state.status).toBe('finished');
    expect(state.pos).toBe(TEXT.length);
    expect(state.finishedAt).toBe(1_000);
  });

  it('完成后不再接受输入', () => {
    const finished = typeChars(createEngineState(TEXT), 'abcdef', 1_000);
    const after = typeChars(finished, 'x', 2_000);
    expect(after).toBe(finished);
  });
});

describe('计时与暂停', () => {
  it('暂停时长不计入有效耗时', () => {
    let state = typeChars(createEngineState(TEXT), 'a', 1_000);
    state = engineReducer(state, { type: 'pause', now: 3_000 });
    state = engineReducer(state, { type: 'resume', now: 8_000 });
    state = typeChars(state, 'b', 9_000);
    expect(elapsedMs(state, 9_000)).toBe(3_000);
  });

  it('暂停期间按键被忽略', () => {
    let state = typeChars(createEngineState(TEXT), 'a', 1_000);
    state = engineReducer(state, { type: 'pause', now: 2_000 });
    const posBefore = state.pos;
    state = typeChars(state, 'b', 2_100);
    expect(state.pos).toBe(posBefore);
    expect(state.mistakes).toBe(0);
  });

  it('未开始时耗时为 0', () => {
    expect(elapsedMs(createEngineState(TEXT), 10_000)).toBe(0);
  });
});

describe('统计口径', () => {
  it('准确率 = 正确字符 / (正确字符 + 错误击键)', () => {
    let state = createEngineState('abcdef');
    state = typeChars(state, 'abx', 1_000);
    const stats = computeStats(state, 61_000);
    expect(stats.typedChars).toBe(2);
    expect(stats.mistakes).toBe(1);
    expect(stats.accuracy).toBeCloseTo(2 / 3, 5);
    expect(stats.elapsedMs).toBe(60_000);
    expect(stats.wpm).toBeCloseTo(2 / 5, 5);
  });

  it('WPM = 正确字符 / 5 / 分钟', () => {
    let state = createEngineState('a'.repeat(250));
    state = typeChars(state, 'a'.repeat(249), 1_000);
    state = engineReducer(state, { type: 'type', char: 'a', now: 61_000 });
    const stats = computeStats(state, 61_000);
    expect(stats.typedChars).toBe(250);
    expect(stats.wpm).toBeCloseTo(50, 5);
    expect(stats.accuracy).toBe(1);
    expect(stats.finished).toBe(true);
  });

  it('进度按可见字符计算，不含换行', () => {
    let state = createEngineState(TEXT);
    state = typeChars(state, 'abc', 1_000);
    const stats = computeStats(state, 2_000);
    expect(stats.totalChars).toBe(6);
    expect(stats.progress).toBeCloseTo(3 / 6, 5);
  });

  it('粘贴尝试会被计数', () => {
    let state = createEngineState(TEXT);
    state = engineReducer(state, { type: 'paste-blocked' });
    state = engineReducer(state, { type: 'paste-blocked' });
    expect(state.pasteAttempts).toBe(2);
    expect(computeStats(state, 1).pasteAttempts).toBe(2);
  });

  it('reset 清空所有状态', () => {
    let state = typeChars(createEngineState(TEXT), 'ax', 1_000);
    state = engineReducer(state, { type: 'reset', text: 'new text' });
    expect(state.text).toBe('new text');
    expect(state.pos).toBe(0);
    expect(state.mistakes).toBe(0);
    expect(state.status).toBe('idle');
    expect(state.startedAt).toBeNull();
  });
});

describe('从中间开始 / 续打', () => {
  it('起点之前的字符不可退格，也不会被重复计入', () => {
    let state = createEngineState('abcdef', undefined, { startPos: 3 });
    expect(state.pos).toBe(3);
    expect(state.startPos).toBe(3);

    state = engineReducer(state, { type: 'backspace', now: 1_000 });
    expect(state.pos).toBe(3);
    expect(state.backspaces).toBe(0);
  });

  it('起点落在换行上时吸附到下一个可输入字符', () => {
    const state = createEngineState(TEXT, undefined, { startPos: 3 });
    expect(state.pos).toBe(4);
    expect(TEXT[state.pos]).toBe('d');
  });

  it('统计数据只算本次会话，进度仍按整篇位置换算', () => {
    let state = createEngineState('abcdef', undefined, {
      startPos: 3,
      mistakes: 2,
      elapsedMs: 30_000,
      carriedChars: 40,
    });
    state = typeChars(state, 'd', 31_000);
    state = typeChars(state, 'e', 45_000);
    state = typeChars(state, 'f', 61_000);

    const stats = computeStats(state, 61_000);
    expect(stats.typedChars).toBe(43);
    expect(stats.reachedChars).toBe(6);
    expect(stats.totalChars).toBe(6);
    expect(stats.progress).toBe(1);
    expect(stats.mistakes).toBe(2);
    expect(stats.elapsedMs).toBe(60_000);
    expect(stats.wpm).toBeCloseTo(43 / 5, 5);
  });

  it('续打时耗时叠加上次的累计时长', () => {
    const resumed = createEngineState('abcdef', undefined, { elapsedMs: 60_000 });
    expect(elapsedMs(resumed, 10_000)).toBe(60_000);

    const typed = typeChars(resumed, 'a', 61_000);
    expect(elapsedMs(typed, 121_000)).toBe(120_000);
  });

  it('reset 可以带起点重新开始，错误与耗时清零', () => {
    let state = typeChars(createEngineState('abcdef'), 'ab', 1_000);
    state = engineReducer(state, { type: 'reset', text: 'abcdef', start: { startPos: 4 } });

    expect(state.pos).toBe(4);
    expect(state.startPos).toBe(4);
    expect(state.mistakes).toBe(0);
    expect(state.status).toBe('idle');
    expect(elapsedMs(state, 5_000)).toBe(0);
  });

  it('在起点处就打完会直接进入 finished', () => {
    const state = createEngineState('abc', undefined, { startPos: 2 });
    const stats = computeStats(typeChars(state, 'c', 1_000), 2_000);
    expect(stats.finished).toBe(true);
    expect(stats.typedChars).toBe(1);
  });
});

describe('输入判定规则', () => {
  it('跳过标点时标点位置不进入可输入掩码', () => {
    const state = createEngineState('a.b, c');
    expect(state.typable).toEqual([true, false, true, false, true, true]);
    expect(state.rules.skipSymbols).toBe(true);
  });

  it('忽略大小写只放宽大小写，不放过错误字母', () => {
    const state = typeChars(createEngineState('Ab'), 'aX', 1_000);
    expect(state.pos).toBe(1);
    expect(state.mistakes).toBe(1);
  });

  it('reset 换起点时沿用当前规则', () => {
    const strict = createEngineState('A', undefined, { rules: STRICT });
    const reset = engineReducer(strict, { type: 'reset', text: 'B' });
    expect(reset.rules).toEqual(STRICT);
    const typed = typeChars(reset, 'b', 2_000);
    expect(typed.pos).toBe(0);
    expect(typed.mistakes).toBe(1);
  });

  it('reset 可以显式换规则，起点与统计保留', () => {
    let state = typeChars(createEngineState('Ab', undefined, { rules: STRICT }), 'A', 1_000);
    state = engineReducer(state, {
      type: 'reset',
      text: 'Ab',
      start: { startPos: state.pos, mistakes: state.mistakes, rules: { ignoreCase: true, skipSymbols: true } },
    });
    expect(state.rules.ignoreCase).toBe(true);
    expect(state.mistakes).toBe(0);
    const typed = typeChars(state, 'b', 2_000);
    expect(typed.status).toBe('finished');
  });
});
