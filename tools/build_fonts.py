"""Download the OFL fonts used by the UI, subset to the characters found in the source.

Run again after adding new UI text:  python3 tools/build_fonts.py
"""
import re
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / 'assets' / 'fonts'
UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
CHUNK = 220

ASCII = ''.join(chr(c) for c in range(0x20, 0x7F))
BRUSH_UI = '激斗第一二三四五六七八九十回合开战时间到胜惜败训练场击超杀先手反破防KO完绝奥义0123456789抵消挡暂停'


def fetch(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA})
    with urllib.request.urlopen(req, timeout=60) as res:
        return res.read()


def source_chars():
    files = [ROOT / 'index.html', *sorted((ROOT / 'src').rglob('*.js'))]
    text = ''.join(f.read_text(encoding='utf-8') for f in files)
    return sorted({c for c in text if ord(c) > 0x7F})


def brush_chars():
    roster = (ROOT / 'src' / 'roster.js').read_text(encoding='utf-8')
    words = re.findall(r"(?:onomatopoeia|\bname): '([^']+)'", roster)
    return sorted(set(BRUSH_UI + '!' + ''.join(words)))


def build(family, query, slug, chars, weight):
    faces = []
    for i in range(0, len(chars), CHUNK):
        part = chars[i:i + CHUNK]
        params = f'family={query}&text={urllib.parse.quote("".join(part))}'
        css = fetch(f'https://fonts.googleapis.com/css2?{params}').decode('utf-8')
        url = re.search(r'url\((https://[^)]+)\)', css).group(1)
        name = f'{slug}-{i // CHUNK}.woff2'
        (OUT / name).write_bytes(fetch(url))
        ranges = ', '.join(f'U+{ord(c):X}' for c in part)
        faces.append(
            f"@font-face {{\n  font-family: '{family}';\n  font-weight: {weight};\n  font-display: block;\n"
            f"  src: url('{name}') format('woff2');\n  unicode-range: {ranges};\n}}\n"
        )
        print(name, (OUT / name).stat().st_size)
    return faces


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    body = sorted(set(ASCII) | set(source_chars()))
    faces = []
    faces += build('KO Brush', 'Ma+Shan+Zheng', 'ma-shan-zheng', brush_chars(), 400)
    faces += build('KO Sans', 'Noto+Sans+SC:wght@700', 'noto-sans-sc-700', body, 700)
    faces += build('KO Sans', 'Noto+Sans+SC:wght@900', 'noto-sans-sc-900', body, 900)
    faces += build('KO Num', 'Barlow+Condensed:wght@600', 'barlow-condensed-600', list(ASCII), 600)
    faces += build('KO Num', 'Barlow+Condensed:wght@700', 'barlow-condensed-700', list(ASCII), 700)
    (OUT / 'fonts.css').write_text('\n'.join(faces), encoding='utf-8')

    for slug, path in {
        'MaShanZheng': 'mashanzheng', 'NotoSansSC': 'notosanssc', 'BarlowCondensed': 'barlowcondensed',
    }.items():
        url = f'https://raw.githubusercontent.com/google/fonts/main/ofl/{path}/OFL.txt'
        (OUT / f'OFL-{slug}.txt').write_bytes(fetch(url))


if __name__ == '__main__':
    main()
