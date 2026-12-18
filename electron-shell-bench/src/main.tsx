import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './pages/index.ts'; // 业务页面注册（渲染端业务接入点，须在 render 前求值）
import './index.css';

const container = document.getElementById('root');
if (!container) throw new Error('shellbench: 找不到 #root 挂载点');

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
