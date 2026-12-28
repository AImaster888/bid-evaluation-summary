"""把工程會 Word 範本轉成 js/templates.js（瀏覽器離線使用）。

範本更新時重跑：python tools/build_templates.py
"""
import json
import pathlib
import re
import zipfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
TPL = ROOT / "範本"


def parts(name):
    with zipfile.ZipFile(TPL / name) as z:
        p = {n: z.read(n).decode("utf-8") for n in z.namelist()}
    # 產出的 Word 不帶範本原有的標題與存檔者
    p["docProps/core.xml"] = re.sub(r"(<(dc:title|cp:lastModifiedBy)>)[^<]*", r"\1", p["docProps/core.xml"])
    return p


def paragraph_text(xml):
    return "".join(re.findall(r"<w:t(?: [^>]*)?>([^<]*)</w:t>", xml))


def summary_template():
    """附件範本含總評分法與序位法兩張總表，只留序位法那一張。"""
    p = parts("7-4評選會議紀錄之附件.docx")
    xml = p["word/document.xml"]
    start = xml.index("<w:body>") + len("<w:body>")
    title = next(
        m for m in re.finditer(r"<w:p[ >].*?</w:p>", xml, re.S)
        if "適用於序位法" in paragraph_text(m.group(0))
    )
    # 標題前一段是（機關名稱）
    before = list(re.finditer(r"<w:p[ >]", xml[: title.start()]))
    begin = before[-1].start()
    p["word/document.xml"] = xml[:start] + xml[begin:]
    return p


def main():
    data = {"summary": summary_template(), "minutes": parts("7-3評選會議紀錄.docx")}
    out = ROOT / "js" / "templates.js"
    out.write_text(
        "/* 由 tools/build_templates.py 產生，勿手改 */\n"
        "(function (root) {\n"
        "  const T = " + json.dumps(data, ensure_ascii=False) + ";\n"
        "  if (typeof module !== 'undefined' && module.exports) module.exports = T;\n"
        "  else root.TEMPLATES = T;\n"
        "})(this);\n",
        encoding="utf-8",
    )
    print(out, out.stat().st_size)


if __name__ == "__main__":
    main()
