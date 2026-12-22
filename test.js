// node test.js
const P = require('./plan.js');
const assert = require('assert');
let n = 0;
const t = (name, f) => { f(); n++; console.log('ok', name); };
const ALL = [0, 1, 2, 3, 4, 5, 6];
const D0 = '2026-12-19'; // 토요일
const mk = (o = {}) => P.make(Object.assign({ name: '수학', unit: 'page', from: 1, to: 100, start: D0, end: P.endOf(D0, 30, 'd'), days: ALL, fixed: false }, o), D0);
const cur = (b, d) => P.curChunk(b, d);
const lab = (b, d) => P.labelR(b, cur(b, d).r);
const sumPages = b => b.chunks.reduce((s, c) => s + c.n, 0);

t('월 기간은 달력 기준', () => {
  assert.strictEqual(P.endOf('2026-12-19', 1, 'm'), '2027-01-18');
  assert.strictEqual(P.endOf('2026-01-31', 1, 'm'), '2026-02-28');
  assert.strictEqual(P.endOf('2026-12-19', 30, 'd'), '2027-01-17');
  assert.strictEqual(P.endOf('2026-12-19', 2, 'w'), '2027-01-01');
});

t('고르게 섞어 나누기', () => {
  assert.deepStrictEqual(P.split(10, 3), [3, 3, 4]);
  const b = mk();
  assert.strictEqual(b.chunks.length, 30);
  assert.strictEqual(sumPages(b), 100);
});

t('마감 자유: 하루 밀리면 끝나는 날 +1', () => {
  const b = mk();
  assert.strictEqual(P.projectedEnd(b, D0), '2027-01-17');
  P.sync(b, D0); P.complete(b, D0);
  const first = cur(b, D0).r[0][1];
  P.sync(b, '2026-12-20'); // 안 함
  P.sync(b, '2026-12-21');
  assert.strictEqual(cur(b, '2026-12-21').r[0][0], first + 1);
  assert.strictEqual(P.projectedEnd(b, '2026-12-21'), '2027-01-18');
  P.sync(b, '2026-12-22');
  assert.strictEqual(P.projectedEnd(b, '2026-12-22'), '2027-01-19');
});

t('마감 고정: 밀리면 남은 날에 재분배, 마감 그대로', () => {
  const b = mk({ fixed: true });
  P.sync(b, D0);
  const s0 = cur(b, D0).n;
  P.sync(b, '2026-12-24'); // 5일 안 함
  const n = P.studyDays('2026-12-24', b.end, ALL).length;
  assert.strictEqual(P.undone(b).length, n);
  assert.strictEqual(cur(b, '2026-12-24').r[0][0], 1);
  assert.ok(cur(b, '2026-12-24').n >= s0);
  assert.strictEqual(P.projectedEnd(b, '2026-12-24'), b.end);
  assert.strictEqual(P.warn(b, '2026-12-24'), null);
});

t('마감 고정: 2배 넘으면 경고, 마감 지나면 표시 안 함', () => {
  const b = mk({ fixed: true });
  P.sync(b, '2027-01-08');
  assert.strictEqual(P.warn(b, '2027-01-08'), 'heavy');
  P.sync(b, '2027-01-18');
  assert.strictEqual(b.cur, null);
  assert.strictEqual(P.warn(b, '2027-01-18'), 'over');
  P.edit(b, { name: b.name, unit: 'page', to: 100, next: 1, end: '2027-02-10', days: ALL, fixed: true }, '2027-01-18');
  P.sync(b, '2027-01-18');
  assert.ok(cur(b, '2027-01-18'));
  assert.strictEqual(P.warn(b, '2027-01-18'), null);
});

t('완료 취소는 그날 안에만', () => {
  const b = mk();
  P.sync(b, D0); P.complete(b, D0);
  const k = cur(b, D0).n;
  assert.strictEqual(P.donePages(b), k);
  P.undo(b, D0);
  assert.strictEqual(P.donePages(b), 0);
  P.complete(b, D0);
  P.sync(b, '2026-12-20');
  P.untick(b, '2026-12-20', 0);
  assert.strictEqual(P.donePages(b), k);
});

t('공부 요일만 계산, +1은 다음 공부 요일', () => {
  const b = mk({ days: [1, 3, 5] });
  const sd = P.studyDays(D0, b.end, [1, 3, 5]);
  assert.strictEqual(b.chunks.length, sd.length);
  P.sync(b, D0);
  assert.strictEqual(b.cur, null);
  const e0 = P.projectedEnd(b, D0);
  assert.strictEqual(e0, sd[sd.length - 1]);
  P.sync(b, '2026-12-21'); P.sync(b, '2026-12-22');
  const e1 = P.projectedEnd(b, '2026-12-22');
  assert.ok(e1 > e0 && [1, 3, 5].includes(P.dow(e1)));
});

t('분량이 날보다 적으면 빈 날은 건너뜀', () => {
  const b = mk({ to: 3, end: P.endOf(D0, 10, 'd') });
  let done = 0;
  for (let i = 0; i < 10; i++) {
    const d = P.add(D0, i);
    P.sync(b, d);
    const c = cur(b, d);
    if (c && !c.done) { P.complete(b, d); done++; }
  }
  assert.strictEqual(done, 3); assert.ok(b.done);
});

t('단원 표시', () => {
  const b = mk({ unit: 'unit', units: 5 });
  assert.strictEqual(P.label(b, 34, 37), '2장 34~37쪽');
  assert.strictEqual(P.label(b, 38, 42), '2~3장 38~42쪽');
  assert.strictEqual(P.labelR(mk({ unit: 'count' }), [[12, 15]]), '4개 (12~15번째)');
  assert.strictEqual(P.labelR(mk({ unit: 'count', uword: '강' }), [[12, 15], [20, 20]]), '5강 (12~15, 20번째)');
  assert.strictEqual(P.labelR(b, [[1, 4], [9, 12]]), '1장 1~4, 9~12쪽');
});

t('전체 일정은 남은 분량을 빠짐없이 덮음', () => {
  for (const fixed of [false, true]) {
    const b = mk({ fixed, days: [1, 3, 5] });
    P.sync(b, '2026-12-21'); P.complete(b, '2026-12-21');
    P.sync(b, '2026-12-23');
    const s = P.schedule(b, '2026-12-23').filter(x => !x.done);
    assert.strictEqual(s.reduce((a, x) => a + x.n, 0), P.remaining(b));
    s.forEach(x => assert.ok([1, 3, 5].includes(P.dow(x.date))));
    assert.strictEqual(s[s.length - 1].date, P.projectedEnd(b, '2026-12-23'));
  }
});

t('원하는 날 분량만 먼저 완료 (월요일에 목요일 것만)', () => {
  for (const fixed of [false, true]) {
    const MON = '2026-12-21';
    const b = P.make({ name: 'x', unit: 'page', from: 1, to: 20, start: MON, end: '2026-12-25', days: [1, 2, 3, 4, 5], fixed }, MON);
    P.sync(b, MON);
    const s = P.schedule(b, MON);
    assert.deepStrictEqual(s.map(x => x.date), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']);
    const thu = s[3];
    P.tick(b, MON, thu.ci);
    assert.strictEqual(b.chunks[thu.ci].done, MON);
    const s2 = P.schedule(b, MON).filter(x => !x.done);
    assert.deepStrictEqual(s2.map(x => P.labelR(b, x.r)), ['1~4쪽', '5~8쪽', '9~12쪽', '17~20쪽']);
    // 목요일 칸은 비워 두고 나머지 계획 날짜는 그대로
    assert.deepStrictEqual(s2.map(x => x.date), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-25']);
    assert.strictEqual(b.chunks[thu.ci].plan, '2026-12-24');
    P.untick(b, MON, thu.ci);
    assert.strictEqual(b.chunks[thu.ci].plan, undefined);
    assert.deepStrictEqual(P.schedule(b, MON).map(x => x.date), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25']);
    P.tick(b, MON, thu.ci);
    P.sync(b, '2026-12-22');
    const tue = P.schedule(b, '2026-12-22');
    assert.ok(!tue.some(x => x.date === '2026-12-24')); // 앞당겨 끝낸 목요일은 계속 비움
    if (!fixed) assert.strictEqual(lab(b, '2026-12-22'), '1~4쪽'); // 월요일 못 한 것이 화요일로
    else { assert.ok(lab(b, '2026-12-22').startsWith('1~')); assert.strictEqual(tue[tue.length - 1].date, '2026-12-25'); }
    assert.ok(b.chunks.some(c => c.done === MON && c.r[0][0] === 13));
  }
});

t('마지막 칸까지 다 체크한 날이 완료일', () => {
  const MON = '2026-12-21';
  const b = P.make({ name: 'x', unit: 'page', from: 1, to: 20, start: MON, end: '2026-12-25', days: [1, 2, 3, 4, 5], fixed: false }, MON);
  P.sync(b, MON);
  P.schedule(b, MON).forEach(x => { if (x.date !== '2026-12-23') P.tick(b, MON, x.ci); });
  assert.strictEqual(b.done, null);
  P.sync(b, '2026-12-22');
  const left = P.schedule(b, '2026-12-22').filter(x => !x.done);
  assert.strictEqual(left.length, 1);
  P.tick(b, '2026-12-22', left[0].ci);
  assert.strictEqual(b.done, '2026-12-22');
  const S = { books: [b] };
  P.archive(S, '2026-12-22'); assert.strictEqual(S.books.length, 1);
  P.archive(S, '2026-12-23'); assert.strictEqual(S.books.length, 1); // 완료 확인 전엔 그대로
  b.cheered = true; P.archive(S, '2026-12-23');
  assert.strictEqual(S.books.length, 0);
  assert.strictEqual(S.records[0].done, '2026-12-22');
  assert.strictEqual(S.records[0].studyDays, 2);
  assert.strictEqual(S.records[0].realDays, 2);
});

t('완료 확인하면 그날 바로 완료 기록으로', () => {
  const b = P.make({ name: 'y', unit: 'page', from: 1, to: 4, start: D0, end: P.add(D0, 1), days: ALL, fixed: false }, D0);
  P.sync(b, D0);
  P.schedule(b, D0).forEach(x => P.tick(b, D0, x.ci));
  P.untick(b, D0, 0); assert.strictEqual(b.done, null);
  P.tick(b, D0, 0);
  const S = { books: [b] };
  P.archive(S, D0); assert.strictEqual(S.books.length, 1);
  b.cheered = true; P.archive(S, D0);
  assert.strictEqual(S.books.length, 0);
  assert.strictEqual(S.records[0].done, D0);
});

t('진행 중 수정: 다음에 할 쪽·끝 쪽 바꾸고 다시 나눔', () => {
  const b = mk();
  P.sync(b, D0); P.complete(b, D0);
  P.edit(b, { name: '수학', unit: 'page', to: 120, next: 11, end: '2027-02-17', days: ALL, fixed: false }, D0);
  assert.strictEqual(P.remaining(b), 110);
  assert.strictEqual(P.donePages(b), 10);
  assert.strictEqual(P.projectedEnd(b, D0), '2027-02-17');
  assert.strictEqual(sumPages(b), 120);
});

t('쉬는 날: 마감 유동은 그만큼 뒤로, 마감 고정은 남은 날에 다시 나눔', () => {
  const MON = '2026-12-21';
  const free = P.make({ name: 'a', unit: 'page', from: 1, to: 50, start: MON, end: '2026-12-25', days: [1, 2, 3, 4, 5], fixed: false }, MON);
  P.sync(free, MON);
  P.setOff(free, ['2026-12-22', '2026-12-23'], MON);
  assert.deepStrictEqual(P.schedule(free, MON).map(x => x.date), ['2026-12-21', '2026-12-24', '2026-12-25', '2026-12-28', '2026-12-29']);
  const fx = P.make({ name: 'b', unit: 'page', from: 1, to: 50, start: MON, end: '2026-12-25', days: [1, 2, 3, 4, 5], fixed: true }, MON);
  P.sync(fx, MON);
  P.setOff(fx, ['2026-12-22', '2026-12-23'], MON);
  const s = P.schedule(fx, MON);
  assert.deepStrictEqual(s.map(x => x.date), ['2026-12-21', '2026-12-24', '2026-12-25']);
  assert.strictEqual(s.reduce((a, x) => a + x.n, 0), 50);
  // 오늘을 쉬는 날로 하면 오늘 칸이 빠짐
  P.setOff(free, ['2026-12-21'], MON);
  assert.strictEqual(P.curChunk(free, MON), null);
  assert.strictEqual(P.schedule(free, MON)[0].date, '2026-12-22');
  P.setOff(free, [], MON);
  assert.ok(P.curChunk(free, MON));
});

t('예전 버전 데이터 변환', () => {
  const old = { id: 'o', name: '옛책', unit: 'page', from: 1, to: 20, pos: 9, seq: [4, 4, 4, 4, 4], k: 2, base: 4,
    log: [{ date: '2026-12-17', a: 1, b: 4 }, { date: '2026-12-18', a: 5, b: 8 }],
    start: '2026-12-17', end: '2026-12-21', end0: '2026-12-21', days: ALL, fixed: false, cur: { date: '2026-12-18', a: 5, b: 8, done: true }, done: null };
  P.sync(old, D0);
  assert.strictEqual(P.donePages(old), 8);
  assert.strictEqual(lab(old, D0), '9~12쪽');
  assert.strictEqual(sumPages(old), 20);
  assert.ok(!('pos' in old));
});

t('요일별 비율: 주말에 두 배', () => {
  const MON = '2026-12-21';
  const b = P.make({ name: 'w', unit: 'page', from: 1, to: 90, start: MON, end: '2026-12-27', days: ALL, wt: { 0: 2, 6: 2 }, fixed: false }, MON);
  P.sync(b, MON);
  assert.deepStrictEqual(P.schedule(b, MON).map(x => x.n), [10, 10, 10, 10, 10, 20, 20]);
});

t('하루 최대 분량: 넘치면 마감 뒤로, 마감 고정이면 cap 경고', () => {
  const MON = '2026-12-21';
  const b = P.make({ name: 'c', unit: 'page', from: 1, to: 100, start: MON, end: '2026-12-25', days: [1, 2, 3, 4, 5], cap: 15, fixed: true }, MON);
  P.sync(b, MON);
  const s = P.schedule(b, MON);
  assert.ok(Math.max(...s.map(x => x.n)) <= 15);
  assert.strictEqual(s.reduce((a, x) => a + x.n, 0), 100);
  assert.ok(P.projectedEnd(b, MON) > '2026-12-25');
  assert.strictEqual(P.warn(b, MON), 'cap');
  const ok = P.make({ name: 'd', unit: 'page', from: 1, to: 50, start: MON, end: '2026-12-25', days: [1, 2, 3, 4, 5], cap: 15, fixed: true }, MON);
  P.sync(ok, MON);
  assert.strictEqual(P.warn(ok, MON), null);
  assert.strictEqual(P.projectedEnd(ok, MON), '2026-12-25');
});

t('마감 조정 미리보기·필요한 마감', () => {
  const MON = '2026-12-21';
  const b = P.make({ name: 'p', unit: 'page', from: 1, to: 100, start: MON, end: '2026-12-30', days: ALL, fixed: true }, MON);
  P.sync(b, MON); // 하루 10쪽
  const later = '2026-12-26'; // 5일 동안 못 함
  P.sync(b, later);
  const now = P.preview(b, later, b.end), ext = P.preview(b, later, P.add(b.end, 5));
  assert.ok(now.max > ext.max);
  assert.strictEqual(b.end, '2026-12-30'); // 원본은 그대로
  const need = P.needEnd(b, later);
  assert.ok(P.preview(b, later, need).max <= b.base);
  assert.ok(P.preview(b, later, P.add(need, -1)).max > b.base);
  const fresh = P.make({ name: 'q', unit: 'page', from: 1, to: 70, start: MON, end: '2026-12-27', days: ALL, fixed: true }, MON);
  P.sync(fresh, MON);
  assert.strictEqual(P.needEnd(fresh, MON), '2026-12-27');
});

t('하루 몫이 0인 날에 계획을 고쳐도 오늘 완료로 보이지 않음', () => {
  const D = '2026-12-21', f = { name: 't', unit: 'page', from: 1, to: 3, start: D, end: '2027-01-01', days: [1, 2, 3, 4, 5], fixed: false };
  const b = P.make(f, D); b.off = []; P.sync(b, D);
  assert.ok(b.cur.zero);
  P.edit(b, Object.assign({}, f, { next: P.firstUndonePage(b) }), D); P.sync(b, D);
  assert.ok(!b.cur || b.cur.zero);
});

t('분량형 수정에서 시작일을 미루면 남은 분량이 새 시작일부터 나뉨', () => {
  const D = '2026-12-20', f = { name: 's', unit: 'page', from: 1, to: 10, start: D, end: '2026-12-29', days: ALL, fixed: true };
  const b = P.make(f, D); P.sync(b, D);
  P.edit(b, Object.assign({}, f, { start: '2026-12-25', next: 1 }), D); P.sync(b, D);
  assert.strictEqual(b.start, '2026-12-25');
  assert.strictEqual(P.planFrom(b, D), '2026-12-25');
  const sc = P.schedule(b, D).filter(x => !x.done);
  assert.ok(sc.length > 0 && sc.every(x => x.date >= '2026-12-25'));
});

t('공휴일 표: 2026~2035년, 대체공휴일 규칙', () => {
  const H = require('./hol.js'), year = y => Object.keys(H).filter(d => d.startsWith(y));
  for (let y = 2026; y <= 2035; y++) assert.ok(year(String(y)).length >= 18, String(y));
  assert.strictEqual(year('2027').length, 24); // 2027년 월력요항 발표: 일요일 말고 24일
  assert.strictEqual(H['2027-02-09'], '설날 대체공휴일');
  assert.strictEqual(H['2028-10-03'], '추석·개천절');
  assert.strictEqual(H['2028-10-05'], '추석 대체공휴일');
  assert.strictEqual(H['2035-09-18'], '추석 대체공휴일');
  assert.ok(!Object.keys(H).some(d => /대체/.test(H[d]) && [0, 6].includes(P.dow(d))));
  assert.ok(!H['2032-06-07'] && !H['2033-01-03']); // 현충일·신정은 대체 없음
});

console.log(n + ' tests passed');
