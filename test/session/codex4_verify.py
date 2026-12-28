# -*- coding: utf-8 -*-
"""在瀏覽器重現 Codex（test/codex4）回報的兩項問題，只重現、不改程式。"""
import copy, json, os, pathlib, docx
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); OUT = HERE + '/ui_v031'; os.makedirs(OUT, exist_ok=True)
w7 = json.load(open(HERE + '/word_v030/scenarios.json', encoding='utf-8'))['W7_第2類型_選有']
with sync_playwright() as pw:
    br = pw.chromium.launch(); pg = br.new_page(); pg.set_default_timeout(5000); msgs = []
    pg.on('dialog', lambda d: (msgs.append(d.message), d.accept()))
    F = lambda p: pg.locator('[data-p="%s"]' % p); go = lambda n: pg.click('[data-go="%d"]' % n)
    def start():
        msgs.clear(); c = copy.deepcopy(w7); c.update(hasDifference='', differenceHandling='', differenceAction='')
        pg.goto(pathlib.Path(HERE, '../../index.html').resolve().as_uri()); pg.set_input_files('#file', files=[dict(name='a.json', mimeType='application/json', buffer=json.dumps(c).encode())]); pg.wait_for_timeout(150)
        go(3); print('  原情徵：', '第2類型' in pg.locator('#signs').inner_text())
    def out(n):
        F('majorityPassed').check(); go(4)
        for k in ('summary', 'minutes'):
            pg.click('[data-kind="%s"]' % k); b = pg.locator('#dl-' + k)
            if not b.is_enabled(): print('  ', k, '擋下：', pg.locator('#todo').inner_text()); continue
            with pg.expect_download() as d: b.click()
            f = OUT + '/%s_%s.docx' % (n, k); d.value.save_as(f); D = docx.Document(f)
            t = [p.text for p in D.paragraphs] + [p.text for tb in D.tables for r in tb.rows for ce in r.cells for p in ce.paragraphs]
            print('  ', k, '已輸出：', list(dict.fromkeys(x for x in t if '無明顯差異情形（' in x or '第3項規定' in x or x.startswith('■無')))[:3])
    fix = lambda: (go(2), pg.click('[data-member-tab="2"]'), F('scores.2.0.0').fill('80'), go(3))
    print('一、複評後只寫「類型」'); start(); F('hasDifference').select_option('yes'); fix(); F('hasDifference').select_option('yes'); F('differenceAction').select_option('0'); F('differenceHandling').fill('類型'); out('複評空泛')
    print('二、改分後選「無」'); start(); fix(); F('hasDifference').select_option('no'); out('改分選無'); print('  期間出現的提醒：', msgs)
    print('三、刪除有情徵的廠商'); start(); go(1); pg.click('[data-remove="vendors:0"]'); go(3); F('hasDifference').select_option('no'); out('刪廠商'); print('  期間出現的提醒：', msgs)
    br.close()
