/* 評選委員評選總表（序位法）輸出模組 */
(function (root) {
  'use strict';

  const node = typeof module !== 'undefined' && module.exports;
  const D = node ? require('./docx.js') : root.Docx;
  const F = node ? require('./findings.js') : root.Findings;

  const CODES = '甲乙丙丁戊己庚辛壬癸';
  const ROW_RE = /<w:tr[ >][\s\S]*?<\/w:tr>/g;
  const CELL_RE = /<w:tc>[\s\S]*?<\/w:tc>/g;
  const code = i => CODES[i] || String(i + 1);

  function setCell(cell, value) {
    let first = true;
    return cell.replace(D.paragraphs(cell)[0], p => {
      if (!first) return p;
      first = false;
      return D.setText(p, String(value));
    });
  }

  /* values[i] 為 undefined 時保留範本原內容 */
  function setRow(row, values) {
    let i = -1;
    return row.replace(CELL_RE, cell => {
      i++;
      return values[i] === undefined ? cell : setCell(cell, values[i]);
    });
  }

  const money = v => (v === '' || v == null) ? '' : Number(v).toLocaleString('en-US') + '元';

  /* 序位第一同分時如何決定優勝；沒有同分或尚未決定時不寫。廠商用表頭的編號，避免全名過長多出一頁 */
  function tieLine(cs, res, codes) {
    const tie = res.tie;
    if (!tie || !tie.resolved) return '';
    const id = i => code(codes ? codes[i] : i);
    const names = list => '廠商' + list.map(id).join('、');
    const still = list => (list.length === tie.indexes.length ? '' : names(list)); // 全部仍相同時不重複列出
    let how = '經抽籤';
    if (tie.values) {
      const top = Math.max.apply(null, cs.items.map(it => Number(it.max)));
      how = '依招標文件比較' + (tie.rule === 2
        ? '配分最高評選項目（' + cs.items.filter(it => Number(it.max) === top).map(it => it.name).join('、') + '）得分合計值'
        : '獲評序位第一之委員數') +
        '（' + tie.indexes.map((v, k) => id(v) + '：' + tie.values[k] + (tie.rule === 2 ? '分' : '人')).join('、') + '）' +
        (tie.manual ? '，' + still(tie.remaining) + '仍相同，經抽籤' : '');
    } else if (tie.round2) {
      how = '經再行綜合評選' + (tie.manual ? '，' + still(tie.round2.draw) + '序位合計值仍相同，經抽籤' : '');
    } else if (cs.tieMethod === '抽籤') {
      how = '綜合評選次數已達政府採購法第56條規定之3次限制，逕行抽籤';
    }
    return '5.序位第一同分之決定方式：' + names(tie.indexes) + '序位合計值相同，' + how + '，由' + names([res.winner]) + '列第一。';
  }

  /* 版面估算（單位 twips）：文字占幾行，半形算半個字 */
  const PAGE = 16838 - 949 - 907, SIGN = 590, SIGN_SPACE = 800; // A4 可用高度、簽名標題列、至少留給簽名的空間
  const wide = t => Array.from(t).reduce((a, c) => a + (c.charCodeAt(0) < 256 ? 0.5 : 1), 0);
  const linesOf = (t, per) => String(t || '').split('\n').reduce((a, s) => a + Math.max(1, Math.ceil(wide(s) / per)), 0);

  /* 委員評分列以下的高度：委員名單、其他記事、簽名欄 */
  function tailHeight(cs, notes, compact) {
    const row = compact ? 430 : 575, line = compact ? 360 : 440;
    let h = SIGN + Math.max(compact ? 0 : 2325, linesOf(notes, 28) * (compact ? 300 : 360));
    for (let s = 0; s < cs.members.length; s += 6) {
      const six = cs.members.slice(s, s + 6), most = fn => Math.max.apply(null, six.map(m => linesOf(fn(m), 3)));
      h += Math.max(row, most(m => m.name) * line) + Math.max(row, most(m => m.job) * line) + row;
    }
    return h;
  }

  /* 一張總表放得進一頁就照範本列高；放不下先縮小列高，仍放不下才把委員名單以下移到次頁 */
  function layoutOf(cs, res, notes, caseLine) {
    const names = Math.max.apply(null, res.vendors.map(v => linesOf(v.name, 8)));
    const height = compact => 1320 + linesOf(caseLine, 34) * 400 +
      (compact ? 430 + Math.max(820, names * 360 + 430) : 510 + Math.max(1260, Math.max(598, names * 440) + 596)) +
      (cs.members.length + 4) * (compact ? 430 : 567) + tailHeight(cs, notes, compact) + SIGN_SPACE;
    return height(false) <= PAGE ? 'normal' : height(true) <= PAGE ? 'compact' : 'split';
  }
  const shrink = xml => xml.replace(/w:line="360"/g, 'w:line="300"').replace(/w:line="440"/g, 'w:line="360"')
    .replace(/w:afterLines="100" w:after="380"/g, 'w:after="100"')
    .replace(/(<w:trHeight [^>]*w:val=)"(\d+)"/g, (m, a, h) => a + (h === '2325' ? '"0"' : '"430"'));

  const noteLinesOf = (cs, res, codes) => {
    const notes = F.notes(cs, res);
    return [
      '1.評選委員是否先就各評選項目、受評廠商資料及工作小組初審意見，經逐項討論後，再予評分：' + notes.discussed,
      '2.不同委員評選結果有無明顯差異情形（如有，其情形及處置）：' + notes.difference,
      '3.評選委員會或個別委員評選結果與工作小組初審意見有無差異情形（如有，其情形及處置）：' + notes.initial
    ].concat(tieLine(cs, res, codes) || []);
  };
  const allNotes = lines => lines.concat('4.評選結果於簽報機關首長或其授權人員核定後方生效。').join('\n');

  /* 一張總表最多 3 家廠商。layout 見 layoutOf，again 是次頁要重複的表頭 */
  function fillTable(table, cs, res, group, codes, layout, again) {
    const rows = table.match(ROW_RE);
    const prefix = table.slice(0, table.indexOf(rows[0]));
    const three = fn => [0, 1, 2].map(i => (group[i] ? fn(group[i]) : ''));
    const out = [];

    out.push(setRow(rows[0], [undefined].concat(three(v => code(codes ? codes[v.index] : v.index)))));
    out.push(setRow(rows[1], [undefined].concat(three(v => v.name))));
    out.push(rows[2]);

    const memberRows = cs.members.length; /* 只列實際委員數，避免簽名欄被擠到第 2 頁 */
    for (let m = 0; m < memberRows; m++) {
      const row = rows[3 + Math.min(m, 6)];
      const member = cs.members[m];
      const values = [String(m + 1)];
      [0, 1, 2].forEach(i => {
        const v = group[i];
        if (!v || !member) values.push('', '');
        else if (!member.present) values.push('缺席', '－');
        else values.push(String(res.totals[m][v.index]), String(res.ranks[m][v.index]));
      });
      out.push(setRow(row, values));
    }

    const cells = fn => [undefined].concat(three(fn));
    out.push(setRow(rows[10], cells(v => money(v.price))));
    out.push(setRow(rows[11], cells(v => v.total + '／' + v.averageText)));
    out.push(setRow(rows[12], cells(v => String(v.rankSum))));
    out.push(setRow(rows[13], cells(v => !v.qualified ? '未達' + cs.threshold + '分' :
      res.tie && res.tie.resolved && res.tie.indexes.indexOf(v.index) >= 0
        ? (v.index === res.winner ? '1（優勝）' : '1（同分）')
        : String(v.place))));

    /* 全部評選委員：每列 6 人，超過時往下增列。自此列起到簽名欄排在同一頁 */
    const tailAt = out.length;
    for (let start = 0; start < cs.members.length; start += 6) {
      const six = fn => [0, 1, 2, 3, 4, 5].map(i => (cs.members[start + i] ? fn(cs.members[start + i]) : ''));
      [m => m.name, m => m.job || '', m => (m.present ? '出席' : '缺席')].forEach((fn, k) => {
        let row = setRow(rows[14 + k], [undefined, undefined].concat(six(fn)));
        if (start > 0 && k === 0) {
          row = row.replace('<w:vMerge w:val="restart"/>', '<w:vMerge/>');
          row = setRow(row, ['']);
        }
        out.push(row);
      });
    }

    const all = noteLinesOf(cs, res, codes), lines = all.slice(0, 3), tieText = all[3];
    let i = -1;
    /* 範本此列為固定高度，填入答覆後會被裁掉，改為最小高度 */
    /* 範本此列也不可跨頁，超過一頁的文字會被截掉；一頁約 41 行、每行約 28 字，記事過長時改為可跨頁 */
    const noteLines = all.join('\n').split('\n').reduce((a, t) => a + Math.ceil(t.length / 28), 0);
    const next = 2710 + tailHeight(cs, allNotes(all), false); // 次頁高度，2710 是表頭
    const long = noteLines > 30 || (layout === 'split' && next > PAGE);
    const noteRow = long ? rows[17].replace('<w:cantSplit/>', '') : rows[17];
    out.push(noteRow.replace('<w:trHeight w:hRule="exact"', '<w:trHeight').replace(CELL_RE, cell => {
      i++;
      if (i !== 1) return cell;
      const ps = D.paragraphs(cell);
      let result = cell;
      lines.forEach((line, k) => { result = result.replace(ps[k], () => D.setText(ps[k], line)); });
      /* 接在範本第4點之後，格式比照第3點 */
      if (tieText) result = result.replace(ps[3], () => ps[3] + D.paragraphLike(ps[2], tieText));
      return result;
    }));

    const top = out.slice(0, tailAt).join(''), tail = out.slice(tailAt).join('');
    const rest = layout === 'split' && long ? tail : D.keepNext(tail); // 記事超過一頁時若強制同頁，次頁會只剩表頭
    if (layout === 'split') {
      const tight = next + SIGN_SPACE > PAGE; // 次頁簽名空間不足時也縮小列高
      return prefix + top + '</w:tbl>' + again(group.map(v => code(codes ? codes[v.index] : v.index)).join('、')) + prefix + (tight ? shrink(rest) : rest) + '</w:tbl>';
    }
    return prefix + (layout === 'compact' ? shrink(top + rest) : top + rest) + '</w:tbl>';
  }

  /* template：{ 檔名: XML }；parts 回傳填好的 XML（預覽也用這份），build 回傳 .docx 的 Uint8Array */
  function parts(template, cs, res) {
    const xml = template['word/document.xml'];
    const head = xml.slice(0, xml.indexOf('<w:body>') + 8);
    const sectAt = xml.lastIndexOf('<w:sectPr');
    const body = xml.slice(head.length, sectAt);
    const tail = xml.slice(sectAt);
    const table = body.match(/<w:tbl>[\s\S]*?<\/w:tbl>/)[0];

    const roc = D.rocDate(cs.date), dateText = '日期：' + (roc ? roc.y + '年' + roc.m + '月' + roc.d + '日' : '　年　月　日');
    /* 一行放不下時日期另起一行，避免「日」字單獨折行 */
    const oneLine = '採購案：' + cs.caseName + '　　　' + dateText;
    const caseLine = wide(oneLine) <= 34 ? oneLine : '採購案：' + cs.caseName + '\n' + dateText;
    let before = body.slice(0, body.indexOf(table));
    const afterTable = body.slice(body.indexOf(table) + table.length);
    D.paragraphs(before).forEach(p => {
      const t = D.text(p);
      const phase = cs.first ? '，複評後' : cs.differenceAction === 'before' ? '，複評前' : '';
      if (phase && t.indexOf('適用於序位法') >= 0) before = before.replace(p, () => D.replace(p, '適用於序位法', '適用於序位法' + phase));
      if (t.indexOf('（機關名稱）') >= 0) before = before.replace(p, () => D.setText(p, cs.agency || ''));
      else if (t.indexOf('採購案：') === 0) {
        before = before.replace(p, () => D.after(p, '採購案：', caseLine.slice(4))
          .replace('w:left="851" w:hanging="851"', 'w:left="1120" w:hanging="1120"'));
      }
    });

    const pagesOf = (c, r, head, codes, after) => {
      const list = [], layout = layoutOf(c, r, allNotes(noteLinesOf(c, r, codes)), caseLine);
      const again = ids => {
        const p = D.paragraphs(head).find(q => D.text(q).indexOf('採購案：') === 0);
        return head.replace('<w:pPr>', '<w:pPr><w:pageBreakBefore/>') + D.paragraphLike(p, '（續前頁）廠商編號：' + ids);
      };
      for (let s = 0; s < r.vendors.length; s += 3) {
        list.push(head + fillTable(table, c, r, r.vendors.slice(s, s + 3), codes, layout, again) + after);
      }
      return list;
    };
    let pages = pagesOf(cs, res, before, null, afterTable);
    const r2 = res.tie && res.tie.round2;
    if (r2 && r2.res) { /* 再行綜合評選另起一頁，廠商代號沿用第一輪 */
      let before2 = before;
      D.paragraphs(before).forEach(p => {
        if (D.text(p).indexOf('適用於序位法') >= 0) {
          before2 = before2.replace(p, () => D.replace(p, '適用於序位法', '再行綜合評選'));
        }
      });
      const sign = D.paragraphs(afterTable).find(p => D.text(p).indexOf('出席評選委員簽名') === 0);
      const after2 = afterTable.replace(sign, () => D.replace(sign, '簽名', '簽名（再行綜合評選）'));
      pages = pages.concat(pagesOf(r2.sub, r2.res, before2, r2.indexes, after2));
    }
    const out = Object.assign({}, template);
    /* 第 2 張起由標題段落直接換頁；另加分頁段落會在頁首多出一行空行，把簽名欄擠到下一頁 */
    out['word/document.xml'] = head + pages.map((p, i) => (i ? p.replace('<w:pPr>', '<w:pPr><w:pageBreakBefore/>') : p)).join('') + tail;
    D.footerNote(out, cs.caseName + (roc ? '　' + roc.y + '年' + roc.m + '月' + roc.d + '日' : '') + '　評選總表' + (cs.first ? '（複評後）' : cs.differenceAction === 'before' ? '（複評前）' : ''));
    return out;
  }

  const build = (template, cs, res) => D.zip(parts(template, cs, res));

  const api = { parts: parts, build: build };
  if (node) module.exports = api;
  else root.Summary = api;
})(this);
