import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'public', 'icons');

const CRC_TABLE = new Int32Array(256);
for (let n = 0; n < 256; n += 1) {
  let value = n;
  for (let k = 0; k < 8; k += 1) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  CRC_TABLE[n] = value;
}

function crc32(buffer) {
  let crc = -1;
  for (const byte of buffer) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    signature,
    chunk('IHDR', header),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function hex(value) {
  return [
    Number.parseInt(value.slice(1, 3), 16),
    Number.parseInt(value.slice(3, 5), 16),
    Number.parseInt(value.slice(5, 7), 16),
  ];
}

const BG = hex('#08070a');
const BG_GLOW = hex('#1b1230');
const PURPLE = hex('#8b5cf6');
const LIGHT = hex('#c4b5fd');

function mix(a, b, t) {
  return a.map((value, index) => value + (b[index] - value) * t);
}

function segmentDistance(x, y, ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lengthSquared));
  const px = ax + t * dx;
  const py = ay + t * dy;
  return Math.hypot(x - px, y - py);
}

function render(size, { badge = false } = {}) {
  const scale = 4;
  const width = size * scale;
  const pixels = Buffer.alloc(width * width * 4);
  const pad = badge ? 0.14 : 0.22;
  const min = pad;
  const max = 1 - pad;
  const bar = (max - min) * 0.17;
  const diagonalWidth = bar * 0.62;

  for (let y = 0; y < width; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const u = (x + 0.5) / width;
      const v = (y + 0.5) / width;
      const inTop = u >= min && u <= max && v >= min && v <= min + bar;
      const inBottom = u >= min && u <= max && v >= max - bar && v <= max;
      const nearDiagonal = segmentDistance(u, v, min, max, max, min) <= diagonalWidth;
      const inZ = inTop || inBottom || nearDiagonal;
      let color;
      if (badge) {
        color = inZ ? [255, 255, 255, 255] : [255, 255, 255, 0];
      } else {
        const dx = u - 0.5;
        const dy = v - 0.52;
        const glow = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) / 0.62);
        const base = mix(BG, BG_GLOW, glow * 0.85);
        const grid = (u * 12) % 1 < 0.012 || (v * 12) % 1 < 0.012 ? 0.035 : 0;
        const gridColor = mix(base, LIGHT, grid);
        color = inZ
          ? [...mix(PURPLE, LIGHT, Math.max(0, 0.55 - v * 0.4)), 255]
          : [...gridColor, 255];
        const dotX = u - 0.8;
        const dotY = v - 0.8;
        if (!inZ && dotX * dotX + dotY * dotY < 0.0024) color = [...LIGHT, 255];
      }
      const offset = (y * width + x) * 4;
      pixels[offset] = Math.round(color[0]);
      pixels[offset + 1] = Math.round(color[1]);
      pixels[offset + 2] = Math.round(color[2]);
      pixels[offset + 3] = Math.round(color[3]);
    }
  }

  const final = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const total = [0, 0, 0, 0];
      for (let sy = 0; sy < scale; sy += 1) {
        for (let sx = 0; sx < scale; sx += 1) {
          const offset = ((y * scale + sy) * width + (x * scale + sx)) * 4;
          for (let channel = 0; channel < 4; channel += 1) total[channel] += pixels[offset + channel];
        }
      }
      const target = (y * size + x) * 4;
      for (let channel = 0; channel < 4; channel += 1) final[target + channel] = Math.round(total[channel] / (scale * scale));
    }
  }
  return final;
}

fs.mkdirSync(output, { recursive: true });
const icons = [
  ['icon-192.png', 192, {}],
  ['icon-512.png', 512, {}],
  ['maskable-192.png', 192, {}],
  ['maskable-512.png', 512, {}],
  ['apple-touch-icon.png', 180, {}],
  ['badge-96.png', 96, { badge: true }],
];
for (const [name, size, options] of icons) {
  const rgba = render(size, options);
  fs.writeFileSync(path.join(output, name), encodePng(size, size, rgba));
  console.log(`[icons] ${name}`);
}
