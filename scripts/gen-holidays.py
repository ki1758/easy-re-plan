"""hol.js(공휴일 표) 만들기.  pip install holidays==0.111 korean_lunar_calendar==0.4.0  →  python scripts/gen-holidays.py
「관공서의 공휴일에 관한 규정」(2026-04-30 개정) 제2·3조로 계산하고 holidays 패키지와 날짜가 같은지 확인한다.
선거일은 holidays 패키지 값(공직선거법 제34조 기준). 임시공휴일은 정부가 지정하면 직접 더한다."""
import datetime as D, json, pathlib, sys
import holidays
from korean_lunar_calendar import KoreanLunarCalendar

Y0, Y1 = 2026, 2035
ONE = D.timedelta(1)

def lunar(y, m, d):
    k = KoreanLunarCalendar()
    if not k.setLunarDate(y, m, d, False): sys.exit(f'음력 변환 실패 {y}-{m}-{d}')
    return D.date.fromisoformat(k.SolarIsoFormat())

def year(y):
    """rule: None=대체 없음, 'we'=토·일, 'sun'=일요일만. 평일에 다른 공휴일과 겹쳐도 대체."""
    base = {}
    def add(d, name, key=None, rule=None): base.setdefault(d, []).append((name, key or name, rule))
    for m, d, n, r in ((1, 1, '신정', None), (3, 1, '삼일절', 'we'), (5, 1, '노동절', 'we'), (5, 5, '어린이날', 'we'), (6, 6, '현충일', None),
                       (7, 17, '제헌절', 'we'), (8, 15, '광복절', 'we'), (10, 3, '개천절', 'we'), (10, 9, '한글날', 'we'), (12, 25, '성탄절', 'we')):
        add(D.date(y, m, d), n, rule=r)
    add(lunar(y, 4, 8), '부처님오신날', rule='we')
    for c, n in ((lunar(y, 1, 1), '설날'), (lunar(y, 8, 15), '추석')):
        add(c - ONE, n + ' 연휴', n, 'sun'); add(c, n, n, 'sun'); add(c + ONE, n + ' 연휴', n, 'sun')
    subs, done = {}, set()
    for d in sorted(base):
        base[d].sort(key=lambda t: t[1] not in ('설날', '추석'))
        for _, key, rule in base[d]:
            if not rule or key in done: continue
            wd = d.weekday()
            if not (wd == 6 or (rule == 'we' and wd == 5) or (wd < 5 and len(base[d]) > 1)): continue
            done.update(k for _, k, _ in base[d]) if wd < 5 else done.add(key)
            s = max(x for x in base if any(k == key for _, k, _ in base[x])) + ONE
            while s in base or s in subs or s.weekday() >= 5: s += ONE
            subs[s] = key + ' 대체공휴일'
    return {**{d: '·'.join(n for n, _, _ in v) for d, v in base.items()}, **subs}

out = {}
for y in range(Y0, Y1 + 1): out.update(year(y))
lib = holidays.KR(years=range(Y0, Y1 + 1), language='ko')
for d in set(lib) - set(out):
    if '선거' not in lib[d]: sys.exit(f'다름: {d} {lib[d]}')
    out[d] = lib[d]
if set(out) - set(lib): sys.exit(f'다름: {sorted(set(out) - set(lib))}')
rows = []
for y in range(Y0, Y1 + 1):
    rows.append(f"  {y}: {{ " + ', '.join(f"'{d:%m-%d}': '{out[d]}'" for d in sorted(out) if d.year == y) + ' }')
js = ("// 공휴일 표. scripts/gen-holidays.py 로 만든 파일이라 직접 고치지 말고, 임시공휴일만 아래 EXTRA에 더하세요.\n"
      "// 2027년까지는 정부 월력요항 발표가 있고, 2028년부터는 현행 규정으로 미리 계산한 날짜예요.\n"
      "(function (g) {\nconst Y = {\n" + ',\n'.join(rows) + "\n};\nconst EXTRA = {};\nconst HOL = {};\n"
      "for (const y in Y) for (const md in Y[y]) HOL[y + '-' + md] = Y[y][md];\nObject.assign(HOL, EXTRA);\n"
      "if (typeof module !== 'undefined') module.exports = HOL; else g.HOL = HOL;\n})(typeof window !== 'undefined' ? window : globalThis);\n")
(pathlib.Path(__file__).parent.parent / 'hol.js').write_text(js, encoding='utf-8')
print(len(out), '일')
