// 设置页手写控件（设计裁决 6B：不用 schema 引擎，控件手写 + catalog 手工维护）。
// 五种控件对应五类设置值；提交策略统一"失焦/回车才发 IPC"（打字过程不打主进程）。

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { isReservedShortcut } from '../../../shared/shortcuts.ts';

/** 设置行（左 label/hint、右 shrink-0 控件）——分类卡片与控件共用的排版原语。 */
export function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-slate-100 py-3 last:border-b-0 dark:border-slate-700/60">
      <div className="min-w-0">
        <div className="text-sm font-medium text-slate-800 dark:text-slate-100">{label}</div>
        {hint && <div className="mt-0.5 text-xs text-slate-400 dark:text-slate-500">{hint}</div>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const inputClass =
  'h-8 w-56 rounded-md border border-slate-200 bg-white px-2.5 text-sm text-graphite outline-none transition-all placeholder:text-slate-400 focus:border-signal-500 focus:ring-2 focus:ring-signal-500/15 dark:border-white/10 dark:bg-graphite-900 dark:text-slate-200 dark:placeholder:text-slate-500';

export function TextControl({
  label,
  hint,
  value,
  placeholder,
  onCommit,
}: {
  label: string;
  hint?: string;
  value: string;
  placeholder?: string;
  onCommit(value: string): void;
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);

  const commit = (): void => {
    if (draft !== value) onCommit(draft);
  };

  return (
    <Row label={label} hint={hint}>
      <input
        type="text"
        spellCheck={false}
        placeholder={placeholder}
        className={inputClass}
        value={draft}
        onChange={event => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={event => {
          if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
        }}
      />
    </Row>
  );
}

export function NumberControl({
  label,
  hint,
  value,
  min,
  max,
  onCommit,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  onCommit(value: number): void;
}) {
  const [draft, setDraft] = useState(String(value));
  useEffect(() => setDraft(String(value)), [value]);

  const commit = (): void => {
    const parsed = Number.parseInt(draft, 10);
    if (Number.isFinite(parsed) && parsed !== value) onCommit(parsed);
    else setDraft(String(value)); // 非法输入回弹
  };

  return (
    <Row label={label} hint={hint}>
      <input
        type="number"
        min={min}
        max={max}
        className={`${inputClass} w-24`}
        value={draft}
        onChange={event => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={event => {
          if (event.key === 'Enter') (event.target as HTMLInputElement).blur();
        }}
      />
    </Row>
  );
}

export function BoolControl({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange(value: boolean): void;
}) {
  return (
    <Row label={label} hint={hint}>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`relative h-5 w-9 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40 ${
          checked ? 'bg-signal-600' : 'bg-slate-300 dark:bg-white/15'
        }`}
        onClick={() => onChange(!checked)}
      >
        <span
          className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-all ${
            checked ? 'left-[18px]' : 'left-0.5'
          }`}
        />
      </button>
    </Row>
  );
}

export function EnumControl<T extends string>({
  label,
  hint,
  value,
  options,
  onChange,
}: {
  label: string;
  hint?: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string }>;
  onChange(value: T): void;
}) {
  return (
    <Row label={label} hint={hint}>
      <div className="flex gap-1.5">
        {options.map(option => (
          <button
            key={option.value}
            type="button"
            className={`h-8 rounded-md border px-3 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal-500/40 ${
              value === option.value
                ? 'border-signal-600 bg-signal-600 text-white'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:border-white/10 dark:bg-graphite-900 dark:text-slate-300'
            }`}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </Row>
  );
}

/** 快捷键录制：点击进入录制态，按下组合键提交，Esc 取消。
 *  壳保留键位（F12 / Ctrl+Shift+I，见 shared/shortcuts.ts）在此拒绝并提示——
 *  冲突在录入时暴露，而不是运行时被 devtools 静默吃掉。 */
export function ShortcutControl({
  label,
  hint,
  value,
  onCommit,
}: {
  label: string;
  hint?: string;
  value: string;
  onCommit(value: string): void;
}) {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!listening) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      event.preventDefault();
      event.stopPropagation();
      if (event.key === 'Escape') {
        setListening(false);
        return;
      }
      if (['Control', 'Shift', 'Alt', 'Meta'].includes(event.key)) return;

      const parts: string[] = [];
      if (event.ctrlKey) parts.push('Ctrl');
      if (event.metaKey) parts.push('Meta');
      if (event.altKey) parts.push('Alt');
      if (event.shiftKey) parts.push('Shift');
      parts.push(event.key.length === 1 ? event.key.toUpperCase() : event.key);
      const combo = parts.join('+');
      setListening(false);

      if (isReservedShortcut(combo)) {
        setError(`「${combo}」被壳保留（开发者工具），请换其他键位`);
        return;
      }
      setError(null);
      if (combo !== value) onCommit(combo);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [listening, value, onCommit]);

  return (
    <Row label={label} hint={hint}>
      <div className="flex flex-col items-end gap-1">
        <button
          ref={buttonRef}
          type="button"
          className={`h-8 min-w-32 rounded-md border px-3 font-mono text-xs transition-colors focus-visible:outline-none ${
            listening
              ? 'border-signal-500 bg-signal-50 text-signal-700 ring-2 ring-signal-500/20 dark:bg-signal-400/10 dark:text-signal-400'
              : 'border-slate-200 bg-white text-slate-600 hover:border-slate-400 dark:border-white/10 dark:bg-graphite-900 dark:text-slate-300'
          }`}
          onClick={() => setListening(current => !current)}
        >
          {listening ? '按下组合键…（Esc 取消）' : value}
        </button>
        {error && <span className="max-w-56 text-right text-xs text-red-500">{error}</span>}
      </div>
    </Row>
  );
}
