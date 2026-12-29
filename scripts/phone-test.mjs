// 가상 안드로이드 폰에 APK를 설치해 휴대폰에서만 볼 수 있는 것(뒤로 가기, 화면 폭, 글자 확대)을 확인. node scripts/phone-test.mjs <apk>
import { execSync } from 'node:child_process';
const [apk] = process.argv.slice(2), PKG = 'io.github.ki1758.easyreplan', KEY = 'replan-planner.v1';
const lines = []; let bad = 0, pid = '';
const log = s => { console.log(s); lines.push(s); };
const ok = (n, c, x = '') => { if (!c && pid && adb(`shell pidof ${PKG}`).trim() !== pid) throw new Error('앱이 꺼짐: ' + n); if (!c) bad++; log(`${c ? 'OK' : 'FAIL'} ${n} ${x}`.trim()); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const adb = c => { try { return execSync('adb ' + c, { encoding: 'utf8', maxBuffer: 1e8, timeout: 90000, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return 'ERR ' + (e.stdout || '') + (e.stderr || e.message); } };
const focus = () => (/mCurrentFocus.*/.exec(adb('shell dumpsys window')) || [''])[0].trim();
const front = () => focus().includes(PKG);
const until = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms;) { if (f()) return true; await wait(500); } return false; };
// 가상 폰이 켜질 때부터 화면 전환이 멈춰 있으면 어떤 앱을 열어도 홈 화면이 앞에 남는다(12-25 진단: 우리 앱을 설치하기 전의 '설정' 앱도 똑같이 멈춤, 8대 중 2대).
// 그래서 '설정' 앱으로 폰부터 확인하고, 폰이 멈췄을 때만 다시 켠다. 폰은 멀쩡한데 우리 앱만 못 뜨면 실패로 센다.
async function phoneOk() { adb('shell am start -W -a android.settings.SETTINGS'); const r = await until(() => focus().includes('com.android.settings'), 15000); adb('shell input keyevent 3'); return r && await until(() => focus().includes('launcher'), 10000); }
async function ready(reboot) {
  for (let i = 0; i < 4; i++) {
    if (i || reboot) { log('가상 폰 화면 전환이 멈춰서 다시 켬'); adb('reboot'); await wait(8000); adb('wait-for-device'); await until(() => adb('shell getprop sys.boot_completed').trim() === '1', 120000); }
    await wait(20000); adb('shell input keyevent 82'); adb('shell settings put global hide_error_dialogs 1'); adb('shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS');
    if (await phoneOk()) return;
  }
  throw new Error('가상 폰이 준비되지 않음(앱과 상관없음) ' + focus());
}
// 가상 폰은 켠 뒤 2분쯤까지 구글 서비스가 스스로 다시 켜지고, 그때 열려 있던 앱이 같이 꺼지거나 답을 멈춘다(12-25: v30·v31·색 계산만 바꾼 v31이 똑같이 5대 중 2대, 다시 열면 정상).
// 그래서 앱이 꺼지거나 답이 끊긴 때만 처음부터 다시 하고 까닭을 남긴다. 앱 오류로 꺼진 것(CRASH·ANR)과 확인 항목이 틀린 것은 다시 하지 않고 실패.
const why = () => { const t = adb(`shell dumpsys activity exit-info ${PKG}`); return ((/reason=.*/.exec(t) || ['꺼진 기록 없음'])[0].slice(0, 90) + ' ' + (/description=.*/.exec(t) || [''])[0].slice(0, 160)).trim(); };
let ws, id = 0; const wtg = new Map(), jsErr = [];
const cdp = (method, params = {}, ms = 40000) => new Promise((r, j) => { const n = ++id; wtg.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); setTimeout(() => j(new Error('timeout ' + method)), ms); });
const ev = async e => { const r = await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; };
async function start() {
  pid = ''; adb(`shell am start -W -n ${PKG}/.MainActivity`); await wait(4000); const f = await until(front, 15000); if (!f && !await phoneOk()) { await ready(true); throw new Error('가상 폰 화면이 멈춤'); } ok('앱이 맨 앞에 있음', f, focus());
  if (ws) try { ws.close(); } catch {}
  for (let i = 0; i < 40; i++) {
    pid = adb(`shell pidof ${PKG}`).trim();
    if (/^\d+$/.test(pid)) { adb(`forward tcp:9333 localabstract:webview_devtools_remote_${pid}`); try {
      const t = (await (await fetch('http://127.0.0.1:9333/json', { signal: AbortSignal.timeout(5000) })).json()).find(x => /localhost/.test(x.url));
      if (t) { ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        ws.onmessage = e => { const o = JSON.parse(e.data); if (o.id) { wtg.get(o.id)?.(o); wtg.delete(o.id); } else if (o.method === 'Runtime.exceptionThrown') jsErr.push(o.params.exceptionDetails.exception?.description || o.params.exceptionDetails.text); };
        await cdp('Runtime.enable', {}, 10000); await wait(1500); await cdp('Runtime.evaluate', { expression: '1+1' }, 10000); return; }
    } catch (e) { console.log(`연결 다시 ${i}: ${e.message}`); try { ws?.close(); } catch {} } }
    await wait(1500);
  }
  throw new Error('WebView에 연결하지 못함');
}
const click = s => ev(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(!e)throw new Error('없음 '+${JSON.stringify(s)});e.click()})()`);
const back = async () => { adb('shell input keyevent 4'); await wait(900); };
const at = t => ev(`!!document.querySelector('#t-${t}[aria-current=page]')&&!document.querySelector('#main .back')`);
const wide = () => ev(`(()=>{const W=innerWidth;return [...document.querySelectorAll('#main *,header *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>W+1&&!e.closest('.scroll')}).length+(document.documentElement.scrollWidth>W?1000:0)})()`);
const timer = setTimeout(() => { bad++; log('FAIL 시간 초과'); done(); }, 14 * 60e3);
function done() { clearTimeout(timer); console.log(`::${bad ? 'error' : 'notice'} title=가상 휴대폰 시험::${lines.join('%0A')}`); process.exit(bad ? 1 : 0); }
async function run() {
  await start();
  log(await ev(`navigator.userAgent.match(/Android \\d+/)[0]+' '+navigator.userAgent.match(/Chrome\\/\\d+/)[0]+' '+innerWidth+'x'+innerHeight+' x'+devicePixelRatio+' '+document.documentElement.dataset.ui`));
  // 목표 하나와 연결된 일정 하나
  await ev(`(()=>{const P=window.Plan,t=P.today(),S={books:[],records:[],events:[],seen:t,nagSkip:t,fold:{'p:p':true,'p:h':true,'p:e':true,'t:p':true,'t:h':true,'t:e':true,'g:p':true}};const a=P.make({name:'식물보호기사 실기 기출문제집',unit:'page',from:1,to:300,start:t,end:P.add(t,60),days:[0,1,2,3,4,5,6],fixed:false},t);a.id='b1';a.grp=['자격증','',''];a.tag='자격증';P.sync(a,t);S.books.push(a);S.events.push({id:'e1',name:'필기 시험',date:P.add(t,3),end:'',time:'09:00',link:'b1',memo:'',grp:['','',''],tag:'',done:false});localStorage.setItem('${KEY}',JSON.stringify(S));location.reload()})()`);
  await wait(3000);
  for (const f of ['slab', 'slab-d', 'rim', 'mrim', 's1', 's2', 's3', 'l3', 'ms1', 'ml3']) ok(`물감 그림 ${f}`, await ev(`new Promise(r=>{const i=new Image();i.onload=()=>r(i.naturalWidth>0);i.onerror=()=>r(false);i.src='paint/${f}.webp'})`));
  const ins = await ev(`(()=>{const h=document.querySelector('header').getBoundingClientRect(),l=document.querySelector('.logo').getBoundingClientRect(),n=document.querySelector('nav').getBoundingClientRect(),d=document.createElement('div');d.style.cssText='position:fixed;padding:env(safe-area-inset-top) 0 env(safe-area-inset-bottom)';document.body.append(d);const c=getComputedStyle(d),o={top:parseFloat(c.paddingTop),bottom:parseFloat(c.paddingBottom),logo:l.top,navBtn:document.querySelector('nav button').getBoundingClientRect().bottom,H:innerHeight};d.remove();return o})()`);
  ok('상태 표시줄·아래 막대에 가리지 않음', ins.logo >= ins.top && ins.navBtn <= ins.H - ins.bottom + 1, JSON.stringify(ins));
  for (const v of ['plan', 'prog', 'rec', 'set', 'today']) { await click('#t-' + v); await wait(300); ok(`${v} 화면 폭`, await wide() === 0, String(await wide())); }
  for (const v of ['plan', 'prog', 'rec', 'set']) { await click('#t-' + v); await back(); ok(`뒤로 가기: ${v} → 오늘`, await at('today') && front(), focus()); }
  await click('#t-prog'); await ev(`[...document.querySelectorAll('#main button')].find(e=>e.textContent.trim()==='모두 펼치기')?.click()`); await click('#main button.nm'); await wait(300); ok('목표 상세 폭', await wide() === 0); await back(); ok('뒤로 가기: 목표 상세 → 진도', await at('prog') && front(), focus());
  await click('#t-plan'); await click('#add'); await back(); ok('뒤로 가기: 새 목표 → 계획', await at('plan') && front(), focus());
  await click('#t-today'); await back(); await wait(800); ok('뒤로 가기: 오늘 → 홈', !front());
  await start(); ok('다시 열면 기록 그대로', await ev(`JSON.parse(localStorage['${KEY}']).books.length===1`));
  adb('shell settings put system font_scale 1.3'); await wait(1500); adb(`shell am force-stop ${PKG}`); await start();
  for (const v of ['plan', 'prog', 'today']) { await click('#t-' + v); await wait(300); ok(`글자 크게(1.3배) ${v} 폭`, await wide() === 0, String(await wide())); }
  const gap = await ev(`(()=>{const g=document.querySelector('.ring').getBoundingClientRect();return [...document.querySelectorAll('.day-hd h1,.clock')].filter(e=>{const r=document.createRange();r.selectNodeContents(e);const t=r.getBoundingClientRect();return t.right>g.left&&t.left<g.right&&t.bottom>g.top&&t.top<g.bottom}).length})()`);
  ok('글자 크게: 날짜·시간과 오늘 완료 안 겹침', gap === 0, String(gap));
  ok('화면 오류 없음', !jsErr.length, jsErr.join(' / ').slice(0, 400));
}
try {
  adb('wait-for-device'); adb('shell settings put global window_animation_scale 0'); await ready(); log(adb(`install -r ${apk}`).trim().split('\n').pop());
  for (let n = 1; ; n++) try { await run(); break; } catch (e) {
    const w = why(); pid = ''; if (n === 3 || bad || /CRASH|ANR/.test(w)) { ok('시험 진행', false, `${e.message} (${w})`); break; }
    log(`끊겨서 처음부터 다시 ${n}: ${e.message} (${w})`); jsErr.length = 0; adb('shell settings put system font_scale 1.0'); adb(`shell pm clear ${PKG}`); await wait(5000);
  }
} catch (e) { pid = ''; ok('시험 진행', false, e.message); }
done();
