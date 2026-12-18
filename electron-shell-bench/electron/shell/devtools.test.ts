import { describe, expect, it, vi } from 'vitest';
import {
  DevtoolsController,
  isDevtoolsUndocked,
  type ActiveTarget,
  type DevtoolsTarget,
} from './devtools.ts';

/** 假目标：记录开闭调用；openDevTools 不收 mode（last-used 语义由 Electron 负责）。 */
function fakeTarget(): DevtoolsTarget & { opened: boolean; openCalls: number; closeCalls: number } {
  const state = { opened: false, openCalls: 0, closeCalls: 0 };
  return {
    get opened() {
      return state.opened;
    },
    get openCalls() {
      return state.openCalls;
    },
    get closeCalls() {
      return state.closeCalls;
    },
    isDestroyed: () => false,
    isDevToolsOpened: () => state.opened,
    openDevTools: () => {
      state.opened = true;
      state.openCalls += 1;
    },
    closeDevTools: () => {
      state.opened = false;
      state.closeCalls += 1;
    },
  };
}

function makeController(active: {
  get(): { target: DevtoolsTarget; kind: 'host' | 'web' } | null;
}) {
  return new DevtoolsController({ getActive: () => active.get() });
}

describe('DevtoolsController（动态绑定 · 层1）', () => {
  it('开启：目标为当前激活页', () => {
    const host = fakeTarget();
    const controller = makeController({ get: () => ({ target: host, kind: 'host' }) });

    const state = controller.toggle();
    expect(state).toEqual({ open: true, target: 'host' });
    expect(host.openCalls).toBe(1);
  });

  it('同目标再切换 = 关闭', () => {
    const host = fakeTarget();
    const controller = makeController({ get: () => ({ target: host, kind: 'host' }) });

    controller.toggle();
    const state = controller.toggle();
    expect(state).toEqual({ open: false, target: null });
    expect(host.opened).toBe(false);
  });

  it('接力：开着时切换激活页 → 旧目标关闭、新目标开启（全局唯一效果）', () => {
    const host = fakeTarget();
    const web = fakeTarget();
    let active: { target: DevtoolsTarget; kind: 'host' | 'web' } = { target: host, kind: 'host' };
    const controller = makeController({ get: () => active });

    controller.toggle();
    active = { target: web, kind: 'web' };
    const state = controller.follow();

    expect(state).toEqual({ open: true, target: 'web' });
    expect(host.closeCalls).toBe(1);
    expect(host.opened).toBe(false);
    expect(web.opened).toBe(true);
  });

  it('重开同目标不传 mode（布局交 Electron last-used——缺陷1机制）', () => {
    const host = fakeTarget();
    const controller = makeController({ get: () => ({ target: host, kind: 'host' }) });

    controller.toggle(); // 开
    controller.toggle(); // 关
    controller.toggle(); // 重开：仍然正常打开（布局由 Electron 恢复）
    expect(host.openCalls).toBe(2);
    expect(host.opened).toBe(true);
  });

  it('未开启时切换激活页 = 不动作（follow 空转）', () => {
    const host = fakeTarget();
    const web = fakeTarget();
    let active: { target: DevtoolsTarget; kind: 'host' | 'web' } = { target: host, kind: 'host' };
    const controller = makeController({ get: () => active });

    active = { target: web, kind: 'web' };
    expect(controller.follow()).toEqual({ open: false, target: null });
    expect(web.openCalls).toBe(0);
    expect(host.closeCalls).toBe(0);
  });

  it('同页重复 follow = 不重复开', () => {
    const host = fakeTarget();
    const controller = makeController({ get: () => ({ target: host, kind: 'host' }) });

    controller.toggle();
    controller.follow();
    expect(host.openCalls).toBe(1);
  });

  it('目标已销毁 → 状态视为关闭（防失真）', () => {
    const host = fakeTarget();
    const controller = makeController({ get: () => ({ target: host, kind: 'host' }) });
    controller.toggle();

    const destroyed: DevtoolsTarget = {
      isDestroyed: () => true,
      isDevToolsOpened: () => true,
      openDevTools: () => undefined,
      closeDevTools: () => undefined,
    };
    // 手动把绑定指向已销毁目标（模拟标签被关闭）
    const anyState = controller as unknown as {
      bound: DevtoolsTarget | null;
      boundKind: 'host' | 'web' | null;
    };
    anyState.bound = destroyed;
    anyState.boundKind = 'web';

    expect(controller.getState()).toEqual({ open: false, target: null });
  });

  it('无激活目标 → 状态原样返回', () => {
    const controller = makeController({ get: () => null });
    expect(controller.toggle()).toEqual({ open: false, target: null });
  });
});

describe('isDevtoolsUndocked（停靠/分离判定 · layoutView 让位用）', () => {
  const contents = (destroyed: boolean) => ({ isDestroyed: () => destroyed });

  it('面板未开（无 devtools webContents）→ 非分离', () => {
    expect(isDevtoolsUndocked(null, [])).toBe(false);
  });

  it('devtools webContents 已销毁 → 非分离', () => {
    const dt = contents(true);
    expect(isDevtoolsUndocked(dt, [{ webContents: dt }])).toBe(false);
  });

  it('托管在任一存活窗口 → 分离（独立窗口，不占内容区）', () => {
    const dt = contents(false);
    expect(isDevtoolsUndocked(dt, [{ webContents: dt }])).toBe(true);
  });

  it('开着但无窗口托管（停靠，Electron 接管分栏）→ 非分离', () => {
    const dt = contents(false);
    expect(isDevtoolsUndocked(dt, [{ webContents: {} }])).toBe(false);
    expect(isDevtoolsUndocked(dt, [])).toBe(false);
  });

  it('托管窗口已销毁 → 视为非分离（安全方向：该让位就让位）', () => {
    const dt = contents(false);
    const windows = [{ webContents: dt, isDestroyed: () => true }];
    expect(isDevtoolsUndocked(dt, windows)).toBe(false);
  });
});


describe('relayTo 关闭时序（同 tick close→open 被吞的防护）', () => {
  it('旧面板异步关闭 → 等真正关闭后才开新（现实现会立刻开 = RED）', () => {
    vi.useFakeTimers();
    try {
      let hostOpen = false;
      let webOpen = true; // 起始：web 面板开着
      const host: DevtoolsTarget = {
        isDestroyed: () => false,
        isDevToolsOpened: () => hostOpen,
        openDevTools: () => { hostOpen = true; },
        closeDevTools: () => { hostOpen = false; },
      };
      const web: DevtoolsTarget = {
        isDestroyed: () => false,
        isDevToolsOpened: () => webOpen,
        openDevTools: () => { webOpen = true; },
        // 模拟 Electron：关闭是异步落定的
        closeDevTools: () => { setTimeout(() => { webOpen = false; }, 100); },
      };
      let active: ActiveTarget = { target: web, kind: 'web' };
      const c = new DevtoolsController({ getActive: () => active });
      // 让控制器绑定到 web（以 web 激活时打开）
      webOpen = false;
      c.toggle();
      expect(webOpen).toBe(true);

      active = { target: host, kind: 'host' };
      c.follow();
      // 关键断言：旧面板还没关完，不能开新（否则被吞）
      expect(hostOpen).toBe(false);
      vi.advanceTimersByTime(300); // web 关闭落定 + 轮询命中
      expect(hostOpen).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});

