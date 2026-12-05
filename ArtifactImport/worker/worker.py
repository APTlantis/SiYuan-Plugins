"""Local conversion worker. UTF-8 JSONL on stdin/stdout; no SiYuan access."""
from __future__ import annotations
import csv
from contextlib import closing
import hashlib
import html
import importlib.util
import io
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time
from urllib.parse import unquote, urlparse
import zipfile
try:
    from defusedxml import ElementTree as ET
except ImportError:
    ET = None  # Dependency probing remains available before setup.

FAMILIES = {
    'pdf': 'pdf', **dict.fromkeys(['pptx', 'ppt', 'odp'], 'presentation'),
    **dict.fromkeys(['docx', 'doc', 'odt', 'rtf'], 'document'),
    **dict.fromkeys(['epub', 'fb2'], 'book'),
    **dict.fromkeys(['xlsx', 'xls', 'ods', 'csv', 'tsv'], 'spreadsheet'),
    **dict.fromkeys(['mp4', 'mkv', 'mov', 'avi', 'webm', 'm4v', 'wmv'], 'video'),
    **dict.fromkeys(['mp3', 'wav', 'flac', 'ogg', 'm4a', 'aac', 'opus', 'wma'], 'audio'),
    **dict.fromkeys(['png', 'jpg', 'jpeg', 'tif', 'tiff', 'bmp', 'webp', 'gif', 'svg'], 'image'),
    **dict.fromkeys(['html', 'htm', 'md', 'markdown', 'txt'], 'text'),
}
DEFAULT_TOOLS = {
    'pandoc': [r'C:\Program Files\Pandoc\pandoc.exe'],
    'tesseract': [r'C:\Program Files\Tesseract-OCR\tesseract.exe'],
    'soffice': [r'C:\Program Files\LibreOffice\program\soffice.com', r'C:\Program Files\LibreOffice\program\soffice.exe', r'C:\Program Files (x86)\LibreOffice\program\soffice.com'],
    'ffmpeg': [], 'ffprobe': [],
}


def digest(path: Path) -> str:
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def tool(name: str, settings: dict) -> str | None:
    requested = settings.get('tools', {}).get(name, '').strip().strip('"\'').strip()
    if requested:
        return str(Path(requested)) if Path(requested).is_file() else shutil.which(requested)
    return shutil.which(name) or next((p for p in DEFAULT_TOOLS[name] if Path(p).is_file()), None)


def probe(settings: dict) -> dict:
    tools = {name: tool(name, settings) for name in DEFAULT_TOOLS}
    modules = {name: importlib.util.find_spec(name) is not None for name in
               ['defusedxml', 'pypdfium2', 'PIL', 'openpyxl', 'xlrd', 'odf', 'faster_whisper']}
    langs = []
    if tools['tesseract']:
        try:
            langs = run([tools['tesseract'], '--list-langs']).splitlines()[1:]
        except Exception:
            pass
    model = Path(settings.get('modelPath') or '__no_model__')
    return {'tools': tools, 'modules': modules, 'ocrLanguages': langs,
            'modelReady': model.is_dir() and (model / 'model.bin').is_file(),
            'python': sys.executable}


def capabilities(ext: str, availability: dict) -> list[str]:
    f = FAMILIES.get(ext)
    t, m = availability['tools'], availability['modules']
    missing = []
    if not m.get('defusedxml'):
        missing.append('defusedxml (Set up PDF / Office worker)')
    if f in ('document', 'book', 'text') and ext not in ('md', 'markdown', 'txt') and not t['pandoc']:
        missing.append('Pandoc')
    if f in ('presentation', 'document') and not t['soffice']:
        missing.append('LibreOffice (visual previews)')
    if f in ('pdf', 'presentation', 'document') and not m['pypdfium2']:
        missing.append('PDFium (Set up PDF / Office worker)')
    if f in ('pdf', 'presentation') and not m['PIL']:
        missing.append('Pillow (Set up PDF / Office worker)')
    if ext == 'xlsx' and not m['openpyxl']:
        missing.append('openpyxl')
    if ext == 'xls' and not m['xlrd']:
        missing.append('xlrd')
    if ext == 'ods' and not m['odf']:
        missing.append('odfpy')
    if f in ('video', 'audio') and (not t['ffmpeg'] or not t['ffprobe']):
        missing.append('FFmpeg/FFprobe')
    if f == 'image' and not m['PIL']:
        missing.append('Pillow')
    if not f:
        missing.append('Unsupported format')
    return missing


def discover(paths: list[str], settings: dict) -> dict:
    found, seen, errors = [], set(), []
    availability = probe(settings)
    for raw in paths:
        p = Path(raw).expanduser().resolve()
        if not p.exists():
            errors.append(f'Not found: {p}')
            continue
        candidates = p.rglob('*') if p.is_dir() else [p]
        for candidate in candidates:
            if not candidate.is_file() or candidate.is_symlink():
                continue
            resolved = candidate.resolve()
            if resolved in seen:
                continue
            seen.add(resolved)
            ext = resolved.suffix.lower().lstrip('.')
            # Sidecars are attached to media, not independently imported in folder batches.
            if p.is_dir() and (str(resolved).endswith('-captions.txt') or ext in ('srt', 'vtt')):
                continue
            if p.is_dir() and ext not in FAMILIES:
                continue
            found.append({'path': str(resolved), 'name': resolved.name, 'size': resolved.stat().st_size,
                          'format': ext, 'family': FAMILIES.get(ext, 'unsupported'),
                          'sha256': digest(resolved), 'missing': capabilities(ext, availability)})
    return {'files': sorted(found, key=lambda f: f['path'].casefold()), 'errors': errors,
            'availability': availability}


def run(args: list[str], timeout: int = 300) -> str:
    flags = subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0
    result = subprocess.run(args, stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=timeout,
                            creationflags=flags, encoding='utf-8', errors='replace', shell=False)
    if result.returncode:
        raise RuntimeError((result.stderr or result.stdout)[-3000:].strip() or f'Process failed ({result.returncode})')
    return result.stdout


def safe_name(value: str) -> str:
    return re.sub(r'[<>:"/\\|?*\x00-\x1f]', '_', value).strip(' .')[:100] or 'Untitled'


def md(value: object) -> str:
    return str(value if value is not None else '').replace('|', '\\|').replace('\r', '').replace('\n', '<br>')


def safe_zip(z: zipfile.ZipFile) -> None:
    if len(z.infolist()) > 50000 or sum(i.file_size for i in z.infolist()) > 2_000_000_000:
        raise ValueError('Archive is too large to extract safely (2 GB / 50,000 members limit).')
    for i in z.infolist():
        p = Path(i.filename)
        if p.is_absolute() or '..' in p.parts or '\\' in i.filename or ':' in i.filename:
            raise ValueError('Unsafe archive member path.')
        if i.flag_bits & 1:
            raise ValueError('Encrypted archive: supply an unprotected copy.')


class Converter:
    def __init__(self, request: dict, progress=lambda *args: None):
        self.settings = request.get('settings', {})
        self.source = Path(request['path']).resolve()
        if not self.source.is_file():
            raise ValueError('Source file does not exist.')
        self.sha = digest(self.source)
        if request.get('sha256') and request['sha256'] != self.sha:
            raise ValueError('Source changed since queue review. Scan it again.')
        self.stage = Path(request['stage']).resolve()
        # Staging must never be the selected source directory (or contain the source).
        if self.source.is_relative_to(self.stage):
            raise ValueError('Staging directory cannot contain the source file.')
        self.stage.mkdir(parents=True, exist_ok=True)
        self.assets, self.sections, self.warnings, self.metadata = [], [], [], {}
        self.progress = progress
        self.ext = self.source.suffix.lower().lstrip('.')
        self.family = FAMILIES.get(self.ext, 'unsupported')
        self.options = request.get('options', {})
        self.availability = probe(self.settings)

    def asset(self, path: Path, label: str = '') -> str:
        path = path.resolve()
        if not path.is_relative_to(self.stage):
            target = self.stage / 'assets' / (digest(path)[:16] + '-' + safe_name(path.name))
            target.parent.mkdir(exist_ok=True)
            if not target.exists():
                shutil.copyfile(path, target)
            path = target
        file_hash = digest(path)
        key = hashlib.sha256((str(path.relative_to(self.stage)) + file_hash).encode()).hexdigest()[:20]
        if not any(a['id'] == key for a in self.assets):
            self.assets.append({'id': key, 'path': str(path), 'name': path.name, 'label': label or path.name,
                                'sha256': file_hash, 'size': path.stat().st_size})
        return f'artifact-asset:{key}'

    def section(self, key: str, title: str, content: str):
        self.sections.append({'key': key, 'title': title, 'markdown': content})

    def need(self, name: str) -> str:
        value = tool(name, self.settings)
        if not value:
            raise RuntimeError(f'{name} is unavailable. Configure its executable path.')
        return value

    def attempt(self, label, fn):
        try:
            return self.cached_stage(label, fn)
        except Exception as e:
            self.warnings.append(f'{label}: {e}')
            return None

    def cached_stage(self, label, fn):
        steps = self.stage / 'steps'
        steps.mkdir(exist_ok=True)
        cache = steps / (hashlib.sha256(label.encode()).hexdigest() + '.json')
        if cache.exists():
            record = json.loads(cache.read_text(encoding='utf-8'))
            value=record['value']
            value_exists=not (isinstance(value,dict) and value.get('_type')=='path') or Path(value['path']).is_file()
            if record['source'] == self.sha and value_exists and not record['warnings'] and all(Path(a['path']).is_file() for a in record['assets']):
                self.assets.extend(a for a in record['assets'] if not any(v['id']==a['id'] for v in self.assets))
                self.sections.extend(s for s in record['sections'] if not any(v['key']==s['key'] for v in self.sections))
                self.warnings.extend(record['warnings'])
                self.metadata.update(record['metadata'])
                value=record['value']
                return Path(value['path']) if isinstance(value,dict) and value.get('_type')=='path' else value
        a,s,w = len(self.assets),len(self.sections),len(self.warnings)
        value=fn()
        record={'source':self.sha,'assets':self.assets[a:],'sections':self.sections[s:],'warnings':self.warnings[w:],
                'metadata':dict(self.metadata),'value':{'_type':'path','path':str(value)} if isinstance(value,Path) else value}
        if not record['warnings']:
            temporary=cache.with_suffix('.tmp')
            temporary.write_text(json.dumps(record,ensure_ascii=False),encoding='utf-8')
            temporary.replace(cache)
        return value

    def ocr(self, image: Path) -> str:
        language = self.settings.get('ocrLanguage', 'eng') or 'eng'
        return run([self.need('tesseract'), str(image), 'stdout', '-l', language], timeout=180).strip()

    def render_pdf(self, path: Path, slides=False):
        import pypdfium2 as pdfium
        pages = []
        with closing(pdfium.PdfDocument(str(path))) as doc:
            self.metadata['slides' if slides else 'pages'] = len(doc)
            for i in range(len(doc)):
                self.progress('render', i + 1, len(doc))
                page = doc[i]
                textpage = page.get_textpage()
                text = textpage.get_text_bounded().strip()
                textpage.close()
                image = self.stage / f'{"slide" if slides else "page"}-{i+1:05d}.png'
                if not image.exists():
                    bitmap = page.render(scale=1.5)
                    bitmap.to_pil().save(image)
                    bitmap.close()
                page.close()
                extraction = 'native text'
                if len(re.sub(r'\s', '', text)) < 20 and self.options.get('ocr', True):
                    ocr_text = self.attempt(f'OCR page {i+1}', lambda: self.ocr(image))
                    if ocr_text:
                        text, extraction = ocr_text, 'OCR — review accuracy'
                pages.append(f'## {"Slide" if slides else "Page"} {i+1}\n\n'
                             f'![{"Slide" if slides else "Page"} {i+1}]({self.asset(image)})\n\n'
                             f'Extraction: {extraction}\n\n{text or "No text extracted."}\n')
        for start in range(0, len(pages), 20):
            title = f'{"Slides" if slides else "Pages"} {start+1}–{min(start+20, len(pages))}'
            self.section(f'{"slides" if slides else "pages"}-{start//20}', title, '\n'.join(pages[start:start+20]))

    def office_pdf(self) -> Path:
        out = self.stage / 'office-preview'
        out.mkdir(exist_ok=True)
        source = self.safe_office_copy()
        pdf = out / (source.stem + '.pdf')
        if not pdf.exists():
            profile = self.stage / 'lo-profile'
            run([self.need('soffice'), '-env:UserInstallation=' + profile.as_uri(), '--headless',
                 '--convert-to', 'pdf', '--outdir', str(out), str(source)], timeout=300)
        if not pdf.exists():
            raise RuntimeError('LibreOffice produced no PDF. Check file protection and installed fonts.')
        return pdf

    def clean_markdown(self, text: str, base: Path) -> str:
        # Remove raw HTML, scripts, remote/data/file image embeds. Ordinary hyperlinks remain links.
        text = re.sub(r'<(script|style|iframe|object)\b[^>]*>.*?</\1\s*>', '', text, flags=re.I|re.S)
        text = re.sub(r'<[^>]+>', '', text)
        def replace(match):
            target = match.group(2).strip().split(' "')[0].strip('<>')
            url = urlparse(target)
            if url.scheme or target.startswith('//'):
                self.warnings.append('External image omitted: ' + target[:150])
                return '[External image omitted]'
            local = (base / unquote(target)).resolve()
            if not local.is_relative_to(base.resolve()) or not local.is_file():
                self.warnings.append('Missing/out-of-scope local image: ' + target[:150])
                return '[Local image unavailable]'
            return f'![{match.group(1)}]({self.asset(local)})'
        # Expand image reference syntax before rewriting.
        refs = dict(re.findall(r'^\s*\[([^]]+)\]:\s*<?([^\s>]+)>?.*$', text, re.M))
        text = re.sub(r'!\[([^]]*)\]\[([^]]*)\]', lambda m: f'![{m[1]}]({refs.get(m[2] or m[1], "")})', text)
        return re.sub(r'!\[([^]]*)\]\(([^\n]+?)\)', replace, text)

    def pandoc(self, source: Path, reader: str | None = None) -> str:
        media = self.stage / 'extracted-media'
        command = [self.need('pandoc'), str(source), '-t', 'gfm-raw_html', '--wrap=none',
                   '--extract-media=' + str(media)]
        if reader:
            command += ['-f', reader]
        text = run(command)
        # Pandoc emits absolute paths for extracted assets; normalize those before scope checking.
        text = text.replace(str(media).replace('\\', '/'), 'extracted-media').replace(str(media), 'extracted-media')
        return self.clean_markdown(text, self.stage)

    def safe_office_copy(self) -> Path:
        """Remove external image relationships before invoking converters that can fetch resources."""
        if self.ext not in ('docx', 'pptx', 'odt', 'odp'):
            return self.source
        copy = self.stage / ('sanitized.' + self.ext)
        with zipfile.ZipFile(self.source) as src, zipfile.ZipFile(copy, 'w', zipfile.ZIP_DEFLATED) as dst:
            safe_zip(src)
            for info in src.infolist():
                data = src.read(info)
                if info.filename.endswith('.rels'):
                    root = ET.fromstring(data)
                    changed = False
                    for rel in list(root):
                        if rel.attrib.get('TargetMode') == 'External' and not rel.attrib.get('Type', '').endswith('/hyperlink'):
                            root.remove(rel)
                            changed = True
                            self.warnings.append('External Office resource omitted.')
                    if changed:
                        ET.register_namespace('', 'http://schemas.openxmlformats.org/package/2006/relationships')
                        data = ET.tostring(root, encoding='utf-8', xml_declaration=True)
                dst.writestr(info, data)
        return copy

    def presentation(self):
        # XML extraction preserves slide order/notes even if rendering dependency is missing.
        source = self.safe_office_copy()
        if self.ext == 'pptx':
            with zipfile.ZipFile(source) as z:
                ns = {'p':'http://schemas.openxmlformats.org/presentationml/2006/main',
                      'a':'http://schemas.openxmlformats.org/drawingml/2006/main',
                      'r':'http://schemas.openxmlformats.org/officeDocument/2006/relationships'}
                root = ET.fromstring(z.read('ppt/presentation.xml'))
                rels = {r.attrib['Id']: r.attrib['Target'] for r in ET.fromstring(z.read('ppt/_rels/presentation.xml.rels'))}
                slide_texts = []
                for number, item in enumerate(root.findall('p:sldIdLst/p:sldId', ns), 1):
                    target = rels[item.attrib['{' + ns['r'] + '}id']]
                    name = os.path.normpath('ppt/' + target).replace('\\', '/')
                    if name.startswith('../'):
                        raise ValueError('Invalid slide relationship.')
                    slide = ET.fromstring(z.read(name))
                    lines = [''.join(p.itertext()) for p in slide.findall('.//a:t', ns)]
                    notes = []
                    rel_name = str(Path(name).parent / '_rels' / (Path(name).name + '.rels')).replace('\\','/')
                    if rel_name in z.namelist():
                        for rel in ET.fromstring(z.read(rel_name)):
                            if rel.attrib.get('Type', '').endswith('/notesSlide') and rel.attrib.get('TargetMode') != 'External':
                                note_name = os.path.normpath(str(Path(name).parent / rel.attrib['Target'])).replace('\\','/')
                                note = ET.fromstring(z.read(note_name))
                                for shape in note.findall('.//p:sp', ns):
                                    ph = shape.find('.//p:ph', ns)
                                    if ph is not None and ph.attrib.get('type') in ('sldNum', 'hdr', 'ftr', 'dt'):
                                        continue
                                    notes.extend(t.text or '' for t in shape.findall('.//a:t', ns))
                    slide_texts.append(f'## Slide {number}\n\n' + '\n\n'.join(lines) +
                                       ('\n\n### Speaker notes\n\n' + '\n'.join(notes) if notes else ''))
                for start in range(0, len(slide_texts), 20):
                    self.section(f'slide-text-{start//20}', f'Slide text {start+1}–{min(start+20,len(slide_texts))}', '\n\n'.join(slide_texts[start:start+20]))
                self.metadata['slides'] = len(slide_texts)
        else:
            normalized = self.stage / 'normalized-office'
            normalized.mkdir(exist_ok=True)
            run([self.need('soffice'), '-env:UserInstallation=' + (self.stage/'lo-profile').as_uri(),
                 '--headless', '--convert-to', 'pptx', '--outdir', str(normalized), str(source)])
            converted = normalized / (source.stem + '.pptx')
            previous_source, previous_ext = self.source, self.ext
            self.source, self.ext = converted, 'pptx'
            self.presentation_text_only()
            self.source, self.ext = previous_source, previous_ext
        self.attempt('Slide previews', lambda: self.render_pdf(self.office_pdf(), True))
        # Open visual slide groups before the separate searchable text/notes projection.
        self.sections.sort(key=lambda section: 0 if section['key'].startswith('slides-') else 1)

    def presentation_text_only(self):
        # Reuse PPTX extraction; prevent a second preview conversion during normalization.
        original = self.office_pdf
        self.office_pdf = lambda: (_ for _ in ()).throw(RuntimeError('Preview rendered from original presentation'))
        before = len(self.warnings)
        self.presentation()
        self.office_pdf = original
        self.warnings = self.warnings[:before] + [w for w in self.warnings[before:] if not w.startswith('Slide previews:')]

    def document(self):
        source = self.safe_office_copy()
        if self.ext == 'doc':
            out = self.stage / 'normalized-office'
            out.mkdir(exist_ok=True)
            run([self.need('soffice'), '-env:UserInstallation=' + (self.stage/'lo-profile').as_uri(),
                 '--headless', '--convert-to', 'docx', '--outdir', str(out), str(source)])
            source = out / (source.stem + '.docx')
        text = self.attempt('Document content', lambda: self.pandoc(source))
        if text:
            self.chunk_text(text, 'Content')
        pdf = self.attempt('Document preview', self.office_pdf)
        if pdf:
            self.section('preview', 'Rendered document', f'[Rendered PDF]({self.asset(pdf)})')

    def chunk_text(self, text, label='Content'):
        paragraphs = text.split('\n\n')
        chunks, current = [], ''
        for paragraph in paragraphs:
            if len(current) + len(paragraph) > 20000 and current:
                chunks.append(current)
                current = ''
            current += paragraph + '\n\n'
        if current:
            chunks.append(current)
        for i, chunk in enumerate(chunks):
            self.section(f'{label.lower()}-{i}', f'{label} {i+1}', chunk)

    def book(self):
        if self.ext == 'fb2':
            root = ET.parse(self.source).getroot()
            ns = {'f': 'http://www.gribuser.ru/xml/fictionbook/2.0'}
            images = {}
            import base64
            for i, binary in enumerate(root.findall('f:binary', ns)):
                data = base64.b64decode(binary.text or '', validate=False)
                extension = {'image/jpeg':'.jpg','image/png':'.png'}.get(binary.attrib.get('content-type'), '.bin')
                image = self.stage / f'book-image-{i}{extension}'
                image.write_bytes(data)
                images[binary.attrib.get('id')] = self.asset(image)
            for i, section in enumerate(root.findall('f:body/f:section', ns)):
                title = section.find('f:title', ns)
                title = ''.join(title.itertext()).strip() if title is not None else f'Chapter {i+1}'
                parts = []
                for node in section.iter():
                    if node.tag.endswith('}p'):
                        parts.append(''.join(node.itertext()))
                    if node.tag.endswith('}image'):
                        ref = next((v for k,v in node.attrib.items() if k.endswith('}href')), '').lstrip('#')
                        if ref in images:
                            parts.append(f'![Illustration]({images[ref]})')
                self.section(f'chapter-{i}', title, '\n\n'.join(parts))
            return
        out = self.stage / 'epub'
        out.mkdir(exist_ok=True)
        with zipfile.ZipFile(self.source) as z:
            safe_zip(z)
            if any(n.startswith('META-INF/encryption') for n in z.namelist()):
                raise ValueError('EPUB declares encrypted resources; use an unprotected copy.')
            z.extractall(out)
        container = ET.parse(out/'META-INF/container.xml').getroot()
        rootfile = next(e for e in container.iter() if e.tag.endswith('}rootfile')).attrib['full-path']
        opf = (out/rootfile).resolve()
        if not opf.is_relative_to(out):
            raise ValueError('Invalid EPUB package path.')
        package = ET.parse(opf).getroot()
        manifest = {e.attrib['id']: e for e in package.iter() if e.tag.endswith('}item')}
        for i, ref in enumerate(e for e in package.iter() if e.tag.endswith('}itemref')):
            item = manifest[ref.attrib['idref']]
            source = (opf.parent/unquote(item.attrib['href'])).resolve()
            if not source.is_relative_to(out):
                raise ValueError('Invalid EPUB spine path.')
            text = self.html_content(source, out)
            title = next((line.lstrip('# ').strip() for line in text.splitlines() if line.startswith('#')), f'Chapter {i+1}')
            self.section(f'chapter-{i}', title, text)
        self.metadata['chapters'] = len(self.sections)

    def html_content(self, source: Path, scope: Path | None = None) -> str:
        from html.parser import HTMLParser
        scope = scope or source.parent
        class Sanitize(HTMLParser):
            def __init__(inner):
                super().__init__()
                inner.parts, inner.depth = [], 0
            def handle_starttag(inner, tag, attrs):
                if tag in ('script','style','iframe','object'):
                    inner.depth += 1
                if inner.depth:
                    return
                if tag not in ('p','div','span','h1','h2','h3','h4','h5','h6','ul','ol','li','b','strong','i','em','table','tr','th','td','pre','code','blockquote','br','img','a'):
                    return
                clean = []
                for key, value in attrs:
                    if key not in ('src','href','alt','title') or value is None:
                        continue
                    if key == 'src':
                        local = (source.parent/unquote(value)).resolve()
                        if urlparse(value).scheme or value.startswith('//') or not local.is_relative_to(scope) or not local.is_file():
                            self.warnings.append('External/missing HTML image omitted.')
                            continue
                        asset = self.asset(local)
                        clean.append((key, asset))
                    elif key == 'href' and urlparse(value).scheme.lower() in ('javascript','data','file'):
                        continue
                    else:
                        clean.append((key, value))
                inner.parts.append('<'+tag+''.join(f' {k}="{html.escape(v, quote=True)}"' for k,v in clean)+'>')
            def handle_endtag(inner, tag):
                if tag in ('script','style','iframe','object') and inner.depth:
                    inner.depth -= 1
                    return
                if not inner.depth:
                    inner.parts.append('</'+tag+'>')
            def handle_data(inner, data):
                if not inner.depth:
                    inner.parts.append(html.escape(data))
        parser = Sanitize()
        parser.feed(source.read_text(encoding='utf-8-sig', errors='replace'))
        clean = self.stage / 'sanitized.html'
        clean.write_text(''.join(parser.parts), encoding='utf-8')
        # Already localized images; no extraction/network reads are needed.
        return run([self.need('pandoc'), str(clean), '-f', 'html', '-t', 'gfm-raw_html', '--wrap=none'])

    def sheets(self):
        if self.ext in ('csv','tsv'):
            with self.source.open(encoding='utf-8-sig', errors='replace', newline='') as stream:
                self.sheet(0, self.source.stem, csv.reader(stream, delimiter='\t' if self.ext=='tsv' else ','))
        elif self.ext == 'xlsx':
            from openpyxl import load_workbook
            formula = load_workbook(self.source, read_only=True, data_only=False, keep_links=False)
            cached = load_workbook(self.source, read_only=True, data_only=True, keep_links=False)
            try:
                for i, sheet in enumerate(formula):
                    def rows():
                        for raw, values in zip(sheet.iter_rows(), cached[sheet.title].iter_rows(values_only=True)):
                            yield [f'{c.value} [cached: {v if v is not None else "unavailable"}]' if c.data_type=='f' else c.value for c,v in zip(raw,values)]
                    self.sheet(i, sheet.title, rows())
            finally:
                formula.close(); cached.close()
        elif self.ext == 'xls':
            import xlrd
            book = xlrd.open_workbook(self.source, on_demand=True)
            try:
                for i, sheet in enumerate(book.sheets()):
                    self.sheet(i, sheet.name, (sheet.row_values(n) for n in range(sheet.nrows)))
            finally:
                book.release_resources()
            self.warnings.append('XLS extraction uses stored values; formula expressions are not available through xlrd.')
        else:
            from odf.opendocument import load
            from odf.table import Table, TableRow, TableCell
            from odf.teletype import extractText
            book = load(str(self.source))
            for i, sheet in enumerate(book.spreadsheet.getElementsByType(Table)):
                def rows():
                    for row in sheet.getElementsByType(TableRow):
                        cells = []
                        for cell in row.childNodes:
                            if getattr(cell, 'qname', (None,None))[1] not in ('table-cell','covered-table-cell'):
                                continue
                            cached = cell.getAttribute('value') or extractText(cell)
                            formula = cell.getAttribute('formula')
                            value = f'{formula} [cached: {cached or "unavailable"}]' if formula else cached
                            repeat = int(cell.getAttribute('numbercolumnsrepeated') or 1)
                            if repeat > 100000:
                                raise ValueError('ODS repeated-column count exceeds safe extraction limit.')
                            cells.extend([value]*repeat)
                        count = int(row.getAttribute('numberrowsrepeated') or 1)
                        if count > 100000:
                            raise ValueError('ODS repeated-row count exceeds safe extraction limit.')
                        for _ in range(count):
                            yield cells
                self.sheet(i, sheet.getAttribute('name'), rows())

    def sheet(self, index, title, rows):
        preview, count, columns = [], 0, 0
        out = self.stage / f'sheet-{index+1:03d}.csv'
        with out.open('w', encoding='utf-8-sig', newline='') as stream:
            writer = csv.writer(stream)
            for row in rows:
                row = list(row)
                count += 1
                columns = max(columns, len(row))
                writer.writerow(row)
                if count <= 100:
                    preview.append(row[:20])
        shown_cols = min(columns, 20)
        table = ''
        if shown_cols:
            table = '| ' + ' | '.join(f'Column {i+1}' for i in range(shown_cols)) + ' |\n'
            table += '| ' + ' | '.join('---' for _ in range(shown_cols)) + ' |\n'
            table += '\n'.join('| ' + ' | '.join(md(r[i]) if i<len(r) else '' for i in range(shown_cols))+' |' for r in preview)
        truncated = count>100 or columns>20
        text = f'{count} rows × {columns} columns. Preview: {min(count,100)} × {shown_cols}. '
        text += '**Truncated preview.**' if truncated else 'Complete preview.'
        text += f'\n\n[Complete sheet extract (CSV)]({self.asset(out)})\n\n{table}'
        self.section(f'sheet-{index}', title, text)
        self.metadata.setdefault('sheets', []).append({'name':title,'rows':count,'columns':columns,'truncated':truncated})

    def image(self):
        from PIL import Image
        if self.ext == 'svg':
            root = ET.parse(self.source).getroot()
            for parent in root.iter():
                for child in list(parent):
                    if child.tag.split('}')[-1] in ('script','foreignObject'):
                        parent.remove(child)
                for key in list(parent.attrib):
                    if key.lower().startswith('on') or (key.endswith('href') and not parent.attrib[key].startswith('#')):
                        del parent.attrib[key]
            clean = self.stage/'preview.svg'
            clean.write_bytes(ET.tostring(root))
            self.section('image', 'Image', f'![Image]({self.asset(clean)})')
            return
        with Image.open(self.source) as image:
            self.metadata.update({'width':image.width,'height':image.height,'frames':getattr(image,'n_frames',1)})
            preview = self.stage/'preview.png'
            image.convert('RGB').save(preview)
        text = self.attempt('Image OCR', lambda:self.ocr(preview)) if self.options.get('ocr',True) else ''
        self.section('image','Image',f'![Image]({self.asset(preview)})\n\n'+('## OCR — review accuracy\n\n'+text if text else ''))

    def media(self):
        data = json.loads(run([self.need('ffprobe'), '-v','error','-show_format','-show_streams','-of','json',str(self.source)]))
        duration = float(data.get('format',{}).get('duration') or 0)
        self.metadata.update({'durationSeconds': duration, 'streams':[{k:s.get(k) for k in ['codec_type','codec_name','width','height']} for s in data.get('streams',[])]})
        original = self.asset(self.stage / ('original.' + self.ext))
        playable = original
        streams = data.get('streams',[])
        has_audio = any(s.get('codec_type')=='audio' for s in streams)
        has_video = any(s.get('codec_type')=='video' for s in streams)
        compatible = (self.family=='video' and self.ext in ('mp4','m4v') and all(s.get('codec_name') in ('h264','aac','mp3') for s in streams if s.get('codec_type') in ('video','audio'))) or (self.family=='audio' and self.ext in ('mp3','wav','ogg'))
        if not compatible:
            derivative = self.stage / ('playback.mp4' if has_video else 'playback.mp3')
            def transcode():
                args = [self.need('ffmpeg'),'-nostdin','-y','-i',str(self.source)]
                args += ['-map','0:v:0','-map','0:a:0?','-c:v','libx264','-crf','23','-pix_fmt','yuv420p','-c:a','aac','-movflags','+faststart'] if has_video else ['-vn','-c:a','libmp3lame']
                run(args+[str(derivative)],timeout=7200)
                return self.asset(derivative)
            playable = self.attempt('Playback derivative', transcode) or original
        tag = 'video' if has_video else 'audio'
        content = f'<{tag} controls src="{playable}"></{tag}>\n\nDuration: {duration:.1f} seconds.'
        if has_video:
            thumbnail = self.stage/'thumbnail.jpg'
            def thumb():
                run([self.need('ffmpeg'),'-nostdin','-y','-ss',str(min(5,duration/2)),'-i',str(self.source),'-frames:v','1','-vf','scale=640:-1',str(thumbnail)])
                return self.asset(thumbnail)
            image = self.attempt('Thumbnail',thumb)
            if image:
                content += f'\n\n![Thumbnail]({image})'
        self.section('player','Playback',content)
        captions = [self.source.with_suffix('.vtt'), self.source.with_suffix('.srt'),
                    Path(str(self.source)+'-captions.txt'), self.source.with_suffix('.txt')]
        subtitle = next((p for p in captions if p.is_file()), None)
        if subtitle:
            self.asset(subtitle, 'Existing captions')
            self.transcript(subtitle.read_text(encoding='utf-8-sig', errors='replace'), playable)
        else:
            embedded = next((s for s in streams if s.get('codec_type')=='subtitle' and s.get('codec_name') in ('subrip','webvtt','mov_text','ass','ssa','text')), None)
            if embedded:
                caption_file = self.stage/'embedded-captions.vtt'
                def extract():
                    run([self.need('ffmpeg'),'-nostdin','-y','-i',str(self.source),'-map',f'0:{embedded["index"]}',str(caption_file)])
                    self.asset(caption_file)
                    self.transcript(caption_file.read_text(encoding='utf-8'),playable)
                self.attempt('Embedded captions',extract)
        if self.options.get('transcribe'):
            if not has_audio:
                self.warnings.append('No audio stream to transcribe.')
                return
            def speech():
                model_path = Path(self.settings.get('modelPath') or '__no_model__')
                if not model_path.is_dir() or not (model_path/'model.bin').is_file():
                    raise ValueError('Local model missing. Run explicit transcription setup/download and configure Model path.')
                from faster_whisper import WhisperModel
                model = WhisperModel(str(model_path), device='cpu', compute_type='int8', local_files_only=True)
                language = self.settings.get('speechLanguage') or None
                segments, info = model.transcribe(str(self.source), language=language, vad_filter=True)
                cues = []
                for s in segments:
                    self.progress('transcribe', int(s.end), max(1,int(duration)))
                    cues.append({'start':s.start,'end':s.end,'text':s.text})
                self.metadata['speechLanguage'] = info.language
                self.transcript_cues(cues,playable,'Generated transcript — review accuracy')
                output = self.stage/'generated-transcript.json'
                output.write_text(json.dumps(cues,ensure_ascii=False),encoding='utf-8')
                self.asset(output)
            self.attempt('Transcription',speech)

    def transcript(self, text, playable):
        pattern = r'(?m)(\d{1,2}:\d{2}(?::\d{2})?[,.]\d+)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?[,.]\d+)[^\n]*\n(.*?)(?=\n\s*\n|\Z)'
        matches = re.findall(pattern,text,re.S)
        def seconds(raw):
            parts = raw.replace(',','.').split(':')
            return sum(float(v)*60**i for i,v in enumerate(reversed(parts)))
        if matches:
            self.transcript_cues([{'start':seconds(a),'end':seconds(b),'text':re.sub('<[^>]+>','',c).strip()} for a,b,c in matches],playable,'Existing captions')
        else:
            self.chunk_text(text,'Existing transcript (untimed)')

    def transcript_cues(self,cues,playable,label):
        groups = {}
        for cue in cues:
            second = max(0,float(cue['start']))
            groups.setdefault(int(second//600),[]).append(f'[{int(second)//60:02d}:{int(second)%60:02d}]({playable}#t={second:.3f}) {cue["text"]}')
        for group, lines in sorted(groups.items()):
            self.section(f'{label}-{group}',f'{label} {group*10}–{(group+1)*10} min','\n\n'.join(lines))

    def convert(self):
        if not self.options.get('originalOnly'):
            if self.family == 'unsupported':
                raise ValueError('Unsupported format. Select Original only to preserve it explicitly.')
            missing = capabilities(self.ext, self.availability)
            if missing:
                raise RuntimeError('Required import capabilities unavailable: ' + '; '.join(missing) +
                                   '. Configure Artifact Import → Set up PDF / Office worker and Check dependencies. '
                                   'For attachments without previews, choose Original only explicitly.')
        original = self.stage/('original.'+self.ext)
        if not original.exists() or digest(original)!=self.sha:
            shutil.copyfile(self.source,original)
        original_uri = self.asset(original, self.source.name)
        if self.options.get('originalOnly'):
            self.warnings.append('Original-only import selected; extraction not performed.')
        else:
            adapter = {'pdf': lambda:self.cached_stage('PDF pages', lambda:self.render_pdf(self.source)), 'presentation':self.presentation,
                       'document':self.document,'book':self.book,'spreadsheet':self.sheets,
                       'image':self.image,'audio':self.media,'video':self.media,'text':self.text}
            if self.family not in adapter:
                raise ValueError('Unsupported format. Select Original only to preserve it explicitly.')
            adapter[self.family]()
            if self.family == 'presentation' and not any(s['key'].startswith('slides-') for s in self.sections):
                raise RuntimeError('Slide previews failed; presentation was not published as text only. ' +
                                   '; '.join(self.warnings) + '. Check LibreOffice, retry, or choose Original only explicitly.')
            if self.family == 'document' and not any(s['key'] == 'preview' for s in self.sections):
                raise RuntimeError('Rendered document PDF failed. ' + '; '.join(self.warnings) + '. Check LibreOffice and retry.')
        if digest(self.source)!=self.sha:
            raise ValueError('Source changed during conversion; rescan before publishing.')
        result = {'schema':1,'sha256':self.sha,'title':self.source.stem,'sourcePath':str(self.source),
                  'filename':self.source.name,'format':self.ext,'family':self.family,'size':self.source.stat().st_size,
                  'original':original_uri,'assets':self.assets,'sections':self.sections,'metadata':self.metadata,
                  'warnings':list(dict.fromkeys(self.warnings)),
                  'status':'partial' if self.warnings or not self.sections else 'complete'}
        tmp = self.stage/'result.tmp'
        tmp.write_text(json.dumps(result,ensure_ascii=False),encoding='utf-8')
        tmp.replace(self.stage/'result.json')
        return result

    def text(self):
        if self.ext in ('html','htm'):
            text = self.html_content(self.source)
        else:
            text = self.source.read_text(encoding='utf-8-sig',errors='replace')
            if self.ext!='txt':
                text = self.clean_markdown(text,self.source.parent)
        self.chunk_text(text)


def handle(request, progress=lambda *args:None):
    action = request.get('action')
    if action=='probe':
        return probe(request.get('settings',{}))
    if action=='discover':
        return discover(request.get('paths',[]),request.get('settings',{}))
    if action=='convert':
        return Converter(request,progress).convert()
    raise ValueError('Unknown worker action.')


def main():
    for stream in (sys.stdin,sys.stdout,sys.stderr):
        if hasattr(stream,'reconfigure'):
            stream.reconfigure(encoding='utf-8',errors='replace')
    for line in sys.stdin:
        request = {}
        def emit(event, **fields):
            print(json.dumps({'id':request.get('id'),'event':event,**fields},ensure_ascii=False),flush=True)
        try:
            request = json.loads(line)
            result = handle(request,lambda stage,current,total:emit('progress',stage=stage,current=current,total=total))
            emit('result',data=result)
        except Exception as error:
            emit('error',message=f'{type(error).__name__}: {error}')


if __name__=='__main__':
    main()
