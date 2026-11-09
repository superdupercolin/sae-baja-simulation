# Inlines the four engine modules into the page template -> dist/index.html (one self-contained file).
import pathlib
root = pathlib.Path(__file__).parent
tpl = (root / 'src/app.html').read_text()
engine = '\n'.join((root / 'src' / f).read_text() for f in ['kin.js', 'optcore.js', 'simcore.js', 'loads.js'])
(root / 'dist').mkdir(exist_ok=True)
(root / 'dist/index.html').write_text(tpl.replace('/*__KIN__*/', engine))
print('built dist/index.html')
