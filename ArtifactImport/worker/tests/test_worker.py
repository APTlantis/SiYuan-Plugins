import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
import zipfile
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from worker import Converter, discover, digest, handle, safe_zip, tool
from PIL import Image, ImageDraw, ImageFont
from openpyxl import Workbook


class ConversionTests(unittest.TestCase):
    def setUp(self):
        temp_root=Path(__file__).resolve().parents[2]/'.test-artifacts'/'fixtures'
        temp_root.mkdir(parents=True,exist_ok=True)
        self.tmp=tempfile.TemporaryDirectory(dir=temp_root)
        self.root=Path(self.tmp.name)
        self.sources=self.root/'sources';self.sources.mkdir()
        self.settings={'tools':{'soffice':str(Path(__file__).resolve().parents[2]/'.tools/LibreOffice/program/soffice.com')},'ocrLanguage':'eng'}

    def tearDown(self):
        self.tmp.cleanup()

    def convert(self,path,**options):
        return Converter({'path':str(path),'stage':str(self.root/'stage'/path.stem),
                          'settings':self.settings,'options':options}).convert()

    def test_unicode_original_hash_and_image_links(self):
        image=self.sources/'art.png';Image.new('RGB',(20,20),'red').save(image)
        source=self.sources/'Résumé notes.md';source.write_text('# Heading\n\n![Art](art.png)\n\nText.',encoding='utf-8')
        result=self.convert(source)
        self.assertEqual(result['sha256'],digest(source))
        self.assertEqual(len(result['assets']),2)
        self.assertIn('artifact-asset:',result['sections'][0]['markdown'])

    def test_remote_images_and_active_html_are_removed(self):
        source=self.sources/'web.html';source.write_text('<h1>Safe</h1><script>evil()</script><img src="https://invalid.test/a.png"><p>Hello</p>',encoding='utf-8')
        result=self.convert(source)
        text=result['sections'][0]['markdown']
        self.assertIn('Safe',text);self.assertNotIn('evil',text);self.assertNotIn('https://invalid',text)
        self.assertEqual(result['status'],'partial')

    def test_csv_bounds_and_complete_download(self):
        source=self.sources/'rows.csv';source.write_text('\n'.join(','.join(str(i*j) for j in range(23)) for i in range(105)),encoding='utf-8')
        result=self.convert(source)
        self.assertEqual(result['metadata']['sheets'][0],{'name':'rows','rows':105,'columns':23,'truncated':True})
        self.assertIn('Truncated',result['sections'][0]['markdown'])
        extract=next(a for a in result['assets'] if a['name'].endswith('.csv') and a['name']!='original.csv')
        self.assertEqual(len(Path(extract['path']).read_text(encoding='utf-8-sig').splitlines()),105)

    def test_xlsx_formulas_and_cached_value_label(self):
        source=self.sources/'formulas.xlsx';book=Workbook();book.active.append([3,4,'=SUM(A1:B1)']);book.save(source)
        result=self.convert(source)
        self.assertIn('=SUM(A1:B1) [cached: unavailable]',result['sections'][0]['markdown'])

    def test_scan_ocr(self):
        source=self.sources/'scan.pdf'
        image=Image.new('RGB',(1000,350),'white')
        font=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',48)
        ImageDraw.Draw(image).text((40,80),'Artifact Import OCR Example',font=font,fill='black')
        image.save(source,'PDF',resolution=120)
        result=self.convert(source)
        self.assertIn('OCR',result['sections'][0]['markdown'])
        self.assertIn('Artifact Import',result['sections'][0]['markdown'])

    def test_pdf_groups_of_twenty(self):
        source=self.sources/'pages.pdf'
        image=Image.new('RGB',(40,40),'white');image.save(source,'PDF',save_all=True,append_images=[image]*20)
        result=self.convert(source,ocr=False)
        self.assertEqual(result['metadata']['pages'],21)
        self.assertEqual([s['title'] for s in result['sections']],['Pages 1–20','Pages 21–21'])

    def test_presentation_slide_order_and_notes(self):
        source=self.sources/'deck.pptx'
        with zipfile.ZipFile(source,'w') as z:
            z.writestr('ppt/presentation.xml','<p:presentation xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><p:sldIdLst><p:sldId r:id="r2"/><p:sldId r:id="r1"/></p:sldIdLst></p:presentation>')
            z.writestr('ppt/_rels/presentation.xml.rels','<Relationships><Relationship Id="r1" Target="slides/slide1.xml"/><Relationship Id="r2" Target="slides/slide2.xml"/></Relationships>')
            for i in (1,2):
                z.writestr(f'ppt/slides/slide{i}.xml',f'<p:sld xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:t>Slide file {i}</a:t></p:sld>')
            z.writestr('ppt/slides/_rels/slide2.xml.rels','<Relationships><Relationship Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/notesSlide" Target="../notesSlides/notesSlide2.xml"/></Relationships>')
            z.writestr('ppt/notesSlides/notesSlide2.xml','<p:notes xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><p:sp><a:t>Speaker note</a:t></p:sp></p:notes>')
        conv=Converter({'path':str(source),'stage':str(self.root/'deck'),'settings':{'tools':{'soffice':'missing-executable'}}})
        conv.presentation()
        text=conv.sections[0]['markdown']
        self.assertLess(text.index('Slide file 2'),text.index('Slide file 1'))
        self.assertIn('Speaker note',text)
        with self.assertRaisesRegex(RuntimeError,'Required import capabilities unavailable'):
            conv.convert()

    def test_captions_timestamp_groups(self):
        source=self.sources/'fake.mp4';source.write_bytes(b'fake')
        conv=Converter({'path':str(source),'stage':str(self.root/'media')})
        conv.transcript('1\n00:00:01,000 --> 00:00:03,000\nFirst\n\n2\n00:10:05,000 --> 00:10:06,000\nSecond\n','artifact-asset:'+'a'*20)
        self.assertEqual(len(conv.sections),2)
        self.assertIn('#t=605.000',conv.sections[1]['markdown'])

    def test_folder_sidecars_are_not_duplicate_artifacts(self):
        (self.sources/'movie.mp4').write_bytes(b'x');(self.sources/'movie.mp4-captions.txt').write_text('captions')
        result=discover([str(self.sources)],{})
        self.assertEqual([f['name'] for f in result['files']],['movie.mp4'])

    def test_source_change_rejected(self):
        source=self.sources/'changed.txt';source.write_text('new')
        with self.assertRaisesRegex(ValueError,'changed'):
            Converter({'path':str(source),'stage':str(self.root/'stage'),'sha256':'0'*64})

    def test_zip_traversal_rejected(self):
        path=self.sources/'unsafe.epub'
        with zipfile.ZipFile(path,'w') as z:z.writestr('../escape','x')
        with zipfile.ZipFile(path) as z:
            with self.assertRaisesRegex(ValueError,'Unsafe'):safe_zip(z)

    def test_original_only_and_unsupported_error(self):
        source=self.sources/'binary.xyz';source.write_bytes(b'unknown')
        self.assertEqual(self.convert(source,originalOnly=True)['status'],'partial')
        with self.assertRaisesRegex(ValueError,'Unsupported'):self.convert(source)

    def test_protocol_error_then_valid_request(self):
        result=subprocess.run([sys.executable,str(Path(__file__).resolve().parents[1]/'worker.py')],input='bad json\n'+json.dumps({'id':'ok','action':'probe'})+'\n',text=True,capture_output=True,encoding='utf-8')
        events=[json.loads(line) for line in result.stdout.splitlines()]
        self.assertEqual([e['event'] for e in events],['error','result']);self.assertEqual(events[1]['id'],'ok')

    def test_successful_stage_is_cached_but_warned_stage_retries(self):
        source=self.sources/'cache.txt';source.write_text('content')
        conv=Converter({'path':str(source),'stage':str(self.root/'cache')})
        count=[0]
        def success():count[0]+=1;return 'text'
        self.assertEqual(conv.cached_stage('success',success),'text')
        self.assertEqual(conv.cached_stage('success',success),'text')
        self.assertEqual(count[0],1)
        def partial():count[0]+=1;conv.warnings.append('Missing tool');return 'partial'
        conv.cached_stage('partial',partial);conv.cached_stage('partial',partial)
        self.assertEqual(count[0],3)

    def test_revised_asset_bytes_get_new_identity(self):
        source=self.sources/'source.txt';source.write_text('content')
        conv=Converter({'path':str(source),'stage':str(self.root/'revised')})
        output=conv.stage/'preview.png';output.write_bytes(b'old');old=conv.asset(output)
        output.write_bytes(b'new');new=conv.asset(output)
        self.assertNotEqual(old,new)

    def test_quoted_executable_paths_are_accepted(self):
        self.assertEqual(tool('pandoc',{'tools':{'pandoc':'"'+sys.executable+'"'}}),sys.executable)

    def test_missing_pdfium_blocks_visual_import_before_staging(self):
        source=self.sources/'needs-runtime.pdf';source.write_bytes(b'pdf')
        conv=Converter({'path':str(source),'stage':str(self.root/'missing-runtime')})
        conv.availability['modules']['pypdfium2']=False
        with self.assertRaisesRegex(RuntimeError,'PDFium.*Set up PDF / Office worker'):
            conv.convert()
        self.assertFalse((conv.stage/'original.pdf').exists())

    def test_failed_slide_render_never_returns_text_only_success(self):
        source=self.sources/'broken.pptx';source.write_bytes(b'broken')
        conv=Converter({'path':str(source),'stage':str(self.root/'broken') ,'settings':self.settings})
        def text_only():
            conv.section('slide-text-0','Slide text 1','Extracted text')
            conv.warnings.append('Slide previews: renderer failed')
        conv.presentation=text_only
        with self.assertRaisesRegex(RuntimeError,'not published as text only'):
            conv.convert()

if __name__=='__main__':unittest.main()
