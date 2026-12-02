// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { importFromText } from '../src/domain/import/importFile';
import { PracticeView } from '../src/ui/components/PracticeView';

afterEach(cleanup);

describe('练习完成记录', () => {
  it('打完最后字符只上报一次统计', () => {
    const text = Array(3).fill('The quick brown fox jumps over the lazy dog.').join(' ');
    const outcome = importFromText('finish.md', text);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const { doc } = outcome.value;
    const onFinish = vi.fn();
    render(
      <PracticeView
        doc={doc}
        fileName="finish.md"
        warnings={[]}
        onExit={() => undefined}
        onFinish={onFinish}
      />,
    );

    for (let index = 0; index < doc.text.length; index += 1) {
      if (!doc.typable[index]) continue;
      fireEvent.keyDown(window, { key: doc.text[index] ?? '' });
    }

    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onFinish.mock.calls[0]?.[0]).toMatchObject({
      fileName: 'finish.md',
      typedChars: doc.stats.chars,
      mistakes: 0,
    });
  });
});
