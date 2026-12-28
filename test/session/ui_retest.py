# -*- coding: utf-8 -*-
"""v0.1.5 複測：H1 紀錄蓋字、H2 舊第二輪分數、H3 打字跳掉，以及相關功能有無改壞。輸出在 ui_v015/。"""
import copy, functools, http.server, json, os, threading
import fitz, win32com.client
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = os.path.join(HERE, os.environ.get('UI_OUT', 'ui_v015')); os.makedirs(OUT, exist_ok=True)
cases = json.load(open(HERE + '/cases.json', encoding='utf-8')); [x.update({k: x[k] or '已逐一討論' for k in ('differenceHandling', 'differenceHandling2')}) for x in cases[:11]]  # v0.3.0：有情徵須填討論情形
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/index.html' % srv.server_address[1]
bad = []
def ok(name, cond, info=''):
    print('通過' if cond else '★失敗', name, info, flush=True)
    if not cond: bad.append(name)
QA = ['經各委員詢問後，廠商答覆可配合辦理。', '拾陸號道路由廠商負責維護。', '□無其他意見', '拾伍、第二點說明']
with sync_playwright() as pw:
    br = pw.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900}); pg.set_default_timeout(5000)
    errs, dlg, answer = [], [], [True]
    pg.add_init_script("document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='section[hidden]{display:block!important}table.off:not([hidden]){display:table!important}';document.head.append(s)})")  # 四步驟全部攤開
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: d.accept() if d.type == 'beforeunload' else (dlg.append(d.type), d.accept() if answer[0] else d.dismiss()))
    F = lambda p: pg.locator('[data-p="%s"]' % p)
    val = lambda p: F(p).input_value()
    focus = lambda: pg.evaluate('document.activeElement.dataset.p||document.activeElement.tagName')
    key = pg.keyboard
    r2 = lambda: pg.eval_on_selector_all('#round2box [data-p^="round2."]', 'a=>a.map(e=>e.value)')
    dl = lambda: (pg.locator('#dl-summary').is_enabled(), pg.locator('#dl-minutes').is_enabled())
    def load(cs):
        pg.goto(URL); dlg.clear(); answer[0] = True
        pg.set_input_files('#file', files=[dict(name='a.json', mimeType='application/json', buffer=json.dumps(cs).encode())]); pg.wait_for_timeout(120)
    def again(): dlg.clear(); F('tieMethod').select_option('再綜合評選')
    def save(sel, n):
        with pg.expect_download() as d: pg.click(sel)
        d.value.save_as(OUT + '/' + n)

    print('--- H3 打字')
    pg.goto(URL)
    F('members.0.name').click(); key.type('趙虛一'); key.press('Tab'); ok('姓名 Tab 到下一欄', focus() == 'members.0.type', focus())
    F('members.1.name').click(); key.type('錢虛二'); F('members.2.name').click(); key.type('孫虛三'); ok('滑鼠點下一格接著打字', val('members.2.name') == '孫虛三')
    F('vendors.0.name').click(); key.type('日光虛構'); key.press('Tab'); key.type('4800000'); ok('廠商名稱 Tab 後直接打標價', val('vendors.0.price') == '4800000')
    F('items.0.name').click(); key.type('履約能力'); key.press('Tab'); key.press('Control+a'); key.type('60'); key.press('Tab'); ok('項目名稱、配分連續輸入', val('items.0.max') == '60' and focus() != 'BODY', focus())
    F('vendors.1.name').click(); key.type('月影虛構'); pg.locator('[data-add="vendors"]').scroll_into_view_if_needed(); b = pg.locator('[data-add="vendors"]').bounding_box()
    pg.mouse.move(b['x'] + 9, b['y'] + 9); pg.mouse.down(); pg.wait_for_timeout(60); pg.mouse.up()
    ok('增加一列按一次就有效', pg.locator('[data-remove^="vendors"]').count() == 4)
    t = pg.locator('[data-member="0"]').inner_text(); ok('評分表名稱同步', all(x in t for x in ('趙虛一', '日光虛構', '月影虛構', '履約能力（60）')), repr(t))
    F('vendors.0.name').fill('<b>A&B</b>'); ok('特殊符號以文字顯示', '<b>A&B</b>' in pg.locator('[data-member="0"]').inner_text() and pg.locator('#form b').count() == 0)
    F('members.1.present').uncheck(); ok('缺席即隱藏評分表', not pg.locator('[data-member="1"]').is_visible())
    F('members.1.present').check(); ok('改回出席即顯示', pg.locator('[data-member="1"]').is_visible())

    print('--- H2 舊第二輪分數')
    c = cases[0]
    load(c); ok('完成案件匯入可下載、不詢問', dl() == (True, True) and not dlg)
    F('scores.0.2.2').fill('4'); ok('改分後擋下載', dl() == (False, False))
    again(); ok('名單相同：詢問，選保留', dlg == ['confirm'] and '' not in r2() and dl() == (True, False), dlg)
    load(c); F('scores.0.2.2').fill('4'); answer[0] = False; again(); ok('名單相同：詢問，選清空', dlg == ['confirm'] and set(r2()) == {''} and dl() == (False, False))
    load(c); F('scores.0.2.2').fill('4'); save('#save', '改到一半.json'); load(json.load(open(OUT + '/改到一半.json', encoding='utf-8'))); again(); ok('改到一半匯出再匯入仍會詢問', dlg == ['confirm'])
    load(c)
    for m in range(5):
        for i in range(3):
            x, y = val('scores.%d.1.%d' % (m, i)), val('scores.%d.2.%d' % (m, i)); F('scores.%d.2.%d' % (m, i)).fill(x); F('scores.%d.1.%d' % (m, i)).fill(y)
    again(); ok('同分名單換人：全部清空', dlg == ['alert'] and len(r2()) == 30 and set(r2()) == {''}, dlg)
    c3 = copy.deepcopy(cases[10]); c3['scores'] = [[r[0], r[1], [30, 30, 10], [30, 30, 10]] for r in c3['scores']]; c3['round2'] = [[r[0], r[1], None, None] for r in c3['round2']]
    load(c3)
    for m in range(5):
        for i, x in enumerate(c3['scores'][m][0]): F('scores.%d.2.%d' % (m, i)).fill(str(x))
    again(); ok('兩家變三家：全部清空', dlg == ['alert'] and len(r2()) == 45 and set(r2()) == {''}, dlg)
    load(cases[10]); F('members.3.present').uncheck(); again(); ok('一人改缺席：全部清空', dlg == ['alert'] and len(r2()) == 48 and set(r2()) == {''}, dlg)
    F('members.3.present').check(); again(); ok('再改回出席：舊分數不會回來', not dlg and len(r2()) == 60 and set(r2()) == {''}, dlg)
    load(cases[2]); F('scores.0.2.2').fill('4'); again(); ok('抽籤結果仍會清除', val('tieWinner') == '' and dl() == (False, False))
    load(c); before = r2(); F('tieMethod').select_option('抽籤'); again(); ok('第一輪沒改只切換方式：不詢問、分數在', not dlg and r2() == before, dlg)

    print('--- 刪除')
    load(cases[9]); before = r2(); pg.click('[data-remove="vendors:1"]'); again(); ok('刪非同分廠商：情徵改變，有無須重選', val('hasDifference') == '' and not dl()[0]); F('hasDifference').select_option('no'); ok('刪非同分廠商：保留且不錯位', r2() == before and dl()[0], dlg)
    load(cases[10]); pg.click('[data-remove="members:3"]'); ok('刪委員後不足 5 人擋下', dl() == (False, False))
    pg.click('[data-add="members"]'); F('members.4.name').fill('新虛五')
    want = [cases[10]['scores'][m][v][i] for m in (0, 1, 2, 4) for v in range(4) for i in range(3)]
    ok('刪委員：第一輪不錯位', want == [float(val('scores.%d.%d.%d' % (m, v, i))) for m in range(4) for v in range(4) for i in range(3)])
    for v in range(4):
        for i in range(3): F('scores.4.%d.%d' % (v, i)).fill(str(cases[10]['scores'][0][v][i]))
    again(); ok('刪出席委員：第二輪重評', set(r2()) == {''} and len(r2()) == 60, dlg)
    k = 0
    for m in range(5):
        for i in range(3):
            for v in range(4): F('round2.%d.%d.%d' % (m, v, i)).fill(str(cases[10]['round2'][0][v][i]))
    ok('第二輪記事也清空並擋下', dl() == (False, False) and not F('discussed2').is_checked() and val('hasDifference2') == '')
    F('discussed2').check(); F('hasDifference2').select_option('no'); F('hasInitialDifference2').select_option('no')
    F('majorityPassed').check(); ok('重填後可下載', dl() == (True, True)); pg.screenshot(path=OUT + '/重評完成.png', full_page=True)

    print('--- H1 詢答事項')
    load(c); F('qa').fill('\n'.join(QA)); pg.click('[data-kind="minutes"]'); save('#dl-minutes', '詢答.docx'); pg.click('[data-kind="summary"]'); save('#dl-summary', '總表.docx')
    ok('頁面沒有錯誤', not errs, errs); br.close()
srv.shutdown(); srv.server_close()

w = win32com.client.DispatchEx('Word.Application'); w.Visible = False; w.DisplayAlerts = 0
try:
    for n in ('詢答', '總表'):
        d = w.Documents.Open(os.path.join(OUT, n + '.docx'), ReadOnly=True, AddToRecentFiles=False)
        if n == '詢答': paras = [p.Range.Text.strip() for p in d.Paragraphs]
        d.ExportAsFixedFormat(os.path.join(OUT, n + '.pdf'), 17); d.Close(0)
finally: w.Quit(0)
i = paras.index('拾叁、廠商詢答事項：')
ok('詢答內容原樣在拾叁之下', paras[i + 1:i + 5] == QA, paras[i + 1:i + 5])
ok('評選結果已填、無範本空白', sum(p.startswith('經各委員依據') and '439（平均87.80分）' in p for p in paras) == 1 and not any('○' in p for p in paras))
ok('散會時間正確', '拾陸、散會（上午11時45分）。' in paras)
p = fitz.open(OUT + '/詢答.pdf'); g = fitz.open(); W, Hh = p[0].rect.width, p[0].rect.height; q = g.new_page(width=W * len(p), height=Hh)
for k in range(len(p)): q.show_pdf_page(fitz.Rect(k * W, 0, (k + 1) * W, Hh), p, k)
q.get_pixmap(dpi=85).save(OUT + '/詢答_拼.png')
print('失敗', len(bad), bad)
