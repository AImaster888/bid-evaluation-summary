/* 產生測試案例：3 位外聘、2 位內派，及格 80 分，3 家廠商（2 家及格、1 家 70 多分）
   委員、廠商、機關皆為虛構。 */
'use strict';
const fs = require('fs');
const path = require('path');

const items = [
  { name: '專業能力與相關履約實績', max: 30 },
  { name: '執行計畫之完整性及可行性', max: 25 },
  { name: '價格之合理性', max: 20 },
  { name: '品質管理與期程控制', max: 15 },
  { name: '簡報與詢答', max: 10 }
];
/* 每位委員給三家的總分 */
const totals = [
  [86, 83, 75],
  [88, 82, 72],
  [84, 85, 76],
  [85, 81, 74],
  [83, 82, 73]
];

/* 依配分比例拆成分項整數，尾差由配分大的項目起補 */
function split(total) {
  const out = items.map(it => Math.floor(total * it.max / 100));
  let rest = total - out.reduce((a, b) => a + b, 0);
  for (let i = 0; rest > 0; i = (i + 1) % items.length) {
    if (out[i] < items[i].max) { out[i]++; rest--; }
  }
  return out;
}

const person = (name, type, job, title) => ({ name, type, job, title, present: true });

const testCase = {
  agency: '○○機關（測試）',
  caseName: '辦公廳舍修繕委託技術服務（測試案）',
  meetingNo: 2,
  date: '2026-12-27',
  startTime: '14:00',
  endTime: '16:30',
  place: '本機關第一會議室',
  recorder: '吳測六',
  staff: ['吳測六', '周測七', '鄭測八'],
  threshold: 80,
  tieRule: 1,
  tieWinner: '',
  members: [
    person('王測一', '外聘', '大學教授', '召集人'),
    person('李測二', '外聘', '建築師', '委員'),
    person('張測三', '外聘', '土木技師', '委員'),
    person('陳測四', '內派', '機關科長', '副召集人'),
    person('林測五', '內派', '機關工程司', '委員')
  ],
  vendors: [
    { name: '甲測試股份有限公司', price: 4800000 },
    { name: '乙測試股份有限公司', price: 4750000 },
    { name: '丙測試股份有限公司', price: 4600000 }
  ],
  items,
  scores: totals.map(row => row.map(split)),
  qa: '甲測試股份有限公司：委員詢問品管人員配置，廠商答覆派駐專任品管人員一名。（測試資料）\n' +
      '乙測試股份有限公司：委員詢問期程掌控方式，廠商答覆每兩週提送進度檢討。（測試資料）\n' +
      '丙測試股份有限公司：委員詢問類似案件實績，廠商答覆近三年承辦二件。（測試資料）',
  discussed: true,
  hasDifference: 'no',
  differenceHandling: '',
  hasInitialDifference: 'no',
  initialDifference: '',
  hasDissent: 'no',
  dissent: '',
  tieMethod: '',
  majorityPassed: true,
  templateConfirmed: true,
  noAwardConfirmed: false
};

if (require.main === module) {
  const file = path.join(__dirname, 'case_3外2內.json');
  fs.writeFileSync(file, JSON.stringify(testCase, null, 2), 'utf8');
  console.log(file);
}
module.exports = testCase;
