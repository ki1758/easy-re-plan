// GitHub 자동 백업. 토큰은 코드에 넣지 않고 이 기기 브라우저에만 저장한다.
{
const CFG = 'replan-planner.backup';
const B = {};
let cfg = {}, timer = null, sha = null, busy = false, again = false;
try { cfg = JSON.parse(localStorage.getItem(CFG) || '{}'); } catch (_) {}
B.status = cfg.last ? '마지막 백업 ' + cfg.last : (cfg.token ? '백업 준비됨' : '꺼져 있음');
B.on = () => !!(cfg.token && cfg.repo);
B.repo = () => cfg.repo || '';
B.onstatus = () => {};
const setStatus = s => { B.status = s; B.onstatus(s); };
const saveCfg = () => { try { localStorage.setItem(CFG, JSON.stringify(cfg)); } catch (_) {} };
const api = (method, body) => fetch(`https://api.github.com/repos/${cfg.repo}/contents/backup.json`, {
  method, cache: 'no-store',
  headers: { Authorization: 'Bearer ' + cfg.token, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
  body: body ? JSON.stringify(body) : undefined
});
const enc = s => { const b = new TextEncoder().encode(s); let t = ''; b.forEach(c => t += String.fromCharCode(c)); return btoa(t); };
const dec = s => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), c => c.charCodeAt(0)));
const stamp = () => { const d = new Date(); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

B.setup = async (token, repo) => {
  cfg = { token: token.trim(), repo: repo.trim().replace(/^https:\/\/github\.com\//, '').replace(/\/$/, '') };
  sha = null;
  const r = await api('GET');
  if (r.status === 401 || r.status === 403) throw new Error('토큰이 맞지 않거나 이 저장소 권한이 없어요.');
  if (r.status !== 200 && r.status !== 404) throw new Error('저장소를 찾을 수 없어요. 이름을 확인해 주세요.');
  saveCfg();
  setStatus('백업 준비됨');
  if (r.status === 200) { const j = await r.json(); sha = j.sha; return JSON.parse(dec(j.content)); }
  return null;
};
B.off = () => { cfg = {}; sha = null; saveCfg(); setStatus('꺼져 있음'); };

// 백업에서 불러오기 (이 기기에 기록이 없을 때 자동으로)
B.pull = async () => {
  if (!B.on()) return null;
  const r = await api('GET');
  if (r.status !== 200) return null;
  const j = await r.json(); sha = j.sha;
  return JSON.parse(dec(j.content));
};

async function push(data) {
  if (busy) { again = data; return; }
  busy = true;
  try {
    if (!sha) { const g = await api('GET'); if (g.status === 200) sha = (await g.json()).sha; }
    let r = await api('PUT', { message: '자동 백업 ' + stamp(), content: enc(JSON.stringify(data)), sha: sha || undefined });
    if (r.status === 409 || r.status === 422) { // 다른 기기에서 바뀜 → 최신 sha로 다시
      const g = await api('GET'); sha = g.status === 200 ? (await g.json()).sha : null;
      r = await api('PUT', { message: '자동 백업 ' + stamp(), content: enc(JSON.stringify(data)), sha: sha || undefined });
    }
    if (!r.ok) throw new Error(r.status);
    sha = (await r.json()).content.sha;
    cfg.last = stamp(); saveCfg();
    setStatus('마지막 백업 ' + cfg.last);
  } catch (e) {
    setStatus('백업 실패 (인터넷 연결 확인) · 다음 변경 때 다시 시도');
  } finally {
    busy = false;
    if (again) { const d = again; again = false; push(d); }
  }
}
// 바뀔 때마다 3초 모아서 한 번 저장
B.schedule = data => {
  if (!B.on()) return;
  clearTimeout(timer);
  timer = setTimeout(() => push(data), 3000);
};
window.Backup = B;
}
