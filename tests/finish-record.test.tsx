// @vitest-environment jsdom
import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { importFromText } from '../src/domain/import/importFile';
import { DEFAULT_INPUT_RULES, applyInputRules } from '../src/domain/typing/inputRules';
import { PracticeView } from '../src/ui/components/PracticeView';

afterEach(cleanup);

describe('练习完成记录', () => {
  it('打完最后字符只上报一次统计', () => {
    const text = Array(3).fill('The quick brown fox jumps over the lazy dog.').join(' ');
    const outcome = importFromText('finish.md', text);
    expect(outcome.ok).toBe(true);
    if (!outcome.ok) return;

    const { doc } = outcome.value;
    // 默认规则自动跳过标点：完成时统计的是「实际输入」的字符数
    const sessionChars = applyInputRules(doc.text, doc.typable, DEFAULT_INPUT_RULES).filter(Boolean).length;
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
      typedChars: sessionChars,
      mistakes: 0,
    });
  });
});
