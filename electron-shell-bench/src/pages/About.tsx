// 静态页 2：多页面路由证明 + 项目说明。
// 与首页共存于同一 index.html，通过 hash（#/about）切换——
// 这正是导航钉死安全控制下唯一允许的页面切换方式（决议 D2）。

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl p-6">
      <header className="mb-4">
        <h1 className="text-lg font-semibold text-slate-900 dark:text-slate-100">关于 ShellBench</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          业务无关的通用 Electron 桌面应用壳，为后续项目扩展提供基础底座。
        </p>
      </header>

      <div className="space-y-4 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
        <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-800">
          <h2 className="mb-2 font-semibold text-slate-900 dark:text-slate-100">壳提供什么</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>生命周期：单实例、窗口创建与确定性揭示、全局崩溃捕获与滚动日志</li>
            <li>进程通信：三层 IPC 契约（通道白名单 + 类型映射 + 编译期完备性断言）</li>
            <li>安全基线：CSP（dev 响应头 / 生产 shellbench:// 协议头）、导航钉死、发送方鉴权、外链白名单、错误脱敏</li>
            <li>配置：sanitize 信任边界、串行写、原子落盘</li>
            <li>表面：混合标签模型（web 视图 + feature 路由页）、地址栏归一化、CDP 接缝</li>
            <li>商用补齐：窗口状态持久化、splash、托盘、菜单、更新器、自绘窗口按钮</li>
          </ul>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-800">
          <h2 className="mb-2 font-semibold text-slate-900 dark:text-slate-100">这个演示页证明什么</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>单文档 hash 路由在导航钉死策略下正常工作（本页即是 #/about）</li>
            <li>React 渲染骨架、Tailwind 样式（含暗色主题）、错误边界均已挂载</li>
            <li>返回首页可看到 IPC 读写与事件推送的实际数据；「设置」页验证分类导航与控件</li>
          </ul>
        </section>

        <section className="rounded-lg border border-slate-200 bg-white p-5 dark:border-slate-700 dark:bg-slate-800">
          <h2 className="mb-2 font-semibold text-slate-900 dark:text-slate-100">深入阅读</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-700">docs/设计文档.md</code>
              ——完整设计与决策记录（D1–D6）
            </li>
            <li>
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-700">docs/DESIGN.md</code>
              ——壳架构与移植指南
            </li>
            <li>
              <code className="rounded bg-slate-100 px-1 dark:bg-slate-700">docs/DEVELOPMENT.md</code>
              ——开发规范
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
