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
  readonly hero?: boolean;
}

function Stat({ label, value, hint, hero = false }: StatProps): JSX.Element {
  return (
    <div className={`stat${hero ? ' stat--hero' : ''}`}>
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
      {hint !== undefined && <span className="stat__hint">{hint}</span>}
    </div>
  );
}

/**
 * 实时统计：WPM 是唯一的「主数字」，其余指标降为同一层的次要信息，
 * 底部一条通栏进度条负责回答「还剩多少」，避免六个数字互相抢注意力。
 */
export function StatsPanel({ stats, paused, pasteAttempts }: StatsPanelProps): JSX.Element {
  const percent = Math.round(stats.progress * 100);

  return (
    <section className="stats" aria-label="实时统计">
      <div className="stats__row">
        <Stat label="WPM" value={formatNumber(stats.wpm, 0)} hint="净速度" hero />
        <Stat label="准确率" value={formatPercent(stats.accuracy)} />
        <Stat label="错误" value={String(stats.mistakes)} hint="累计" />
        <Stat
          label="已输入"
          value={`${stats.reachedChars} / ${stats.totalChars}`}
          hint={formatPercent(stats.progress, 0)}
        />
        <Stat label="耗时" value={formatDuration(stats.elapsedMs)} />
        {pasteAttempts > 0 && <Stat label="粘贴拦截" value={String(pasteAttempts)} hint="已忽略" />}
        {paused && <span className="stats__paused">已暂停</span>}
      </div>

      <div className="stats__track" aria-hidden="true">
        <span className="stats__fill" style={{ width: `${percent}%` }} />
      </div>
    </section>
  );
}
