/* 用測試案例跑一次：計算、產出兩份 Word。用法：node test/run.js [案件.json] */
'use strict';
const fs = require('fs');
const path = require('path');
const Calc = require('../js/calc.js');
const Findings = require('../js/findings.js');
const Summary = require('../js/summary.js');
const Minutes = require('../js/minutes.js');
const T = require('../js/templates.js');

const file = process.argv[2] || path.join(__dirname, 'case_3外2內.json');
const cs = JSON.parse(fs.readFileSync(file, 'utf8'));
const errors = Calc.validate(cs);
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
const res = Calc.compute(cs);
const blockers = Findings.blockers(cs, res, 'minutes');
if (blockers.length) { console.error(blockers.join('\n')); process.exit(1); }

const out = path.join(__dirname, 'output');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, '評選總表_測試案.docx'), Summary.build(T.summary, cs, res));
fs.writeFileSync(path.join(out, '評選會議紀錄_測試案.docx'), Minutes.build(T.minutes, cs, res));

console.table(res.vendors.map(v => ({
  廠商: v.name, 總評分: v.total, 平均: v.averageText, 序位和: v.rankSum,
  及格: v.qualified, 名次: v.place
})));
console.log('序位第一：', res.winner === null ? '（無）' : res.vendors[res.winner].name);
console.log('明顯差異提示：', res.differences.length ? res.differences : '無');
