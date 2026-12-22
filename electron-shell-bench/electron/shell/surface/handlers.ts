// 标签与导航域的 IPC 注册（壳内置；业务不覆盖这些通道）。
// 流程约定：任何注册表变更后都调用 host.sync(snapshot) 让视图跟随，
// 视图事件再回灌 registry.update → 推送 → 渲染端镜像（§5.6 单向数据流）。

import type { AppSettings } from '../../../shared/settings.ts';
import type { TabRegistry } from './tab-registry.ts';
import type { TabHost } from './tab-host.ts';
import type { TerminalManager } from '../terminal.ts';
import { normalizeAddress } from './browser-nav.ts';
import { defineHandler } from '../ipc/define-handler.ts';
import { nonEmptyStr, num, obj } from '../ipc/validate.ts';
import { openExternalSafely } from '../safe-open.ts';

export interface SurfaceDeps {
  registry: TabRegistry;
  /** host 在主窗口创建后才存在（IPC 只可能来自已加载的渲染端，天然晚于窗口） */
  getHost(): TabHost | null;
  getSettings(): AppSettings;
  /** 终端进程托管（D12：term:* 通道与关标签杀进程） */
  terminal: TerminalManager;
  /** 激活页变化（切换/新建/关闭回落）后的钩子——调试工具跟随接力用 */
  onActivated?(): void;
  /** 用户发起的标签/导航变更（终审 Important#1：会话落盘仅在首次用户动作后放行，
   *  否则启动恢复期的自动导航补丁会把截断后的会话回写覆盖原文件） */
  onUserMutation?(): void;
}

export function registerSurfaceHandlers(deps: SurfaceDeps): void {
  const { registry } = deps;

  const syncHost = (): void => {
    deps.getHost()?.sync(registry.snapshot());
  };

  defineHandler('tabs:get', () => registry.snapshot());

  defineHandler('tabs:open', ([request]) => {
    deps.onUserMutation?.();
    const payload = obj(request ?? {}, '打开标签参数');

    // D10/D12：按路由确保 feature 标签（设置标签关闭后的重开路径；未知路由抛错）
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

    // D12：终端标签（竖栏每次点击开一个；pty 由渲染端订阅后 term:spawn 启动）
    if (payload.terminal === true) {
      const terminalTab = registry.createTerminal();
      registry.activate(terminalTab.id);
      syncHost();
      deps.onActivated?.();
      return terminalTab;
    }

    const rawUrl = payload.url !== undefined ? nonEmptyStr(payload.url, '标签地址') : undefined;
    // D13：显式地址无效 → 抛错；未指定地址且 homepage 为空 → 空白新标签页（不预载示例站）
    const url =
      rawUrl !== undefined
        ? normalizeAddress(rawUrl)
        : normalizeAddress(deps.getSettings().browser.homepage);
    if (rawUrl !== undefined && !url) throw new Error('标签地址无效');

    const tab = registry.create(url ?? undefined);
    deps.getHost()?.ensureView(tab);
    registry.activate(tab.id);
    syncHost();
    deps.onActivated?.();
    return tab;
  });

  defineHandler('tabs:close', ([request]) => {
    deps.onUserMutation?.();
    const payload = obj(request ?? {}, '关闭标签参数');
    const tabId = nonEmptyStr(payload.tabId, '标签编号');
    const closing = registry.get(tabId);
    if (!registry.close(tabId)) {
      // feature 标签不可关；不存在的 id 也走这里（不泄露额外信息）
      if (!registry.get(tabId)) throw new Error('标签不存在');
      return { ok: true } as const; // feature 标签：忽略而非报错
    }
    // 终端标签：pty.kill 不进 IPC 关键路径（2026-12-22 用户反馈"关闭卡顿"归因：
    // 探针三轮实测关闭链路 invoke=32~46ms 其中 kill≈30ms 为大头——conhost 树终止在
    // 慢机/杀软下可达数百 ms，用户点击到标签消失全程等它）。setImmediate 下一宏任务即杀：
    // 防孤儿语义不变——ptys 条目在 kill 执行前仍在册，若用户随即退出，before-quit→killAll
    // 会同步补杀（kill 幂等）；同标签无重入路径（标签已从注册表摘除，无法再 spawn）；
    // kill 窗口内 pty 自然退出 → onExit 对已删标签由 index.ts 的 if(tab) 守卫空转。
    if (closing?.kind === 'terminal') setImmediate(() => deps.terminal.kill(tabId));
    // 先接力、后销毁：follow 必须在旧目标仍可询时采样意图（销毁后 getState
    // 返回 open:false 会早退丢接力——评审发现的顺序缺陷）；relay 内部会等
    // 旧面板异步关闭落定，与随后的 destroy 无竞态（isDestroyed 分支兜底）。
    deps.onActivated?.();
    deps.getHost()?.destroy(tabId);
    syncHost();
    return { ok: true } as const;
  });

  defineHandler('tabs:activate', ([request]) => {
    deps.onUserMutation?.();
    const payload = obj(request ?? {}, '切换标签参数');
    const tabId = nonEmptyStr(payload.tabId, '标签编号');
    if (!registry.activate(tabId)) throw new Error('标签不存在');
    syncHost();
    deps.onActivated?.();
    return { ok: true } as const;
  });

  defineHandler('browser:navigate', ([request]) => {
    deps.onUserMutation?.();
    const payload = obj(request ?? {}, '导航参数');
    const url = normalizeAddress(nonEmptyStr(payload.url, '地址'));
    if (!url) throw new Error('地址无效（仅支持 http/https）');

    const active = registry.active();
    if (active && active.kind === 'web') {
      const view = deps.getHost()?.getActiveView(active.id);
      if (view) {
        registry.update(active.id, { url, loading: true });
        syncHost(); // 视图让位回程（D20 缺口，2026-12-22 用户实测）：空白标签的视图处于
        // 隐藏态，导航写入 url 后必须立刻 sync 重显——否则地址/标题已更新而视图不出现，
        // 露出宿主页（"点一下选项卡才恢复" = tabs:activate 补跑了 sync）。要发生在
        // loadURL 提交前（乐观显示），慢站点才不会长时间露工作台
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
    deps.onUserMutation?.();
    const view = deps.getHost()?.getActiveView(registry.active()?.id ?? null);
    if (!view || !view.webContents.navigationHistory.canGoBack()) return { ok: false };
    view.webContents.navigationHistory.goBack();
    return { ok: true };
  });

  defineHandler('browser:forward', () => {
    deps.onUserMutation?.();
    const view = deps.getHost()?.getActiveView(registry.active()?.id ?? null);
    if (!view || !view.webContents.navigationHistory.canGoForward()) return { ok: false };
    view.webContents.navigationHistory.goForward();
    return { ok: true };
  });

  defineHandler('browser:reload', () => {
    deps.onUserMutation?.();
    const view = deps.getHost()?.getActiveView(registry.active()?.id ?? null);
    if (!view) throw new Error('当前没有可刷新的标签');
    view.webContents.reload();
    return { ok: true } as const;
  });

  // D20（用户截图裁定）：网页内容缩放——每视图独立（Chromium zoomLevel：0=100%，±1 级）
  defineHandler('browser:zoom', ([action]) => {
    if (action !== 'in' && action !== 'out' && action !== 'reset' && action !== 'get') {
      throw new Error('无效的缩放动作');
    }
    const view = deps.getHost()?.getActiveView(registry.active()?.id ?? null);
    if (!view) return { level: 0 };
    const contents = view.webContents;
    if (action === 'in') contents.setZoomLevel(Math.min(contents.getZoomLevel() + 1, 9));
    else if (action === 'out') contents.setZoomLevel(Math.max(contents.getZoomLevel() - 1, -7));
    else if (action === 'reset') contents.setZoomLevel(0);
    return { level: contents.getZoomLevel() };
  });

  // D20（用户截图项）：在系统浏览器中打开当前地址（白名单外开的唯一出口 safe-open）
  defineHandler('browser:open-external', ([request]) => {
    const payload = obj(request ?? {}, '打开参数');
    const url = normalizeAddress(typeof payload.url === 'string' ? payload.url : '');
    if (!url || !openExternalSafely(url)) throw new Error('地址无效（仅支持 http/https）');
    return { ok: true } as const;
  });

  // D21：元素选择添加评论（入口）——注入式选择器在页面侧自治 toggle，
  // 主进程只负责"对激活视图执行/再执行"（导航后脚本自然消亡 → 下次即 ON）
  defineHandler('comment:toggle-pick', () => ({
    ok: deps.getHost()?.togglePick() ?? false,
  }));

  // 覆盖层遮罩：WebContentsView 是原生子视图，绘制在渲染层之上（web 标签激活时
  // 视图 top = CHROME_HEIGHT + ROW_HEIGHT = 108，D12 地址栏行）——快速访问弹框/
  // 顶栏下拉伸进内容区时必须让位，否则下半截被网页盖住。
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

  // ── 终端（D12）：node-pty 进程托管；标签须已存在（渲染端先订阅 term:data 再 spawn）──
  defineHandler('term:spawn', ([request]) => {
    const payload = obj(request ?? {}, '终端启动参数');
    const tabId = nonEmptyStr(payload.tabId, '终端标签');
    const cols = num(payload.cols, { min: 1, max: 1000 }, '列数');
    const rows = num(payload.rows, { min: 1, max: 1000 }, '行数');
    if (registry.get(tabId)?.kind !== 'terminal') throw new Error('标签不存在');
    deps.terminal.spawn(tabId, cols, rows);
    return { ok: true } as const;
  });

  defineHandler('term:input', ([request]) => {
    const payload = obj(request ?? {}, '终端输入参数');
    const tabId = nonEmptyStr(payload.tabId, '终端标签');
    if (typeof payload.data !== 'string') throw new Error('输入必须是字符串');
    deps.terminal.input(tabId, payload.data);
    return { ok: true } as const;
  });

  defineHandler('term:resize', ([request]) => {
    const payload = obj(request ?? {}, '终端尺寸参数');
    const tabId = nonEmptyStr(payload.tabId, '终端标签');
    const cols = num(payload.cols, { min: 1, max: 1000 }, '列数');
    const rows = num(payload.rows, { min: 1, max: 1000 }, '行数');
    deps.terminal.resize(tabId, cols, rows);
    return { ok: true } as const;
  });
}
