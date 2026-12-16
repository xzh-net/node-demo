// 壳边界守护测试：electron/shell/ 内的相对 import 只允许落在
// electron/shell/ 或 shared/ 之内——壳的业务无关性由这里做最终裁决
// （ESLint no-restricted-imports 是第一道防线，这里是不依赖 lint 配置的兜底）。

import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

const projectRoot = process.cwd();
const shellRoot = join(projectRoot, 'electron', 'shell');
const sharedRoot = join(projectRoot, 'shared');

async function collectTypeScriptFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const fullPath = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectTypeScriptFiles(fullPath)));
    } else if (entry.name.endsWith('.ts') && !entry.name.endsWith('.test.ts')) {
      files.push(fullPath);
    }
  }
  return files;
}

function normalize(path: string): string {
  return resolve(path).split(sep).join('/');
}

function isInside(child: string, parent: string): boolean {
  const fromParent = relative(normalize(parent), normalize(child));
  return fromParent === '' || (!fromParent.startsWith('..') && !fromParent.includes('/../'));
}

const IMPORT_PATTERN = /(?:from\s+|import\s*\(\s*)['"]([^'"]+)['"]/g;

describe('壳边界（electron/shell 零业务依赖）', () => {
  it('所有 shell 源文件的相对 import 都解析到 shell/ 或 shared/ 内', async () => {
    const files = await collectTypeScriptFiles(shellRoot);
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of files) {
      const source = await readFile(file, 'utf8');
      for (const match of source.matchAll(IMPORT_PATTERN)) {
        const specifier = match[1];
        if (!specifier.startsWith('.')) continue; // node_modules（electron 等）不在管辖内
        const resolved = resolve(dirname(file), specifier);
        if (!isInside(resolved, shellRoot) && !isInside(resolved, sharedRoot)) {
          violations.push(
            `${relative(projectRoot, file)} → ${specifier}（解析到 ${relative(projectRoot, resolved)}）`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });
});
