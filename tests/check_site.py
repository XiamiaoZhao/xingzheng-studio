"""Check local links and asset references in the static website."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlparse, unquote

ROOT = Path(__file__).resolve().parents[1]

class Page(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = set()
        self.refs = []
        self.missing_alt = []
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if 'id' in attrs:
            assert attrs['id'] not in self.ids, f"Duplicate id: {attrs['id']}"
            self.ids.add(attrs['id'])
        if tag == 'img' and 'alt' not in attrs:
            self.missing_alt.append(attrs.get('src'))
        for key in ('href', 'src'):
            if key in attrs:
                self.refs.append(attrs[key])

pages = {}
for path in ROOT.glob('*.html'):
    page = Page()
    page.feed(path.read_text())
    assert not page.missing_alt, page.missing_alt
    pages[path.name] = page

for name, page in pages.items():
    for ref in page.refs:
        url = urlparse(ref)
        if url.scheme or url.netloc:
            continue
        target = unquote(url.path) or name
        assert (ROOT / target).is_file(), f"{name}: missing file {ref}"
        if url.fragment and target in pages:
            assert unquote(url.fragment) in pages[target].ids, f"{name}: missing anchor {ref}"
assert len(list((ROOT / 'assets').glob('*.*'))) == 8
print(f'PASS: {len(pages)} pages, all local references and anchors resolve; images have alternative text.')
