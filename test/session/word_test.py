# -*- coding: utf-8 -*-
"""產出 Word 情境 → Microsoft Word 開啟轉 PDF → 逐頁轉 PNG。輸出在 test/session/word/。"""
import copy, glob, json, os, subprocess, sys
import fitz, win32com.client
from oracle import case, solve
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = os.path.join(HERE, os.environ.get('WORD_OUT', 'word')); os.makedirs(OUT, exist_ok=True)
cases = json.load(open(HERE + '/cases.json', encoding='utf-8'))
LONG = ['日光環境永續整合工程顧問股份有限公司與月影結構技師事務所共同投標團隊', '星河國際都市規劃設計暨營建管理顧問股份有限公司臺灣分公司',
        '雲海建築師事務所', '風林水土保持暨大地工程技術顧問股份有限公司', '雨石（虛構）Engineering & Design Consultants Co., Ltd.']
QA = '\n'.join('%d、%s：委員詢問第%d項履約重點，包含人力配置、進度管控、介面協調與品質查證方式，請廠商具體說明。廠商答覆：將指派專任人員駐點，每週提送進度檢討，並於遇有落後時七日內提出趕工計畫，相關費用均已納入報價。' % (k + 1, LONG[k % 5], k + 1) for k in range(24))
sc = {}
r1 = [[90, 88, 80, 76, 65], [88, 90, 80, 76, 65]] * 5
r2 = [[85, 88], [84.5, 86.25]] * 5
c = case('極端', r1, r2, [0, 1], qa=QA, hasDifference='yes', differenceHandling='第一點：經召集人提請委員會討論，' + '各委員分別說明評分理由後，' * 6 + '維持原評選結果。\n第二點：作成紀錄備查',
         hasInitialDifference='yes', initialDifference='初審意見認為執行計畫較弱，' + '委員審酌簡報內容後認為可行，' * 5 + '予以較高評分')
c['caseName'] = '一一五年度虛構市政府測試局轄管公有建築物耐震能力詳細評估暨補強工程委託規劃設計監造技術服務案'
for i, n in enumerate(LONG): c['vendors'][i] = dict(name=n, price=123456789 + i)
c['members'][3]['present'] = c['members'][6]['present'] = False; c['members'][0]['job'] = '國立虛構大學土木工程學系特聘教授兼系主任'
a = solve(c); print('W1 正解', a['winner'], a['r2']); assert a['winner'] == 1
sc['W1_10委員5廠商2缺席長名長詢答_第二輪'] = c
sc['W2_9委員4廠商_無同分'] = case('九位委員', [[90, 85, 80, 60]] * 9)
sc['W3_5委員3廠商_第二輪'] = cases[0]
c = copy.deepcopy(cases[0]); c['qa'] = '經各委員詢問後，廠商答覆可配合辦理。\n拾陸號道路由廠商負責維護。'; sc['W4_詢答開頭為經各委員'] = c
sc['W5_15委員3廠商'] = case('十五位委員', [[90, 85, 80]] * 15)
sc['W6_7委員3廠商_一缺席'] = case('七位委員', [[90, 85, 80]] * 7); sc['W6_7委員3廠商_一缺席']['members'][1]['present'] = False
for x in sc.values():
    for k in ('', '2'):
        x['differenceHandling' + k] = x['differenceHandling' + k] or '已逐一討論，各委員給分有據，對名次無影響'
        if x['hasDifference' + k] == 'yes': x['differenceAction' + k] = '1'; x['differenceHandling' + k] += '（其他類型：甲廠）'
def signs(name, rows, **kw):
    x = case(name, rows, **kw); x['items'] = [dict(name='整體表現', max=100)]; x['scores'] = [[[t] for t in r] for r in rows]; sc[name] = x; return x
KEEP = dict(hasDifference='yes', differenceAction='1', differenceHandling='該委員說明係因廠商履約實績較少而給予較低分數，其餘委員無異議')
signs('W7_第2類型_選有', [[84, 90, 86], [78, 86, 81], [63, 88, 85], [83, 91, 84], [79, 88, 84]], **KEEP)
x = signs('W8_第1類型_七委員二缺席_選無', [[84, 82, 76, 80], [1] * 4, [90, 86, 75, 88], [1] * 4, [83, 84, 91, 82], [86, 83, 79, 81], [88, 84, 82, 81]], differenceHandling='委員5說明評分理由，經討論並無偏頗，對廠商名次亦無影響')
x['members'][1].update(present=False); x['members'][3].update(present=False)
signs('W9_情徵很多', [[60 + (i * 17 + v * 29) % 38 for v in range(5)] for i in range(9)], **dict(KEEP, threshold=70))
DRAW = [[90, 90, 80]] * 5
signs('W10_同分_逕行抽籤', DRAW, tieRule=1, tieMethod='抽籤', tieWinner=1, drawLimitConfirmed=True, differenceHandling='已逐一討論')
signs('W11_同分_比配分最高項目後抽籤', DRAW, tieRule=2, tieMethod='抽籤', tieWinner=0, differenceHandling='已逐一討論')
signs('W12_同分_比獲評第一人數', [[90, 89, 85]] * 3 + [[85, 90, 89], [85, 89, 90]], tieRule=3, differenceHandling='已逐一討論')
x = copy.deepcopy(sc['W3_5委員3廠商_第二輪']); x['round2'] = [[r[0]] * len(r) for r in x['round2']]; x['tieWinner'] = 0; sc['W13_第二輪仍同分抽籤'] = x
sc['W14_11家同分'] = json.load(open(HERE + '/chrome_v0310/11家同分.json', encoding='utf-8'))
json.dump(sc, open(OUT + '/scenarios.json', 'w', encoding='utf-8'), ensure_ascii=False)
js = r"""const fs=require('fs'),J=n=>require(process.argv[1]+'/../../js/'+n+'.js');const O=process.argv[2]+'/';
const C=J('calc'),F=J('findings'),S=J('summary'),M=J('minutes'),T=J('templates');const a=JSON.parse(fs.readFileSync(O+'scenarios.json','utf8'));
for(const k in a){const c=a[k],e=C.validate(c),r=e.length?null:C.compute(c),b=e.concat(r?F.blockers(c,r,'minutes'):[]);if(b.length)throw k+b;
fs.writeFileSync(O+k+'_總表.docx',S.build(T.summary,c,r));fs.writeFileSync(O+k+'_紀錄.docx',M.build(T.minutes,c,r));}"""
subprocess.run(['node', '-e', js, HERE.replace('\\', '/'), OUT.replace('\\', '/')], check=True)
w = win32com.client.DispatchEx('Word.Application'); w.Visible = False; w.DisplayAlerts = 0
try:
    for f in sorted(glob.glob(OUT + '/W*.docx')):
        f = os.path.abspath(f)
        d = w.Documents.Open(f, ReadOnly=True, AddToRecentFiles=False); d.ExportAsFixedFormat(f[:-5] + '.pdf', 17); d.Close(0)
        p = fitz.open(f[:-5] + '.pdf')
        for i, pg in enumerate(p): pg.get_pixmap(dpi=80).save('%s_p%d.png' % (f[:-5], i + 1))
        print(os.path.basename(f), len(p), '頁；各頁字數', [len(x.get_text().strip()) for x in p])
finally:
    w.Quit(0)
# 拼圖方便逐頁看：每張最多 3 頁
for f in sorted(glob.glob(OUT + '/W*.pdf')):
    p = fitz.open(f)
    for s in range(0, len(p), 3):
        g = fitz.open(); W = p[0].rect.width; Hh = p[0].rect.height; q = g.new_page(width=W * min(3, len(p) - s), height=Hh)
        for k in range(s, min(s + 3, len(p))): q.show_pdf_page(fitz.Rect((k - s) * W, 0, (k - s + 1) * W, Hh), p, k)
        q.get_pixmap(dpi=85).save('%s_拼%d.png' % (f[:-4], s // 3 + 1))
