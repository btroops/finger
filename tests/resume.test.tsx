// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import App from '../src/App';
import { libraryEntries } from '../src/data/library';
import { libraryDocKey, saveProgress } from '../src/data/progress';

beforeEach(() => {
  window.localStorage.clear();
});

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

function totalChars(root: HTMLElement): string {
  return statValue(root, '已输入').split(' / ')[1] ?? '';
}

function activeLineText(root: HTMLElement): string {
  return (root.querySelector('.line--active')?.textContent ?? '').replace(/\u00a0/g, ' ');
}

function typeKeys(keys: string): void {
  for (const key of keys) fireEvent.keyDown(window, { key });
}

async function enterLibraryDoc(container: HTMLElement, index: number): Promise<void> {
  fireEvent.click(container.querySelectorAll('.library__item')[index] as Element);
  await waitFor(() => expect(container.querySelector('.viewport')).not.toBeNull());
}

describe('练习进度：续打与起点选择', () => {
  it('中途退出后再次进入，会从上次的位置接着打', async () => {
    const { container } = render(<App />);

    fireEvent.click(screen.getByText('载入示例文档'));
    expect(activeLineText(container)).toBe('Typing Basics');
    const total = totalChars(container);

    typeKeys('Typ');
    expect(statValue(container, '已输入')).toBe(`3 / ${total}`);

    fireEvent.click(screen.getByText('切换文档'));
    expect(container.querySelector('.library__list')).not.toBeNull();

    fireEvent.click(screen.getByText('载入示例文档'));
    await waitFor(() => expect(container.querySelector('.toast')?.textContent).toContain('已继续上次进度'));
    expect(statValue(container, '已输入')).toBe(`3 / ${total}`);

    const characters = container.querySelectorAll('.line--active .ch');
    expect(characters[0]?.className).toContain('ch--ok');
    expect(characters[1]?.className).toContain('ch--ok');
    expect(characters[2]?.className).toContain('ch--ok');
    expect(characters[3]?.className).toContain('ch--current');
  });

  it('「重新开始」回到开头并清除这篇的进度', () => {
    const { container } = render(<App />);

    fireEvent.click(screen.getByText('载入示例文档'));
    const total = totalChars(container);
    typeKeys('Typ');
    fireEvent.click(screen.getByText('切换文档'));
    fireEvent.click(screen.getByText('载入示例文档'));
    expect(statValue(container, '已输入')).toBe(`3 / ${total}`);

    fireEvent.click(screen.getByText('重新开始'));
    expect(statValue(container, '已输入')).toBe(`0 / ${total}`);

    fireEvent.click(screen.getByText('切换文档'));
    fireEvent.click(screen.getByText('载入示例文档'));
    expect(statValue(container, '已输入')).toBe(`0 / ${total}`);
    expect(container.textContent).not.toContain('已继续上次进度');
  });

  it('可以在起点弹窗里从任意段落开始，并从那里续打', async () => {
    const { container } = render(<App />);
    await enterLibraryDoc(container, 2);

    const firstLine = activeLineText(container);
    fireEvent.click(screen.getByRole('button', { name: '选择起点' }));

    const dialog = await screen.findByRole('dialog', { name: '选择起始位置' });
    const rows = dialog.querySelectorAll('.picker__item');
    expect(rows.length).toBeGreaterThan(5);

    const preview = rows[4]?.querySelector('.picker__text')?.textContent ?? '';
    fireEvent.click(rows[4] as Element);
    expect(screen.queryByRole('dialog', { name: '选择起始位置' })).toBeNull();

    const line = activeLineText(container);
    expect(line).not.toBe(firstLine);
    expect(preview.startsWith(line.slice(0, 20))).toBe(true);
    expect(statValue(container, '已输入').startsWith('0 / ')).toBe(false);

    const reached = statValue(container, '已输入');
    typeKeys(line[0] ?? '');

    fireEvent.click(screen.getByText('切换文档'));
    const badge = container.querySelectorAll('.library__item')[2]?.querySelector('.tag--progress');
    expect(badge?.textContent).toMatch(/^续 \d+%$/);

    await enterLibraryDoc(container, 2);
    await waitFor(() => expect(container.querySelector('.toast')?.textContent).toContain('已继续上次进度'));
    expect(statValue(container, '已输入')).toBe(reached.replace(/^(\d+)/, (value) => String(Number(value) + 1)));
  });

  it('读完的文档在语料库里标成「已完成」，再进入从头开始', async () => {
    const entry = libraryEntries[0];
    expect(entry).not.toBeUndefined();
    if (entry === undefined) return;

    saveProgress('guest', libraryDocKey(entry.id), {
      fileName: entry.name,
      pos: 120,
      totalChars: 120,
      percent: 1,
      paragraph: 3,
      mistakes: 2,
      backspaces: 1,
      elapsedMs: 90_000,
      correctChars: 120,
      completed: true,
    });

    const { container } = render(<App />);
    const badge = container.querySelectorAll('.library__item')[0]?.querySelector('.tag--progress');
    expect(badge?.textContent).toBe('已完成');

    await enterLibraryDoc(container, 0);
    expect(statValue(container, '已输入').startsWith('0 / ')).toBe(true);
    expect(container.textContent).not.toContain('已继续上次进度');
  });
});
