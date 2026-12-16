// 自定义协议 shellbench://：生产环境的构建产物托管。
// 为什么不用 file:// + loadFile：实测（e2e CSP 探针）file:// 下
// webRequest.onHeadersReceived 不触发，CSP 无法经响应头注入——
// 而 CSP 是安全基线（设计 §5.4）。自定义协议让每个响应都携带
// 我们控制的响应头：CSP、MIME、nosniff，一并解决。
//
// 安全性：
// - 标准协议（standard + secure）→ origin 为 shellbench://bundle，
//   CSP 'self' 语义正常，authorize.ts 的 origin+pathname 比对照常工作
// - 路径归一 + 前缀断言 → 任意 ../ 穿越读不到 dist/ 之外的文件
// - 只读静态资源，无 fetch API、无 service worker（privileges 默认关闭）

import { protocol } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';

export const BUNDLE_SCHEME = 'shellbench';
const BUNDLE_HOST = 'bundle';
const BUNDLE_ORIGIN = `${BUNDLE_SCHEME}://${BUNDLE_HOST}`;

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

// 生产 CSP（dev 由 onHeadersReceived 注入，两条路径的指令集保持一致）
const PROD_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
].join('; ');

/** 必须在 app ready 之前调用（Electron 对特权 scheme 的时序要求）。 */
export function registerBundleScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: BUNDLE_SCHEME,
      privileges: { standard: true, secure: true },
    },
  ]);
}

/** 请求 URL → dist/ 内的绝对路径；越界/非法一律返回 null。 */
function resolveBundlePath(distRoot: string, requestUrl: string, entryPath: string): string | null {
  let url: URL;
  try {
    url = new URL(requestUrl);
  } catch {
    return null;
  }
  if (url.protocol !== `${BUNDLE_SCHEME}:` || url.host !== BUNDLE_HOST) return null;

  let pathname: string;
  try {
    pathname = decodeURIComponent(url.pathname);
  } catch {
    return null;
  }

  const relativePath = (pathname === '/' ? entryPath : pathname).replace(/^\/+/, '');
  const resolved = resolve(join(distRoot, relativePath));
  const rootPrefix = distRoot.endsWith(sep) ? distRoot : `${distRoot}${sep}`;
  if (resolved !== distRoot && !resolved.startsWith(rootPrefix)) return null; // 穿越拦截
  return resolved;
}

/** ready 之后调用：把 shellbench:// 指到构建产物目录；entryPath 为入口页（如 /index.html）。 */
export function attachBundleProtocol(distRoot: string, entryPath: string): void {
  protocol.handle(BUNDLE_SCHEME, async request => {
    const filePath = resolveBundlePath(distRoot, request.url, entryPath);
    if (!filePath) return new Response('Bad Request', { status: 400 });

    try {
      const info = await stat(filePath);
      if (!info.isFile()) return new Response('Not Found', { status: 404 });
      const body = await readFile(filePath);
      const mime = MIME_TYPES[extname(filePath).toLowerCase()] ?? 'application/octet-stream';
      return new Response(body, {
        headers: {
          'Content-Type': mime,
          'Content-Security-Policy': PROD_CSP,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-store',
        },
      });
    } catch {
      return new Response('Not Found', { status: 404 });
    }
  });
}

/** 入口页 URL（createShell 与 e2e 的共同基准）。 */
export function bundleEntryUrl(entryPath: string): string {
  return `${BUNDLE_ORIGIN}${entryPath}`;
}
