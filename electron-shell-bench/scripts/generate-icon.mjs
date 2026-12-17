// 应用图标生成器（零依赖）：按设计稿程序化绘制 256×256 PNG，
// 与渲染端标题栏的 <Logo/> SVG 同源同一套图形语言：
//   圆角方章 + 石墨蓝→信号青渐变 + 两条白色"窗格"横条（上短下长 = 窗口/标签隐喻）
// 用法：node scripts/generate-icon.mjs → assets/icon.png
// electron-builder 的 win.icon 直接吃 PNG（自动转 .ico）。

import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SIZE = 256;
const RADIUS = 56; // 圆角半径（App 图标常规比例）

// 设计 token（与 tailwind.config.ts 保持一致）
const TOP_LEFT = [38, 58, 82]; // #263A52 石墨蓝（左上）
const BOTTOM_RIGHT = [13, 148, 136]; // #0D9488 信号青（右下）
const BAR_COLOR = [255, 255, 255];

function lerp(a, b, t) {
  return Math.round(a + (b - a) * t);
}

function insideRounded(x, y, size, radius) {
  const cx = x < radius ? radius : x >= size - radius ? size - radius - 1 : x;
  const cy = y < radius ? radius : y >= size - radius ? size - radius - 1 : y;
  const dx = x - cx;
  const dy = y - cy;
  return dx * dx + dy * dy <= radius * radius;
}

function drawBar(pixels, y0, height, x0, x1) {
  for (let y = y0; y < y0 + height; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      const offset = (y * SIZE + x) * 4;
      pixels[offset] = BAR_COLOR[0];
      pixels[offset + 1] = BAR_COLOR[1];
      pixels[offset + 2] = BAR_COLOR[2];
      pixels[offset + 3] = 255;
    }
  }
}

function buildPixels() {
  const pixels = Buffer.alloc(SIZE * SIZE * 4);

  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const offset = (y * SIZE + x) * 4;
      if (!insideRounded(x, y, SIZE, RADIUS)) continue; // 圆角外保持全透明
      const t = (x + y) / (2 * (SIZE - 1)); // 对角渐变进度
      pixels[offset] = lerp(TOP_LEFT[0], BOTTOM_RIGHT[0], t);
      pixels[offset + 1] = lerp(TOP_LEFT[1], BOTTOM_RIGHT[1], t);
      pixels[offset + 2] = lerp(TOP_LEFT[2], BOTTOM_RIGHT[2], t);
      pixels[offset + 3] = 255;
    }
  }

  // 窗格：上条短（标签栏）、下条长（内容区）——与标题栏/标签栏/地址栏三段式呼应
  drawBar(pixels, 74, 30, 56, 148); // 上条
  drawBar(pixels, 124, 30, 56, 200); // 下条
  return pixels;
}

function pngChunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeBuffer = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])) >>> 0, 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function encodePng(pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(SIZE, 0);
  ihdr.writeUInt32BE(SIZE, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA

  // 每行前置 filter 0（none）
  const raw = Buffer.alloc(SIZE * (1 + SIZE * 4));
  for (let y = 0; y < SIZE; y += 1) {
    raw[y * (1 + SIZE * 4)] = 0;
    pixels.copy(raw, y * (1 + SIZE * 4) + 1, y * SIZE * 4, (y + 1) * SIZE * 4);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const here = dirname(fileURLToPath(import.meta.url));
const outPath = join(here, '..', 'assets', 'icon.png');
mkdirSync(dirname(outPath), { recursive: true });
writeFileSync(outPath, encodePng(buildPixels()));
console.log(`icon written: ${outPath} (${SIZE}x${SIZE})`);
