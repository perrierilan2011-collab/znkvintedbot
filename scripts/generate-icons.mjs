import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = path.join(root, 'logo.png');

if (!fs.existsSync(source)) {
  throw new Error('logo.png est introuvable à la racine du projet.');
}

const targets = [
  ['public/logo.png', 512],
  ['public/icons/icon-192.png', 192],
  ['public/icons/icon-512.png', 512],
  ['public/icons/maskable-192.png', 192],
  ['public/icons/maskable-512.png', 512],
  ['public/icons/apple-touch-icon.png', 180],
  ['public/icons/badge-96.png', 96],
  ['public/icons/favicon-32.png', 32],
  ['desktop/build/icon.png', 512],
];

const background = { r: 8, g: 7, b: 10, alpha: 1 };

for (const [relative, size] of targets) {
  const output = path.join(root, relative);
  fs.mkdirSync(path.dirname(output), { recursive: true });
  await sharp(source)
    .trim({ background, threshold: 14 })
    .resize(size, size, { fit: 'contain', background })
    .flatten({ background })
    .png({ compressionLevel: 9 })
    .toFile(output);
  console.log(`[icons] ${relative} (${size}x${size})`);
}
