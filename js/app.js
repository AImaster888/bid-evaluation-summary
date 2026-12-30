/* 畫面模組：四步驟輸入、即時計算、預覽與輸出 */
(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g,
    c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  const blankMember = () => ({ name: '', type: '外聘', job: '', title: '委員', present: true });
  const blankCase = () => ({
    agency: '', caseName: '', meetingNo: 2, date: '', startTime: '14:00', endTime: '', place: '',
    recorder: '', staff: [], threshold: 70, tieRule: 1, tieWinner: '',
    members: [1, 2, 3, 4, 5].map(blankMember),
    vendors: [1, 2, 3].map(() => ({ name: '', price: '' })),
    items: [1, 2, 3, 4, 5].map(() => ({ name: '', max: '' })),
    scores: [], qa: '', discussed: false, hasDifference: '', differenceHandling: '', differenceAction: '',
    hasInitialDifference: '', initialDifference: '', hasDissent: '', dissent: '', tieMethod: '', majorityPassed: false,
    templateConfirmed: false, noAwardConfirmed: false, round2: [],
    drawLimitConfirmed: false, discussed2: false, hasDifference2: '', differenceHandling2: '', differenceAction2: '', hasInitialDifference2: '', initialDifference2: '',
    first: null, reviewers: [] // 辦理複評時封存的第一次評選，以及參加複評的委員
  });
  let cs = blankCase();
  let step = 1, member = 0, kind = 'summary'; // 目前步驟、登打中的委員、預覽中的文件
  let dirty = false; // 有未匯出的變更
  let round2Stale = false; // 第一輪改過後，既有第二輪分數須重新確認

  /* ---------- 欄位產生 ---------- */
  const input = (path, value, type, extra) =>
    '<input type="' + (type || 'text') + '" data-p="' + path + '" value="' + esc(value) + '" ' + (extra || '') + '>';
  const select = (path, value, options) => '<select data-p="' + path + '">' + options.map(o =>
    '<option value="' + o[0] + '"' + (String(value) === String(o[0]) ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>';
  /* 分數格：後面接一行小字顯示問題 */
  const scoreInput = (path, value) => input(path, value, 'number', 'class="num" step="any" data-score') + '<small class="why"></small>';
  const field = (label, html) => '<label>' + label + html + '</label>';
  const label = (path, value) => '<span data-label="' + path + '">' + esc(value) + '</span>'; // 隨輸入欄同步的文字
  const check = (path, value, text) => '<label class="check"><input type="checkbox" data-p="' + path + '"' + (value ? ' checked' : '') + '> ' + text + '</label>';
  const area = (path, value) => '<textarea rows="3" data-p="' + path + '">' + esc(value) + '</textarea>';
  const listButtons = key => '<div class="bar"><button class="minor" data-add="' + key + '">增加一列</button></div>';
  const removeCell = (key, i) => '<td class="act"><button class="minor" data-remove="' + key + ':' + i + '">刪除</button></td>';

  const yesNo = [['', '請選擇'], ['no', '無'], ['yes', '有']];
  const actions = [['', '請選擇'], ['1', '維持原評選結果（第3項第1款）'], ['0', '已辦理複評，分數為複評後結果（第2項）'],
    ['3', '廢棄原結果重行提出，分數為重行提出結果（第3項第3款）'], ['2', '除去個別委員評選結果重計（第3項第2款；本工具不支援）'],
    ['4', '無法評定最有利標（第3項第4款；本工具不支援）']];
  /* 明顯差異的欄位；第二輪的欄位名稱加 2 */
  const differenceFields = (s, prefix) => '<div id="signs' + s + '"></div>' +
    field(prefix + '不同委員評選結果有無明顯差異（由委員會討論後認定；辦過複評者選「有」）', select('hasDifference' + s, cs['hasDifference' + s], yesNo)) +
    field(prefix + '委員會討論情形（有情徵或選「有」時必填；沒有列出情徵者，須寫明第幾類型、廠商及情形）', area('differenceHandling' + s, cs['differenceHandling' + s])) +
    field(prefix + '明顯差異的處置方式（審議規則第6條，選「有」時必填）', select('differenceAction' + s, cs['differenceAction' + s], s ? actions : cs.first ? actions.filter(a => a[0] !== '0' && a[0] !== '3') :
      actions.map(a => (a[0] === '0' && cs.first === null ? ['0', '辦理複評（第2項）'] : a)))) +
    (s ? '' : '<div id="review"></div>');

  function renderForm() {
    let h = (cs.first ? '<div class="warn">已辦理複評，委員姓名與出席、廠商名稱、評選項目、及格分數及同分規則已鎖定，與第一次評選一致。</div>' : '') + '<h2>案件與會議</h2><div class="grid">' +
      field('機關名稱', input('agency', cs.agency)) +
      field('採購案名', input('caseName', cs.caseName)) +
      field('第幾次會議', input('meetingNo', cs.meetingNo, 'number')) +
      field('會議日期', input('date', cs.date, 'date')) +
      field('開會時間', input('startTime', cs.startTime, 'time')) +
      field('散會時間', input('endTime', cs.endTime, 'time')) +
      field('會議地點', input('place', cs.place)) +
      field('紀錄人員', input('recorder', cs.recorder)) +
      field('列席工作小組（以頓號分隔）', input('staff', (cs.staff || []).join('、'))) +
      field('及格分數（平均總評分）', input('threshold', cs.threshold, 'number')) +
      field('序位第一同分時', select('tieRule', cs.tieRule, [[1, '再綜合評選一次，仍同分抽籤'],
        [2, '比配分最高項目得分合計'], [3, '比獲評序位第一的委員數']])) +
      '</div>';

    h += '<h2>評選委員</h2><table><tr><th>編號</th><th>姓名</th><th>外聘／內派</th><th>職業</th><th>職務</th><th>出席</th><th></th></tr>' +
      cs.members.map((m, i) => '<tr><td>' + (i + 1) + '</td><td>' + input('members.' + i + '.name', m.name) + '</td><td>' +
        select('members.' + i + '.type', m.type, [['外聘', '外聘（專家學者）'], ['內派', '內派']]) + '</td><td>' +
        input('members.' + i + '.job', m.job) + '</td><td>' +
        select('members.' + i + '.title', m.title, [['召集人', '召集人'], ['副召集人', '副召集人'], ['主席', '代理主席'], ['委員', '委員']]) +
        '</td><td><input type="checkbox" data-p="members.' + i + '.present"' + (m.present ? ' checked' : '') + '></td>' + removeCell('members', i) + '</tr>').join('') +
      '</table>' + listButtons('members');

    h += '<h2>廠商</h2><table><tr><th>廠商名稱</th><th>標價（元）</th><th></th></tr>' +
      cs.vendors.map((v, i) => '<tr><td>' + input('vendors.' + i + '.name', v.name) + '</td><td>' +
        input('vendors.' + i + '.price', v.price, 'number') + '</td>' + removeCell('vendors', i) + '</tr>').join('') +
      '</table>' + listButtons('vendors');

    h += '<h2>評選項目（配分合計 100）</h2><table><tr><th>項目名稱</th><th>配分</th><th></th></tr>' +
      cs.items.map((it, i) => '<tr><td>' + input('items.' + i + '.name', it.name) + '</td><td>' +
        input('items.' + i + '.max', it.max, 'number', 'class="num" step="any"') + '</td>' + removeCell('items', i) + '</tr>').join('') +
      '</table>' + listButtons('items');

    $('#part1').innerHTML = h;

    h = firstPanel() + '<h2>' + (cs.first ? '複評評分' : '各委員評分') + '（依簽名的評分表登打）</h2><div class="bar tabs">' + cs.members.map((m, mi) =>
      '<button data-member-tab="' + mi + '">' + (mi + 1) + ' ' + label('members.' + mi + '.name', m.name) + '<span></span></button>').join('') + '</div>' + cs.members.map((m, mi) =>
      '<table data-member="' + mi + '"' + (m.present ? '' : ' hidden') + '><tr><th>委員 ' + (mi + 1) + '　' + label('members.' + mi + '.name', m.name) + '</th>' +
      cs.vendors.map((v, vi) => '<th>' + label('vendors.' + vi + '.name', v.name) + '</th>').join('') + '</tr>' +
      cs.items.map((it, ii) => '<tr><td>' + label('items.' + ii + '.name', it.name) + '（' + label('items.' + ii + '.max', it.max) + '）</td>' +
        cs.vendors.map((v, vi) => '<td>' + scoreInput('scores.' + mi + '.' + vi + '.' + ii,
          ((cs.scores[mi] || [])[vi] || [])[ii]) + '</td>').join('') + '</tr>').join('') +
      '<tr class="sum"><td>總分（序位）</td>' + cs.vendors.map((v, vi) => '<td data-sum="' + mi + '.' + vi + '"></td>').join('') + '</tr>' +
      '</table>').join('') + '<div class="bar"><button id="keep-first" class="minor">這位委員未填的格子沿用第一次分數</button><button id="next-member">下一位委員</button></div>';
    $('#part2').innerHTML = h;
    $('#part2tie').innerHTML = '<div id="tiebox"></div><div id="round2box"></div><div id="drawbox"></div>';

    h = '<h2>會議紀錄內容</h2>' +
      field('廠商詢答事項', area('qa', cs.qa)) +
      check('discussed', cs.discussed, '委員已就各評選項目、廠商資料及初審意見逐項討論後評分') +
      (cs.first ? field('第一次評選：委員會討論情形（決議複評的理由）', area('first.differenceHandling', cs.first.differenceHandling)) : '') +
      differenceFields('', cs.first ? '複評後：' : '') +
      field('評選結果與工作小組初審意見有無差異', select('hasInitialDifference', cs.hasInitialDifference, yesNo)) +
      field('與初審意見的差異及處置（選「有」時必填）', area('initialDifference', cs.initialDifference)) +
      field('委員有無不同意見', select('hasDissent', cs.hasDissent, yesNo)) +
      field('不同意見內容（選「有」時必填）', area('dissent', cs.dissent)) +
      check('majorityPassed', cs.majorityPassed, '本會議已經出席委員過半數評定序位第一廠商為最有利標') +
      check('noAwardConfirmed', cs.noAwardConfirmed, '全部廠商未達及格分數時：本案已確認最有利標從缺並廢標') +
      check('templateConfirmed', cs.templateConfirmed, '廠商資格及評選項目以外資料已審查合格，委員已確認知悉須知且無應辭職或解聘情形');
    $('#part3').innerHTML = h;
    if (cs.first) {
      document.querySelectorAll('#part1 [data-p]').forEach(e => { if (LOCKED.test(e.dataset.p)) e.disabled = true; });
      document.querySelectorAll('#part1 [data-add], #part1 [data-remove]').forEach(e => { e.disabled = true; });
      document.querySelectorAll('#part2 [data-score]').forEach(e => { e.disabled = cs.reviewers.indexOf(Number(e.dataset.p.split('.')[1])) < 0; });
    }
    renderResult();
  }

  /* ---------- 複評 ---------- */
  const LOCKED = /^(members\.\d+\.(name|type|present)|vendors\.\d+\.name|items\..*|threshold|tieRule)$/;
  const rankTable = res => '<table><tr><th>廠商</th><th>總評分</th><th>平均</th><th>序位和</th><th>是否及格</th><th>名次</th></tr>' +
    res.vendors.map(v => '<tr><td>' + esc(v.name) + '</td><td>' + v.total + '</td><td>' + v.averageText +
      '</td><td>' + v.rankSum + '</td><td>' + (v.qualified ? '及格' : '未達 ' + esc(cs.threshold) + ' 分') +
      '</td><td>' + (v.place || '－') + '</td></tr>').join('') + '</table>';

  /* 封存的第一次結果，只供查看 */
  function firstPanel() {
    if (!cs.first) return '';
    const res = Calc.compute(cs.first);
    return '<details class="first"><summary>第一次評選結果（已封存，不能修改）</summary>' + rankTable(res) +
      (res.differences.length ? '<div class="warn">' + res.differences.map(esc).join('<br>') + '</div>' : '') +
      '<div class="bar"><button id="cancel-review" class="minor">取消複評，回到第一次評選</button></div></details>' +
      '<div class="sub">由委員編號 ' + cs.reviewers.map(i => i + 1).join('、') + ' 辦理複評，格子下方列出第一次分數；其他委員沿用第一次分數，不能修改。</div>';
  }

  /* 處置方式選「辦理複評」時，選定委員並封存第一次結果 */
  function renderReview(res) {
    const on = res && cs.first === null && cs.hasDifference === 'yes' && cs.differenceAction === '0';
    fill('#review', on ? res.present.map(m => m + cs.members[m].name).join('|') : '', () =>
      '<div class="warn"><b>辦理複評</b>：勾選要重新評分的委員（有明顯差異情形者），其他委員沿用這次分數。這次的分數、序位與情徵會完整保留。' +
      res.present.map(m => '<label class="check"><input type="checkbox" data-reviewer="' + m + '"> ' + (m + 1) + ' ' + esc(cs.members[m].name) + '</label>').join('') +
      '<button id="start-review">封存這次結果，開始複評</button></div>');
  }

  /* 複評後須重新認定的欄位 */
  const DECISION = () => ({ discussed: false, hasDifference: '', differenceHandling: '', differenceAction: '', hasInitialDifference: '', initialDifference: '',
    tieMethod: '', tieWinner: '', drawLimitConfirmed: false, majorityPassed: false, noAwardConfirmed: false, round2: [], discussed2: false,
    hasDifference2: '', differenceHandling2: '', differenceAction2: '', hasInitialDifference2: '', initialDifference2: '' });
  const copyOf = x => JSON.parse(JSON.stringify(x));

  function startReview() {
    const picked = Array.from(document.querySelectorAll('[data-reviewer]:checked')).map(e => Number(e.dataset.reviewer));
    const miss = Findings.reviewBlockers(cs, Calc.compute(cs)).concat(picked.length ? [] : ['請勾選要辦理複評的委員']);
    if (miss.length) { window.alert('開始複評前，請先完成：\n' + miss.join('\n')); return; }
    if (!window.confirm('封存這次評選結果，由委員編號 ' + picked.map(i => i + 1).join('、') + ' 重新評分？')) return;
    const first = copyOf(cs);
    delete first.first;
    delete first.reviewers;
    Object.assign(cs, DECISION(), { first: first, reviewers: picked });
    picked.forEach(m => { cs.scores[m] = []; });
    reviewChanged(picked[0]);
  }
  function cancelReview() {
    if (!window.confirm('取消複評會捨棄目前登打的複評分數，回到第一次評選的內容。要保留請先匯出案件檔。\n確定取消複評？')) return;
    const f = copyOf(cs.first);
    Object.keys(DECISION()).forEach(k => { cs[k] = f[k]; });
    Object.assign(cs, { scores: f.scores, first: null, reviewers: [] });
    reviewChanged(0);
  }
  function reviewChanged(m) {
    dirty = true;
    signs = {};
    left = {};
    round2Stale = false;
    member = m;
    step = 1; // 由 go(2) 換頁，避免把空白格先標紅
    renderForm();
    left = {};
    go(2);
  }
  function keepFirst() {
    cs.vendors.forEach((v, vi) => cs.items.forEach((it, ii) => {
      const e = $('[data-p="scores.' + member + '.' + vi + '.' + ii + '"]');
      if (e.value !== '' || e.validity.badInput) return;
      e.value = cs.first.scores[member][vi][ii];
      setPath(e.dataset.p, e.value);
    }));
    dirty = true;
    resetDecision();
    renderResult();
  }

  /* ---------- 計算結果 ---------- */
  function state(kind) {
    const errors = Calc.validate(cs);
    if (errors.length) return { errors: Array.isArray(cs.members) ? errors.concat(Findings.basics(cs, kind)) : errors };
    const res = Calc.compute(cs);
    return { errors: Findings.blockers(cs, res, kind), res: res };
  }

  /* 檢查訊息對應的欄位，供點選跳回 */
  const NOTE_FIELDS = [[/尚未確認「委員已就/, 'discussed'], [/請選定委員間有無明顯差異/, 'hasDifference'], [/處置方式/, 'differenceAction'], [/委員會討論情形/, 'differenceHandling'],
    [/請選定評選結果與初審意見/, 'hasInitialDifference'], [/與初審意見有差異時/, 'initialDifference']];
  const FIELDS = [[/採購案名/, 'caseName'], [/機關名稱/, 'agency'], [/會議日期/, 'date'], [/會議次別/, 'meetingNo'], [/工作小組/, 'staff'],
    [/散會時間/, 'endTime'], [/會議地點/, 'place'], [/紀錄人員/, 'recorder'], [/^及格分數/, 'threshold'], [/各項配分合計/, 'items.0.max'],
    [/廠商名稱重複/, 'vendors.0.name'], [/委員姓名重複|委員須 5 人/, 'members.0.name'], [/專家|出席委員未達/, 'members.0.type'],
    [/只能有 1 人|沒有主持人/, 'members.0.title'], [/3次限制/, 'drawLimitConfirmed'], [/請抽籤後選定/, 'tieWinner'],
    [/同分/, 'tieMethod'], [/沒有廠商達及格分數/, 'tieMethod'], [/廠商資格審查/, 'templateConfirmed'], [/從缺並廢標/, 'noAwardConfirmed'],
    [/請選定委員有無不同意見/, 'hasDissent'], [/有不同意見時/, 'dissent'], [/過半數通過/, 'majorityPassed']];

  function pathOf(e) {
    if (e.indexOf('第一次評選：') === 0) return 'first.differenceHandling';
    const second = e.indexOf('再行綜合評選') === 0;
    if (/漏填分數|分數須為/.test(e)) {
      let best = '', path = '';
      cs.members.forEach((m, mi) => cs.vendors.forEach((v, vi) => cs.items.forEach((it, ii) => {
        const where = '：' + (m.name || '委員' + (mi + 1)) + '／' + (v.name || '廠商' + (vi + 1)) + '／' + it.name;
        if (where.length > best.length && e.indexOf(where) >= 0) { best = where; path = (second ? 'round2.' : 'scores.') + mi + '.' + vi + '.' + ii; }
      })));
      return path;
    }
    let m = /^評選項目第 (\d+) 項(未填名稱|配分)/.exec(e);
    if (m) return 'items.' + (m[1] - 1) + (m[2] === '配分' ? '.max' : '.name');
    m = /^第 (\d+) (家廠商|位委員)(標價)?/.exec(e);
    if (m) return (m[2] === '家廠商' ? 'vendors.' : 'members.') + (m[1] - 1) + (m[3] ? '.price' : '.name');
    const note = NOTE_FIELDS.find(f => f[0].test(e));
    if (note) return note[1] + (second ? '2' : '');
    return (FIELDS.find(f => f[0].test(e)) || [])[1] || '';
  }
  const stepOf = path => /^(scores|round2|tieMethod|tieWinner|draw)|2$/.test(path) ? 2
    : /^(first|discussed|has|diff|initial|dissent|majority|template|noAward)/.test(path) ? 3 : 1;

  /* 步驟列的狀態，以及尚缺項目清單（第 4 步列全部，其餘只列該步驟） */
  function renderSteps(summary, minutes) {
    const list = summary.errors.concat(minutes.errors.filter(e => summary.errors.indexOf(e) < 0))
      .map(e => { const path = pathOf(e); return { text: e, path: path, step: stepOf(path) }; });
    document.querySelectorAll('[data-go]').forEach(b => {
      const n = Number(b.dataset.go), miss = n === 4 ? list.length : list.filter(x => x.step === n).length;
      const known = n === 1 || summary.res; // 前面的資料不完整時，後面的步驟還無法判斷
      const wait = !known && (n === 3 || !miss); // 第 3 步要等分數算出，才知道全部要填的項目
      const s = b.querySelector('small');
      b.className = n === step ? 'on' : '';
      s.className = wait ? '' : miss ? 'miss' : 'done';
      s.textContent = wait ? '待前面步驟完成' : miss ? '還缺 ' + miss + ' 項' : n === 4 ? '可以輸出' : '完成';
    });
    const show = list.filter(x => step === 4 || x.step === step);
    $('#todo').innerHTML = !show.length ? '' : '<div class="bad">' + (step === 4 ? '還缺下列項目，點選可跳到該欄位：' : '這一步還缺：') +
      show.slice(0, 12).map(x => '<button data-jump="' + x.path + '" data-to="' + x.step + '">' + esc(x.text) + '</button>').join('') +
      (show.length > 12 ? '…等共 ' + show.length + ' 項' : '') + '</div>';
  }

  /* 逐格標示分數問題。空白格離開後才標紅，避免新案件整片紅字 */
  let left = {};
  function markScores() {
    document.querySelectorAll('[data-score]').forEach(e => {
      const k = e.dataset.p.split('.'), blank = e.value === '' && !e.validity.badInput;
      const why = e.validity.badInput ? '須為數字，小數最多 2 位' : Calc.scoreProblem(e.value, cs.items[k[3]].max);
      const show = why && (!blank || left[e.dataset.p] || left[k[0] + '.' + k[1]]);
      if (show) e.setAttribute('aria-invalid', 'true'); else e.removeAttribute('aria-invalid');
      const note = e.nextElementSibling;
      note.className = show ? 'why' : 'why hint';
      const old = cs.first && k[0] === 'scores' && !e.disabled ? '第一次：' + cs.first.scores[k[1]][k[2]][k[3]] : '';
      note.textContent = [show ? why : !why && Number(e.value) === 0 ? '0 分，請確認' : '', old].filter(Boolean).join('；');
    });
  }

  /* 登打中的委員、各委員總分與序位；有錯的分數不列合計，也不打勾 */
  function renderScores() {
    markScores();
    const present = Calc.presentIndexes(cs);
    if (present.indexOf(member) < 0) member = present.length ? present[0] : -1;
    cs.members.forEach((m, mi) => {
      const totals = cs.vendors.map((v, vi) => {
        const cells = cs.items.map((it, ii) => ((cs.scores[mi] || [])[vi] || [])[ii]);
        return cells.some((x, ii) => Calc.scoreProblem(x, cs.items[ii].max)) ? null : cells.reduce((a, x) => a + Math.round(x * 1000), 0);
      });
      const full = totals.every(t => t !== null);
      totals.forEach((t, vi) => {
        const e = $('[data-sum="' + mi + '.' + vi + '"]');
        if (e) e.textContent = t === null ? '' : t / 1000 + (full ? '（' + (1 + totals.filter(x => x > t).length) + '）' : '');
      });
      const table = $('[data-member="' + mi + '"]'), tab = $('[data-member-tab="' + mi + '"]');
      if (!table) return;
      table.classList.toggle('off', mi !== member);
      tab.hidden = !m.present;
      tab.className = mi === member ? 'on' : '';
      tab.lastElementChild.textContent = (full ? ' ✓' : '') + (cs.first && cs.reviewers.indexOf(mi) >= 0 ? '（複評）' : '');
    });
    $('#keep-first').hidden = !cs.first || cs.reviewers.indexOf(member) < 0;
    $('#next-member').hidden = present.indexOf(member) === present.length - 1;
  }

  const NAMES = { summary: '評選總表', minutes: '評選會議紀錄', first: '評選總表（複評前）' };
  /* 第一次評選的總表：分數已封存，只檢查會議資料與決議複評的理由 */
  function firstState() {
    const f = Findings.firstCase(cs);
    const errors = Findings.basics(cs, 'summary').concat(String(cs.first.differenceHandling).trim() ? [] : ['第一次評選：須填寫委員會決議複評的討論情形']);
    return { cs: f, errors: errors, res: Calc.compute(f) };
  }

  /* 第 4 步：預覽內容與輸出按鈕 */
  function renderPreview(summary, minutes) {
    $('[data-kind="first"]').hidden = !cs.first;
    if (kind === 'first' && !cs.first) kind = 'summary';
    const s = kind === 'first' ? firstState() : kind === 'summary' ? summary : minutes;
    $('#dl-first').hidden = kind !== 'first';
    $('#dl-first').disabled = s.errors.length > 0;
    document.querySelectorAll('[data-kind]').forEach(b => { b.className = b.dataset.kind === kind ? 'on' : ''; });
    $('#dl-summary').hidden = kind !== 'summary';
    $('#dl-minutes').hidden = kind !== 'minutes';
    $('#pdf').disabled = s.errors.length > 0;
    if (step !== 4) return;
    const view = s.errors.length ? null : Preview.render(kind === 'minutes' ? Minutes.parts(TEMPLATES.minutes, cs, s.res) : Summary.parts(TEMPLATES.summary, s.cs || cs, s.res));
    $('#sheets').innerHTML = view ? view.html : '<p>補齊下列項目後，這裡會顯示' + NAMES[kind] + '的預覽。</p>';
    pageStyle.textContent = view ? view.page : '';
  }
  const pageStyle = document.head.appendChild(document.createElement('style'));

  /* 離開登打中的委員：之後未填的格子要標紅 */
  const leave = () => { if (step === 2) left['scores.' + member] = true; };

  function go(n, path) {
    leave();
    step = Math.min(4, Math.max(1, n));
    const p = (path || '').split('.');
    if (p[0] === 'scores') member = Number(p[1]);
    renderStep();
    const e = path && $('[data-p="' + path + '"]');
    if (e) { e.scrollIntoView({ block: 'center' }); e.focus(); } else window.scrollTo(0, 0);
  }
  function renderStep() {
    document.querySelectorAll('[data-step]').forEach(s => { s.hidden = Number(s.dataset.step) !== step; });
    $('#prev').disabled = step === 1;
    $('#next').hidden = step === 4;
    renderResult();
  }

  /* 得標廠商與同分比較經過 */
  function outcome(res) {
    const tie = res.tie;
    const nameOf = i => esc(res.vendors[i].name);
    let h = '';
    if (tie && tie.values) {
      h += '<div class="warn">序位第一同分，比較' + (tie.rule === 2 ? '配分最高項目得分合計' : '獲評序位第一的委員數') + '：' +
        tie.indexes.map((v, k) => nameOf(v) + ' ' + tie.values[k]).join('、') + '</div>';
      const top = Math.max.apply(null, cs.items.map(it => Number(it.max)));
      const n = cs.items.filter(it => Number(it.max) === top).length;
      if (tie.rule === 2 && n > 1) h += '<div class="warn">配分最高的項目有 ' + n + ' 項，已合併計算，請確認招標文件寫法。</div>';
    }
    if (tie && tie.round2 && tie.round2.res) {
      h += '<table><tr><th>再行綜合評選</th><th>總評分</th><th>平均</th><th>序位和</th></tr>' +
        tie.round2.res.vendors.map(v => '<tr><td>' + esc(v.name) + '</td><td>' + v.total + '</td><td>' +
          v.averageText + '</td><td>' + v.rankSum + '</td></tr>').join('') + '</table>';
    }
    if (res.winner !== null) h += '<div class="ok">序位第一：' + nameOf(res.winner) + '</div>';
    return h;
  }

  const signsHtml = res => res.differences.length
    ? '<div class="warn">有明顯差異情徵，會寫入總表與會議紀錄，請提委員會討論：<br>' + res.differences.map(esc).join('<br>') + '' + (cs.first ? '' : '<br>如決議辦理複評，請不要直接改分數：到第 3 步填寫討論情形，處置方式選「辦理複評」，這次的分數會保留。') + '</div>'
    : '<div class="ok">系統未偵測到明顯差異情徵（仍須由委員會認定）。</div>';

  /* 情徵隨分數改變時，原先的有無認定與處置不再適用，須重新選定 */
  let signs = {};
  function checkSigns() {
    const res = Calc.validate(cs).length ? null : Calc.compute(cs);
    [['', res], ['2', res && res.tie && res.tie.round2 && res.tie.round2.res]].forEach(([s, r]) => {
      if (!r) return;
      const key = r.differences.join('|');
      if (signs[s] !== undefined && signs[s] !== key) ['hasDifference' + s, 'differenceAction' + s].forEach(k => {
        cs[k] = '';
        const e = $('[data-p="' + k + '"]');
        if (e) e.value = '';
      });
      signs[s] = key;
    });
  }

  /* 內容有變才重畫，避免打字時失去游標 */
  function fill(selector, key, html) {
    const box = $(selector);
    if (box && box.dataset.key !== key) {
      box.dataset.key = key;
      box.innerHTML = key ? html() : '';
    }
  }

  function renderTie(res) {
    const tie = res && res.tie && (!res.tie.resolved || res.tie.manual || res.tie.round2) ? res.tie : null;
    const names = list => list.map(i => [i, esc(res.vendors[i].name)]);
    fill('#tiebox', tie ? tie.rule + ':' + tie.remaining.join('|') : '', () =>
      field('序位第一同分：決定方式', select('tieMethod', cs.tieMethod, [['', '請選擇']].concat(
        tie.rule === 1 ? [['再綜合評選', '再行綜合評選']] : [], [['抽籤', '抽籤']]))));

    const second = tie && tie.rule === 1 && cs.tieMethod === '再綜合評選';
    const present = second ? res.present : [];
    const heads = second ? tie.remaining.map(i => res.vendors[i].name) : [];
    fill('#round2box', second ? JSON.stringify([tie.remaining, present, heads,
      present.map(m => cs.members[m].name), cs.items.map(it => [it.name, it.max])]) : '', () =>
      '<h2>再行綜合評選評分（只列序位第一同分廠商）</h2>' + present.map(mi =>
        '<table><tr><th>委員 ' + (mi + 1) + '　' + esc(cs.members[mi].name) + '</th>' +
        heads.map(n => '<th>' + esc(n) + '</th>').join('') + '</tr>' +
        cs.items.map((it, ii) => '<tr><td>' + esc(it.name) + '（' + esc(it.max) + '）</td>' +
          tie.remaining.map(vi => '<td>' + scoreInput('round2.' + mi + '.' + vi + '.' + ii,
            ((cs.round2[mi] || [])[vi] || [])[ii]) + '</td>').join('') + '</tr>').join('') +
        '</table>').join('') +
      check('discussed2', cs.discussed2, '再行綜合評選：委員已就各評選項目、廠商資料及初審意見逐項討論後評分') +
      differenceFields('2', '再行綜合評選：') +
      field('再行綜合評選：評選結果與工作小組初審意見有無差異', select('hasInitialDifference2', cs.hasInitialDifference2, yesNo)) +
      field('再行綜合評選：與初審意見的差異及處置（選「有」時必填）', area('initialDifference2', cs.initialDifference2)));

    /* 抽籤，或再行綜合評選後仍同分時，才需要人工選定 */
    const draw = !tie ? null : second ? tie.round2 && tie.round2.draw : (cs.tieMethod || tie.rule !== 1 ? tie.remaining : null);
    fill('#drawbox', draw ? draw.join('|') : '', () =>
      field(second ? '再行綜合評選仍同分：抽籤結果' : '序位第一同分：抽籤結果',
        select('tieWinner', cs.tieWinner, [['', '請選擇']].concat(names(draw)))) +
      (second || tie.rule !== 1 ? '' : check('drawLimitConfirmed', cs.drawLimitConfirmed,
        '綜合評選次數已達政府採購法第56條規定之3次限制，得逕行抽籤')));
  }

  function renderResult() {
    checkSigns();
    const summary = state('summary'), minutes = state('minutes'), res = summary.res;
    let h = res ? '' : '<div class="sub">基本資料與分數填妥後顯示。</div>';
    if (res) {
      h += rankTable(res);
      h += signsHtml(res);
      if (res.noQualified) h += '<div class="warn">沒有廠商達及格分數，最有利標從缺並廢標。</div>';
      h += outcome(res);
    }
    $('#result').innerHTML = h;
    $('#dl-summary').disabled = summary.errors.length > 0;
    $('#dl-minutes').disabled = minutes.errors.length > 0;

    const lock = (name, off) => { const e = $('[data-p="' + name + '"]'); if (e) e.disabled = off; };
    lock('majorityPassed', !!(res && res.noQualified));
    lock('noAwardConfirmed', !!(res && !res.noQualified));
    renderTie(res);
    const second = res && res.tie && res.tie.round2 && res.tie.round2.res;
    [['#signs', res], ['#signs2', second]].forEach(([s, r]) => { if ($(s)) $(s).innerHTML = r ? signsHtml(r) : ''; });
    renderReview(res);
    renderScores();
    renderSteps(summary, minutes);
    renderPreview(summary, minutes);
  }

  /* ---------- 事件 ---------- */
  const AFFECTS_RANK = /^(scores\.|members\.\d+\.(present|type)$|vendors\.\d+\.name$|items\.|threshold$|tieRule$)/;
  const uncheck = name => {
    cs[name] = false;
    const e = $('[data-p="' + name + '"]');
    if (e) e.checked = false;
  };
  /* 分數、出席、廠商或規則改變後，同分決定與表決確認都要重新確認 */
  function resetDecision() {
    uncheck('drawLimitConfirmed');
    round2Stale = true;
    cs.tieWinner = '';
    cs.tieMethod = '';
    uncheck('majorityPassed');
    uncheck('noAwardConfirmed');
    ['#tiebox', '#round2box', '#drawbox'].forEach(s => {
      const box = $(s);
      if (box) { box.dataset.key = ''; box.innerHTML = ''; }
    });
  }

  /* 第二輪重評時，分數與第二輪記事一併清空 */
  const clearRound2 = () => Object.assign(cs, { round2: [], discussed2: false, hasDifference2: '',
    differenceHandling2: '', differenceAction2: '', hasInitialDifference2: '', initialDifference2: '' });

  /* 第一輪改過後重選再行綜合評選：同分廠商或出席委員不同就清空，相同則由使用者決定是否保留 */
  function checkRound2() {
    const filled = [];
    cs.round2.forEach((row, m) => (row || []).forEach((cells, v) => {
      if ((cells || []).some(x => x != null && String(x).trim() !== '')) filled.push(m + '.' + v);
    }));
    if (round2Stale && filled.length) {
      const res = Calc.validate(cs).length ? null : Calc.compute(cs);
      const need = [];
      if (res && res.tie) res.present.forEach(m => res.tie.remaining.forEach(v => need.push(m + '.' + v)));
      if (filled.sort().join() !== need.sort().join()) {
        clearRound2();
        window.alert('原有的第二輪分數與目前的同分廠商或出席委員不一致，已清空，請重新登打。');
      } else if (!window.confirm('第一輪資料改過。原有的第二輪分數仍然有效嗎？\n按「確定」保留，按「取消」清空重填。')) {
        clearRound2();
      }
    }
    round2Stale = false;
  }

  function setPath(path, value) {
    const keys = path.split('.');
    let o = cs;
    keys.slice(0, -1).forEach(k => { if (o[k] == null) o[k] = []; o = o[k]; });
    o[keys[keys.length - 1]] = value;
  }

  $('#form').addEventListener('input', e => {
    const p = e.target.dataset.p;
    if (!p) return;
    let v = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
    if (p === 'staff') v = v.split(/[、,，]/).map(x => x.trim()).filter(Boolean);
    setPath(p, v);
    dirty = true;
    /* 只更新評分表上的名稱與顯示，不重畫表單，避免失去游標 */
    document.querySelectorAll('[data-label="' + p + '"]').forEach(x => { x.textContent = v; });
    if (/^members\.\d+\.present$/.test(p)) $('[data-member="' + p.split('.')[1] + '"]').hidden = !v;
    if (p === 'tieMethod' && v === '再綜合評選') checkRound2();
    if (AFFECTS_RANK.test(p)) resetDecision();
    else if (p === 'tieWinner' || p === 'tieMethod' || p.indexOf('round2.') === 0) {
      if (p !== 'tieWinner') {
        cs.tieWinner = '';
        uncheck('drawLimitConfirmed');
        fill('#drawbox', '', () => '');
      }
      uncheck('majorityPassed');
    }
    renderResult();
  });
  /* 刪除一列，分數表跟著搬移，不讓分數錯位 */
  function removeRow(key, i) {
    if (key === 'members' && cs.members[i].present) clearRound2(); // 出席委員變了，第二輪須重評
    cs[key].splice(i, 1);
    [cs.scores, cs.round2].forEach(table => {
      if (key === 'members') table.splice(i, 1);
      else table.forEach(row => {
        if (!row) return;
        if (key === 'vendors') row.splice(i, 1);
        else row.forEach(cells => { if (cells) cells.splice(i, 1); });
      });
    });
  }

  $('#form').addEventListener('click', e => {
    const tab = e.target.closest('[data-member-tab]');
    if (tab) { leave(); member = Number(tab.dataset.memberTab); renderScores(); }
    if (e.target.id === 'next-member') {
      const present = Calc.presentIndexes(cs);
      leave();
      member = present[present.indexOf(member) + 1];
      renderScores();
      const cell = $('[data-member="' + member + '"] input:not(:disabled)');
      if (cell) cell.focus();
    }
    if (e.target.id === 'start-review') startReview();
    if (e.target.id === 'cancel-review') cancelReview();
    if (e.target.id === 'keep-first') keepFirst();
    if (e.target.dataset.kind) { kind = e.target.dataset.kind; renderResult(); }
    const add = e.target.dataset.add, remove = e.target.dataset.remove;
    if (add) cs[add].push(add === 'members' ? blankMember() : add === 'vendors' ? { name: '', price: '' } : { name: '', max: '' });
    if (remove) {
      const parts = remove.split(':'), key = parts[0], i = Number(parts[1]);
      if (cs[key].length <= 1) return;
      const name = cs[key][i].name;
      if (name && !window.confirm('刪除「' + name + '」及其分數？')) return;
      removeRow(key, i);
    }
    if (add || remove) { left = {}; dirty = true; resetDecision(); renderForm(); }
  });

  /* 評分格：Enter 到下一格，Shift+Enter 回上一格；最後一格到「下一位委員」 */
  $('#form').addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing || e.target.dataset.score === undefined) return;
    e.preventDefault();
    const box = e.target.dataset.p.indexOf('scores.') === 0 ? e.target.closest('table') : $('#round2box');
    const cells = Array.from(box.querySelectorAll('[data-score]:not(:disabled)')), to = cells[cells.indexOf(e.target) + (e.shiftKey ? -1 : 1)];
    if (to) { to.focus(); to.select(); } else if (!e.shiftKey && box.matches('table') && !$('#next-member').hidden) $('#next-member').focus();
  });
  $('#form').addEventListener('focusout', e => {
    if (e.target.dataset.score === undefined) return;
    left[e.target.dataset.p] = true;
    markScores();
  });

  function download(name, data, type) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([data], { type: type }));
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  const fileName = (kind, ext) => kind + '_' + (cs.caseName || '未命名').replace(/[\\/:*?"<>|]/g, '_') + '.' + ext;
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

  $('#dl-summary').addEventListener('click', () => {
    const s = state('summary');
    if (!s.errors.length) download(fileName(cs.first ? '評選總表（複評後）' : '評選總表', 'docx'), Summary.build(TEMPLATES.summary, cs, s.res), DOCX);
  });
  $('#dl-first').addEventListener('click', () => {
    const s = firstState();
    if (!s.errors.length) download(fileName(NAMES.first, 'docx'), Summary.build(TEMPLATES.summary, s.cs, s.res), DOCX);
  });
  $('#dl-minutes').addEventListener('click', () => {
    const s = state('minutes');
    if (!s.errors.length) download(fileName('評選會議紀錄', 'docx'), Minutes.build(TEMPLATES.minutes, cs, s.res), DOCX);
  });
  /* 用瀏覽器列印預覽內容；文件標題會成為 PDF 的預設檔名 */
  $('#pdf').addEventListener('click', () => {
    const title = document.title;
    document.title = fileName(kind === 'summary' && cs.first ? '評選總表（複評後）' : NAMES[kind], 'pdf').replace(/\.pdf$/, '');
    window.addEventListener('afterprint', () => { document.title = title; }, { once: true });
    window.print();
  });
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => go(Number(b.dataset.go))));
  $('#prev').addEventListener('click', () => go(step - 1));
  $('#next').addEventListener('click', () => go(step + 1));
  $('#todo').addEventListener('click', e => { if (e.target.dataset.to) go(Number(e.target.dataset.to), e.target.dataset.jump); });
  window.addEventListener('beforeunload', e => { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  $('#save').addEventListener('click', () => {
    download(fileName('案件檔', 'json'), JSON.stringify(cs, null, 2), 'application/json');
    dirty = false;
  });
  $('#load').addEventListener('click', () => $('#file').click());
  $('#file').addEventListener('change', e => {
    const f = e.target.files[0];
    if (!f) return;
    if (dirty && !window.confirm('目前輸入的內容尚未匯出，匯入後會被取代。確定匯入？')) { e.target.value = ''; return; }
    f.text().then(t => {
      const data = JSON.parse(t);
      if (!Array.isArray(data.members) || !Array.isArray(data.vendors) || !Array.isArray(data.items)) throw new Error();
      const next = Object.assign(blankCase(), data);
      if (Calc.checkShape(next).length) throw new Error();
      if (!('first' in data) && data.differenceAction === '0') delete next.first; // 舊版案件檔：分數已是複評後結果
      cs = next;
      round2Stale = cs.tieMethod !== '再綜合評選';
      dirty = false;
      member = 0;
      signs = {};
      step = 1;
      left = {}; // 已登打過的委員，漏填的格子直接標紅
      cs.scores.forEach((row, mi) => { if (JSON.stringify(row || '').match(/\d/)) left['scores.' + mi] = true; });
      renderForm();
      go(1);
    }).catch(() => window.alert('這不是本工具的案件檔，或檔案內容不完整。'));
    e.target.value = '';
  });
  $('#blank').addEventListener('click', () => {
    if (window.confirm('清空目前輸入的內容？')) { cs = blankCase(); dirty = false; member = 0; signs = {}; left = {}; renderForm(); go(1); }
  });

  renderForm();
  renderStep();
})();
