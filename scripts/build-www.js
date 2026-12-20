// 웹 파일을 www/ 로 복사해 Capacitor 앱에 넣는다. 앱 코드(app.js 등)는 건드리지 않는다.
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const out = path.join(root, 'www');
const files = ['index.html', 'app.js', 'plan.js', 'backup.js', 'icon.svg',
  'icon-192.png', 'icon-512.png', 'apple-touch-icon.png', 'manifest.webmanifest'];
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out);
for (const f of files) {
  const src = path.join(root, f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(out, f));
  else console.warn('없음:', f);
}
console.log('www/ 준비 완료');
