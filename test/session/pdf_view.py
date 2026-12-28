import fitz
O='ui_v020/'
def sheet(items,out):
    g=fitz.open(); q=g.new_page(width=595*len(items),height=842)
    for i,(n,k) in enumerate(items): q.show_pdf_page(fitz.Rect(i*595,0,(i+1)*595,842),fitz.open(O+n+'.pdf'),k)
    q.get_pixmap(dpi=62).save(O+out)
W='W1_10委員5廠商2缺席長名長詢答_第二輪_'
sheet([('自填_總表',0),('自填_總表',1),('自填_紀錄',0),('自填_紀錄',1),('自填_紀錄',2)],'PDF_自填.png')
sheet([(W+'總表',0),(W+'總表',1),(W+'紀錄',0),(W+'紀錄',5),(W+'紀錄',6)],'PDF_W1.png')
