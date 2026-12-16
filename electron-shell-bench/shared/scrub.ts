// 出口文本脱敏：任何离开进程边界的消息（IPC 错误、日志行）先过这里。
// 原则：宁可多脱不可漏脱——错误消息是隐蔽的泄密面（堆栈里带 token 的情况很常见）。
// 正则全部使用有界量词，避免灾难性回溯。

interface ScrubRule {
  pattern: RegExp;
  replacement: string;
}

const RULES: readonly ScrubRule[] = [
  {
    // PEM 私钥块（含可能的尾随内容，按块匹配）
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    replacement: '[已脱敏:私钥]',
  },
  {
    // JWT：三段 base64url
    pattern: /\beyJ[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\.[A-Za-z0-9_-]{6,}\b/g,
    replacement: '[已脱敏:JWT]',
  },
  { pattern: /\bsk-[A-Za-z0-9_-]{16,}\b/g, replacement: '[已脱敏:密钥]' },
  { pattern: /\bghp_[A-Za-z0-9]{20,}\b/g, replacement: '[已脱敏:令牌]' },
  { pattern: /\bAKIA[0-9A-Z]{16}\b/g, replacement: '[已脱敏:云密钥]' },
  { pattern: /\bAIza[0-9A-Za-z_-]{30,}\b/g, replacement: '[已脱敏:云密钥]' },
  {
    // Authorization 头风格：Bearer/Bearer xxx
    pattern: /\b[Bb]earer\s+[A-Za-z0-9._~+/=-]{16,}/g,
    replacement: '[已脱敏:凭证]',
  },
  {
    // key=value 形式的敏感对（password/token/secret/apiKey）
    pattern: /\b(password|passwd|token|secret|apiKey|api_key)\s*[=:]\s*"[^"]{4,}"/gi,
    replacement: '$1=[已脱敏]',
  },
];

/** 对任意文本执行全部脱敏规则。 */
export function scrubText(input: string): string {
  let output = input;
  for (const rule of RULES) {
    output = output.replace(rule.pattern, rule.replacement);
  }
  return output;
}
