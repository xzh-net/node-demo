import { describe, expect, it } from 'vitest';
import { DevtoolsController, type DevtoolsTarget } from './devtools.ts';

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
