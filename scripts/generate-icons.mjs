import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'logo.png');

if (!fs.existsSync(source)) {
  throw new Error('logo.png est introuvable à la racine du projet.');
}

const { data, info } = await sharp(source).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = info;
const channels = info.channels;

function alphaAt(x, y) {
  return data[(y * width + x) * channels + (channels - 1)];
}

// Locate visible pixels and separate the emblem (crown + Z) from the text.
const rows = new Uint8Array(height);
let minX = width;
let maxX = -1;
let minY = height;
let maxY = -1;
for (let y = 0; y < height; y += 1) {
  for (let x = 0; x < width; x += 1) {
    if (alphaAt(x, y) > 16) {
      rows[y] = 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
}

if (maxX < 0) throw new Error('logo.png ne contient aucun pixel visible.');

const bands = [];
let bandStart = -1;
for (let y = 0; y <= height; y += 1) {
  const filled = y < height && rows[y] === 1;
  if (filled && bandStart < 0) bandStart = y;
  if (!filled && bandStart >= 0) {
    bands.push({ start: bandStart, end: y - 1 });
    bandStart = -1;
  }
}

const fullRegion = {
  left: minX,
  top: minY,
  width: maxX - minX + 1,
  height: maxY - minY + 1,
};

// The emblem is the first block of rows, above the "ZNK COP" wordmark.
const markLimitY = bands.length > 1 ? bands[1].start : maxY + 1;
let markMinX = width;
let markMaxX = -1;
let markMinY = height;
let markMaxY = -1;
for (let y = minY; y < markLimitY; y += 1) {
  for (let x = minX; x <= maxX; x += 1) {
    if (alphaAt(x, y) > 16) {
      if (x < markMinX) markMinX = x;
      if (x > markMaxX) markMaxX = x;
      if (y < markMinY) markMinY = y;
      if (y > markMaxY) markMaxY = y;
    }
  }
}
const markRegion = {
  left: markMinX,
  top: markMinY,
  width: markMaxX - markMinX + 1,
  height: markMaxY - markMinY + 1,
};

const markBlack = await sharp(source).extract(markRegion).png({ compressionLevel: 9 }).toBuffer();
const markWhite = await sharp(markBlack).negate({ alpha: false }).png({ compressionLevel: 9 }).toBuffer();

function backgroundSvg(size, rounded) {
  const radius = rounded ? Math.round(size * 0.22) : 0;
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      <defs>
        <radialGradient id="g" cx="50%" cy="36%" r="78%">
          <stop offset="0" stop-color="#2a1d14"/>
          <stop offset="0.55" stop-color="#12100e"/>
          <stop offset="1" stop-color="#0b0a09"/>
        </radialGradient>
      </defs>
      <rect width="${size}" height="${size}" rx="${radius}" fill="url(#g)"/>
    </svg>`,
  );
}

async function renderIcon(size, { factor = 0.68, rounded = false } = {}) {
  const logo = await sharp(markWhite)
    .resize({ width: Math.round(size * factor), height: Math.round(size * factor), fit: 'inside' })
    .png()
    .toBuffer();
  const meta = await sharp(logo).metadata();
  return sharp(backgroundSvg(size, rounded))
    .composite([
      {
        input: logo,
        left: Math.round((size - meta.width) / 2),
        top: Math.round((size - meta.height) / 2),
      },
    ])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

async function renderBadge(size) {
  const logo = await sharp(markWhite)
    .resize({ width: Math.round(size * 0.86), height: Math.round(size * 0.86), fit: 'inside' })
    .png()
    .toBuffer();
  const meta = await sharp(logo).metadata();
  return sharp({
    create: { width: size, height: size, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
  })
    .composite([
      {
        input: logo,
        left: Math.round((size - meta.width) / 2),
        top: Math.round((size - meta.height) / 2),
      },
    ])
    .png({ compressionLevel: 9 })
    .toBuffer();
}

async function renderFaviconIco(sizes = [16, 32, 48]) {
  const images = [];
  for (const size of sizes) {
    images.push({
      size,
      buffer: await renderIcon(size, { factor: 0.78, rounded: true }),
    });
  }
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  const entries = [];
  let offset = 6 + 16 * images.length;
  for (const image of images) {
    const entry = Buffer.alloc(16);
    entry.writeUInt8(image.size >= 256 ? 0 : image.size, 0);
    entry.writeUInt8(image.size >= 256 ? 0 : image.size, 1);
    entry.writeUInt8(0, 2);
    entry.writeUInt8(0, 3);
    entry.writeUInt16LE(1, 4);
    entry.writeUInt16LE(32, 6);
    entry.writeUInt32LE(image.buffer.length, 8);
    entry.writeUInt32LE(offset, 12);
    entries.push(entry);
    offset += image.buffer.length;
  }
  return Buffer.concat([header, ...entries, ...images.map((image) => image.buffer)]);
}

async function write(relative, buffer) {
  const output = path.join(root, relative);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, buffer);
  console.log(`[icons] ${relative} (${buffer.length} bytes)`);
}

// Logo mark displayed in the interface (black on transparent, inverted in CSS for dark theme).
const markOut = await sharp(markBlack).resize({ height: 256 }).png({ compressionLevel: 9 }).toBuffer();
await write('public/logo-mark.png', markOut);

const targets = [
  ['public/logo.png', 512, { factor: 0.68 }],
  ['public/icons/icon-192.png', 192, { factor: 0.68 }],
  ['public/icons/icon-512.png', 512, { factor: 0.68 }],
  ['public/icons/maskable-192.png', 192, { factor: 0.56 }],
  ['public/icons/maskable-512.png', 512, { factor: 0.56 }],
  ['public/icons/apple-touch-icon.png', 180, { factor: 0.68 }],
  ['public/icons/favicon-32.png', 32, { factor: 0.76, rounded: true }],
  ['desktop/build/icon.png', 512, { factor: 0.68 }],
];

for (const [relative, size, options] of targets) {
  await write(relative, await renderIcon(size, options));
}

await write('public/icons/badge-96.png', await renderBadge(96));
await write('public/favicon.ico', await renderFaviconIco());

console.log(`[icons] full logo ${fullRegion.width}x${fullRegion.height}, emblem ${markRegion.width}x${markRegion.height}`);
