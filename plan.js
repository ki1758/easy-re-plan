// 계획 계산 규칙 (화면과 분리된 순수 함수). 브라우저와 node 테스트 둘 다에서 쓴다.
// 목표는 "칸(chunk)"들로 나뉜다. 칸 = 하루 분량 {r:[[시작,끝],...], n:쪽수, done:완료한 날짜|null}.
// 아직 안 한 칸들은 순서대로 오늘부터 공부 요일에 하나씩 배치된다. 칸은 아무 순서로나 완료할 수 있다.
(function (root) {
  const P = {};

  // ---- 날짜 (항상 로컬 날짜, 'YYYY-MM-DD' 문자열) ----
  P.parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  P.fmt = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  P.add = (s, n) => { const d = P.parse(s); d.setDate(d.getDate() + n); return P.fmt(d); };
  P.today = () => P.fmt(new Date());
  P.dow = s => P.parse(s).getDay();
  P.diff = (a, b) => Math.round((P.parse(b) - P.parse(a)) / 864e5); // b - a (일)
  P.md = s => { const d = P.parse(s); return (d.getMonth() + 1) + '/' + d.getDate(); };

  // 기간 → 끝나는 날. 일·주는 시작일 포함, 월은 달력 기준(12/19 → 1/18)
  P.endOf = (start, n, u) => {
    n = Math.max(1, n | 0);
    if (u === 'm') {
      const d = P.parse(start), day = d.getDate();
      d.setDate(1); d.setMonth(d.getMonth() + n);
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      if (day > last) { d.setDate(last); return P.fmt(d); }
      d.setDate(day);
      return P.add(P.fmt(d), -1);
    }
    return P.add(start, (u === 'w' ? 7 * n : n) - 1);
  };

  // off: 쉬는 날(휴가 등) 날짜 목록. 그날은 작업일에서 빠진다
  P.studyDays = (from, to, days, off) => {
    const r = [];
    if (!days || !days.length || from > to) return r;
    for (let s = from; s <= to; s = P.add(s, 1)) if (days.includes(P.dow(s)) && !(off && off.includes(s))) r.push(s);
    return r;
  };
  P.work = (b, d) => b.days.includes(P.dow(d)) && !(b.off && b.off.includes(d));

  // R을 n일에 고르게 섞어 나누기 (3·3·4·3·3·4…)
  P.split = (R, n) => {
    const r = [];
    for (let i = 0; i < n; i++) r.push(Math.floor((i + 1) * R / n) - Math.floor(i * R / n));
    return r;
  };

  // 가중치대로 나누기 (평일 1, 주말 2면 주말에 두 배). 모두 1이면 P.split과 같음
  P.wsplit = (R, ws) => {
    const W = ws.reduce((s, w) => s + w, 0), r = [];
    if (!ws.length) return r;
    let c = 0;
    ws.forEach(w => { const a = Math.floor(c * R / W + 1e-9); c += w; r.push(Math.floor(c * R / W + 1e-9) - a); });
    return r;
  };
  P.dayW = (b, d) => { const w = b.wt && +b.wt[P.dow(d)]; return w > 0 ? w : 1; };

  // ---- 쪽 목록 ↔ 범위 ----
  const toRanges = pages => {
    const r = [];
    pages.forEach(p => { const l = r[r.length - 1]; if (l && l[1] === p - 1) l[1] = p; else r.push([p, p]); });
    return r;
  };
  const pagesOf = r => { const o = []; r.forEach(([a, z]) => { for (let p = a; p <= z; p++) o.push(p); }); return o; };
  const mkChunk = (pages, done = null) => ({ r: toRanges(pages), n: pages.length, done });

  P.total = b => b.to - b.from + 1;
  P.undone = b => b.chunks.filter(c => !c.done);
  P.remaining = b => P.undone(b).reduce((s, c) => s + c.n, 0);
  P.donePages = b => P.total(b) - P.remaining(b);
  P.firstUndonePage = b => { let m = Infinity; P.undone(b).forEach(c => c.r.forEach(([a]) => { if (a < m) m = a; })); return m === Infinity ? b.to + 1 : m; };

  // 계획을 세울 첫 날 (오늘 칸이 이미 정해졌으면 내일)
  P.planFrom = (b, today) => {
    const f = (b.cur && b.cur.date === today) ? P.add(today, 1) : today;
    return f < b.start ? b.start : f;
  };

  // 앞당겨 끝낸 칸이 원래 차지하던 날(아직 안 지난 날)은 비워 둠 → 다른 칸의 계획 날짜가 그대로 유지됨
  P.reserved = (b, from) => new Set(b.chunks.filter(c => c.done && c.plan && c.plan > c.done && c.plan >= from).map(c => c.plan));
  const freeDays = (b, from, to) => { const r = P.reserved(b, from); return P.studyDays(from, to, b.days, b.off).filter(d => !r.has(d)); };
  // 남은 R을 from부터 배치할 날별 분량. 요일 비율(b.wt) 반영, 하루 최대(b.cap)를 넘으면 마감 뒤 작업일까지 늘림
  P.layout = (b, from, R) => {
    const days = freeDays(b, from, b.end);
    if (!b.cap || !R) return days.length ? P.wsplit(R, days.map(d => P.dayW(b, d))) : null;
    const rsv = P.reserved(b, from);
    let d = days.length ? P.add(days[days.length - 1], 1) : (from > b.end ? from : P.add(b.end, 1)), guard = 0;
    const fits = () => days.length && Math.max(...P.wsplit(R, days.map(x => P.dayW(b, x)))) <= b.cap;
    while (!fits() && guard++ < 3660) {
      if (b.days.length && P.work(b, d) && !rsv.has(d)) days.push(d);
      d = P.add(d, 1);
    }
    return days.length ? P.wsplit(R, days.map(x => P.dayW(b, x))) : null;
  };

  // 안 한 쪽들을 n칸으로 다시 나눔 (끝낸 칸과 오늘 칸은 그대로)
  const resplit = (b, from, skip) => {
    const curChunk = skip != null ? b.chunks[skip] : null;
    const keep = b.chunks.filter(c => c.done || c === curChunk);
    const pages = [];
    b.chunks.forEach(c => { if (!c.done && c !== curChunk) pages.push(...pagesOf(c.r)); });
    pages.sort((x, y) => x - y);
    const fresh = [];
    const sizes = P.layout(b, from, pages.length);
    if (sizes) { let at = 0; sizes.forEach(k => { fresh.push(mkChunk(pages.slice(at, at + k))); at += k; }); }
    else if (pages.length) fresh.push(mkChunk(pages));
    b.chunks = keep.concat(fresh);
    if (curChunk && b.cur) b.cur.ci = b.chunks.indexOf(curChunk);
  };

  // 남은 분량을 새 조건으로 다시 나눔. keepBase: 경고 기준(처음 하루 분량) 유지
  P.replan = (b, today, keepBase) => {
    if (b.cur && b.cur.date === today && b.chunks[b.cur.ci] && !b.chunks[b.cur.ci].done) b.cur = null;
    resplit(b, P.planFrom(b, today), b.cur && b.cur.date === today ? b.cur.ci : null);
    if (!keepBase) b.base = Math.max(1, ...P.undone(b).map(c => c.n));
    return b;
  };

  P.make = (f, today) => {
    const b = {
      id: f.id || ('b' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)),
      name: f.name, unit: f.unit, uword: f.uword || '', tag: f.tag || '', color: f.color || 0, from: f.from, to: f.to,
      units: f.units || 0, starts: f.starts || null,
      start: f.start, end: f.end, end0: f.end, days: f.days, fixed: !!f.fixed, cap: f.cap || 0, wt: f.wt || null,
      chunks: [mkChunk(pagesOf([[f.from, f.to]]))], cur: null, done: null, cheered: false, created: today
    };
    return P.replan(b, today);
  };

  // 예전 버전 데이터(pos/seq/k/log)를 칸 방식으로 바꿈
  P.migrate = (b, today) => {
    if (b.chunks) return b;
    const chunks = (b.log || []).map(x => mkChunk(pagesOf([[x.a, x.b]]), x.date));
    const pos = b.pos || b.from, R = Math.max(0, b.to - pos + 1);
    let sizes = (b.seq || []).slice(b.k || 0).filter(x => x > 0);
    if (sizes.reduce((s, x) => s + x, 0) !== R) sizes = R ? P.split(R, Math.max(1, sizes.length)) : [];
    let p = pos;
    sizes.forEach(k => { chunks.push(mkChunk(pagesOf([[p, p + k - 1]]))); p += k; });
    let cur = null;
    if (b.cur && b.cur.date === today && !b.cur.zero) {
      const ci = chunks.findIndex(c => c.r.some(([a, z]) => b.cur.a >= a && b.cur.a <= z));
      if (ci >= 0) cur = { date: today, ci };
    }
    ['pos', 'seq', 'k', 'log', 'acts'].forEach(k => delete b[k]);
    b.chunks = chunks; b.cur = cur;
    return b;
  };

  // 하루가 바뀌면 오늘 칸 정하기. 못 한 칸은 그대로 남아 뒤로 밀림.
  // 마감 고정: 남은 공부일보다 안 한 칸이 많으면 남은 날에 다시 나눔.
  P.sync = (b, today) => {
    P.migrate(b, today);
    if (b.done) return b;
    if (b.cur && b.cur.date === today) return b;
    b.cur = null;
    if (today < b.start || !P.remaining(b)) return b;
    if (b.fixed) {
      const avail = freeDays(b, today, b.end).length;
      if (avail < P.undone(b).length) P.replan(b, today, true);
      if (!avail) return b; // 마감 지남: 새 마감을 정할 때까지 표시 안 함
    }
    if (!P.work(b, today) || P.reserved(b, today).has(today)) return b;
    const ci = b.chunks.findIndex(c => !c.done);
    if (ci < 0) return b;
    b.cur = { date: today, ci };
    if (!b.chunks[ci].n) { b.chunks[ci].done = today; b.cur.zero = true; }
    return b;
  };

  // 앞으로의 일정: 오늘 칸 + 안 한 칸들을 공부 요일에 순서대로 [{date, ci, r, n, done}]
  P.schedule = (b, today) => {
    const out = [];
    let curCi = null;
    if (b.cur && b.cur.date === today) { curCi = b.cur.ci; const c = b.chunks[curCi]; if (c && c.n) out.push({ date: today, ci: curCi, r: c.r, n: c.n, done: c.done }); }
    const rest = b.chunks.map((c, ci) => ({ c, ci })).filter(x => !x.c.done && x.ci !== curCi);
    let d = P.planFrom(b, today), i = 0, guard = 0;
    const rsv = P.reserved(b, d);
    while (i < rest.length && guard++ < 3660) {
      if (P.work(b, d) && !rsv.has(d)) { const { c, ci } = rest[i++]; if (c.n) out.push({ date: d, ci, r: c.r, n: c.n, done: null }); }
      d = P.add(d, 1);
    }
    return out;
  };

  // 아무 칸이나 완료 / 취소 (취소는 오늘 완료한 것만)
  P.tick = (b, today, ci) => {
    const c = b.chunks[ci];
    if (!c || c.done || !c.n) return b;
    const sc = P.schedule(b, today).find(x => x.ci === ci && !x.done);
    c.plan = sc ? sc.date : today; // 완료하기 전 계획돼 있던 날짜 (진도표에 지운 줄로 보여줌)
    c.done = today;
    b.lastTick = ci;
    if (!P.remaining(b)) b.done = today;
    return b;
  };
  P.untick = (b, today, ci) => {
    const c = b.chunks[ci];
    if (!c || c.done !== today || !c.n) return b;
    c.done = null; delete c.plan; b.done = null; b.cheered = false; b.confirmed = false;
    return b;
  };
  P.setOff = (b, off, today) => {
    b.off = off.slice();
    if (b.done) return b;
    const cc = P.curChunk(b, today);
    if (cc && !cc.done && b.off.includes(today)) b.cur = null;
    if (b.fixed && P.remaining(b)) P.replan(b, today, true);
    return P.sync(b, today);
  };
  P.curChunk = (b, today) => (b.cur && b.cur.date === today ? b.chunks[b.cur.ci] : null);
  P.complete = (b, today) => (P.curChunk(b, today) ? P.tick(b, today, b.cur.ci) : b);
  P.undo = (b, today) => (P.curChunk(b, today) ? P.untick(b, today, b.cur.ci) : b);

  // 계획 수정: 끝 쪽·다음에 할 쪽 반영 후 다시 나눔
  P.edit = (b, f, today) => {
    Object.assign(b, { name: f.name, unit: f.unit, uword: f.uword || '', tag: f.tag || '', color: f.color || 0, start: f.start || b.start, end: f.end, days: f.days, fixed: f.fixed, units: f.units, starts: f.starts, cap: f.cap || 0, wt: f.wt || null });
    const curChunk = P.curChunk(b, today);
    if (f.to < b.to) {
      b.chunks.forEach(c => { const p = pagesOf(c.r).filter(x => x <= f.to); c.r = toRanges(p); c.n = p.length; });
    } else if (f.to > b.to) b.chunks.push(mkChunk(pagesOf([[b.to + 1, f.to]])));
    b.to = f.to;
    // "다음에 할 쪽" 앞의 안 한 쪽은 오늘 한 것으로
    const skip = [];
    b.chunks.forEach(c => {
      if (c.done) return;
      const p = pagesOf(c.r), lo = p.filter(x => x < f.next);
      if (lo.length) { skip.push(...lo); const hi = p.filter(x => x >= f.next); c.r = toRanges(hi); c.n = hi.length; }
    });
    if (skip.length) b.chunks.push(mkChunk(skip.sort((x, y) => x - y), today));
    b.chunks = b.chunks.filter(c => c.n || (c.done && c === curChunk));
    b.cur = curChunk && b.chunks.includes(curChunk) ? Object.assign({ date: today, ci: b.chunks.indexOf(curChunk) }, curChunk.n ? {} : { zero: true }) : null;
    b.done = P.remaining(b) ? null : (b.done || today);
    return P.replan(b, today);
  };

  // 마감 고정 경고: 'over'(마감 지남) / 'heavy'(하루 분량이 처음의 2배 초과) / null
  P.warn = (b, today) => {
    if (!b.fixed || b.done) return null;
    if (!P.remaining(b)) return null;
    const n = freeDays(b, P.planFrom(b, today), b.end).length;
    const cc = P.curChunk(b, today);
    const rest = P.undone(b).filter(c => c !== cc && c.n);
    if (!rest.length) return null;
    if (!n) return 'over';
    if (b.cap && rest.length > n) return 'cap'; // 하루 최대 분량으로는 마감 안에 못 끝남
    const sizes = rest.length > n ? P.split(rest.reduce((s, c) => s + c.n, 0), n) : rest.map(c => c.n);
    return Math.max(...sizes) > 2 * b.base ? 'heavy' : null;
  };

  // 마감을 바꾸면 어떻게 되는지 (원본은 그대로): {max: 하루 최대, end: 예상 완료}
  P.preview = (b, today, end) => {
    const c = JSON.parse(JSON.stringify(b)); c.end = end;
    P.replan(c, today, true);
    const cc = P.curChunk(c, today), ns = P.undone(c).filter(x => x !== cc && x.n).map(x => x.n);
    return { max: ns.length ? Math.max(...ns) : 0, end: P.projectedEnd(c, today) };
  };
  // 처음 하루 분량(base) 안에서 끝내려면 마감이 언제여야 하는지
  P.needEnd = (b, today) => {
    const lim = b.cap ? Math.min(b.cap, b.base) : b.base;
    if (b.end >= today && P.preview(b, today, b.end).max <= lim) return b.end;
    let lo = 0, hi = 1;
    while (hi < 2048 && P.preview(b, today, P.add(b.end > today ? b.end : today, hi)).max > lim) { lo = hi; hi *= 2; }
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P.preview(b, today, P.add(b.end > today ? b.end : today, m)).max > lim) lo = m; else hi = m; }
    return P.add(b.end > today ? b.end : today, hi);
  };

  P.projectedEnd = (b, today) => {
    if (b.done) return b.done;
    const s = P.schedule(b, today).filter(x => !x.done);
    return s.length ? s[s.length - 1].date : null;
  };

  // ---- 표시 ----
  P.unitStarts = b => {
    if (b.starts && b.starts.length) return b.starts;
    const n = Math.max(1, b.units | 0), T = b.to - b.from + 1, r = [];
    for (let i = 0; i < n; i++) r.push(b.from + Math.floor(i * T / n));
    return r;
  };
  P.unitOf = (b, page) => { const s = P.unitStarts(b); let u = 1; s.forEach((p, i) => { if (page >= p) u = i + 1; }); return u; };
  P.labelR = (b, r) => {
    if (!r || !r.length) return '';
    const rng = r.map(([a, z]) => (a === z ? String(a) : a + '~' + z)).join(', ');
    if (b.unit === 'count' && b.uword === '쪽') return rng + '쪽';
    if (b.unit === 'count') { const n = r.reduce((s, [a, z]) => s + z - a + 1, 0); return n + P.unitWord(b) + ' (' + rng + '번째)'; }
    if (b.unit === 'unit') {
      const ua = P.unitOf(b, r[0][0]), uz = P.unitOf(b, r[r.length - 1][1]);
      return (ua === uz ? ua : ua + '~' + uz) + '장 ' + rng + '쪽';
    }
    return rng + '쪽';
  };
  P.label = (b, a, z) => P.labelR(b, [[a, z]]);
  P.unitWord = b => (b.unit === 'count' ? (b.uword || '개') : '쪽');

  // ---- 완독 기록 ----
  P.record = b => ({
    id: b.id, name: b.name, unit: b.unit, uword: b.uword || '', tag: b.tag || '', amount: P.total(b),
    start: b.start, done: b.done, planEnd: b.end0,
    planDays: P.diff(b.start, b.end0) + 1,
    realDays: P.diff(b.start, b.done) + 1,
    studyDays: new Set(b.chunks.filter(c => c.n && c.done).map(c => c.done)).size
  });
  // 마지막 칸 완료 + 확인까지 하면 기록으로 옮기고 계획은 지움
  P.archive = (S, today) => {
    S.records = S.records || [];
    S.books = S.books.filter(b => {
      if (b.done && b.cheered) { S.records.push(P.record(b)); return false; }
      return true;
    });
    return S;
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = P;
  else root.Plan = P;
})(this);
