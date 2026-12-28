# -*- coding: utf-8 -*-
"""極長文字的 PDF 是否少字（v0.2.0）"""
import json, os, pathlib, re, fitz
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); base = json.load(open(HERE + '/cases.json', encoding='utf-8'))[0]
with sync_playwright() as pw:
    br = pw.chromium.launch(); pg = br.new_page()
    for n in (300, 1000, 1500, 10000):
        c = json.loads(json.dumps(base)); L = lambda k: ''.join('%s%04d說明內容' % (k, i) for i in range(1, -(-n // 9) + 1))
        c.update(hasDifference='yes', differenceHandling='其他類型（甲廠）' + L('甲'), differenceAction='1', differenceAction2='1', hasDifference2='yes', differenceHandling2='其他類型（甲廠）' + L('乙'), hasDissent='yes', dissent=L('丙'))
        pg.goto(pathlib.Path(HERE, '../../index.html').resolve().as_uri()); pg.set_input_files('#file', files=[dict(name='a.json', mimeType='application/json', buffer=json.dumps(c).encode())]); pg.wait_for_timeout(150); pg.click('[data-go="4"]')
        for k, keys in (('summary', '甲乙'), ('minutes', '甲乙丙')):
            pg.click('[data-kind="%s"]' % k); d = fitz.open('pdf', pg.pdf(prefer_css_page_size=True))
            t = ''.join(re.sub(r'\s', '', p.get_text(clip=fitz.Rect(0, 0, 595, 790))) for p in d)
            print(n, k, len(d), '頁，遺失', {x: [i for i in range(1, -(-n // 9) + 1) if '%s%04d說明內容' % (x, i) not in t] for x in keys}, '簽名在', [i + 1 for i, p in enumerate(d) if '出席評選委員簽名' in re.sub(r'\s', '', p.get_text())])
    br.close()
