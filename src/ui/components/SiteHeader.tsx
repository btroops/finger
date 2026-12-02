import type { JSX } from 'react';
import { SettingsPanel } from './SettingsPanel';

/** 站点顶栏：左侧品牌，右侧设置。导入页与练习页共用同一套视觉基线。 */
export function SiteHeader(): JSX.Element {
  return (
    <header className="topbar">
      <div className="topbar__inner">
        <div className="brand">
          <span className="brand__mark" aria-hidden="true">
            F
          </span>
          <span className="brand__text">
            <span className="brand__name">Finger</span>
            <span className="brand__sub">英文打字练习</span>
          </span>
        </div>

        <div className="topbar__actions">
          <span className="topbar__note">纯前端 · 文件不出浏览器</span>
          <SettingsPanel />
        </div>
      </div>
    </header>
  );
}
