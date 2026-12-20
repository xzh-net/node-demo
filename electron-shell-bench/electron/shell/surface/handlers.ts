// 标签与导航域的 IPC 注册（壳内置；业务不覆盖这些通道）。
// 流程约定：任何注册表变更后都调用 host.sync(snapshot) 让视图跟随，
// 视图事件再回灌 registry.update → 推送 → 渲染端镜像（§5.6 单向数据流）。

import type { AppSettings } from '../../../shared/settings.ts';
import type { TabRegistry } from './tab-registry.ts';
import type { TabHost } from './tab-host.ts';
import { normalizeAddress } from './browser-nav.ts';
import { defineHandler } from '../ipc/define-handler.ts';
import { nonEmptyStr, obj } from '../ipc/validate.ts';

export interface SurfaceDeps {
  registry: TabRegistry;
  /** host 在主窗口创建后才存在（IPC 只可能来自已加载的渲染端，天然晚于窗口） */
  getHost(): TabHost | null;
  getSettings(): AppSettings;
  /** 激活页变化（切换/新建/关闭回落）后的钩子——调试工具跟随接力用 */
  onActivated?(): void;
}

export function registerSurfaceHandlers(deps: SurfaceDeps): void {
  const { registry } = deps;

  const syncHost = (): void => {
    deps.getHost()?.sync(registry.snapshot());
  };

  defineHandler('tabs:get', () => registry.snapshot());

  defineHandler('tabs:open', ([request]) => {
    const payload = obj(request ?? {}, '打开标签参数');

    // D10：按路由确保 feature 标签（设置标签关闭后的重开路径；未知路由抛错）
    const featureRoute =
      payload.featureRoute !== undefined
        ? nonEmptyStr(payload.featureRoute, '功能路由')
        : undefined;
    if (featureRoute !== undefined) {
      const featureTab = registry.ensureFeature(featureRoute);
      if (!featureTab) throw new Error('标签路由不存在');
      registry.activate(featureTab.id);
      syncHost();
      deps.onActivated?.();
      return featureTab;
    }

    const rawUrl = payload.url !== undefined ? nonEmptyStr(payload.url, '标签地址') : undefined;
    const url = normalizeAddress(rawUrl ?? deps.getSettings().browser.homepage);
    if (!url) throw new Error('标签地址无效');

    const tab = registry.create(url);
    deps.getHost()?.ensureView(tab);
    registry.activate(tab.id);
    syncHost();
    deps.onActivated?.();
    return tab;
  });

  defineHandler('tabs:close', ([request]) => {
    const payload = obj(request ?? {}, '关闭标签参数');
    const tabId = nonEmptyStr(payload.tabId, '标签编号');
    if (!registry.close(tabId)) {
      // feature 标签不可关；不存在的 id 也走这里（不泄露额外信息）
      if (!registry.get(tabId)) throw new Error('标签不存在');
      return { ok: true } as const; // feature 标签：忽略而非报错
    }
    // 先接力、后销毁：follow 必须在旧目标仍可询时采样意图（销毁后 getState
    // 返回 open:false 会早退丢接力——评审发现的顺序缺陷）；relay 内部会等
    // 旧面板异步关闭落定，与随后的 destroy 无竞态（isDestroyed 分支兜底）。
    deps.onActivated?.();
    deps.getHost()?.destroy(tabId);
    syncHost();
    return { ok: true } as const;
  });

  defineHandler('tabs:activate', ([request]) => {
    const payload = obj(request ?? {}, '切换标签参数');
    const tabId = nonEmptyStr(payload.tabId, '标签编号');
    if (!registry.activate(tabId)) throw new Error('标签不存在');
    syncHost();
    deps.onActivated?.();
    return { ok: true } as const;
  });

  defineHandler('browser:navigate', ([request]) => {
    const payload = obj(request ?? {}, '导航参数');
    const url = normalizeAddress(nonEmptyStr(payload.url, '地址'));
    if (!url) throw new Error('地址无效（仅支持 http/https）');

    const active = registry.active();
    if (active && active.kind === 'web') {
      const view = deps.getHost()?.getActiveView(active.id);
      if (view) {
        registry.update(active.id, { url, loading: true });
        void view.webContents.loadURL(url);
        return { ok: true as const, tabId: active.id };
      }
    }

    // 在 feature 页输入地址 = 开新标签（浏览器惯例）
    const tab = registry.create(url);
    deps.getHost()?.ensureView(tab);
    registry.activate(tab.id);
    syncHost();
    deps.onActivated?.();
    return { ok: true as const, tabId: tab.id };
  });

  defineHandler('browser:back', () => {
    const view = deps.getHost()?.getActiveView(registry.active()?.id ?? null);
    if (!view || !view.webContents.navigationHistory.canGoBack()) return { ok: false };
    view.webContents.navigationHistory.goBack();
    return { ok: true };
  });

  defineHandler('browser:forward', () => {
    const view = deps.getHost()?.getActiveView(registry.active()?.id ?? null);
    if (!view || !view.webContents.navigationHistory.canGoForward()) return { ok: false };
    view.webContents.navigationHistory.goForward();
    return { ok: true };
  });

  defineHandler('browser:reload', () => {
    const view = deps.getHost()?.getActiveView(registry.active()?.id ?? null);
    if (!view) throw new Error('当前没有可刷新的标签');
    view.webContents.reload();
    return { ok: true } as const;
  });

  // 覆盖层遮罩：WebContentsView 是原生子视图，绘制在渲染层之上（y≥CHROME_HEIGHT
  // 区域）——快速访问弹框/顶栏下拉伸进内容区时必须让位，否则下半截被网页盖住。
  // true = 全部隐藏；false = 按当前标签快照恢复（show/hideAll 语义由 sync 统一）。
  defineHandler('surface:set-occluded', ([occluded]) => {
    if (typeof occluded !== 'boolean') throw new Error('遮罩参数必须是布尔值');
    const host = deps.getHost();
    if (host) {
      if (occluded) host.hideAll();
      else host.sync(registry.snapshot());
    }
    return { ok: true } as const;
  });

  // 内容专注模式（D10/D11）：渲染端隐藏竖栏 → 视图按收缩后的 x inset 重排
  defineHandler('surface:set-focus-mode', ([focus]) => {
    if (typeof focus !== 'boolean') throw new Error('参数必须是布尔值');
    deps.getHost()?.setFocusMode(focus);
    return { ok: true } as const;
  });
}
