import fs from 'fs';
import path from 'path';
import zlib from 'zlib';

const distDir = path.join(process.cwd(), 'dist');

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  let files: string[] = [];
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files = files.concat(walk(fullPath));
    } else if (/\.(js|css|svg|html|json)$/i.test(entry.name) && !entry.name.endsWith('.br')) {
      files.push(fullPath);
    }
  }
  return files;
}

const targets = walk(distDir);
let count = 0;

for (const filePath of targets) {
  const raw = fs.readFileSync(filePath);
  if (raw.length < 1024) continue;
  const compressed = zlib.brotliCompressSync(raw, {
    params: {
      [zlib.constants.BROTLI_PARAM_QUALITY]: 6,
      [zlib.constants.BROTLI_PARAM_MODE]: zlib.constants.BROTLI_MODE_TEXT,
    },
  });
  if (compressed.length < raw.length) {
    fs.writeFileSync(`${filePath}.br`, compressed);
    count++;
  }
}

console.log(`✅ [Brotli Pre-Compression] Generated ${count} .br static assets in dist/.`);
