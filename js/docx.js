/* Word 共用模組：文字替換與 .docx 打包（不需任何外部套件） */
(function (root) {
  'use strict';

  const escXml = s => String(s == null ? '' : s)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/\r?\n/g, '</w:t><w:br/><w:t xml:space="preserve">');
  const unescXml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

  const T_RE = /<w:t(?: [^>]*)?>([^<]*)<\/w:t>|<w:t(?: [^>]*)?\/>/g;
  const P_RE = /<w:p(?: [^>]*[^\/>])?>[\s\S]*?<\/w:p>|<w:p(?: [^>]*)?\/>/g;
  const R_RE = /<w:r(?: [^>]*)?>[\s\S]*?<\/w:r>/;

  const paragraphs = xml => xml.match(P_RE) || [];
  const text = xml => Array.from(xml.matchAll(T_RE), m => unescXml(m[1] || '')).join('');

  /* 依字元位置 [start, end) 改成 repl；保留各段文字原有格式 */
  function splice(p, start, end, repl) {
    let pos = 0, done = false;
    return p.replace(T_RE, (m, inner) => {
      const s = unescXml(inner || '');
      const a = pos, b = pos + s.length;
      pos = b;
      const hit = !done && start >= a && (start < b || (start === b && end === start));
      let out;
      if (hit) {
        out = s.slice(0, start - a) + repl + s.slice(Math.min(end, b) - a);
        done = true;
      } else if (b <= start || a >= end) {
        return m;
      } else {
        out = s.slice(0, Math.max(start - a, 0)) + s.slice(Math.min(end, b) - a);
      }
      return '<w:t xml:space="preserve">' + escXml(out) + '</w:t>';
    });
  }

  function replace(p, find, repl) {
    const i = text(p).indexOf(find);
    if (i < 0) throw new Error('範本找不到文字：' + find);
    return splice(p, i, i + find.length, repl);
  }

  /* 把 marker 之後的內容整段換掉 */
  function after(p, marker, repl) {
    const t = text(p), i = t.indexOf(marker);
    if (i < 0) throw new Error('範本找不到文字：' + marker);
    return splice(p, i + marker.length, t.length, repl);
  }

  /* 整段改字：沿用第一個文字區塊的格式 */
  function setText(p, value) {
    const t = text(p);
    if (t.length) return splice(p, 0, t.length, value);
    const rPr = (p.match(/<w:pPr>[\s\S]*?(<w:rPr>[\s\S]*?<\/w:rPr>)[\s\S]*?<\/w:pPr>/) || [])[1] || '';
    const run = '<w:r>' + rPr + '<w:t xml:space="preserve">' + escXml(value) + '</w:t></w:r>';
    if (p.endsWith('/>')) return p.slice(0, -2) + '>' + run + '</w:p>';
    return p.replace(/<\/w:p>$/, run + '</w:p>');
  }

  /* 以 base 段落的版面與字型，產生一個新段落 */
  function paragraphLike(base, value, indent) {
    const open = '<w:p>';
    let pPr = (base.match(/<w:pPr>[\s\S]*?<\/w:pPr>/) || [''])[0];
    if (indent) pPr = pPr.replace(/<w:ind [^>]*\/>/, indent);
    const run = (base.match(R_RE) || [''])[0];
    const rPr = (run.match(/<w:rPr>[\s\S]*?<\/w:rPr>/) || [''])[0];
    return open + pPr + '<w:r>' + rPr + '<w:t xml:space="preserve">' + escXml(value) + '</w:t></w:r></w:p>';
  }

  /* 段落與下一段同頁，避免簽名欄單獨落在另一頁 */
  const keepNext = xml => xml.replace(/<w:pPr>(<w:pStyle [^>]*\/>)?(?!<w:keepNext)/g, m => m + '<w:keepNext/>');

  /* 每頁頁尾加註案名與日期，單張簽名頁也能辨識案件 */
  function footerNote(parts, value) {
    const p = '<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="標楷體" w:eastAsia="標楷體" w:hAnsi="標楷體"/>' +
      '<w:sz w:val="16"/></w:rPr><w:t xml:space="preserve">' + escXml(value) + '</w:t></w:r></w:p>';
    Object.keys(parts).filter(n => /^word\/footer\d+\.xml$/.test(n)).forEach(n => {
      parts[n] = parts[n].replace('</w:ftr>', () => p + '</w:ftr>');
    });
  }

  const CRC = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })();
  function crc32(buf) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  /* parts：{ 檔名: XML 字串 }。以不壓縮方式打包成 zip */
  function zip(parts) {
    const enc = new TextEncoder();
    const chunks = [], central = [];
    let offset = 0;
    const header = (size, fill) => { const b = new DataView(new ArrayBuffer(size)); fill(b); return new Uint8Array(b.buffer); };
    Object.keys(parts).forEach(name => {
      const nameBytes = enc.encode(name), data = enc.encode(parts[name]), crc = crc32(data);
      const local = header(30, b => {
        b.setUint32(0, 0x04034b50, true); b.setUint16(4, 20, true); b.setUint16(6, 0x0800, true);
        b.setUint16(12, 0x21, true); b.setUint32(14, crc, true);
        b.setUint32(18, data.length, true); b.setUint32(22, data.length, true);
        b.setUint16(26, nameBytes.length, true);
      });
      const cd = header(46, b => {
        b.setUint32(0, 0x02014b50, true); b.setUint16(4, 20, true); b.setUint16(6, 20, true);
        b.setUint16(8, 0x0800, true); b.setUint16(14, 0x21, true); b.setUint32(16, crc, true);
        b.setUint32(20, data.length, true); b.setUint32(24, data.length, true);
        b.setUint16(28, nameBytes.length, true); b.setUint32(42, offset, true);
      });
      chunks.push(local, nameBytes, data);
      central.push(cd, nameBytes);
      offset += local.length + nameBytes.length + data.length;
    });
    const cdSize = central.reduce((a, c) => a + c.length, 0);
    const count = Object.keys(parts).length;
    const end = header(22, b => {
      b.setUint32(0, 0x06054b50, true); b.setUint16(8, count, true); b.setUint16(10, count, true);
      b.setUint32(12, cdSize, true); b.setUint32(16, offset, true);
    });
    const all = chunks.concat(central, [end]);
    const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
    let p = 0;
    all.forEach(c => { out.set(c, p); p += c.length; });
    return out;
  }

  /* 民國日期：'2026-12-27' → {y:115, m:12, d:27, week:'日'} */
  function rocDate(iso) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
    if (!m) return null;
    const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return { y: +m[1] - 1911, m: +m[2], d: +m[3], week: '日一二三四五六'[d.getUTCDay()] };
  }

  /* '14:00' → '下午2時'；'16:30' → '下午4時30分' */
  function clock(hm) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(hm || '');
    if (!m) return '';
    const h = +m[1], min = +m[2];
    const half = h === 0 ? '凌晨' : h < 12 ? '上午' : h === 12 ? '中午' : '下午';
    return half + (h === 0 ? 0 : h % 12 || 12) + '時' + (min ? min + '分' : '');
  }

  const api = {
    escXml: escXml, paragraphs: paragraphs, text: text, replace: replace, after: after,
    setText: setText, keepNext: keepNext, footerNote: footerNote, paragraphLike: paragraphLike, zip: zip, rocDate: rocDate, clock: clock
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Docx = api;
})(this);
