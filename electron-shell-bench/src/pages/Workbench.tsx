// 工作台：只有当前时间（每秒刷新的居中实时时钟）——无其他功能与内容。
// 页面切换/新建标签/设置等入口都在标签栏与竖栏，工作台不重复提供（去重）。

import { useEffect, useState } from 'react';

export default function WorkbenchPage() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return (
    <div className="flex h-full items-center justify-center p-6 text-center">
      <time
        dateTime={now.toISOString()}
        className="font-mono text-6xl font-semibold tracking-tight tabular-nums text-graphite dark:text-white"
      >
        {now.toLocaleTimeString('zh-CN', { hour12: false })}
      </time>
    </div>
  );
}
