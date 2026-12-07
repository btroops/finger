// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../src/App';
import { setInputRules, setMaskEnglish } from '../src/ui/preferences';

const DOC_TEXT =
  'Hi, ok. This is a short practice text, with punctuation and CAPS in it, so rules can be checked.';

beforeEach(() => {
  window.localStorage.clear();
  // 偏好是模块级快照，同一文件的用例之间要显式复位
  setInputRules({ ignoreCase: true, skipSymbols: true });
  setMaskEnglish(false);
});

afterEach(cleanup);

function statValue(root: HTMLElement, label: string): string {
  for (const stat of Array.from(root.querySelectorAll('.stat'))) {
    if (stat.querySelector('.stat__label')?.textContent === label) {
      return stat.querySelector('.stat__value')?.textContent ?? '';
    }
  }
  return '';
}

async function uploadDoc(container: HTMLElement): Promise<void> {
  const input = container.querySelector('input[type="file"]');
  expect(input).not.toBeNull();
  if (input === null) return;
  const file = new File([DOC_TEXT], 'rules.txt', { type: 'text/plain' });
  fireEvent.change(input, { target: { files: [file] } });
  await waitFor(() => expect(container.querySelector('.line--active')).not.toBeNull());
}

function typeKeys(keys: string): void {
  for (const key of keys) {
    fireEvent.keyDown(window, { key });
  }
}

function openSettings(): void {
  fireEvent.click(screen.getByRole('button', { name: '设置' }));
}

describe('大小写配置', () => {
  it('默认忽略大小写：直接敲小写也能命中大写字母，设置里两个开关默认开启', () => {
    const { container } = render(<App />);
    openSettings();
    expect(screen.getByRole('button', { name: '忽略大小写' }).getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: '自动跳过标点' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: '设置' }));

    fireEvent.click(screen.getByText('载入示例文档'));
    // 示例第一行是 "Typing Basics"，用小写 t 打大写 T
    typeKeys('t');
    const first = container.querySelector('.line--active .ch');
    expect(first?.className).toContain('ch--ok');
    expect(statValue(container, '错误')).toBe('0');
  });

  it('关闭开关后大小写敏感：小写不命中大写，重新打开立即恢复', async () => {
    const { container } = render(<App />);
    await uploadDoc(container);

    openSettings();
    fireEvent.click(screen.getByRole('button', { name: '忽略大小写' }));
    expect(screen.getByRole('button', { name: '忽略大小写' }).getAttribute('aria-pressed')).toBe('false');
    expect(window.localStorage.getItem('finger.ignoreCase')).toBe('0');

    typeKeys('h');
    expect(container.querySelector('.line--active .ch')?.className).toContain('ch--bad');
    expect(statValue(container, '错误')).toBe('1');

    // 改回忽略大小写：规则即时生效，错误数保留，同一位置的小写现在能命中
    fireEvent.click(screen.getByRole('button', { name: '忽略大小写' }));
    typeKeys('h');
    expect(container.querySelector('.line--active .ch')?.className).toContain('ch--ok');
    expect(statValue(container, '错误')).toBe('1');
    expect(window.localStorage.getItem('finger.ignoreCase')).toBe('1');
  });

  it('切换规则不会清空已输入与错误统计', async () => {
    const { container } = render(<App />);
    await uploadDoc(container);

    typeKeys('Hi');
    expect(statValue(container, '已输入').startsWith('2 / ')).toBe(true);

    openSettings();
    fireEvent.click(screen.getByRole('button', { name: '忽略大小写' }));
    expect(statValue(container, '已输入').startsWith('2 / ')).toBe(true);
    expect(statValue(container, '错误')).toBe('0');
  });
});

describe('符号免输入', () => {
  it('默认跳过标点：误按标点被忽略，不记错也不推进光标，并提示一次', async () => {
    const { container } = render(<App />);
    await uploadDoc(container);

    typeKeys('Hi');
    typeKeys(',');
    expect(statValue(container, '错误')).toBe('0');
    expect(container.querySelector('.toast')?.textContent).toContain('标点符号无需输入');

    // 标点之后是空格：仍需要输入空格，光标才继续
    typeKeys(' ');
    const characters = container.querySelectorAll('.line--active .ch');
    expect(characters[4]?.className).toContain('ch--current');
  });

  it('关闭开关后标点必须逐字输入', async () => {
    const { container } = render(<App />);
    await uploadDoc(container);

    openSettings();
    fireEvent.click(screen.getByRole('button', { name: '自动跳过标点' }));
    expect(window.localStorage.getItem('finger.skipSymbols')).toBe('0');

    typeKeys('Hi');
    typeKeys('.');
    expect(statValue(container, '错误')).toBe('1');
    expect(container.querySelector('.ch--bad')).not.toBeNull();

    typeKeys(',');
    expect(statValue(container, '错误')).toBe('1');
    expect(container.querySelector('.ch--bad')).toBeNull();
  });
});
