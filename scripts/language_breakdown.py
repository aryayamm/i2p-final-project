"""Count handwritten application source; keep test source separate."""
from pathlib import Path
import re
ROOT = Path(__file__).resolve().parents[1]
GROUPS = {
    "Python application": [ROOT / "backend/app", ROOT / "backend/scripts"],
    "TypeScript application": [ROOT / "frontend/src"],
    "CSS application": [ROOT / "frontend/src"],
    "Python tests (separate)": [ROOT / "backend/tests"],
}
EXTENSIONS = {"Python application": {".py"}, "TypeScript application": {".ts", ".tsx"},
              "CSS application": {".css"}, "Python tests (separate)": {".py"}}
counts = {}
for name, directories in GROUPS.items():
    files = [file for folder in directories for file in folder.rglob("*") if file.suffix in EXTENSIONS[name]]
    lines = sum(sum(bool(line.strip()) for line in file.read_text().splitlines()) for file in files)
    size = sum(file.stat().st_size for file in files)
    normalized = sum(len(re.sub(r"\s", "", file.read_text()).encode()) for file in files)
    counts[name] = (lines, size, normalized)
    print(f"{name}: {lines:,} nonblank lines, {size:,} bytes, {normalized:,} non-whitespace bytes ({len(files)} files)")
total_lines = sum(v[0] for k, v in counts.items() if "separate" not in k)
total_bytes = sum(v[1] for k, v in counts.items() if "separate" not in k)
print(f"Python share: {100 * counts['Python application'][0] / total_lines:.1f}% by nonblank lines; "
      f"{100 * counts['Python application'][1] / total_bytes:.1f}% by source bytes")

total_normalized = sum(v[2] for k, v in counts.items() if "separate" not in k)
programming_normalized = counts["Python application"][2] + counts["TypeScript application"][2]
print(f"Python share: {100 * counts['Python application'][2] / total_normalized:.1f}% by non-whitespace source bytes including CSS; "
      f"{100 * counts['Python application'][2] / programming_normalized:.1f}% among Python and TypeScript/TSX")
