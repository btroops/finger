// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../src/App';
import { register } from '../src/data/accounts';
import { saveRecord } from '../src/data/records';

beforeEach(() => {
  window.localStorage.clear();
});

afterEach(cleanup);

describe('账号界面', () => {
  it('游客模式可直接练习，注册后显示账号与记录，退出后回到游客模式', async () => {
    render(<App />);
    expect(screen.getByText(/游客模式可直接练习/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '注册' }));
    const inputs = document.querySelectorAll('.account__field input');
    fireEvent.change(inputs[0] as Element, { target: { value: 'tester' } });
    fireEvent.change(inputs[1] as Element, { target: { value: 'secret1' } });
    fireEvent.click(screen.getByRole('button', { name: '注册并登录' }));

    await waitFor(() => expect(screen.getByText(/已登录：tester/)).toBeTruthy());
    expect(screen.getByText(/暂无记录/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '退出登录' }));
    await waitFor(() => expect(screen.getByText(/游客模式可直接练习/)).toBeTruthy());
  });

  it('登录后展示该用户已有的练习记录', async () => {
    await register('tester', 'secret1');
    saveRecord('tester', {
      fileName: 'demo.md',
      wpm: 55,
      accuracy: 0.98,
      mistakes: 1,
      elapsedMs: 12_000,
      typedChars: 100,
    });

    render(<App />);
    expect(screen.getByText('demo.md')).toBeTruthy();
    expect(screen.getByText(/WPM 55\.0/)).toBeTruthy();
  });
});
