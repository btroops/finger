import type { JSX } from 'react';
import type { TypingStats } from '../../domain/typing/stats';
import { formatDuration, formatNumber, formatPercent } from '../format';

interface StatsPanelProps {
  readonly stats: TypingStats;
  readonly paused: boolean;
  readonly pasteAttempts: number;
}

interface StatProps {
  readonly label: string;
  readonly value: string;
  readonly hint?: string;
}

function Stat({ label, value, hint }: StatProps): JSX.Element {
  return (
    <div className="stat">
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
      {hint !== undefined && <span className="stat__hint">{hint}</span>}
    </div>
  );
}

export function StatsPanel({ stats, paused, pasteAttempts }: StatsPanelProps): JSX.Element {
  return (
    <section className="stats" aria-label="实时统计">
      <Stat label="WPM" value={formatNumber(stats.wpm, 0)} hint="净速度" />
      <Stat label="准确率" value={formatPercent(stats.accuracy)} />
      <Stat label="错误" value={String(stats.mistakes)} hint="累计" />
      <Stat
        label="已输入"
        value={`${stats.typedChars} / ${stats.totalChars}`}
        hint={`${formatPercent(stats.progress, 0)}`}
      />
      <Stat label="耗时" value={formatDuration(stats.elapsedMs)} />
      {pasteAttempts > 0 && <Stat label="粘贴拦截" value={String(pasteAttempts)} hint="已忽略" />}
      {paused && <span className="stats__paused">已暂停</span>}
    </section>
  );
}
