# -*- coding: utf-8 -*-
"""以 Chromium 實際操作畫面。伺服器只綁 127.0.0.1，結束即關閉。輸出放 test/session/ui/。"""
import copy, functools, http.server, json, os, threading
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = HERE + '/ui'; os.makedirs(OUT, exist_ok=True)
cases = json.load(open(HERE + '/cases.json', encoding='utf-8'))


class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/index.html' % srv.server_address[1]
say = lambda *a: print(*a, flush=True)


def head(t): say('\n=== ' + t)


with sync_playwright() as pw:
    br = pw.chromium.launch()
    say('Chromium', br.version, URL)
    ctx = br.new_context(viewport={'width': 1280, 'height': 900}, accept_downloads=True)
    pg = ctx.new_page(); errs = []; dialogs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('dialog', lambda d: (dialogs.append(d.type + ':' + d.message), d.accept()))
    F = lambda p: pg.locator('[data-p="%s"]' % p)
    val = lambda p: F(p).input_value()

    def load(cs, name='tmp'):
        pg.goto(URL)
        pg.set_input_files('#file', files=[dict(name=name + '.json', mimeType='application/json',
                                               buffer=(cs if isinstance(cs, str) else json.dumps(cs, ensure_ascii=False)).encode('utf-8'))])
        pg.wait_for_timeout(150)

    def st():
        return dict(總表=pg.locator('#dl-summary').is_enabled(), 紀錄=pg.locator('#dl-minutes').is_enabled(),
                    結果=[x.replace('\n', '／') for x in pg.locator('#result .bad, #result .ok').all_inner_texts()])

    def r2():
        return [t.replace('\t', '|').replace('\n', ' ') for t in pg.locator('#round2box tr:first-child').all_inner_texts()][:1], \
               pg.eval_on_selector_all('#round2box input', 'a=>a.map(e=>e.dataset.p.slice(7)+"="+e.value)')

    focus = lambda: pg.evaluate('document.activeElement.dataset.p||document.activeElement.id||document.activeElement.tagName')

    def save(sel, name):
        with pg.expect_download() as d: pg.click(sel)
        d.value.save_as(OUT + '/' + name); return d.value.suggested_filename

    head('U1 空白表單、預設值')
    pg.goto(URL); say(st()); say('預設及格分數', val('threshold')); pg.screenshot(path=OUT + '/U1_空白.png', full_page=True)

    head('U2 打字與游標')
    F('caseName').click(); pg.keyboard.type('虛構測試案', delay=10); say('案名連打', val('caseName'), focus())
    F('members.0.name').click(); pg.keyboard.type('趙虛一', delay=10); say('姓名打字中', focus())
    pg.keyboard.press('Tab'); say('姓名填完按 Tab 後焦點', focus())
    F('members.1.name').click(); pg.keyboard.type('錢虛二'); F('members.2.name').click(); say('姓名填完用滑鼠點下一格後焦點', focus())
    pg.keyboard.type('孫虛三'); say('  直接接著打字，第三位姓名 =', repr(val('members.2.name')))
    F('vendors.0.name').click(); pg.keyboard.type('日光虛構'); pg.keyboard.press('Tab'); say('廠商名稱 Tab 後焦點', focus())
    F('vendors.0.price').click(); pg.keyboard.type('4,800,000'); say('標價打 4,800,000 得到', repr(val('vendors.0.price')))
    F('vendors.1.name').click(); pg.keyboard.type('月影虛構')
    b = pg.locator('[data-add="vendors"]').bounding_box(); pg.mouse.move(b['x'] + 9, b['y'] + 9); pg.mouse.down(); pg.wait_for_timeout(60); pg.mouse.up()
    say('填完名稱直接按「增加一列」，廠商列數（原 3，應 4）', pg.locator('[data-remove^="vendors"]').count())
    F('items.0.max').click(); pg.keyboard.press('Control+a'); pg.keyboard.type('60'); pg.keyboard.press('Tab'); say('配分 Tab 後焦點', focus())
    F('scores.0.0.0').click(); pg.keyboard.type('45.5'); say('分數', val('scores.0.0.0'), focus()); pg.keyboard.press('Tab'); say('分數 Tab 後焦點', focus())
    F('scores.0.0.0').click(); pg.mouse.wheel(0, 300); pg.wait_for_timeout(200); say('游標停在分數格時滾滑鼠，分數', val('scores.0.0.0'))
    pg.reload(); say('有未匯出資料時重新整理，跳出的提醒', dialogs)

    head('U3 第二輪完整操作、第二輪打字游標')
    a1 = copy.deepcopy(cases[0]); a1['round2'] = []; a1['tieMethod'] = ''; a1['majorityPassed'] = False
    load(a1); say('同分未處理', st()); F('tieMethod').select_option('再綜合評選')
    seq = [s for s in r2()[1]]
    full = cases[0]['round2']
    F('round2.0.0.0').click()
    for s in seq:
        m, v, i = map(int, s.split('=')[0].split('.'))
        if focus() != 'round2.%d.%d.%d' % (m, v, i): say('  ★焦點跑掉', s, focus())
        pg.keyboard.type(str(full[m][v][i])); pg.keyboard.press('Tab')
    say('第二輪填完', st()); F('majorityPassed').check(); say('勾選過半數', st())
    say(save('#dl-summary', 'U3_總表.docx'), save('#dl-minutes', 'U3_紀錄.docx'))
    pg.screenshot(path=OUT + '/U3_第二輪.png', full_page=True)
    F('round2.0.0.0').fill('41'); say('第二輪超過配分', st()); F('round2.0.0.0').fill(''); say('第二輪漏填', st())

    head('U4 填完第二輪後改第一輪（同分關係不變）')
    load(cases[0]); say('改前', st())
    F('scores.0.2.2').fill('4'); say('改丙一項分數後', st(), '方式=', repr(val('tieMethod')), '過半數=', F('majorityPassed').is_checked())
    F('tieMethod').select_option('再綜合評選'); say('重新選「再行綜合評選」後', st()); say('第二輪欄位', r2())
    F('majorityPassed').check(); say('只重勾過半數', st()); pg.screenshot(path=OUT + '/U4_舊第二輪分數.png', full_page=True)

    head('U5 改第一輪使同分名單改變（日光、月影 → 日光、星河）')
    load(cases[0])
    for m in range(5):
        for i in range(3):
            a = val('scores.%d.0.%d' % (m, i)); b = val('scores.%d.2.%d' % (m, i))
            F('scores.%d.2.%d' % (m, i)).fill(val('scores.%d.1.%d' % (m, i))); F('scores.%d.1.%d' % (m, i)).fill(b)
    F('tieMethod').select_option('再綜合評選'); say(r2()[0], r2()[1][:6]); say(st())

    head('U5b 同分名單由兩家變三家')
    c = copy.deepcopy(cases[10]); c['scores'] = [[r[0], r[1], [30, 30, 10], [30, 30, 10]] for r in c['scores']]
    c['round2'] = [[r[0], r[1], None, None] for r in c['round2']]; load(c); say('改前', st())
    for m in range(5):
        for i, x in enumerate(c['scores'][m][0]): F('scores.%d.2.%d' % (m, i)).fill(str(x))
    F('tieMethod').select_option('再綜合評選'); say(r2()[0], r2()[1][:9]); say(st())

    head('U6 改出席：第 4 位（內派）改缺席，同分不變')
    load(cases[10]); say('改前', st()); F('members.3.present').uncheck(); say('改缺席', st())
    F('tieMethod').select_option('再綜合評選'); say('重選後第二輪', len(r2()[1]), '格', st())
    F('members.3.present').check(); say('改回出席', st()); F('tieMethod').select_option('再綜合評選'); say('重選後', len(r2()[1]), '格', st())

    head('U7 抽籤結果是否殘留')
    load(cases[2]); say('原本', st(), val('tieWinner')); F('round2.0.0.0').fill('39'); say('改第二輪後', st())
    load(cases[2]); F('scores.0.2.2').fill('4'); F('tieMethod').select_option('再綜合評選'); say('改第一輪後抽籤欄', repr(val('tieWinner')), st())

    head('U8 刪除廠商（索引 1，同分為 0、2）')
    load(cases[9]); before = r2()
    pg.click('[data-remove="vendors:1"]'); say('刪後第一輪表頭', pg.locator('#form table tr:first-child').all_inner_texts()[3])
    F('tieMethod').select_option('再綜合評選'); after = r2()
    say('刪前', before[0], before[1][:6]); say('刪後', after[0], after[1][:6])
    v = lambda x: [s.split('=')[1] for s in x[1]]; say('第二輪數值順序不變：', v(before) == v(after), st())

    head('U9 刪除委員（第 2 位）')
    c = cases[9]; load(c); pg.click('[data-remove="members:1"]')
    say('擋下', st()); pg.click('[data-add="members"]'); F('members.4.name').fill('新虛五'); F('members.4.type').select_option('外聘'); F('caseName').click()
    want = [c['scores'][m][vi][i] for m in (0, 2, 3, 4) for i in range(3) for vi in range(3)]
    got = [float(val('scores.%d.%d.%d' % (m, vi, i))) for m in range(4) for i in range(3) for vi in range(3)]
    say('其餘委員第一輪分數正確', want == got, '新委員欄位空白', all(val('scores.4.%d.%d' % (vi, i)) == '' for vi in range(3) for i in range(3)))
    for vi in range(3):
        for i in range(3): F('scores.4.%d.%d' % (vi, i)).fill(str(c['scores'][1][vi][i]))
    F('tieMethod').select_option('再綜合評選'); x = r2()[1]
    want = {'%d.%d.%d' % (nm, vi, i): c['round2'][m][vi][i] for nm, m in enumerate((0, 2, 3, 4)) for vi in (0, 2) for i in range(3)}
    got = dict(s.split('=') for s in x)
    say('其餘委員第二輪分數正確', all(float(got[k]) == w for k, w in want.items()), '新委員第二輪', [got[k] for k in got if k[0] == '4'], st())

    head('U10 刪除評選項目（第 1 項），再補一項')
    c = copy.deepcopy(cases[0])
    for t in ('scores', 'round2'):
        c[t] = [[None if t == 'round2' and v == 2 else [20 + m, 30 + v, 20 + m] for v in range(3)] for m in range(5)]
    load(c); pg.click('[data-remove="items:0"]'); say(st())
    pg.click('[data-add="items"]'); F('items.2.name').fill('新項目'); pg.keyboard.press('Tab'); F('items.2.max').fill('40'); F('caseName').click()
    say('第一輪委員1', [val('scores.0.%d.%d' % (vi, i)) for vi in range(3) for i in range(3)], '（應為 30,20,空／31,20,空／32,20,空）')
    for m in range(5):
        for vi in range(3): F('scores.%d.%d.2' % (m, vi)).fill(str(40 - vi if vi < 2 else 10))
    say(st()); F('tieMethod').select_option('再綜合評選'); say(r2()[1][:6], '（應為 日光30 月影31／20 20／空 空）')

    head('U11 匯出再匯入')
    load(a1); F('tieMethod').select_option('再綜合評選'); F('round2.3.1.2').fill('7')
    say(save('#save', 'U11_第一次匯出.json')); s1 = open(OUT + '/U11_第一次匯出.json', encoding='utf-8').read()
    load(s1); save('#save', 'U11_第二次匯出.json'); s2 = open(OUT + '/U11_第二次匯出.json', encoding='utf-8').read()
    say('半填狀態兩次匯出相同', json.loads(s1) == json.loads(s2), [x for x in r2()[1] if not x.endswith('=')])
    F('round2.0.0.0').fill('12'); say('續填', val('round2.0.0.0'))
    load(cases[2]); save('#save', 'x.json'); load(open(OUT + '/x.json', encoding='utf-8').read()); say('完成案件再匯入', st(), val('tieWinner'))
    os.remove(OUT + '/x.json')

    head('U12 不良檔案')
    for n, t in [('非 JSON', '你好'), ('空物件', '{}'), ('null', 'null'), ('委員為 null', json.dumps(dict(members=[None], vendors=[], items=[]))), ('含 BOM', '\ufeff' + json.dumps(cases[0]))]:
        dialogs.clear(); load(t); say(n, dialogs, '案名', repr(val('caseName')))
    F('caseName').fill('尚未匯出的新案'); dialogs.clear()
    pg.set_input_files('#file', files=[dict(name='a.json', mimeType='application/json', buffer=json.dumps(cases[1]).encode())]); pg.wait_for_timeout(150)
    say('已有資料時匯入另一檔，提醒', dialogs, '案名變', val('caseName'))

    head('U13 該擋未擋')
    for n, k, v in [('未勾逐項討論', 'discussed', False), ('未選明顯差異', 'hasDifference', ''), ('有不同意見未填內容', 'hasDissent', 'yes'),
                    ('未勾過半數', 'majorityPassed', False), ('未勾資格審查', 'templateConfirmed', False), ('散會早於開會', 'endTime', '08:00'), ('地點空白', 'place', ''), ('未填日期', 'date', '')]:
        c = copy.deepcopy(cases[0]); c[k] = v; load(c); say(n, st())
    c = copy.deepcopy(cases[0]); c['vendors'][0]['price'] = ''; load(c); say('標價空白', st())
    load(cases[7]); say('第二輪全部未及格', st())
    load(cases[6]); say('第二輪一家未及格', st()); say(pg.locator('#result').inner_text())
    pg.locator('#result').screenshot(path=OUT + '/U13_第二輪未及格結果.png')
    c = copy.deepcopy(cases[0]); c['tieMethod'] = '抽籤'; c['tieWinner'] = 0; c['round2'] = []; load(c); say('規則 1 直接抽籤', st())

    head('U14 詢答事項從畫面輸入，下載紀錄')
    load(cases[0]); F('qa').fill('經各委員詢問後，廠商答覆可配合辦理。\n拾陸號道路由廠商負責維護。'); say(st()); save('#dl-minutes', 'U14_詢答蓋掉結果.docx')
    say('\n頁面錯誤', errs)
    br.close()
srv.shutdown(); srv.server_close(); say('伺服器已關閉')
