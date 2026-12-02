import { memo, useEffect, useMemo, useRef, type JSX } from 'react';

export interface LineSlice {
  readonly text: string;
  readonly start: number;
}

export function sliceLines(text: string): LineSlice[] {
  const slices: LineSlice[] = [];
  let start = 0;
  for (let index = 0; index <= text.length; index += 1) {
    if (index === text.length || text[index] === '\n') {
      slices.push({ text: text.slice(start, index), start });
      start = index + 1;
    }
  }
  return slices;
}

type LineState = 'done' | 'active' | 'todo';

interface TypingLineProps {
  readonly text: string;
  readonly state: LineState;
  readonly caret: number;
  readonly wrong: boolean;
}

/**
 * 单行渲染。
 * - 非当前行：整行一个 span，避免上千个节点；
 * - 当前行：逐字符 span，最多 400 个，足够轻。
 * memo 让每次按键只重渲染当前行。
 */
const TypingLine = memo(function TypingLine({ text, state, caret, wrong }: TypingLineProps): JSX.Element {
  if (state !== 'active') {
    return (
      <div className={`line line--${state}`}>
        <span className="line__content">{text.length === 0 ? '\u00a0' : text}</span>
      </div>
    );
  }

  const characters: JSX.Element[] = [];
  for (let index = 0; index < text.length; index += 1) {
    const character = text[index] ?? '';
    const isCurrent = index === caret;
    const className = isCurrent
      ? wrong
        ? 'ch ch--current ch--bad'
        : 'ch ch--current'
      : index < caret
        ? 'ch ch--ok'
        : 'ch ch--todo';
    characters.push(
      <span key={index} className={className}>
        {character === ' ' ? '\u00a0' : character}
      </span>,
    );
  }

  if (caret >= text.length) {
    characters.push(
      <span key="caret-end" className="ch ch--current">
        {'\u00a0'}
      </span>,
    );
  }

  return (
    <div className={`line line--active${wrong ? ' line--mismatch' : ''}`}>
      {characters}
    </div>
  );
});

interface TextViewportProps {
  readonly text: string;
  readonly pos: number;
  readonly wrongAt: number | null;
  readonly paused: boolean;
  readonly typableLines: readonly boolean[];
}

export function TextViewport({ text, pos, wrongAt, paused, typableLines }: TextViewportProps): JSX.Element {
  const lines = useMemo(() => sliceLines(text), [text]);
  const activeRef = useRef<HTMLDivElement | null>(null);

  const activeIndex = useMemo(
    () =>
      lines.findIndex(
        (line, index) =>
          typableLines[index] === true && pos >= line.start && pos <= line.start + line.text.length,
      ),
    [lines, pos, typableLines],
  );

  useEffect(() => {
    const node = activeRef.current;
    // jsdom / 老浏览器可能没有 scrollIntoView，做一次能力检测，避免未捕获异常
    if (node !== null && typeof node.scrollIntoView === 'function') {
      node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }
  }, [activeIndex]);

  return (
    <div className={`viewport${paused ? ' viewport--paused' : ''}`} aria-live="off">
      {/* inner 负责「行宽」（正文约 68 字符），viewport 只负责滚动，两者分离才不会让长行横跨整屏 */}
      <div className="viewport__inner">
        {lines.map((line, index) => {
          if (line.text.length === 0) {
            return (
              <div key={line.start} className="line line--blank">
                <span className="line__content">{'\u00a0'}</span>
              </div>
            );
          }
          if (typableLines[index] !== true) {
            return (
              <div key={line.start} className="line line--translation">
                <span className="line__content">{line.text}</span>
              </div>
            );
          }

          const end = line.start + line.text.length;
          const state: LineState = pos >= end ? 'done' : index === activeIndex ? 'active' : 'todo';
          const isActive = state === 'active';
          return (
            <div key={line.start} ref={isActive ? activeRef : undefined}>
              <TypingLine
                text={line.text}
                state={state}
                caret={isActive ? pos - line.start : -1}
                wrong={isActive && wrongAt === pos}
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
