# -*- coding: utf-8 -*-
"""極長文字：用 Word 轉 PDF，確認文字沒有遺失、簽名欄存在。輸出 long_v016/。"""
import json, os, re, subprocess, fitz, win32com.client
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, os.environ.get('LONG_OUT', 'long_v016')); os.makedirs(OUT, exist_ok=True)
js = r"""const fs=require('fs'),[,H,O]=process.argv,J=n=>require(H+'/../../js/'+n+'.js');const C=J('calc'),F=J('findings'),S=J('summary'),M=J('minutes'),T=J('templates');
const base=JSON.parse(fs.readFileSync(H+'/cases.json','utf8'))[0];
for(const n of [300,700,1000,1500,10000]){const c=JSON.parse(JSON.stringify(base));const L=k=>{let s='';for(let i=1;s.length<n;i++)s+=k+String(i).padStart(4,'0')+'說明內容';return s};
c.hasDifference='yes';c.differenceHandling=L('甲');c.hasDifference2='yes';c.differenceHandling2=L('乙');c.hasDissent='yes';c.dissent=L('丙');const r=C.compute(c),b=C.validate(c).concat(F.blockers(c,r,'minutes'));if(b.length)throw b;
fs.writeFileSync(O+'/'+n+'_總表.docx',S.build(T.summary,c,r));fs.writeFileSync(O+'/'+n+'_紀錄.docx',M.build(T.minutes,c,r));}
for(const [k,v] of [['drawLimitConfirmed','true'],['drawLimitConfirmed',1],['tieRule',''],['tieRule',null],['tieRule','1 '],['tieRule',4],['tieMethod',null],['tieMethod','抽籤 '],['tieMethod','']]){const c=JSON.parse(JSON.stringify(base));Object.assign(c,{tieMethod:'抽籤',tieWinner:0,round2:[]});c[k]=v;
const e=C.validate(c);const b=e.length?e:F.blockers(c,C.compute(c),'summary');console.log(b.length?'已擋':'★未擋',k,JSON.stringify(v))}"""
subprocess.run(['node', '-e', js, HERE.replace('\\', '/'), OUT.replace('\\', '/')], check=True)
w = win32com.client.DispatchEx('Word.Application'); w.Visible = False; w.DisplayAlerts = 0
try:
    for n in (300, 700, 1000, 1500, 10000):
        for k, keys in (('總表', '甲乙'), ('紀錄', '甲乙丙')):
            f = os.path.join(OUT, '%d_%s' % (n, k)); d = w.Documents.Open(f + '.docx', ReadOnly=True, AddToRecentFiles=False); d.ExportAsFixedFormat(f + '.pdf', 17); d.Close(0)
            p = fitz.open(f + '.pdf'); pages = [re.sub(r'\s', '', x.get_text(clip=fitz.Rect(0, 0, x.rect.width, x.rect.height - 50))) for x in p]
            body = re.sub(r'\d*虛構案－A1115年12月28日評選(總表|會議紀錄)', '', ''.join(pages)); cnt = -(-n // 9)
            miss = {c: [i for i in range(1, cnt + 1) if '%s%04d' % (c, i) not in body] for c in keys}
            sign = [i + 1 for i, t in enumerate(pages) if '出席評選委員簽名' in t]
            print(n, k, len(p), '頁；遺失段數', {c: len(m) for c, m in miss.items()}, '首個遺失', {c: m[:1] for c, m in miss.items()}, '簽名在第', sign, '頁；各頁字數', [len(t) for t in pages])
            g = fitz.open(); N = min(len(p), 6); W, H = p[0].rect.width, p[0].rect.height; q = g.new_page(width=W * N, height=H)
            for i in range(N): q.show_pdf_page(fitz.Rect(i * W, 0, (i + 1) * W, H), p, i)
            q.get_pixmap(dpi=55).save(f + '.png')
finally: w.Quit(0)
