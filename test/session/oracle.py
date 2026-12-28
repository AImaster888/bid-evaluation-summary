# -*- coding: utf-8 -*-
"""獨立正解：只依「1-3評選須知」序位法（一）～（三）文字實作，用 Fraction/Decimal，不參考 js/calc.js 寫法。
產出 cases.json（手工題＋隨機題）與 expected.json。資料全部虛構。"""
import json, os, random
from decimal import Decimal, ROUND_HALF_UP
from fractions import Fraction

HERE = os.path.dirname(os.path.abspath(__file__))
ITEMS = [('履約能力', 40), ('執行計畫', 35), ('價格合理性', 25)]
SUR = '趙錢孫周吳鄭馮褚衛蔣沈韓楊朱秦'
VN = ['日光', '月影', '星河', '雲海', '風林', '雨石', '霜葉']


def split(total, items=ITEMS):
    """把總分（最多 2 位小數）拆成各項，先填滿前面的項目。"""
    left, out = Decimal(str(total)), []
    for _, mx in items:
        x = min(left, Decimal(mx)); out.append(float(x)); left -= x
    assert left == 0
    return out


def case(name, r1, r2=None, tied=None, **kw):
    n, nv = len(r1), len(r1[0])
    cs = dict(agency='虛構市政府測試局', caseName='虛構案－' + name, meetingNo=1, date='2026-12-28',
              startTime='09:30', endTime='11:45', place='第三會議室', recorder='紀錄甲', staff=['工作乙', '工作丙'],
              threshold=70, tieRule=1, tieWinner='', tieMethod='',
              members=[dict(name=SUR[i] + '虛' + '一二三四五六七八九十甲乙丙丁戊'[i], type='外聘' if i % 2 == 0 else '內派',
                            job='教授' if i % 2 == 0 else '科長', title='召集人' if i == 0 else '委員', present=True) for i in range(n)],
              vendors=[dict(name=VN[i] + '虛構有限公司', price=1000000 + i) for i in range(nv)],
              items=[dict(name=a, max=b) for a, b in ITEMS],
              scores=[[split(t) for t in row] for row in r1], round2=[], qa='無詢答。', discussed=True,
              hasDifference='no', differenceHandling='', hasInitialDifference='no', initialDifference='',
              hasDissent='no', dissent='', majorityPassed=True, templateConfirmed=True, noAwardConfirmed=True,
              discussed2=True, hasDifference2='no', differenceHandling2='', hasInitialDifference2='no', initialDifference2='', drawLimitConfirmed=False)
    if r2:
        cs['tieMethod'] = '再綜合評選'
        for row in r2:
            full = [None] * nv
            for k, vi in enumerate(tied):
                full[vi] = split(row[k])
            cs['round2'].append(full)
    cs.update(kw)
    return cs


def stage(cs, table, vendors):
    pres = [i for i, m in enumerate(cs['members']) if m['present']]
    tot = {(m, v): sum(Fraction(str(x)) for x in table[m][v]) for m in pres for v in vendors}
    out = {}
    for v in vendors:
        s = sum(tot[m, v] for m in pres)
        q = Fraction(s, len(pres))
        # 先放大再取整，避免循環小數截尾影響
        avg = (Decimal(q.numerator) / Decimal(q.denominator)).quantize(Decimal('0.01'), ROUND_HALF_UP)
        rk = sum(1 + sum(tot[m, o] > tot[m, v] for o in vendors) for m in pres)
        first = sum(all(tot[m, o] <= tot[m, v] for o in vendors) for m in pres)
        out[v] = dict(total=str(s), avg=str(avg), rank=rk, firsts=first, ok=avg >= Decimal(str(cs['threshold'])))
    ok = [v for v in vendors if out[v]['ok']]
    best = [v for v in ok if out[v]['rank'] == min(out[x]['rank'] for x in ok)]
    return out, best


def solve(cs):
    allv = list(range(len(cs['vendors'])))
    r1, best = stage(cs, cs['scores'], allv)
    ans = dict(r1=[[r1[v]['avg'], r1[v]['rank'], r1[v]['ok']] for v in allv], best=best, winner=None, draw=None, r2=None)
    if len(best) == 1:
        ans['winner'] = best[0]; return ans
    if not best: return ans
    rem, rule = best, int(cs['tieRule'])
    if rule in (2, 3):
        if rule == 2:
            top = max(i['max'] for i in cs['items'])
            key = {v: sum(Fraction(str(cs['scores'][m][v][k])) for m, mm in enumerate(cs['members']) if mm['present']
                          for k, i in enumerate(cs['items']) if i['max'] == top) for v in best}
        else:
            key = {v: r1[v]['firsts'] for v in best}
        rem = [v for v in best if key[v] == max(key.values())]
    elif cs['tieMethod'] == '再綜合評選':
        r2, rem = stage(cs, cs['round2'], best)
        ans['r2'] = {str(v): [r2[v]['avg'], r2[v]['rank'], r2[v]['ok']] for v in best}
    if len(rem) == 1: ans['winner'] = rem[0]
    elif rem:
        ans['draw'] = rem
        if cs['tieWinner'] != '' and int(cs['tieWinner']) in rem: ans['winner'] = int(cs['tieWinner'])
    return ans


def main():
    T2 = [[90, 88, 80], [88, 90, 80], [86, 86, 80], [90, 85, 80], [85, 90, 80]]
    T3 = [[92, 90, 88, 75], [88, 92, 90, 75], [90, 88, 92, 75]] * 2
    # (案件, 手算正解：得標者索引、待抽籤名單)
    manual = [
        ('兩家同分第二輪分勝負', case('A1', T2, [[85, 80], [85, 80], [85, 86], [80, 90], [80, 85]], [0, 1]), 1, None),
        ('兩家同分第二輪仍同分', case('A2', T2, [[85, 80], [80, 85], [83, 83], [83, 83], [83, 83]], [0, 1]), None, [0, 1]),
        ('同上抽籤選月影', case('A3', T2, [[85, 80], [80, 85], [83, 83], [83, 83], [83, 83]], [0, 1], tieWinner='1'), 1, [0, 1]),
        ('三家同分第二輪剩兩家抽籤', case('A4', T3, [[90, 80, 72], [80, 90, 72]] * 3, [0, 1, 2]), None, [0, 1]),
        ('抽籤選到第二輪已落敗者應無效', case('A5', T3, [[90, 80, 72], [80, 90, 72]] * 3, [0, 1, 2], tieWinner='2'), None, [0, 1]),
        ('三家同分第二輪單獨勝出', case('A6', T3, [[80, 81, 82]] * 6, [0, 1, 2]), 2, None),
        ('序位和較低者第二輪未及格', case('A7', T2, [[72, 71], [72, 71], [72, 71], [20, 90], [20, 90]], [0, 1]), 1, None),
        ('第二輪全部未及格', case('A8', T2, [[60, 61], [61, 60], [60, 61], [60, 61], [60, 61]], [0, 1]), None, None),
        ('第二輪平均69.995應進位為及格', case('A9', T3, [[69.99, 60, 60]] * 3 + [[70, 60, 60]] * 3, [0, 1, 2]), 0, None),
        ('同分者索引不連續', case('A10', [[r[0], 60, r[1]] for r in T2], [[80, 81]] * 5, [0, 2]), 2, None),
        ('四家同分', case('A11', [[80, 80, 80, 80]] * 5, [[80, 81, 82, 79]] * 5, [0, 1, 2, 3]), 2, None),
    ]
    cases, expected = [], []
    for name, cs, w, d in manual:
        a = solve(cs)
        assert (a['winner'], a['draw']) == (w, d), (name, a)      # 正解程式與手算互相核對
        cases.append(cs); expected.append(dict(name=name, **a))

    random.seed(20261228)
    for k in range(4000):
        n, nv = random.randint(5, 11), random.randint(2, 6)
        lv = random.choice([[70, 80], [69.5, 70, 70.5, 71.25], list(range(60, 96)), [69.99, 70, 70.01], [55, 62, 69, 71]])
        r1 = [[random.choice(lv) for _ in range(nv)] for _ in range(n)]
        cs = case('R%d' % k, r1, tieRule=random.choice([1, 1, 1, 2, 3]))
        for m in cs['members'][3:]:
            if random.random() < .2 and m['type'] == '內派': m['present'] = False
        a = solve(cs)
        if len(a['best']) > 1:
            if cs['tieRule'] == 1:
                cs['tieMethod'] = '再綜合評選'
                cs['round2'] = [[split(random.choice(lv)) if v in a['best'] else None for v in range(nv)] for _ in range(n)]
            cs['tieWinner'] = random.choice(['', random.randrange(nv)])
            a = solve(cs)
        cases.append(cs); expected.append(dict(name=cs['caseName'], **a))
    json.dump(cases, open(HERE + '/cases.json', 'w', encoding='utf-8'), ensure_ascii=False)
    json.dump(expected, open(HERE + '/expected.json', 'w', encoding='utf-8'), ensure_ascii=False)
    print('題數', len(cases), '其中有第二輪', sum(bool(e['r2']) for e in expected), '需抽籤', sum(bool(e['draw']) for e in expected),
          '全不及格', sum(not e['best'] for e in expected))


if __name__ == '__main__':
    main()
