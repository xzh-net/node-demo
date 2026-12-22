// D21 元素选择 + 评论框（占位）注入脚本：
// - WebContentsView 无 preload（外部站点零桥能力，tab-host 决议 D1），选择器必须
//   整体注入页面主世界自治运行：悬停高亮 → 点选 → 弹评论框 → Esc/按钮清理，
//   与主进程零通信（toggle 语义由 executeJavaScript 反复执行同一脚本承担）。
// - 评论功能本身不做（用户裁定）：确定按钮仅 title="占位，待业务接入" + 关闭。
// - 限制：仅顶层文档（iframe 内不拾取）；浮层配色内联硬编码——外部页面没有
//   我们的 palette token（注入上下文约束，非 UI 层取色违规）。
// - 脚本常量以单测锁定契约（无桥泄漏/Esc 清理/占位约定），行为由 e2e 合成事件覆盖。

export const PICK_TOGGLE_SCRIPT = `
(() => {
  var NS = '__sbPick';
  if (window.__sbPick) { window.__sbPick.off(); return 'off'; }

  var STYLE_ID = 'sb-pick-style';
  var HL_ID = 'sb-pick-hl';
  var LABEL_ID = 'sb-pick-label';
  var BOX_ID = 'sb-pick-box';

  var css = [
    '#' + HL_ID + '{position:fixed;z-index:2147483646;pointer-events:none;background:rgba(37,99,235,.12);outline:2px solid #2563eb;outline-offset:-1px;border-radius:2px;}',
    '#' + LABEL_ID + '{position:fixed;z-index:2147483646;pointer-events:none;background:#1e293b;color:#fff;font:11px/1.4 ui-monospace,Consolas,monospace;padding:2px 6px;border-radius:4px;white-space:nowrap;}',
    '#' + BOX_ID + '{position:fixed;z-index:2147483647;width:280px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;box-shadow:0 10px 28px rgba(15,23,42,.2);font:13px/1.5 system-ui,sans-serif;color:#0f172a;}',
    '#' + BOX_ID + ' .sb-head{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #eef2f7;border-left:3px solid #d97706;border-radius:10px 0 0 0;}',
    '#' + BOX_ID + ' .sb-sel{font:12px/1.4 ui-monospace,Consolas,monospace;color:#334155;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}',
    '#' + BOX_ID + ' .sb-body{padding:10px;}',
    '#' + BOX_ID + ' .sb-input{width:100%;box-sizing:border-box;height:30px;border:1px solid #cbd5e1;border-radius:6px;padding:4px 8px;font:13px system-ui,sans-serif;color:#0f172a;outline:none;}',
    '#' + BOX_ID + ' .sb-input:focus{border-color:#2563eb;}',
    '#' + BOX_ID + ' .sb-row{display:flex;justify-content:flex-end;padding:0 10px 10px;}',
    '#' + BOX_ID + ' .sb-ok{width:30px;height:26px;border:1px solid #cbd5e1;background:#fff;border-radius:6px;font:14px system-ui,sans-serif;cursor:pointer;color:#334155;}',
    '#' + BOX_ID + ' .sb-ok:hover{background:#f8fafc;}'
  ].join('');

  var style = document.getElementById(STYLE_ID);
  if (!style) {
    style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = css;
    document.documentElement.appendChild(style);
  }

  var hl = document.createElement('div');
  hl.id = HL_ID;
  hl.style.display = 'none';
  var label = document.createElement('div');
  label.id = LABEL_ID;
  label.style.display = 'none';
  document.documentElement.appendChild(hl);
  document.documentElement.appendChild(label);

  function hide() {
    hl.style.display = 'none';
    label.style.display = 'none';
  }

  function onMove(e) {
    var el = document.elementFromPoint(e.clientX, e.clientY);
    if (!el || el === document.documentElement || el === document.body) { hide(); return; }
    var r = el.getBoundingClientRect();
    hl.style.display = 'block';
    hl.style.left = r.left + 'px';
    hl.style.top = r.top + 'px';
    hl.style.width = r.width + 'px';
    hl.style.height = r.height + 'px';
    label.style.display = 'block';
    label.textContent = el.tagName.toLowerCase() + ' ' + Math.round(r.width) + '×' + Math.round(r.height);
    label.style.left = r.left + 'px';
    label.style.top = Math.max(0, r.top - 20) + 'px';
  }

  function onClick(e) {
    var el = document.elementFromPoint(e.clientX, e.clientY);
    // 无效目标（根/自己的浮层）：忽略并继续选择；有效元素：截获点击（防页面导航/按钮副作用）
    if (!el || el === document.documentElement || el === document.body || el === hl || el === label) return;
    if (el.closest && el.closest('#' + BOX_ID)) return;
    e.preventDefault();
    e.stopPropagation();
    var x = e.clientX;
    var y = e.clientY;
    hide();
    detachPick();
    openBox(x, y, el);
  }

  function selectorOf(el) {
    if (el.id) return '#' + el.id;
    var cls = typeof el.className === 'string' ? el.className.trim().split(/\\s+/)[0] : '';
    var tag = el.tagName.toLowerCase();
    return cls ? tag + '.' + cls : tag;
  }

  function openBox(x, y, el) {
    var old = document.getElementById(BOX_ID);
    if (old) old.remove();
    var box = document.createElement('div');
    box.id = BOX_ID;
    var head = document.createElement('div');
    head.className = 'sb-head';
    var sel = document.createElement('span');
    sel.className = 'sb-sel';
    sel.textContent = selectorOf(el); // 头部 = 元素选择器（截图样式：#id 优先，monospace）
    head.appendChild(sel);
    var body = document.createElement('div');
    body.className = 'sb-body';
    var input = document.createElement('input');
    input.className = 'sb-input';
    input.type = 'text';
    input.placeholder = '输入评论…';
    body.appendChild(input);
    var row = document.createElement('div');
    row.className = 'sb-row';
    var ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'sb-ok';
    ok.textContent = '✓';
    ok.title = '占位，待业务接入'; // 评论功能不做（用户裁定）：✓ 仅关闭
    ok.addEventListener('click', function () { off(); });
    row.appendChild(ok);
    box.appendChild(head);
    box.appendChild(body);
    box.appendChild(row);
    document.documentElement.appendChild(box);
    // 右/下缘防遮挡（2026-12-22 用户裁定）：先挂载测实测尺寸，再翻转/钳制——
    // 不写死宽高魔数（内容或缩放变化都不会裁切）
    box.style.left = '0px';
    box.style.top = '0px';
    var w = box.offsetWidth;
    var h = box.offsetHeight;
    var left = x + 12;
    var top = y + 12;
    if (left + w > window.innerWidth - 8) left = x - 12 - w; // 右缘：翻到点左侧
    if (left < 8) left = 8;
    if (top + h > window.innerHeight - 8) top = y - 12 - h; // 下缘：翻到点上方
    if (top < 8) top = 8;
    box.style.left = left + 'px';
    box.style.top = top + 'px';
    input.focus();
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') off(); // Enter = ✓（占位即关）
    });
  }

  function onKey(e) {
    if (e.key === 'Escape') off();
  }

  function onScroll() { hide(); }

  function detachPick() {
    window.removeEventListener('mousemove', onMove);
    window.removeEventListener('click', onClick, true);
    window.removeEventListener('scroll', onScroll, true);
  }

  function off() {
    detachPick();
    window.removeEventListener('keydown', onKey, true);
    hl.remove();
    label.remove();
    var box = document.getElementById(BOX_ID);
    if (box) box.remove();
    var st = document.getElementById(STYLE_ID);
    if (st) st.remove();
    delete window.__sbPick;
  }

  window.addEventListener('mousemove', onMove);
  window.addEventListener('click', onClick, true);
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('scroll', onScroll, true);
  window.__sbPick = { off: off };
  return 'on';
})();
`;
