"""Build the Chrome Web Store package from the extension directory."""
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parents[1]
EXTENSION = ROOT / 'extension'
manifest = json.loads((EXTENSION / 'manifest.json').read_text())
package = json.loads((ROOT / 'package.json').read_text())
if manifest['version'] != package['version']:
    raise SystemExit('Extension and package versions differ')

out = ROOT / 'dist' / f"suno-downloader-{manifest['version']}.zip"
out.parent.mkdir(exist_ok=True)
with ZipFile(out, 'w', compression=ZIP_DEFLATED) as archive:
    for source in sorted(EXTENSION.rglob('*')):
        path = source.relative_to(EXTENSION)
        if any(part.startswith('.') for part in path.parts):
            continue
        if source.is_symlink():
            raise SystemExit(f'Unexpected symlink {path}')
        if source.is_file():
            entry = ZipInfo(path.as_posix())
            entry.external_attr = 0o100644 << 16
            archive.writestr(entry, source.read_bytes(), compress_type=ZIP_DEFLATED)
    archive.writestr(ZipInfo('LICENSE'), (ROOT / 'LICENSE').read_bytes(), compress_type=ZIP_DEFLATED)
print(out.relative_to(ROOT))
