import { useEffect, type JSX, type MouseEvent } from 'react';
import type { StartPoint } from '../../domain/typing/startPoints';
import { formatPercent } from '../format';

interface StartPickerDialogProps {
  readonly points: readonly StartPoint[];
  /** 当前光标位置，用来高亮「你在这里」 */
  readonly currentPos: number;
  readonly onPick: (pos: number) => void;
  readonly onClose: () => void;
}

/**
 * 起点选择：把文档拆成段落清单，点哪段就从哪段开始。
 * 这里允许「跳着练」——从第 12 段开始时，计时 / 错误 / WPM 都从第 12 段重新算，
 * 进度条仍然按整篇位置显示，所以不会出现「打了 5 个字却显示 60%」。
 */
export function StartPickerDialog({ points, currentPos, onPick, onClose }: StartPickerDialogProps): JSX.Element {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onClose]);

  let currentIndex = -1;
  for (const point of points) {
    if (point.pos <= currentPos) currentIndex = point.index;
  }

  const stop = (event: MouseEvent): void => event.stopPropagation();

  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-labelledby="start-picker-title" onClick={onClose}>
      <div className="picker" onClick={stop}>
        <header className="picker__head">
          <div>
            <h2 className="picker__title" id="start-picker-title">
              选择起始位置
            </h2>
            <p className="picker__sub">从任意一段开始。计时、准确率与 WPM 从起点重新计算，之前的段落视为已完成。</p>
          </div>
          <button type="button" className="picker__close" aria-label="关闭" onClick={onClose}>
            ✕
          </button>
        </header>

        <ul className="picker__list">
          {points.map((point) => {
            const active = point.index === currentIndex;
            return (
              <li key={point.pos}>
                <button
                  type="button"
                  className={`picker__item${active ? ' picker__item--active' : ''}`}
                  autoFocus={active || currentIndex < 0}
                  title={point.preview}
                  onClick={() => onPick(point.pos)}
                >
                  <span className="picker__index" aria-hidden="true">
                    {String(point.index).padStart(2, '0')}
                  </span>
                  <span className="picker__text">{point.preview}</span>
                  {active ? (
                    <span className="picker__now">当前</span>
                  ) : (
                    <span className="picker__percent">{formatPercent(point.percent, 0)}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>

        <footer className="picker__foot">
          <span className="picker__hint">
            共 {points.length} 段
            {currentIndex > 0 ? ` · 当前第 ${currentIndex} 段` : ''}
          </span>
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            取消
          </button>
        </footer>
      </div>
    </div>
  );
}
