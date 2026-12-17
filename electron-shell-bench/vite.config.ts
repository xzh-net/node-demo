import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import electron from 'vite-plugin-electron';
import tailwindcss from 'tailwindcss';
import autoprefixer from 'autoprefixer';

// 壳构建约定（docs/DESIGN.md §构建）：
// - 渲染进程根目录为 src/（index.html 在 src 下），产物输出到 dist/
// - 主进程打包为 ESM 单文件 dist-electron/main.mjs；preload 打包为 CJS（Electron 要求）
// - electron 与 electron-updater 不打包（懒 require 的 CJS，运行时从 node_modules 解析）
const at = (relative: string): string => fileURLToPath(new URL(relative, import.meta.url));

// vite-plugin-electron 的 startup() 默认不串行：多入口各自 build 完都会触发一次，
// 并发 spawn 会竞争单实例锁，输者退出会被插件视为致命错误而拆掉整个 dev server。
// 这里把每次启动排进一条 Promise 链，保证"先杀干净、再拉起来"。
let startChain: Promise<void> = Promise.resolve();
function queueStartup(startup: () => Promise<void>): void {
  startChain = startChain
    .then(async () => {
      // 自愈：上一个 electron 已死但插件仍持有其 pid → startup 内部的
      // taskkill 会抛"找不到进程"并永久卡死启动链（实测）——先清掉死引用。
      const tracked = (process as { electronApp?: { exitCode: number | null; killed: boolean } })
        .electronApp;
      if (tracked && (tracked.exitCode !== null || tracked.killed)) {
        delete (process as unknown as Record<string, unknown>).electronApp;
      }
      await startup();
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
              external: ['electron', 'electron-updater'],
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
