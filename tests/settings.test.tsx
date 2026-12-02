// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../src/App';

beforeEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.style.removeProperty('--viewport-font-size');
});

afterEach(cleanup);

describe('主题与字号设置', () => {
  it('切换主题和字号后写入 localStorage，刷新后仍然生效', () => {
    const first = render(<App />);

    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    fireEvent.click(screen.getByRole('button', { name: '浅色' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(window.localStorage.getItem('finger.theme')).toBe('light');

    fireEvent.click(screen.getByRole('button', { name: '增大字号' }));
    expect(document.documentElement.style.getPropertyValue('--viewport-font-size')).toBe('20px');
    expect(window.localStorage.getItem('finger.viewportFontSize')).toBe('20');

    first.unmount();
    render(<App />);

    expect(document.documentElement.dataset.theme).toBe('light');
    expect(document.documentElement.style.getPropertyValue('--viewport-font-size')).toBe('20px');
    fireEvent.click(screen.getByRole('button', { name: '设置' }));
    expect(screen.getByRole('button', { name: '浅色' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByText('20px')).not.toBeNull();
  });

  it('字号有上下限，到边界后按钮禁用', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: '设置' }));

    fireEvent.click(screen.getByRole('button', { name: '减小字号' }));
    fireEvent.click(screen.getByRole('button', { name: '减小字号' }));
    expect(screen.getByText('14px')).not.toBeNull();
    expect((screen.getByRole('button', { name: '减小字号' }) as HTMLButtonElement).disabled).toBe(true);

    for (let index = 0; index < 4; index += 1) {
      fireEvent.click(screen.getByRole('button', { name: '增大字号' }));
    }
    expect(screen.getByText('22px')).not.toBeNull();
    expect((screen.getByRole('button', { name: '增大字号' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
