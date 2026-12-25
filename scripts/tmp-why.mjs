// 원인 찾는 동안만 쓰는 진단: 앱이 앞에 오지 않을 때 폰 안에서 무슨 일이 있는지 기록. node scripts/tmp-why.mjs <apk> <번호>
import { execSync } from 'node:child_process';
const [apk, n] = process.argv.slice(2), PKG = 'io.github.ki1758.easyreplan', SET = 'com.android.settings';
const wait = ms => new Promise(r => setTimeout(r, ms)), t00 = Date.now();
const raw = (c, enc) => { try { return execSync('adb ' + c, { encoding: enc, maxBuffer: 1e8, timeout: 60000, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return enc ? 'ERR ' + (e.stdout || '') + (e.stderr || e.message) : Buffer.alloc(0); } };
const adb = c => raw(c, 'utf8'), sh = c => adb('shell ' + JSON.stringify(c)).trim();
const say = s => console.log(`[${((Date.now() - t00) / 1000).toFixed(1)}] ${s}`);
const focus = () => (/mCurrentFocus.*/.exec(adb('shell dumpsys window')) || [''])[0].trim();
const until = async (p, ms) => { const t = Date.now(); while (Date.now() - t < ms) { if (focus().includes(p)) return Date.now() - t; await wait(300); } return -1; };
const out = [];
async function open(p, a) { const am = sh(`am start -W ${a}`), t = await until(p, 15000); say(`${t < 0 ? 'STUCK' : 'FRONT'} ${p} ${t}ms pid=${sh('pidof ' + p)} ${focus()} | ${am.replace(/\n/g, ' ').slice(0, 200)}`); return t >= 0; }
const app = () => open(PKG, `-n ${PKG}/.MainActivity`), set = () => open(SET, '-a android.settings.SETTINGS');
function dump(tag) {
  for (const c of [`dumpsys activity exit-info ${PKG} | head -30`, 'dumpsys activity service com.android.systemui/.SystemUIService WMShell | grep -iE -A25 "transitions|starting window" | head -90', 'dumpsys window | grep -iE "transition|mCurrentFocus|mFocusedApp|sync|Keyguard" | head -40',
    'dumpsys activity activities | grep -E "Resumed|mFocusedApp|state=|mVisible|visible=" | head -30', `logcat -d -b events -v time | grep -E "easyreplan|am_kill|am_proc_died|am_anr|am_crash|wm_task_moved|wm_set_resumed|input_focus" | tail -70`,
    `logcat -d -b main,system,crash -v time | grep -E "easyreplan|Transition|ANR in|WindowManager|StartingWindow|SurfaceSync|BLASTSync|FATAL|has died|ActivityTaskManager" | tail -90`]) console.log(`--- ${tag} ${c.slice(0, 70)}\n${sh(c)}`);
}
function shot(tag) { const b = raw('exec-out screencap -p'); console.log(`IMGSTART ${tag} ${b.length}`); const s = b.toString('base64'); for (let i = 0; i < s.length; i += 3000) console.log('IMG ' + s.slice(i, i + 3000)); console.log('IMGEND'); }
adb('wait-for-device'); sh('settings put global window_animation_scale 0'); sh('settings put global hide_error_dialogs 1'); await wait(20000); say('부하 ' + sh('cat /proc/loadavg'));
if (+n % 2 === 0) { await set(); sh('input keyevent 3'); say('홈 ' + focus()); }
say(adb(`install -r ${apk}`).trim().split('\n').pop());
let first = await app(), rec = [first]; out.push('첫 실행 ' + (first ? '앞' : '멈춤'));
if (!first) { dump('첫 실행'); shot('first');
  out.push('설정 앱 ' + (await set() ? '앞' : '멈춤')); shot('settings'); sh('input keyevent 3'); await wait(1000); out.push('다시 ' + (await app() ? '앞' : '멈춤'));
  await wait(30000); say('30초 뒤 ' + focus()); out.push('30초 뒤 ' + (focus().includes(PKG) ? '앞' : focus().includes('launcher') ? '홈' : '?')); dump('30초 뒤');
  const p = sh('pidof com.android.systemui'); sh(`su 0 kill ${p}`); await wait(12000); out.push('시스템 화면만 다시 켠 뒤 ' + (await app() ? '앞' : '멈춤'));
} else for (let i = 0; i < 6; i++) { sh('am force-stop ' + PKG); await wait(500); const r = await app(); rec.push(r); if (!r) { out.push(`${i + 2}번째 멈춤`); dump('나중'); break; } }
console.log(`::notice title=진단 ${n}::${out.join(' / ')} (${rec.filter(Boolean).length}/${rec.length} 앞)`);
