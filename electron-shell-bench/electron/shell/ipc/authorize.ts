// IPC 发送方鉴权：只有"入口文档本身"能拿到 bridge。
// 模型：createShell 在加载入口前调用 setTrustedEntryUrl 固定唯一可信文档；
// 之后每次 invoke 都比对 senderFrame 的 origin + pathname（hash/query 放行给前端路由）。
// 时序语义：入口未固定前（boot 窗口期）放行——那时还没有可信基准；
// 入口固定后，缺失/非法/不匹配的 senderUrl 一律拒绝（fail-closed）。

let trustedOrigin: string | null = null;
let trustedPathname: string | null = null;
// D23：登记在册的自有应用文档（如自绘菜单弹窗 menu-popup.html）——同 origin 前提不变，
// 只是允许多个 pathname；未登记的同 origin 文档仍 fail-closed（防本地页面混入）。
const extraPathnames = new Set<string>();

export function setTrustedEntryUrl(url: string): void {
  try {
    const parsed = new URL(url);
    trustedOrigin = parsed.origin;
    trustedPathname = parsed.pathname;
  } catch {
    // 入口 URL 非法时不建立信任基准（视同未固定，避免误杀 boot 期调用）
    trustedOrigin = null;
    trustedPathname = null;
  }
}

/** 登记额外可信应用文档 pathname（同 origin 限定）。 */
export function addTrustedPathname(pathname: string): void {
  extraPathnames.add(pathname);
}

/** 仅测试使用：清除信任基准（含额外 pathname），回到 boot 期语义。 */
export function clearTrustedEntry(): void {
  trustedOrigin = null;
  trustedPathname = null;
  extraPathnames.clear();
}

export function isAuthorizedSender(senderUrl: string | null | undefined): boolean {
  if (trustedOrigin === null) return true; // boot 窗口期：fail-open
  if (!senderUrl) return false; // 固定后缺 URL：fail-closed
  try {
    const sender = new URL(senderUrl);
    return (
      sender.origin === trustedOrigin &&
      (sender.pathname === trustedPathname || extraPathnames.has(sender.pathname))
    );
  } catch {
    return false;
  }
}
