# -*- coding: utf-8 -*-
"""v0.1.6 新行為的瀏覽器測試：預設分數、第二輪記事與差異提示、逕行抽籤確認。"""
import copy, functools, http.server, json, os, threading
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(os.path.dirname(HERE))
OUT = HERE + '/ui_v030'; os.makedirs(OUT, exist_ok=True)
cases = json.load(open(HERE + '/cases.json', encoding='utf-8')); [x.update({k: x[k] or '已逐一討論' for k in ('differenceHandling', 'differenceHandling2')}) for x in cases[:11]]  # v0.3.0：有情徵須填討論情形
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(H, directory=ROOT)); threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = 'http://127.0.0.1:%d/index.html' % srv.server_address[1]; bad = []
def ok(n, c, i=''):
    print('通過' if c else '★失敗', n, i)
    if not c: bad.append(n)
with sync_playwright() as pw:
    br = pw.chromium.launch(); pg = br.new_page(viewport={'width': 1280, 'height': 900}); pg.set_default_timeout(5000)
    errs = []
    pg.add_init_script("document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent='section[hidden]{display:block!important}table.off:not([hidden]){display:table!important}';document.head.append(s)})")  # 四步驟全部攤開
    pg.on('pageerror', lambda e: errs.append(str(e))); pg.on('dialog', lambda d: d.accept())
    F = lambda p: pg.locator('[data-p="%s"]' % p); dl = lambda: (pg.locator('#dl-summary').is_enabled(), pg.locator('#dl-minutes').is_enabled())
    res = lambda: pg.locator('#result').inner_text() + pg.locator('#todo').inner_text()
    def load(cs):
        pg.goto(URL); pg.set_input_files('#file', files=[dict(name='a.json', mimeType='application/json', buffer=json.dumps(cs).encode())]); pg.wait_for_timeout(120); pg.click('[data-go="4"]')
    pg.goto(URL); ok('預設及格分數 70', F('threshold').input_value() == '70')
    old = copy.deepcopy(cases[6]); [old.pop(k) for k in ('discussed2', 'hasDifference2', 'differenceHandling2', 'hasInitialDifference2', 'initialDifference2', 'drawLimitConfirmed')]
    load(old); ok('舊版案件檔可匯入，缺第二輪記事即擋下', dl() == (False, False) and res().count('再行綜合評選：') >= 3)
    ok('第二輪差異有提示', '第2類型' in pg.locator('#signs2').inner_text())
    F('discussed2').check(); F('hasInitialDifference2').select_option('no'); F('hasDifference2').select_option('no')
    ok('選「無」但有情徵、未填討論情形即擋下', dl() == (False, False) and '認定「無」也要填' in res())
    F('hasDifference2').select_option('yes'); ok('選「有」未填情形即擋下', dl() == (False, False))
    F('differenceHandling2').click(); pg.keyboard.type('第二輪討論後維持原結果'); ok('連續輸入不失焦，未選處置仍擋下', F('differenceHandling2').input_value() == '第二輪討論後維持原結果' and dl() == (False, False)); F('differenceAction2').select_option('1'); ok('選定處置後可下載', dl() == (True, True))
    pg.screenshot(path=OUT + '/第二輪記事.png', full_page=True)
    c = copy.deepcopy(cases[0]); load(c); F('tieMethod').select_option('抽籤'); F('tieWinner').select_option('0'); F('majorityPassed').check()
    ok('直接抽籤未確認即擋下', dl() == (False, False) and '3次限制' in res())
    F('drawLimitConfirmed').check(); ok('勾選後可下載', dl() == (True, True))
    F('tieWinner').select_option('1'); ok('換抽籤結果後過半數須重勾', dl() == (True, False))
    F('tieMethod').select_option('再綜合評選'); ok('第二輪不顯示 3 次限制', F('drawLimitConfirmed').count() == 0)
    F('tieMethod').select_option('抽籤'); ok('切回抽籤須重新確認', not F('drawLimitConfirmed').is_checked() and dl() == (False, False))
    F('tieWinner').select_option('0'); F('drawLimitConfirmed').check(); F('scores.0.2.2').fill('4'); F('tieMethod').select_option('抽籤'); ok('改第一輪後須重新確認', not F('drawLimitConfirmed').is_checked())
    load(cases[1]); ok('第二輪仍同分的抽籤不需 3 次限制', F('drawLimitConfirmed').count() == 0); F('tieWinner').select_option('1'); ok('第二輪後抽籤可出總表', dl()[0])
    c = copy.deepcopy(cases[0]); c.update(tieRule=3, tieMethod='', round2=[]); c['scores'][4] = copy.deepcopy(c['scores'][2]); c['scores'][3] = [c['scores'][2][0], c['scores'][2][1], c['scores'][2][2]]
    load(c); F('tieMethod').select_option('抽籤'); F('tieWinner').select_option('0'); ok('規則 3 抽籤不需 3 次限制', dl()[0] and F('drawLimitConfirmed').count() == 0)
    ok('頁面沒有錯誤', not errs, errs); br.close()
srv.shutdown(); print('失敗', len(bad), bad)
