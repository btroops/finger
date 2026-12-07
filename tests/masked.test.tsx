// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../src/App';
import { setInputRules, setMaskEnglish } from '../src/ui/preferences';

beforeEach(() => {
  window.localStorage.clear();
  setInputRules({ ignoreCase: true, skipSymbols: true });
  setMaskEnglish(false);
});

afterEach(cleanup);

async function enterBilingual(container: HTMLElement): Promise<void> {
  const items = container.querySelectorAll('.library__item');
  expect(items.length).toBeGreaterThan(0);
  fireEvent.click(items[0] as Element);
  await waitFor(() => expect(container.querySelector('.viewport')).not.toBeNull());
}

describe('双语遮挡输入', () => {
  it('只有双语文档才出现「遮挡英文」入口', async () => {
    render(<App />);
    fireEvent.click(screen.getByText('载入示例文档'));
    expect(screen.queryByRole('button', { name: '遮挡英文' })).toBeNull();

    cleanup();
    const second = render(<App />);
    await enterBilingual(second.container);
    expect(screen.getByRole('button', { name: '遮挡英文' })).not.toBeNull();
    expect(second.container.querySelector('.viewport--masked')).toBeNull();
  });

  it('开启遮挡：英文变模糊剪影、译文保持可读，打完的字符即时显示', async () => {
    const { container } = render(<App />);
    await enterBilingual(container);

    const maskButton = screen.getByRole('button', { name: '遮挡英文' });
    fireEvent.click(maskButton);
    expect(maskButton.getAttribute('aria-pressed')).toBe('true');
    expect(container.querySelector('.viewport--masked')).not.toBeNull();
    expect(container.querySelector('.toast')?.textContent).toContain('已遮挡英文');

    // 未到的英文行整行遮挡，中文译文行不受影响
    expect(container.querySelectorAll('.line--masked').length).toBeGreaterThan(0);
    const translations = Array.from(container.querySelectorAll('.line--translation'));
    expect(translations.length).toBeGreaterThan(0);
    expect(translations[0]?.textContent ?? '').toMatch(/[\u4e00-\u9fff]/);

    // 当前行里未打的字符逐个遮挡，光标仍然停在第一个位置
    const active = container.querySelector('.line--active');
    expect(active).not.toBeNull();
    const firstChar = active?.querySelector('.ch--current');
    expect(firstChar?.className).toContain('ch--masked');

    // 打出第一个字符后，它立即变成可见的绿色，后面的仍然遮挡
    const firstLetter = (active?.textContent ?? '').trim().charAt(0);
    fireEvent.keyDown(window, { key: firstLetter });
    const current = container.querySelector('.line--active .ch--current');
    expect(current?.className).toContain('ch--masked');
    expect(container.querySelectorAll('.line--active .ch--ok').length).toBe(1);
  });

  it('按住「查看原文」临时显示，松开恢复遮挡', async () => {
    const { container } = render(<App />);
    await enterBilingual(container);
    fireEvent.click(screen.getByRole('button', { name: '遮挡英文' }));

    expect(container.querySelectorAll('.ch--masked').length).toBeGreaterThan(0);
    const peek = screen.getByRole('button', { name: '查看原文' });

    fireEvent.pointerDown(peek);
    expect(container.querySelectorAll('.ch--masked').length).toBe(0);
    expect(container.querySelectorAll('.line--masked').length).toBe(0);
    expect(screen.getByRole('button', { name: '松开恢复' })).not.toBeNull();

    fireEvent.pointerUp(peek);
    expect(screen.getByRole('button', { name: '查看原文' })).not.toBeNull();
    expect(container.querySelectorAll('.ch--masked').length).toBeGreaterThan(0);
    expect(container.querySelectorAll('.line--masked').length).toBeGreaterThan(0);
  });

  it('再次点击「遮挡英文」恢复原文，并把选择写进本地偏好', async () => {
    const { container } = render(<App />);
    await enterBilingual(container);

    const maskButton = screen.getByRole('button', { name: '遮挡英文' });
    fireEvent.click(maskButton);
    expect(window.localStorage.getItem('finger.maskEnglish')).toBe('1');
    expect(screen.getByRole('button', { name: '查看原文' })).not.toBeNull();

    fireEvent.click(maskButton);
    expect(maskButton.getAttribute('aria-pressed')).toBe('false');
    expect(container.querySelector('.viewport--masked')).toBeNull();
    expect(container.querySelectorAll('.ch--masked').length).toBe(0);
    expect(screen.queryByRole('button', { name: '查看原文' })).toBeNull();
    expect(window.localStorage.getItem('finger.maskEnglish')).toBe('0');
    expect(container.querySelector('.toast')?.textContent).toContain('已恢复显示英文原文');
  });

  it('遮挡状态下续打位置之前的字符保持可见', async () => {
    const { container } = render(<App />);
    await enterBilingual(container);

    const active = container.querySelector('.line--active');
    const letters = (active?.textContent ?? '').trim();
    for (const key of letters.slice(0, 3)) {
      fireEvent.keyDown(window, { key });
    }
    fireEvent.click(screen.getByRole('button', { name: '遮挡英文' }));

    expect(container.querySelectorAll('.line--active .ch--ok').length).toBe(3);
    expect(container.querySelectorAll('.line--active .ch--masked').length).toBeGreaterThan(0);
  });
});
