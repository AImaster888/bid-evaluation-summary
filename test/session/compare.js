/* 用 oracle.py 事先算好的 expected.json 比對程式結果，另測第二輪輸入檢查。只讀專案、不寫檔 */
'use strict';
const fs = require('fs'), path = require('path');
const js = n => require('../../js/' + n + '.js');
const Calc = js('calc'), F = js('findings'), Summary = js('summary'), Minutes = js('minutes'), D = js('docx'), T = js('templates');
const rd = n => JSON.parse(fs.readFileSync(path.join(__dirname, n), 'utf8'));
const cases = rd('cases.json'), exp = rd('expected.json');
const copy = o => JSON.parse(JSON.stringify(o));
const textOf = b => D.paragraphs(Buffer.from(b).toString('utf8')).map(D.text).filter(Boolean);
let bad = 0;
cases.forEach((cs, i) => {
  const e = exp[i], errs = Calc.validate(cs), r = Calc.compute(cs), t = r.tie;
  const a = {
    r1: r.vendors.map(v => [v.averageText, v.rankSum, v.qualified]),
    winner: r.winner,
    r2: t && t.round2 && t.round2.res ? Object.fromEntries(t.round2.res.vendors.map((v, k) => [t.round2.indexes[k], [v.averageText, v.rankSum, v.qualified]])) : null
  };
  const draw = !t ? null : t.round2 ? t.round2.draw : (t.resolved && !t.manual ? null : t.remaining);
  const ok = !errs.length && JSON.stringify([a.r1, a.winner, a.r2, draw]) === JSON.stringify([e.r1, e.winner, e.r2, e.draw]);
  if (!ok) { bad++; if (bad < 6) console.log('不符', e.name, JSON.stringify(errs), JSON.stringify([a, draw]), JSON.stringify(e)); }
  if (i < 11) console.log(ok ? '相符' : '不符', e.name, '｜總表擋下：', F.blockers(cs, r, 'summary').join('；') || '無');
});
console.log('比對', cases.length, '題，不符', bad);

console.log('\n--- 第二輪輸入檢查（全部應擋） ---');
[['漏填', ''], ['null', null], ['超過配分', 40.01], ['負數', -1], ['3 位小數', 30.123], ['文字', 'abc'], ['空白', ' '], ['科學記號', '1e1'], ['全形', '３０']].forEach(([n, v]) => {
  const cs = copy(cases[0]); cs.round2[2][1][0] = v;
  const r = Calc.compute(cs);
  console.log(n, r.winner === null ? '已擋' : '★未擋', F.blockers(cs, r, 'summary').join('；'));
});

console.log('\n--- 會議紀錄文字 ---');
const show = (name, cs, re) => {
  const r = Calc.compute(cs), b = Calc.validate(cs).concat(F.blockers(cs, r, 'minutes'));
  console.log('[' + name + '] 擋下：' + (b.join('；') || '無'));
  textOf(Minutes.build(T.minutes, cs, r)).filter(x => re.test(x)).forEach(x => console.log('   ' + x));
};
show('兩家第二輪分勝負', cases[0], /序位合計值/);
show('第二輪未達及格', cases[6], /序位合計值/);
let c = copy(cases[3]); c.tieWinner = 1;
show('三家同分、二家抽籤', c, /序位合計值/);
c = copy(cases[0]); c.qa = '經各委員詢問後，廠商答覆可配合。\n拾陸號道路由廠商負責。\n第二點說明';
show('詢答事項以「經各委員」「拾陸」開頭', c, /經各委員|拾陸|散會|○|第二點/);
c = copy(cases[0]); c.caseName = '虛構道路工程（第2次招標）'; c.meetingNo = 3;
show('案名含「第2次」、會議次別 3', c, /採購評選委員會第/);
c = copy(cases[0]); c.tieMethod = '抽籤'; c.tieWinner = 0; c.round2 = [];
show('規則 1 未做第二輪直接抽籤', c, /序位合計值相同/);
c = copy(cases[0]); c.vendors[0].price = '';
show('標價空白', c, /^$/);

console.log('\n--- 第二輪差異提示與總表記事 ---');
const r7 = Calc.compute(cases[6]);
console.log('第一輪提示', r7.differences); console.log('第二輪提示', r7.tie.round2.res.differences);
textOf(Summary.build(T.summary, cases[6], r7)).filter(x => /評選總表|明顯差異|日期/.test(x)).forEach(x => console.log('   ' + x));
