// 设置页（壳标准件，D9 maru 式重构）：
// 左栏 = 分类导航 + 搜索（分类来自 shared SHELL_SECTIONS + 业务注入 settingsSections）；
// 右栏 = 分类标题 + blurb + Section 卡片（内容见 categories.tsx，占位字段本地状态不发 IPC）。
// 业务分区仍渲染占位卡——控件由业务在自己的渲染代码里实现，壳不越界。
// 菜单「关于」经 app:navigate { route: '#/settings', category } 在页内定位分类
// （页面 keep-alive 常驻，分类切换靠事件驱动而非挂载时机）。

import { AppWindow, Code2, Database, Info, Palette, Settings2, SquareTerminal } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { isNavigateRequest } from '../../../shared/events.ts';
import { SHELL_SECTIONS, type AppSettings, type SettingsPatch } from '../../../shared/settings.ts';
import { useSettingsStore } from './store.ts';
import {
  AboutCategory,
  AppearanceCategory,
  ApplicationCategory,
  DataCategory,
  EditorCategory,
  TerminalCategory,
} from './categories.tsx';
import { sectionsMatching } from './settingsCatalog.ts';

const SHELL_SECTION_IDS: ReadonlySet<string> = new Set(SHELL_SECTIONS.map(section => section.id));

const SECTION_ICONS: Record<string, LucideIcon> = {
  appearance: Palette,
  editor: Code2,
  terminal: SquareTerminal,
  application: AppWindow,
  data: Database,
  about: Info,
};

const SECTION_BLURBS: Record<string, string> = {
  appearance: '主题与界面外观',
  editor: '编辑器字体与字号',
  terminal: '内置终端字体与默认 shell',
  application: '窗口关闭、新标签与快捷键等应用行为',
  data: '启动恢复、数据位置与重置',
  about: '版本与运行时信息',
};

function CategoryContent({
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
      return <AppearanceCategory settings={settings} update={update} />;
    case 'editor':
      return <EditorCategory />;
    case 'terminal':
      return <TerminalCategory settings={settings} update={update} />;
    case 'application':
      return <ApplicationCategory settings={settings} update={update} />;
    case 'data':
      return <DataCategory settings={settings} update={update} />;
    case 'about':
      return <AboutCategory />;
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

  // 查询把当前选中项过滤掉了 → 落到第一个可见分类
  useEffect(() => {
    if (visibleSections.length > 0 && !visibleSections.some(section => section.id === selected)) {
      setSelected(visibleSections[0].id);
    }
  }, [visibleSections, selected]);

  // 菜单「关于」→ app:navigate(category)：页内切分类（未知分类/非设置路由忽略）
  useEffect(() => {
    return window.shellbench.on('app:navigate', payload => {
      if (!isNavigateRequest(payload)) return;
      if (payload.route !== '#/settings' || !payload.category) return;
      const target = payload.category;
      setSelected(current =>
        sections.some(section => section.id === target) ? target : current,
      );
    });
  }, [sections]);

  if (!settings) {
    return <div className="p-6 text-sm text-slate-400">设置加载中…</div>;
  }

  const selectedSection = visibleSections.find(section => section.id === selected);

  return (
    <div className="flex h-full min-h-0">
      {/* 侧栏：标题 + 搜索 + 分类导航 */}
      <aside className="flex w-52 shrink-0 flex-col border-r border-slate-200/80 bg-white/60 dark:border-white/10 dark:bg-graphite-800/60">
        <div className="flex h-11 shrink-0 items-center border-b border-slate-200/80 px-4 dark:border-white/10">
          <h1 className="text-sm font-medium text-graphite dark:text-slate-100">设置</h1>
        </div>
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
        <nav aria-label="设置分类" className="flex-1 overflow-y-auto px-2 pb-3">
          {visibleSections.map(section => {
            const Icon = SECTION_ICONS[section.id] ?? Settings2;
            const active = section.id === selected;
            return (
              <button
                key={section.id}
                type="button"
                aria-current={active ? 'page' : undefined}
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

      {/* 主面板：分类标题 + blurb + 卡片内容 */}
      <div className="min-w-0 flex-1 overflow-y-auto p-6">
        <header className="mb-4 max-w-xl">
          <h2 className="text-base font-semibold tracking-tight text-graphite dark:text-slate-100">
            {selectedSection?.label ?? '设置'}
          </h2>
          <p className="mt-1 text-xs text-slate-400 dark:text-slate-500">
            {selectedSection
              ? (SECTION_BLURBS[selectedSection.id] ??
                '由业务提供控件（壳只负责导航与存储）')
              : ''}
          </p>
        </header>

        {selectedSection && SHELL_SECTION_IDS.has(selectedSection.id) ? (
          <CategoryContent
            sectionId={selectedSection.id}
            settings={settings}
            update={patch => void update(patch)}
          />
        ) : selectedSection ? (
          <div className="max-w-xl rounded-xl border border-slate-200/80 bg-white px-4 py-6 text-center text-sm text-slate-400 dark:border-white/10 dark:bg-graphite-800">
            分区「{selectedSection.label}」由业务提供控件（壳只负责导航与存储）
          </div>
        ) : null}
      </div>
    </div>
  );
}
