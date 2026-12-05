"""Read-only conversion acceptance against operator-selected sources; results stay local."""
import json
from pathlib import Path
import sys
import time
sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'worker'))
from worker import Converter, digest

root=Path(__file__).resolve().parents[1]
out=root/'.test-artifacts'/'real-media';out.mkdir(parents=True,exist_ok=True)
settings={'tools':{'soffice':str(root/'.tools/LibreOffice/program/soffice.com')}}
pdfs=sorted(Path('E:/MEDIA/PDF').glob('*.pdf'),key=lambda p:p.stat().st_size)
ppts=sorted(Path('E:/MEDIA/PPT').glob('*.pptx'),key=lambda p:p.stat().st_size)
videos=sorted(Path('E:/MEDIA/VIDEO').glob('*.mp4'),key=lambda p:p.stat().st_size)
captioned=next(p for p in videos if Path(str(p)+'-captions.txt').is_file())
uncaptioned=next(p for p in videos if not Path(str(p)+'-captions.txt').is_file() and not p.with_suffix('.srt').exists())
inputs=[pdfs[0],ppts[0],captioned,uncaptioned,Path('C:/Users/Administrator/Downloads/Fewer Mysteries_ A Primer on the City Hall Philosophy.epub')]
report=[]
for index,source in enumerate(inputs):
    print('Converting',source.name,flush=True)
    before=digest(source);started=time.monotonic()
    try:
        result=Converter({'path':str(source),'stage':str(out/f'{index+1}-{source.stem}'),'settings':settings,'options':{'ocr':True,'transcribe':False}}).convert()
        assert result['sha256']==before==digest(source),'Source/original hash differs'
        assert result['sections'],'No companion sections'
        assert all(Path(a['path']).is_file() for a in result['assets'])
        report.append({'source':str(source),'sha256':before,'status':result['status'],'sections':len(result['sections']),'assets':len(result['assets']),'metadata':result['metadata'],'warnings':result['warnings'],'seconds':round(time.monotonic()-started,2)})
        print('Result:',result['status'],len(result['sections']),'sections',result['warnings'],flush=True)
    except Exception as error:
        report.append({'source':str(source),'error':str(error),'seconds':round(time.monotonic()-started,2)})
        print('FAILED:',error,flush=True)
(out/'report.json').write_text(json.dumps(report,ensure_ascii=False,indent=2),encoding='utf-8')
if any('error' in r for r in report):sys.exit(1)
