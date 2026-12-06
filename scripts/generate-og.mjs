import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const width = 1200;
const height = 630;
const pixels = Buffer.alloc(width * height * 4);
const glyphs = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'], B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'], D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'], F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'], H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'], J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'], L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'], N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'], P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'], R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'], T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'], V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '10101', '01010'], X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'], Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'], '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'], '.': ['00000', '00000', '00000', '00000', '00000', '00110', '00110'],
  ',': ['00000', '00000', '00000', '00000', '00110', '00110', '00100'], '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ':': ['00000', '00110', '00110', '00000', '00110', '00110', '00000'], '/': ['00001', '00010', '00010', '00100', '01000', '01000', '10000'],
};

function colorAt(x, y, color, alpha = 255) {
  x = Math.round(x);
  y = Math.round(y);
  if (x < 0 || y < 0 || x >= width || y >= height) return;
  const i = (y * width + x) * 4;
  const a = alpha / 255;
  pixels[i] = Math.round(pixels[i] * (1 - a) + color[0] * a);
  pixels[i + 1] = Math.round(pixels[i + 1] * (1 - a) + color[1] * a);
  pixels[i + 2] = Math.round(pixels[i + 2] * (1 - a) + color[2] * a);
  pixels[i + 3] = 255;
}

function rect(x, y, w, h, color, alpha = 255, fill = true) {
  for (let py = Math.floor(y); py < Math.ceil(y + h); py++) {
    for (let px = Math.floor(x); px < Math.ceil(x + w); px++) {
      if (fill || px === Math.floor(x) || px === Math.ceil(x + w) - 1 || py === Math.floor(y) || py === Math.ceil(y + h) - 1) {
        colorAt(px, py, color, alpha);
      }
    }
  }
}

function line(x1, y1, x2, y2, color, alpha = 255) {
  x1 = Math.round(x1);
  y1 = Math.round(y1);
  x2 = Math.round(x2);
  y2 = Math.round(y2);
  const dx = Math.abs(x2 - x1), sx = x1 < x2 ? 1 : -1;
  const dy = -Math.abs(y2 - y1), sy = y1 < y2 ? 1 : -1;
  let error = dx + dy;
  for (;;) {
    colorAt(x1, y1, color, alpha);
    if (x1 === x2 && y1 === y2) break;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x1 += sx; }
    if (twice <= dx) { error += dx; y1 += sy; }
  }
}

function circle(cx, cy, radius, color, alpha = 255) {
  let x = radius, y = 0, error = 1 - radius;
  while (x >= y) {
    for (const [px, py] of [[x, y], [y, x], [-y, x], [-x, y], [-x, -y], [-y, -x], [y, -x], [x, -y]]) colorAt(cx + px, cy + py, color, alpha);
    y++;
    if (error < 0) error += 2 * y + 1;
    else { x--; error += 2 * (y - x + 1); }
  }
}

function text(value, x, y, scale, color, tracking = scale) {
  let cursor = x;
  for (const char of value.toUpperCase()) {
    if (char === ' ') { cursor += 4 * scale; continue; }
    const glyph = glyphs[char];
    if (!glyph) { cursor += 6 * scale; continue; }
    glyph.forEach((row, gy) => [...row].forEach((bit, gx) => {
      if (bit === '1') rect(cursor + gx * scale, y + gy * scale, scale, scale, color);
    }));
    cursor += 5 * scale + tracking;
  }
}

for (let y = 0; y < height; y++) {
  for (let x = 0; x < width; x++) {
    const glow = Math.max(0, 1 - Math.hypot((x - 940) / 550, (y - 270) / 420));
    const i = (y * width + x) * 4;
    pixels[i] = 3 + glow * 4;
    pixels[i + 1] = 6 + glow * 11;
    pixels[i + 2] = 13 + glow * 20;
    pixels[i + 3] = 255;
  }
}
for (let x = 0; x < width; x += 40) line(x, 0, x, height, [34, 211, 238], 12);
for (let y = 0; y < height; y += 40) line(0, y, width, y, [34, 211, 238], 12);
line(64, 72, 1136, 72, [34, 211, 238], 80);

text('VOSSAN', 84, 105, 4, [34, 211, 238], 4);
text('YOUR LIFE, ON A', 84, 220, 5, [240, 249, 255], 3);
text('HEADS-UP DISPLAY.', 84, 270, 5, [240, 249, 255], 3);
text('FREE. PRIVATE. LOCAL-FIRST.', 88, 350, 2, [151, 174, 195], 2);

const cx = 925, cy = 275;
circle(cx, cy, 132, [34, 211, 238], 110);
circle(cx, cy, 94, [34, 211, 238], 180);
circle(cx, cy, 47, [34, 211, 238], 220);
for (const angle of [0, Math.PI / 3, (2 * Math.PI) / 3]) {
  const points = Array.from({ length: 7 }, (_, i) => {
    const a = angle + (Math.PI * 2 * i) / 6;
    return [cx + Math.cos(a) * 72, cy + Math.sin(a) * 72];
  });
  points.forEach((p, i) => line(...p, ...points[(i + 1) % points.length], [34, 211, 238], 170));
}
circle(cx, cy, 7, [240, 249, 255], 255);

const chips = ['LOCAL-FIRST / NO ACCOUNT', 'FREE FOREVER / APACHE-2.0', 'BRING YOUR OWN AI KEY'];
let chipX = 84;
for (const label of chips) {
  const chipWidth = label.length * 17 + 32;
  rect(chipX, 518, chipWidth, 42, [34, 211, 238], 150, false);
  text(label, chipX + 14, 532, 2, [190, 245, 255], 1);
  chipX += chipWidth + 18;
}

function crc32(buffer) {
  let crc = -1;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const name = Buffer.from(type);
  const size = Buffer.alloc(4);
  size.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(Buffer.concat([name, data])));
  return Buffer.concat([size, name, data, checksum]);
}

const scanlines = Buffer.alloc(height * (width * 4 + 1));
for (let y = 0; y < height; y++) pixels.copy(scanlines, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
const header = Buffer.alloc(13);
header.writeUInt32BE(width, 0);
header.writeUInt32BE(height, 4);
header[8] = 8;
header[9] = 6;
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', header),
  chunk('IDAT', zlib.deflateSync(scanlines, { level: 6 })),
  chunk('IEND', Buffer.alloc(0)),
]);
const output = path.join(root, 'public/og/vossan-og.png');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(output, png);
console.log(`Generated ${path.relative(root, output)} (${width}x${height})`);
