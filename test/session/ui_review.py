# -*- coding: utf-8 -*-
"""v0.3.18：複評。5 家廠商、7 位委員、5 個項目共 175 格，資料一律虛構。OUT 可指定輸出資料夾。"""
import copy, json, os, pathlib, sys
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); URL = pathlib.Path(HERE, '../../index.html').resolve().as_uri(); OUT = os.environ.get('REVIEW_OUT', HERE + '/review'); os.makedirs(OUT, exist_ok=True); bad = 0
c = json.load(open(HERE + '/../case_3外2內.json', encoding='utf-8-sig')); names = '陳虛一 林虛二 黃虛三 張虛四 李虛五 王虛六 吳虛七'.split()
c.update(caseName='虛構複評測試案', threshold=70, hasDifference='', differenceHandling='', differenceAction='', discussed=True, hasInitialDifference='no', majorityPassed=True, tieMethod='', tieWinner='')
c['items'] = [dict(name=n, max=m) for n, m in zip('履約能力 執行計畫 價格 品質管理 簡報答詢'.split(), (30, 25, 20, 15, 10))]
c['members'] = [dict(name=n, type='外聘' if i < 4 else '內派', job='虛構職業', title='委員' if i else '召集人', present=True) for i, n in enumerate(names)]
c['vendors'] = [dict(name='%s測試有限公司' % x, price=5000000 - 100000 * i) for i, x in enumerate('甲乙丙丁戊')]
SP = {90: [27, 23, 18, 13, 9], 84: [25, 21, 17, 13, 8], 80: [24, 20, 16, 12, 8], 76: [23, 19, 15, 11, 8], 72: [22, 18, 14, 11, 7], 55: [15, 14, 11, 9, 6], 78: [23, 20, 15, 12, 8]}
row = [80, 84, 76, 72, 55]; c['scores'] = [[list(SP[t]) for t in row] for _ in names]; c['scores'][2][0] = list(SP[55]); c['scores'][2][4] = list(SP[72])  # 委員 3 對甲、戊評分與他人差距大
def ok(n, x, i=''):
    global bad; bad += not x; print('通過' if x else '★失敗', n, i if not x else '')
with sync_playwright() as pw:
    b = pw.chromium.launch(); g = b.new_page(viewport=dict(width=1100, height=900)); g.set_default_timeout(4000); err = []; msg = []; g.on('pageerror', lambda e: err.append(str(e))); g.on('dialog', lambda d: (msg.append(d.message), d.accept()))
    def load(t): g.goto(URL); g.set_input_files('#file', files=[dict(name='a.json', mimeType='application/json', buffer=(t if isinstance(t, str) else json.dumps(t)).encode())]); g.wait_for_timeout(200)
    F = lambda p: g.locator('[data-p="%s"]' % p); go = lambda n: g.click('[data-go="%d"]' % n)
    def save():
        with g.expect_download() as d: g.click('#save')
        return json.load(open(d.value.path(), encoding='utf-8'))
    def word(i, n):
        with g.expect_download() as d: g.click(i)
        d.value.save_as(OUT + '/' + n + '.docx'); return d.value.suggested_filename
    load(c); go(3); before = save(); F('hasDifference').select_option('yes'); F('differenceAction').select_option('0'); ok('選「辦理複評」後出現委員勾選', g.locator('[data-reviewer]').count() == 7)
    g.click('#start-review'); ok('理由與委員未填，不能開始', '討論情形' in msg[-1] and '請勾選' in msg[-1], msg[-1:]); ok('資料未變', save()['scores'] == before['scores'])
    F('differenceHandling').fill('委員3說明對甲廠履約實績有不同認定，經討論後決議辦理複評'); g.screenshot(path=OUT + '/1_開始.png', full_page=True)
    ok('情徵已列出時，不再要求寫類型', '第幾類型' not in g.inner_text('#todo')); g.check('[data-reviewer="2"]'); g.click('#start-review'); s = save()
    ok('第一次分數完整保留', s['first']['scores'] == before['scores']); ok('其他委員沿用、複評委員清空', s['scores'][0] == before['scores'][0] and s['scores'][2] == [] and s['reviewers'] == [2])
    ok('停在複評委員、空白格未標紅', g.locator('[data-member="2"]').is_visible() and g.locator('[aria-invalid="true"]').count() == 0)
    ok('格下列出第一次分數', '第一次：15' in F('scores.2.0.0').evaluate('e=>e.nextElementSibling.textContent')); g.screenshot(path=OUT + '/2_複評.png')
    g.click('[data-member-tab="0"]'); ok('其他委員分數鎖定', F('scores.0.0.0').is_disabled()); go(1); ok('廠商、出席、配分鎖定，職業可改', F('vendors.0.name').is_disabled() and F('members.0.present').is_disabled() and F('items.0.max').is_disabled() and F('members.0.job').is_enabled() and g.locator('#part1 [data-remove]:enabled').count() == 0)
    go(2); g.click('[data-member-tab="2"]')
    for i, v in enumerate(SP[78]): F('scores.2.0.%d' % i).fill(str(v))
    g.click('#keep-first'); ok('其餘沿用第一次，已填的不覆蓋', F('scores.2.0.0').input_value() == '23' and F('scores.2.4.0').input_value() == '22')
    for i, v in enumerate(SP[55]): F('scores.2.4.%d' % i).fill(str(v))
    go(4); ok('複評後的認定須重填才能輸出', not g.is_enabled('#dl-summary'))
    go(3); F('discussed').check(); F('hasDifference').select_option('no'); F('hasInitialDifference').select_option('no'); F('majorityPassed').check(); mid = save()
    load(json.dumps(mid)); ok('匯出再匯入，兩次資料相同', {k: v for k, v in save().items()} == mid)
    go(4); ok('總表可輸出、檔名標明', '複評後' in word('#dl-summary', '複評後總表')); g.screenshot(path=OUT + '/3_預覽.png'); g.pdf(path=OUT + '/複評後總表_chrome.pdf', prefer_css_page_size=True)
    g.click('[data-kind="minutes"]'); word('#dl-minutes', '會議紀錄'); g.click('[data-kind="first"]'); t = g.inner_text('#sheets'); ok('第一次總表標明複評前、分數為第一次', '複評前' in t and '535／76.43' in t, t[:200]); ok('第一次總表檔名', '複評前' in word('#dl-first', '複評前總表'))
    go(3); F('first.differenceHandling').fill(''); go(4); ok('理由清空則三份都不能輸出', g.is_disabled('#dl-first')); g.locator('#todo button', has_text='第一次評選').first.click(); ok('點選跳到理由欄', g.evaluate('document.activeElement.dataset.p') == 'first.differenceHandling')
    go(2); g.click('.first summary'); g.click('#cancel-review'); s = save(); ok('取消複評回到第一次', s['scores'] == before['scores'] and s['first'] is None and s['differenceAction'] == '0')
    go(1); ok('取消後解除鎖定', F('vendors.0.name').is_enabled()); old = dict(before); old.pop('first'); old.pop('reviewers'); load(old); ok('舊案件檔可匯入', F('caseName').input_value() == c['caseName']); old.update(hasDifference='yes', differenceAction='0'); load(old); go(3); ok('舊檔已複評者沿用舊寫法', g.locator('[data-reviewer]').count() == 0 and '已辦理複評' in F('differenceAction').evaluate('e=>e.selectedOptions[0].text')); mid['first']['vendors'].pop(); load(mid); ok('第一次資料損壞的檔案不匯入', '不是本工具' in msg[-1], msg[-1:])
    ok('頁面沒有錯誤', not err, err); b.close()
print('失敗', bad); sys.exit(bool(bad))
