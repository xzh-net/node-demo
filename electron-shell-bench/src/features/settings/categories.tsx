// 设置页六分类内容（D9，maru 式分区卡片）：
// - 外观 / 应用 = 壳真实设置（原 窗口/更新/浏览器/快捷键 分区的控件全部迁入「应用」）
// - 编辑器 / 终端 / 数据与存储 / 关于 = 占位样子：本地状态即全部语义，不发 IPC，
//   按钮类只留 title 提示——业务接入时替换为真实接线，组件骨架与排版不动
// - 布局：Section 卡片（圆角边框 + 行分隔）内左 label/hint、右 shrink-0 控件

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Check, Minus, Plus } from 'lucide-react';
import { ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, type AppSettings, type SettingsPatch } from '../../../shared/settings.ts';
import { SIGNALS, SURFACES } from '../../../shared/palette.ts';
import type { AppInfo } from '../../../shared/ipc-map.ts';
import { reportIpcError } from '../shell/errors.ts';
import {
  BoolControl,
  EnumControl,
  NumberControl,
  Row,
  ShortcutControl,
  TextControl,
} from './controls.tsx';
import { useSettingsStore } from './store.ts';

export interface CategoryProps {
  settings: AppSettings;
  update(patch: SettingsPatch): void;
}

function Section({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <section className="mb-4 max-w-xl overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-card dark:border-white/10 dark:bg-graphite-800 dark:shadow-card-dark">
      {title && (
        <header className="border-b border-slate-100 px-4 py-2.5 text-[11px] font-medium uppercase tracking-wider text-slate-400 dark:border-slate-700/60 dark:text-slate-500">
          {title}
        </header>
      )}
      <div className="px-4">{children}</div>
    </section>
  );
}

/** 数值步进器：传 onChange = 受控接线（D18 界面缩放，值来自 settings）；
 *  不传 = 占位（本地状态，不发 IPC）——编辑器/终端字号等占位字段用 */
function Stepper({
  label,
  hint,
  value,
  min,
  max,
  step = 1,
  suffix,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  suffix?: string;
  onChange?: (value: number) => void;
}) {
  const controlled = onChange !== undefined;
  const [local, setLocal] = useState(value);
  const current = controlled ? value : local;
  const clamp = (next: number): void => {
    const clamped = Math.min(max, Math.max(min, next));
    if (controlled) onChange(clamped);
    else setLocal(clamped);
  };
  const stepBtn =
    'flex h-7 w-7 items-center justify-center rounded text-slate-500 transition-colors hover:bg-slate-100 hover:text-graphite disabled:opacity-30 dark:text-slate-400 dark:hover:bg-white/10';
  return (
    <Row label={label} hint={hint}>
      <div className="flex items-center gap-1">
        <button
          type="button"
          aria-label={`减少${label}`}
          className={stepBtn}
          disabled={current <= min}
          onClick={() => clamp(current - step)}
        >
          <Minus size={13} aria-hidden="true" />
        </button>
        <span className="min-w-14 text-center font-mono text-xs tabular-nums text-graphite dark:text-slate-200">
          {current}
          {suffix}
        </span>
        <button
          type="button"
          aria-label={`增加${label}`}
          className={stepBtn}
          disabled={current >= max}
          onClick={() => clamp(current + step)}
        >
          <Plus size={13} aria-hidden="true" />
        </button>
      </div>
    </Row>
  );
}

/** 操作行：传 onClick = 真实接线（D18 起）；不传 = 占位（title 提示、点击 no-op） */
function ActionRow({
  label,
  hint,
  actionLabel,
  danger = false,
  onClick,
}: {
  label: string;
  hint?: string;
  actionLabel: string;
  danger?: boolean;
  onClick?: () => void;
}) {
  return (
    <Row label={label} hint={hint}>
      <button
        type="button"
        title={onClick ? undefined : '占位，待业务接入'}
        className={`h-8 rounded-md border px-3 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40 ${
          danger
            ? 'border-red-200 bg-white text-red-600 hover:border-red-400 dark:border-red-900 dark:bg-graphite-900 dark:text-red-400'
            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:border-white/10 dark:bg-graphite-900 dark:text-slate-300'
        }`}
        onClick={onClick}
      >
        {actionLabel}
      </button>
    </Row>
  );
}

// ── 外观（主题真实接线；调色板/强调色/语言/缩放/字体占位） ──

const ACCENT_SWATCHES = ['signal', 'indigo', 'rose', 'ant', 'douyin', 'google', 'wechat'] as const;

/** 主题调色板色板（整机表面色）——双色斜向拼接预览（135°，左上浅底/右下机身，maru 同款）；
 *  两个色值都取自 shared/palette.ts（唯一来源），组件内无字面量 */
const PALETTE_SWATCHES = ['graphite', 'neutral', 'sand', 'vscode', 'github', 'notion', 'windows'] as const;

/** 人话名（title 提示与读屏；键与 swatch 数组同源，编译器强制同步） */
const PALETTE_LABELS: Record<(typeof PALETTE_SWATCHES)[number], string> = {
  graphite: '石墨蓝',
  neutral: '中性灰',
  sand: '暖沙',
  vscode: 'VS Code',
  github: 'GitHub',
  notion: 'Notion',
  windows: 'Windows 11',
};
const ACCENT_LABELS: Record<(typeof ACCENT_SWATCHES)[number], string> = {
  signal: '信号青',
  indigo: '靛蓝',
  rose: '玫瑰',
  ant: 'Ant 蓝',
  douyin: '抖音红',
  google: 'Google 蓝',
  wechat: '微信绿',
};

/** 占位下拉（原生 select，本地状态不发 IPC）——界面字体等字段用 */
function SelectField({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  value: string;
  options: readonly string[];
  onChange(value: string): void;
}) {
  return (
    <Row label={label} hint={hint}>
      <select
        aria-label={label}
        className="h-8 w-56 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-graphite outline-none transition-all focus:border-signal-500 focus:ring-2 focus:ring-signal-500/15 dark:border-white/10 dark:bg-graphite-900 dark:text-slate-200"
        value={value}
        onChange={event => onChange(event.target.value)}
      >
        {options.map(option => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    </Row>
  );
}

export function AppearanceCategory({ settings, update }: CategoryProps) {
  const [language, setLanguage] = useState('zh');
  return (
    <>
      <Section>
        <EnumControl
          label="主题"
          hint="切换界面明暗外观"
          value={settings.appearance.theme}
          options={[
            { value: 'light', label: '浅色' },
            { value: 'dark', label: '深色' },
            { value: 'system', label: '跟随系统' },
          ]}
          onChange={theme => void update({ appearance: { theme } })}
        />
        <Row
          label="主题调色板"
          hint={`整机表面配色，强调色叠加其上；当前：${PALETTE_LABELS[settings.appearance.palette]}`}
        >
          <div className="flex gap-1.5">
            {PALETTE_SWATCHES.map(id => (
              <button
                key={id}
                type="button"
                aria-label={`调色板 ${id}`}
                aria-pressed={settings.appearance.palette === id}
                title={PALETTE_LABELS[id]}
                className="group flex flex-col items-center gap-1"
                onClick={() => update({ appearance: { palette: id } })}
              >
                <span
                  style={{
                    background: `linear-gradient(180deg, ${SURFACES[id].mist} 50%, ${SURFACES[id].graphite900} 50%)`,
                  }}
                  className={`h-6 w-9 rounded-md border border-slate-200 transition-transform duration-150 group-hover:scale-105 dark:border-white/10 ${
                    settings.appearance.palette === id
                      ? 'ring-2 ring-graphite ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-graphite-800'
                      : ''
                  }`}
                />
                <span
                  className={`text-[9px] leading-none ${
                    settings.appearance.palette === id
                      ? 'font-semibold text-graphite dark:text-slate-100'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {PALETTE_LABELS[id]}
                </span>
              </button>
            ))}
          </div>
        </Row>
        <Row
          label="强调色"
          hint={`重绘激活态、按钮与焦点环；当前：${ACCENT_LABELS[settings.appearance.accent]}`}
        >
          <div className="flex gap-1.5">
            {ACCENT_SWATCHES.map(id => (
              <button
                key={id}
                type="button"
                aria-label={`强调色 ${id}`}
                aria-pressed={settings.appearance.accent === id}
                title={ACCENT_LABELS[id]}
                className="group flex flex-col items-center gap-1"
                onClick={() => update({ appearance: { accent: id } })}
              >
                <span
                  style={{ backgroundColor: SIGNALS[id][500] }}
                  className={`flex h-6 w-6 items-center justify-center rounded-full transition-transform duration-150 group-hover:scale-110 ${
                    settings.appearance.accent === id
                      ? 'ring-2 ring-graphite ring-offset-2 ring-offset-white dark:ring-white dark:ring-offset-graphite-800'
                      : ''
                  }`}
                >
                  {settings.appearance.accent === id && (
                    <Check size={12} strokeWidth={3} className="text-white" aria-hidden="true" />
                  )}
                </span>
                <span
                  className={`text-[9px] leading-none ${
                    settings.appearance.accent === id
                      ? 'font-semibold text-graphite dark:text-slate-100'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {ACCENT_LABELS[id]}
                </span>
              </button>
            ))}
          </div>
        </Row>
        <EnumControl
          label="语言"
          hint="界面显示语言（占位）"
          value={language}
          options={[
            { value: 'zh', label: '中文' },
            { value: 'ja', label: '日本語' },
            { value: 'en', label: 'English' },
          ]}
          onChange={setLanguage}
        />
        <Stepper
          label="界面缩放"
          hint="缩放整个界面（菜单 Ctrl+= 同源）"
          value={settings.appearance.zoom}
          min={ZOOM_MIN}
          max={ZOOM_MAX}
          step={ZOOM_STEP}
          suffix="%"
          onChange={zoom => update({ appearance: { zoom } })}
        />
        <SelectField
          label="界面字体"
          hint="界面显示字体，未设置时回退系统默认"
          // settings.uiFont 空串 = 系统默认（映射到下拉首项显示）
          value={settings.appearance.uiFont === '' ? '系统默认' : settings.appearance.uiFont}
          options={['系统默认', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei UI']}
          onChange={value => update({ appearance: { uiFont: value === '系统默认' ? '' : value } })}
        />
      </Section>
    </>
  );
}

// ── 编辑器（全部占位） ──

export function EditorCategory() {
  const [font, setFont] = useState('');
  const [formatOnSave, setFormatOnSave] = useState('off');
  const [inlineBlame, setInlineBlame] = useState('on');
  return (
    <Section>
      <TextControl
        label="字体"
        hint="编辑器字体族，未设置时回退内置等宽栈（占位）"
        value={font}
        placeholder="JetBrains Mono"
        onCommit={setFont}
      />
      <Stepper label="字号" hint="编辑器字号（占位）" value={13} min={8} max={32} suffix="px" />
      <EnumControl
        label="保存时格式化"
        hint="保存前运行格式化器（占位）"
        value={formatOnSave}
        options={[
          { value: 'off', label: '关' },
          { value: 'on', label: '开' },
        ]}
        onChange={setFormatOnSave}
      />
      <EnumControl
        label="行内 blame"
        hint="显示当前行最近一次提交（占位）"
        value={inlineBlame}
        options={[
          { value: 'off', label: '关' },
          { value: 'on', label: '开' },
        ]}
        onChange={setInlineBlame}
      />
    </Section>
  );
}

// ── 终端（全部占位） ──

export function TerminalCategory({ settings, update }: CategoryProps) {
  return (
    <Section>
      <TextControl
        label="字体"
        hint="终端字体族，留空 = 内置等宽栈"
        value={settings.terminal.fontFamily}
        placeholder="Cascadia Code"
        onCommit={fontFamily => update({ terminal: { fontFamily } })}
      />
      <Stepper
        label="字号"
        hint="终端字号"
        value={settings.terminal.fontSize}
        min={8}
        max={32}
        suffix="px"
        onChange={fontSize => update({ terminal: { fontSize } })}
      />
      <TextControl
        label="默认 shell"
        hint="启动命令：可执行文件或带参数（空格分隔，路径含空格用双引号）；留空 = 自动；仅对新开标签生效"
        value={settings.terminal.shell}
        placeholder="留空 = 自动"
        onCommit={shell => update({ terminal: { shell } })}
      />
    </Section>
  );
}

// ── 应用（原 窗口/更新/浏览器/快捷键 分区控件全部迁入；搜索引擎选项已随 D18 移除） ──

export function ApplicationCategory({ settings, update }: CategoryProps) {
  return (
    <>
      <Section>
        <EnumControl
          label="关闭行为"
          hint="点关闭按钮时：直接退出，或隐藏到托盘常驻"
          value={settings.window.closeBehavior}
          options={[
            { value: 'exit', label: '退出' },
            { value: 'tray', label: '隐藏到托盘' },
          ]}
          onChange={closeBehavior => void update({ window: { closeBehavior } })}
        />
        <BoolControl
          label="启动时自动检查更新"
          hint="需配置更新源后生效；未配置时更新器保持禁用"
          checked={settings.update.autoCheck}
          onChange={autoCheck => void update({ update: { autoCheck } })}
        />
      </Section>
      <Section title="浏览器">
        <TextControl
          label="新标签页地址"
          hint="新标签打开时的地址；留空 = 空白新标签页（仅支持 http/https）"
          value={settings.browser.homepage}
          onCommit={homepage => void update({ browser: { homepage } })}
        />
        <NumberControl
          label="标签数量上限"
          hint="同时可打开的 web 标签数（1–30），超出时新建会被拒绝"
          value={settings.browser.maxTabs}
          min={1}
          max={30}
          onCommit={maxTabs => void update({ browser: { maxTabs } })}
        />
      </Section>
      <Section title="快捷键">
        <ShortcutControl
          label="新建标签页"
          hint="点击后按下组合键录制；Esc 取消"
          value={settings.shortcuts.newTab}
          onCommit={newTab => void update({ shortcuts: { newTab } })}
        />
      </Section>
    </>
  );
}

// ── 数据与存储（重置设置 D18 接线；恢复上次标签/数据文件夹待接） ──

export function DataCategory({ settings, update }: CategoryProps) {
  // 重置 = 行内两步确认（spec §5.4：不弹原生框——e2e 无法关闭，会挂测试）
  const [armed, setArmed] = useState(false);
  const armTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (armTimer.current !== null) window.clearTimeout(armTimer.current);
  }, []);

  const onReset = (): void => {
    if (!armed) {
      setArmed(true);
      armTimer.current = window.setTimeout(() => setArmed(false), 3000);
      return;
    }
    if (armTimer.current !== null) window.clearTimeout(armTimer.current);
    setArmed(false);
    void useSettingsStore.getState().reset().catch(reportIpcError);
  };

  return (
    <>
      <Section>
        <BoolControl
          label="启动时恢复上次标签"
          hint="重新打开上次未关闭的 web 标签（重启后生效；关闭时清除已存会话）"
          checked={settings.browser.restoreTabs}
          onChange={restoreTabs => update({ browser: { restoreTabs } })}
        />
      </Section>
      <Section title="数据">
        <ActionRow
          label="数据文件夹"
          hint="打开存放设置与日志的 userData 目录"
          actionLabel="打开文件夹"
          onClick={() => {
            void window.shellbench
              .invoke('app:open-user-data')
              .then(result => {
                const { ok, error } = result as { ok: boolean; error?: string };
                if (!ok) reportIpcError(new Error(error ?? '打开文件夹失败'));
              })
              .catch(reportIpcError);
          }}
        />
        <ActionRow
          label="重置设置"
          hint="恢复所有设置为默认值，不删除数据"
          actionLabel={armed ? '再次点击确认' : '重置为默认'}
          danger
          onClick={onReset}
        />
      </Section>
    </>
  );
}

// ── 关于（原生对话框全字段的归宿：版本/运行时逐行真实读 app:info；安全静态 + 占位按钮） ──

const monoValue =
  'font-mono text-xs text-slate-600 dark:text-slate-300';

export function AboutCategory() {
  const [info, setInfo] = useState<AppInfo | null>(null);
  useEffect(() => {
    void window.shellbench
      .invoke('app:info')
      .then(result => setInfo(result))
      .catch(() => undefined);
  }, []);
  const value = (text: string | undefined): string => text || '—';

  return (
    <>
      <Section>
        <Row label="版本">
          <span className={monoValue}>v{value(info?.version)}</span>
        </Row>
        <Row label="Electron">
          <span className={monoValue}>{value(info?.electron)}</span>
        </Row>
        <Row label="Chromium">
          <span className={monoValue}>{value(info?.chrome)}</span>
        </Row>
        <Row label="Node.js">
          <span className={monoValue}>{value(info?.node)}</span>
        </Row>
        <Row label="V8">
          <span className={monoValue}>{value(info?.v8)}</span>
        </Row>
        <Row label="操作系统">
          <span className={monoValue}>{value(info?.os)}</span>
        </Row>
        <Row
          label="安全"
          hint="contextIsolation · 沙箱渲染 · safeStorage 密钥"
        >
          <span className="text-xs font-medium text-emerald-600 dark:text-emerald-400">已加固</span>
        </Row>
      </Section>
    </>
  );
}
