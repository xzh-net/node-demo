# node-demo

Node.js / 桌面端技术合集仓库（与 `java-demo`、`python-demo`、`scala-demo` 同一系列）。

每个子目录是一个独立子项目，自带 `package.json`、文档与测试。

> **新会话/AI 协作入口**：先读根目录 [`CLAUDE.md`](./CLAUDE.md)（= [`AGENTS.md`](./AGENTS.md)）——项目定位、当前状态、文档地图、硬约束、发展路径一文齐全。

## 子项目

| 子项目 | 说明 | 状态 |
|---|---|---|
| [`electron-shell-bench/`](./electron-shell-bench) | **ShellBench**——业务无关的通用 Electron 桌面应用壳：生命周期、三层 IPC 契约、安全基线、标签页/内嵌浏览器表面、设置页；为后续项目（AI 辅助 Web 测试等）提供可移植的底座 | P0/P1 已完成 |

## 子项目约定

- 每个子项目独立安装依赖、独立构建：`cd <子项目> && npm install && npm run dev`
- 设计与开发文档放在子项目自己的 `docs/` 下
- 本仓库根目录只放索引与仓库级说明
