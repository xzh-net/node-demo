import { describe, expect, it } from 'vitest';
import { TabRegistry, resolveSeedTabs } from './tab-registry.ts';
import type { TabsSnapshot } from '../../../shared/tab.ts';

function makeRegistry(maxTabs = 3): { registry: TabRegistry; published: TabsSnapshot[] } {
  const published: TabsSnapshot[] = [];
  const registry = new TabRegistry({
    publish: snapshot => published.push(snapshot),
    maxTabs: () => maxTabs,
  });
  return { registry, published };
}

describe('TabRegistry（主进程权威状态）', () => {
  it('播种 feature 标签，默认激活第一个，且幂等', () => {
    const { registry, published } = makeRegistry();
    registry.seedFeatures([
      { id: 'home', route: '#/', title: '欢迎' },
      { id: 'about', route: '#/about', title: '关于' },
    ]);
    expect(registry.count()).toBe(2);
    expect(registry.active()?.id).toBe('home');

    registry.seedFeatures([{ id: 'home', route: '#/', title: '欢迎' }]);
    expect(registry.count()).toBe(2); // 不重复
    expect(published.length).toBe(2);
  });

  it('每次变更都发布新快照，revision 单调递增', () => {
    const { registry, published } = makeRegistry();
    registry.seedFeatures([{ id: 'home', route: '#/', title: '欢迎' }]);
    registry.create('https://a.example/');
    registry.create('https://b.example/');

    expect(published.length).toBe(3);
    expect(published[2].revision).toBeGreaterThan(published[0].revision);
    expect(published[2].tabs).toHaveLength(3);
  });

  it('maxTabs 上限：超出即抛错', () => {
    const { registry } = makeRegistry(2);
    registry.seedFeatures([{ id: 'home', route: '#/', title: '欢迎' }]);
    registry.create('https://a.example/');
    registry.create('https://b.example/');
    expect(() => registry.create('https://c.example/')).toThrow(/上限/);
    // 上限只约束 web 标签
    expect(registry.count()).toBe(3);
  });

  it('feature 标签不可关闭；关闭激活的 web 标签自动切到剩余第一个', () => {
    const { registry } = makeRegistry();
    registry.seedFeatures([
      { id: 'home', route: '#/', title: '欢迎' },
      { id: 'about', route: '#/about', title: '关于' },
    ]);
    expect(registry.close('home')).toBe(false);

    const web = registry.create('https://a.example/');
    registry.activate(web.id);
    expect(registry.active()?.id).toBe(web.id);

    expect(registry.close(web.id)).toBe(true);
    expect(registry.active()?.id).toBe('home'); // 回落到剩余第一个
    expect(registry.get(web.id)).toBeUndefined();
  });

  it('设置标签可关闭（D10）；工作台等业务标签仍不可关闭', () => {
    const { registry } = makeRegistry();
    registry.seedFeatures(resolveSeedTabs([{ id: 'home', route: '#/', title: '工作台' }]));
    expect(registry.close('settings')).toBe(true);
    expect(registry.close('home')).toBe(false);
  });

  it('ensureFeature：按路由重建已关闭的标签（closeable 跟随种子），未知路由返回 null', () => {
    const { registry } = makeRegistry();
    registry.seedFeatures(resolveSeedTabs([{ id: 'home', route: '#/', title: '工作台' }]));
    registry.close('settings');
    expect(registry.get('settings')).toBeUndefined();

    const reopened = registry.ensureFeature('#/settings');
    expect(reopened?.id).toBe('settings');
    expect(reopened?.closeable).toBe(true);
    expect(registry.get('settings')?.closeable).toBe(true);
    expect(registry.ensureFeature('#/nope')).toBeNull();

    // 已存在时返回既有标签（不重复播种）
    expect(registry.ensureFeature('#/settings')?.id).toBe('settings');
    expect(registry.count()).toBe(2);
  });

  it('创建终端标签（D12）：递增命名、可关闭、数量受 maxTabs 约束', () => {
    const { registry } = makeRegistry(2);
    const first = registry.createTerminal();
    expect(first.kind).toBe('terminal');
    expect(first.closeable).toBe(true);
    expect(first.title).toBe('终端 1');
    const second = registry.createTerminal();
    expect(second.title).toBe('终端 2');
    expect(() => registry.createTerminal()).toThrow(/上限/);
    expect(registry.close(first.id)).toBe(true);
    expect(registry.count()).toBe(1);
  });

  it('activate 不存在的 id 返回 false', () => {
    const { registry } = makeRegistry();
    registry.seedFeatures([{ id: 'home', route: '#/', title: '欢迎' }]);
    expect(registry.activate('nope')).toBe(false);
    expect(registry.active()?.id).toBe('home');
  });

  it('update 局部补丁不动其余字段，缺失 id 静默忽略', () => {
    const { registry } = makeRegistry();
    registry.seedFeatures([{ id: 'home', route: '#/', title: '欢迎' }]);
    const web = registry.create('https://a.example/');
    registry.update(web.id, { loading: false, canGoBack: true });

    const updated = registry.get(web.id);
    expect(updated?.loading).toBe(false);
    expect(updated?.canGoBack).toBe(true);
    expect(updated?.url).toBe('https://a.example/'); // 未被覆盖

    registry.update('missing', { title: 'x' }); // 不抛
    expect(registry.count()).toBe(2);
  });

  it('快照是副本，外部改动不影响内部状态', () => {
    const { registry } = makeRegistry();
    registry.seedFeatures([{ id: 'home', route: '#/', title: '欢迎' }]);
    const snapshot = registry.snapshot();
    snapshot.tabs[0].title = '篡改';
    expect(registry.get('home')?.title).toBe('欢迎');
  });
});

describe('resolveSeedTabs（createShell 播种序列）', () => {
  it('业务 featureTabs 在前，壳自带的设置页恒在最后', () => {
    expect(
      resolveSeedTabs([{ id: 'home', route: '#/', title: '欢迎' }]),
    ).toEqual([
      { id: 'home', route: '#/', title: '欢迎' },
      { id: 'settings', route: '#/settings', title: '设置', closeable: true },
    ]);
  });

  it('未配置业务页时至少播种设置页', () => {
    expect(resolveSeedTabs()).toEqual([
      { id: 'settings', route: '#/settings', title: '设置', closeable: true },
    ]);
    expect(resolveSeedTabs(undefined)).toEqual(resolveSeedTabs());
  });

  it('不修改入参数组（纯函数）', () => {
    const input = [{ id: 'home', route: '#/', title: '欢迎' }];
    resolveSeedTabs(input);
    expect(input).toHaveLength(1);
  });
});
