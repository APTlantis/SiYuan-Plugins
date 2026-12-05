# First-version format capabilities

PDF and Office visuals are the current acceptance priority. PDF/PPTX imports require the core Python worker (PDFium and Pillow), and presentations/documents also require LibreOffice. Missing visual capabilities or failed rendering stop these imports; use Original only explicitly for an attachment without extraction. Audio/video behavior remains experimental and secondary to document acceptance.

| Inputs | Readable/searchable projection | Preview / limits |
| --- | --- | --- |
| PDF | Per-page native text; OCR on pages with little text | Numbered PNG pages, groups of 20; OCR labeled for review |
| PPTX | Presentation-order text and speaker notes | Static LibreOffice slides, groups of 20; fonts/layout may differ |
| PPT/ODP | Normalize locally to PPTX, then extract text/notes | LibreOffice required; original retained |
| DOCX/DOC/ODT/RTF | Headings, text, images and tables through Pandoc; legacy DOC normalizes with LibreOffice | Rendered PDF companion; content chunks at paragraph boundaries |
| EPUB | Spine-ordered chapters and local illustrations | DRM/encrypted-resource declarations rejected; contents links |
| FB2 | Body sections and embedded illustrations | XML content extraction; original retained |
| XLSX | Formulas labeled beside cached values | Per-sheet dimensions, 100 × 20 preview and full CSV |
| XLS | Stored values; formula expressions unavailable | xlrd limitation is explicitly recorded as a warning |
| ODS | Stored text/values and formula labels | Safe limits on repeated rows/columns; full CSV |
| CSV/TSV | Delimited data as text | UTF-8/UTF-8-BOM reading; full sheet extraction |
| MP4/MKV/MOV/AVI/WebM/M4V/WMV | Metadata, sidecars or embedded text captions; optional local speech transcript | Video player and thumbnail; incompatible codecs transcode to MP4 |
| MP3/WAV/FLAC/OGG/M4A/AAC/OPUS/WMA | Metadata, sidecars, optional local transcript | Audio player; incompatible formats transcode to MP3 |
| PNG/JPEG/TIFF/BMP/WebP/GIF | Dimensions and optional OCR | PNG preview; original animation/multipage bytes retained |
| SVG | Original and sanitized image preview | Scripts, foreign objects and external hrefs removed from preview |
| HTML/MD/TXT | Readable content and local images | Remote embeds/active HTML omitted; originals retained |
| Other files | Explicit original-only intake | Partial status; no inferred conversion support |

Existing media sidecars: matching `.vtt`, `.srt`, `<full-media-filename>-captions.txt`, then matching `.txt`. Folder scanning attaches these to media rather than creating duplicate caption artifacts. Untimed text is labeled untimed and chunked by paragraphs. Timed cues become searchable text with timestamp links opening the plugin player. Generated speech transcripts are separately labeled and stored as JSON assets.

Page image generation, readable extracted text, native API publication and actual editor display are separate evidence gates. See VERIFICATION.md for tested examples and outstanding checks.
