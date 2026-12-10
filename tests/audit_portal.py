"""Verifica referências locais, fotos do acervo e anonimização do catálogo."""
import json
import re
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
ERRORS = []

class Links(HTMLParser):
    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if key in ('href', 'src', 'poster') and value:
                check(page, value)

def check(source, address):
    url = urlsplit(address)
    if url.scheme or url.netloc:
        if url.netloc != 'jsinatro.github.io' or not url.path.startswith('/endogamiabarbalhense/'):
            return
        target = ROOT / unquote(url.path.removeprefix('/endogamiabarbalhense/'))
    elif not url.path:
        return
    elif url.path.startswith('/'):
        target = ROOT / unquote(url.path.lstrip('/'))
    else:
        target = source.parent / unquote(url.path)
    if target.is_dir():
        target /= 'index.html'
    if not target.exists():
        ERRORS.append(f'{source.relative_to(ROOT)}: {address}')

for page in ROOT.rglob('*.html'):
    Links().feed(page.read_text(encoding='utf-8'))
for page in ROOT.rglob('*.css'):
    for address in re.findall(r'url\(["\']?([^"\')]+)["\']?\)', page.read_text(encoding='utf-8')):
        check(page, address)
catalog = json.loads((ROOT / 'familiasousa/familia.json').read_text())['individuals']
allowed = {'id', 'fatherId', 'motherId', 'spouseIds', 'childrenIds', 'generation', 'name', 'isLiving'}
protected = [p for p in catalog.values() if p.get('isLiving') is True]
assert all(p.get('name') == 'Pessoa protegida' and set(p) <= allowed for p in protected)
photos = list((ROOT / 'galeria/acervo').glob('*.webp'))
manifest = (ROOT / 'familiasousa/assets/fotos-acervo.js').read_text()
assert photos and all(photo.stem in manifest for photo in photos)
assert not list((ROOT / 'galeria').glob('*.jpg'))
assert not (ROOT / 'galeria/gallery').exists()
assert not ERRORS, '\n'.join(ERRORS)
print(f'OK: referências locais, {len(catalog)} registros, {len(protected)} protegidos e {len(photos)} fotografias.')
