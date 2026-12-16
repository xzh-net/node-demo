import { describe, expect, it } from 'vitest';
import { scrubText } from './scrub.ts';
import { toScrubbedMessage } from './to-message.ts';

describe('scrubText', () => {
  it('脱敏 JWT', () => {
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR86';
    expect(scrubText(`token=${jwt}`)).not.toContain('eyJhbGci');
    expect(scrubText(`token=${jwt}`)).toContain('[已脱敏:JWT]');
  });

  it('脱敏 PEM 私钥块', () => {
    const pem = '-----BEGIN PRIVATE KEY-----\nMIIEvQIBADANBg\n-----END PRIVATE KEY-----';
    expect(scrubText(`ctx ${pem} end`)).not.toContain('MIIEvQIBADANBg');
  });

  it('脱敏 sk- 密钥与 Bearer 凭证', () => {
    expect(scrubText('key sk-abcdefghijklmnop1234567890')).toContain('[已脱敏:密钥]');
    expect(scrubText('Authorization: Bearer abcdefghijklmnop1234567890')).toContain('[已脱敏:凭证]');
  });

  it('脱敏 key=value 敏感对', () => {
    expect(scrubText('password="supersecret123"')).toBe('password=[已脱敏]');
  });

  it('普通文本原样保留', () => {
    const text = '构建失败：第 42 行缺少分号（exit code 1）';
    expect(scrubText(text)).toBe(text);
  });
});

describe('toScrubbedMessage', () => {
  it('提取 Error.message 并脱敏', () => {
    const error = new Error('failed with sk-abcdefghijklmnop1234567890 inside');
    const message = toScrubbedMessage(error);
    expect(message).not.toContain('sk-abcdefghijklmnop');
    expect(message).toContain('[已脱敏:密钥]');
  });

  it('压平换行并截断超长消息', () => {
    const message = toScrubbedMessage(new Error(`line1\nline2 ${'x'.repeat(500)}`));
    expect(message).not.toContain('\n');
    expect(message.length).toBeLessThanOrEqual(401);
  });

  it('处理非 Error 值', () => {
    expect(toScrubbedMessage('plain string')).toBe('plain string');
    expect(toScrubbedMessage({ code: 1 })).toBe('{"code":1}');
  });
});
