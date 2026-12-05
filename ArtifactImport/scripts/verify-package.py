from pathlib import Path
import hashlib
import json
import zipfile
from datetime import datetime,timezone
root=Path(__file__).resolve().parents[1]
dist=root/'dist'
with zipfile.ZipFile(dist/'package.zip') as package:
    names=set(package.namelist())
    expected={'plugin.json','index.js','index.css','README.md','SETUP.md','CAPABILITIES.md','VERIFICATION.md','PACKAGING.md','i18n/en_US.json','setup.ps1','worker/worker.py','worker/requirements.txt','worker/requirements-transcription.txt'}
    assert expected.issubset(names),expected-names
    assert all(not any(part in name.split('/') for part in ['.venv','.tools','.test-artifacts','node_modules','__pycache__']) for name in names)
    assert all(not name.endswith(('.pptx','.pdf','.epub','.mp4','.wav','.bin')) for name in names)
    manifest=json.loads(package.read('plugin.json'))
    assert manifest['name']=='artifact-import'
    assert manifest['version']==json.loads((root/'package.json').read_text())['version']
    for name in ['index.js','worker/worker.py','worker/requirements.txt','worker/requirements-transcription.txt']:
        assert package.read(name)==(dist/name).read_bytes(),name
    assert package.read('worker/worker.py')==(root/'worker/worker.py').read_bytes()
hashes={name:hashlib.sha256((dist/name).read_bytes()).hexdigest() for name in ['package.zip','index.js','worker/worker.py']}
(dist/'SHA256SUMS.txt').write_text(''.join(f'{sha}  {name}\n' for name,sha in hashes.items()),encoding='utf-8')
reports=root/'reports';reports.mkdir(exist_ok=True)
(reports/'package-check.json').write_text(json.dumps({'date':datetime.now(timezone.utc).isoformat(),'version':manifest['version'],'entries':sorted(names),'hashes':hashes,'privateDataExcluded':True,'workerMatchesSource':True},indent=2),encoding='utf-8')
print('Package verified:',manifest['version'],len(names),'entries',hashes['package.zip'])
