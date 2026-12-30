/* 評選會議紀錄（序位法）輸出模組 */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const D = node ? require('./docx.js') : root.Docx;
  const Calc = node ? require('./calc.js') : root.Calc;
  const F = node ? require('./findings.js') : root.Findings;

  /* 王測一 + 召集人 → 王召集人測一 */
  function titled(m) {
    const title = (m.title === '主席' || !m.title) ? '委員' : m.title; // 代理主席只標在主持人欄
    if (!/^[\u4e00-\u9fff]+$/.test(m.name)) return m.name + title;
    const n = /^(歐陽|司馬|司徒|上官|諸葛|張簡|范姜|端木|令狐|皇甫|尉遲|公孫|長孫|周黃)/.test(m.name) ? 2 : 1;
    return m.name.slice(0, n) + title + m.name.slice(n);
  }
  const joinNames = list => list.length < 2 ? list.join('') :
    list.slice(0, -1).join('、') + '及' + list[list.length - 1];

  /* 主持人與紀錄人員同一行：紀錄人員姓名較長時定位點左移，仍放不下才另起一行（14 點字，版面寬 9070 twips） */
  function chairLine(p, host, recorder) {
    const width = s => Array.from(s).reduce((n, c) => n + (c.charCodeAt(0) < 256 ? 140 : 280), 0);
    const pos = Math.min(7190, 9070 - width('紀錄：' + recorder));
    const q = D.replace(D.replace(p, '○召集人○○', host), '○○○', recorder);
    if (width('參、主持人：' + host) + 280 <= pos) return q.replace('w:pos="7190"', 'w:pos="' + pos + '"');
    const own = D.setText(q, '參、主持人：' + host).replace('<w:tab/>', '');
    return own + D.paragraphLike(own, '　　紀錄：' + recorder);
  }

  const topItems = cs => {
    const top = Math.max.apply(null, cs.items.map(it => Number(it.max)));
    return cs.items.filter(it => Number(it.max) === top).map(it => it.name);
  };
  const scoreLine = (cs, v) => v.name + '總評分為' + v.total + '（平均' + v.averageText + '分' +
    (v.qualified ? '' : '，未達' + cs.threshold + '分不列名次') + '）／序位合計值為' + v.rankSum;

  /* 序位第一同分的處理經過 */
  function tieNote(cs, res) {
    const tie = res.tie;
    const names = list => list.map(i => res.vendors[i].name).join('、');
    const winner = res.vendors[res.winner].name;
    if (tie.round2 && tie.round2.res) {
      const n2 = F.notes(tie.round2.sub, tie.round2.res);
      return '（' + names(tie.indexes) + '序位合計值相同；經再行綜合評選（已就各評選項目逐項討論後評分），' +
        tie.round2.res.vendors.map(v => scoreLine(cs, v)).join('，') + '，' +
        (tie.manual ? '序位合計值仍相同，經抽籤，' : '') + '由' + winner + '列第一。' +
        '\n再行綜合評選之不同委員評選結果有無明顯差異情形：' + n2.difference +
        '\n再行綜合評選之評選結果與工作小組初審意見有無差異：' + n2.initial + '）';
    }
    let s = '（' + names(tie.indexes) + '序位合計值相同；';
    if (tie.values) {
      s += '依招標文件比較' + (tie.rule === 2 ? '配分最高評選項目（' + topItems(cs).join('、') + '）得分合計值' : '獲評序位第一之委員數') + '（' +
        tie.indexes.map((v, k) => res.vendors[v].name + tie.values[k] + (tie.rule === 2 ? '分' : '人')).join('、') + '），';
    } else {
      s += '依招標文件規定，綜合評選次數已達政府採購法第56條規定之3次限制，逕行';
    }
    if (tie.manual) s += (tie.values ? names(tie.remaining) + '仍相同，' : '') + (tie.values ? '經' : '') + cs.tieMethod + '，';
    return s + '由' + winner + '列第一。）';
  }

  function parts(template, cs, res) {
    let xml = template['word/document.xml'];
    const notes = F.notes(cs, res);
    const roc = D.rocDate(cs.date);
    const th = String(cs.threshold);

    /* 找第 nth 個以 prefix 開頭的段落並改寫 */
    function edit(prefix, fn, nth) {
      const p = D.paragraphs(xml).filter(q => D.text(q).indexOf(prefix) === 0)[nth || 0];
      if (!p) throw new Error('會議紀錄範本找不到段落：' + prefix);
      xml = xml.replace(p, () => fn(p));
    }

    const present = cs.members.filter(m => m.present);
    const absent = cs.members.filter(m => !m.present);
    const chair = ['召集人', '副召集人', '主席'].map(t => present.find(m => m.title === t)).find(Boolean);
    const experts = cs.members.filter(m => m.type === '外聘').length;

    /* 標題與下一段排在同一頁；「□無」也接著「□有」，選「有」時內容才不會和標題分開 */
    ['拾壹', '拾貳', '拾叁', '拾肆', '不同委員之評選結果', '評選委員會或個別委員', '決議：']
      .forEach(s => edit(s, p => D.keepNext(p).replace('<w:keepNext/>', '<w:keepNext/><w:keepLines/>')));
    [0, 1].forEach(n => edit('□無', D.keepNext, n));

    edit('「○○」', p => {
      const q = D.replace(p, '第2次', '第' + (cs.meetingNo || 2) + '次'); // 先改次別，案名可能也含「第2次」
      const named = /案[）)]?$/.test(cs.caseName); // 案名已有「案」字就不再補
      return D.replace(q, named ? '○○」案' : '○○', cs.caseName + (named ? '」' : ''));
    });
    edit('壹、', p => D.after(p, '會議時間：', roc
      ? roc.y + '年' + roc.m + '月' + roc.d + '日（星期' + roc.week + '）' + D.clock(cs.startTime) : ''));
    edit('貳、', p => D.after(p, '會議地點：', cs.place || ''));
    edit('參、', p => chairLine(p, chair ? titled(chair) + (chair.title === '主席' ? '（代理主席）' : '') : '', cs.recorder || ''));
    edit('肆、', p => {
      let q = D.replace(p, '專家學者委員○人', '專家學者委員' + experts + '人');
      q = D.replace(q, '專家學者以外委員○人', '專家學者以外委員' + (cs.members.length - experts) + '人');
      return D.replace(q, '共計○人', '共計' + cs.members.length + '人');
    });
    edit('伍、', p => D.after(p, '出席委員：', present.map(titled).join('、')));
    edit('陸、', p => D.after(p, '請假委員：', absent.map(titled).join('、') || '無'));
    edit('柒', p => D.after(p, '（工作小組成員）：',
      (cs.staff || []).filter(n => String(n).trim()).join('、') + '（協助評選委員會辦理與評選有關之作業）'));
    if (chair && chair.title !== '召集人') edit('拾、', p => D.replace(p, '召集人致詞', '主席致詞'));
    edit('捌', p => D.replace(p, '□序位法', '■序位法'));
    edit('玖', p => D.after(p, '名稱：', '投標廠商' + cs.vendors.length +
      '家且其資格及評選項目以外資料經審查合格，廠商名稱為' + joinNames(cs.vendors.map(v => v.name)) + '。'));

    edit('經各委員', p => D.setText(p,
      '經各委員依據本採購案評分表評定參與評選廠商分數（序位），並將各委員評分結果填列於評選總表，' +
      (cs.first ? '第一次評選：' + Calc.compute(cs.first).vendors.map(v => scoreLine(cs, v)).join('，') + '。經決議辦理複評，複評後：' : '') +
      res.vendors.map(v => scoreLine(cs, v))
        .join('，') + '。'));

    /* 有第二輪時，標明這兩項只寫第一次評選，避免只看到「無」而誤會 */
    if (res.tie && res.tie.round2 && res.tie.round2.res) {
      ['不同委員之評選結果', '評選委員會或個別委員'].forEach(s => edit(s, p => D.replace(p, '：', '（再行綜合評選部分詳決議）：')));
    }

    /* 明顯差異 */
    if (notes.hasDifference) edit('□有', p => D.after(D.replace(p, '□', '■'), '辦理情形：', notes.differenceText.replace(/^(辦理情形|評選結果有下列情形)：/, '')), 0);
    else edit('□無', p => D.setText(p, '■' + notes.difference), 0);

    /* 與初審意見差異（前一步若已打勾，「□無」只剩一個） */
    if (notes.hasInitial) {
      edit('□有；依採購評選委員會審議規則第3條之1', p =>
        D.after(D.replace(p, '□', '■'), '辦理情形：', notes.initialText + '。'));
    } else {
      edit('□無', p => D.replace(p, '□', '■'), notes.hasDifference ? 1 : 0);
    }

    edit('□採總評分', () => ''); // 本工具僅序位法，移除不適用的決議句（含範本的 ○○公司）
    edit('□採序位法', p => {
      if (res.noQualified) {
        return D.setText(p, '■採序位法者：所有廠商平均總評分均未達' + th + '分，最有利標從缺並廢標。');
      }
      const winner = res.vendors[res.winner];
      let q = D.replace(p, '70分', th + '分');
      q = D.replace(q, '○○公司', winner.name);
      if (cs.majorityPassed) q = D.replace(q, '□', '■');
      if (res.tie) q += D.paragraphLike(q, tieNote(cs, res));
      return q;
    });
    edit('拾伍', p => D.after(p, '不同意見：',
      (cs.hasDissent === 'yes' ? '有；' + String(cs.dissent).trim().replace(/[。；]+$/, '') : '無') + '。'));
    edit('拾陸', p => D.setText(p, '拾陸、散會（' + D.clock(cs.endTime) + '）。'));

    /* 拾伍起到簽名欄排在同一頁 */
    ['拾伍', '拾陸', '（本會議紀錄應於'].forEach(prefix => edit(prefix, D.keepNext));

    /* 範本把這句拆成兩段，合併後自動折行 */
    edit('或予以解聘之情形', () => '');
    edit('評選委員確認知悉', p => D.paragraphLike(p, D.text(p) + '或予以解聘之情形。', '<w:ind w:left="560"/>'));

    /* 詢答事項：接在標題後面逐行加段落。須最後才插入，否則內容會被當成範本段落改寫 */
    const body = D.paragraphs(xml).find(p => D.text(p).indexOf('評選委員確認知悉') === 0);
    const qaLines = String(cs.qa || '').split(/\r?\n/).filter(line => line.trim());
    if (!qaLines.length) qaLines.push('（略）。');
    edit('拾叁', p => p + qaLines.map(line => D.paragraphLike(body, line, '<w:ind w:left="560"/>')).join(''));

    const out = Object.assign({}, template);
    out['word/document.xml'] = xml;
    D.footerNote(out, cs.caseName + (roc ? '　' + roc.y + '年' + roc.m + '月' + roc.d + '日' : '') + '　評選會議紀錄');
    return out;
  }

  const build = (template, cs, res) => D.zip(parts(template, cs, res));

  const api = { parts: parts, build: build };
  if (node) module.exports = api;
  else root.Minutes = api;
})(this);
