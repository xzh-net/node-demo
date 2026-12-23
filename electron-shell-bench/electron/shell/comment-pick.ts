// D21 元素选择 + 评论框（占位）注入：
// - 页面脚本（PICK_TOGGLE_SCRIPT）：元素/监听/定位（element.style 走 CSSOM 行内属性，
//   实测不被 CSP 拦）+ 开关 documentElement 的 data-sb-pick 属性
// - 样式（PICK_CSS）：主进程 webContents.insertCSS 浏览器侧注入 + html[data-sb-pick]
//   作用域前缀——关属性即失效，无需移除样式表
// - **注入通道三选一的实测定案（2026-12-23 封板审计）**：
//   ① 页面 <style> 元素：严格 style-src 'self' 站点被拦（sheet=null，实测 BLOCKED）
//   ② adoptedStylesheets：Chrome148/Electron42 已不存在该 API（实测 undefined）
//      空 <style>+insertRule：严格 CSP 下 sheet 同样为 null（实测 SHEET-NULL）
//   ③ 主进程 insertCSS：浏览器侧注入不受页面 CSP 管（实测 key=yes、开关 on/off 生效）→ 采用
// - 评论功能本身不做（用户裁定）：✓ 仅关闭，title="占位，待业务接入"
// - 限制：仅顶层文档（iframe 不拾取）；选择态无按钮高亮（页内高亮即反馈）

/** 选择器/评论框样式（作用域开关：仅 html[data-sb-pick] 时生效）。 */
export const PICK_CSS = `
html[data-sb-pick] #sb-pick-hl{position:fixed;z-index:2147483646;pointer-events:none;background:rgba(37,99,235,.12);outline:2px solid #2563eb;outline-offset:-1px;border-radius:2px}
html[data-sb-pick] #sb-pick-label{position:fixed;z-index:2147483646;pointer-events:none;background:#1e293b;color:#fff;font:11px/1.4 ui-monospace,Consolas,monospace;padding:2px 6px;border-radius:4px;white-space:nowrap}
html[data-sb-pick] #sb-pick-box{position:fixed;z-index:2147483647;width:280px;background:#fff;border:1px solid #e2e8f0;border-radius:10px;box-shadow:0 10px 28px rgba(15,23,42,.2);font:13px/1.5 system-ui,sans-serif;color:#0f172a}
html[data-sb-pick] #sb-pick-box .sb-head{display:flex;align-items:center;gap:8px;padding:8px 10px;border-bottom:1px solid #eef2f7;border-left:3px solid #d97706;border-radius:10px 0 0 0}
html[data-sb-pick] #sb-pick-box .sb-sel{font:12px/1.4 ui-monospace,Consolas,monospace;color:#334155;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
html[data-sb-pick] #sb-pick-box .sb-body{padding:10px}
html[data-sb-pick] #sb-pick-box .sb-input{width:100%;box-sizing:border-box;height:30px;border:1px solid #cbd5e1;border-radius:6px;padding:4px 8px;font:13px system-ui,sans-serif;color:#0f172a;outline:none}
html[data-sb-pick] #sb-pick-box .sb-input:focus{border-color:#2563eb}
html[data-sb-pick] #sb-pick-box .sb-row{display:flex;justify-content:flex-end;padding:0 10px 10px}
html[data-sb-pick] #sb-pick-box .sb-ok{width:30px;height:26px;border:1px solid #cbd5e1;background:#fff;border-radius:6px;font:14px system-ui,sans-serif;cursor:pointer;color:#334155}
html[data-sb-pick] #sb-pick-box .sb-ok:hover{background:#f8fafc}
`;

/** 注入脚本（页面主世界自治；样式由 PICK_CSS 提供，此处只管结构/定位/开关）。 */
export const PICK_TOGGLE_SCRIPT = `
(() => {
  var NS = '__sbPick';
  if (window.__sbPick) { window.__sbPick.off(); return 'off'; }

  var HL_ID = 'sb-pick-hl';
  var LABEL_ID = 'sb-pick-label';
  var BOX_ID = 'sb-pick-box';

  // 打开作用域开关（样式经主进程 insertCSS 注入，仅在属性存在时生效）
  document.documentElement.setAttribute('data-sb-pick', '');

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
    document.documentElement.removeAttribute('data-sb-pick'); // 样式作用域关（即时失效）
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
