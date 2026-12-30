# -*- coding: utf-8 -*-
"""v0.2.0 四步驟流程：從空白填到輸出 Word／PDF、跳回欄位、離開提醒。以 file:// 直接開啟，不經伺服器。輸出 ui_v020/。"""
import json, os, pathlib, re, fitz, docx
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE)); OUT = HERE + '/ui_v030'; os.makedirs(OUT, exist_ok=True)
URL = pathlib.Path(ROOT, 'index.html').as_uri(); cases = json.load(open(HERE + '/cases.json', encoding='utf-8')); [x.update({k: x[k] or '已逐一討論' for k in ('differenceHandling', 'differenceHandling2')}) for x in cases[:11]]; sc = json.load(open(HERE + '/word_v038/scenarios.json', encoding='utf-8')); bad = []
def ok(n, c, i=''):
    print('通過' if c else '★失敗', n, i, flush=True)
    if not c: bad.append(n)
squash = lambda s: re.sub(r'\s', '', s)
with sync_playwright() as pw:
    br = pw.chromium.launch(); cx = br.new_context(viewport={'width': 1280, 'height': 900}); pg = cx.new_page(); pg.set_default_timeout(5000)
    errs, dlg, ans = [], [], [True]; pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: (dlg.append(d.type), d.accept() if ans[0] else d.dismiss()))
    F = lambda p: pg.locator('[data-p="%s"]' % p); go = lambda n: pg.click('[data-go="%d"]' % n); key = pg.keyboard
    states = lambda: pg.locator('[data-go] small').all_inner_texts(); focus = lambda: pg.evaluate('document.activeElement.dataset.p||document.activeElement.id')
    def load(cs):
        ans[0] = True; pg.goto(URL); pg.set_input_files('#file', files=[dict(name='a.json', mimeType='application/json', buffer=json.dumps(cs).encode())]); pg.wait_for_timeout(120)
    def save(sel, n):
        with pg.expect_download() as d: pg.click(sel)
        d.value.save_as(OUT + '/' + n); return d.value.suggested_filename
    def pdf(n):
        pg.pdf(path=OUT + '/' + n, prefer_css_page_size=True); return fitz.open(OUT + '/' + n)

    print('--- 從空白填到輸出'); c = cases[0]
    pg.goto(URL); ok('開啟只見第 1 步', F('caseName').is_visible() and not F('qa').is_visible() and pg.locator('#prev').is_disabled(), states()); pg.screenshot(path=OUT + '/步驟1.png', full_page=True)
    pg.goto(URL); ok('沒有輸入時離開不提醒', not dlg)
    for k in ('agency', 'caseName', 'date', 'startTime', 'endTime', 'place', 'recorder'): F(k).fill(c[k])
    F('staff').fill('、'.join(c['staff']))
    for i, m in enumerate(c['members']):
        F('members.%d.name' % i).fill(m['name']); F('members.%d.type' % i).select_option(m['type']); F('members.%d.job' % i).fill(m['job']); F('members.%d.title' % i).select_option(m['title'])
    for i, v in enumerate(c['vendors']): F('vendors.%d.name' % i).fill(v['name']); F('vendors.%d.price' % i).fill(str(v['price']))
    rows = lambda: pg.locator('[data-remove^="items:"]').count()
    ok('評選項目預設 5 項、配分空白', rows() == 5 and F('items.4.max').input_value() == '')
    pg.click('[data-add="items"]'); ok('可增加為 6 項', rows() == 6)
    while rows() > len(c['items']): pg.locator('[data-remove^="items:"]').last.click()
    ok('可刪減項目', rows() == len(c['items']))
    for i, it in enumerate(c['items']):
        F('items.%d.name' % i).fill(it['name']); F('items.%d.max' % i).fill(str(it['max']))
    ok('第 1 步完成', states()[0] == '完成', states()); pg.click('#next')
    F('scores.0.0.0').click()
    for m in range(5):
        for i in range(3):
            for v in range(3): key.type(str(c['scores'][m][v][i])); key.press('Tab')
        if m == 2: pg.screenshot(path=OUT + '/步驟2.png', full_page=True)
        if m < 4: assert focus() == 'next-member', focus(); key.press('Enter')
    ok('五位委員全程用鍵盤登打', all(float(F('scores.%d.%d.%d' % (m, v, i)).input_value()) == c['scores'][m][v][i] for m in range(5) for v in range(3) for i in range(3)))
    ok('總分與序位', pg.locator('[data-sum="4.0"]').inner_text() == '85（2）' and pg.locator('[data-sum="4.1"]').inner_text() == '90（1）', pg.locator('[data-member="4"] .sum').inner_text())
    F('tieMethod').select_option('再綜合評選')
    for m in range(5):
        for v in range(2):
            for i in range(3): F('round2.%d.%d.%d' % (m, v, i)).fill(str(c['round2'][m][v][i]))
    F('discussed2').check(); F('differenceHandling2').fill('已逐一討論'); F('hasDifference2').select_option('no'); F('hasInitialDifference2').select_option('no'); ok('第 2 步完成', states()[1] == '完成', states()); pg.click('#next')
    F('qa').fill('無詢答。'); F('differenceHandling').fill('已逐一討論'); F('discussed').check(); [F(k).select_option('no') for k in ('hasDifference', 'hasInitialDifference', 'hasDissent')]; F('majorityPassed').check(); pg.screenshot(path=OUT + '/步驟3.png', full_page=True); pg.click('#next')
    ok('仍缺一項：總表可預覽、紀錄列出缺項', '月影虛構' in pg.locator('#sheets').inner_text() and '還缺 1 項' in states()[3], states())
    pg.click('[data-kind="minutes"]'); ok('紀錄未齊不預覽、不能輸出', '補齊下列項目' in pg.locator('#sheets').inner_text() and pg.locator('#pdf').is_disabled() and pg.locator('#dl-minutes').is_disabled())
    pg.click('[data-jump="templateConfirmed"]'); ok('點缺項跳到欄位', focus() == 'templateConfirmed' and F('templateConfirmed').is_visible()); F('templateConfirmed').check(); go(4)
    ok('全部可以輸出', states() == ['完成', '完成', '完成', '可以輸出'], states()); pg.screenshot(path=OUT + '/步驟4_紀錄.png', full_page=True)

    print('--- 離開提醒')
    dlg.clear(); ans[0] = False
    try: pg.goto(URL, timeout=1500)
    except Exception: pass
    ok('未匯出就離開：提醒並可留下', dlg == ['beforeunload'] and F('caseName').input_value() == c['caseName'], dlg)
    dlg.clear(); pg.set_input_files('#file', files=[dict(name='a.json', mimeType='application/json', buffer=json.dumps(cases[1]).encode())]); pg.wait_for_timeout(150)
    ok('未匯出就匯入：提醒，取消則保留', dlg == ['confirm'] and F('caseName').input_value() == c['caseName'], dlg)
    save('#save', '案件檔.json'); mine = json.load(open(OUT + '/案件檔.json', encoding='utf-8'))
    dlg.clear(); ans[0] = True; pg.goto(URL); ok('匯出後離開不提醒', not dlg, dlg)

    print('--- 跳回每一種缺項')
    def jump(mut, path):
        x = json.loads(json.dumps(c)); mut(x); load(x); go(4); pg.click('[data-kind="minutes"]'); pg.locator('#todo button').first.click(); return focus() == path and F(path).is_visible() or print('   實際', focus())
    S = lambda **k: (lambda x: x.update(k))
    for n, mut, path in [('漏分數', lambda x: x['scores'][3][1].__setitem__(2, ''), 'scores.3.1.2'), ('第二輪漏分數', lambda x: x['round2'][4][1].__setitem__(0, ''), 'round2.4.1.0'), ('案名', S(caseName=''), 'caseName'), ('機關', S(agency=''), 'agency'),
        ('日期', S(date=''), 'date'), ('次別', S(meetingNo=0), 'meetingNo'), ('工作小組', S(staff=[]), 'staff'), ('散會', S(endTime='08:00'), 'endTime'), ('地點', S(place=''), 'place'), ('紀錄', S(recorder=''), 'recorder'), ('及格分數', S(threshold=0), 'threshold'),
        ('委員姓名', lambda x: x['members'][2].update(name=''), 'members.2.name'), ('廠商', lambda x: x['vendors'][1].update(name=''), 'vendors.1.name'), ('標價', lambda x: x['vendors'][1].update(price='1e5'), 'vendors.1.price'), ('配分', lambda x: x['items'][1].update(max=30), 'scores.0.0.1'),
        ('討論', S(discussed=False), 'discussed'), ('差異', S(hasDifference=''), 'hasDifference'), ('差異內容', S(hasDifference='yes', differenceHandling=''), 'differenceHandling'), ('差異處置', S(hasDifference='yes', differenceHandling='其他類型：甲廠'), 'differenceAction'), ('初審', S(hasInitialDifference=''), 'hasInitialDifference'), ('初審內容', S(hasInitialDifference='yes'), 'initialDifference'),
        ('第二輪討論', S(discussed2=False), 'discussed2'), ('第二輪差異內容', S(hasDifference2='yes', differenceHandling2=''), 'differenceHandling2'), ('第二輪差異處置', S(hasDifference2='yes', differenceHandling2='其他類型：甲廠'), 'differenceAction2'), ('不同意見', S(hasDissent=''), 'hasDissent'), ('不同意見內容', S(hasDissent='yes'), 'dissent'), ('過半數', S(majorityPassed=False), 'majorityPassed'),
        ('主持人', lambda x: x['members'][0].update(title='委員'), 'members.0.title'), ('抽籤確認', S(tieMethod='抽籤', tieWinner=0, round2=[]), 'drawLimitConfirmed'), ('決定方式', S(tieMethod='', round2=[]), 'tieMethod')]:
        if n == '配分': continue  # 配分錯會先列「合計須 100」，另測
        ok('跳到' + n, jump(mut, path))
    ok('跳到配分合計', jump(lambda x: x['items'][1].update(max=36), 'items.0.max'))

    print('--- 明顯差異情徵')
    w7 = sc['W7_第2類型_選有']; load(w7); go(3); t = F('hasDifference').locator('xpath=ancestor::section').inner_text()
    ok('第 3 步顯示類型、委員編號與得分', '第2類型' in t and '委員編號3（61分）' in t); pg.screenshot(path=OUT + '/步驟3_情徵.png', full_page=True)
    go(2); F('scores.2.0.0').evaluate("e=>{e.value='71';e.dispatchEvent(new Event('input',{bubbles:true}))}"); v = lambda k: F(k).input_value()
    ok('情徵消失後，有無與處置須重選，討論文字保留', (v('hasDifference'), v('differenceAction')) == ('', '') and v('differenceHandling') == w7['differenceHandling'], states())
    go(3); F('hasDifference').select_option('yes'); F('differenceAction').select_option('0'); F('majorityPassed').check(); ok('複評未寫類型即擋下', '第幾類型' in pg.locator('#todo').inner_text())
    F('differenceHandling').fill('原評選結果甲廠有第2類型差異，委員編號3評61分；該委員已複評'); go(4); ok('寫明類型但未開始複評，仍不能輸出', '開始複評' in pg.locator('#todo').inner_text() and not pg.is_enabled('#dl-summary'), states())
    print('--- 預覽、PDF 與 Word 內容比對')
    for name, cs in [('自填', mine)] + list(sc.items()):
        load(cs); go(4)
        for k, t in (('summary', '總表'), ('minutes', '紀錄')):
            pg.click('[data-kind="%s"]' % k); save('#dl-' + k, 'tmp.docx'); d = docx.Document(OUT + '/tmp.docx')
            texts = [squash(''.join(x.text or '' for x in p.iter() if x.tag.endswith('}t'))) for p in d.element.body.iter() if p.tag.endswith('}p')]
            view = [squash(x) for x in pg.locator('.sheet p').all_inner_texts()]; num = re.compile('^[一二三四五]、')
            same = [x for x in texts if x] == [y if y in texts else num.sub('', y) for y in view if y]
            p = pdf('%s_%s.pdf' % (name, t)); body = squash(''.join(x.get_text(clip=fitz.Rect(0, 0, 595, 795)) for x in p)); inpdf = all(x in body or len(x) > 60 for x in texts)
            foot = all(cs['caseName'][:8] in squash(x.get_text(clip=fitz.Rect(0, 780, 595, 842))) for x in p); sign = [i + 1 for i, x in enumerate(p) if '出席評選委員簽名' in squash(x.get_text())]
            ok('%s %s 預覽與 Word 文字相同、PDF 齊全、頁尾' % (name, t), same and inpdf and foot, (same, inpdf, foot, 'PDF', len(p), '頁，簽名在', sign))
    pg.evaluate("window.print=()=>{window.__t=document.title}"); pg.click('#pdf'); ok('PDF 預設檔名', pg.evaluate('window.__t').startswith('評選會議紀錄_虛構案'), pg.evaluate('window.__t'))
    ok('頁面沒有錯誤', not errs, errs); br.close()
os.path.exists(OUT + '/tmp.docx') and os.remove(OUT + '/tmp.docx'); print('失敗', len(bad), bad)
