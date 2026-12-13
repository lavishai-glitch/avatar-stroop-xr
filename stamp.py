"""Cache-busting: give every JS module a version query via the import map, and show the version.
Run before each commit: python3 stamp.py <version>"""
import re, sys, pathlib
ver = sys.argv[1]
root = pathlib.Path(__file__).parent
mods = sorted(p.name for p in (root / 'js').glob('*.js'))
html = (root / 'index.html').read_text(encoding='utf-8')
entries = ',\n'.join(f'      "./js/{m}": "./js/{m}?v={ver}"' for m in mods)
imap = ('<script type="importmap">\n    { "imports": {\n'
        '      "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",\n'
        '      "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/",\n'
        + entries + '\n    } }\n  </script>')
html = re.sub(r'<script type="importmap">.*?</script>', imap, html, flags=re.S)
html = re.sub(r'<script type="module" src="js/main\.js[^"]*"></script>', f'<script type="module" src="js/main.js?v={ver}"></script>', html)
if 'id="ver"' in html:
    html = re.sub(r'<div id="ver">[^<]*</div>', f'<div id="ver">version {ver}</div>', html)
else:
    html = html.replace('<div id="log"></div>', f'<div id="log"></div>\n    <div id="ver">version {ver}</div>')
html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n  <meta http-equiv="Cache-Control" content="no-cache">', 1) if 'Cache-Control' not in html else html
(root / 'index.html').write_text(html, encoding='utf-8')
(root / 'js' / 'version.js').write_text(f"export const VERSION = '{ver}';\n", encoding='utf-8')
print('stamped', ver, len(mods), 'modules')
