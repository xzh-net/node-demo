// 左侧竖栏（方案 A 机制化模仿 marudesk InstrumentRail）：
// 60px 宽、18px 图标 + 11px 标签竖排、激活 = 淡底 + 主题色 + 左缘 2×20px 竖条；
// 宽度取共享常量 RAIL_WIDTH（与主进程视图让位、标题栏 logo 槽三处同源）。
// 点击语义与 TabBar.handleActivate 一致：置 hash + 按 route 激活 feature 标签；
// 占位项（无 route）点击 no-op。整栏 no-drag（紧邻拖拽区，显式豁免）。

import { RAIL_WIDTH } from '../../../shared/settings.ts';
import { useShellStore } from './store.ts';
import { RAIL_ITEMS, RAIL_SETTINGS_ITEM, type RailItem } from './rail-items.ts';

const ITEM_BASE =
  'group relative flex w-full flex-col items-center gap-1 rounded-lg py-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40';
const ITEM_IDLE =
  'text-slate-500 hover:bg-slate-100 hover:text-graphite dark:text-slate-400 dark:hover:bg-white/10 dark:hover:text-slate-200';
const ITEM_ACTIVE =
  'bg-signal-50 text-signal-700 hover:bg-signal-50 hover:text-signal-700 dark:bg-signal-400/15 dark:text-signal-400 dark:hover:bg-signal-400/15 dark:hover:text-signal-400';

export function Rail({ route }: { route: string }) {
  const tabs = useShellStore(state => state.tabs);
  const activateTab = useShellStore(state => state.activateTab);

  const activate = (item: RailItem): void => {
    if (!item.route) return; // 占位项：待业务接入（rail-items.ts）
    // 与 TabBar.handleActivate 同语义：hash 相同不会触发 hashchange，激活必须显式调用
    if (window.location.hash !== item.route) window.location.hash = item.route;
    const target = tabs.find(tab => tab.kind === 'feature' && tab.route === item.route);
    if (target) void activateTab(target.id);
  };

  const renderItem = (item: RailItem) => {
    const active = item.route !== undefined && route === item.route;
    const Icon = item.icon;
    return (
      <button
        key={item.id}
        type="button"
        aria-label={item.label}
        aria-pressed={active}
        title={item.route ? item.label : `${item.label}（占位，待业务接入）`}
        className={`${ITEM_BASE} ${active ? ITEM_ACTIVE : ITEM_IDLE}`}
        onClick={() => activate(item)}
      >
        {active && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1/2 h-5 w-0.5 -translate-y-1/2 rounded-full bg-signal-500"
          />
        )}
        <Icon size={18} strokeWidth={1.8} aria-hidden="true" />
        <span className="text-[11px] font-medium leading-none">{item.label}</span>
      </button>
    );
  };

  return (
    <nav
      aria-label="竖栏导航"
      data-testid="rail"
      className="no-drag flex shrink-0 flex-col gap-1 border-r border-slate-200 bg-white px-1.5 py-2 dark:border-white/10 dark:bg-graphite-800"
      style={{ width: RAIL_WIDTH }}
    >
      {RAIL_ITEMS.map(renderItem)}
      <div className="mt-auto pt-1">{renderItem(RAIL_SETTINGS_ITEM)}</div>
    </nav>
  );
}
