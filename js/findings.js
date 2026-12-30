/* 總表與會議紀錄共用：明顯差異、初審意見差異、產出前檢查 */
(function (root) {
  'use strict';

  const Calc = typeof module !== 'undefined' && module.exports ? require('./calc.js') : root.Calc;
  const clean = s => String(s || '').trim().replace(/[。；]+$/, '');

  /* 明顯差異的處置（採購評選委員會審議規則第6條）；畫面選項與紀錄文字共用 */
  const ACTIONS = {
    1: '第6條第3項第1款規定，決議維持原評選結果',
    0: '第6條第2項規定，決議辦理複評，本次所列為複評後之評選結果',
    3: '第6條第3項第3款規定，決議廢棄原評選結果，重行提出評選結果，本次所列為重行提出之評選結果',
    2: '第6條第3項第2款規定，決議除去個別委員評選結果，重計評選結果',
    4: '第6條第3項第4款規定，決議無法評定最有利標'
  };

  /* 只認得這些開頭的決議句；認不得的一律由程式補上完整決議 */
  const DECIDED_BOTH = /(^|，)(並|爰|故|遂|乃|經|充分|逐一|討論後?|說明後?|(本|評選)?委員會|(全體|出席)*委員|一致|同意)*決議(認定)?(為|屬)?(?<found>有|無)明顯差異(情形|情事)?，?(但|惟|而)?仍?(予以)?維持原評選結果$/; // 認定與決議寫在同一句
  const DECIDED = /^(並|爰|故|遂|乃|仍|經|充分|逐一|討論後?|說明後?|認定|無明顯差異(情形)?|(本|評選)?委員會|(全體|出席)*委員|一致|同意|依採購評選委員會審議規則第6條第3項第1款(之)?規定)*決議仍?維持原評選結果$/;

  const listed = signs => (signs.length ? '評選結果有下列情形：\n' + signs.join('；\n') + '。\n' : '');
  const led = body => /^案?經(本|採購)?(評選)?委員會/.test(body); // 使用者已從「經委員會…」寫起

  /* 第一次評選的差異情形與複評決議 */
  function beforeNote(cs, signs, body) {
    const decided = /^(並|爰|故|遂|乃|經|充分|逐一|討論後?|說明後?|(本|評選)?委員會|(全體|出席)*委員|一致|同意)*決議(由[^，不未]*)?辦理複評$/.test(body.slice(0, -1).split(/[，；。\n]/).pop());
    const all = Calc.presentIndexes(cs).length === cs.reviewers.length;
    return (signs.length ? listed(signs) + (led(body) ? '' : '經委員會討論：') : '辦理情形：') + body +
      '依採購評選委員會審議規則第6條第2項規定，' + (decided ? '' : '決議') + '由' +
      (all ? '全體出席委員' : '委員編號' + cs.reviewers.map(i => i + 1).join('、')) + '辦理複評。';
  }

  /* 第一次評選（複評前）的案件；會議資料沿用目前填寫的內容 */
  const firstCase = cs => Object.assign({}, cs.first, { agency: cs.agency, caseName: cs.caseName, date: cs.date,
    members: cs.members, vendors: cs.vendors, reviewers: cs.reviewers, first: null, hasDifference: 'yes', differenceAction: 'before' });

  /* 有情徵就寫明類型與情形；認定「無」者也要記載討論結果 */
  function differenceNote(cs, res) {
    const diff = cs.hasDifference === 'yes', signs = res.differences, body = clean(cs.differenceHandling) + '。';
    if (!diff && !signs.length) return body === '。' ? '' : '辦理情形：' + body; // 已填的說明不可漏掉
    const act = String(diff ? cs.differenceAction : 1);
    /* 討論情形的最後一句已明確寫「決議維持原評選結果」時，只補上條文，不重複決議文字 */
    const last = body.slice(0, -1).split(/[，；。\n]/).pop();
    const both = DECIDED_BOTH.exec(body.slice(0, -1).split(/[；。\n]/).pop());
    const decided = act === '1' && (both ? both.groups.found === (diff ? '有' : '無') : DECIDED.test(last)); // 認定與選項相反時不算
    const rule = decided
      ? (body.indexOf('第6條第3項第1款') >= 0 ? '' : '依採購評選委員會審議規則第6條第3項第1款規定辦理。')
      : '依採購評選委員會審議規則' + ACTIONS[act] + '。';
    /* 選「無」而討論情形沒寫認定時補上；討論情形已寫到決議者，認定要放在決議之前 */
    if (act === 'before') return beforeNote(cs, signs, body);
    const add = !diff && !/(^|[，；。\n])[^，；。\n不未難]*認定無明顯差異/.test(body);
    /* 使用者已從「經委員會…」寫起時，不重複加「經委員會討論」 */
    const lead = (led(body) ? '' : '經委員會討論') + (add && decided ? '認定無明顯差異情形' : '');
    return (signs.length ? listed(signs) + lead + (lead && '：') : '辦理情形：') +
      body + (add && !decided ? '認定無明顯差異情形，' : '') + rule;
  }

  /* 各項「有／無」須由使用者明確選定（'yes'／'no'），空白代表尚未確認 */
  function notes(cs, res) {
    const diff = cs.hasDifference === 'yes';
    const initial = cs.hasInitialDifference === 'yes';
    let text = differenceNote(cs, res), full = (diff ? '有；' : text ? '無；' : '無。') + text;
    if (cs.first) { // 辦過複評：先寫第一次的情形與決議，再寫複評後的結果
      const f = firstCase(cs);
      text = '第一次' + differenceNote(f, Calc.compute(f)).replace(/^辦理情形/, '評選辦理情形') +
        '\n複評後不同委員評選結果有無明顯差異情形：' + full;
      full = '有；' + text;
    }
    return {
      discussed: cs.discussed ? '是。' : '',
      hasDifference: diff || !!cs.first,
      differenceText: text,
      difference: full,
      hasInitial: initial,
      initialText: initial ? clean(cs.initialDifference) : '',
      initial: initial ? '有；' + clean(cs.initialDifference) + '。' : '無。'
    };
  }

  const validDate = iso => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return false;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return +m[1] >= 1912 && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
  };
  const validTime = hm => /^([01]?\d|2[0-3]):[0-5]\d$/.test(hm || '');
  const answered = v => v === 'yes' || v === 'no';

  /* 總表「其他記事」三項；第一輪與再行綜合評選各自檢查 */
  function noteBlockers(cs, res, prefix, out) {
    const signs = res.differences.length > 0, diff = cs.hasDifference === 'yes', act = String(cs.differenceAction || '');
    const pending = diff && act === '0' && !prefix && cs.first === null; // 決議複評但還沒開始；舊版案件檔沒有 first，視為已複評
    const again = !pending && (act === '0' || act === '3'); // 重新評分後的結果
    if (cs.discussed !== true) out.push(prefix + '尚未確認「委員已就各評選項目逐項討論後評分」');
    if (!answered(cs.hasDifference)) out.push(prefix + '請選定委員間有無明顯差異');
    else if ((diff || signs) && !clean(cs.differenceHandling)) {
      out.push(prefix + (signs ? '評選結果有明顯差異情徵，須填寫委員會討論情形（認定「無」也要填）' : '有明顯差異時，須填寫委員會討論情形'));
    } else if (diff && (!signs || again) && !(/第\s*[1-3１-３一二三]\s*類型|其他類型/.test(cs.differenceHandling) &&
        (/[甲乙丙丁戊己庚辛壬癸]廠|廠商(編號)?[甲乙丙丁戊己庚辛壬癸](?![方等])/.test(cs.differenceHandling) || res.vendors.some(v => cs.differenceHandling.indexOf(v.name) >= 0)))) {
      out.push(prefix + '委員會討論情形須寫明差異屬第幾類型（不屬三種類型者寫「其他類型」）、哪家廠商（廠商名稱或「甲廠」）及情形');
    }
    if (diff && !act) out.push(prefix + '請選定明顯差異的處置方式');
    if (diff && (act === '2' || act === '4')) out.push(prefix + '所選明顯差異的處置方式須重計或無法評定，本工具不支援，請另行製作總表與紀錄');
    if (cs.first && diff && again) out.push('明顯差異的處置方式：已辦過複評，須選委員會對複評結果的最後決議');
    else if (pending) out.push('處置方式選「辦理複評」：請按「封存這次結果，開始複評」後登打複評分數');
    else if (diff && again && signs) out.push(prefix + '重新評分後仍有明顯差異情徵，處置方式須改選委員會最後的決議，並於討論情形寫明前次複評經過');
    if (!answered(cs.hasInitialDifference)) out.push(prefix + '請選定評選結果與初審意見有無差異');
    else if (cs.hasInitialDifference === 'yes' && !clean(cs.initialDifference)) out.push(prefix + '與初審意見有差異時，須填寫情形及處置');
  }

  /* 開始複評前，第一次評選還缺的事項 */
  function reviewBlockers(cs, res) {
    const out = [];
    noteBlockers(Object.assign({}, cs, { differenceAction: 'before' }), res, '', out);
    return out;
  }

  /* 不必等分數算出就能檢查的事項；基本資料步驟的狀態也靠這裡 */
  function basics(cs, kind) {
    const out = [];
    if (!clean(cs.agency)) out.push('未填機關名稱');
    if (!validDate(cs.date)) out.push('會議日期未填或不存在');
    ['召集人', '副召集人', '主席'].forEach(t => {
      if (cs.members.filter(m => m.title === t).length > 1) out.push((t === '主席' ? '代理主席' : t) + '只能有 1 人');
    });
    if (!cs.members.some(m => m.present && m.title !== '委員')) {
      out.push('出席委員中沒有主持人（召集人、副召集人或代理主席）');
    }
    if (kind !== 'minutes') return out;
    if (!/^[1-9]\d*$/.test(String(cs.meetingNo))) out.push('會議次別須為正整數');
    if (!(cs.staff || []).some(n => clean(n))) out.push('未填列席工作小組成員');
    if (!validTime(cs.startTime) || !validTime(cs.endTime)) out.push('未填開會或散會時間');
    if (validTime(cs.startTime) && validTime(cs.endTime) &&
        cs.endTime.padStart(5, '0') <= cs.startTime.padStart(5, '0')) out.push('散會時間須晚於開會時間');
    if (!clean(cs.place)) out.push('未填會議地點');
    if (!clean(cs.recorder)) out.push('未填紀錄人員');
    if (cs.templateConfirmed !== true) {
      out.push('尚未確認廠商資格審查合格、委員已確認知悉須知（紀錄固定文句）');
    }
    if (!answered(cs.hasDissent)) out.push('請選定委員有無不同意見');
    else if (cs.hasDissent === 'yes' && !clean(cs.dissent)) out.push('有不同意見時，須填寫內容');
    return out;
  }

  /* 阻擋產出的事項。kind：'summary' 總表、'minutes' 會議紀錄（條件較多） */
  function blockers(cs, res, kind) {
    const out = basics(cs, kind);
    if (cs.first && !clean(cs.first.differenceHandling)) out.push('第一次評選：須填寫委員會決議複評的討論情形');
    noteBlockers(cs, res, '', out);
    if (res.tie && res.tie.round2 && res.tie.round2.res) noteBlockers(res.tie.round2.sub, res.tie.round2.res, '再行綜合評選：', out);
    if (res.tie && res.tie.rule === 1 && cs.tieMethod === '抽籤' && cs.drawLimitConfirmed !== true) {
      out.push('未辦理再行綜合評選即抽籤，須確認綜合評選次數已達政府採購法第56條規定之3次限制');
    }
    if (res.tie && !res.tie.resolved) {
      const r2 = res.tie.round2;
      if (!r2) {
        out.push('序位第一同分（' + res.tie.remaining.map(i => res.vendors[i].name).join('、') + '），請依招標文件完成' +
          (res.tie.rule === 1 ? '再綜合評選或抽籤' : '抽籤') + '後，選定得標廠商');
      } else if (r2.errors.length) {
        out.push('再行綜合評選' + r2.errors[0] + (r2.errors.length > 1 ? '（共 ' + r2.errors.length + ' 項）' : ''));
      } else if (r2.res.noQualified) {
        out.push('再行綜合評選後沒有廠商達及格分數，請依招標文件處理');
      } else {
        out.push('再行綜合評選後序位合計值仍相同，請抽籤後選定得標廠商');
      }
    }
    if (res.tie && res.tie.manual && !cs.tieMethod) out.push('請選定同分係以再綜合評選或抽籤決定');
    if (res.tie && res.tie.manual && res.tie.rule !== 1 && cs.tieMethod === '再綜合評選') {
      out.push('依招標文件所選同分處理方式，比較後仍相同者僅能抽籤決定');
    }
    if (kind !== 'minutes') return out;
    if (res.noQualified && cs.noAwardConfirmed !== true) out.push('尚未確認本案最有利標從缺並廢標');
    if (res.winner !== null && cs.majorityPassed !== true) {
      out.push('尚未確認出席委員過半數通過，不產出決議文字（未通過者請另行製作紀錄）');
    }
    return out;
  }

  const api = { ACTIONS: ACTIONS, notes: notes, basics: basics, blockers: blockers, reviewBlockers: reviewBlockers, firstCase: firstCase };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Findings = api;
})(this);
