// 이지리플랜 - 밀린 문제집 분량 자동 재배치 (Easy Re-Plan): 성인용 일정 관리. 계산 규칙은 plan.js, 화면은 여기.
{
const P = window.Plan, BK = window.Backup;
const KEY = 'replan-planner.v1'; // 아이용 앱(study-replan.v1)과 저장 공간을 나눔
const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const COLORS = 12;
const CHECK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

let S = { books: [], records: [] }, storeOk = true, view = 'today', editId = null, bookId = null, delId = null, calYM = null,
  recSel = new Set(), recAsk = false, today = P.today(), noteI = 0, schedAll = false, newKind = null, newLink = '';

function load() {
  try { const raw = localStorage.getItem(KEY); if (raw) S = JSON.parse(raw); } catch (e) { storeOk = false; }
  if (!S || typeof S !== 'object') S = {};
  if (!Array.isArray(S.books)) S.books = [];
  if (!Array.isArray(S.records)) S.records = [];
  if (!Array.isArray(S.events)) S.events = [];
  // 예전 '분류' 한 칸 → 대분류로
  S.books.concat(S.events).forEach(x => { if (!Array.isArray(x.grp)) x.grp = x.tag ? [x.tag, '', ''] : ['', '', '']; });
}
// 다른 창이 먼저 저장했으면 최신 것을 다시 읽고 나서 바꾼다
function fresh() {
  try { const raw = localStorage.getItem(KEY); if (!raw) return; const o = JSON.parse(raw);
    if ((o.rev | 0) === (S.rev | 0)) return;
    load(); today = P.today(); S.books.forEach(syncB); } catch (_) {}
}
function save() {
  S.rev = (S.rev | 0) + 1;
  try { localStorage.setItem(KEY, JSON.stringify(S)); storeOk = true; } catch (e) { storeOk = false; }
  BK.schedule(S);
  if (typeof notiLater === 'function') notiLater();
  if (typeof FB !== 'undefined') FB.later();
}
function syncAll() { today = P.today(); S.books.forEach(b => { syncB(b); delete b.why; delete b.track; }); P.archive(S, today); hArchive(); save(); }
function toast(t, act, fn) { const e = $('toast'); e.textContent = t; e.style.display = 'flex';
  if (act) { const w = document.createElement('span'); w.className = 'tbtns'; const bt = document.createElement('button'); bt.type = 'button'; bt.textContent = act; bt.onclick = () => { e.style.display = 'none'; fn(); };
    const ok = document.createElement('button'); ok.type = 'button'; ok.className = 'ok'; ok.textContent = '확인'; ok.onclick = () => { e.style.display = 'none'; }; w.append(bt, ok); e.append(w); }
  clearTimeout(toast.h); toast.h = setTimeout(() => e.style.display = 'none', act ? 7000 : 2600); }

const book = id => S.books.find(x => x.id === id);
// ---- 습관형: 다음 날로 넘기지 않고 그날 했는지만 기록 (b.kind='habit', b.log={날짜:1}) ----
const isH = b => b.kind === 'habit';
const plans = () => S.books.filter(b => !isH(b));
const TPL = [
  { k: 'plan', name: '자격증 필기', unit: 'page', to: 300, n: 2, u: 'm', d: '12345', tag: '자격증' },
  { k: 'plan', name: '책 한 권 읽기', unit: 'page', to: 300, n: 1, u: 'm', d: '0123456', tag: '독서' },
  { k: 'plan', name: '온라인 강의 완주', unit: 'count', uword: '강', to: 40, n: 8, u: 'w', d: '12345', tag: '강의' },
  { k: 'plan', name: '문제집 풀기', unit: 'count', uword: '문제', to: 500, n: 2, u: 'm', d: '0123456', tag: '공부' },
  { k: 'habit', name: '새벽에 일어나기', goal: '6시 전 기상', d: '12345', n: 1, u: 'm' },
  { k: 'habit', name: '계단 오르기', goal: '10층', freq: 3, n: 1, u: 'm' },
  { k: 'habit', name: '물 마시기', goal: '물 2L', d: '0123456', n: 1, u: 'm' }];
function applyTpl(t) {
  const set = (id, v) => { if ($(id)) $(id).value = v; };
  document.querySelector(`input[name=f-kind][value=${t.k}]`).checked = true;
  set('f-name', t.name); set('f-g1', t.tag || '');
  if (t.k === 'plan') { set('f-unit', t.unit); set('f-uword', t.uword || ''); set('f-from', 1); set('f-to', t.to); }
  else { set('f-goal', t.goal || ''); document.querySelector(`input[name=f-hm][value=${t.freq ? 'freq' : 'days'}]`).checked = true; set('f-freq', t.freq || 3); }
  if (t.d) [0, 1, 2, 3, 4, 5, 6].forEach(i => $('f-d' + i).checked = t.d.includes(String(i)));
  set('f-n', t.n); set('f-u', t.u); $('f-n').dispatchEvent(new Event('input'));
  preview(); $('f-name').focus(); $('f-name').select();
}
const offs = () => (S.off || []);
const isOff = d => offs().includes(d);
const monOf = d => P.add(d, -((P.dow(d) + 6) % 7)); // 그 주 월요일
// 주 N회 모드: 그 주(월~일, 기간·쉬는 날 반영)의 목표 횟수와 한 횟수
function hWeek(b, d) {
  const m = monOf(d), from = m < b.start ? b.start : m, sun = P.add(m, 6), to = sun > b.end ? b.end : sun;
  const days = P.studyDays(from, to, [0, 1, 2, 3, 4, 5, 6], offs().concat(b.skip || [])), log = b.log || {};
  return { from, to, target: Math.min(b.freq, days.length), cnt: days.filter(x => log[x]).length };
}
const hDue = (b, d) => {
  if (d < b.start || d > b.end || isOff(d) || (b.skip || []).includes(d)) return false;
  if (b.freq) { const w = hWeek(b, d); return w.cnt < w.target || !!(b.log || {})[d]; }
  return b.days.includes(P.dow(d));
};
const hDays = b => P.studyDays(b.start, b.end, b.days, offs().concat(b.skip || []));
function hStat(b) {
  const log = b.log || {};
  if (b.freq) {
    let total = 0, done = 0, missed = 0, left = 0, streak = 0, run = true;
    const weeks = [];
    for (let m = monOf(b.start); m <= b.end; m = P.add(m, 7)) weeks.push(hWeek(b, m < b.start ? b.start : m));
    weeks.forEach(w => { const ok = Math.min(w.cnt, w.target); total += w.target; done += ok;
      if (w.to < today) missed += w.target - ok; else left += w.target - ok; });
    for (let i = weeks.length - 1; i >= 0; i--) { const w = weeks[i]; if (w.from > today) continue;
      if (w.cnt >= w.target && w.target) streak++; else if (w.to >= today) continue; else break; }
    const cw = today >= b.start && today <= b.end ? hWeek(b, today) : null;
    return { total, done, missed, left, streak, unit: '주', recent: cw ? `이번 주 ${cw.cnt}/${cw.target}회` : '', rate: done + missed ? Math.round(done / (done + missed) * 100) : 0 };
  }
  const all = hDays(b);
  const done = all.filter(d => log[d]).length, missed = all.filter(d => d < today && !log[d]).length;
  const past = all.filter(d => d <= today);
  let streak = 0; for (let i = past.length - 1; i >= 0; i--) { if (log[past[i]]) streak++; else if (past[i] === today) continue; else break; }
  const r7 = all.filter(d => d <= today && d > P.add(today, -7)), r7d = r7.filter(d => log[d]).length;
  return { total: all.length, done, missed, left: all.filter(d => d > today || (d === today && !log[d])).length, streak, unit: '일', recent: r7.length ? `최근 7일 ${r7d}/${r7.length}` : '', rate: done + missed ? Math.round(done / (done + missed) * 100) : 0 };
}
const hMode = b => b.freq ? `주 ${b.freq}회` : daysText(b.days);
const skips = b => (b.skip || []).filter(d => d >= today);
const offOf = b => offs().concat(skips(b));
const syncB = b => { if (!isH(b)) { b.skip = skips(b); b.off = offOf(b); P.sync(b, today); } };
// 습관을 다 채웠거나(남은 횟수 0) 기간이 끝나면 완료 목록으로 옮김
const hOver = b => { if (today > b.end) return true; const st = hStat(b); return st.total > 0 && st.left === 0; };
const hRecord = b => { const s = hStat(b);
  return { id: b.id, kind: 'habit', freq: b.freq || 0, name: b.name, tag: b.tag || '', goal: b.goal || '', start: b.start, done: today > b.end ? b.end : today, planDays: s.total, doneDays: s.done, studyDays: s.done, rate: s.total ? Math.round(s.done / s.total * 100) : 0 }; };
function hArchive() {
  S.books = S.books.filter(b => {
    if (!isH(b) || !hOver(b)) return true;
    S.records.push(hRecord(b));
    return false;
  });
}
const isHex = c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c);
const cc = b => isHex(b.color) ? `--cc:${b.color}` : `--cc:var(--c${(b.color | 0) % COLORS})`;
const dlabel = s => { const d = P.parse(s); return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}\u200b(${DOW[d.getDay()]})`; };
const mdw = s => { const d = P.parse(s); return `${d.getMonth() + 1}/${d.getDate()}\u200b(${DOW[d.getDay()]})`; };
// 공휴일(대체공휴일·선거일 포함, 2026~2035년)은 hol.js
const HOL = window.HOL || {};
// 달력 칸에는 짧은 이름, 달력 아래에는 전체 이름
const holTag = d => HOL[d] ? `<u class="hn">${esc(/대체공휴일$/.test(HOL[d]) ? '대체\u200b휴일' : /선거일$/.test(HOL[d]) ? '선거일' : HOL[d].replace('오신날', '\u200b오신날').replace('·', '·\u200b'))}</u>` : '';
const holList = ym => { const l = Object.keys(HOL).filter(d => d.startsWith(ym + '-')).sort(); return l.length ? `<p class="hlist">${l.map(d => `<span><b>${mdw(d)}</b> ${esc(HOL[d])}</span>`).join('')}</p>` : ''; };
const dcls = d => HOL[d] || P.dow(d) === 0 ? ' hol' : P.dow(d) === 6 ? ' sat' : '';
const mdwc = d => dcls(d) ? `<span class="${dcls(d).trim()}"${HOL[d] ? ` title="${HOL[d]}"` : ''}>${mdw(d)}</span>` : mdw(d);
const clock = () => { const n = new Date(), h = n.getHours(); return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${String(n.getMinutes()).padStart(2, '0')}`; };
const planLast = b => { const s = P.studyDays(b.start, b.end0, b.days); return s.length ? s[s.length - 1] : b.end0; };
const daysText = d => d.length === 7 ? '매일' : (d.length === 5 && [1, 2, 3, 4, 5].every(i => d.includes(i)) ? '평일' : WEEK.filter(i => d.includes(i)).map(i => DOW[i]).join('·'));
const tagHtml = b => b.tag ? `<span class="tag">${esc(b.tag)}</span>` : '';
// ---- 개별 일정 (S.events: {id,name,date,time,link,memo,grp,tag,done}) ----
const evt = id => S.events.find(x => x.id === id);
// 반복 일정: e.rep={t:'w',days}|{t:'md'}|{t:'mw'}, e.until(반복 끝, 없으면 1년), 회차 완료는 e.dn[날짜]=1
const repEnd = e => e.until || P.add(e.date, 365);
const nthOf = d => Math.ceil(P.parse(d).getDate() / 7);
const repHit = (e, d) => { const r = e.rep; if (d < e.date || d > repEnd(e)) return false;
  if (r.t === 'w') return (r.days || []).includes(P.dow(d));
  const a = P.parse(e.date), x = P.parse(d);
  if (r.t === 'md') { const last = new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate(); return x.getDate() === Math.min(a.getDate(), last); }
  return x.getDay() === a.getDay() && nthOf(d) === nthOf(e.date); };
const evOcc = (e, a, b) => { const out = []; for (let d = a < e.date ? e.date : a, i = 0; d <= b && d <= repEnd(e) && i < 800; d = P.add(d, 1), i++) if (repHit(e, d)) out.push(d); return out; };
const occView = (e, d) => Object.assign(Object.create(e), { date: d, end: '', occ: d, done: !!(e.dn || {})[d] });
// 기간 [a,b] 안의 일정: 반복 일정은 회차별로 펼침
const EVR = (a, b) => S.events.flatMap(e => e.rep ? evOcc(e, a, b).map(d => occView(e, d)) : [e]);
// 반복 일정은 다음 회차 하나로
const evNow = e => { if (!e.rep) return e; const n = evOcc(e, today, P.add(today, 400))[0]; return n ? occView(e, n) : Object.assign(Object.create(e), { date: repEnd(e), end: '', occ: '', done: true }); };
const repText = e => { const r = e.rep; if (!r) return ''; const a = P.parse(e.date);
  const t = r.t === 'w' ? `매주 ${daysText(r.days || [])}` : r.t === 'md' ? `매달 ${a.getDate()}일` : `매달 ${nthOf(e.date)}번째 ${DOW[a.getDay()]}요일`;
  return t + (e.until ? ` · ${mdw(e.until)}까지` : ''); };
const repNote = e => e.rep && e.rep.t === 'mw' && nthOf(e.date) === 5 ? ' · 다섯째 주가 없는 달은 건너뛰어요' : e.rep && e.rep.t === 'md' && P.parse(e.date).getDate() > 28 ? ' · 날짜가 없는 달은 그달 마지막 날' : '';
const evOf = id => S.events.filter(e => e.link === id).map(evNow).sort((x, y) => (x.date + (x.time || '')).localeCompare(y.date + (y.time || '')));
const evEnd = e => e.end && e.end > e.date ? e.end : e.date;
const evOn = (e, d) => e.date <= d && d <= evEnd(e);
const evPastDue = e => !e.rep && evEnd(e) < today && !e.done; // 지났는데 확인 안 함
const dday = d => { const n = P.diff(today, d); return n === 0 ? 'D-day' : n > 0 ? `D-${n}` : `D+${-n}`; };
const evDay = e => evOn(e, today) && evEnd(e) > e.date ? `진행 중 · ${P.diff(today, evEnd(e)) ? `끝까지 ${P.diff(today, evEnd(e))}일` : '오늘 끝'}` : dday(evEnd(e) < today ? evEnd(e) : e.date);
const ddCls = e => { if (evEnd(e) < today) return ''; if (evOn(e, today)) return ' near'; const n = P.diff(today, e.date); return n <= 3 ? ' near' : n <= 7 ? ' soon' : ''; };
const evWhen = e => e.rep ? `${e.occ ? mdw(e.date) : '끝남'}${e.time ? ' ' + e.time : ''} · ↻ ${repText(e)}` : evEnd(e) > e.date ? `${mdw(e.date)} ~ ${mdw(evEnd(e))} (${P.diff(e.date, evEnd(e)) + 1}일)${e.time ? ' · ' + e.time : ''}` : `${mdw(e.date)}${e.time ? ' ' + e.time : ''}`;
const evColor = e => { const g = book(e.link); return g ? cc(g) : '--cc:var(--sub)'; };
const EVI = '<svg class="evi" viewBox="0 0 16 16" aria-hidden="true"><rect x="2" y="3" width="12" height="11" rx="2"/><path d="M2 7h12M5 1.5v3M11 1.5v3"/></svg>';
function evLine(e, opt = {}) {
  const g = book(e.link), past = evEnd(e) < today;
  const toEnd = opt.endBtn && g && !isH(g) && !g.done && evEnd(e) >= today && g.end !== evEnd(e);
  return `<div class="evr evx${past ? ' past' : ''}${e.done ? ' done' : ''}" style="${evColor(e)}">${EVI}<span class="t"><b>${esc(e.name)}</b><small>${evWhen(e)}${opt.goal && g ? ' · ' + esc(g.name) : ''}${e.memo ? ' · ' + esc(e.memo) : ''}</small>${toEnd ? `<button class="link evend" data-evend="${esc(e.id)}">이 날을 목표 마감일로</button>` : ''}</span><button class="btn ghost sm" data-eedit="${esc(e.id)}">수정</button>${opt.endBtn ? `<button class="btn ghost sm" data-evun="${esc(e.id)}" aria-label="${esc(e.name)} 연결 해제">연결 해제</button>` : ''}<span class="dd${ddCls(e)}">${evDay(e)}</span></div>`;
}
function evSection(b) {
  const es = evOf(b.id), free = S.events.map(evNow).filter(e => e.link !== b.id && !e.done && evEnd(e) >= today).sort((x, y) => (x.link ? 1 : 0) - (y.link ? 1 : 0) || x.date.localeCompare(y.date));
  return `<h2>관련 일정 <small>접수일·시험일처럼 날짜만 있는 일정</small></h2><div class="card box evbox">${es.length ? es.map(e => evLine(e, { endBtn: 1 })).join('') : '<p class="small" style="margin:0">아직 없어요.</p>'}<div class="btns"><button class="btn ghost sm" data-evnew="${esc(b.id)}">+ 일정 추가</button>${free.length ? `<select class="evlink" data-evlink="${esc(b.id)}" aria-label="이미 만든 일정 연결하기"><option value="">+ 만들어 둔 일정 연결…</option>${free.map(e => `<option value="${esc(e.id)}">${esc(e.name)} · ${evWhen(e)}${book(e.link) ? ` (지금: ${esc(book(e.link).name)})` : ''}</option>`).join('')}</select>` : ''}</div></div>`;
}
// ---- 분류 (대·중·소) ----
const grpOf = x => (Array.isArray(x.grp) ? x.grp : ['', '', '']).map(v => (v || '').trim());
const grpVals = i => [...new Set(S.books.concat(S.events).map(x => grpOf(x)[i]).filter(Boolean))].sort();
function grouped(items, pre = '') {
  if (!items.length) return '';
  if (items.every(it => !it.g.some(Boolean))) return `<div class="card plist">${items.map(it => it.html).join('')}</div>`;
  const tree = new Map();
  items.forEach(it => { const [a, b, c] = it.g;
    if (!tree.has(a)) tree.set(a, new Map()); const m2 = tree.get(a);
    if (!m2.has(b)) m2.set(b, new Map()); const m3 = m2.get(b);
    if (!m3.has(c)) m3.set(c, []); m3.get(c).push(it.html); });
  const keys = m => [...m.keys()].sort((x, y) => (x === '') - (y === '') || x.localeCompare(y));
  const cnt = m => m instanceof Map ? [...m.values()].reduce((s, v) => s + cnt(v), 0) : m.length;
  const fd = S.fold || {};
  const head = (tag, cls, key, label, n) => `<${tag} class="${cls}"><button class="fold" data-fold="${esc(key)}" aria-expanded="${!fd[key]}"><span class="car">${CAR(!fd[key])}</span>${label} <small>${n}</small></button></${tag}>`;
  return keys(tree).map(a => { const m2 = tree.get(a), k1 = 'a:' + pre + a;
    return `<section class="grp">${head('h3', 'g1', k1, a ? esc(a) : '분류 없음', cnt(m2))}${fd[k1] ? '' : keys(m2).map(b => { const m3 = m2.get(b), k2 = k1 + '|' + b;
      const body = keys(m3).map(c => `${c ? `<h5 class="g3">${esc(c)}</h5>` : ''}<div class="card plist">${m3.get(c).join('')}</div>`).join('');
      return b ? `${head('h4', 'g2', k2, esc(b), cnt(m3))}${fd[k2] ? '' : body}` : body; }).join('')}</section>`; }).join('');
}
const nameBtn = b => `<button class="nm" data-book="${esc(b.id)}">${esc(b.name)}</button>`;
const unitName = x => x.unit === 'count' ? (x.uword || '개') : '쪽';

const warnText = w => w === 'over' ? '마감일이 지났어요. 새 마감을 정해 주세요.' : w === 'cap' ? '하루 최대 분량으로는 마감 안에 다 못 해요.' : '하루 분량이 처음 계획의 2배를 넘었어요.';
const extBase = b => b.end > today ? b.end : today;
const fixBtns = b => { const need = P.needEnd(b, today), w1 = P.preview(b, today, P.add(extBase(b), 7)), uw = esc(P.unitWord(b));
  return `<span class="btns fix"><button class="btn sm" data-endto="${esc(b.id)}|${need}">원래 속도로: 마감 ${mdw(need)}</button><button class="btn ghost sm" data-endto="${esc(b.id)}|${P.add(extBase(b), 7)}">1주 늘리기 · 하루 최대 ${w1.max}${uw}</button><button class="btn ghost sm" data-unfix="${esc(b.id)}">밀리면 마감 연장으로 바꾸기</button><button class="btn ghost sm" data-edit="${esc(b.id)}">요일·계획 수정</button></span>`; };
function warnBox(only) {
  return plans().filter(b => !only || b.id === only).map(b => [b, P.warn(b, today)]).filter(x => x[1]).map(([b, w]) =>
    `<div class="alert"><b>${esc(b.name)}</b> · ${warnText(w)}${fixBtns(b)}</div>`).join('');
}
// ---------- 안내 (오늘·진도 위에 한 번에 하나만) ----------
const NOTE_IC = { err: '!', warn: '!', back: '↻', nag: '⤓', ev: '✓' };
function warnNote(b, w) {
  const id = esc(b.id), uw = esc(P.unitWord(b)), need = P.needEnd(b, today);
  const t = w === 'over' ? '마감일이 지났어요' : w === 'cap' ? '하루 최대 분량으로는 마감 안에 못 끝내요' : '하루 분량이 처음의 2배를 넘었어요';
  let s;
  if (w === 'over') s = `남은 분량 ${P.remaining(b)}${uw}. 새 마감을 정해 주세요.`;
  else if (w === 'cap') s = `하루 최대 ${b.cap}${uw}로 하면 ${mdw(need)}에 끝나요.`;
  else s = `지금 마감(${mdw(b.end)})대로면 하루 최대 ${P.preview(b, today, b.end).max}${uw}까지 늘어나요. 처음 계획은 하루 ${b.base}${uw}.`;
  return { k: 'warn', who: b, t, s,
    btns: `<button class="btn sm" data-endto="${id}|${need}">마감 ${mdw(need)}로 늘리기</button><button class="btn ghost sm" data-book="${id}">다른 방법 보기</button>` };
}
function backNote(bk) {
  const live = plans().filter(b => !b.done && P.remaining(b));
  if (!live.length) return null;
  const heavy = live.filter(b => b.fixed).map(b => ({ b, now: P.preview(b, today, b.end) })).filter(o => o.now.max > o.b.base || P.warn(o.b, today));
  const rest = live.length - heavy.length;
  const list = heavy.length ? `<ul class="nl">${heavy.map(({ b, now }) => { const uw = esc(P.unitWord(b)), need = P.needEnd(b, today);
    return `<li style="${cc(b)}"><span class="dot"></span><span class="t"><b>${esc(b.name)}</b><small>하루 최대 ${now.max}${uw} · 처음 ${b.base}${uw}</small></span><button class="btn sm" data-endto="${esc(b.id)}|${need}">마감 ${mdw(need)}로</button></li>`; }).join('')}</ul>` : '';
  return { k: 'back', t: `${bk.gap}일 만이에요. 괜찮아요`,
    s: '못 한 분량은 남은 날에 다시 나눠 뒀어요.' + (heavy.length ? ' 아래 목표는 하루 몫이 늘었어요. 마감을 늘리면 원래 속도로 갈 수 있어요.' : '') + (rest && heavy.length ? ` 다른 ${rest}개는 그대로 하면 돼요.` : ''),
    list, btns: `<button class="btn ${heavy.length ? 'ghost ' : ''}sm" data-backok="1">${heavy.length ? '이대로 할게요' : '확인'}</button>` };
}
function nagNote() {
  if (BK.on() || !S.books.length || S.nagSkip === today) return null;
  const last = S.lastExport, days = last ? P.diff(last, today) : null;
  if (last && days < 14) return null;
  return { k: 'nag', t: last ? `마지막 백업이 ${days}일 전이에요` : '아직 백업한 적이 없어요',
    s: '기록은 이 휴대폰 안에만 있어요. 백업 파일을 구글 드라이브나 카톡 나에게로 보내 두면 휴대폰을 바꿔도 이어갈 수 있어요.',
    btns: `<button class="btn sm" data-v="set">백업하러 가기</button><button class="btn ghost sm" data-nag="1">오늘은 그만 보기</button>` };
}
function notices(withBack) {
  const out = [];
  if (!storeOk) out.push({ k: 'err', t: '이 브라우저는 기록을 저장할 수 없어요', s: '개인정보 보호 모드를 끄거나 다른 브라우저로 열어 주세요.', btns: '' });
  const bk = S.back, back = withBack && bk && bk.date === today && !bk.closed ? backNote(bk) : null;
  if (back) out.push(back);
  else plans().forEach(b => { const w = P.warn(b, today); if (w) out.push(warnNote(b, w)); });
  const pd = S.events.filter(evPastDue);
  if (withBack && pd.length) out.push({ k: 'ev', t: `확인 안 한 지난 일정 ${pd.length}개`, s: pd.slice(0, 2).map(e => `${esc(e.name)}(${mdw(evEnd(e))})`).join(', ') + (pd.length > 2 ? ` 외 ${pd.length - 2}개` : '') + '. 했는지 표시하거나 날짜를 바꿔 주세요.', btns: `<button class="btn sm" data-v="plan">계획에서 확인</button>` });
  if (withBack) { const n = nagNote(); if (n) out.push(n); }
  return out;
}
function noticeBox(list) {
  if (!list.length) return '';
  const i = noteI % list.length, n = list[i];
  return `<section class="note n-${n.k}" role="status" aria-live="polite">
    <div class="nt"><span class="ic" aria-hidden="true">${NOTE_IC[n.k]}</span><div class="nx">
      ${n.who ? `<span class="who" style="${cc(n.who)}"><span class="dot"></span>${esc(n.who.name)}</span>` : ''}
      <b>${n.t}</b><p>${n.s}</p>${n.list || ''}</div></div>
    <div class="nb">${n.btns}${list.length > 1 ? `<button class="link nnext" data-note="1">다음 안내 ${i + 1}/${list.length} ›</button>` : ''}</div></section>`;
}
function endInfo(b) {
  const pe = P.projectedEnd(b, today), w = P.warn(b, today);
  if (w === 'over') return { txt: '<span class="late">마감 지남</span>', plus: null };
  if (!pe) return { txt: '-', plus: null };
  const plus = P.diff(planLast(b), pe);
  return { pe, plus, txt: `${dlabel(pe)} ${plus > 0 ? `<span class="late">처음 계획보다 ${plus}일 늦음</span>` : plus < 0 ? `<span class="fast">처음 계획보다 ${-plus}일 빠름</span>` : '<span class="small">계획대로</span>'}` };
}

// ---------- 오늘 ----------
// 오늘 카드 아래: 이 목표와 연결된 일정(지났거나 확인한 것은 빼고 가까운 순으로 2개)
const evAhead = e => { if (!e.rep) return e; const d = evOcc(e, today, P.add(today, 400)).find(x => !(e.dn || {})[x]); return d ? occView(e, d) : null; };
function linkedLine(b) {
  const es = S.events.filter(e => e.link === b.id).map(evAhead).filter(e => e && !e.done && evEnd(e) >= today)
    .sort((x, y) => (x.date + (x.time || '')).localeCompare(y.date + (y.time || '')));
  if (!es.length) return '';
  return `<span class="lkev">${es.slice(0, 2).map(e => `<button class="lke" data-eedit="${esc(e.id)}" aria-label="${esc(e.name)} 일정 보기">${EVI}<b class="${ddCls(e).trim()}">${evOn(e, today) && evEnd(e) > e.date ? '진행 중' : dday(e.date)}</b><span>${esc(e.name)} <small>${evEnd(e) > e.date ? `${mdw(e.date)} ~ ${mdw(evEnd(e))}` : mdw(e.date)}${e.time ? ' ' + e.time : ''}</small></span></button>`).join('')}${es.length > 2 ? `<button class="link" data-book="${esc(b.id)}">연결된 일정 ${es.length - 2}개 더</button>` : ''}</span>`;
}
function todayEv() {
  const td = EVR(today, today).filter(e => evOn(e, today)).sort((x, y) => (x.time || '99').localeCompare(y.time || '99'));
  const soon = EVR(P.add(today, 1), P.add(today, 7)).filter(e => e.date > today && P.diff(today, e.date) <= 7).sort((x, y) => x.date.localeCompare(y.date));
  if (!td.length && !soon.length) return '';
  return `<div class="card evtoday">${td.length ? `<h3>${EVI} 오늘 일정</h3>${td.map(e => `<div class="evr${e.done ? ' done' : ''}" style="${evColor(e)}"><span class="tm">${e.time || '종일'}</span><button class="t evgo" data-eedit="${esc(e.id)}" aria-label="${esc(e.name)} 일정 보기"><b>${esc(e.name)}</b>${book(e.link) || evEnd(e) > e.date ? `<small>${[evEnd(e) > e.date ? `${mdw(e.date)} ~ ${mdw(evEnd(e))} · ${evDay(e)}` : '', book(e.link) ? esc(book(e.link).name) : ''].filter(Boolean).join(' · ')}</small>` : ''}<i class="go" aria-hidden="true">›</i></button><button class="mini${e.done ? ' on' : ''}" data-evdone="${esc(e.id)}${e.occ ? '|' + e.occ : ''}" aria-label="${esc(e.name)} ${e.done ? '확인 취소' : '확인'}">${CHECK}</button></div>`).join('')}` : ''}
    ${soon.length ? `<p class="soon"><span>다가오는 일정</span>${soon.map(e => `<button class="link" data-eedit="${esc(e.id)}"><b class="${P.diff(today, e.date) <= 3 ? 'n3' : 'n7'}">${dday(e.date)}</b> ${esc(e.name)}</button>`).join('')}</p>` : ''}</div>`;
}
function vToday() {
  const hs = S.books.filter(b => isH(b) && hDue(b, today));
  const isDone = b => isH(b) ? !!(b.log || {})[today] : !!P.curChunk(b, today).done;
  // 남은 것 먼저, 그다음 경고 있는 것, 마감 가까운 것 순
  const key = b => [isDone(b) ? 1 : 0, !isH(b) && P.warn(b, today) ? 0 : 1, isH(b) ? b.end : (P.projectedEnd(b, today) || b.end)];
  const list = plans().filter(b => { const c = P.curChunk(b, today); return c && c.n && !b.cur.zero; }).concat(hs)
    .sort((x, y) => { const p = key(x), q = key(y); return p[0] - q[0] || p[1] - q[1] || p[2].localeCompare(q[2]); });
  const tev = EVR(today, today).filter(e => evOn(e, today));
  const done = list.filter(isDone).length + tev.filter(e => e.done).length, tot = list.length + tev.length;
  const d = P.parse(today);
  const pct = tot ? done / tot : 0, C = 2 * Math.PI * 16;
  const ring = tot ? `<div class="ring"><svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" fill="none" stroke="var(--soft)" stroke-width="5"/><circle cx="20" cy="20" r="16" fill="none" stroke="var(--ok)" stroke-width="5" stroke-linecap="${pct ? 'round' : 'butt'}" stroke-dasharray="${C * pct} ${C}"/></svg><div><b>${done} / ${tot}</b> <span>오늘 완료</span></div></div>` : '';
  const row = b => {
    if (isH(b)) { const on = isDone(b);
      return `<div class="card task${on ? ' done' : ''}" style="${cc(b)}">
      <div class="body">${nameBtn(b)}${on ? '' : `<span class="amt"><button class="link skip" data-skip="${esc(b.id)}">오늘은 건너뛰기</button></span>`}${linkedLine(b)}</div>
      <button class="chk${on ? ' on' : ''}" data-hb="${esc(b.id)}" aria-pressed="${on}" aria-label="${esc(b.name)} ${on ? '했음 취소' : '했어요'}">${CHECK}</button></div>`; }
    const c = P.curChunk(b, today);
    return `<div class="card task${c.done ? ' done' : ''}" style="${cc(b)}">
      <div class="body">${nameBtn(b)}${tagHtml(b)}<span class="amt"><b>${esc(P.labelR(b, c.r))}</b>${c.done ? '' : `<button class="link skip" data-skip="${esc(b.id)}">오늘은 건너뛰기</button>`}</span>${linkedLine(b)}</div>
      <button class="chk${c.done ? ' on' : ''}" data-done="${esc(b.id)}" aria-pressed="${!!c.done}" aria-label="${esc(b.name)} ${c.done ? '완료 취소' : '완료'}">${CHECK}</button>
    </div>`;
  };
  const pl = list.filter(b => !isH(b)), hl = list.filter(isH), ev = todayEv();
  const evN = EVR(today, P.add(today, 7)).filter(e => evOn(e, today) || (e.date > today && P.diff(today, e.date) <= 7)).length;
  // 2개까지는 늘 펼침, 3개부터 접을 수 있고 처음엔 접힘. 오늘 일정이 있는 개별 일정 묶음은 접지 않음(오늘 할 일이 가려지지 않게)
  const evShow = EVR(today, today).some(e => evOn(e, today)) ? Math.min(evN, 2) : evN;
  const sec = (k, title, n, sub, body, cls) => !n ? '' : n < 3 ? `<section class="tsec" data-k="${k.slice(-1)}"><h3 class="foldh plainh">${title}${sub ? ` <small${cls ? ` class="${cls}"` : ''}>${sub}</small>` : ''}</h3>${body}</section>`
    : `<section class="tsec" data-k="${k.slice(-1)}">${foldH(k, title, sub, 0, 'h3', cls)}${isOpen(k) ? body : ''}</section>`;
  const fk = [['t:e', evShow], ['t:h', hl.length], ['t:p', pl.length]].filter(x => x[1] >= 3).map(([k]) => [k]);
  const rows = list.length || ev ? (fk.length ? foldAll('today', fk) : '')
    + sec('t:e', '개별 일정', evShow, '오늘·다가오는 일정', ev, 'out')
    + sec('t:h', '습관형', hl.length, `${hl.filter(isDone).length}/${hl.length}`, hl.map(row).join(''))
    + sec('t:p', '분량형', pl.length, `${pl.filter(isDone).length}/${pl.length}`, pl.map(row).join('')) : '';
  let note = '';
  if (!list.length) note = S.books.length
    ? `<div class="card empty"><b>오늘 할 몫이 없어요</b>${isOff(today) ? '쉬는 날로 정한 날이에요.' : '쉬는 날이에요.'} 이번 주 일정은 <button class="nm" data-v="plan" style="font-weight:500;color:var(--acc)">계획</button>에서 볼 수 있어요.</div>`
    : `<div class="card empty guide"><b>이지리플랜은 이렇게 써요</b>
      <ol class="steps"><li><i>1</i><span><b>분량과 마감을 넣어요</b>책 300쪽을 1월 말까지, 강의 30강을 8주 동안처럼요.</span></li>
      <li><i>2</i><span><b>하루 몫으로 나눠 드려요</b>고른 요일에만 나눠서, 오늘 할 것만 이 화면에 보여요.</span></li>
      <li><i>3</i><span><b>못 한 몫은 알아서 옮겨요</b>자정이 지나면 다음 작업일로 넘겨 드려요.</span></li></ol>
      <p class="small">새벽 기상처럼 그날 했는지만 체크하는 <strong>습관</strong>도 올릴 수 있어요.</p>
      <div class="btns center"><button class="btn" id="add">+ 첫 목표 만들기</button></div></div>`;
  const sk = S.books.filter(b => (b.skip || []).includes(today));
  const skipNote = sk.length ? `<p class="skipped small">오늘 건너뛴 목표: ${sk.map(b => `${esc(b.name)} <button class="link" data-unskip="${esc(b.id)}">되돌리기</button>`).join(' · ')}</p>` : '';
  if (list.length && done === tot) note = `<p class="small" style="text-align:center;margin-top:14px">오늘 몫을 모두 끝냈어요. 잘못 눌렀으면 다시 눌러 취소할 수 있어요(오늘 안에만).</p>`;
  return `<div class="day-hd"><div><h1>${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일</h1><div class="clock" id="clock">${clock()}</div></div>${ring}</div>`
    + noticeBox(notices(true)) + rows + note + skipNote;
}

// ---------- 이번 주 ----------
// 접어 두는 칸: 기본은 접힘, 한 번 펼치면 기억
// 기본 접힘인 칸은 S.fold[k]=true면 펼침, 기본 펼침인 칸(defOpen)은 S.fold[k]=true면 접힘
const CAR = open => `<svg class="cari" viewBox="0 0 10 10" aria-hidden="true"><path d="${open ? 'M0 2h10L5 9z' : 'M2 0v10l7-5z'}" fill="currentColor"/></svg>`;
const isOpen = (k, defOpen) => defOpen ? !(S.fold || {})[k] : !!(S.fold || {})[k];
const foldH = (k, title, sub, defOpen, tag = 'h2', cls = '') => `<${tag} class="foldh"><button class="fbtn" data-fold="${k}" aria-expanded="${isOpen(k, defOpen)}"><i aria-hidden="true">${CAR(isOpen(k, defOpen))}</i>${title}</button>${sub ? ` <small${cls ? ` class="${cls}"` : ''}>${sub}</small>` : ''}</${tag}>`;
// 화면별 모두 펼치기/접기: keys=[[키, 기본 펼침?], ...]
const foldAll = (set, keys) => { keys = keys || FOLDSETS[set]; const allOpen = keys.every(([k, o]) => isOpen(k, o)); return `<p class="foldall"><button class="link" data-foldset="${set}|${allOpen ? 0 : 1}">${allOpen ? '모두 접기' : '모두 펼치기'}</button></p>`; };
const FOLDSETS = { today: [['t:e'], ['t:h'], ['t:p']], set: [['s:u'], ['s:f'], ['s:n'], ['s:c'], ['s:b'], ['s:g']], plan: [['p:p'], ['p:h'], ['p:e']], prog: [['g:p', 1], ['g:h', 1]] };
const offBtn = d => d < today ? '' : `<button class="link offb${isOff(d) ? ' on' : ''}" data-offd="${d}">${isOff(d) ? '해제' : '쉬는 날'}</button>`;
// 목표 하나만 쉬는 날 (b.skip)
const gOffBtn = (b, d) => d < today ? '' : skips(b).includes(d) ? `<button class="link offb on" data-gskip="${esc(b.id)}|${d}">해제</button>` : isOff(d) ? `<button class="link offb on" data-offd="${d}">해제</button>` : `<button class="link offb" data-gskip="${esc(b.id)}|${d}">쉬는 날</button>`;
const schedHint = one => `<p class="small hint1">미리 끝낸 일정도 완료로 선택할 수 있어요.</p><p class="hint2"><b>쉬는 날을 선택할 수 있어요.</b></p>`;
function vWeek() {
  const days = Array.from({ length: 7 }, (_, i) => P.add(today, i));
  const by = {}; days.forEach(d => by[d] = []);
  S.books.forEach(b => {
    if (isH(b)) return;
    P.schedule(b, today).forEach(x => { if (by[x.date]) by[x.date].push({ b, ci: x.ci, r: x.r, done: x.done, plan: x.date }); });
    // 오늘 미리 끝낸 다른 날 몫은 원래 날짜 줄에 그대로 둠 (위로 옮기지 않음)
    b.chunks.forEach((c, ci) => { if (c.n && c.done === today && !(b.cur && b.cur.date === today && b.cur.ci === ci)) { const at = by[c.plan] ? c.plan : today; by[at].push({ b, ci, r: c.r, done: today, plan: c.plan || today }); } });
  });
  const total = days.reduce((s, d) => s + by[d].length, 0);
  if (!S.books.length && !S.events.length) return '';
  const hb = S.books.filter(b => isH(b) && b.start <= days[6] && b.end >= today);
  const habitCard = hb.length ? `<div class="card hweek"><h3><b>습관</b><span class="small">이번 주 7일 · 칠한 칸이 한 날</span></h3>${hb.map(b => {
    const log = b.log || {}, dueT = hDue(b, today), onT = !!log[today];
    let mid;
    if (b.freq) { const w = hWeek(b, today);
      mid = `<span class="pips" aria-label="이번 주 ${w.cnt}/${w.target}회">${Array.from({ length: w.target }, (_, i) => `<i class="${i < w.cnt ? 'on' : ''}"></i>`).join('')}</span><span class="hc">이번 주 ${w.cnt}/${w.target}회</span>`; }
    else mid = `<span class="hdays">${days.map(d => { const due = hDue(b, d); return `<i class="${log[d] ? 'on' : due ? 'due' : ''}${d === today ? ' td' : ''}" title="${mdw(d)}${due ? '' : ' · 쉬는 날'}">${DOW[P.dow(d)]}</i>`; }).join('')}</span>`;
    return `<div class="hw" style="${cc(b)}"><span class="t"><span class="dot"></span>${nameBtn(b)}<small>${esc(b.goal || hMode(b))}</small></span><span class="hr">${mid}${dueT || onT ? `<button class="mini${onT ? ' on' : ''}" data-hb="${esc(b.id)}" aria-label="${esc(b.name)} 오늘 ${onT ? '했음 취소' : '했어요'}">${CHECK}</button>` : '<span class="mini ph"></span>'}</span></div>`;
  }).join('')}</div>` : '';
  const sub = `${mdw(days[0])} ~ ${mdw(days[6])} · 일정 ${total}개${hb.length ? ` · 습관 ${hb.length}개` : ''}`;
  const head = `<div class="tsec" data-k="w">${foldH('o:week', '이번 주 일정', '')}</div><p class="small wksub">${sub}</p>` + schedHint();
  if (!isOpen('o:week')) return head;
  const wev = EVR(today, days[6]).filter(e => evEnd(e) >= today && e.date <= days[6]).sort((x, y) => x.date.localeCompare(y.date) || (x.time || '99').localeCompare(y.time || '99'));
  const evCard = wev.length ? `<div class="card hweek wev"><h3><b>개별 일정</b><span class="small">이번 주 ${wev.length}개</span></h3>${wev.map(e => evLine(e, { goal: 1 })).join('')}</div>` : '';
  const rows = days.map(d => {
    const it = by[d].sort((x, y) => (x.done ? 0 : 1) - (y.done ? 0 : 1)), off = isOff(d), isT = d === today;
    const dl = `${mdwc(d)}${isT ? ' 오늘' : ''}`;
    const out = [];
    it.forEach(o => {
      const lab = esc(P.labelR(o.b, o.r)), nm = `<span class="dot" style="${cc(o.b)}"></span>${esc(o.b.name)}`;
      if (o.done) out.push(`<tr class="${isT ? 'today' : ''} past"><td><button class="mini on" data-wk="${esc(o.b.id)}|${o.ci}" aria-label="${esc(o.b.name)} ${lab} 완료 취소">${CHECK}</button></td><td><s class="was">${mdw(o.plan)}</s> <span class="okd">${mdw(o.done)} ${o.plan > o.done ? '미리 완료' : '완료'}</span></td><td>${nm}<small class="wsm"><s class="was">${lab}</s></small></td><td></td></tr>`);
      else out.push(`<tr class="${isT ? 'today' : ''}"><td><button class="mini" data-wk="${esc(o.b.id)}|${o.ci}" aria-label="${esc(o.b.name)} ${lab} ${isT ? '완료' : '미리 완료'}">${CHECK}</button></td><td>${dl}</td><td>${nm}<small class="wsm">${lab}</small></td><td>${gOffBtn(o.b, d)}</td></tr>`);
    });
    // 목표별로 쉬는 날로 정한 줄 (해제 가능)
    if (!off) plans().filter(b => !b.done && skips(b).includes(d) && b.days.includes(P.dow(d))).forEach(b => out.push(`<tr class="offr${isT ? ' today' : ''}"><td></td><td>${dl}</td><td><span class="dot" style="${cc(b)}"></span>${esc(b.name)}<small class="wsm">쉬는 날<br>(이 목표만)</small></td><td>${gOffBtn(b, d)}</td></tr>`));
    if (off) out.push(`<tr class="offr${isT ? ' today' : ''}"><td></td><td>${dl}</td><td class="none">쉬는 날<br>(모든 목표)</td><td>${offBtn(d)}</td></tr>`);
    else if (!out.length) out.push(`<tr class="${isT ? 'today' : ''} empty"><td></td><td>${dl}</td><td class="none">일정 없음</td><td>${offBtn(d)}</td></tr>`);
    return out.join('');
  }).join('');
  return head + evCard + habitCard
    + `<h3 class="wsub">분량형</h3><div class="card scroll"><table class="sched"><thead><tr><th>완료</th><th>날짜</th><th>할 일</th><th>쉬는 날</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

// ---------- 계획 ----------
function vPlan() {
  const items = S.books.map(b => {
    const what = isH(b) ? `습관 · ${hMode(b)}${b.goal ? ' · ' + esc(b.goal) : ''}` : `${P.total(b)}${esc(P.unitWord(b))} · ${daysText(b.days)} · ${b.fixed ? '마감 지키기' : '밀리면 마감 연장'}`;
    const evs = evOf(b.id).filter(e => evEnd(e) >= today);
    return { b, g: grpOf(b), html: `<div class="prow" style="${cc(b)}"><span class="dot"></span><span class="t">${nameBtn(b)}<small>${what} · <span class="nw">${mdw(b.start)} ~ ${mdw(b.end)}</span></small></span><button class="btn ghost sm" data-edit="${esc(b.id)}">수정</button></div>${evs.length ? `<div class="sub-ev">${evLine(evs[0])}${evs.length > 1 ? `<button class="link more-ev" data-book="${esc(b.id)}">+ 일정 ${evs.length - 1}개 더</button>` : ''}</div>` : ''}` };
  });
  const evItems = S.events.map(evNow).filter(e => evEnd(e) >= today && !(e.rep && !e.occ)).sort((x, y) => x.date.localeCompare(y.date)).map(e => ({ g: grpOf(e), html: evLine(e, { goal: 1 }) }));
  const pI = items.filter(x => !isH(x.b)), hI = items.filter(x => isH(x.b));
  const due = S.events.filter(evPastDue).sort((x, y) => x.date.localeCompare(y.date));
  const sec = (k, title, arr, pre) => `<section class="tsec" data-k="${k.slice(-1)}">${foldH(k, title, `${arr.length}개`, 0, 'h3')}${isOpen(k) ? (arr.length ? grouped(arr, pre) : '<p class="small">아직 없어요.</p>') : ''}</section>`;
  const rows = items.length || evItems.length ? foldAll('plan', FOLDSETS.plan) + sec('p:e', '개별 일정', evItems, 'e') + sec('p:h', '습관형', hI, 'h') + sec('p:p', '분량형', pI, 'p') : '';
  return `<h1 class="vh">계획</h1><div class="addtop"><button class="btn" id="add">+ 새 목표</button></div>
  ${due.length ? `<div class="card evdue"><h3>확인 안 한 지난 일정 ${due.length}개</h3><p class="small">했으면 완료, 미뤄졌으면 날짜를 바꿔 주세요.</p>${due.map(e => `<div class="evr" style="${evColor(e)}">${EVI}<span class="t"><b>${esc(e.name)}</b><small>${evWhen(e)}${book(e.link) ? ' · ' + esc(book(e.link).name) : ''}</small></span><button class="btn sm" data-evdone="${esc(e.id)}">완료</button><button class="btn ghost sm" data-eedit="${esc(e.id)}">날짜 바꾸기</button></div>`).join('')}</div>` : ''}
  ${rows ? rows : `<div class="card empty"><b>첫 목표를 만들어 보세요</b>책 한 권, 강의 30강, 보고서 5개처럼 분량과 마감을 넣으면 하루 몫으로 나눠 드려요.<br>새벽 기상·계단 오르기처럼 그날 했는지만 체크하는 습관도 올릴 수 있어요.</div>`}
  ${vWeek()}`;
}

// ---------- 진도 ----------
function vGoals() {
  const card = b => {
    if (isH(b)) { const s = hStat(b), pct = s.total ? Math.round(s.done / s.total * 100) : 0;
      return `<div class="card goal" style="${cc(b)}">
      <div class="top"><div>${nameBtn(b)}${tagHtml(b)}</div><span class="pct">${s.done}/${s.total}${b.freq ? '회' : '일'}</span></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="meta"><span>습관${b.goal ? ' · ' + esc(b.goal) : ''}</span><span>${hMode(b)} · ${mdw(b.end)}까지</span><span>${s.recent || ''}${s.rate && s.done + s.missed ? ` · 달성률 ${s.rate}%` : ''}</span></div></div>`; }
    const T = P.total(b), dd = P.donePages(b), pct = Math.round(dd / T * 100), e = endInfo(b);
    return `<div class="card goal" style="${cc(b)}">
      <div class="top"><div>${nameBtn(b)}${tagHtml(b)}</div><span class="pct">${pct}%</span></div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      <div class="meta"><span>${dd}/${T}${esc(P.unitWord(b))}</span><span>${daysText(b.days)} · ${b.fixed ? '마감 지키기' : '밀리면 마감 연장'}</span><span>예상 완료 ${e.txt}</span></div>
    </div>`;
  };
  const pl = S.books.filter(b => !isH(b)), hl = S.books.filter(isH);
  const sec = (k, title, arr) => arr.length ? `<section class="tsec" data-k="${k.slice(-1)}">${foldH(k, title, `${arr.length}개`, 1, 'h3')}${isOpen(k, 1) ? arr.map(card).join('') : ''}</section>` : '';
  const list = S.books.length ? foldAll('prog', FOLDSETS.prog) + sec('g:h', '습관형', hl) + sec('g:p', '분량형', pl) : '';
  return `<div class="day-hd"><h1>진도 <small class="small" style="font-weight:400">${S.books.length}개 진행 중</small></h1></div>${noticeBox(notices(false))}
    ${list ? `<p class="small" style="margin-top:-4px">이름을 누르면 달력과 전체 일정을 볼 수 있어요.</p>${list}` : '<div class="card empty"><b>진행 중인 목표가 없어요</b>계획에서 새 목표를 올리면 여기서 진행률과 예상 완료일을 볼 수 있어요.<div class="btns center"><button class="btn" data-v="plan">계획으로</button></div></div>'}
`;
}

function catCard() {
  const opts = [0, 1, 2].flatMap(i => grpVals(i).map(v => ({ i, v })));
  if (!opts.length) return '';
  const L = ['대분류', '중분류', '소분류'];
  return `<div class="card box"><h3 class="sh">분류 이름 바꾸기</h3>
    <p class="small">같은 이름을 쓴 목표·일정을 한꺼번에 바꿔요. 새 이름을 비우면 그 분류를 지워요(항목은 남아요).</p>
    <label for="c-old">바꿀 분류</label><select id="c-old">${opts.map(o => `<option value="${o.i}|${esc(o.v)}">${L[o.i]} · ${esc(o.v)} (${S.books.concat(S.events).filter(x => grpOf(x)[o.i] === o.v).length}개)</option>`).join('')}</select>
    <label for="c-new">새 이름</label><input id="c-new" maxlength="16" placeholder="예: 자격증">
    <div class="btns"><button class="btn sm" id="c-go">바꾸기</button></div></div>`;
}
// 디자인(S.look)과 글꼴(S.font)은 따로 고르고 기억함. 맨 앞이 기본값. [키, 이름, 설명, 미리보기 바탕, 미리보기 줄 색]
const LOOKS = [
  ['paint', '아크릴', '흰 바탕에 두껍게 바른 물감 (기본)', '#fff', ['#ffe2d8', '#fbe0f0', '#d6ebfb']],
  ['note', '노트', '줄노트 배경', 'linear-gradient(90deg,transparent 5px,#f2a29b 5px 7px,transparent 7px),repeating-linear-gradient(#fffdf5 0 13px,#d6e6f5 13px 14px)', ['#fff', '#fff', '#fff']],
  ['craft', '다이어리', '갈색 종이에 마스킹 테이프', '#e8d8bd', ['#f3b9a2', '#fffaf0', '#a8cbdc']],
  ['chalk', '칠판', '초록 칠판에 분필 색. 늘 어두운 화면', '#2d4c41', ['#ffe490', '#f6c3ec', '#aee0ff']],
  ['now', '깔끔', '군더더기 없는 카드 모양', '#f6f7f9', ['#16191d', '#fff', '#fff']]];
const FONTS = [['gaegu', '손글씨', '끄적인 느낌 (기본)'], ['story', '또박 손글씨', '반듯하게 쓴 느낌'], ['gowun', '고운돋움', '가늘고 부드러움'], ['gothic', '고딕', '가장 또렷함']];
const pickOf = (list, k) => list.find(x => x[0] === k) || list[0];
const lookOf = () => pickOf(LOOKS, S.look), fontOf = () => pickOf(FONTS, S.font);
let barStyle = 'DEFAULT';
function applyUi() {
  const d = document.documentElement.dataset; d.ui = lookOf()[0]; d.font = fontOf()[0];
  // 칠판은 늘 어두우므로 휴대폰 맨 위 시계·배터리 글씨를 밝게
  const want = d.ui === 'chalk' ? 'DARK' : 'DEFAULT';
  if (want !== barStyle) { barStyle = want; try { const B = FB.plug('SystemBars'); if (B) Promise.resolve(B.setStyle({ style: want })).catch(() => {}); } catch (_) {} }
}
const pickCard = (name, label, cls, list, cur, top) => `<div class="card box"><div class="seg ${cls}" role="radiogroup" aria-label="${label}">${list.map(x => `<label><input type="radio" name="${name}" value="${x[0]}" data-${name}="${x[0]}" ${cur === x[0] ? 'checked' : ''}><span>${top(x)}<b>${x[1]}</b><small>${x[2]}</small></span></label>`).join('')}</div></div>`;
const uiCard = () => pickCard('ui', '디자인', 'looks', LOOKS, lookOf()[0], x => `<i class="lkp" aria-hidden="true" style="background:${x[3]}">${x[4].map(c => `<u style="background:${c};border:1px solid rgba(128,128,128,.25)"></u>`).join('')}</i>`);
const fontCard = () => pickCard('font', '글꼴', 'fonts', FONTS, fontOf()[0], x => `<i class="fsm f-${x[0]}" aria-hidden="true">오늘 12쪽</i>`);
function vSet() {
  const sec = (k, title, sub, html) => html ? `<section class="tsec setsec" data-k="${k.slice(-1)}">${foldH(k, title, sub, 0, 'h3')}${isOpen(k) ? html : ''}</section>` : '';
  return `<h2>설정</h2>
  ${foldAll('set')}
  ${sec('s:u', '디자인', lookOf()[1], uiCard())}
  ${sec('s:f', '글꼴', fontOf()[1], fontCard())}
  ${sec('s:n', '오늘 할 일 알림', Noti.cfg.on ? `켜짐 · ${esc(Noti.cfg.time)}` : '꺼짐', notiCard())}
  ${sec('s:c', '분류 이름 바꾸기', '', catCard())}
  ${sec('s:b', '백업', S.lastExport ? `마지막 백업 파일 ${mdw(S.lastExport)}` : '무료', `
  <div class="card box">
    <h3 class="sh">백업 <span class="badge free">무료</span></h3>
    ${FB.ok() ? `<p class="small"><b>자동 백업</b> · 바뀔 때마다 이 휴대폰 안에 하루 1개씩 저장해요(최근 7일). 휴대폰의 구글 백업이 켜져 있으면 앱을 다시 깔 때 같이 돌아와요.</p>
    <p class="small" id="fb-st">${esc(FB.text())}</p>
    ${FB.list.length ? `<div class="two fbrow"><select id="fb-pick" aria-label="되살릴 자동 백업">${FB.list.map(x => `<option value="${esc(x.name)}">${esc(FB.label(x))}</option>`).join('')}</select><button class="btn ghost sm" id="fb-load">이 백업으로 되살리기</button></div>` : ''}` : ''}
    <p class="small" style="margin-top:12px"><b>백업 파일</b> · 휴대폰을 바꾸거나 앱을 지우기 전에 파일로 만들어 구글 드라이브·카톡 나에게 등으로 보내 두세요.</p>
    <p class="small">마지막으로 만든 날: <b>${S.lastExport ? dlabel(S.lastExport) + ` (${P.diff(S.lastExport, today)}일 전)` : '없음'}</b></p>
    <div class="btns"><button class="btn sm" id="exp">${FB.ok() ? '백업 파일 만들어 보내기' : '백업 파일 내려받기'}</button><button class="btn ghost sm" id="impb">백업 파일 불러오기</button></div>
  </div>
`)}
  ${sec('s:g', 'GitHub 자동 백업', esc(BK.status), `
  <div class="card box">
    <h3 class="sh">GitHub 자동 백업 (선택)</h3>
    <p class="small">바뀔 때마다 내 GitHub 비공개 저장소의 backup.json에 저장해요. 토큰은 이 기기에만 저장돼요.</p>
    <p class="small">상태: <b id="bk-st">${esc(BK.status)}</b>${BK.on() ? ` · ${esc(BK.repo())}` : ''}</p>
    ${BK.on() ? `<div class="btns"><button class="btn ghost sm" id="bk-off">자동 백업 끄기</button></div>` : `
    <div class="two"><div><label for="bk-repo">저장소 (아이디/이름)</label><input id="bk-repo" autocomplete="off" placeholder="myid/replan-backup"></div>
    <div><label for="bk-tok">GitHub 토큰</label><input id="bk-tok" type="password" autocomplete="off" placeholder="github_pat_…"></div></div>
    <div class="err" id="bk-err" role="alert"></div>
    <div class="btns"><button class="btn sm" id="bk-on">자동 백업 켜기</button></div>`}
  </div>`)}`;
}
// 쉬는 날을 바꾸고 모든 분량형 계획에 반영
function setOffs(list) {
  S.off = [...new Set(list)].filter(d => d >= P.add(today, -60)).sort(); // 오래된 것은 정리
  plans().forEach(b => P.setOff(b, offOf(b), today));
  save();
}

function calMonths(from, to) {
  const out = []; const d = P.parse(from); d.setDate(1);
  const end = P.parse(to);
  while (d <= end && out.length < 36) { out.push([d.getFullYear(), d.getMonth()]); d.setMonth(d.getMonth() + 1); }
  return out;
}

// 마감을 바꾸면 하루 몫이 어떻게 되는지 비교
function adjBox(b) {
  const uw = esc(P.unitWord(b)), base = extBase(b), need = P.needEnd(b, today);
  const opts = [[b.end, '지금 마감'], [P.add(base, 7), '1주 늘리기'], [P.add(base, 14), '2주 늘리기']];
  if (!opts.some(o => o[0] === need)) opts.push([need, '원래 속도 유지']);
  opts.sort((x, y) => x[0].localeCompare(y[0]));
  return `<h2>마감 조정 미리보기 <small>처음 하루 몫 ${b.base}${uw}</small></h2><div class="card box adj"><table><thead><tr><th>마감</th><th>하루 최대</th><th>예상 완료</th><th></th></tr></thead><tbody>${opts.map(([d, t]) => {
    const pv = P.preview(b, today, d), cur = d === b.end;
    return `<tr${cur ? ' class="today"' : ''}><td>${mdw(d)} <span class="small">${t}</span></td><td>${pv.max}${uw}${pv.max > 2 * b.base ? ' <span class="late">2배↑</span>' : ''}</td><td>${pv.end ? mdw(pv.end) : '-'}</td><td>${cur ? '<span class="small">현재</span>' : `<button class="btn ghost sm" data-endto="${esc(b.id)}|${d}">이걸로</button>`}</td></tr>`;
  }).join('')}</tbody></table></div>`;
}
function vBook() {
  const b = book(bookId);
  if (!b) return '<div class="card empty"><b>목표를 찾을 수 없어요</b></div>';
  if (isH(b)) return vHabit(b);
  const T = P.total(b), dd = P.donePages(b), pct = Math.round(dd / T * 100), e = endInfo(b);
  const plan = P.schedule(b, today).filter(x => !x.done);
  const byDate = {};
  const put = (d, o) => (byDate[d] = byDate[d] || []).push(o);
  b.chunks.forEach(c => { if (c.done && c.n) put(c.done, { kind: 'done', r: c.r }); });
  plan.forEach(x => put(x.date, { kind: 'plan', r: x.r }));
  const doneDates = b.chunks.filter(c => c.done && c.n).map(c => c.done);
  const first = [b.start, ...doneDates].sort()[0];
  const last = [today, ...plan.map(x => x.date)].sort().pop();
  const short = r => r.length ? (r[0][0] === r[r.length - 1][1] ? String(r[0][0]) : r[0][0] + '~' + r[r.length - 1][1]) : '';
  const months = calMonths(first, last);
  const ym = ([y, m]) => `${y}-${String(m + 1).padStart(2, '0')}`;
  let mi = months.findIndex(x => ym(x) === (calYM || today.slice(0, 7)));
  if (mi < 0) mi = 0;
  const [y, m] = months[mi];
  const lead = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate();
  let cells = '<span></span>'.repeat(lead);
  for (let d = 1; d <= n; d++) {
    const ds = P.fmt(new Date(y, m, d)), it = byDate[ds] || [];
    const dn = it.filter(x => x.kind === 'done'), pl = it.find(x => x.kind === 'plan');
    const txt = pl ? short(pl.r) : dn.length ? '✓ ' + short(dn[0].r) : '';
    const off = (isOff(ds) || skips(b).includes(ds)) && !txt;
    const ev = EVR(ds, ds).filter(e => e.link === b.id && evOn(e, ds));
    cells += `<div class="cday${dcls(ds)}${ds === today ? ' now' : ''}${dn.length && !pl ? ' ok' : ''}${pl ? ' has' : ''}${off ? ' offd' : ''}${ev.length ? ' evd' : ''}"${ev.length ? ` title="${esc(ev.map(e => e.name).join(', '))}"` : ''}><b>${d}</b>${holTag(ds)}${ev.length ? `<em>${esc(ev[0].name)}</em>` : ''}${txt ? `<i>${txt}</i>` : off ? '<i>쉬는 날</i>' : ''}</div>`;
  }
  const cal = `<div class="card box"><div class="calhd"><button class="btn ghost sm" ${mi > 0 ? `data-cal="${ym(months[mi - 1])}"` : 'disabled'} aria-label="이전 달">◀</button><h3>${y}년 ${m + 1}월</h3><button class="btn ghost sm" ${mi < months.length - 1 ? `data-cal="${ym(months[mi + 1])}"` : 'disabled'} aria-label="다음 달">▶</button></div>
    <div class="grid">${DOW.map(w => `<span class="w">${w}</span>`).join('')}${cells}</div>${holList(ym([y, m]))}</div>`;

  const planAt = {}; plan.forEach(x => planAt[x.ci] = x.date);
  let all = b.chunks.map((c, ci) => ({ ...c, ci })).filter(c => c.n);
  let lead2 = 0; while (lead2 < all.length && all[lead2].done && all[lead2].done !== today) lead2++;
  const hidden = Math.max(0, lead2 - 3); all = all.slice(hidden);
  // 앞으로 할 칸은 14개까지만 보이고 나머지는 접어 둠
  let cut = all.length, up = 0;
  for (let k = 0; k < all.length; k++) { if (!all[k].done && ++up > 14) { cut = k; break; } }
  const rest = all.slice(cut), restLast = rest.map(c => planAt[c.ci]).filter(Boolean).sort().pop();
  if (!schedAll) all = all.slice(0, cut);
  const moreRow = rest.length ? `<tr class="more"><td colspan="4"><button class="link" data-sched="1">${schedAll ? '접기 ▲' : `나머지 ${rest.length}개 더 보기${restLast ? ` (${mdw(restLast)}까지)` : ''} ▼`}</button></td></tr>` : '';
  // 쉬는 날로 정한 날도 줄로 남겨 두고 '해제'를 보여 줌
  const shownLast = all.filter(c => !c.done).map(c => planAt[c.ci]).filter(Boolean).sort().pop() || today;
  const offRows = [];
  for (let d = today < b.start ? b.start : today; d <= shownLast; d = P.add(d, 1))
    if (b.days.includes(P.dow(d)) && (isOff(d) || skips(b).includes(d))) offRows.push(d);
  const offRow = d => `<tr class="offr${d === today ? ' today' : ''}"><td></td><td>${mdwc(d)}${d === today ? ' 오늘' : ''}</td><td class="none">쉬는 날<br>${skips(b).includes(d) ? '(이 목표만)' : '(모든 목표)'}</td><td>${gOffBtn(b, d)}</td></tr>`;
  const rows = (hidden ? `<tr class="past"><td></td><td colspan="3">앞에 끝낸 ${hidden}개는 줄였어요</td></tr>` : '') + all.map(c => {
    const lab = esc(P.labelR(b, c.r));
    if (c.done) {
      const can = c.done === today;
      return `<tr class="${can ? 'today' : 'past'}"><td><button class="mini on${can ? '' : ' lock'}" ${can ? `data-untick="${c.ci}"` : 'disabled'} aria-label="${lab} 완료 취소">${CHECK}</button></td><td><s class="was">${mdw(c.plan || c.done)}</s> <span class="okd">${mdw(c.done)} ${c.plan && c.done < c.plan ? '미리 완료' : '완료'}</span></td><td><s class="was">${lab}</s></td><td></td></tr>`;
    }
    const d = planAt[c.ci];
    let pre = ''; while (d && offRows.length && offRows[0] < d) pre += offRow(offRows.shift());
    return pre + `<tr class="${d === today ? 'today' : ''}"><td><button class="mini" data-tick="${c.ci}" aria-label="${lab} 완료">${CHECK}</button></td><td>${d ? mdwc(d) + (d === today ? ' 오늘' : '') : '-'}</td><td>${lab}</td><td>${d ? gOffBtn(b, d) : ''}</td></tr>`;
  }).join('') + offRows.map(offRow).join('') + moreRow;
  const w = P.warn(b, today);
  return `<button class="back" data-v="prog">‹ 진도</button>
    <div class="detail-hd" style="${cc(b)}"><h1>${esc(b.name)}</h1>${tagHtml(b)}</div>
    ${w ? warnBox(b.id) : ''}
    <div class="stats"><div class="card"><b>${pct}%</b><span>${dd}/${T}${esc(P.unitWord(b))}</span></div>
      <div class="card"><b>${plan.length}일</b><span>남은 작업일</span></div>
      <div class="card"><b>${e.pe ? mdw(e.pe) : '-'}</b><span>${e.plus > 0 ? `<span class="late">처음 계획보다 ${e.plus}일 늦음</span>` : e.plus < 0 ? `<span class="fast">처음 계획보다 ${-e.plus}일 빠름</span>` : '예상 완료'}</span></div></div>
    <div class="card box" style="${cc(b)}">
      <div class="bar" style="margin-top:0"><i style="width:${pct}%"></i></div>
      <dl class="kv">
        <dt>범위</dt><dd>${esc(P.label(b, b.from, b.to))}</dd>
        <dt>작업 요일</dt><dd>${daysText(b.days)}${b.wt ? ' · 비율 ' + WEEK.filter(i => b.days.includes(i) && b.wt[i]).map(i => DOW[i] + '×' + b.wt[i]).join(' ') : ''}</dd>
        ${b.cap ? `<dt>하루 최대</dt><dd>${b.cap}${esc(P.unitWord(b))}</dd>` : ''}
        <dt>마감</dt><dd>${b.fixed ? '지키기<br>' + dlabel(b.end) + '까지' : '밀리면 연장<br>(하루 몫 그대로)'}</dd>
        <dt>시작일</dt><dd>${dlabel(b.start)}</dd>
        <dt>처음 계획</dt><dd>${dlabel(planLast(b))} 완료${b.edits ? ` · 수정 ${b.edits}번` : ''}</dd>
      </dl>
      <div class="btns"><button class="btn ghost sm" data-edit="${esc(b.id)}">계획 수정</button>
      ${delId === b.id ? `<button class="btn red sm" data-delok="${esc(b.id)}">정말 삭제</button><button class="btn ghost sm" data-delno="1">취소</button>` : `<button class="btn ghost sm" data-del="${esc(b.id)}">삭제</button>`}</div>
    </div>
    ${b.fixed && !b.done && P.remaining(b) ? adjBox(b) : ''}
    ${evSection(b)}
    <h2>달력</h2>${cal}
    ${foldH('o:sched', '전체 일정', `${plan.length}일 남음`)}
    ${schedHint(1)}${isOpen('o:sched') ? (rows ? `<div class="card scroll"><table class="sched"><thead><tr><th>완료</th><th>날짜</th><th>분량</th><th>쉬는 날</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="small">남은 일정이 없어요.</p>') : ''}`;
}

function calBox(from, to, cell) {
  const months = calMonths(from, to);
  const ym = ([y, m]) => `${y}-${String(m + 1).padStart(2, '0')}`;
  let mi = months.findIndex(x => ym(x) === (calYM || today.slice(0, 7)));
  if (mi < 0) mi = Math.max(0, today < from ? 0 : months.length - 1);
  const [y, m] = months[mi];
  const lead = new Date(y, m, 1).getDay(), n = new Date(y, m + 1, 0).getDate();
  let cells = '<span></span>'.repeat(lead);
  for (let d = 1; d <= n; d++) cells += cell(P.fmt(new Date(y, m, d)), d);
  return `<div class="card box"><div class="calhd"><button class="btn ghost sm" ${mi > 0 ? `data-cal="${ym(months[mi - 1])}"` : 'disabled'} aria-label="이전 달">◀</button><h3>${y}년 ${m + 1}월</h3><button class="btn ghost sm" ${mi < months.length - 1 ? `data-cal="${ym(months[mi + 1])}"` : 'disabled'} aria-label="다음 달">▶</button></div>
    <div class="grid">${DOW.map(w => `<span class="w">${w}</span>`).join('')}${cells}</div>${holList(ym([y, m]))}</div>`;
}
function vHabit(b) {
  const s = hStat(b), log = b.log || {}, pct = s.total ? Math.round(s.done / s.total * 100) : 0, U = b.freq ? '회' : '일';
  const cal = calBox(b.start, b.end, (ds, d) => {
    const inP = ds >= b.start && ds <= b.end, off = inP && isOff(ds), ok = log[ds];
    const skip = !b.freq && inP && !off && !ok && ds < today && b.days.includes(P.dow(ds));
    const plan = !ok && !skip && !off && inP && ds >= today && hDue(b, ds);
    return `<div class="cday${dcls(ds)}${ds === today ? ' now' : ''}${ok ? ' ok' : ''}${skip ? ' miss' : ''}${plan ? ' has' : ''}${off ? ' offd' : ''}"><b>${d}</b>${holTag(ds)}${ok ? '<i>✓ 했음</i>' : skip ? '<i>안 함</i>' : off ? '<i>쉬는 날</i>' : ''}</div>`;
  });
  return `<button class="back" data-v="prog">‹ 진도</button>
    <div class="detail-hd" style="${cc(b)}"><h1>${esc(b.name)}</h1>${tagHtml(b)}</div>
    <div class="stats"><div class="card"><b>${s.recent ? s.recent.replace(/^(최근 7일|이번 주) /, '') : '-'}</b><span>${b.freq ? '이번 주' : '최근 7일'}</span></div>
      <div class="card"><b>${s.done + s.missed ? s.rate + '%' : '-'}</b><span>지금까지 달성률</span></div>
      <div class="card"><b>${s.done}/${s.total}${U}</b><span>전체 기간</span></div></div>
    <div class="card box" style="${cc(b)}">
      <div class="bar" style="margin-top:0"><i style="width:${pct}%"></i></div>
      <dl class="kv">
        <dt>종류</dt><dd>습관형</dd>
        ${b.goal ? `<dt>하루 목표</dt><dd>${esc(b.goal)}</dd>` : ''}
        <dt>방식</dt><dd>${b.freq ? `주 ${b.freq}회 (요일 자유)` : daysText(b.days)}</dd>
        <dt>기간</dt><dd>${dlabel(b.start)} ~ ${dlabel(b.end)}</dd>
        <dt>남은 횟수</dt><dd>${s.left}${U}${s.streak > 1 ? ` · ${s.streak}${s.unit} 연속 달성` : ''}</dd>
      </dl>
      <div class="btns">${hDue(b, today) ? `<button class="btn sm" data-hb="${esc(b.id)}">${log[today] ? '오늘 했음 취소' : '오늘 했어요'}</button>` : ''}<button class="btn ghost sm" data-edit="${esc(b.id)}">수정</button>
      ${delId === b.id ? `<button class="btn red sm" data-delok="${esc(b.id)}">정말 삭제</button><button class="btn ghost sm" data-delno="1">취소</button>` : `<button class="btn ghost sm" data-del="${esc(b.id)}">삭제</button>`}</div>
    </div>
    ${evSection(b)}
    <h2>달력 <small>남은 횟수를 다 채우거나 기간이 끝나면 완료 목록으로 옮겨져요</small></h2>${cal}`;
}

// ---------- 기록 ----------
const rk = x => x.id + '|' + x.done + '|' + x.name;
const ek = e => 'ev|' + e.id;
function recCard(x) {
  return `<div class="card box"><span class="badge">${x.kind === 'habit' ? '습관' : '완료'}</span><h3>${esc(x.name)}${x.tag ? `<span class="tag" style="--cc:var(--c5)">${esc(x.tag)}</span>` : ''}</h3>
    <dl class="kv">${x.kind === 'habit' ? `
      <dt>기간</dt><dd>${mdw(x.start)} ~ ${dlabel(x.done)}</dd>
      <dt>한 ${x.freq ? '횟수' : '날'}</dt><dd>${x.doneDays}/${x.planDays}${x.freq ? '회' : '일'} (${x.rate}%)</dd>${x.goal ? `<dt>하루 목표</dt><dd>${esc(x.goal)}</dd>` : ''}
    ` : `
      <dt>기간</dt><dd>${mdw(x.start)} ~ ${dlabel(x.done)}</dd>
      <dt>계획 / 실제</dt><dd>${x.planDays}일 / ${x.realDays}일${x.realDays > x.planDays ? ` <span class="late">+${x.realDays - x.planDays}</span>` : x.realDays < x.planDays ? ` <span class="fast">-${x.planDays - x.realDays}</span>` : ''}</dd>
      <dt>작업한 날</dt><dd>${x.studyDays}일</dd>
      <dt>분량</dt><dd>${x.amount}${esc(unitName(x))}</dd>`}
    </dl><label class="rsel"><input type="checkbox" data-rsel="${esc(rk(x))}"${recSel.has(rk(x)) ? ' checked' : ''}> 선택</label></div>`;
}
function evRecCard(e) {
  const g = book(e.link);
  return `<div class="card box" style="${evColor(e)}"><span class="badge">일정</span><h3>${esc(e.name)}${e.tag ? `<span class="tag" style="--cc:var(--c5)">${esc(e.tag)}</span>` : ''}</h3>
    <dl class="kv"><dt>날짜</dt><dd>${evWhen(e)}</dd>${g ? `<dt>목표</dt><dd>${esc(g.name)}</dd>` : ''}${e.memo ? `<dt>메모</dt><dd>${esc(e.memo)}</dd>` : ''}</dl>
    <div class="btns" style="margin-top:6px"><button class="btn ghost sm" data-evdone="${esc(e.id)}">완료 취소</button></div>
    <label class="rsel"><input type="checkbox" data-rsel="${esc(ek(e))}"${recSel.has(ek(e)) ? ' checked' : ''}> 선택</label></div>`;
}
function vRec() {
  const r = [...S.records].sort((a, z) => z.done.localeCompare(a.done));
  const ev = S.events.filter(e => !e.rep && e.done).sort((a, z) => evEnd(z).localeCompare(evEnd(a)));
  if (!r.length && !ev.length) return '<h2>완료</h2><div class="card empty"><b>아직 끝낸 목표가 없어요</b>목표를 끝까지 마치거나 습관 기간을 채우면, 확인한 개별 일정과 함께 여기에 쌓여요.</div>';
  const pr = r.filter(x => x.kind !== 'habit'), hr = r.filter(x => x.kind === 'habit'), onTime = pr.filter(x => x.realDays <= x.planDays).length;
  const grp = (k, title, n, body) => `<section class="recg">${foldH(k, title, `${n}개`)}${isOpen(k) ? (n ? `<div class="rec">${body}</div>` : '<p class="small">아직 없어요.</p>') : ''}</section>`;
  return `<h2>완료</h2>
  <div class="stats"><div class="card"><b>${r.length}개</b><span>끝낸 목표</span></div><div class="card"><b>${r.reduce((a, x) => a + x.studyDays, 0)}일</b><span>작업한 날</span></div><div class="card"><b>${pr.length ? Math.round(onTime / pr.length * 100) + '%' : '-'}</b><span>계획 안에 끝냄</span></div></div>
  ${grp('o:rp', '분량형', pr.length, pr.map(recCard).join(''))}
  ${grp('o:rh', '습관형', hr.length, hr.map(recCard).join(''))}
  ${grp('o:re', '개별 일정', ev.length, ev.map(evRecCard).join(''))}
  ${recSel.size ? `<div class="card delbar"><span>${recSel.size}개 선택${recAsk ? ' · 지우면 되돌릴 수 없어요' : ''}</span><span class="btns" style="margin:0">${recAsk
    ? `<button class="btn red sm" data-recdelok="1">정말 삭제</button><button class="btn ghost sm" data-recclear="1">취소</button>`
    : `<button class="btn red sm" data-recdel="1">선택 삭제</button><button class="btn ghost sm" data-recclear="1">선택 해제</button>`}</span></div>` : ''}`;
}

// ---------- 목표 만들기 / 수정 ----------
function vForm() {
  const ev = evt(editId), b = ev ? null : book(editId);
  const f = ev ? Object.assign({ kind: 'event', start: today, end: today, days: [1, 2, 3, 4, 5], color: 0 }, ev) : b || { kind: 'plan', goal: '', name: '', tag: '', color: S.books.length % COLORS, unit: 'count', uword: '', from: 1, to: '', units: '', starts: null, start: today, end: P.endOf(today, 30, 'd'), days: [1, 2, 3, 4, 5], fixed: false, cap: 0, wt: null, grp: ['', '', ''] };
  if (!b && !ev && newKind === 'event') f.kind = 'event';
  const g = grpOf(f), isE = f.kind === 'event', lk = ev ? ev.link : newLink;
  return `<button class="back" data-back="1">‹ 취소</button><h2 style="margin-top:10px">${ev ? '일정 수정' : b ? '계획 수정' : isE ? '개별 일정' : '새 목표'}</h2>
  <form id="form" novalidate>
    <label>종류</label>
    <div class="seg" role="radiogroup" aria-label="목표 종류">
      <label><input type="radio" name="f-kind" value="plan" ${isH(f) || isE ? '' : 'checked'} ${b || ev ? 'disabled' : ''}><span><b>분량형</b><small>끝내야 할 양이 있을 때. 책 300쪽, 강의 30강. 못 한 몫은 다음 작업일로 넘어가요</small></span></label>
      <label><input type="radio" name="f-kind" value="habit" ${isH(f) ? 'checked' : ''} ${b || ev ? 'disabled' : ''}><span><b>습관형</b><small>반복하는 게 목적일 때. 새벽 기상, 운동. 그날 했는지만 체크하고 넘기지 않아요</small></span></label>
      <label><input type="radio" name="f-kind" value="event" ${isE ? 'checked' : ''} ${b || ev ? 'disabled' : ''}><span><b>개별 일정</b><small>날짜만 있는 일. 접수일, 시험일, 발표일. 목표에 연결해 같이 볼 수 있어요</small></span></label>
    </div>
    <label for="f-name">목표 이름</label><input id="f-name" value="${esc(f.name)}" placeholder="예: 정보처리기사 필기, 클린 코드 읽기, 분기 보고서">
    <div id="f-ewrap">
      <div class="two"><div><label for="f-edate">날짜 (시작)</label><input id="f-edate" type="date" value="${esc(f.date || today)}"></div>
        <div><label for="f-eend" id="f-eendl">${f.rep ? '반복 끝나는 날 <span class="small">(비우면 1년)</span>' : '끝나는 날 <span class="small">(기간일 때)</span>'}</label><input id="f-eend" type="date" value="${esc(f.rep ? f.until || '' : f.end && f.end > f.date ? f.end : '')}"></div></div>
      <label for="f-erep">반복</label>
      <select id="f-erep"><option value="">안 함</option><option value="w" ${f.rep && f.rep.t === 'w' ? 'selected' : ''}>매주 · 요일 고르기</option><option value="md" ${f.rep && f.rep.t === 'md' ? 'selected' : ''}>매달 · 같은 날짜</option><option value="mw" ${f.rep && f.rep.t === 'mw' ? 'selected' : ''}>매달 · 같은 주·요일</option></select>
      <div class="days" id="f-erw">${WEEK.map(i => `<label><input type="checkbox" id="f-ed${i}" ${(f.rep && f.rep.days ? f.rep.days : [P.dow(f.date || today)]).includes(i) ? 'checked' : ''}><span>${DOW[i]}</span></label>`).join('')}</div>
      <div class="quick" id="f-eq" role="group" aria-label="일정 기간 빠른 선택">${[[1, '하루'], [2, '2일'], [3, '3일'], [5, '5일'], [7, '1주']].map(([n, t]) => `<button type="button" class="btn ghost sm" data-elen="${n}">${t}</button>`).join('')}</div>
      <label for="f-etime">시간 <span class="small">(선택)</span></label><input id="f-etime" type="time" value="${esc(f.time || '')}">
      <label for="f-elink">연결할 목표 <span class="small">(선택)</span></label>
      <select id="f-elink"><option value="">연결 안 함</option>${S.books.map(x => `<option value="${esc(x.id)}" ${x.id === lk ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>
      ${ev && book(ev.link) ? `<div class="btns" id="f-unw" style="margin-top:8px"><button class="btn ghost sm" type="button" data-evun="${esc(ev.id)}">연결 해제</button></div>` : ''}
      <label for="f-ememo">메모 <span class="small">(선택)</span></label><input id="f-ememo" value="${esc(f.memo || '')}" placeholder="예: 큐넷 접수, 수험표 출력" maxlength="40">
    </div>
    <details class="more" id="f-gwrap" ${g.some(Boolean) ? 'open' : ''}><summary><span>분류 (선택)</span> <span class="small">${g.some(Boolean) ? esc(g.filter(Boolean).join(' › ')) : '대분류 › 중분류 › 소분류로 묶기'}</span></summary>
    <p class="small" style="margin:8px 0 0">계획 화면에서 이대로 묶여요.</p>
    <div class="three">${['대분류 · 예: 자기계발', '중분류 · 예: 자격증', '소분류 · 예: 기사'].map((ph, i) => `<input id="f-g${i + 1}" list="dl-g${i + 1}" value="${esc(g[i])}" placeholder="${ph}" maxlength="16" aria-label="${ph.split(' ')[0]}"><datalist id="dl-g${i + 1}">${grpVals(i).map(v => `<option value="${esc(v)}">`).join('')}</datalist>`).join('')}</div></details>
    <div id="f-hwrap"><label for="f-goal">하루 목표 (선택)</label><input id="f-goal" value="${esc(f.goal || '')}" placeholder="예: 6시 전 기상, 10층, 물 2L" maxlength="20">
      <label>하는 방식</label>
      <div class="seg" role="radiogroup" aria-label="습관 방식">
        <label><input type="radio" name="f-hm" value="days" ${f.freq ? '' : 'checked'}><span><b>요일 정하기</b><small>정한 요일마다 체크</small></span></label>
        <label><input type="radio" name="f-hm" value="freq" ${f.freq ? 'checked' : ''}><span><b>주 N회</b><small>요일 상관없이 한 주에 N번</small></span></label>
      </div>
      <div id="f-freqw"><label for="f-freq">한 주에 몇 번</label><input id="f-freq" type="number" inputmode="numeric" min="1" max="7" value="${esc(f.freq || 3)}"></div>
    </div>
    <div id="f-pwrap">
    <select id="f-unit" hidden aria-hidden="true">${b && b.unit === 'page' ? '<option value="page">쪽</option>' : ''}${b && b.unit === 'unit' ? '<option value="unit">장 + 쪽</option>' : ''}<option value="count">개수</option></select>
    <div id="f-uwrap">
      <div class="two"><div><label for="f-units">장 수</label><input id="f-units" type="number" inputmode="numeric" min="1" value="${esc(f.units || '')}"></div>
      <div><label for="f-starts">장별 시작 쪽 (선택)</label><input id="f-starts" value="${esc(f.starts ? f.starts.join(', ') : '')}" placeholder="1, 22, 45 · 비우면 고르게"></div></div>
    </div>
    <div id="f-cwrap"><label for="f-uword">분량 단위</label><input id="f-uword" value="${esc(f.uword || '')}" placeholder="개 · 강 · 문제 · 건 · 회 (비우면 개)" maxlength="6"></div>
    <div class="two">
      <div><label for="f-from">${b ? '다음에 할' : '시작'} <span class="uw">쪽</span></label><input id="f-from" type="number" inputmode="numeric" min="1" value="${esc(b && !isH(b) ? P.firstUndonePage(b) : f.from)}"></div>
      <div><label for="f-to">마지막 <span class="uw">쪽</span></label><input id="f-to" type="number" inputmode="numeric" min="1" value="${esc(f.to)}" placeholder="예: 320"></div>
    </div>
    </div>
    <div id="f-swrap">
    <div class="two">
      <div><label for="f-start">시작일</label><input id="f-start" type="date" value="${esc(f.start)}"></div>
      <div><label for="f-end">마감일</label><input id="f-end" type="date" value="${esc(f.end)}"></div>
    </div>
    <label for="f-n">기간으로 정하기</label>
    <div class="two"><input id="f-n" type="number" inputmode="numeric" min="1" placeholder="숫자 (예: 30)">
      <select id="f-u" aria-label="기간 단위"><option value="d">일</option><option value="w">주</option><option value="m">개월</option></select></div>
    <p class="small" id="f-nsum" style="margin:6px 0 0"></p>
    <div class="quick" role="group" aria-label="기간 빠른 선택">${[[1, 'w', '1주'], [2, 'w', '2주'], [1, 'm', '1개월'], [2, 'm', '2개월'], [3, 'm', '3개월']].map(([n, u, t]) => `<button type="button" class="btn ghost sm" data-q="${n}${u}">${t}</button>`).join('')}</div>
    </div>
    <details class="more" id="f-more" ${b ? 'open' : ''}><summary><span>더 보기</span> <span class="small" id="f-msum"></span></summary>
    <div id="f-dwrap"><label id="f-dlab">작업 요일</label>
    <div class="days">${WEEK.map(i => `<label><input type="checkbox" id="f-d${i}" ${f.days.includes(i) ? 'checked' : ''}><span>${DOW[i]}</span></label>`).join('')}</div>
    <div class="quick"><button type="button" class="btn ghost sm" data-dset="12345">평일</button><button type="button" class="btn ghost sm" data-dset="06">주말</button><button type="button" class="btn ghost sm" data-dset="0123456">매일</button></div>
    <p class="dsum" id="f-dsum" aria-live="polite"></p></div>
    <div id="f-xwrap">
      <label>요일별 비율 <span class="small">1 = 보통, 2 = 그날 두 배</span></label>
      <div class="wts">${WEEK.map(i => `<label id="f-wl${i}"><span>${DOW[i]}</span><select id="f-w${i}" aria-label="${DOW[i]}요일 비율">${[0.5, 1, 1.5, 2, 3].map(v => `<option value="${v}" ${(+((f.wt || {})[i]) || 1) === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>`).join('')}</div>
      <label for="f-cap">하루 최대 분량 <span class="small">(선택)</span></label>
      <input id="f-cap" type="number" inputmode="numeric" min="1" value="${esc(f.cap || '')}" placeholder="비우면 제한 없음 · 예: 30">
      <p class="small" style="margin:6px 0 0">밀려도 하루에 이보다 많이 배정하지 않아요. 넘치는 분량은 다음 작업일로 가요.</p>
    </div>
    <div id="f-fwrap">
    <div class="seg" role="radiogroup" aria-label="밀렸을 때">
      <label><input type="radio" name="f-fx" value="0" ${f.fixed ? '' : 'checked'}><span><b>밀리면 마감 연장</b><small>하루 몫은 그대로, 끝나는 날이 늦어져요</small></span></label>
      <label><input type="radio" name="f-fx" value="1" ${f.fixed ? 'checked' : ''}><span><b>마감 지키기</b><small>마감은 그대로, 남은 날의 하루 몫이 늘어요(2배 넘으면 알림)</small></span></label>
    </div></div>
    <div><div><label>색</label><div class="colors">${Array.from({ length: COLORS }, (_, i) => `<label><input type="radio" name="f-color" value="${i}" ${!isHex(f.color) && ((f.color | 0) % COLORS) === i ? 'checked' : ''} aria-label="색 ${i + 1}"><span style="--cc:var(--c${i})"></span></label>`).join('')}<label class="cpick" title="색상표에서 고르기"><input type="radio" name="f-color" value="pick" ${isHex(f.color) ? 'checked' : ''} aria-label="색상표에서 고르기"><span class="${isHex(f.color) ? '' : 'rb'}" style="--cc:${isHex(f.color) ? f.color : '#7048e8'}"></span><input type="color" id="f-cpick" value="${isHex(f.color) ? f.color : '#7048e8'}" aria-label="색상표"></label></div></div></div>
    </details>
    <div class="preview" id="f-pre" aria-live="polite"></div>
    <div class="err" id="f-err" role="alert"></div>
    <div class="btns"><button class="btn" type="submit" id="f-sub">${b || ev ? '수정 저장' : isE ? '일정 추가' : '계획 만들기'}</button><button class="btn ghost" type="button" data-back="1">취소</button>${ev ? `<button class="btn ghost" type="button" data-evdel="${esc(ev.id)}">삭제</button>` : ''}</div>
  </form>`;
}

function readForm() {
  const v = id => $(id).value.trim();
  const unit = v('f-unit');
  const col0 = document.querySelector('input[name=f-color]:checked');
  const col = col0 && col0.value === 'pick' ? { value: $('f-cpick').value } : col0;
  const kind = (document.querySelector('input[name=f-kind]:checked') || {}).value || 'plan';
  const grp = [1, 2, 3].map(i => v('f-g' + i)), tag = grp.filter(Boolean).pop() || '';
  if (kind === 'event') {
    const e0 = $('f-edate').value, e1 = $('f-eend').value;
    const rt = $('f-erep').value, rep = rt ? { t: rt } : null;
    if (rt === 'w') rep.days = WEEK.filter(i => $('f-ed' + i).checked);
    const e = { kind, name: v('f-name'), date: e0, end: !rep && e1 && e1 > e0 ? e1 : '', rep, until: rep && e1 ? e1 : '', time: $('f-etime').value, link: $('f-elink').value, memo: v('f-ememo'), grp, tag };
    return { f: e, err: !e.name ? '일정 이름을 써 주세요.' : !e.date ? '날짜를 골라 주세요.' : e1 && e1 < e0 ? '끝나는 날이 시작보다 앞이에요.' : rt === 'w' && !rep.days.length ? '반복할 요일을 골라 주세요.' : '' };
  }
  if (kind === 'habit') {
    const fm = (document.querySelector('input[name=f-hm]:checked') || {}).value === 'freq';
    const h = { kind, name: v('f-name'), tag, grp, color: col ? (isHex(col.value) ? col.value : +col.value) : 0, goal: v('f-goal'), start: $('f-start').value, end: $('f-end').value,
      freq: fm ? parseInt(v('f-freq')) || 0 : 0, days: fm ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, 5, 6].filter(i => $('f-d' + i).checked) };
    let err = '';
    if (!h.name) err = '목표 이름을 써 주세요.';
    else if (!h.start || !h.end || h.end < h.start) err = '마감일이 시작일보다 뒤여야 해요.';
    else if (fm && !(h.freq >= 1 && h.freq <= 7)) err = '한 주에 1~7번 사이로 정해 주세요.';
    else if (!h.days.length) err = '요일을 하루 이상 골라 주세요.';
    return { f: h, err };
  }
  const f = {
    name: v('f-name'), tag, grp, color: col ? (isHex(col.value) ? col.value : +col.value) : 0, unit, uword: unit === 'count' ? (v('f-uword') || '개') : '',
    from: parseInt(v('f-from')), to: parseInt(v('f-to')),
    start: $('f-start').value, end: $('f-end').value,
    days: [0, 1, 2, 3, 4, 5, 6].filter(i => $('f-d' + i).checked), fixed: (document.querySelector('input[name=f-fx]:checked') || {}).value === '1',
    units: unit === 'unit' ? parseInt(v('f-units')) || 0 : 0,
    starts: unit === 'unit' && v('f-starts') ? v('f-starts').split(/[,\s]+/).map(Number).filter(n => n > 0).sort((a, z) => a - z) : null,
    cap: Math.max(0, parseInt(v('f-cap')) || 0), wt: null
  };
  f.days.forEach(i => { const w = +$('f-w' + i).value; if (w && w !== 1) (f.wt = f.wt || {})[i] = w; });
  let err = '';
  if (!f.name) err = '목표 이름을 써 주세요.';
  else if (!(f.from >= 1) || !(f.to >= f.from)) err = '분량 범위를 확인해 주세요(시작 ≤ 마지막).';
  else if (f.to - f.from > 20000) err = '분량이 너무 커요. 2만 이하로 나눠 주세요.';
  else if (unit === 'unit' && !(f.units >= 1)) err = '장 수를 써 주세요.';
  else if (!f.start || !f.end || f.end < f.start) err = '마감일이 시작일보다 뒤여야 해요.';
  else if (!f.days.length) err = '작업 요일을 하루 이상 골라 주세요.';
  return { f, err };
}

function preview() {
  const { f, err } = readForm();
  const hab = f.kind === 'habit', isE = f.kind === 'event';
  ['f-swrap', 'f-more'].forEach(id => $(id).style.display = isE ? 'none' : '');
  $('f-ewrap').style.display = isE ? '' : 'none';
  if ($('f-sub') && !editId) $('f-sub').textContent = isE ? '일정 추가' : '계획 만들기';
  if (isE) { $('f-hwrap').style.display = 'none'; $('f-pwrap').style.display = 'none';
    $('f-name').placeholder = '예: 필기 원서 접수 마감, 필기 시험일, 합격 발표';
    const g = book(f.link);
    $('f-erw').style.display = f.rep && f.rep.t === 'w' ? '' : 'none'; $('f-eq').style.display = f.rep ? 'none' : '';
    $('f-eendl').innerHTML = f.rep ? '반복 끝나는 날 <span class="small">(비우면 1년)</span>' : '끝나는 날 <span class="small">(기간일 때)</span>';
    if (f.rep && f.date) { const n = evOcc(f, f.date, P.add(f.date, 400)), nx = n.find(d => d >= today);
      $('f-pre').innerHTML = `<b>↻ ${repText(f)}</b> · ${f.until ? `모두 ${n.length}번` : '끝나는 날을 비우면 1년 동안'}${nx ? ` · 다음 ${mdw(nx)} ${dday(nx)}` : ''}${repNote(f)}`; return; }
    $('f-pre').innerHTML = f.date ? `<b>${f.end ? `${dlabel(f.date)} ~ ${dlabel(f.end)} (${P.diff(f.date, f.end) + 1}일)` : dlabel(f.date)}${f.time ? ' ' + f.time : ''}</b> · ${dday(f.date)}${g ? ` · 「${esc(g.name)}」 상세와 이번 주 일정에 같이 보여요` : ' · 계획과 이번 주 일정에 보여요'}` : '날짜를 고르면 D-day를 알려 드려요.';
    return; }
  $('f-hwrap').style.display = hab ? '' : 'none'; $('f-pwrap').style.display = hab ? 'none' : ''; $('f-fwrap').style.display = hab ? 'none' : ''; $('f-xwrap').style.display = hab ? 'none' : '';
  $('f-dlab').textContent = hab ? '하는 요일' : '작업 요일';
  $('f-name').placeholder = hab ? '예: 새벽에 일어나기, 계단 오르기, 물 마시기' : '예: 정보처리기사 필기, 클린 코드 읽기, 분기 보고서';
  const tg = v => v ? ' · ' + esc(v) : '';
  if (hab) {
    const fm = !!f.freq || (document.querySelector('input[name=f-hm]:checked') || {}).value === 'freq';
    $('f-freqw').style.display = fm ? '' : 'none'; $('f-dwrap').style.display = fm ? 'none' : '';
    const d = WEEK.filter(i => $('f-d' + i).checked);
    $('f-dsum').innerHTML = d.length ? `하는 요일: <b>${daysText(d)}</b> (주 ${d.length}일)` : '<b class="no">요일을 하나 이상 골라 주세요</b>';
    $('f-msum').innerHTML = fm ? `분류·색${tg(f.tag)}` : `${d.length ? daysText(d) : '요일 없음'}${tg(f.tag)}`;
    if (err) { $('f-pre').textContent = '내용을 채우면 몇 번 하게 되는지 알려 드려요.'; return; }
    $('f-pre').innerHTML = (f.freq ? `한 주에 <b>${f.freq}번</b>, 요일은 자유` : `기간 중 <b>${P.studyDays(f.start, f.end, f.days, offs()).length}일</b> 체크`) + ' · 못 한 날은 다음 날로 넘기지 않아요.';
    return;
  }
  $('f-dwrap').style.display = '';
  const word = f.unit === 'count' ? (f.uword || '개') : '쪽';
  document.querySelectorAll('.uw').forEach(e => e.textContent = f.unit === 'count' ? '번호' : '쪽');
  $('f-uwrap').style.display = f.unit === 'unit' ? '' : 'none';
  $('f-cwrap').style.display = f.unit === 'count' ? '' : 'none';
  const d = WEEK.filter(i => $('f-d' + i).checked);
  $('f-dsum').innerHTML = d.length ? `작업 요일: <b>${daysText(d)}</b> (주 ${d.length}일)` : '<b class="no">작업 요일을 하나 이상 골라 주세요</b>';
  WEEK.forEach(i => $('f-wl' + i).style.display = d.includes(i) ? '' : 'none');
  $('f-msum').innerHTML = `${d.length ? daysText(d) : '요일 없음'} · ${f.fixed ? '마감 지키기' : '밀리면 마감 연장'}${f.wt ? ' · 요일별 비율' : ''}${f.cap ? ` · 하루 최대 ${f.cap}` : ''}${tg(f.tag)}`;
  const pre = $('f-pre');
  if (err) { pre.textContent = '내용을 채우면 하루 몫을 계산해 드려요.'; return; }
  const b = book(editId);
  // 실제 계산 규칙으로 미리 만들어 봄 (원본은 그대로)
  let tmp;
  if (b) { tmp = JSON.parse(JSON.stringify(b)); tmp.off = offs().slice(); P.edit(tmp, Object.assign({}, f, { next: f.from }), today); P.sync(tmp, today); }
  else { tmp = P.make(Object.assign({}, f, { id: 'tmp' }), today); tmp.off = offs().slice(); P.replan(tmp, today); P.sync(tmp, today); }
  const s = P.schedule(tmp, today).filter(x => !x.done).map(x => x.n), pe = P.projectedEnd(tmp, today);
  if (!s.length) { pre.textContent = '그 기간에는 작업하는 날이 없어요. 마감일이나 요일을 바꿔 주세요.'; return; }
  const lo = Math.min(...s), hi = Math.max(...s);
  pre.innerHTML = `작업일 <b>${s.length}일</b> · 하루 <b>${lo === hi ? lo : lo + '~' + hi}${esc(word)}</b> · 마감 <b>${dlabel(f.end)}</b>`
    + (pe && pe > f.end ? `<br><b class="no">하루 최대 ${f.cap}${esc(word)}로는 마감까지 다 못 해요. 예상 완료 ${dlabel(pe)}</b>` : '')
    + (s.length < P.studyDays(today > f.start ? today : f.start, f.end, f.days, offs()).length ? `<br><span class="small">분량이 날보다 적어서 쉬는 날이 섞여요.</span>` : '');
}

function submit(e) {
  e.preventDefault(); fresh();
  const { f, err } = readForm();
  if (err) { $('f-err').textContent = err; return; }
  if (f.kind === 'event') {
    const o = evt(editId), data = { name: f.name, date: f.date, end: f.end, rep: f.rep, until: f.until, time: f.time, link: f.link, memo: f.memo, grp: f.grp, tag: f.tag };
    if (o) Object.assign(o, data); else S.events.push(Object.assign({ id: 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), done: false, created: today }, data));
    save(); toast(o ? '일정을 고쳤어요.' : `일정을 추가했어요. ${dday(f.date)}`); editId = null;
    if (book(f.link)) { bookId = f.link; go('book'); } else go('plan'); return;
  }
  const b = book(editId);
  if (f.kind === 'habit') {
    if (b) { Object.assign(b, { name: f.name, tag: f.tag, grp: f.grp, color: f.color, goal: f.goal, start: f.start, end: f.end, days: f.days, freq: f.freq }); b.edits = (b.edits | 0) + 1; save(); toast('수정했어요.'); bookId = b.id; editId = null; go('book'); return; }
    const nb = Object.assign({ id: 'h' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), log: {}, created: today }, f);
    S.books.push(nb); save(); toast('습관을 만들었어요.'); editId = null; bookId = nb.id; go('book'); return;
  }
  if (b) {
    P.edit(b, Object.assign({}, f, { next: f.from }), today); P.sync(b, today); b.grp = f.grp; b.edits = (b.edits | 0) + 1;
    save(); toast('수정했어요. 오늘부터 다시 나눴어요.');
    bookId = b.id; editId = null; go('book');
  } else {
    const nb = P.make(f, today); nb.grp = f.grp; P.sync(nb, today); S.books.push(nb);
    save(); toast('계획을 만들었어요.');
    editId = null; bookId = nb.id; go('book');
  }
}

// ---------- 그리기 ----------
function render() {
  applyUi();
  const nv = view === 'book' ? 'prog' : view === 'form' ? 'plan' : view;
  ['plan', 'today', 'prog', 'rec', 'set'].forEach(v => $('t-' + v).setAttribute('aria-current', nv === v ? 'page' : 'false'));
  $('main').innerHTML = ({ plan: vPlan, prog: vGoals, rec: vRec, form: vForm, book: vBook, set: vSet }[view] || vToday)();
  if (view === 'form') {
    $('f-unit').value = book(editId) && !isH(book(editId)) ? book(editId).unit : 'count';
    $('form').addEventListener('submit', submit);
    $('form').addEventListener('input', preview);
    let edTouched = !!(evt(editId) && evt(editId).rep && evt(editId).rep.days); // 저장된 요일은 날짜를 바꿔도 그대로
    $('form').addEventListener('change', ev => {
      const id = ev.target.id || '';
      if (/^f-ed\d$/.test(id)) edTouched = true;
      else if (id === 'f-edate' && !edTouched && $('f-edate').value) WEEK.forEach(i => { $('f-ed' + i).checked = i === P.dow($('f-edate').value); });
      preview(); });
    // 기간(숫자 + 일/주/개월) → 마감일. 시작일을 바꿔도 다시 계산
    const byN = () => { const n = parseInt($('f-n').value); if (!(n > 0)) return; const s = $('f-start').value || today;
      $('f-end').value = P.endOf(s, n, $('f-u').value); $('f-nsum').textContent = `${dlabel(s)}부터 ${n}${{ d: '일', w: '주', m: '개월' }[$('f-u').value]} → 마감 ${dlabel($('f-end').value)}`; preview(); };
    $('f-n').addEventListener('input', byN); $('f-u').addEventListener('change', byN); $('f-start').addEventListener('change', byN);
    $('f-end').addEventListener('input', () => { $('f-n').value = ''; $('f-nsum').textContent = '마감일을 직접 정했어요.'; });
    preview();
  }
  if (view === 'set') Noti.check();
  done();
}

// 마지막 칸까지 끝나면: 확인 → 예: 요약 화면 후 기록으로 / 아니요: 마지막으로 누른 칸 취소
function done() {
  const b = S.books.find(x => x.done && !x.cheered);
  if (!b || $('ask').classList.contains('on') || $('fin').classList.contains('on')) return;
  $('ask-n').textContent = `「${b.name}」의 남은 일정이 없어요.`;
  $('ask').classList.add('on'); $('ask-yes').focus();
  $('ask-yes').onclick = () => {
    $('ask').classList.remove('on');
    const rc = P.record(b);
    $('fin-n').textContent = b.name;
    $('fin-kv').innerHTML = `<dt>기간</dt><dd>${dlabel(rc.start)} ~ ${dlabel(rc.done)}</dd><dt>계획 / 실제</dt><dd>${rc.planDays}일 / ${rc.realDays}일</dd><dt>작업한 날</dt><dd>${rc.studyDays}일 · ${rc.amount}${esc(P.unitWord(b))}</dd>`;
    $('fin').classList.add('on'); $('fin-ok').focus(); confetti();
    $('fin-ok').onclick = () => { fresh(); const bb = book(b.id); if (!bb) { $('fin').classList.remove('on'); render(); return; }
      bb.cheered = true; const last = bb.lastTick, dd = bb.done; P.archive(S, today); save(); $('fin').classList.remove('on'); bookId = null; go('rec');
      // 실수로 끝냈을 때: 기록을 빼고 계획으로 되돌림
      toast('완료 목록에 저장했어요.', '되돌리기', () => { fresh();
        const i = S.records.map(r => r.id === bb.id && r.done === dd && !r.kind).lastIndexOf(true); if (i >= 0) S.records.splice(i, 1);
        bb.cheered = false; if (last != null) P.untick(bb, today, last);
        if (!book(bb.id)) S.books.push(bb); syncB(bb); save(); bookId = bb.id; go('book'); toast('되돌렸어요. 마지막 완료도 취소했어요.'); }); };
  };
  $('ask-no').onclick = () => {
    $('ask').classList.remove('on');
    if (b.lastTick != null) P.untick(b, b.done, b.lastTick);
    save(); render(); toast('마지막으로 누른 완료를 취소했어요.');
  };
}

// 차분한 꽃가루 (3초)
function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const cv = $('confetti'), ctx = cv.getContext('2d'), dpr = Math.min(devicePixelRatio || 1, 2), W = innerWidth, H = innerHeight;
  cv.width = W * dpr; cv.height = H * dpr; cv.style.display = 'block'; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const css = getComputedStyle(document.documentElement), col = [0, 1, 2, 3, 4].map(i => css.getPropertyValue('--c' + i).trim());
  const R = (a, z) => a + Math.random() * (z - a);
  const bits = Array.from({ length: 110 }, () => ({ x: W / 2 + R(-40, 40), y: H * .45, vx: R(-7, 7), vy: R(-13, -4), s: R(5, 10), c: col[Math.random() * col.length | 0], r: R(0, 6), vr: R(-.2, .2) }));
  const t0 = performance.now();
  cancelAnimationFrame(confetti.raf);
  const frame = now => {
    const el = now - t0; ctx.clearRect(0, 0, W, H);
    bits.forEach(b => { b.vy += .32; b.vx *= .99; b.x += b.vx; b.y += b.vy; b.r += b.vr;
      ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.r); ctx.globalAlpha = Math.max(0, 1 - el / 3000); ctx.fillStyle = b.c; ctx.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); ctx.restore(); });
    if (el < 3000) confetti.raf = requestAnimationFrame(frame); else { ctx.clearRect(0, 0, W, H); cv.style.display = 'none'; }
  };
  confetti.raf = requestAnimationFrame(frame);
}

function go(v) { view = v; delId = null; noteI = 0; if (v !== 'book') schedAll = false; if (v !== 'form') { newKind = null; newLink = ''; } recSel.clear(); recAsk = false; if (v !== 'book') calYM = null; render(); scrollTo(0, 0); }
// 휴대폰의 뒤로 가기(MainActivity가 부름): 열린 창 → 앞 화면 → 오늘 화면 순서로 돌아가고, 오늘 화면이면 false(앱이 뒤로 내려감)
window.appBack = () => {
  if ($('fin').classList.contains('on')) { $('fin-ok').click(); return true; }
  if ($('ask').classList.contains('on')) { $('ask-no').click(); return true; }
  const b = view === 'form' || view === 'book' ? document.querySelector('#main .back') : null;
  if (b) { b.click(); return true; }
  if (view !== 'today') { go('today'); return true; }
  return false;
};
const keep = f => { const y = scrollY; f(); render(); scrollTo(0, y); };

// ---------- 내보내기 ----------
function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

async function backupOn() {
  const tok = $('bk-tok').value, repo = $('bk-repo').value;
  if (!tok.trim() || !repo.includes('/')) { $('bk-err').textContent = '저장소(아이디/이름)와 토큰을 모두 넣어 주세요.'; return; }
  $('bk-err').textContent = '확인 중…';
  try {
    const remote = await BK.setup(tok, repo);
    if (remote && Array.isArray(remote.books) && !S.books.length && !S.records.length) {
      S = { books: remote.books, records: remote.records || [], off: remote.off || [], events: remote.events || [], look: S.look, font: S.font }; syncAll(); toast('백업에서 기록을 되살렸어요.');
    } else { BK.schedule(S); toast('자동 백업을 켰어요.'); }
    render();
  } catch (e) { $('bk-err').textContent = e.message; }
}

// ---------- 무료 백업: 이 휴대폰 안 자동 백업(최근 7일) + 백업 파일 보내기 ----------
const backupData = () => ({ books: S.books, records: S.records, off: S.off || [], events: S.events, fold: S.fold || {}, lastExport: S.lastExport || '', look: S.look, font: S.font, app: 'easy-re-plan', saved: new Date().toISOString() });
function useBackup(o) {
  S = { books: o.books, records: Array.isArray(o.records) ? o.records : [], off: Array.isArray(o.off) ? o.off : [], events: Array.isArray(o.events) ? o.events : [], fold: o.fold || {}, lastExport: o.lastExport || '', look: S.look || o.look, font: S.font || o.font, rev: S.rev | 0 };
  syncAll();
}
const FB = {
  list: [], last: null, t: 0,
  plug(n) { const C = window.Capacitor; if (!C || !C.isNativePlatform || !C.isNativePlatform()) return null; if (C.isPluginAvailable && !C.isPluginAvailable(n)) return null; return (C.Plugins && C.Plugins[n]) || (C.registerPlugin && C.registerPlugin(n)); },
  ok() { return !!this.plug('Filesystem'); },
  label(x) { const d = x.name.slice(5, 15); return `${d === today ? '오늘' : mdw(d)} ${x.time || ''}`.trim(); },
  text() { const l = this.list[0]; return l ? `마지막 자동 백업: ${this.label(l)} · ${this.list.length}개 보관 중` : '아직 자동 백업이 없어요. 목표를 만들면 저장돼요.'; },
  later() { if (!this.ok()) return; clearTimeout(this.t); this.t = setTimeout(() => this.snap(), 2500); },
  async refresh() { const F = this.plug('Filesystem'); if (!F) return;
    try { const r = await F.readdir({ path: 'backup', directory: 'DATA' });
      this.list = (r.files || []).map(f => typeof f === 'string' ? { name: f } : f).filter(f => /^auto-\d{4}-\d\d-\d\d\.json$/.test(f.name))
        .map(f => ({ name: f.name, mtime: +f.mtime || 0, time: f.mtime ? new Date(+f.mtime).toTimeString().slice(0, 5) : '' })).sort((a, z) => z.name.localeCompare(a.name));
    } catch (_) { this.list = []; } },
  async snap() { const F = this.plug('Filesystem'); if (!F || (!S.books.length && !S.records.length && !S.events.length)) return;
    try {
      await F.writeFile({ path: `backup/auto-${today}.json`, data: JSON.stringify(backupData()), directory: 'DATA', encoding: 'utf8', recursive: true });
      await this.refresh();
      for (const old of this.list.slice(7)) await F.deleteFile({ path: 'backup/' + old.name, directory: 'DATA' });
      if (this.list.length > 7) this.list = this.list.slice(0, 7);
      const e = $('fb-st'); if (e) e.textContent = this.text();
    } catch (err) { console.warn('자동 백업 실패', err); } },
  async read(name) { const F = this.plug('Filesystem'); const r = await F.readFile({ path: 'backup/' + name, directory: 'DATA', encoding: 'utf8' }); return JSON.parse(r.data); },
  async restore(name) { if (!name) return;
    try { const o = await this.read(name); if (!o || !Array.isArray(o.books)) throw 0;
      if (!confirm(`${this.label(this.list.find(x => x.name === name) || { name })} 자동 백업으로 되살릴까요? 지금 기록은 이 백업 내용으로 바뀌어요.`)) return;
      await this.snapNow(); useBackup(o); go('today'); toast('자동 백업으로 되살렸어요.');
    } catch (_) { toast('자동 백업을 읽지 못했어요.'); } },
  async snapNow() { clearTimeout(this.t); await this.snap(); },
  async exportFile() {
    const name = `easy-replan-backup-${today}.json`, text = JSON.stringify(backupData(), null, 1);
    const F = this.plug('Filesystem'), Sh = this.plug('Share');
    if (F && Sh) {
      try { const w = await F.writeFile({ path: name, data: text, directory: 'CACHE', encoding: 'utf8' });
        S.lastExport = today; save(); keep(() => {});
        await Sh.share({ title: '이지리플랜 백업 파일', text: `이지리플랜 백업 (${dlabel(today)})`, files: [w.uri], dialogTitle: '백업 파일 보낼 곳 고르기' });
      } catch (err) { if (!/cancel/i.test(String(err && err.message || err))) toast('백업 파일을 보내지 못했어요. 다시 해 주세요.'); }
      return; }
    S.lastExport = today; save(); download(name, text, 'application/json'); keep(() => {}); toast('백업 파일을 내려받았어요.');
  },
  async init() { if (!this.ok()) return; await this.refresh();
    if (!S.books.length && !S.records.length && !S.events.length && this.list.length) {
      toast('이 휴대폰에 자동 백업이 있어요.', '되살리기', () => this.restore(this.list[0].name)); return; }
    if (!this.list.length || this.list[0].name !== `auto-${today}.json`) this.snap();
    if (view === 'set') render(); }
};

// ---------- 알림 (기기마다 따로 저장, 백업에 안 들어감) ----------
const NKEY = 'replan-planner.noti';
const NMSG = '이지리플랜입니다. 오늘을 확인해 주세요.';
const Noti = {
  cfg: Object.assign({ on: false, time: '08:00', days: [0, 1, 2, 3, 4, 5, 6], every: 0, count: 2, skip: true }, (() => { try { return JSON.parse(localStorage.getItem(NKEY)) || {}; } catch (_) { return {}; } })()),
  put() { try { localStorage.setItem(NKEY, JSON.stringify(this.cfg)); } catch (_) {} },
  ln() { const C = window.Capacitor; if (!C || !C.isNativePlatform || !C.isNativePlatform()) return null; if (C.isPluginAvailable && !C.isPluginAvailable('LocalNotifications')) return null; return (C.Plugins && C.Plugins.LocalNotifications) || (C.registerPlugin && C.registerPlugin('LocalNotifications')); },
  native() { return !!this.ln(); },
  // 그날 할 일(분량형 몫·습관·개별 일정)이 있는지
  busy(d) {
    if (EVR(d, d).some(e => !e.done && evOn(e, d))) return true;
    return S.books.some(b => isH(b) ? (b.start <= d && d <= b.end && hDue(b, d) && !(b.log || {})[d])
      : !b.done && P.schedule(b, today).some(x => x.date === d && !x.done && x.n));
  },
  times(d) { // 그날 울릴 시각들
    const [h, m] = this.cfg.time.split(':').map(Number), base = P.parse(d); base.setHours(h, m, 0, 0);
    const n = this.cfg.every ? Math.max(1, this.cfg.count | 0) : 1;
    return Array.from({ length: n }, (_, i) => new Date(base.getTime() + i * this.cfg.every * 60000));
  },
  async ask() { const L = this.ln(); if (!L) return false;
    let p = await L.checkPermissions(); if (p.display !== 'granted') p = await L.requestPermissions();
    return p.display === 'granted'; },
  async plan() { // 앞으로 30일 알림을 다시 잡음
    const L = this.ln(); if (!L) return;
    try {
      const pend = await L.getPending(); const mine = (pend.notifications || []).filter(x => x.id >= 5000 && x.id < 9000);
      if (mine.length) await L.cancel({ notifications: mine.map(x => ({ id: x.id })) });
      if (!this.cfg.on) return;
      const now = Date.now(), list = [];
      for (let k = 0; k < 30; k++) { const d = P.add(today, k), dw = P.parse(d).getDay();
        if (!this.cfg.days.includes(dw) || (this.cfg.skip && !this.busy(d))) continue;
        this.times(d).forEach((t, i) => { if (t.getTime() > now + 30000) list.push({ id: 5000 + k * 10 + i, title: '이지리플랜', body: NMSG, schedule: { at: t, allowWhileIdle: true }, channelId: 'today' }); });
      }
      if (list.length) await L.schedule({ notifications: list });
      this.next = list.length ? list[0].schedule.at : null;
      const e = $('n-next'); if (e) e.textContent = this.nextText();
    } catch (err) { console.warn('알림 예약 실패', err); }
  },
  nextText() { if (!this.cfg.on) return '꺼져 있어요.'; if (!this.native()) return '알림은 안드로이드 앱에서 울려요.'; const t = this.next; if (!t) return '앞으로 30일 안에 울릴 알림이 없어요.';
    const ds = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
    return `다음 알림: ${ds === today ? '오늘' : mdw(ds)} ${t.getHours() < 12 ? '오전' : '오후'} ${t.getHours() % 12 || 12}:${String(t.getMinutes()).padStart(2, '0')}`; },
  async test() { const L = this.ln();
    if (L) { if (!(await this.ask())) { toast('알림 권한이 꺼져 있어요. 휴대폰 설정 › 앱 › 이지리플랜 › 알림에서 켜 주세요.'); return; }
      await L.schedule({ notifications: [{ id: 9001, title: '이지리플랜', body: NMSG, schedule: { at: new Date(Date.now() + 3000), allowWhileIdle: true }, channelId: 'today' }] }); toast('3초 뒤에 알림이 와요.'); return; }
    toast(NMSG);
  },
  // 알림이 제때 오는지 점검: 알림 권한, 정확한 시각(안드로이드 12+), 예약 개수
  async check() { const box = $('n-chk'), L = this.ln(); if (!box || !L) return;
    const row = (k, v, good, btn) => `<li><span>${k}</span><span>${good ? `<span class="okv">${v}</span>` : `<span class="nov">${v}</span>`}${btn || ''}</span></li>`;
    let perm = 'prompt', exact = 'granted', cnt = 0;
    try { perm = (await L.checkPermissions()).display; } catch (_) {}
    try { if (L.checkExactNotificationSetting) exact = (await L.checkExactNotificationSetting()).exact_alarm; } catch (_) {}
    try { cnt = ((await L.getPending()).notifications || []).filter(x => x.id >= 5000 && x.id < 9000).length; } catch (_) {}
    const pOk = perm === 'granted', eOk = exact === 'granted';
    box.innerHTML = `<b class="small">알림 점검</b><ul>
      ${row('알림 권한', pOk ? '허용됨' : '꺼짐', pOk, pOk ? '' : ' <button class="btn sm" id="n-perm">허용하기</button>')}
      ${row('정확한 시각에 울리기', eOk ? '허용됨' : '꺼짐 (몇 분 늦을 수 있어요)', eOk, eOk ? '' : ' <button class="btn ghost sm" id="n-exact">설정 열기</button>')}
      ${row('예약된 알림', this.cfg.on ? `${cnt}개 (앞으로 30일)` : '꺼져 있어요', !this.cfg.on || cnt > 0, '')}
    </ul><p class="small" style="margin:6px 0 0">알림이 늦거나 안 오면 휴대폰 <b>설정 › 애플리케이션 › 이지리플랜 › 배터리</b>를 ‘제한 없음’으로 바꿔 주세요. 앱을 30일 넘게 열지 않으면 알림이 멈춰요. <button class="link" id="n-recheck">다시 점검</button></p>`;
    this.perm = perm; this.exact = exact;
  },
  async fixPerm() { const L = this.ln(); if (!L) return;
    const p = await L.requestPermissions();
    if (p.display !== 'granted') toast('권한 창이 안 뜨면 휴대폰 설정 › 애플리케이션 › 이지리플랜 › 알림에서 켜 주세요.');
    await this.plan(); this.check(); },
  async fixExact() { const L = this.ln(); if (!L || !L.changeExactNotificationSetting) return;
    try { await L.changeExactNotificationSetting(); } catch (_) {} await this.plan(); this.check(); },
  async init() { const L = this.ln(); if (!L) return;
    try { await L.createChannel({ id: 'today', name: '오늘 할 일', description: '오늘 할 일을 알려 줘요', importance: 4, visibility: 1 }); } catch (_) {}
    try { L.addListener('localNotificationActionPerformed', () => { if (view !== 'today') { view = 'today'; render(); } }); } catch (_) {}
    this.plan();
  }
};
let notiT = 0; const notiLater = () => { clearTimeout(notiT); notiT = setTimeout(() => Noti.plan(), 1500); };
function notiCard() {
  const c = Noti.cfg, nat = Noti.native();
  const ev = [[0, '안 함'], [10, '10분마다'], [30, '30분마다'], [60, '1시간마다'], [120, '2시간마다'], [180, '3시간마다']];
  return `<div class="card box noti">
    <div class="sw-row"><div><h3 class="sh" style="margin:0">오늘 할 일 알림</h3><p class="small" style="margin:2px 0 0">"${NMSG}"</p></div>
    <label class="sw"><input type="checkbox" id="n-on" ${c.on ? 'checked' : ''} aria-label="오늘 할 일 알림 켜기"><span></span></label></div>
    <div class="nset${c.on ? '' : ' off'}">
      <div class="two"><div><label for="n-time">알림 시각</label><input id="n-time" type="time" value="${esc(c.time)}"></div>
      <div><label for="n-every">반복 알림</label><select id="n-every">${ev.map(([v, t]) => `<option value="${v}" ${(c.every | 0) === v ? 'selected' : ''}>${t}</option>`).join('')}</select></div></div>
      <div id="n-cw" ${c.every ? '' : 'hidden'}><label for="n-count">하루 최대 횟수</label><select id="n-count">${[2, 3, 4, 5, 6].map(v => `<option value="${v}" ${(c.count | 0) === v ? 'selected' : ''}>${v}번</option>`).join('')}</select></div>
      <label>울리는 요일</label>
      <div class="days">${WEEK.map(i => `<label><input type="checkbox" class="n-day" value="${i}" ${c.days.includes(i) ? 'checked' : ''}><span>${DOW[i]}</span></label>`).join('')}</div>
      <label class="ncb"><input type="checkbox" id="n-skip" ${c.skip ? 'checked' : ''}> 할 일이 없는 날은 알리지 않기</label>
      <p class="small" id="n-next">${esc(Noti.nextText())}</p>
      <div class="btns"><button class="btn ghost sm" id="n-test">알림 미리 받아 보기</button></div>
      ${nat ? '' : '<p class="small">지금은 웹에서 보고 있어요. 실제 알림은 안드로이드 앱에서만 울려요.</p>'}
    </div>${nat ? '<div class="ncheck" id="n-chk" aria-live="polite"><span class="small">알림 상태를 확인하는 중…</span></div>' : ''}</div>`;
}
async function notiSave(turnOn) {
  const c = Noti.cfg, q = id => document.getElementById(id);
  if (q('n-time')) { c.time = q('n-time').value || '08:00'; c.every = +q('n-every').value; c.count = +q('n-count').value; c.skip = q('n-skip').checked;
    const ds = [...document.querySelectorAll('.n-day:checked')].map(x => +x.value); c.days = ds.length ? ds : c.days; }
  if (turnOn !== undefined) c.on = turnOn;
  if (c.on && turnOn && Noti.native() && !(await Noti.ask())) { c.on = false; toast('알림 권한이 꺼져 있어요. 휴대폰 설정 › 앱 › 이지리플랜 › 알림에서 켜 주세요.'); }
  Noti.put(); await Noti.plan();
  const w = document.querySelector('.nset'); if (w) w.classList.toggle('off', !c.on);
  const cw = q('n-cw'); if (cw) cw.hidden = !c.every;
  if (q('n-on')) q('n-on').checked = c.on;
  const e = q('n-next'); if (e) e.textContent = Noti.nextText();
  if (turnOn !== undefined && c.on) toast(`알림을 켰어요. ${c.time}에 알려 드릴게요.`);
  Noti.check();
}

// ---------- 입력 ----------
document.addEventListener('input', e => {
  if (e.target.id !== 'f-cpick') return;
  const lb = e.target.closest('.cpick'); lb.querySelector('input[type=radio]').checked = true;
  lb.querySelector('span').style.setProperty('--cc', e.target.value); lb.querySelector('span').classList.remove('rb');
});
document.addEventListener('change', e => {
  if (e.target.dataset && e.target.dataset.ui) { S.look = e.target.dataset.ui; applyUi(); save(); keep(() => {}); toast(`${lookOf()[1]} 디자인으로 바꿨어요.`); return; }
  if (e.target.dataset && e.target.dataset.font) { S.font = e.target.dataset.font; applyUi(); save(); keep(() => {}); toast(`글꼴을 바꿨어요: ${fontOf()[1]}`); return; }
  const id = e.target.id;
  if (id === 'n-on') { notiSave(e.target.checked); return; }
  if (/^n-(time|every|count|skip)$/.test(id) || e.target.classList.contains('n-day')) { notiSave(); return; }
  if (e.target.dataset && e.target.dataset.evlink) { const ev = evt(e.target.value); if (ev) { ev.link = e.target.dataset.evlink; save(); keep(() => {}); toast(`'${ev.name}' 일정을 연결했어요.`); } return; }
  const k = e.target.dataset && e.target.dataset.rsel;
  if (k !== undefined) { if (e.target.checked) recSel.add(k); else recSel.delete(k); recAsk = false; keep(() => {}); return; }
  if (e.target.id === 'imp') {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    file.text().then(t => {
      const o = JSON.parse(t);
      if (!o || !Array.isArray(o.books)) throw 0;
      if ((S.books.length || S.records.length) && !confirm('지금 기록을 백업 파일 내용으로 바꿀까요?')) return;
      useBackup(o); go('prog'); toast('백업 파일을 불러왔어요.');
    }).catch(() => toast('이지리플랜 백업 파일이 아니에요.'));
  }
});
document.addEventListener('click', e => {
  const t = e.target.closest('button');
  if (!t) return;
  const d = t.dataset;
  if (t.id === 'n-test') { Noti.test(); return; }
  if (t.id === 'n-perm') { Noti.fixPerm(); return; }
  if (t.id === 'n-exact') { Noti.fixExact(); return; }
  if (t.id === 'n-recheck') { Noti.plan().then(() => Noti.check()); return; }
  if (d.tpl !== undefined && view === 'form') { applyTpl(TPL[+d.tpl]); return; }
  if (d.q && view === 'form') { $('f-n').value = parseInt(d.q); $('f-u').value = d.q.slice(-1); $('f-n').dispatchEvent(new Event('input')); return; }
  if (d.dset !== undefined && view === 'form') { [0, 1, 2, 3, 4, 5, 6].forEach(i => $('f-d' + i).checked = d.dset.includes(String(i))); preview(); return; }
  if (d.back) { const id = editId; editId = null; const oe = evt(id); if (oe) { if (book(oe.link)) { bookId = oe.link; go('book'); } else go('plan'); return; } if (id) { bookId = id; go('book'); } else go(S.books.length ? 'plan' : 'today'); return; }
  fresh();
  if (d.v) { go(d.v); return; }
  if (d.done) {
    const b = book(d.done); if (!b) return;
    const c = P.curChunk(b, today); if (!c) return;
    const was = !!c.done;
    keep(() => { if (was) P.undo(b, today); else P.complete(b, today); save(); });
    toast(was ? '완료를 취소했어요.' : '오늘 몫을 끝냈어요.'); return;
  }
  if (d.hb) {
    const b = book(d.hb); if (!b || !hDue(b, today)) return;
    b.log = b.log || {}; const was = !!b.log[today];
    if (!was && (b.log[today] = 1) && hOver(b)) { // 마지막 날까지 채움 → 완료 목록으로
      const rc = hRecord(b); S.records.push(rc); S.books = S.books.filter(x => x !== b); save(); if (view === 'book') { bookId = null; go('rec'); } else keep(() => {}); confetti();
      toast(`「${b.name}」 습관을 다 채웠어요. 완료 목록에 저장했어요.`, '되돌리기', () => { fresh();
        const i = S.records.indexOf(S.records.find(r => r.id === rc.id && r.kind === 'habit' && r.done === rc.done)); if (i >= 0) S.records.splice(i, 1);
        delete b.log[today]; if (!book(b.id)) S.books.push(b); save(); keep(() => {}); toast('되돌렸어요.'); });
      return; }
    if (was) delete b.log[today];
    keep(() => save());
    toast(was ? '취소했어요.' : '오늘 했어요!'); return;
  }
  if (d.wk) {
    const [id, ci] = d.wk.split('|'), b = book(id); if (!b) return;
    const c = b.chunks[+ci]; if (!c) return;
    const was = !!c.done;
    keep(() => { if (was) P.untick(b, today, +ci); else P.tick(b, today, +ci); save(); });
    toast(was ? '완료를 취소했어요.' : '완료로 표시했어요.'); return;
  }
  if (d.offd) { const x = d.offd, o = offs(); keep(() => setOffs(o.includes(x) ? o.filter(y => y !== x) : o.concat(x)));
    toast(offs().includes(x) ? `${mdw(x)}을 쉬는 날로 정했어요. 일정을 다시 짰어요.` : `${mdw(x)} 쉬는 날을 해제했어요.`); return; }
  if (d.endto) { const [id, to] = d.endto.split('|'), b = book(id); if (!b || !to) return; keep(() => { b.end = to; P.replan(b, today, true); syncB(b); b.edits = (b.edits | 0) + 1; save(); });
    toast(`마감을 ${dlabel(b.end)}로 바꿨어요. 하루 몫을 다시 나눴어요.`); return; }
  if (d.gskip) { const [id, x] = d.gskip.split('|'), b = book(id); if (!b) return; const on = !skips(b).includes(x);
    keep(() => { b.skip = on ? skips(b).concat(x) : skips(b).filter(y => y !== x); if (!isH(b)) P.setOff(b, offOf(b), today); save(); });
    toast(on ? `이 목표만 ${mdw(x)}을 쉬는 날로 정했어요. 그날 몫을 옮겼어요.` : `${mdw(x)} 쉬는 날을 해제했어요.`); return; }
  if (d.skip || d.unskip) { const id = d.skip || d.unskip, b = book(id); if (!b) return;
    const on = !!d.skip;
    const reOff = x => { if (!isH(x)) P.setOff(x, offOf(x), today); };
    const sk0 = x => isH(x) ? (x.skip || []) : skips(x);
    keep(() => { b.skip = on ? sk0(b).concat(today) : sk0(b).filter(x => x !== today); reOff(b); save(); });
    if (on) toast(`오늘은 건너뛰었어요.${isH(b) ? '' : b.fixed ? ' 남은 날에 나눠 넣었어요.' : ' 다음 작업일로 옮겼어요.'}`, '되돌리기', () => { const bb = book(id); if (!bb) return; keep(() => { bb.skip = sk0(bb).filter(x => x !== today); reOff(bb); save(); }); });
    return; }
  if (d.evnew) { editId = null; newKind = 'event'; newLink = d.evnew === '1' ? '' : d.evnew; go('form'); return; }
  if (d.eedit) { editId = d.eedit; go('form'); return; }
  if (d.foldset) { const [set, op] = d.foldset.split('|'), want = op === '1'; S.fold = S.fold || {};
    FOLDSETS[set].forEach(([k, o]) => { S.fold[k] = o ? !want : want; });
    if (set === 'plan' && want) Object.keys(S.fold).filter(k => k.startsWith('a:')).forEach(k => delete S.fold[k]);
    keep(() => save()); return; }
  if (d.fold) { S.fold = S.fold || {}; S.fold[d.fold] = !S.fold[d.fold]; keep(() => save()); return; }
  if (d.elen) { const s0 = $('f-edate').value || today, n = +d.elen; $('f-eend').value = n > 1 ? P.add(s0, n - 1) : ''; preview(); return; }
  if (d.evend) { const e3 = evt(d.evend), g3 = e3 && book(e3.link); if (!g3) return; const to = evEnd(e3);
    keep(() => { g3.end = to; P.replan(g3, today, true); syncB(g3); g3.edits = (g3.edits | 0) + 1; save(); }); toast(`마감을 ${mdw(to)}로 바꾸고 다시 나눴어요.`); return; }
  if (d.evdone) { const [id, oc] = d.evdone.split('|'), e2 = evt(id); if (!e2) return; keep(() => { if (oc) { e2.dn = e2.dn || {}; if (e2.dn[oc]) delete e2.dn[oc]; else e2.dn[oc] = 1; } else e2.done = !e2.done; save(); }); return; }
  if (d.evun) { const e4 = evt(d.evun), g4 = e4 && e4.link; if (!g4) return;
    const inForm = view === 'form', set = v => { const x = evt(d.evun); if (!x) return; x.link = v; save();
      if (view === 'form' && editId === x.id) { $('f-elink').value = v; $('f-unw').hidden = !v; } else keep(() => {}); };
    set(''); toast(inForm ? '연결을 해제했어요.' : '연결을 해제했어요. 일정은 계획에 남아요.', '되돌리기', () => set(g4)); return; }
  if (d.evdel) { const i = S.events.findIndex(x => x.id === d.evdel); if (i < 0) return; const [old] = S.events.splice(i, 1); save(); editId = null;
    if (book(old.link)) { bookId = old.link; go('book'); } else go('plan');
    toast('일정을 지웠어요.', '되돌리기', () => { S.events.push(old); save(); render(); }); return; }
  if (d.note) { noteI++; keep(() => {}); return; }
  if (d.nag) { S.nagSkip = today; noteI = 0; keep(() => save()); return; }
  if (d.sched) { schedAll = !schedAll; keep(() => {}); return; }
  if (d.backok) { if (S.back) S.back.closed = true; keep(() => save()); return; }
  if (d.unfix) { const b = book(d.unfix); if (!b) return; keep(() => { b.fixed = false; syncB(b); save(); }); toast('밀리면 마감 연장으로 바꿨어요. 하루 몫은 그대로, 끝나는 날이 늦어져요.'); return; }
  if (d.book) { bookId = d.book; calYM = null; schedAll = false; go('book'); return; }
  if (d.cal) { calYM = d.cal; keep(() => {}); return; }
  if (d.tick !== undefined) { const b = book(bookId); keep(() => { P.tick(b, today, +d.tick); save(); }); toast(b.done ? '모두 끝냈어요!' : '완료로 표시했어요.'); return; }
  if (d.untick !== undefined) { const b = book(bookId); keep(() => { P.untick(b, today, +d.untick); save(); }); toast('완료를 취소했어요.'); return; }
  if (d.edit) { editId = d.edit; go('form'); return; }
  if (d.del) { delId = d.del; keep(() => {}); return; }
  if (d.delno) { delId = null; keep(() => {}); return; }
  if (d.delok) { S.books = S.books.filter(x => x.id !== d.delok); save(); bookId = null; go('prog'); toast('삭제했어요.'); return; }
  if (d.recdel) { recAsk = true; keep(() => {}); return; }
  if (d.recclear) { recSel.clear(); recAsk = false; keep(() => {}); return; }
  if (d.recdelok) { const n = recSel.size; S.records = S.records.filter(x => !recSel.has(rk(x))); S.events = S.events.filter(e => !recSel.has(ek(e))); recSel.clear(); recAsk = false; save(); render(); toast(`기록 ${n}개를 삭제했어요.`); return; }
  if (t.id === 'logo') { go('today'); return; }
  if (t.id === 'add') { editId = null; go('form'); return; }
  if (t.id === 'exp') { FB.exportFile(); return; }
  if (t.id === 'fb-load') { FB.restore($('fb-pick').value); return; }
  if (t.id === 'impb') { $('imp').click(); return; }
  if (t.id === 'bk-on') { backupOn(); return; }
  if (t.id === 'bk-off') { BK.off(); render(); toast('자동 백업을 껐어요.'); }
  if (t.id === 'c-go') { const [i, old] = $('c-old').value.split('|'), nv = $('c-new').value.trim(), k = +i; let n = 0;
    S.books.concat(S.events).forEach(x => { const g = grpOf(x); if (g[k] !== old) return; g[k] = nv; x.grp = g; x.tag = g.filter(Boolean).pop() || ''; n++; });
    S.fold = Object.fromEntries(Object.entries(S.fold || {}).filter(([k]) => !k.startsWith('a:'))); save(); render(); toast(nv ? `${n}개를 '${nv}'(으)로 바꿨어요.` : `${n}개에서 '${old}' 분류를 지웠어요.`); }
});
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('ask').classList.contains('on')) $('ask-no').click(); });
// 다른 탭에서 바뀌면 이 탭도 반영
addEventListener('storage', e => { if (e.key !== KEY || view === 'form') return; load(); today = P.today(); S.books.forEach(syncB); keep(() => {}); });
BK.onstatus = s => { const e = $('bk-st'); if (e) e.textContent = s; };

load(); syncAll();
// 며칠 만에 열었는지 (3일 이상이면 오늘 화면에 안내)
function seen() { if (S.seen && S.seen < today && P.diff(S.seen, today) >= 3) S.back = { date: today, gap: P.diff(S.seen, today) }; if (S.seen !== today) { S.seen = today; save(); } }
seen(); render(); Noti.init(); FB.init();
if (!S.books.length && !S.records.length && BK.on()) BK.pull().then(r => {
  if (r && Array.isArray(r.books) && !S.books.length && !S.records.length) { S = { books: r.books, records: r.records || [], off: r.off || [], events: r.events || [], look: S.look, font: S.font }; syncAll(); render(); toast('백업에서 기록을 되살렸어요.'); }
}).catch(() => {});
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (_) {}
// 켜 둔 채 자정이 지나면 다음 날로
const tick = () => { if (P.today() !== today) { syncAll(); seen(); if (view !== 'form') render(); } };
setInterval(tick, 30000);
setInterval(() => { const e = $('clock'); if (e) e.textContent = clock(); }, 15000);
document.addEventListener('visibilitychange', () => { if (document.hidden) return; tick(); notiLater(); if (view === 'set') setTimeout(() => Noti.check(), 1800); });
}
