// 地址输入归一化（纯函数，单测覆盖）：地址栏 UI 已随 D11 移除，
// 本规则源仍服务 browser:navigate 通道与 tabs:open 的 url 路径（契约接缝）：
// - 带 http/https scheme → 原样规范化
// - 其它 scheme（file:、javascript: 等）→ 拒绝（null）
// - 裸域名 → 补 https；本地地址（localhost/内网 IP）→ 补 http（测试台常见场景）
// - 含空格或无法识别 → 当作搜索词交给搜索引擎
// 这是未来 AI 测试脚本导航的入口，规则集中在这里。

const SEARCH_BASE = 'https://www.bing.com/search?q=';
const HOST_LIKE = /^[a-z0-9][a-z0-9.-]*(:\d+)?(\/.*)?$/i;

function isLocalHost(host: string): boolean {
  return (
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '127.0.0.1' ||
    /^192\.168\./.test(host) ||
    /^10\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

/** 返回可加载的 http(s) URL；无法归一化时返回 null。 */
export function normalizeAddress(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/\s/.test(trimmed)) {
    return `${SEARCH_BASE}${encodeURIComponent(trimmed)}`; // 含空格视为搜索词
  }

  // scheme 判定：new URL 会把 'localhost:3000' 这类 host:port 误判成协议，
  // 所以先看冒号后是不是端口数字——是则按裸地址继续，否则才是真 scheme。
  const schemeMatch = /^([a-z][a-z0-9+.-]*):/i.exec(trimmed);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    const rest = trimmed.slice(schemeMatch[0].length);
    const looksLikePort = /^\d+(\/|$|\?|#)/.test(rest);

    if (scheme === 'http' || scheme === 'https') {
      try {
        return new URL(trimmed).toString();
      } catch {
        return null;
      }
    }
    if (!looksLikePort) return null; // file:、javascript:、mailto: 等一律拒绝
    // host:port 形式（localhost:3000）→ 落入下方裸地址分支
  } else {
    try {
      const url = new URL(trimmed);
      if (url.protocol === 'http:' || url.protocol === 'https:') return url.toString();
      return null;
    } catch {
      // 无 scheme，继续按裸地址处理
    }
  }

  if (HOST_LIKE.test(trimmed)) {
    const host = trimmed.split('/')[0].split(':')[0].toLowerCase();
    if (host.includes('.') || isLocalHost(host)) {
      return `${isLocalHost(host) ? 'http' : 'https'}://${trimmed}`;
    }
  }

  return `${SEARCH_BASE}${encodeURIComponent(trimmed)}`;
}
