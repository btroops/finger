import { useEffect, useState, type JSX } from 'react';
import { setInputRules, usePreferences } from '../preferences';

export type Theme = 'dark' | 'light';

export const FONT_SIZES = [14, 16, 18, 20, 22] as const;
type FontSize = (typeof FONT_SIZES)[number];

const THEME_KEY = 'finger.theme';
const FONT_SIZE_KEY = 'finger.viewportFontSize';

function readTheme(): Theme {
  try {
    return window.localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
  } catch {
    return 'dark';
  }
}

function readFontSize(): FontSize {
  try {
    const stored = Number(window.localStorage.getItem(FONT_SIZE_KEY));
    return FONT_SIZES.find((size) => size === stored) ?? 18;
  } catch {
    return 18;
  }
}

function store(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 隐私模式下 localStorage 可能不可用，设置仍可在当前页面生效。
  }
}

/** 固定在右上角的设置入口：主题、字号与输入判定，选择写入 localStorage。 */
export function SettingsPanel(): JSX.Element {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<Theme>(readTheme);
  const [fontSize, setFontSize] = useState<FontSize>(readFontSize);
  const { inputRules } = usePreferences();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    store(THEME_KEY, theme);
  }, [theme]);

  useEffect(() => {
    document.documentElement.style.setProperty('--viewport-font-size', `${fontSize}px`);
    store(FONT_SIZE_KEY, String(fontSize));
  }, [fontSize]);

  const sizeIndex = FONT_SIZES.indexOf(fontSize);
  const optionClass = (active: boolean): string =>
    `settings__option${active ? ' settings__option--active' : ''}`;

  return (
    <div className="settings">
      <button
        type="button"
        className="settings__toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <svg className="settings__icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
          <path
            d="M8 10.2a2.2 2.2 0 1 0 0-4.4 2.2 2.2 0 0 0 0 4.4Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
          />
          <path
            d="M8 1.6v1.5M8 12.9v1.5M14.4 8h-1.5M3.1 8H1.6M12.5 3.5l-1.1 1.1M4.6 11.4l-1.1 1.1M12.5 12.5l-1.1-1.1M4.6 4.6 3.5 3.5"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
        设置
      </button>

      {open && (
        <div className="settings__panel" role="dialog" aria-label="设置">
          <div className="settings__row">
            <span className="settings__label">主题</span>
            <div className="settings__options">
              <button
                type="button"
                className={optionClass(theme === 'dark')}
                aria-pressed={theme === 'dark'}
                onClick={() => setTheme('dark')}
              >
                深色
              </button>
              <button
                type="button"
                className={optionClass(theme === 'light')}
                aria-pressed={theme === 'light'}
                onClick={() => setTheme('light')}
              >
                浅色
              </button>
            </div>
          </div>

          <div className="settings__row">
            <span className="settings__label">打字区字号</span>
            <div className="settings__size">
              <div className="settings__options">
                <button
                  type="button"
                  className="settings__option"
                  aria-label="减小字号"
                  disabled={sizeIndex <= 0}
                  onClick={() => setFontSize(FONT_SIZES[sizeIndex - 1] ?? fontSize)}
                >
                  A−
                </button>
                <button
                  type="button"
                  className="settings__option"
                  aria-label="增大字号"
                  disabled={sizeIndex >= FONT_SIZES.length - 1}
                  onClick={() => setFontSize(FONT_SIZES[sizeIndex + 1] ?? fontSize)}
                >
                  A＋
                </button>
              </div>
              <span className="settings__size-value">{fontSize}px</span>
            </div>
          </div>

          <div className="settings__row">
            <span className="settings__label">输入判定</span>
            <div className="settings__options">
              <button
                type="button"
                className={optionClass(inputRules.ignoreCase)}
                aria-pressed={inputRules.ignoreCase}
                onClick={() => setInputRules({ ignoreCase: !inputRules.ignoreCase })}
              >
                忽略大小写
              </button>
              <button
                type="button"
                className={optionClass(inputRules.skipSymbols)}
                aria-pressed={inputRules.skipSymbols}
                onClick={() => setInputRules({ skipSymbols: !inputRules.skipSymbols })}
              >
                自动跳过标点
              </button>
            </div>
            <p className="settings__hint">
              开启后可直接打小写，标点符号由系统跳过；关闭则恢复逐字符严格比对。
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
