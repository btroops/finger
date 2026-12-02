// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../src/App';

afterEach(cleanup);

function statValue(root: HTMLElement, label: string): string {
  const stats = Array.from(root.querySelectorAll('.stat'));
  for (const stat of stats) {
    if (stat.querySelector('.stat__label')?.textContent === label) {
      return stat.querySelector('.stat__value')?.textContent ?? '';
    }
  }
  return '';
}

function activeLineText(root: HTMLElement): string {
  return (root.querySelector('.line--active')?.textContent ?? '').replace(/\u00a0/g, ' ');
}

describe('UI 冒烟测试', () => {
  it('导入示例 → 逐字符高亮 → 打错标红 → 拦截粘贴 → 重新开始', () => {
    const { container } = render(<App />);

    // 1) 导入示例文档
    fireEvent.click(screen.getByText('载入示例文档'));
    expect(activeLineText(container)).toBe('Typing Basics');
    expect(statValue(container, '已输入')).toBe('0 / ' + statValue(container, '已输入').split(' / ')[1]);

    // 2) 正确字符变绿，光标右移
    fireEvent.keyDown(window, { key: 'T' });
    let characters = container.querySelectorAll('.line--active .ch');
    expect(characters[0]?.className).toContain('ch--ok');
    expect(characters[1]?.className).toContain('ch--current');

    // 3) 打错：期望 y，按 x
    fireEvent.keyDown(window, { key: 'x' });
    expect(container.querySelector('.ch--bad')).not.toBeNull();
    expect(statValue(container, '错误')).toBe('1');

    // 4) 退格修正后错误标记消失、错误数保留
    fireEvent.keyDown(window, { key: 'Backspace' });
    expect(container.querySelector('.ch--bad')).toBeNull();
    expect(statValue(container, '错误')).toBe('1');

    // 5) 粘贴被拦截并提示
    act(() => {
      const event = new Event('paste', { bubbles: true, cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
    });
    expect(container.querySelector('.toast')?.textContent).toContain('已忽略粘贴内容');
    expect(statValue(container, '粘贴拦截')).toBe('1');

    // 6) 重新开始
    fireEvent.click(screen.getByText('重新开始'));
    expect(statValue(container, '错误')).toBe('0');
    characters = container.querySelectorAll('.line--active .ch');
    expect(characters[0]?.className).toContain('ch--current');
    expect(activeLineText(container)).toBe('Typing Basics');
  });

  it('自动列出 datasets 语料，点选后直接进入双语练习', async () => {
    const { container } = render(<App />);
    const items = container.querySelectorAll('.library__item');
    expect(items.length).toBeGreaterThanOrEqual(35);
    expect(container.textContent).toContain('datasets/');

    fireEvent.click(items[0] as Element);

    await waitFor(() => expect(container.querySelector('.line--active')).not.toBeNull());
    expect(container.querySelectorAll('.line--translation').length).toBeGreaterThan(0);
    expect(container.querySelector('.practice__file-name')?.textContent).toContain('.md');
  });

  it('拒绝不符合规范的文件并展示错误定位', async () => {
    const { container } = render(<App />);
    const input = container.querySelector('input[type="file"]');
    expect(input).not.toBeNull();
    if (input === null) return;

    const file = new File(['He said \u201chi\u201d there.'], 'bad.txt', { type: 'text/plain' });
    fireEvent.change(input, { target: { files: [file] } });

    expect(await screen.findByText(/导入失败/)).toBeTruthy();
    expect(container.textContent).toContain('E008');
    expect(container.textContent).toContain('第 1 行第 9 列');
    expect(container.textContent).toContain('建议：请替换为');
    // 仍然停留在导入页
    expect(screen.getByText('载入示例文档')).toBeTruthy();
  });
});
