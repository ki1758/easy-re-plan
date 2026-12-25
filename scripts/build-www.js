// 웹 파일을 www/ 로 복사해 Capacitor 앱에 넣는다. 앱 코드(app.js 등)는 건드리지 않는다.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = path.join(root, 'www');
const files = ['index.html', 'app.js', 'plan.js', 'backup.js', 'hol.js', 'icon.svg',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'manifest.webmanifest',
  'fonts/black-han-sans.woff2', 'fonts/gaegu-bold.woff2', 'fonts/gowun-dodum.woff2', 'fonts/poor-story.woff2', 'fonts/OFL.txt',
  'paint/slab.webp', 'paint/bar.webp', 'paint/tex.webp', 'paint/edge.webp', 'paint/rim.webp', 'paint/rim-d.webp'];
fs.rmSync(out, { recursive: true, force: true });
for (const d of ['fonts', 'paint']) fs.mkdirSync(path.join(out, d), { recursive: true });
for (const f of files) {
  const src = path.join(root, f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(out, f));
  else { console.error('빠진 파일:', f); process.exit(1); }
}
console.log('www/ 준비 완료');
