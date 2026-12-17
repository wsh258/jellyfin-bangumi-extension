import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

function cleanDist() {
  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });
}

// CRC32 implementation for valid PNG chunk generation
const crcTable = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function createBadgePng(size) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = size * 0.22;
  const cx = size / 2;
  const cy = size / 2;

  for (let y = 0; y < size; y++) {
    const rowStart = y * (size * 4 + 1);
    raw[rowStart] = 0; // filter none
    for (let x = 0; x < size; x++) {
      const px = rowStart + 1 + x * 4;
      // Rounded rectangle SDF
      const dx = Math.max(Math.abs(x + 0.5 - cx) - (size / 2 - radius), 0);
      const dy = Math.max(Math.abs(y + 0.5 - cy) - (size / 2 - radius), 0);
      const dist = Math.hypot(dx, dy) - radius;
      const alpha = Math.max(0, Math.min(1, 0.5 - dist));

      if (alpha <= 0) {
        raw[px] = 0;
        raw[px + 1] = 0;
        raw[px + 2] = 0;
        raw[px + 3] = 0;
        continue;
      }

      // Diagonal gradient from Bangumi pink (#f09199) to Jellyfin blue (#00a4dc)
      const t = (x + y) / (2 * size);
      let r = Math.round(240 * (1 - t) + 0 * t);
      let g = Math.round(145 * (1 - t) + 164 * t);
      let b = Math.round(153 * (1 - t) + 220 * t);

      // Draw a crisp inner white "B" / play-star motif
      const nx = (x + 0.5) / size;
      const ny = (y + 0.5) / size;
      const inBar = nx >= 0.30 && nx <= 0.40 && ny >= 0.24 && ny <= 0.76;
      const topLoop = Math.hypot((nx - 0.52) / 0.17, (ny - 0.37) / 0.13);
      const botLoop = Math.hypot((nx - 0.54) / 0.19, (ny - 0.62) / 0.14);
      const isLetter =
        inBar ||
        (nx >= 0.38 && topLoop <= 1.0 && topLoop >= 0.48) ||
        (nx >= 0.38 && botLoop <= 1.0 && botLoop >= 0.48);

      if (isLetter) {
        r = 255;
        g = 255;
        b = 255;
      }

      raw[px] = r;
      raw[px + 1] = g;
      raw[px + 2] = b;
      raw[px + 3] = Math.round(alpha * 255);
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', idat),
    makeChunk('IEND', Buffer.alloc(0))
  ]);
}

function copyStaticFiles() {
  fs.copyFileSync(
    path.join(rootDir, 'public', 'manifest.json'),
    path.join(distDir, 'manifest.json')
  );
  const rulesDest = path.join(distDir, 'rules');
  fs.mkdirSync(rulesDest, { recursive: true });
  fs.copyFileSync(
    path.join(rootDir, 'public', 'rules', 'bgm-headers.json'),
    path.join(rulesDest, 'bgm-headers.json')
  );

  const iconsDest = path.join(distDir, 'icons');
  fs.mkdirSync(iconsDest, { recursive: true });
  for (const size of [16, 48, 128]) {
    fs.writeFileSync(path.join(iconsDest, `icon${size}.png`), createBadgePng(size));
  }
}

async function main() {
  cleanDist();

  // 1. Background Service Worker (ES module, single file)
  await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: {
      outDir: distDir,
      emptyOutDir: false,
      target: 'es2022',
      minify: true,
      lib: {
        entry: path.join(rootDir, 'src', 'background', 'index.ts'),
        formats: ['es'],
        fileName: () => 'background.js'
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true
        }
      }
    }
  });

  // 2. Content Script (IIFE, single self-contained file with zero ES imports)
  await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    build: {
      outDir: distDir,
      emptyOutDir: false,
      target: 'es2022',
      minify: true,
      lib: {
        entry: path.join(rootDir, 'src', 'content', 'index.ts'),
        formats: ['iife'],
        name: 'JellyfinBangumiContent',
        fileName: () => 'content.js'
      },
      rollupOptions: {
        output: {
          inlineDynamicImports: true
        }
      }
    }
  });

  // 3. Popup UI
  await build({
    configFile: false,
    publicDir: false,
    logLevel: 'warn',
    root: path.join(rootDir, 'src', 'popup'),
    base: './',
    build: {
      outDir: path.join(distDir, 'popup'),
      emptyOutDir: true,
      target: 'es2022',
      minify: true,
      rollupOptions: {
        input: path.join(rootDir, 'src', 'popup', 'index.html')
      }
    }
  });

  copyStaticFiles();
  console.log('Build complete -> dist/');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
