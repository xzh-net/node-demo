// D21 元素选择注入脚本契约：脚本注入外部页面主世界（无 preload/无桥），
// 行为无法在 node 单测里跑 DOM——这里锁定关键行为契约，端到端行为由 e2e 合成事件覆盖。

import { describe, expect, it } from 'vitest';
import { PICK_TOGGLE_SCRIPT } from './comment-pick.ts';

describe('PICK_TOGGLE_SCRIPT（元素选择 + 评论框注入脚本）', () => {
  it('自含 toggle：已在选择态 → 先走 off（按钮/快捷键二次按下即退出）', () => {
    expect(PICK_TOGGLE_SCRIPT).toContain('window.__sbPick');
    expect(PICK_TOGGLE_SCRIPT).toMatch(/if\s*\(\s*window\.__sbPick\s*\)/);
    expect(PICK_TOGGLE_SCRIPT).toMatch(/window\.__sbPick\.off\(\)/);
  });

  it('选择态：elementFromPoint 悬停高亮 + 标签（tag 尺寸），滚动即隐藏', () => {
    expect(PICK_TOGGLE_SCRIPT).toContain('elementFromPoint');
    expect(PICK_TOGGLE_SCRIPT).toContain('mousemove');
    expect(PICK_TOGGLE_SCRIPT).toContain('getBoundingClientRect');
    expect(PICK_TOGGLE_SCRIPT).toContain('scroll');
  });

  it('点选：阻止页面原有点击（防导航/按钮副作用），只认有效元素', () => {
    expect(PICK_TOGGLE_SCRIPT).toContain('preventDefault');
    expect(PICK_TOGGLE_SCRIPT).toContain('stopPropagation');
    expect(PICK_TOGGLE_SCRIPT).toContain('document.body'); // 根元素排除
  });

  it('评论框（2026-12-22 截图样式）：选择器头部 + 输入框 + ✓ 占位确认', () => {
    expect(PICK_TOGGLE_SCRIPT).toContain('sb-sel'); // 选择器头部（monospace）
    expect(PICK_TOGGLE_SCRIPT).toContain('#'); // 选择器构造（#id 优先）
    expect(PICK_TOGGLE_SCRIPT).toContain('input'); // 单行输入（截图样式，非 textarea）
    expect(PICK_TOGGLE_SCRIPT).toContain('占位，待业务接入'); // ✓ 按钮占位约定
    expect(PICK_TOGGLE_SCRIPT).not.toContain('确定'); // 截图无文字确定/取消按钮
  });

  it('右缘防遮挡：挂载后按实测尺寸翻转/钳制（不写死宽高魔数）', () => {
    expect(PICK_TOGGLE_SCRIPT).toContain('offsetWidth');
    expect(PICK_TOGGLE_SCRIPT).toContain('offsetHeight');
    expect(PICK_TOGGLE_SCRIPT).toContain('innerWidth'); // 右/下越界判定
  });

  it('Esc 与关闭路径都走完整清理（监听器/浮层/样式/状态全不留）', () => {
    expect(PICK_TOGGLE_SCRIPT).toContain("'Escape'");
    expect(PICK_TOGGLE_SCRIPT).toContain('removeEventListener');
    expect(PICK_TOGGLE_SCRIPT).toContain('delete window.__sbPick');
  });

  it('安全：脚本不携带任何桥能力（页面侧零 IPC/Node 面）', () => {
    expect(PICK_TOGGLE_SCRIPT).not.toContain('ipcRenderer');
    expect(PICK_TOGGLE_SCRIPT).not.toContain('require(');
    expect(PICK_TOGGLE_SCRIPT).not.toContain('shellbench');
    expect(PICK_TOGGLE_SCRIPT).not.toContain('eval(');
  });
});
