// 원인 찾는 동안만 쓰는 진단: 목표가 있는 화면을 여러 번 켜고 새로 읽으며, 화면이 답을 멈추는지 잰다. node scripts/tmp-hang.mjs <apk> <이름>
import { execSync } from 'node:child_process';
const [apk, name] = process.argv.slice(2), PKG = 'io.github.ki1758.easyreplan', KEY = 'replan-planner.v1', t00 = Date.now();
const wait = ms => new Promise(r => setTimeout(r, ms));
const adb = (c, t = 60000) => { try { return execSync('adb ' + c, { encoding: 'utf8', maxBuffer: 1e8, timeout: t, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return 'ERR ' + (e.stdout || '') + (e.stderr || e.message); } }, sh = c => adb('shell ' + JSON.stringify(c)).trim();
const say = s => console.log(`[${((Date.now() - t00) / 1000).toFixed(1)}] ${s}`);
const focus = () => (/mCurrentFocus.*/.exec(adb('shell dumpsys window')) || [''])[0].trim();
const until = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms;) { if (f()) return true; await wait(300); } return false; };
const lim = (p, ms, m) => Promise.race([p, new Promise((_, j) => setTimeout(() => j(new Error('timeout ' + m)), ms))]);
async function phoneOk() { adb('shell am start -W -a android.settings.SETTINGS'); const r = await until(() => focus().includes('com.android.settings'), 15000); adb('shell input keyevent 3'); return r && await until(() => focus().includes('launcher'), 10000); }
let ws, id = 0, w = new Map();
async function conn() { try { ws?.close(); } catch {} w = new Map();
  for (let i = 0; i < 25; i++) { const pid = sh(`pidof ${PKG}`); adb(`forward tcp:9333 localabstract:webview_devtools_remote_${pid}`);
    try { const t = (await (await fetch('http://127.0.0.1:9333/json', { signal: AbortSignal.timeout(3000) })).json()).find(x => /localhost/.test(x.url)); if (t) { ws = new WebSocket(t.webSocketDebuggerUrl); await lim(new Promise((a, j) => { ws.onopen = a; ws.onerror = j; }), 5000, 'open'); ws.onmessage = e => { const o = JSON.parse(e.data); w.get(o.id)?.(o); }; return; } } catch {} await wait(400); }
  throw new Error('연결 못함'); }
const ev = (e, m, ms = 12000) => lim(new Promise(a => { w.set(++id, a); ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: e, awaitPromise: true, returnByValue: true } })); }), ms, m).then(o => o.result?.result?.value);
const FR = 'new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(document.visibilityState))))';
const res = []; let dumped = 0;
async function check(tag) { const r = { tag }; try { let s = Date.now(); r.v = await ev('innerWidth+" "+document.querySelectorAll(".task,.goal").length', 'eval'); r.eval = Date.now() - s;
    for (const t of ['plan', 'prog', 'today']) { s = Date.now(); await ev(`document.querySelector('#t-${t}').click();${FR}`, 'frame ' + t); r[t] = Date.now() - s; } }
  catch (e) { r.err = e.message; }
  res.push(r); say(`${r.err ? 'HANG' : 'ok'} ${JSON.stringify(r)}`);
  if (r.err && dumped++ < 2) { const app = sh(`pidof ${PKG}`); const ren = sh('ps -A | grep sandboxed_process').split('\n').map(l => l.trim().split(/\s+/)[1]);
    console.log('--- top\n' + sh('top -b -n1 -H -m 14')); console.log('--- 앞: ' + focus());
    for (const p of [app, ...ren]) if (p) { const b = sh(`debuggerd -b ${p}`); console.log(`--- bt ${p} ${b.length}\n` + (b.match(/"(?:CrRendererMain|RenderThread|Compositor|main|io\.github[^"]*|.*ThreadPoolForeg.*|VizCompositor.*|CrGpuMain|hwui[^"]*)"[\s\S]*?(?=\n\n|$)/g) || [b.slice(0, 6000)]).map(x => x.split('\n').slice(0, 26).join('\n')).join('\n\n')); }
    console.log('--- log\n' + sh(`logcat -d -v time | grep -iE "easyreplan|chromium|cr_|EGL|gralloc|hwui|OpenGL|swiftshader|goldfish|ANR|Choreographer|libc  " | tail -60`));
    let s = Date.now(); try { say('나중에 답함? ' + await ev('1+1', 'later', 45000) + ' ' + (Date.now() - s)); } catch (e) { say('45초 더 기다려도 ' + e.message); } }
  return !r.err; }
adb('wait-for-device'); adb('root'); await wait(3000); adb('wait-for-device'); sh('settings put global window_animation_scale 0'); sh('settings put global hide_error_dialogs 1');
for (let i = 0; i < 4; i++) { if (i) { say('폰 멈춤, 다시 켬'); adb('reboot'); await wait(8000); adb('wait-for-device'); await until(() => sh('getprop sys.boot_completed') === '1', 120000); adb('root'); await wait(3000); adb('wait-for-device'); } await wait(20000); sh('input keyevent 82'); if (await phoneOk()) break; }
say(adb(`install -r ${apk}`).trim().split('\n').pop());
const open = async f => { sh(`am force-stop ${PKG}`); sh(`settings put system font_scale ${f}`); await wait(500); sh(`am start -W -n ${PKG}/.MainActivity`); await until(() => focus().includes(PKG), 15000); await conn(); };
await open(1);
const seed = `(()=>{const P=window.Plan,t=P.today(),S={books:[],records:[],events:[],seen:t,nagSkip:t,fold:{'p:p':true,'p:h':true,'p:e':true,'t:p':true,'t:h':true,'t:e':true,'g:p':true}};const a=P.make({name:'식물보호기사 실기 기출문제집',unit:'page',from:1,to:300,start:t,end:P.add(t,60),days:[0,1,2,3,4,5,6],fixed:false},t);a.id='b1';a.grp=['자격증','',''];a.tag='자격증';P.sync(a,t);S.books.push(a);S.events.push({id:'e1',name:'필기 시험',date:P.add(t,3),end:'',time:'09:00',link:'b1',memo:'',grp:['','',''],tag:'',done:false});localStorage.setItem('${KEY}',JSON.stringify(S));location.reload()})()`;
try { await ev(seed, 'seed'); } catch (e) { say('seed ' + e.message); } await wait(3000); await check('새로읽기0');
const end = Date.now() + 210e3;
for (let k = 1; Date.now() < end && k <= 24; k++) { try { if (k % 3 === 0) { await ev('location.reload()', 'reload'); await wait(2500); } else { await open(k % 2 ? 1.3 : 1); await wait(k % 4 * 700); } } catch (e) { say('열기 ' + e.message); if (k % 3 === 0) { try { await open(1); } catch {} } } await check((k % 3 ? '켜기' : '새로읽기') + k); if (res.at(-1).err) try { await open(1); } catch {} }
const bad = res.filter(r => r.err), md = f => { const a = res.filter(r => !r.err).map(r => r[f]).sort((x, y) => x - y); return a[a.length >> 1]; };
console.log(`::notice title=진단 ${name}::${res.length}번 중 답 멈춤 ${bad.length} (${bad.map(r => r.tag + ' ' + r.err).join(', ')}) 중앙값 답 ${md('eval')} 계획 ${md('plan')} 진도 ${md('prog')} 오늘 ${md('today')}ms`); process.exit(0);
