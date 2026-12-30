/* 序位法計算模組（瀏覽器與 Node 共用，不含畫面與 Word 處理） */
(function (root) {
  'use strict';

  const SCALE = 1000; // 分數以千分位整數運算，避免浮點誤差

  const toInt = n => Math.round(Number(n) * SCALE);
  const isBlank = v => v === null || v === undefined || String(v).trim() === '';

  /* 出席委員的索引 */
  function presentIndexes(cs) {
    return cs.members.map((m, i) => (m.present ? i : -1)).filter(i => i >= 0);
  }

  const BAD_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/;

  /* 結構不對就不能往下檢查（畫面匯入前也用這個擋） */
  function checkShape(cs) {
    const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
    const bad = ['members', 'vendors', 'items'].filter(k => !Array.isArray(cs[k]) || !cs[k].every(isObj));
    if (!Array.isArray(cs.scores)) bad.push('scores');
    if (cs.staff !== undefined && !Array.isArray(cs.staff)) bad.push('staff');
    if (cs.round2 !== undefined && !Array.isArray(cs.round2)) bad.push('round2');
    /* 複評：first 是封存的第一次評選，委員、廠商、項目須與目前相同 */
    if (!bad.length && cs.first != null) {
      const f = cs.first, same = k => Array.isArray(f[k]) && f[k].length === cs[k].length;
      if (!isObj(f) || f.first || checkShape(f).length || !['members', 'vendors', 'items'].every(same)) bad.push('第一次評選');
      if (!Array.isArray(cs.reviewers) || !cs.reviewers.length || !cs.reviewers.every(i => cs.members[i] && cs.members[i].present)) bad.push('複評委員');
    }
    return bad.length ? ['案件檔結構不正確：' + bad.join('、')] : [];
  }

  const duplicated = names => {
    const list = names.map(n => String(n || '').trim()).filter(Boolean);
    return list.filter((n, i) => list.indexOf(n) !== i);
  };

  /* 匯入的案件檔不一定由本工具產生，型別與選項值要自己把關 */
  function checkTypes(cs, errors) {
    const oneOf = (v, list, label) => {
      if (v !== undefined && list.indexOf(v) < 0) errors.push(label + '的值不正確：' + v);
    };
    ['discussed', 'discussed2', 'majorityPassed', 'templateConfirmed', 'noAwardConfirmed', 'drawLimitConfirmed'].forEach(k => {
      if (cs[k] !== undefined && typeof cs[k] !== 'boolean') errors.push('案件檔欄位 ' + k + ' 須為 true 或 false');
    });
    ['hasDifference', 'hasInitialDifference', 'hasDissent', 'hasDifference2', 'hasInitialDifference2'].forEach(k => oneOf(cs[k], ['', 'yes', 'no'], '案件檔欄位 ' + k));
    ['differenceAction', 'differenceAction2'].forEach(k => oneOf(cs[k], ['', '0', '1', '2', '3', '4'], '案件檔欄位 ' + k));
    oneOf(cs.tieRule === undefined ? undefined : String(cs.tieRule), ['1', '2', '3'], '同分處理方式');
    oneOf(cs.tieMethod, ['', '再綜合評選', '抽籤'], '同分決定方式');
    cs.members.forEach((m, i) => {
      const who = '第 ' + (i + 1) + ' 位委員';
      if (typeof m.present !== 'boolean') errors.push(who + '的出席欄須為 true 或 false');
      oneOf(m.type, ['外聘', '內派'], who + '的外聘／內派');
      oneOf(m.title, ['召集人', '副召集人', '主席', '委員'], who + '的職務');
    });
    (function walk(v, where) {
      if (typeof v === 'string') {
        if (BAD_CHARS.test(v)) errors.push('欄位含無法寫入 Word 的控制字元：' + where);
      } else if (v && typeof v === 'object') {
        Object.keys(v).forEach(k => walk(v[k], where ? where + '.' + k : k));
      }
    })(cs, '');
  }

  /* 一格分數的問題，沒有問題傳回空字串；畫面標示與輸出檢查共用 */
  function scoreProblem(raw, max) {
    if (isBlank(raw)) return '未填';
    const s = String(raw).trim();
    if (/^-/.test(s)) return '不可為負分';
    if (!twoDecimals(s)) return '須為數字，小數最多 2 位';
    return Number(s) > Number(max) ? '超過配分 ' + max + ' 分' : '';
  }

  /* 檢查指定廠商（原始索引）的各項分數是否填妥 */
  function scoreErrors(cs, present, vendorIdx, table) {
    const errors = [];
    present.forEach(m => {
      vendorIdx.forEach(vi => {
        cs.items.forEach((it, ii) => {
          const raw = ((table[m] || [])[vi] || [])[ii];
          const where = (cs.members[m].name || '委員' + (m + 1)) + '／' + (cs.vendors[vi].name || '廠商' + (vi + 1)) + '／' + it.name;
          if (isBlank(raw)) errors.push('漏填分數：' + where);
          else if (scoreProblem(raw, it.max)) {
            errors.push('分數須為 0～' + it.max + ' 的數字（小數最多 2 位）：' + where);
          }
        });
      });
    });
    return errors;
  }

  const twoDecimals = v => /^\d+(\.\d{1,2})?$/.test(String(v).trim());

  /* 輸入檢查與出席人數門檻（採購評選委員會審議規則第9條、組織準則第4條） */
  function validate(cs) {
    const errors = checkShape(cs);
    if (errors.length) return errors;
    const th = Number(cs.threshold);
    checkTypes(cs, errors);
    if (isBlank(cs.caseName)) errors.push('未填採購案名');
    if (!cs.items.length) errors.push('沒有評選項目');
    cs.items.forEach((it, i) => {
      if (isBlank(it.name)) errors.push('評選項目第 ' + (i + 1) + ' 項未填名稱');
      if (!(Number(it.max) > 0)) errors.push('評選項目第 ' + (i + 1) + ' 項配分須大於 0');
      else if (!twoDecimals(it.max)) errors.push('評選項目第 ' + (i + 1) + ' 項配分最多 2 位小數');
    });
    const full = cs.items.reduce((a, it) => a + toInt(it.max), 0);
    if (full !== toInt(100)) errors.push('各項配分合計須為 100 分，目前為 ' + full / SCALE + ' 分');
    if (!(th > 0 && th <= 100)) errors.push('及格分數須介於 0 至 100');
    else if (!twoDecimals(cs.threshold)) errors.push('及格分數最多 2 位小數');
    if (!cs.vendors.length) errors.push('沒有廠商');
    cs.vendors.forEach((v, i) => {
      if (isBlank(v.name)) errors.push('第 ' + (i + 1) + ' 家廠商未填名稱');
      if (!isBlank(v.price) && !/^\d+(\.\d+)?$/.test(String(v.price).trim())) {
        errors.push('第 ' + (i + 1) + ' 家廠商標價須為數字（不含逗號或文字）');
      }
    });
    cs.members.forEach((m, i) => { if (isBlank(m.name)) errors.push('第 ' + (i + 1) + ' 位委員未填姓名'); });
    duplicated(cs.vendors.map(v => v.name)).forEach(n => errors.push('廠商名稱重複：' + n));
    duplicated(cs.members.map(m => m.name)).forEach(n => errors.push('委員姓名重複：' + n));

    const total = cs.members.length;
    const present = presentIndexes(cs);
    const experts = cs.members.filter(m => m.type === '外聘').length;
    const presentExperts = present.filter(i => cs.members[i].type === '外聘').length;
    if (total < 5) errors.push('評選委員會委員須 5 人以上');
    if (experts * 3 < total) errors.push('專家、學者（外聘）人數不得少於委員總額三分之一');
    if (present.length * 2 < total) errors.push('出席委員未達委員總額二分之一，不得開會決議');
    if (presentExperts < 2 || presentExperts * 3 < present.length) {
      errors.push('出席委員中專家、學者須至少 2 人且不少於出席人數三分之一');
    }

    errors.push.apply(errors, scoreErrors(cs, present, cs.vendors.map((v, i) => i), cs.scores));
    if (cs.first) {
      validate(Object.assign({}, cs.first, { differenceAction: '' })).forEach(e => errors.push('第一次評選資料有誤：' + e));
      const num = (c, m) => JSON.stringify(cs.vendors.map((v, vi) => cs.items.map((it, ii) => Number(((c.scores[m] || [])[vi] || [])[ii]))));
      present.filter(m => cs.reviewers.indexOf(m) < 0 && num(cs, m) !== num(cs.first, m))
        .forEach(m => errors.push('未參加複評的委員分數與第一次不同：' + cs.members[m].name));
    }
    return errors;
  }

  /* 序位法計算。呼叫前應先通過 validate() */
  function compute(cs) {
    const present = presentIndexes(cs);
    const nV = cs.vendors.length;
    const th = toInt(cs.threshold);

    const totalsInt = cs.members.map((m, mi) => m.present
      ? cs.vendors.map((v, vi) => cs.items.reduce((a, it, ii) => a + toInt(cs.scores[mi][vi][ii]), 0))
      : null);

    /* 同一委員同分者並列序位（1、1、3） */
    const ranks = totalsInt.map(t => t && t.map(x => 1 + t.filter(y => y > x).length));

    const vendors = cs.vendors.map((v, vi) => {
      const sumInt = present.reduce((a, m) => a + totalsInt[m][vi], 0);
      /* 平均總評分：小數第 3 位四捨五入至第 2 位 */
      const avg100 = Math.floor((2 * sumInt * 100 + present.length * SCALE) / (2 * present.length * SCALE));
      const rankSum = present.reduce((a, m) => a + ranks[m][vi], 0);
      return {
        index: vi,
        name: v.name,
        price: v.price,
        total: sumInt / SCALE,
        average: avg100 / 100,
        averageText: (avg100 / 100).toFixed(2),
        qualified: avg100 * 10 >= th,
        rankSum: rankSum,
        firsts: present.filter(m => ranks[m][vi] === 1).length,
        place: null
      };
    });

    const qualified = vendors.filter(v => v.qualified);
    qualified.forEach(v => { v.place = 1 + qualified.filter(o => o.rankSum < v.rankSum).length; });

    /* 序位第一與同序位處理（評選須知序位法第（三）點） */
    let leaders = qualified.filter(v => v.place === 1);
    let tie = null;
    if (leaders.length > 1) {
      const rule = Number(cs.tieRule) || 1;
      tie = { rule: rule, names: leaders.map(v => v.name), indexes: leaders.map(v => v.index),
        resolved: false, manual: false, values: null };
      let key = null;
      if (rule === 2) {
        const top = Math.max.apply(null, cs.items.map(it => Number(it.max)));
        key = v => present.reduce((a, m) => a + cs.items.reduce(
          (s, it, ii) => s + (Number(it.max) === top ? toInt(cs.scores[m][v.index][ii]) : 0), 0), 0);
      } else if (rule === 3) {
        key = v => v.firsts;
      }
      if (key) {
        const scores = leaders.map(key);
        tie.values = scores.map(x => (rule === 2 ? x / SCALE : x));
        const best = Math.max.apply(null, scores);
        leaders = leaders.filter(v => key(v) === best);
        tie.resolved = leaders.length === 1;
      }
      tie.remaining = leaders.map(v => v.index); // 通過規則比較後仍列入決定的廠商
      if (!tie.resolved && rule === 1 && cs.tieMethod === '再綜合評選') {
        tie.round2 = round2(cs, present, tie.remaining);
        const r = tie.round2.res;
        if (r && r.winner !== null) {
          leaders = [vendors[tie.remaining[r.winner]]];
          tie.resolved = true;
          tie.manual = !!(r.tie && r.tie.manual);
        }
      } else if (!tie.resolved && !isBlank(cs.tieWinner)) {
        const chosen = leaders.filter(v => v.index === Number(cs.tieWinner));
        if (chosen.length) { leaders = chosen; tie.resolved = true; tie.manual = true; }
      }
    }
    const winner = leaders.length === 1 ? leaders[0].index : null;

    return {
      present: present,
      totals: totalsInt.map(t => t && t.map(x => x / SCALE)),
      ranks: ranks,
      vendors: vendors,
      winner: winner,
      noQualified: qualified.length === 0,
      tie: tie,
      differences: differences(cs, present, totalsInt, ranks, nV, th)
    };
  }

  /* 再行綜合評選：同一批出席委員只就同分廠商重新評分；仍同分時以抽籤結果（tieWinner）決定 */
  function round2(cs, present, idx) {
    const table = cs.round2 || [];
    const errors = scoreErrors(cs, present, idx, table);
    if (errors.length) return { errors: errors, indexes: idx, res: null, draw: null };
    const chosen = isBlank(cs.tieWinner) ? -1 : idx.indexOf(Number(cs.tieWinner));
    const sub = Object.assign({}, cs, {
      vendors: idx.map(i => cs.vendors[i]),
      scores: cs.members.map((m, mi) => idx.map(vi => (table[mi] || [])[vi])),
      first: null, tieRule: 1, tieMethod: '', tieWinner: chosen < 0 ? '' : chosen, round2: [],
      /* 第二輪的記事另行認定，不沿用第一輪 */
      discussed: cs.discussed2, hasDifference: cs.hasDifference2, differenceHandling: cs.differenceHandling2,
      differenceAction: cs.differenceAction2,
      hasInitialDifference: cs.hasInitialDifference2, initialDifference: cs.initialDifference2
    });
    const res = compute(sub);
    return { errors: [], indexes: idx, sub: sub, res: res, draw: res.tie ? res.tie.indexes.map(i => idx[i]) : null };
  }

  /* 明顯差異的三種類型（最有利標作業手冊表十一至十三）。傳回可直接寫入總表與紀錄的說明；
     是否屬明顯差異由委員會認定。分項得分屬應保密的個別評分，第 3 類型不寫委員編號 */
  function differences(cs, present, totalsInt, ranks, nV, th) {
    const out = [];
    const who = (list, vi) => '委員編號' + list.map(m => (m + 1) + '（' + totalsInt[m][vi] / SCALE + '分）').join('、'); // 編號與得分成對，便於核對
    cs.vendors.forEach((v, vi) => {
      if (nV > 1) {
        const last = m => Math.max.apply(null, ranks[m]);
        const best = present.filter(m => ranks[m][vi] === 1 && last(m) > 1); // 對各廠商都給同分者沒有比出高低
        const worst = present.filter(m => ranks[m][vi] > 1 && ranks[m][vi] === last(m));
        if (best.length && worst.length) {
          out.push('第1類型（同一廠商有委員評定序位最優，亦有委員評定序位最差）：' + v.name +
            '，序位最優為' + who(best, vi) + '，序位最差為' + who(worst, vi));
        }
      }
      const pass = present.filter(m => totalsInt[m][vi] >= th);
      const fail = present.filter(m => totalsInt[m][vi] < th);
      if (pass.length && fail.length) {
        out.push('第2類型（同一廠商有委員評定為及格分數以上，亦有委員評定為不及格分數，及格分數' + Number(cs.threshold) + '分）：' + v.name +
          '，及格為' + who(pass, vi) + '，不及格為' + who(fail, vi));
      }
      cs.items.forEach((it, ii) => {
        const s = present.map(m => Number(cs.scores[m][vi][ii]));
        const top = Math.max.apply(null, s);
        if (s.some(x => x === 0) && top > 0) { // 高低是委員間相互比較，手冊沒有訂分數門檻
          out.push('第3類型（同一廠商之同一評選項目有委員評定為高分，亦有委員評定為0分）：' + v.name +
            '「' + it.name + '」（配分' + Number(it.max) + '分），最高' + top + '分，最低0分');
        }
      });
    });
    return out;
  }

  const api = { checkShape: checkShape, scoreProblem: scoreProblem, validate: validate, compute: compute, presentIndexes: presentIndexes };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Calc = api;
})(this);
