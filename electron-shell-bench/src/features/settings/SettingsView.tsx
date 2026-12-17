// 设置页（壳标准件，决议 5A/6B）：
// 分类导航 + 手写控件 + 可搜索 catalog；业务分区（settingsSections 注入）在此
// 只渲染占位卡——控件由业务在自己的渲染代码里实现，壳不越界。
// 视觉：侧栏分区带 lucide 图标；激活项 = 白面 + 信号青左侧指示条。

import { AppWindow, Globe, Keyboard, Palette, RefreshCw, Settings2, type LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { SHELL_SECTIONS, type AppSettings, type SettingsPatch } from '../../../shared/settings.ts';
import { useSettingsStore } from './store.ts';
import {
  BoolControl,
  EnumControl,
  NumberControl,
  ShortcutControl,
  TextControl,
} from './controls.tsx';
import { sectionsMatching } from './settingsCatalog.ts';

const SHELL_SECTION_IDS: ReadonlySet<string> = new Set(SHELL_SECTIONS.map(section => section.id));

const SECTION_ICONS: Record<string, LucideIcon> = {
  appearance: Palette,
  window: AppWindow,
  update: RefreshCw,
  browser: Globe,
  shortcuts: Keyboard,
};

function ShellSectionControls({
  sectionId,
  settings,
  update,
}: {
  sectionId: string;
  settings: AppSettings;
  update(patch: SettingsPatch): void;
}) {
  switch (sectionId) {
    case 'appearance':
      return (
        <EnumControl
          label="主题"
          hint="切换界面明暗外观"
          value={settings.appearance.theme}
          options={[
            { value: 'light', label: '浅色' },
            { value: 'dark', label: '深色' },
            { value: 'system', label: '跟随系统' },
          ]}
          onChange={theme => void update({ appearance: { theme } })}
        />
      );
    case 'window':
      return (
        <EnumControl
          label="关闭行为"
          hint="点关闭按钮时：直接退出，或隐藏到托盘常驻"
          value={settings.window.closeBehavior}
          options={[
            { value: 'exit', label: '退出' },
            { value: 'tray', label: '隐藏到托盘' },
          ]}
          onChange={closeBehavior => void update({ window: { closeBehavior } })}
        />
      );
    case 'update':
      return (
        <BoolControl
          label="启动时自动检查更新"
          hint="需配置更新源后生效；未配置时更新器保持禁用"
          checked={settings.update.autoCheck}
          onChange={autoCheck => void update({ update: { autoCheck } })}
        />
      );
    case 'browser':
      return (
        <>
          <TextControl
            label="新标签页地址"
            hint="点击 + 或在地址栏回车（空输入）时打开的地址，仅支持 http/https"
            value={settings.browser.homepage}
            onCommit={homepage => void update({ browser: { homepage } })}
          />
          <NumberControl
            label="标签数量上限"
            hint="同时可打开的 web 标签数（1–30），超出时新建会被拒绝"
            value={settings.browser.maxTabs}
            min={1}
            max={30}
            onCommit={maxTabs => void update({ browser: { maxTabs } })}
          />
        </>
      );
    case 'shortcuts':
      return (
        <ShortcutControl
          label="新建标签页"
          hint="点击后按下组合键录制；Esc 取消"
          value={settings.shortcuts.newTab}
          onCommit={newTab => void update({ shortcuts: { newTab } })}
        />
      );
    default:
      return null;
  }
}

export function SettingsView() {
  const settings = useSettingsStore(state => state.settings);
  const sections = useSettingsStore(state => state.sections);
  const update = useSettingsStore(state => state.update);

  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<string>(SHELL_SECTIONS[0].id);

  const matched = sectionsMatching(query);
  const visibleSections = matched
    ? sections.filter(section => matched.has(section.id))
    : sections;

  // 查询把当前选中项过滤掉了 → 落到第一个可见分区
  useEffect(() => {
    if (visibleSections.length > 0 && !visibleSections.some(section => section.id === selected)) {
      setSelected(visibleSections[0].id);
    }
  }, [visibleSections, selected]);

  if (!settings) {
    return <div className="p-6 text-sm text-slate-400">设置加载中…</div>;
  }

  const selectedSection = visibleSections.find(section => section.id === selected);

  return (
    <div className="flex h-full min-h-0">
      {/* 侧栏：分区导航 + 搜索 */}
      <aside className="flex w-52 shrink-0 flex-col border-r border-slate-200/80 bg-white/60 dark:border-white/10 dark:bg-graphite-800/60">
        <div className="p-3">
          <input
            type="search"
            aria-label="搜索设置"
            placeholder="搜索设置…"
            className="h-8 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs text-graphite outline-none transition-all placeholder:text-slate-400 focus:border-signal-500 focus:ring-2 focus:ring-signal-500/15 dark:border-white/10 dark:bg-graphite-900 dark:text-slate-200"
            value={query}
            onChange={event => setQuery(event.target.value)}
          />
        </div>
        <nav className="flex-1 overflow-y-auto px-2 pb-3">
          {visibleSections.map(section => {
            const Icon = SECTION_ICONS[section.id] ?? Settings2;
            const active = section.id === selected;
            return (
              <button
                key={section.id}
                type="button"
                className={`mb-0.5 flex w-full items-center gap-2 rounded-md border-l-2 px-3 py-2 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40 ${
                  active
                    ? 'border-signal-500 bg-white font-medium text-graphite shadow-card dark:bg-graphite-800 dark:text-slate-100 dark:shadow-card-dark'
                    : 'border-transparent text-slate-600 hover:bg-white/80 hover:text-graphite dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-slate-200'
                }`}
                onClick={() => setSelected(section.id)}
              >
                <Icon size={15} strokeWidth={2} className="shrink-0" aria-hidden="true" />
                {section.label}
              </button>
            );
          })}
          {visibleSections.length === 0 && (
            <p className="px-3 py-4 text-xs text-slate-400">没有匹配的设置项</p>
          )}
        </nav>
      </aside>

      {/* 主面板 */}
      <div className="min-w-0 flex-1 overflow-y-auto p-6">
        <h1 className="mb-1 text-base font-semibold tracking-tight text-graphite dark:text-slate-100">
          {selectedSection?.label ?? '设置'}
        </h1>
        <p className="mb-4 text-xs text-slate-400 dark:text-slate-500">
          修改即时生效并落盘到 userData/shellbench-settings.json
        </p>

        <div className="max-w-xl rounded-xl border border-slate-200/80 bg-white px-4 shadow-card dark:border-white/10 dark:bg-graphite-800 dark:shadow-card-dark">
          {selectedSection && SHELL_SECTION_IDS.has(selectedSection.id) ? (
            <ShellSectionControls
              sectionId={selectedSection.id}
              settings={settings}
              update={patch => void update(patch)}
            />
          ) : selectedSection ? (
            <div className="py-6 text-center text-sm text-slate-400">
              分区「{selectedSection.label}」由业务提供控件（壳只负责导航与存储）
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
