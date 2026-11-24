import sharp from 'sharp';
import fs from 'fs';
import path from 'path';

const publicDir = path.resolve(process.cwd(), 'public');
const svgPath = path.join(publicDir, 'icon.svg');

async function generateAssets() {
  const svgBuffer = fs.readFileSync(svgPath);

  // 1. icon-192.png (192x192)
  await sharp(svgBuffer)
    .resize(192, 192)
    .png({ compressionLevel: 9 })
    .toFile(path.join(publicDir, 'icon-192.png'));

  // 2. icon-512.png (512x512)
  await sharp(svgBuffer)
    .resize(512, 512)
    .png({ compressionLevel: 9 })
    .toFile(path.join(publicDir, 'icon-512.png'));

  // 3. apple-touch-icon.png (180x180)
  await sharp(svgBuffer)
    .resize(180, 180)
    .png({ compressionLevel: 9 })
    .toFile(path.join(publicDir, 'apple-touch-icon.png'));

  // 4. icon-512-maskable.png (512x512 with ~15% safe zone padding on #18181b background)
  const innerSize = 358; // 512 * 0.70 (15% padding on each side)
  const innerLogo = await sharp(svgBuffer)
    .resize(innerSize, innerSize)
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: 512,
      height: 512,
      channels: 4,
      background: { r: 24, g: 24, b: 27, alpha: 1 }, // #18181b
    },
  })
    .composite([{ input: innerLogo, gravity: 'center' }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(publicDir, 'icon-512-maskable.png'));

  // 5. og-banner.png (1200x630 social preview card)
  const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#18181b" />
        <stop offset="65%" stop-color="#27272a" />
        <stop offset="100%" stop-color="#18181b" />
      </linearGradient>
      <linearGradient id="accent" x1="0%" y1="0%" x2="100%" y2="0%">
        <stop offset="0%" stop-color="#f97316" />
        <stop offset="100%" stop-color="#f59e0b" />
      </linearGradient>
    </defs>
    <rect width="1200" height="630" fill="url(#bg)" />
    <circle cx="1050" cy="120" r="240" fill="#f97316" opacity="0.12" />
    <circle cx="160" cy="520" r="200" fill="#f59e0b" opacity="0.10" />
    <rect x="60" y="60" width="1080" height="510" rx="32" fill="#18181b" stroke="#3f3f46" stroke-width="3" opacity="0.92" />
    <rect x="60" y="60" width="14" height="510" rx="7" fill="url(#accent)" />
    <text x="130" y="195" font-family="sans-serif" font-size="68" font-weight="900" fill="#ffffff">ALAA REKLAM</text>
    <text x="130" y="265" font-family="sans-serif" font-size="38" font-weight="700" fill="#f97316">Digital Printing &amp; Advertising Solutions</text>
    <text x="130" y="340" font-family="sans-serif" font-size="28" font-weight="500" fill="#d4d4d8">Tabela • Kartvizit • Broşür • Etiket • Kurumsal Baskı • Promosyon</text>
    <rect x="130" y="405" width="460" height="66" rx="16" fill="url(#accent)" />
    <text x="165" y="448" font-family="sans-serif" font-size="28" font-weight="800" fill="#ffffff">Mersin, TR • +90 536 061 83 14</text>
    <text x="130" y="520" font-family="sans-serif" font-size="22" font-weight="600" fill="#a1a1aa">Demirtaş, 203. Cad. NO: 133, 33090 Toroslar/Mersin • alaa-reklam.com</text>
  </svg>`;

  const bannerLogo = await sharp(svgBuffer)
    .resize(260, 260)
    .png()
    .toBuffer();

  await sharp(Buffer.from(ogSvg))
    .composite([{ input: bannerLogo, left: 820, top: 185 }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(publicDir, 'og-banner.png'));

  console.log('✅ Generated PWA & OG PNG assets in public/: icon-192.png, icon-512.png, icon-512-maskable.png, apple-touch-icon.png, og-banner.png');
}

generateAssets().catch((err) => {
  console.error('❌ Failed to generate PWA assets:', err);
  process.exit(1);
});
