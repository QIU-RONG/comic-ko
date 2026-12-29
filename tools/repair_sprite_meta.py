"""Repair vfx block in src/spriteMeta.js after line-based merge mangled multiline JSON."""
import json
import re

META_PATH = r"D:\ui\comic-ko\src\spriteMeta.js"

with open(META_PATH, "r", encoding="utf-8") as f:
    text = f.read()

idx = text.find('  "vfx": {')
if idx == -1:
    raise RuntimeError("Could not find vfx block")

prefix = text[:idx]
vfx_part = text[idx:]

# Extract every entry: either single-line `"k": { "w": ..., "h": ..., "ax": ..., "ay": ... }`
# or multiline `"k": {` followed by w, h, ax, ay lines
entries = {}
lines = vfx_part.splitlines()
i = 1
while i < len(lines):
    ln = lines[i].strip()
    # Single-line form
    m_single = re.match(
        r'^"([^"]+)"\s*:\s*\{\s*"w"\s*:\s*([0-9.]+)\s*,\s*"h"\s*:\s*([0-9.]+)\s*,\s*"ax"\s*:\s*([0-9.]+)\s*,\s*"ay"\s*:\s*([0-9.]+)\s*\}',
        ln,
    )
    if m_single:
        k = m_single.group(1)
        entries[k] = {
            "w": int(float(m_single.group(2))),
            "h": int(float(m_single.group(3))),
            "ax": float(m_single.group(4)) if "." in m_single.group(4) else int(m_single.group(4)),
            "ay": float(m_single.group(5)) if "." in m_single.group(5) else int(m_single.group(5)),
        }
        i += 1
        continue
    # Multiline form: `"k": {,` or `"k": {`
    m_key = re.match(r'^"([^"]+)"\s*:\s*\{', ln)
    if m_key:
        k = m_key.group(1)
        vals = {}
        j = i + 1
        while j < len(lines) and len(vals) < 4:
            sub = lines[j].strip().rstrip(",")
            mv = re.match(r'^"(w|h|ax|ay)"\s*:\s*([0-9.]+)$', sub)
            if mv:
                fk = mv.group(1)
                fv = mv.group(2)
                vals[fk] = float(fv) if "." in fv else int(fv)
                j += 1
            else:
                break
        if len(vals) == 4:
            entries[k] = vals
            i = j
            continue
    i += 1

print(f"Parsed {len(entries)} vfx entries cleanly")

# Rebuild cleanly formatted vfx block
vfx_json = json.dumps(entries, indent=2, ensure_ascii=False)
# Indent every line after the first by 2 spaces to sit inside root object
vfx_lines = vfx_json.splitlines()
indented = '  "vfx": ' + vfx_lines[0] + "\n" + "\n".join("  " + l for l in vfx_lines[1:]) + "\n};\n"

new_text = prefix + indented
with open(META_PATH, "w", encoding="utf-8") as f:
    f.write(new_text)
print("Repaired src/spriteMeta.js successfully")
