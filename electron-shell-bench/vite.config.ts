import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';

// 壳构建约定（docs/架构与移植指南.md §构建）：
// - 渲染进程根目录为 src/（index.html 在 src 下），产物输出到 dist/
// - 主进程打包为 ESM 单文件 dist-electron/main.mjs；preload 打包为 CJS（Electron 要求）
// - electron、electron-updater 与 node-pty 预编译包不打包（懒 require 的 CJS / 原生模块，运行时从 node_modules 解析）
const at = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));

// vite-plugin-electron 启动链的两个实测坑（根因与修法见 docs/开发规范.md §9）：
// A. startup() 内部先杀旧实例再 spawn——若旧 electron 已死（尤其"listeners 已被
//    removeAllListeners、进程恰在检查后死亡"的竞态窗口），taskkill 抛"找不到进程"
//    → 启动中断、引用残留 → 每次重建重复失败（卡死）。
// B. 关掉应用时插件按设计 process.exit 停掉 vite，但退出钩子仍会对已死 pid 跑
//    taskkill → stderr 噪音（"找不到进程"，曾被误判为崩溃）。
// 修法：① 清死引用（启动前自愈 + 重试一次覆盖竞态）② 子进程退出时第一时间
// prepend 清引用——退出钩子与后续 startup.exit 都见不到死 pid（噪音与卡死同根消除）。
type ElectronChild = import('node:child_process').ChildProcess;

function clearDeadElectronRef(): void {
  const tracked = (process as { electronApp?: ElectronChild }).electronApp;
  if (tracked && (tracked.exitCode !== null || tracked.killed)) {
    delete (process as unknown as Record<string, unknown>).electronApp;
  }
}

// startup() 默认不串行：多入口各自 build 完都会触发一次，并发 spawn 会竞争
// 单实例锁。这里把每次启动排进一条 Promise 链，保证"先杀干净、再拉起来"。
let startChain: Promise<void> = Promise.resolve();
function queueStartup(startup: () => Promise<void>): void {
  startChain = startChain
    .then(async () => {
      clearDeadElectronRef();
      try {
        await startup();
      } catch {
        // 竞态兜底：检查后、taskkill 前死亡 → 清死引用重试一次（仍失败则交外层记录）
        clearDeadElectronRef();
        await startup();
      }
      const child = (process as { electronApp?: ElectronChild }).electronApp;
      child?.prependListener('exit', () => {
        if ((process as { electronApp?: ElectronChild }).electronApp === child) {
          delete (process as unknown as Record<string, unknown>).electronApp;
        }
      });
    })
    .catch(error => {
      console.error('[shellbench] Electron 启动失败：', error);
    });
}

export default defineConfig({
  root: 'src',
  base: './',
  css: {
    postcss: { plugins: [tailwindcss(), autoprefixer()] },
  },
  build: {
    outDir: '../dist',
    emptyOutDir: true,
    // 多页：主壳 index + D23 自绘菜单弹窗 menu-popup（产物 dist/menu-popup.html）
    rollupOptions: {
      input: {
        main: at('./src/index.html'),
        'menu-popup': at('./src/menu-popup.html'),
      },
    },
  },
  plugins: [
    react(),
    electron([
      {
        entry: at('./electron/main.ts'),
        onstart({ startup }) {
          queueStartup(startup);
        },
        vite: {
          build: {
            outDir: at('./dist-electron'),
            emptyOutDir: false,
            lib: {
              entry: at('./electron/main.ts'),
              formats: ['es'],
              fileName: () => 'main.mjs',
            },
            rollupOptions: {
              external: ['electron', 'electron-updater', '@homebridge/node-pty-prebuilt-multiarch'],
              output: {
                // 单文件主进程包：watch+reload 下多 chunk 可能出现"新入口已写、
                // 依赖 chunk 未落盘"的解析竞态，一个文件就没有这个问题。
                codeSplitting: false,
              },
            },
          },
        },
      },
      {
        entry: at('./preload.ts'),
        onstart({ startup }) {
          queueStartup(startup);
        },
        vite: {
          build: {
            outDir: at('./dist-electron'),
            emptyOutDir: false,
            lib: {
              entry: at('./preload.ts'),
              formats: ['cjs'],
              fileName: () => 'preload.cjs',
            },
            rollupOptions: {
              external: ['electron'],
            },
          },
        },
      },
    ]),
  ],
});
