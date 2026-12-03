import type { JSX } from 'react';
import type { TypingStats } from '../../domain/typing/stats';
import { formatDuration, formatNumber, formatPercent } from '../format';

interface SummaryDialogProps {
  readonly stats: TypingStats;
  readonly onRestart: () => void;
  readonly onExit: () => void;
}

export function SummaryDialog({ stats, onRestart, onExit }: SummaryDialogProps): JSX.Element {
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label="练习总结">
      <div className="summary">
        <h2 className="summary__title">练习完成</h2>
        <div className="summary__grid">
          <div className="summary__item">
            <span className="summary__label">总耗时</span>
            <span className="summary__value">{formatDuration(stats.elapsedMs)}</span>
          </div>
          <div className="summary__item">
            <span className="summary__label">WPM</span>
            <span className="summary__value">{formatNumber(stats.wpm, 0)}</span>
          </div>
          <div className="summary__item">
            <span className="summary__label">准确率</span>
            <span className="summary__value">{formatPercent(stats.accuracy)}</span>
          </div>
          <div className="summary__item">
            <span className="summary__label">错误数</span>
            <span className="summary__value">{stats.mistakes}</span>
          </div>
          <div className="summary__item">
            <span className="summary__label">已打字符</span>
            <span className="summary__value">{stats.typedChars}</span>
          </div>
          <div className="summary__item">
            <span className="summary__label">退格次数</span>
            <span className="summary__value">{stats.backspaces}</span>
          </div>
        </div>
        <div className="summary__actions">
          <button type="button" className="btn btn--primary" onClick={onRestart} autoFocus>
            再练一次
          </button>
          <button type="button" className="btn btn--ghost" onClick={onExit}>
            换个文档
          </button>
        </div>
      </div>
    </div>
  );
}
