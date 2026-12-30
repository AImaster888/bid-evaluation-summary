/* 回歸測試。用法：node test/test.js */
'use strict';
const assert = require('assert');
const Calc = require('../js/calc.js');
const Findings = require('../js/findings.js');
const Docx = require('../js/docx.js');
const Summary = require('../js/summary.js');
const Minutes = require('../js/minutes.js');
const T = require('../js/templates.js');
const base = require('./make_case.js');

const copy = () => JSON.parse(JSON.stringify(base));
const run = cs => ({ res: Calc.compute(cs), errors: Calc.validate(cs) });
const xmlOf = bytes => Buffer.from(bytes).toString('utf8'); // 不壓縮，可直接搜尋
let count = 0;
const test = (name, fn) => { fn(); count++; console.log('通過：' + name); };

test('基準案例：甲得標，丙未達 80', () => {
  const { res, errors } = run(copy());
  assert.deepStrictEqual(errors, []);
  assert.deepStrictEqual(res.vendors.map(v => [v.averageText, v.rankSum, v.place]),
    [['85.20', 6, 1], ['82.60', 9, 2], ['74.00', 15, null]]);
  assert.strictEqual(res.winner, 0);
});

test('空格與超過 2 位小數不接受', () => {
  ['  ', '1.234', 'abc', -1].forEach(bad => {
    const cs = copy();
    cs.scores[0][0][0] = bad;
    assert.ok(Calc.validate(cs).length, String(bad));
  });
});

test('未確認事項一律阻擋', () => {
  ['discussed', 'hasDifference', 'hasInitialDifference'].forEach(key => {
    const cs = copy();
    cs[key] = '';
    assert.ok(Findings.blockers(cs, run(cs).res, 'summary').length, key);
  });
});

test('過半數未確認：擋會議紀錄、不擋總表', () => {
  const cs = copy();
  cs.majorityPassed = false;
  const res = run(cs).res;
  assert.strictEqual(Findings.blockers(cs, res, 'summary').length, 0);
  assert.strictEqual(Findings.blockers(cs, res, 'minutes').length, 1);
});

test('會議紀錄沒有範本殘留字樣', () => {
  const cs = copy();
  cs.agency = '測試機關';
  const xml = xmlOf(Minutes.build(T.minutes, cs, run(cs).res));
  const text = Docx.paragraphs(xml).map(Docx.text).join('\n');
  assert.ok(!text.includes('○'), text.split('\n').filter(l => l.includes('○')).join(' / '));
  assert.ok(!text.includes('採總評分法者'));
});

test('控制字元要擋下，特殊符號正確跳脫', () => {
  const cs = copy();
  cs.caseName = '案\u0001名 <A&B>';
  assert.ok(Calc.validate(cs).some(e => e.includes('控制字元')));
  cs.caseName = '案名 <A&B>';
  const xml = xmlOf(Summary.build(T.summary, cs, run(cs).res));
  assert.ok(xml.includes('案名 &lt;A&amp;B&gt;'));
});

const tieLines = xml => Docx.paragraphs(xml).map(Docx.text).filter(t => t.includes('同分之決定方式'));

test('總表記事的同分決定方式：沒有同分不寫、規則 3 寫人數', () => {
  let cs = copy();
  assert.deepStrictEqual(tieLines(xmlOf(Summary.build(T.summary, cs, run(cs).res))), []);
  /* 甲得序位 1、1、1、3、3，乙得 2、2、2、1、2，合計都是 9，甲獲較多第一 */
  const s = t => [t - 63, 23, 18, 13, 9];
  cs.scores = [[90, 89, 85], [90, 89, 85], [90, 89, 85], [85, 90, 89], [85, 89, 90]].map(r => r.map(s));
  cs.tieRule = 3;
  const xml = xmlOf(Summary.build(T.summary, cs, run(cs).res));
  assert.deepStrictEqual(tieLines(xml), ['5.序位第一同分之決定方式：廠商甲、乙序位合計值相同，' +
    '依招標文件比較獲評序位第一之委員數（甲：3人、乙：1人），由廠商甲列第一。']);
  /* 第 11 家起編號為數字，須與得分分開 */
  const many = copy();
  many.vendors = Array.from({ length: 11 }, (_, i) => ({ name: '虛構' + (i + 1), price: '' }));
  many.scores = many.members.map(() => many.vendors.map((v, i) => (i === 0 ? s(89) : i === 10 ? [27, 22, 18, 13, 9] : s(80))));
  many.tieRule = 2;
  assert.ok(tieLines(xmlOf(Summary.build(T.summary, many, run(many).res))).every(t => t.includes('（甲：130分、11：135分），由廠商11列第一。')));
  const at = t => Docx.paragraphs(xml).findIndex(p => Docx.text(p).includes(t));
  assert.strictEqual(at('5.序位第一'), at('核定後方生效') + 1);
});

test('序位第一同分：總表標示優勝與同分', () => {
  const cs = copy();
  cs.scores = cs.scores.map(m => [m[0], m[0], m[2]]);
  cs.tieRule = 1;
  let res = run(cs).res;
  assert.strictEqual(res.winner, null);
  cs.tieWinner = 1;
  cs.tieMethod = '抽籤';
  assert.ok(Findings.blockers(cs, run(cs).res, 'summary').some(e => e.includes('3次限制')));
  cs.drawLimitConfirmed = true;
  res = run(cs).res;
  assert.strictEqual(res.winner, 1);
  assert.deepStrictEqual(Findings.blockers(cs, res, 'minutes'), []);
  const xml = xmlOf(Summary.build(T.summary, cs, res));
  assert.ok(xml.includes('1（優勝）') && xml.includes('1（同分）'));
  assert.ok(xmlOf(Minutes.build(T.minutes, cs, res)).includes('3次限制，逕行抽籤，由乙'));
  assert.deepStrictEqual(tieLines(xml), ['5.序位第一同分之決定方式：廠商甲、乙序位合計值相同，' +
    '綜合評選次數已達政府採購法第56條規定之3次限制，逕行抽籤，由廠商乙列第一。']);
});

test('匯入型別錯誤要擋下', () => {
  [['majorityPassed', 'false'], ['discussed', 'true'], ['tieMethod', '亂填'], ['hasDifference', true]].forEach(([k, v]) => {
    const cs = copy();
    cs[k] = v;
    assert.ok(Calc.validate(cs).length, k);
  });
});

test('散會時間、固定文句、廢標確認', () => {
  let cs = copy();
  cs.startTime = '23:00';
  cs.templateConfirmed = false;
  assert.strictEqual(Findings.blockers(cs, run(cs).res, 'minutes').length, 2);
  cs = copy();
  cs.threshold = 99;
  const res = run(cs).res;
  assert.ok(res.noQualified);
  assert.ok(Findings.blockers(cs, res, 'minutes').some(e => e.includes('廢標')));
});

test('三家同分、規則 2 部分勝出：標示與經過', () => {
  const cs = copy();
  const flat = [27, 23, 18, 13, 9];          // 90 分
  const low = [26, 24, 18, 13, 9];           // 90 分，最高配分項少 1 分
  cs.scores = cs.scores.map(() => [flat, flat, low]);
  cs.tieRule = 2;
  cs.tieWinner = 0;
  cs.tieMethod = '抽籤';
  const res = run(cs).res;
  assert.deepStrictEqual(res.tie.remaining, [0, 1]);
  assert.strictEqual(res.winner, 0);
  const sum = xmlOf(Summary.build(T.summary, cs, res));
  assert.ok(sum.includes('1（優勝）') && sum.includes('1（同分）') && !sum.includes('淘汰'));
  const min = xmlOf(Minutes.build(T.minutes, cs, res));
  assert.ok(min.includes('配分最高評選項目（') && min.includes('仍相同，經抽籤'));
  assert.ok(tieLines(sum)[0].includes('配分最高評選項目（') && tieLines(sum)[0].includes('，廠商甲、乙仍相同，經抽籤，由廠商甲列第一。'));
});

test('匯入缺損、空白、重複、標價文字要擋下', () => {
  [cs => { cs.scores = null; }, cs => { cs.members[0] = null; }, cs => { cs.caseName = '   '; },
    cs => { cs.items[0].name = ''; }, cs => { cs.vendors[1].name = cs.vendors[0].name; },
    cs => { cs.vendors[0].price = '4,800,000'; }].forEach(mut => {
    const cs = copy();
    mut(cs);
    assert.ok(Calc.validate(cs).length, String(mut));
  });
});

test('工作小組、次別、年份、召集人人數', () => {
  [cs => { cs.staff = []; }, cs => { cs.meetingNo = -1; }, cs => { cs.date = '0115-12-27'; },
    cs => { cs.members[1].title = '召集人'; }].forEach(mut => {
    const cs = copy();
    mut(cs);
    assert.ok(Findings.blockers(cs, run(cs).res, 'minutes').length, String(mut));
  });
});

test('換行保留、代理主席稱謂', () => {
  const cs = copy();
  cs.hasDifference = 'yes';
  cs.differenceHandling = '第一點\n第二點';
  cs.differenceAction = '1';
  cs.members.forEach(m => { m.title = '委員'; });
  cs.members[1].title = '主席';
  const xml = xmlOf(Minutes.build(T.minutes, cs, run(cs).res));
  assert.ok(xml.includes('第一點</w:t><w:br/>'));
  assert.ok(xml.includes('李委員測二（代理主席）') && !xml.includes('李主席測二'));
});

test('規則 2 仍同分只能抽籤', () => {
  const cs = copy();
  cs.scores = cs.scores.map(m => [m[0], m[0], m[2]]);
  cs.tieRule = 2;
  cs.tieWinner = 0;
  cs.tieMethod = '再綜合評選';
  assert.ok(Findings.blockers(cs, run(cs).res, 'summary').some(e => e.includes('僅能抽籤')));
  cs.tieMethod = '抽籤';
  assert.strictEqual(Findings.blockers(cs, run(cs).res, 'summary').length, 0);
});

test('再行綜合評選：第二輪定勝負、仍同分才抽籤', () => {
  const cs = copy();
  cs.scores = cs.scores.map(m => [m[0], m[0], m[2]]);
  cs.tieRule = 1;
  cs.tieMethod = '再綜合評選';
  let res = run(cs).res;
  assert.strictEqual(res.winner, null);
  assert.ok(Findings.blockers(cs, res, 'summary').some(e => e.includes('再行綜合評選漏填分數')));

  const high = [28, 23, 18, 13, 9], low = [27, 23, 18, 13, 9];
  cs.round2 = cs.members.map(() => [low, high]);
  res = run(cs).res;
  assert.strictEqual(res.winner, 1);
  assert.strictEqual(Findings.blockers(cs, res, 'summary').filter(e => e.includes('再行綜合評選：')).length, 3);
  Object.assign(cs, { discussed2: true, hasDifference2: 'yes', differenceHandling2: '其他類型：甲廠第二輪處理', differenceAction2: '1', hasInitialDifference2: 'no' });
  res = run(cs).res;
  assert.deepStrictEqual(Findings.blockers(cs, res, 'minutes'), []);
  const sum = xmlOf(Summary.build(T.summary, cs, res));
  assert.ok(Docx.paragraphs(sum).some(p => Docx.text(p).includes('評選總表') && Docx.text(p).includes('再行綜合評選')) && sum.split('<w:pageBreakBefore/>').length === 2 && !sum.includes('w:type="page"'));
  const min = xmlOf(Minutes.build(T.minutes, cs, res));
  assert.strictEqual(sum.split('有；辦理情形：其他類型：甲廠第二輪處理。').length, 2); // 只出現在第二輪總表
  assert.ok(min.includes('有；辦理情形：其他類型：甲廠第二輪處理。') && min.includes('經再行綜合評選') && !min.includes('經抽籤'));
  assert.strictEqual(min.split('（再行綜合評選部分詳決議）：').length, 3);
  assert.strictEqual(tieLines(sum).length, 1); // 第二輪已分出勝負，第二輪總表不必寫
  assert.ok(tieLines(sum)[0].endsWith('序位合計值相同，經再行綜合評選，由廠商乙列第一。'));

  cs.round2 = cs.members.map(() => [low, low]);
  res = run(cs).res;
  assert.strictEqual(res.winner, null);
  assert.ok(Findings.blockers(cs, res, 'summary').some(e => e.includes('仍相同')));
  cs.tieWinner = 0;
  res = run(cs).res;
  assert.strictEqual(res.winner, 0);
  assert.ok(xmlOf(Minutes.build(T.minutes, cs, res)).includes('經抽籤'));
  const both = tieLines(xmlOf(Summary.build(T.summary, cs, res)));
  assert.deepStrictEqual(both, ['5.序位第一同分之決定方式：廠商甲、乙序位合計值相同，經再行綜合評選，序位合計值仍相同，經抽籤，由廠商甲列第一。',
    '5.序位第一同分之決定方式：廠商甲、乙序位合計值相同，經抽籤，由廠商甲列第一。']);
});

test('紀錄註明未達及格、中午寫法、小數位數', () => {
  const cs = copy();
  cs.endTime = '16:00';
  cs.startTime = '12:00';
  const xml = xmlOf(Minutes.build(T.minutes, cs, run(cs).res));
  assert.ok(xml.includes('未達80分不列名次') && xml.includes('中午12時'));
  cs.threshold = '79.999';
  assert.ok(Calc.validate(cs).some(e => e.includes('2 位小數')));
});

test('詢答事項開頭與範本段落相同時，不得互相覆蓋', () => {
  const cs = copy();
  const lines = ['經各委員詢問後，廠商答覆可配合', '□無此情形', '□有；另行說明', '□採總評分法之疑義', '□採序位法之疑義',
    '拾伍、測試', '拾陸號道路由廠商維護', '拾叁、測試'];
  const plain = Docx.paragraphs(xmlOf(Minutes.build(T.minutes, cs, run(cs).res))).map(Docx.text);
  const old = cs.qa.split('\n');
  cs.qa = lines.join('\n');
  const text = Docx.paragraphs(xmlOf(Minutes.build(T.minutes, cs, run(cs).res))).map(Docx.text);
  const at = plain.indexOf(old[0]);
  assert.ok(at > 0);
  plain.splice(at, old.length, ...lines); // 只有詢答內容不同，其餘段落須完全相同
  assert.deepStrictEqual(text, plain);
});

test('案名含「第2次」不被會議次別改寫', () => {
  const cs = copy();
  cs.caseName = '測試工程（第2次招標）';
  cs.meetingNo = 3;
  const title = Docx.text(Docx.paragraphs(xmlOf(Minutes.build(T.minutes, cs, run(cs).res)))[0]);
  assert.ok(title.includes('「測試工程（第2次招標）」') && title.includes('委員會第3次會議'), title);
});

test('總表其他記事過長時可跨頁，一般長度維持不跨頁', () => {
  const noteRow = handling => {
    const cs = copy();
    cs.hasDifference = 'yes';
    cs.differenceHandling = handling;
    cs.differenceAction = '1';
    const xml = xmlOf(Summary.build(T.summary, cs, run(cs).res));
    return xml.match(/<w:tr[ >][\s\S]*?<\/w:tr>/g).find(r => r.includes('其他記事'));
  };
  assert.ok(noteRow('維持原結果').includes('<w:cantSplit/>'));
  assert.ok(!noteRow('說'.repeat(1500)).includes('<w:cantSplit/>'));
  assert.ok(!noteRow('一點\n'.repeat(40) + '完').includes('<w:cantSplit/>'));
});

/* totals[委員][廠商]；單一評選項目，方便直接用總分出題 */
const byTotals = (totals, th) => {
  const cs = copy(), n = totals[0].length;
  cs.threshold = th;
  cs.items = [{ name: '整體表現', max: 100 }];
  cs.members = totals.map((t, i) => Object.assign({}, base.members[i % 5], { name: '測' + i, title: i ? '委員' : '召集人', type: i % 2 ? '內派' : '外聘' }));
  cs.vendors = Array.from({ length: n }, (x, i) => ({ name: '甲乙丙丁戊'[i] + '廠', price: 1 }));
  cs.scores = totals.map(t => t.map(x => [x]));
  return cs;
};
const signs = cs => { assert.deepStrictEqual(Calc.validate(cs), []); return Calc.compute(cs).differences; };

test('明顯差異情徵：手冊表十一、十二、十三', () => {
  assert.deepStrictEqual(signs(byTotals([[88, 86, 84, 83, 80], [85, 86, 83, 81, 82], [87, 86, 85, 84, 83],
    [86, 87, 85, 83, 82], [85, 84, 83, 82, 81], [75, 86, 85, 83, 80]], 70)),
  ['第1類型（同一廠商有委員評定序位最優，亦有委員評定序位最差）：甲廠，序位最優為委員編號1（88分）、3（87分）、5（85分），序位最差為委員編號6（75分）']);
  const t12 = signs(byTotals([[75, 81, 80], [72, 82, 80], [74, 67, 80], [79, 80, 82], [80, 81, 82], [79, 83, 81]], 70));
  assert.deepStrictEqual(t12.filter(x => x.startsWith('第2類型')),
    ['第2類型（同一廠商有委員評定為及格分數以上，亦有委員評定為不及格分數，及格分數70分）：乙廠，及格為委員編號1（81分）、2（82分）、4（80分）、5（81分）、6（83分），不及格為委員編號3（67分）']);
  const cs = byTotals([[80], [80], [80], [80], [80]], 70);
  cs.items = [{ name: '創意', max: 10 }, { name: '其他', max: 90 }];
  cs.scores = [5, 8, 7, 6, 0].map(x => [[x, 80]]);
  assert.deepStrictEqual(signs(cs), ['第3類型（同一廠商之同一評選項目有委員評定為高分，亦有委員評定為0分）：甲廠「創意」（配分10分），最高8分，最低0分']);
  cs.scores = [3, 2, 1, 2, 0].map(x => [[x, 80]]); // 高低是委員間相互比較，不看配分比例
  assert.ok(signs(cs).length === 1 && signs(cs)[0].includes('最高3分，最低0分'));
  cs.scores = [0, 0, 0, 0, 0].map(x => [[x, 80]]);
  assert.deepStrictEqual(signs(cs), []);
});

test('明顯差異情徵：三家與四家廠商（虛構分數）', () => {
  const a = signs(byTotals([[84, 90, 86], [78, 86, 81], [63, 88, 85], [83, 91, 84], [79, 88, 84]], 70));
  assert.strictEqual(a.length, 1);
  assert.ok(a[0].startsWith('第2類型') && a[0].includes('不及格為委員編號3（63分）'));
  const b = byTotals([[84, 82, 76, 80], [1, 1, 1, 1], [90, 86, 75, 88], [1, 1, 1, 1], [83, 84, 91, 82], [86, 83, 79, 81], [88, 84, 82, 81]], 70);
  b.members[1].present = b.members[3].present = false;
  const out = signs(b);
  assert.strictEqual(out.length, 1);
  assert.ok(out[0].includes('丙廠，序位最優為委員編號5（91分），序位最差為委員編號1（76分）、3（75分）、6（79分）'), out[0]);
});

test('有情徵一定寫入總表與紀錄，選「無」也要有討論情形', () => {
  const cs = byTotals([[84, 90, 86], [78, 86, 81], [63, 88, 85], [83, 91, 84], [79, 88, 84]], 70);
  const miss = () => Findings.blockers(cs, run(cs).res, 'minutes');
  assert.ok(miss().length === 1 && miss()[0].includes('討論情形'), miss().join());
  cs.differenceHandling = '委員3說明評分理由，對名次無影響';
  assert.deepStrictEqual(miss(), []);
  const both = () => [Summary.build(T.summary, cs, run(cs).res), Minutes.build(T.minutes, cs, run(cs).res)]
    .map(b => Docx.paragraphs(xmlOf(b)).map(Docx.text).join('\n'));
  both().forEach(t => assert.ok(t.includes('第2類型') && t.includes('委員編號3（63分）') && t.includes('對名次無影響') &&
    t.includes('認定無明顯差異情形') && t.includes('第6條第3項第1款')));
  assert.ok(both()[1].includes('■無；') && both()[1].split('■無').length === 3);
  cs.hasDifference = 'yes';
  assert.ok(miss().length === 1 && miss()[0].includes('處置方式'));
  cs.differenceAction = '1';
  assert.deepStrictEqual(miss(), []);
  both().forEach(t => assert.ok(t.includes('第2類型') && t.includes('決議維持原評選結果') && !t.includes('認定無明顯差異情形')));
  ['0', '3', '2', '4'].forEach(a => { cs.differenceAction = a; assert.ok(miss().length, a); }); // 仍有情徵或本工具不能重計
});

test('沒有情徵而選「有」：須寫明類型；複評後可輸出', () => {
  const cs = copy();
  assert.deepStrictEqual(signs(byTotals([[90, 80], [90, 80], [90, 80], [90, 80], [90, 80]], 70)), []);
  Object.assign(cs, byTotals([[90, 80], [90, 80], [90, 80], [90, 80], [90, 80]], 70), { hasDifference: 'yes', differenceAction: '0', differenceHandling: '委員3已複評' });
  const miss = () => Findings.blockers(cs, run(cs).res, 'minutes');
  assert.ok(miss().length === 1 && miss()[0].includes('類型'));
  cs.differenceHandling = '原評選結果甲廠有第2類型差異（委員編號3評61分），委員3已複評';
  assert.deepStrictEqual(miss(), []);
  assert.ok(xmlOf(Minutes.build(T.minutes, cs, run(cs).res)).includes('決議辦理複評，本次所列為複評後之評選結果'));
});

test('討論情形的文字：不重複決議、已填的不漏、類型須寫明第幾', () => {
  const rows = [[84, 90, 86], [78, 86, 81], [63, 88, 85], [83, 91, 84], [79, 88, 84]];
  const cs = byTotals(rows, 70);
  const text = () => [Summary.build(T.summary, cs, run(cs).res), Minutes.build(T.minutes, cs, run(cs).res)]
    .map(b => Docx.paragraphs(xmlOf(b)).map(Docx.text).join('\n'));
  const times = (t, w) => t.split(w).length - 1;
  Object.assign(cs, { hasDifference: 'yes', differenceAction: '1', differenceHandling: '經討論後決議維持原評選結果' });
  text().forEach(t => assert.ok(times(t, '維持原評選結果') === 1 && times(t, '第6條第3項第1款') === 1, t));
  cs.differenceHandling = '依採購評選委員會審議規則第6條第3項第1款規定決議維持原評選結果';
  text().forEach(t => assert.ok(times(t, '維持原評選結果') === 1 && times(t, '第6條第3項第1款') === 1, t));
  ['建議不要維持原評選結果，應另議', '建議維持原評選結果', '沒有決議維持原評選結果', '尚待決議維持原評選結果', '經討論後維持原評選結果', '委員3不同意維持原評選結果', '有委員提議維持原評選結果，經討論後另行表決'].forEach(s => {
    cs.differenceHandling = s; // 不是決議文字，決議仍須完整寫入
    text().forEach(t => assert.ok(t.includes(s + '。依採購評選委員會審議規則第6條第3項第1款規定，決議維持原評選結果。'), t));
  });
  cs.differenceHandling = '依採購評選委員會審議規則第6條第3項第1款規定決議維持原評選結果';
  ['經說明後決議維持原評選結果', '經討論認定無明顯差異並決議維持原評選結果'].forEach(s => {
  cs.differenceHandling = s;
  text().forEach(t => assert.strictEqual(t.split('決議維持原評選結果').length, 2, t));
  });
  cs.differenceHandling = '依採購評選委員會審議規則第6條第3項第1款規定決議維持原評選結果';
  cs.hasDifference = 'no';
  text().forEach(t => assert.ok(t.includes("經委員會討論認定無明顯差異情形：依採購評選委員會審議規則第6條第3項第1款規定決議維持原評選結果。"), t));
  cs.threshold = 60; // 61 分及格，沒有情徵，但已填的文字仍要寫入
  assert.deepStrictEqual(Calc.compute(cs).differences, []);
  text().forEach(t => assert.ok(t.includes('無；辦理情形：依採購評選委員會審議規則第6條第3項第1款規定決議維持原評選結果。'), t));
  Object.assign(cs, { hasDifference: 'yes', differenceHandling: '類型' });
  assert.ok(Findings.blockers(cs, run(cs).res, 'minutes').some(e => e.includes('第幾類型')));
  ['第2類型', '第2類型，甲委員說明評分理由', '第2類型，委員乙已說明', '第2類型，甲方代表說明評分理由', '第2類型，廠商甲方代表說明', '其他類型，廠商甲等規格認定不一'].forEach(s => { // 沒寫廠商
    cs.differenceHandling = s;
    assert.ok(Findings.blockers(cs, run(cs).res, 'minutes').some(e => e.includes('第幾類型')), s);
  });
  cs.differenceHandling = '第2類型：甲廠，委員編號3評61分';
  assert.deepStrictEqual(Findings.blockers(cs, run(cs).res, 'minutes'), []);
  assert.ok(!text()[1].includes('辦理情形：辦理情形'));
});

test('全部給同分不算最優、認定無不重複、案名以案結尾', () => {
  assert.deepStrictEqual(signs(byTotals([[80, 80, 80], [75, 90, 85], [76, 90, 85], [75, 90, 85], [75, 90, 85]], 70)), []);
  assert.strictEqual(signs(byTotals([[90, 80, 80], [75, 90, 85], [76, 90, 85], [75, 90, 85], [75, 90, 85]], 70)).length, 2);
  const cs = byTotals([[84, 90, 86], [78, 86, 81], [63, 88, 85], [83, 91, 84], [79, 88, 84]], 70);
  Object.assign(cs, { caseName: '虛構委託監造案', differenceHandling: '經逐一討論，認定無明顯差異情形' });
  const ps = Docx.paragraphs(xmlOf(Minutes.build(T.minutes, cs, run(cs).res))).map(Docx.text);
  assert.ok(ps[0].startsWith('「虛構委託監造案」採購評選委員會第'), ps[0]);
  assert.strictEqual(ps.join('').split('認定無明顯差異').length, 2);
  cs.differenceHandling = '委員3說明後，有委員不認定無明顯差異，經表決';
  assert.ok(xmlOf(Minutes.build(T.minutes, cs, run(cs).res)).includes('經表決。認定無明顯差異情形，依採購'));
  cs.differenceHandling = '僅係寬嚴不同，決議維持原評選結果'; // 認定須在決議之前
  assert.ok(xmlOf(Minutes.build(T.minutes, cs, run(cs).res)).includes(
    '經委員會討論認定無明顯差異情形：僅係寬嚴不同，決議維持原評選結果。依採購評選委員會審議規則第6條第3項第1款規定辦理。'));
  Object.assign(cs, { hasDifference: 'yes', differenceAction: '1' });
  assert.ok(!xmlOf(Minutes.build(T.minutes, cs, run(cs).res)).includes('辦理情形：評選結果有下列情形'));
});

test('紀錄：非召集人主持寫主席致詞、第二輪標明、空白人員與標點', () => {
  const cs = byTotals([[90, 80, 70], [90, 80, 70], [90, 80, 70], [90, 80, 70], [90, 80, 70]], 70);
  const ps = () => Docx.paragraphs(xmlOf(Minutes.build(T.minutes, cs, run(cs).res))).map(Docx.text);
  cs.members.forEach((m, i) => { m.title = i ? '委員' : '召集人'; });
  Object.assign(cs, { staff: ['甲員', '', '乙員'], hasDissent: 'yes', dissent: '建議縮短工期；' });
  assert.ok(ps().some(t => t === '拾、召集人致詞：（略）'));
  assert.ok(ps().some(t => t.includes('甲員、乙員（')) && ps().some(t => t.endsWith('有；建議縮短工期。')));
  assert.ok(!ps().some(t => t.includes('再行綜合評選部分詳決議')));
  cs.members[0].title = '主席';
  assert.ok(ps().some(t => t === '拾、主席致詞：（略）') && !ps().some(t => t.includes('召集人致詞')));
});

test('總表版面：放得下照範本、放不下縮列高、仍放不下才分頁並補表頭', () => {
  const rows = n => Array.from({ length: n }, () => [90, 80, 75, 72]);
  const xml = (n, o) => { const cs = Object.assign(byTotals(rows(n), 70), { differenceHandling: '' }, o); return xmlOf(Summary.build(T.summary, cs, run(cs).res)); };
  const pages = x => x.split('<w:pageBreakBefore/>').length, small = x => x.includes('w:val="430"');
  const five = xml(5), seven = xml(7), long = xml(7, { hasDifference: 'yes', differenceAction: '1', differenceHandling: '說明'.repeat(250) });
  assert.ok(pages(five) === 2 && !small(five)); // 4 家廠商共 2 張
  assert.ok(pages(seven) === 2 && small(seven) && seven.includes('職業'));
  assert.strictEqual(pages(long), 4);
  const huge = xml(7, { hasDifference: 'yes', differenceAction: '1', differenceHandling: '說明'.repeat(1000) });
  assert.ok(!huge.slice(huge.indexOf('（續前頁）'), huge.indexOf('其他記事')).includes('<w:keepNext/>')); // 次頁不可只剩表頭
  assert.ok(long.includes('（續前頁）廠商編號：甲、乙、丙') && long.includes('（續前頁）廠商編號：丁'));
  const date = name => Docx.paragraphs(xml(5, { caseName: name })).filter(p => Docx.text(p).startsWith('採購案：'))[0].includes('<w:br/>');
  assert.ok(!date('短案名工程') && date('一一五年度辦公廳舍整修工程（虛構測試案）'));
});

test('紀錄：案名以「案）」結尾不補案字、須知一段寫完、不重複「經委員會」', () => {
  const cs = byTotals([[82, 90, 84], [79, 90, 84], [84, 90, 85], [83, 90, 82], [85, 90, 84]], 80);
  Object.assign(cs, { caseName: '虛構工程（測試案）', hasDifference: 'yes', differenceAction: '1', differenceHandling: '經委員會逐一檢視，尚無不公' });
  const text = () => Docx.paragraphs(xmlOf(Minutes.build(T.minutes, cs, run(cs).res))).map(Docx.text);
  assert.ok(text()[0].startsWith('「虛構工程（測試案）」採購評選委員會第'));
  assert.ok(text().includes('評選委員確認知悉「採購評選委員會委員須知」內容，且無應辭職或予以解聘之情形。') && !text().some(t => t.startsWith('或予以')));
  assert.ok(text().join('').includes('經委員會逐一檢視') && !text().join('').includes('經委員會討論：'));
  cs.differenceHandling = '委員說明理由';
  assert.ok(text().join('').includes('經委員會討論：委員說明理由'));
});

test('決議文字不重複；語意不明確時仍補完整決議', () => {
  const cs = byTotals([[82, 90, 84], [79, 90, 84], [84, 90, 85], [83, 90, 82], [85, 90, 84]], 80);
  const text = (note, diff) => { Object.assign(cs, { hasDifference: diff, differenceAction: diff === 'yes' ? '1' : '', differenceHandling: note });
    return Findings.notes(cs, run(cs).res).differenceText; };
  const times = t => t.split('維持原評選結果').length - 1;
  ['決議認定為有明顯差異但維持原評選結果', '經委員說明，決議認定有明顯差異情形，惟仍維持原評選結果', '決議仍維持原評選結果'].forEach(n => {
    const t = text(n, 'yes'); assert.ok(times(t) === 1 && t.includes('第6條第3項第1款'), t); });
  const none = text('經討論，決議認定無明顯差異，維持原評選結果', 'no');
  assert.ok(times(none) === 1 && none.split('無明顯差異').length === 2, none);
  ['未決議認定為有明顯差異但維持原評選結果', '有委員建議決議維持原評選結果', '決議不維持原評選結果', '決議認定無明顯差異但維持原評選結果'].forEach(n =>
    assert.ok(text(n, 'yes').endsWith('規定，決議維持原評選結果。'), text(n, 'yes')));
});

test('複評：保留第一次結果，兩份文件寫明兩次經過', () => {
  const cs = byTotals([[82, 90, 84], [82, 90, 84], [61, 90, 85], [83, 90, 82], [85, 90, 84]], 70);
  Object.assign(cs, { hasDifference: 'yes', differenceAction: '0', differenceHandling: '委員3說明評分理由', discussed: true, hasInitialDifference: 'no', first: null });
  assert.deepStrictEqual(Findings.reviewBlockers(cs, run(cs).res), []);
  assert.ok(Findings.blockers(cs, run(cs).res, 'summary').some(e => e.includes('開始複評'))); // 還沒複評不能輸出
  const none = Object.assign(byTotals([[90, 80], [90, 80], [90, 80], [90, 80], [90, 80]], 70), { hasDifference: 'yes', differenceAction: '0',
    differenceHandling: '其他類型：甲廠', discussed: true, hasInitialDifference: 'no', first: null });
  assert.ok(Findings.blockers(none, run(none).res, 'summary').some(e => e.includes('開始複評'))); // 沒有情徵也要真的複評
  delete none.first; // 舊版案件檔已改成複評後分數
  assert.deepStrictEqual(Findings.blockers(none, run(none).res, 'summary'), []);
  const first = JSON.parse(JSON.stringify(cs));
  Object.assign(cs, { first: first, reviewers: [2], hasDifference: 'no', differenceAction: '', differenceHandling: '' });
  cs.scores[2] = [[75], [90], [85]];
  const out = b => Docx.paragraphs(xmlOf(b)).map(Docx.text).join('\n');
  assert.deepStrictEqual(run(cs).errors, []);
  assert.deepStrictEqual(Findings.blockers(cs, run(cs).res, 'summary'), []);
  const sum = out(Summary.build(T.summary, cs, run(cs).res)), min = out(Minutes.build(T.minutes, cs, run(cs).res));
  [sum, min].forEach(t => {
    assert.ok(t.includes('第一次評選結果有下列情形') && t.includes('委員編號3（61分）') && t.includes('委員3說明評分理由'), t);
    assert.ok(t.includes('第6條第2項規定，決議由委員編號3辦理複評。') && t.includes('複評後不同委員評選結果有無明顯差異情形：無。'), t);
  });
  assert.ok(sum.includes('適用於序位法，複評後') && min.includes('■有；依採購'));
  assert.ok(min.includes('第一次評選：甲廠總評分為393') && min.includes('複評後：甲廠總評分為407'));
  const f = Findings.firstCase(cs), old = out(Summary.build(T.summary, f, Calc.compute(f)));
  assert.ok(old.includes('適用於序位法，複評前') && old.includes('393／78.60') && !old.includes('407'));
  /* 複評後仍有差異：寫第二次情形與最後決議，不可再選複評 */
  cs.scores[2] = [[65], [90], [85]];
  Object.assign(cs, { hasDifference: 'yes', differenceAction: '1', differenceHandling: '維持其專業判斷' });
  const text = Findings.notes(cs, run(cs).res).difference;
  assert.ok(text.includes('（61分）') && text.includes('（65分）') && text.includes('第6條第3項第1款'), text);
  cs.differenceAction = '0';
  assert.ok(Findings.blockers(cs, run(cs).res, 'summary').some(e => e.includes('已辦過複評')));
  /* 檔案被改過就擋下 */
  cs.scores[0] = [[99], [90], [84]];
  assert.ok(run(cs).errors.some(e => e.includes('未參加複評')));
  cs.scores[0] = first.scores[0];
  cs.first = Object.assign({}, first, { vendors: first.vendors.slice(1) });
  assert.ok(Calc.checkShape(cs).length);
  assert.ok(Calc.checkShape(Object.assign({}, cs, { first: first, reviewers: [9] })).length);
});

test('會議紀錄版面：紀錄人員不折行、標題與內容同頁', () => {
  const cs = byTotals([[90, 80], [90, 80], [90, 80], [90, 80], [90, 80]], 70), r = run(cs).res;
  const ps = o => Docx.paragraphs(xmlOf(Minutes.build(T.minutes, Object.assign({}, cs, o), r)));
  const line = o => ps(o).find(p => Docx.text(p).startsWith('參、'));
  assert.ok(line({ recorder: '王小明' }).includes('w:pos="7190"')); // 一般姓名照範本
  assert.ok(line({ recorder: '測試紀錄員' }).includes('w:pos="6830"'));
  const own = ps({ recorder: '甲'.repeat(20) });
  const at = own.findIndex(p => Docx.text(p).startsWith('參、'));
  assert.ok(!Docx.text(own[at]).includes('紀錄') && Docx.text(own[at + 1]) === '　　紀錄：' + '甲'.repeat(20));
  const keep = ps({}).filter(p => p.includes('<w:keepNext/><w:keepLines/>')).map(Docx.text);
  ['拾壹', '拾貳', '拾叁', '拾肆', '不同委員之評選結果', '評選委員會或個別委員', '決議：'].forEach(t => assert.ok(keep.some(k => k.startsWith(t)), t));
});

console.log('共 ' + count + ' 項全部通過');
