"""Explicitly authorized private installation; package files only, no deletion."""
from pathlib import Path
from datetime import datetime,timezone
import hashlib,json,shutil,zipfile
root=Path(__file__).resolve().parents[1]
workspace=Path('D:/.library/SiYuan').resolve()
target=workspace/'data/plugins/artifact-import'
storage=workspace/'data/storage/petal/artifact-import'
package=root/'dist/package.zip'
sha=hashlib.sha256(package.read_bytes()).hexdigest()
expected=(root/'dist/SHA256SUMS.txt').read_text().splitlines()[0].split()[0]
assert sha==expected,'Package hash mismatch'
stamp=datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
backup=root/'.test-artifacts/install'/stamp
backup.mkdir(parents=True)
record={'date':datetime.now(timezone.utc).isoformat(),'workspace':str(workspace),'plugin':str(target),'backup':str(backup),'packageSHA256':sha,'files':[],'storageHashes':{}}
with zipfile.ZipFile(package) as z:
    manifest=json.loads(z.read('plugin.json'))
    assert manifest['name']=='artifact-import' and manifest['version']=='0.1.1'
    entries=[info for info in z.infolist() if not info.is_dir()]
    for info in entries:
        relative=Path(info.filename)
        assert not relative.is_absolute() and '..' not in relative.parts
        destination=(target/relative).resolve()
        assert destination.is_relative_to(target.resolve()),'Unsafe installed path'
        assert relative.parts[0] not in ['.staging','.venv']
        if destination.exists():
            saved=backup/'package'/relative;saved.parent.mkdir(parents=True,exist_ok=True)
            shutil.copy2(destination,saved)
    for name in ['settings.json','queue.json']:
        source=storage/name
        if source.exists():
            (backup/'storage').mkdir(exist_ok=True);shutil.copy2(source,backup/'storage'/name)
            record['storageHashes'][name]=hashlib.sha256(source.read_bytes()).hexdigest()
    for info in entries:
        destination=target/info.filename;destination.parent.mkdir(parents=True,exist_ok=True)
        temporary=destination.with_suffix(destination.suffix+'.artifact-update')
        temporary.write_bytes(z.read(info));temporary.replace(destination)
        assert destination.read_bytes()==z.read(info)
        record['files'].append(info.filename)
for name,checksum in record['storageHashes'].items():
    assert hashlib.sha256((storage/name).read_bytes()).hexdigest()==checksum,'Saved plugin storage changed'
record['version']='0.1.1';record['installedBytesVerified']=True;record['savedStoragePreserved']=True
(backup/'receipt.json').write_text(json.dumps(record,indent=2),encoding='utf-8')
(root/'reports/install-2026-10-13.json').write_text(json.dumps(record,indent=2),encoding='utf-8')
print('Installed 0.1.1; backup:',backup)
