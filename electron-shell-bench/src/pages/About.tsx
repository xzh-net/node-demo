// 静态页 2：多页面路由证明 + 项目说明。
// 与首页共存于同一 index.html，通过 hash（#/about）切换——
// 这正是导航钉死安全控制下唯一允许的页面切换方式（决议 D2）。

import type { ReactNode } from 'react';
import { Logo } from '../components/Logo.tsx';

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200/80 bg-white p-5 shadow-card dark:border-white/10 dark:bg-graphite-800 dark:shadow-card-dark">
      <h2 className="mb-2 text-sm font-semibold text-graphite dark:text-slate-100">{title}</h2>
      <div className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{children}</div>
    </section>
  );
}

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-6">
      <header className="flex items-center gap-4 rounded-xl bg-graphite px-5 py-4 text-white shadow-card">
        <Logo size={38} />
        <div>
          <h1 className="text-base font-semibold tracking-tight">关于 ShellBench</h1>
          <p className="mt-0.5 text-xs text-white/60">
            业务无关的通用 Electron 桌面应用壳，为后续项目扩展提供基础底座
          </p>
        </div>
      </header>

      <Card title="壳提供什么">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>生命周期：单实例、窗口创建与确定性揭示、全局崩溃捕获与滚动日志</li>
          <li>进程通信：三层 IPC 契约（通道白名单 + 类型映射 + 编译期完备性断言）</li>
          <li>
            安全基线：CSP（dev 响应头 / 生产 shellbench:// 协议头）、导航钉死、发送方鉴权、外链白名单、错误脱敏
          </li>
          <li>配置：sanitize 信任边界、串行写、原子落盘</li>
          <li>表面：混合标签模型（web 视图 + feature 路由页）、地址栏归一化、CDP 接缝</li>
          <li>商用补齐：窗口状态持久化、splash、托盘、菜单、更新器、自绘窗口按钮</li>
        </ul>
      </Card>

      <Card title="这个演示页证明什么">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>单文档 hash 路由在导航钉死策略下正常工作（本页即是 #/about）</li>
          <li>React 渲染骨架、Tailwind 样式（含暗色主题）、错误边界均已挂载</li>
          <li>返回首页可看到 IPC 读写与事件推送的实际数据；「设置」页验证分类导航与控件</li>
        </ul>
      </Card>

      <Card title="深入阅读">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <code className="rounded bg-slate-100 px-1 font-mono text-xs dark:bg-white/10">docs/设计文档.md</code>
            ——完整设计与决策记录（D1–D6）
          </li>
          <li>
            <code className="rounded bg-slate-100 px-1 font-mono text-xs dark:bg-white/10">docs/DESIGN.md</code>
            ——壳架构与移植指南
          </li>
          <li>
            <code className="rounded bg-slate-100 px-1 font-mono text-xs dark:bg-white/10">docs/DEVELOPMENT.md</code>
            ——开发规范
          </li>
        </ul>
      </Card>
    </div>
  );
}
