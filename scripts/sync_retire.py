"""Bring "Will My Money Be Enough?" into Money Tracking as public/retire/ (English only, works offline).

The calculator lives in its own repository (popo54321/will-my-money-be-enough). It already knows when it runs inside
the app (?look=): English only, no theme or look picker, no service worker, and it asks the app for investments, saving
and sharing (window.mtCalcHost, see src/screens/Retire.tsx). So this script only copies the files and

- leaves out the Thai texts and font, the icons, the manifest and the service worker;
- points Chart.js and html2canvas at vendor/ instead of the internet.

    python3 scripts/sync_retire.py <path to the calculator checkout>

Every step checks that the text it replaces is there, so a changed source fails loudly.
"""

import json
import re
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'public' / 'retire'
VENDOR = ['chart.umd.js', 'html2canvas.min.js']  # Chart.js 4.4.1 and html2canvas 1.4.1
COPY = ['css/app.css', 'css/styles.css', 'fonts/nunito.woff2', 'js/app.js', 'js/icons.js', 'js/places.js', 'js/sim.js',
        'js/i18n/en.js', 'themes/themes.css', 'themes/loader.js', 'themes/lines.js', 'themes/financial.js', 'themes/queenbee.js',
        'themes/fantasy.js', 'themes/dino.js', 'themes/wildlife.js', 'themes/space.js']
LEFT_OUT = {'js/i18n/th.js', 'themes/th.js'}


def rep(text: str, pattern: str, new: str, name: str) -> str:
    text, n = re.subn(pattern, lambda _: new, text)
    if n != 1:
        sys.exit(f'sync_retire: expected once in {name}, found {n} times:\n{pattern}')
    return text


def main() -> None:
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    src = Path(sys.argv[1]).resolve()
    for f in ['index.html', *COPY]:
        if not (src / f).exists():
            sys.exit(f'sync_retire: {src / f} is missing; is this the calculator checkout?')
    # a new script or style must be added to COPY (or left out on purpose)
    new = {str(p.relative_to(src)) for d in ['js', 'css', 'themes'] for p in (src / d).rglob('*') if p.is_file()} - set(COPY) - LEFT_OUT
    if new:
        sys.exit(f'sync_retire: new files in the calculator, add them to COPY or LEFT_OUT: {sorted(new)}')

    # ---- work out every file first, so a failed check leaves the old copy as it was
    h = (src / 'index.html').read_text(encoding='utf-8')
    h = rep(h, r'https://cdn\.jsdelivr\.net/npm/chart\.js@4\.4\.1/dist/chart\.umd\.js', 'vendor/chart.umd.js', 'index.html')
    h = rep(h, r'<link rel="manifest"[^>]*>\n', '', 'index.html')
    h = rep(h, r'<link rel="icon"[^>]*>\n', '', 'index.html')
    h = rep(h, r'<link rel="apple-touch-icon"[^>]*>\n', '', 'index.html')
    a = (src / 'js/app.js').read_text(encoding='utf-8')
    a = rep(a, r'https://cdnjs\.cloudflare\.com/ajax/libs/html2canvas/1\.4\.1/html2canvas\.min\.js', 'vendor/html2canvas.min.js', 'js/app.js')
    c = (src / 'css/app.css').read_text(encoding='utf-8')
    c = rep(c, r'@font-face\{[^}]*noto-sans-thai[^}]*\}\n', '', 'css/app.css')
    changed = {'index.html': h, 'js/app.js': a, 'css/app.css': c}
    vendor = {lib: (OUT / 'vendor' / lib).read_bytes() for lib in VENDOR}

    shutil.rmtree(OUT)
    for f in ['index.html', *COPY]:
        (OUT / f).parent.mkdir(parents=True, exist_ok=True)
        if f in changed:
            (OUT / f).write_text(changed[f], encoding='utf-8')
        else:
            shutil.copyfile(src / f, OUT / f)
    (OUT / 'vendor').mkdir()
    for lib, data in vendor.items():
        (OUT / 'vendor' / lib).write_bytes(data)

    # where it came from, for the next sync
    try:
        head = subprocess.run(['git', '-C', str(src), 'rev-parse', 'HEAD'], capture_output=True, text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        head = ''
    (OUT / 'SOURCE.json').write_text(json.dumps({'repo': 'popo54321/will-my-money-be-enough', 'commit': head,
                                                  'note': 'Made by scripts/sync_retire.py; change the calculator there, then sync.'},
                                                 indent=1) + '\n')
    print(f'ok: {OUT.relative_to(ROOT)} from {head[:7] or src}')


if __name__ == '__main__':
    main()
