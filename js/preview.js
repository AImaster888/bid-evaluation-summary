/* 預覽模組：把要輸出的 Word 內容（document.xml）轉成 HTML，供畫面預覽與列印成 PDF。只處理本工具範本用到的格式 */
(function (root) {
  'use strict';

  const NUM = '一二三四五六七八九十';
  const pt = twips => Number(twips) / 20 + 'pt';
  const kids = (el, name) => Array.from(el.children).filter(c => c.localName === name);
  const kid = (el, name) => el && kids(el, name)[0];
  const attr = (el, name) => (el ? el.getAttribute('w:' + name) : null);
  const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* 文字自己沒指定時，沿用段落樣式（含上層樣式）的設定 */
  function inherited(ctx, id, name) {
    for (let s = ctx.styles[id]; s; s = ctx.styles[attr(kid(s, 'basedOn'), 'val')]) {
      const e = kid(kid(s, 'rPr'), name);
      if (e) return e;
    }
    return null;
  }

  function run(r, ctx, style) {
    const pr = kid(r, 'rPr'), bold = kid(pr, 'b') || inherited(ctx, style, 'b');
    let css = 'font-size:' + Number(attr(kid(pr, 'sz') || inherited(ctx, style, 'sz'), 'val') || 24) / 2 + 'pt';
    if (bold && attr(bold, 'val') !== '0') css += ';font-weight:bold';
    if (kid(pr, 'u')) css += ';text-decoration:underline;white-space:pre-wrap';
    const html = Array.from(r.children).map(c => c.localName === 't' ? esc(c.textContent)
      : c.localName === 'br' ? '<br>' : c.localName === 'tab' ? '\t' : '').join('');
    return html ? '<span style="' + css + '">' + html + '</span>' : '';
  }

  function paragraph(p, ctx) {
    const pr = kid(p, 'pPr'), sp = kid(pr, 'spacing'), ind = kid(pr, 'ind'), jc = attr(kid(pr, 'jc'), 'val');
    const css = ['line-height:' + pt(attr(sp, 'line') || 380), 'margin:' + pt(attr(sp, 'before') || 0) + ' 0 ' + pt(attr(sp, 'after') || 0) + ' ' + pt(attr(ind, 'left') || 0)];
    if (attr(ind, 'hanging')) css.push('text-indent:-' + pt(attr(ind, 'hanging')));
    else if (attr(ind, 'firstLine')) css.push('text-indent:' + pt(attr(ind, 'firstLine')));
    if (keeps(p)) css.push('break-after:avoid');
    if (jc) css.push('text-align:' + (jc === 'both' ? 'justify' : jc));
    let html = kids(p, 'r').map(r => run(r, ctx, attr(kid(pr, 'pStyle'), 'val'))).join('');
    if (kid(pr, 'numPr') && html) html = html.replace('>', '>' + NUM[ctx.number++] + '、'); // 範本只有一組「一、二、」自動編號
    const stop = kids(kid(pr, 'tabs') || p, 'tab').find(t => attr(t, 'val') === 'left');
    if (stop && html.indexOf('\t') >= 0) { // 定位點後的文字（紀錄人員）
      css.push('position:relative');
      const at = html.indexOf('\t'), open = html.slice(0, at).match(/<span[^>]*>(?!.*<span)/);
      html = html.slice(0, at) + '</span><span style="position:absolute;white-space:nowrap;text-indent:0;left:' +
        (Number(attr(stop, 'pos')) - Number(attr(ind, 'left') || 0)) / 20 + 'pt">' + open[0] + html.slice(at + 1) + '</span>';
    }
    return '<p style="' + css.join(';') + '">' + (html || '&nbsp;') + '</p>';
  }

  function table(tbl, rows, ctx) {
    const grid = kids(kid(tbl, 'tblGrid'), 'gridCol').map(c => Number(attr(c, 'w')));
    const width = grid.reduce((a, b) => a + b, 0);
    const cells = rows.map(tr => {
      let col = 0;
      return kids(tr, 'tc').map(tc => {
        const pr = kid(tc, 'tcPr'), span = Number(attr(kid(pr, 'gridSpan'), 'val') || 1), merge = kid(pr, 'vMerge');
        const c = { tc: tc, pr: pr, col: col, span: span, cont: !!merge && attr(merge, 'val') !== 'restart', rows: 1 };
        col += span;
        return c;
      });
    });
    cells.forEach((row, r) => row.forEach(c => {
      for (let n = r + 1; !c.cont && n < cells.length && cells[n].some(x => x.col === c.col && x.cont); n++) c.rows++;
    }));
    return '<table style="width:' + pt(width) + '"><colgroup>' + grid.map(w => '<col style="width:' + pt(w) + '">').join('') + '</colgroup>' +
      rows.map((tr, r) => {
        const pr = kid(tr, 'trPr');
        return '<tr class="' + (kid(pr, 'cantSplit') ? 'whole' : '') + '" style="height:' + pt(attr(kid(pr, 'trHeight'), 'val') || 0) + '">' +
          cells[r].map((c, i) => c.cont && r > 0 ? '' : '<td colspan="' + c.span + '" rowspan="' + c.rows + '" class="' +
            (c.pr.getElementsByTagName('w:tl2br').length ? 'slash' : '') + '" style="vertical-align:' +
            (attr(kid(c.pr, 'vAlign'), 'val') === 'center' ? 'middle' : 'top') + '">' +
            kids(c.tc, 'p').map(p => paragraph(p, ctx)).join('') + '</td>').join('') + '</tr>';
      }).join('') + '</table>';
  }

  const keeps = el => el.getElementsByTagName('w:keepNext').length > 0;

  /* parts：Summary.parts／Minutes.parts 的結果。回傳 { html, page }，page 是列印用的 @page 樣式 */
  function render(parts) {
    const body = new DOMParser().parseFromString(parts['word/document.xml'], 'application/xml').getElementsByTagName('w:body')[0];
    const ctx = { number: 0, styles: {} }, sheets = [''];
    Array.from(new DOMParser().parseFromString(parts['word/styles.xml'], 'application/xml').getElementsByTagName('w:style'))
      .forEach(s => { ctx.styles[attr(s, 'styleId')] = s; });
    let group = null; // 與下一段同頁的區塊
    const add = html => { if (group === null) sheets[sheets.length - 1] += html; else group += html; };
    const close = () => { if (group !== null) { const g = group; group = null; add('<div class="keep">' + g + '</div>'); } };
    Array.from(body.children).forEach(el => {
      if (el.localName === 'tbl') {
        const rows = kids(el, 'tr'), at = rows.findIndex(keeps);
        add(table(el, at < 0 ? rows : rows.slice(0, at), ctx));
        if (at >= 0) { group = ''; add(table(el, rows.slice(at), ctx)); }
      } else if (el.localName === 'p') {
        if (Array.from(el.getElementsByTagName('w:br')).some(b => attr(b, 'type') === 'page')) { close(); sheets.push(''); return; }
        if (kid(kid(el, 'pPr'), 'pageBreakBefore')) { close(); sheets.push(''); }
        if (keeps(el) && group === null) group = '';
        if (!keeps(el) && el.textContent.length > 100) close(); // 長段落可跨頁，只要開頭接著標題
        add(paragraph(el, ctx));
        if (!keeps(el)) close();
      }
    });
    close();
    const mar = body.getElementsByTagName('w:pgMar')[0];
    const margin = ['top', 'right', 'bottom', 'left'].map(k => pt(attr(mar, k))).join(' ');
    const footer = new DOMParser().parseFromString(parts['word/footer2.xml'], 'application/xml');
    const note = Array.from(footer.getElementsByTagName('w:p')).pop().textContent;
    const cssText = note.replace(/[\\"]/g, '\\$&').replace(/</g, '\\3c ').replace(/\s*\n\s*/g, ' ');
    return {
      html: sheets.map(s => '<div class="sheet" style="padding:' + margin + '">' + s + '<div class="foot">' + esc(note) + '</div></div>').join(''),
      page: '@page{size:A4;margin:' + margin + ';@bottom-center{content:counter(page) "\\A ' + cssText +
        '";white-space:pre-wrap;text-align:center;font:8pt "標楷體","DFKai-SB",serif}}'
    };
  }

  root.Preview = { render: render };
})(this);
