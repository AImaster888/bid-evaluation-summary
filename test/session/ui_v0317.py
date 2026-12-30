# -*- coding: utf-8 -*-
"""v0.3.17：步驟檢核、評分即時檢核、輸出檢核、Enter 跳格、決議文字。資料一律虛構。"""
import copy, json, os, pathlib, sys
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); URL = pathlib.Path(HERE, '../../index.html').resolve().as_uri(); bad = 0
base = json.load(open(HERE + '/../case_3外2內.json', encoding='utf-8-sig'))
def ok(n, c, i=''):
    global bad; bad += not c; print('通過' if c else '★失敗', n, i if not c else '')
with sync_playwright() as pw:
    b = pw.chromium.launch(); g = b.new_page(); g.set_default_timeout(4000); g.on('dialog', lambda d: d.accept()); err = []; g.on('pageerror', lambda e: err.append(str(e)))
    def load(c):
        g.goto(URL); g.set_input_files('#file', files=[dict(name='a.json', mimeType='application/json', buffer=json.dumps(c).encode())]); g.wait_for_timeout(150)
    F = lambda p: g.locator('[data-p="%s"]' % p); go = lambda n: g.click('[data-go="%d"]' % n)
    st = lambda: g.eval_on_selector_all('[data-go] small', 'e => e.map(x => x.textContent)'); focus = lambda: g.evaluate("document.activeElement.dataset.p || document.activeElement.id")
    wrong = lambda p: F(p).get_attribute('aria-invalid') == 'true'; why = lambda p: F(p).evaluate("e => (e.nextElementSibling || {}).textContent || ''")
    tab = lambda i: g.inner_text('[data-member-tab="%d"]' % i); total = lambda m, v: g.inner_text('[data-sum="%d.%d"]' % (m, v))

    print('--- 步驟檢核')
    c = copy.deepcopy(base); c.update(agency='', date='', place='', recorder='', staff=[]); c['scores'][0][0][0] = ''; load(c)
    ok('分數未填妥時，第 1 步仍列出 5 項缺漏', st()[0] == '還缺 5 項', st())
    ok('第 3 步不提早顯示完成', st()[2] == '待前面步驟完成', st())
    for t, p in (('機關名稱', 'agency'), ('會議日期', 'date'), ('會議地點', 'place'), ('紀錄人員', 'recorder'), ('工作小組', 'staff')):
        go(1); g.locator('#todo button', has_text=t).click(); ok('點選跳到' + t, focus() == p, focus())
    load(base); ok('資料齊全時四步都完成', st() == ['完成', '完成', '完成', '可以輸出'], st())

    print('--- 評分即時檢核'); go(2); P = 'scores.0.0.0'
    for v, t in (('999', '超過配分'), ('-5', '負'), ('1.234', '小數'), ('', '未填')):
        F(P).fill(v); g.keyboard.press('Tab'); ok('輸入「%s」標紅並說明' % v, wrong(P) and t in why(P), why(P)); ok('  不打勾、不顯示合計與序位', '✓' not in tab(0) and total(0, 0) == '' and '（' not in total(0, 1), (tab(0), total(0, 0), total(0, 1)))
    F(P).click(); g.keyboard.press('Control+a'); g.keyboard.type('e'); ok('格式錯誤標紅', wrong(P) and '數字' in why(P), why(P))
    F(P).fill(''); F(P).fill('0'); ok('0 分不標紅，只提示確認', not wrong(P) and '0 分' in why(P) and '✓' in tab(0) and total(0, 0) != '', why(P))
    F(P).fill('20'); ok('改正後恢復', not wrong(P) and why(P) == '' and '✓' in tab(0))
    g.goto(URL); go(2); ok('空白新案件不會整片標紅', g.locator('[aria-invalid="true"]').count() == 0)
    g.click('#next-member'); g.click('[data-member-tab="0"]'); ok('離開該委員後，未填格標紅', g.locator('[data-member="0"] [aria-invalid="true"]').count() == 15, g.locator('[data-member="0"] [aria-invalid="true"]').count())

    print('--- 輸出檢核')
    def out(c):
        load(c); go(4); s = g.is_enabled('#dl-summary'), g.is_enabled('#pdf'); g.click('[data-kind="minutes"]'); return s + (g.is_enabled('#dl-minutes'), g.is_enabled('#pdf'))
    c = copy.deepcopy(base)
    for m in c['members']: m['title'] = '委員'
    ok('沒有主持人：兩份都不能輸出', out(c) == (False,) * 4)
    c['members'][1]['title'] = '主席'; ok('有代理主席：兩份都能輸出', out(c) == (True,) * 4)
    c['members'][1]['present'] = False; ok('代理主席缺席：兩份都不能輸出', out(c) == (False,) * 4)
    c = copy.deepcopy(base); c['members'][1]['title'] = c['members'][0]['title'] = '召集人'; ok('兩位召集人：兩份都不能輸出', out(c) == (False,) * 4)
    c = copy.deepcopy(base); c.update(place='', recorder='', staff=[], endTime='', hasDissent='', templateConfirmed=False, majorityPassed=False); ok('只缺紀錄欄位：總表可輸出、紀錄不行', out(c) == (True, True, False, False))

    print('--- Enter 跳格'); load(base); go(2); F(P).click(); nv, ni = len(base['vendors']), len(base['items'])
    g.keyboard.press('Enter'); ok('Enter 到下一格', focus() == 'scores.0.1.0', focus()); g.keyboard.type('21'); ok('直接打字會取代舊分數', F('scores.0.1.0').input_value() == '21', F('scores.0.1.0').input_value())
    g.keyboard.press('Shift+Enter'); ok('Shift+Enter 回上一格', focus() == P, focus()); g.keyboard.press('Shift+Enter'); ok('第一格再往前不動', focus() == P, focus())
    F('scores.0.%d.%d' % (nv - 1, ni - 1)).click(); g.keyboard.press('Enter'); ok('最後一格 Enter 到「下一位委員」', focus() == 'next-member', focus())
    g.keyboard.press('Enter'); ok('再按 Enter 進入下一位委員第一格', focus() == 'scores.1.0.0', focus())
    ok('頁面沒有錯誤', not err, err); b.close()
print('失敗', bad); sys.exit(bool(bad))
