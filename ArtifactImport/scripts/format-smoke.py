import json
from pathlib import Path
import sys
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'worker'))
from worker import Converter, run, digest
from PIL import Image
from openpyxl import Workbook
from odf.opendocument import OpenDocumentSpreadsheet
from odf.table import Table,TableRow,TableCell
from odf.text import P

root=Path(__file__).resolve().parents[1]
base=root/'.test-artifacts/formats';source=base/'sources';source.mkdir(parents=True,exist_ok=True)
lo=str(root/'.tools/LibreOffice/program/soffice.com')
settings={'tools':{'soffice':lo}}
Image.new('RGB',(100,80),'blue').save(source/'illustration.png')
(source/'fixture.md').write_text('# Fixture title\n\nNative paragraph.\n\n![Illustration](illustration.png)\n\n| A | B |\n|---|---|\n| 1 | 2 |\n',encoding='utf-8')
for extension in ('docx','odt','rtf','epub'):
    run(['pandoc',str(source/'fixture.md'),'--resource-path='+str(source),'-o',str(source/f'fixture.{extension}')])
book=Workbook();book.active.title='Formula sheet';book.active.append([3,4,'=SUM(A1:B1)']);book.save(source/'fixture.xlsx')
ods=OpenDocumentSpreadsheet();table=Table(name='Example');row=TableRow();cell=TableCell(valuetype='string');cell.addElement(P(text='ODS content'));row.addElement(cell);table.addElement(row);ods.spreadsheet.addElement(table);ods.save(str(source/'fixture.ods'))
(source/'fixture.fb2').write_text('<?xml version="1.0"?><FictionBook xmlns="http://www.gribuser.ru/xml/fictionbook/2.0"><body><section><title><p>Chapter One</p></title><p>FB2 paragraph.</p></section><section><title><p>Chapter Two</p></title><p>Second paragraph.</p></section></body></FictionBook>',encoding='utf-8')
for input_name,output_format in [('fixture.docx','doc'),('fixture.xlsx','xls')]:
    run([lo,'-env:UserInstallation='+(base/'lo-profile').as_uri(),'--headless','--convert-to',output_format,'--outdir',str(source),str(source/input_name)])
report=[]
for path in source.iterdir():
    if path.suffix.lower() not in ('.docx','.doc','.odt','.rtf','.epub','.xlsx','.xls','.ods','.fb2'):continue
    print('Converting',path.name,flush=True)
    before=digest(path)
    result=Converter({'path':str(path),'stage':str(base/path.suffix[1:]),'settings':settings,'options':{'ocr':False}}).convert()
    assert result['sections'],path.name
    assert before==digest(path)
    report.append({'format':path.suffix,'status':result['status'],'sections':len(result['sections']),'assets':len(result['assets']),'warnings':result['warnings']})
    print(result['status'],result['warnings'],flush=True)
(base/'report.json').write_text(json.dumps(report,indent=2),encoding='utf-8')
