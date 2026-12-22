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
    '#' + BOX_ID + '{position:fixed;z-index:2147483647;width:260px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;box-shadow:0 8px 24px rgba(15,23,42,.18);padding:10px;font:13px/1.5 system-ui,sans-serif;color:#0f172a;}',
    '#' + BOX_ID + ' .sb-cap{font-size:11px;color:#64748b;margin-bottom:6px;}',
    '#' + BOX_ID + ' textarea{width:100%;box-sizing:border-box;height:64px;resize:vertical;border:1px solid #e2e8f0;border-radius:6px;padding:6px 8px;font:13px/1.5 system-ui,sans-serif;color:#0f172a;outline:none;}',
    '#' + BOX_ID + ' .sb-row{display:flex;justify-content:flex-end;gap:8px;margin-top:8px;}',
    '#' + BOX_ID + ' button{border:1px solid #e2e8f0;background:#fff;border-radius:6px;padding:4px 12px;font:12px system-ui,sans-serif;cursor:pointer;color:#334155;}',
    '#' + BOX_ID + ' button.primary{background:#2563eb;border-color:#2563eb;color:#fff;}'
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

  function openBox(x, y, el) {
    var old = document.getElementById(BOX_ID);
    if (old) old.remove();
    var box = document.createElement('div');
    box.id = BOX_ID;
    var cap = document.createElement('div');
    cap.className = 'sb-cap';
    cap.textContent = '为 ' + el.tagName.toLowerCase() + ' 添加评论';
    var ta = document.createElement('textarea');
    ta.placeholder = '输入评论…';
    var row = document.createElement('div');
    row.className = 'sb-row';
    var cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.textContent = '取消';
    var ok = document.createElement('button');
    ok.type = 'button';
    ok.className = 'primary';
    ok.textContent = '确定';
    ok.title = '占位，待业务接入';
    cancel.addEventListener('click', function () { off(); });
    ok.addEventListener('click', function () { off(); });
    row.appendChild(cancel);
    row.appendChild(ok);
    box.appendChild(cap);
    box.appendChild(ta);
    box.appendChild(row);
    document.documentElement.appendChild(box);
    box.style.left = Math.max(8, Math.min(x + 12, window.innerWidth - 268)) + 'px';
    box.style.top = Math.max(8, Math.min(y + 12, window.innerHeight - 140)) + 'px';
    ta.focus();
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
