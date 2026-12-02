// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import App from '../src/App';

afterEach(cleanup);

function isPaused(container: HTMLElement): boolean {
  return (container.querySelector('.viewport')?.className ?? '').includes('viewport--paused');
}

async function enterPractice(container: HTMLElement): Promise<void> {
  const items = container.querySelectorAll('.library__item');
  fireEvent.click(items[0] as Element);
  await waitFor(() => expect(container.querySelector('.viewport')).not.toBeNull());
}

describe('点击区域控制计时', () => {
  it('点击打字区外暂停，点回打字区后由第一次按键恢复', async () => {
    const { container } = render(<App />);
    await enterPractice(container);

    fireEvent.keyDown(window, { key: 'M' });
    expect(isPaused(container)).toBe(false);

    fireEvent.pointerDown(document.body);
    expect(isPaused(container)).toBe(true);
    // 单纯点回打字区不恢复计时
    fireEvent.pointerDown(container.querySelector('.viewport') as Element);
    expect(isPaused(container)).toBe(true);

    fireEvent.keyDown(window, { key: 'e' });
    expect(isPaused(container)).toBe(false);
  });

  it('窗口失焦后不自动恢复，仍需点击打字区并输入', async () => {
    const { container } = render(<App />);
    await enterPractice(container);

    fireEvent.keyDown(window, { key: 'M' });
    fireEvent.blur(window);
    expect(isPaused(container)).toBe(true);

    fireEvent.keyDown(window, { key: 'e' });
    expect(isPaused(container)).toBe(true);

    fireEvent.pointerDown(container.querySelector('.viewport') as Element);
    fireEvent.keyDown(window, { key: 'e' });
    expect(isPaused(container)).toBe(false);
  });
});
