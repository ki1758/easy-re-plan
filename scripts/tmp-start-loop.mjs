// 원인 찾는 동안만 쓰는 비교 시험: 같은 가상 폰에서 두 설치 파일을 번갈아 여러 번 켜 보고, 앱이 앞에 오는지와 화면이 답하는지 잰다. node scripts/tmp-start-loop.mjs <now.apk> <main.apk> <번호>
import { execSync } from 'node:child_process';
const [now, main, n] = process.argv.slice(2), PKG = 'io.github.ki1758.easyreplan';
const wait = ms => new Promise(r => setTimeout(r, ms));
const adb = (c, t = 60000) => { try { return execSync('adb ' + c, { encoding: 'utf8', maxBuffer: 1e8, timeout: t, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return 'ERR ' + (e.stdout || '') + (e.stderr || e.message); } };
const focus = () => (/mCurrentFocus.*/.exec(adb('shell dumpsys window')) || [''])[0].trim();
const lim = (p, ms, m) => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error('timeout ' + m)), ms))]);
const res = { now: [], main: [] };
async function one(tag, k) {
  adb(`shell am force-stop ${PKG}`); adb('logcat -c'); await wait(400);
  const t0 = Date.now(), am = adb(`shell am start -W -n ${PKG}/.MainActivity`), r = { k, total: +(/TotalTime: (\d+)/.exec(am) || [0, -1])[1], focus: -1, eval: -1, frame: -1, err: '' };
  while (Date.now() - t0 < 15000) { if (focus().includes(PKG)) { r.focus = Date.now() - t0; break; } await wait(250); }
  if (r.focus < 0) r.err = 'focus ' + focus();
  let ws; try {
    const pid = adb(`shell pidof ${PKG}`).trim(); let t;
    for (let i = 0; i < 20 && !t; i++) { adb(`forward tcp:9333 localabstract:webview_devtools_remote_${pid}`); try { t = (await (await fetch('http://127.0.0.1:9333/json', { signal: AbortSignal.timeout(3000) })).json()).find(x => /localhost/.test(x.url)); } catch {} if (!t) await wait(400); }
    if (!t) throw new Error('devtools 없음 pid=' + pid);
    ws = new WebSocket(t.webSocketDebuggerUrl); await lim(new Promise((a, j) => { ws.onopen = a; ws.onerror = j; }), 5000, 'open');
    let id = 0; const w = new Map(); ws.onmessage = e => { const o = JSON.parse(e.data); w.get(o.id)?.(o); };
    const ev = (e, m) => lim(new Promise(a => { w.set(++id, a); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: e, awaitPromise: true, returnByValue: true } })); }), 12000, m);
    let s = Date.now(); await ev('1+1', 'evaluate'); r.eval = Date.now() - s;
    s = Date.now(); await ev(`document.querySelector('#t-plan').click();new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(document.visibilityState))))`, 'frame'); r.frame = Date.now() - s;
  } catch (e) { r.err += ' ' + e.message; }
  try { ws?.close(); } catch {}
  res[tag].push(r); console.log(`${r.err ? 'BAD' : 'ok '} ${tag} ${JSON.stringify(r)}`);
  if (r.err) { for (const c of ['cat /proc/loadavg', 'ps -A | grep -E "webview|easyreplan|sandboxed"', 'dumpsys activity activities | grep -E "ResumedActivity|mFocusedApp" | head -8', `dumpsys window windows | grep -A45 "Window{.*${PKG}/" | grep -E "Window{|mHasSurface|mDrawState|isOnScreen|isVisible" | head -14`, 'logcat -d -v time | grep -vE "GnssLocation|Bluetooth|bt_|wifi|Wifi" | tail -160']) console.log('--- ' + c.slice(0, 50) + '\n' + adb('shell ' + JSON.stringify(c)).trim()); }
}
adb('wait-for-device'); adb('shell settings put global window_animation_scale 0'); adb('shell settings put global hide_error_dialogs 1');
const A = ['now', now], B = ['main', main], order = +n % 2 ? [A, B, B, A] : [B, A, A, B];
await wait(8000); console.log('부하 ' + adb('shell cat /proc/loadavg').trim());
for (const [tag, apk] of order) { console.log(tag, adb(`install -r ${apk}`).trim().split('\n').pop()); for (let k = 0; k < 6; k++) { adb(`shell settings put system font_scale ${k % 2 ? 1.3 : 1}`); await one(tag, k); } }
const sum = t => { const a = res[t], g = a.filter(r => !r.err), md = f => g.map(r => r[f]).sort((x, y) => x - y)[g.length >> 1]; return `${t}: ${a.length}번 중 실패 ${a.length - g.length}, 중앙값 시작 ${md('total')} 앞 ${md('focus')} 답 ${md('eval')} 그림 ${md('frame')}ms`; };
console.log(`::notice title=비교 ${n}::${sum('now')} / ${sum('main')}`);
