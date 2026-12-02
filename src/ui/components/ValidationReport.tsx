import type { JSX } from 'react';
import { errorTitle, locationLabel, type DocError } from '../../domain/errors';

interface ValidationReportProps {
  readonly fileName: string;
  readonly errors: readonly DocError[];
}

export function ValidationReport({ fileName, errors }: ValidationReportProps): JSX.Element | null {
  if (errors.length === 0) return null;

  return (
    <section className="report" role="alert">
      <header className="report__header">
        <h2 className="report__title">「{fileName}」导入失败</h2>
        <p className="report__count">共发现 {errors.length} 个问题，修改后重新导入即可</p>
      </header>
      <ol className="report__list">
        {errors.map((error, index) => (
          <li className="report__item" key={`${error.code}-${error.line ?? 0}-${error.column ?? 0}-${index}`}>
            <div className="report__meta">
              <span className="report__code">{error.code}</span>
              <span className="report__kind">{errorTitle(error)}</span>
              <span className="report__location">{locationLabel(error)}</span>
            </div>
            <p className="report__message">{error.message}</p>
            {error.excerpt !== undefined && error.excerpt !== '' && (
              <pre className="report__excerpt">{error.excerpt}</pre>
            )}
            {error.suggestion !== undefined && (
              <p className="report__suggestion">建议：{error.suggestion}</p>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
