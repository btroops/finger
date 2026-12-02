import { useState, type FormEvent, type JSX } from 'react';
import type { PracticeRecord } from '../../data/records';

interface AccountPanelProps {
  readonly currentUser: string | null;
  readonly records: readonly PracticeRecord[];
  readonly onRegister: (username: string, password: string) => Promise<string | null>;
  readonly onLogin: (username: string, password: string) => Promise<string | null>;
  readonly onLogout: () => void;
}

export function AccountPanel({
  currentUser,
  records,
  onRegister,
  onLogin,
  onLogout,
}: AccountPanelProps): JSX.Element {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const message = mode === 'login' ? await onLogin(username, password) : await onRegister(username, password);
      if (message !== null) {
        setError(message);
      } else {
        setUsername('');
        setPassword('');
      }
    } catch {
      setError('操作失败，请重试');
    } finally {
      setBusy(false);
    }
  };

  const switchMode = (next: 'login' | 'register'): void => {
    setMode(next);
    setError(null);
  };

  return (
    <section className="account panel">
      <div className="account__head">
        <h2 className="account__title">账号</h2>
        {currentUser === null ? (
          <span className="account__hint">游客模式可直接练习；登录后自动保存练习记录</span>
        ) : (
          <>
            <span className="account__user">已登录：{currentUser}</span>
            <button type="button" className="btn btn--ghost" onClick={onLogout}>
              退出登录
            </button>
          </>
        )}
      </div>

      {currentUser === null ? (
        <>
          <div className="account__tabs">
            <button
              type="button"
              className={mode === 'login' ? 'account__tab account__tab--active' : 'account__tab'}
              onClick={() => switchMode('login')}
            >
              登录
            </button>
            <button
              type="button"
              className={mode === 'register' ? 'account__tab account__tab--active' : 'account__tab'}
              onClick={() => switchMode('register')}
            >
              注册
            </button>
          </div>

          <form className="account__form" onSubmit={(event) => void submit(event)}>
            <label className="account__field">
              <span>用户名</span>
              <input value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" />
            </label>
            <label className="account__field">
              <span>密码</span>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
            </label>
            <button type="submit" className="btn btn--block" disabled={busy}>
              {mode === 'login' ? '登录' : '注册并登录'}
            </button>
          </form>

          {error !== null && (
            <p className="account__error" role="alert">
              {error}
            </p>
          )}
          <p className="account__note">本地账号：数据只保存在当前浏览器，不上传云端，请勿使用重要密码。</p>
        </>
      ) : (
        <div className="account__records">
          <h3 className="account__records-title">练习记录</h3>
          {records.length === 0 ? (
            <p className="account__empty">暂无记录，完成一次练习后会自动保存。</p>
          ) : (
            <ul className="account__record-list">
              {records.slice(0, 10).map((record) => (
                <li key={record.id} className="account__record">
                  <span className="account__record-file" title={record.fileName}>
                    {record.fileName}
                  </span>
                  <span className="account__record-stats">
                    WPM {record.wpm.toFixed(1)} · 准确率 {(record.accuracy * 100).toFixed(0)}% ·{' '}
                    {(record.elapsedMs / 1000).toFixed(1)}s · {new Date(record.at).toLocaleString('zh-CN')}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
