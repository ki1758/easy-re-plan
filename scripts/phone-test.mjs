// 가상 안드로이드 폰에 APK를 설치해 휴대폰에서만 볼 수 있는 것(뒤로 가기, 화면 폭, 글자 확대)을 확인. node scripts/phone-test.mjs <apk>
import { execSync } from 'node:child_process';
const [apk] = process.argv.slice(2), PKG = 'io.github.ki1758.easyreplan', KEY = 'replan-planner.v1';
const lines = []; let bad = 0;
const log = s => { console.log(s); lines.push(s); };
const ok = (n, c, x = '') => { if (!c) bad++; log(`${c ? 'OK' : 'FAIL'} ${n} ${x}`.trim()); };
const wait = ms => new Promise(r => setTimeout(r, ms));
const adb = c => { try { return execSync('adb ' + c, { encoding: 'utf8', maxBuffer: 1e8, timeout: 90000, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return 'ERR ' + (e.stdout || '') + (e.stderr || e.message); } };
const focus = () => (/mCurrentFocus.*/.exec(adb('shell dumpsys window')) || [''])[0].trim();
const front = () => focus().includes(PKG);
// 가상 폰이 느리면 '런처 응답 없음' 같은 시스템 창이 떠서 뒤로 가기를 가로챔. 앱이 맨 앞에 올 때까지 닫고 기다린다. 무엇이 가렸는지는 남김.
const why = () => { for (const c of ['dumpsys activity activities | grep -E "ResumedActivity|mFocusedApp|topDisplayFocused" | head -12', `dumpsys window windows | grep -A45 "Window{.*${PKG}/" | grep -E "Window{|mHasSurface|mDrawState|isOnScreen|isVisible|mViewVisibility|canReceiveKeys" | head -24`, 'dumpsys window | grep -E "mCurrentFocus|mFocusedApp|mFocusedWindow|mKeyguard|isKeyguardShowing|mDreaming" | head', `logcat -d -v time | grep -E "easyreplan|ActivityTaskManager|WindowManager|Transition|ANR in" | tail -45`]) console.log('--- ' + c.slice(0, 60) + '\n' + adb('shell ' + JSON.stringify(c)).trim()); };
async function toFront() {
  for (let i = 0; i < 12; i++) { const f = focus(); if (f.includes(PKG)) return true;
    if (!i) { log(`앞에 있는 창: ${f || '없음'}`); why(); } adb('shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS'); if (i > 1) adb(`shell am start -W -n ${PKG}/.MainActivity`); await wait(4000); }
  return false;
}
let ws, id = 0; const wtg = new Map(), jsErr = [];
const cdp = (method, params = {}) => new Promise((r, j) => { const n = ++id; wtg.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); setTimeout(() => j(new Error('timeout ' + method)), 60000); });
const ev = async e => { const r = await cdp('Runtime.evaluate', { expression: e, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description); return r.result.result.value; };
async function start() {
  console.log(adb(`shell am start -W -n ${PKG}/.MainActivity`).trim()); await wait(4000); ok('앱이 맨 앞에 있음', await toFront(), focus());
  if (ws) try { ws.close(); } catch {}
  for (let i = 0; i < 40; i++) {
    const m = adb('shell cat /proc/net/unix').match(/webview_devtools_remote_\d+/g);
    if (m) { adb(`forward tcp:9333 localabstract:${m[m.length - 1]}`); try {
      const t = (await (await fetch('http://127.0.0.1:9333/json', { signal: AbortSignal.timeout(5000) })).json()).find(x => /localhost/.test(x.url));
      if (t) { ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
        ws.onmessage = e => { const o = JSON.parse(e.data); if (o.id) { wtg.get(o.id)?.(o); wtg.delete(o.id); } else if (o.method === 'Runtime.exceptionThrown') jsErr.push(o.params.exceptionDetails.exception?.description || o.params.exceptionDetails.text); };
        await cdp('Runtime.enable'); await wait(1500); return; }
    } catch {} }
    await wait(1500);
  }
  throw new Error('WebView에 연결하지 못함');
}
const click = s => ev(`(()=>{const e=document.querySelector(${JSON.stringify(s)});if(!e)throw new Error('없음 '+${JSON.stringify(s)});e.click()})()`);
const back = async () => { adb('shell input keyevent 4'); await wait(900); };
const at = t => ev(`!!document.querySelector('#t-${t}[aria-current=page]')&&!document.querySelector('#main .back')`);
const wide = () => ev(`(()=>{const W=innerWidth;return [...document.querySelectorAll('#main *,header *')].filter(e=>{const r=e.getBoundingClientRect();return r.width&&r.right>W+1&&!e.closest('.scroll')}).length+(document.documentElement.scrollWidth>W?1000:0)})()`);
const timer = setTimeout(() => { bad++; log('FAIL 시간 초과'); done(); }, 10 * 60e3);
function done() { clearTimeout(timer); console.log(`::${bad ? 'error' : 'notice'} title=가상 휴대폰 시험::${lines.join('%0A')}`); process.exit(bad ? 1 : 0); }
try {
  adb('wait-for-device'); adb('shell settings put global window_animation_scale 0'); adb('shell settings put global hide_error_dialogs 1'); await wait(20000); adb('shell am broadcast -a android.intent.action.CLOSE_SYSTEM_DIALOGS'); log('부하 ' + adb('shell cat /proc/loadavg').trim());
  log(adb(`install -r ${apk}`).trim().split('\n').pop()); await start();
  log(await ev(`navigator.userAgent.match(/Android \\d+/)[0]+' '+navigator.userAgent.match(/Chrome\\/\\d+/)[0]+' '+innerWidth+'x'+innerHeight+' x'+devicePixelRatio+' '+document.documentElement.dataset.ui`));
  // 목표 하나와 연결된 일정 하나
  await ev(`(()=>{const P=window.Plan,t=P.today(),S={books:[],records:[],events:[],seen:t,nagSkip:t,fold:{'p:p':true,'p:h':true,'p:e':true,'t:p':true,'t:h':true,'t:e':true,'g:p':true}};const a=P.make({name:'식물보호기사 실기 기출문제집',unit:'page',from:1,to:300,start:t,end:P.add(t,60),days:[0,1,2,3,4,5,6],fixed:false},t);a.id='b1';a.grp=['자격증','',''];a.tag='자격증';P.sync(a,t);S.books.push(a);S.events.push({id:'e1',name:'필기 시험',date:P.add(t,3),end:'',time:'09:00',link:'b1',memo:'',grp:['','',''],tag:'',done:false});localStorage.setItem('${KEY}',JSON.stringify(S));location.reload()})()`);
  await wait(3000);
  for (const f of ['slab', 'bar', 'edge', 'rim']) ok(`물감 그림 ${f}`, await ev(`new Promise(r=>{const i=new Image();i.onload=()=>r(i.naturalWidth>0);i.onerror=()=>r(false);i.src='paint/${f}.webp'})`));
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
  ok('화면 오류 없음', !jsErr.length, jsErr.join(' / ').slice(0, 400));
} catch (e) { ok('시험 진행', false, e.message); }
done();
