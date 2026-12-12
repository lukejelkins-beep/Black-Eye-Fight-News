"""Add hand-read BoxingScene CompuBox reports to the register.

Each research/compubox-archive/hand/<slug>.txt holds a transcription of the report image:
  line 1   NAME_A | NAME_B          (corner labels as printed)
  optional HEAD: <WINNER METHOD N LOSER> and DATE: MM/DD/YY - VENUE   (when the image prints them)
  6 lines  round cells (landed/thrown), rows in image order: total A, total B, jab A, jab B, power A, power B
  2 lines  final rows: "73 (39)/206 15 (1)/96 58 (38)/110" for A then B
Without HEAD/DATE the headline comes from the certified career files (one matching bout or refused).
Every report must pass compubox_punch_stats.parse() before it is written; failures are printed, not saved.
"""
import importlib.util, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("bs", ROOT / "scripts/compubox_boxingscene.py")
bs = importlib.util.module_from_spec(spec); spec.loader.exec_module(bs)
cbx = bs.cbx
HAND = ROOT / "research/compubox-archive/hand"
INDEX = ROOT / "research/compubox-archive/images/index.tsv"


def build(path, published):
    raw = [l.strip() for l in path.read_text(encoding="utf-8").splitlines() if l.strip() and not l.startswith("#")]
    a, b = [x.strip() for x in raw[0].split("|")]
    extra = [l for l in raw[1:] if l.startswith(("HEAD:", "DATE:"))]
    body = [l for l in raw[1:] if not l.startswith(("HEAD:", "DATE:"))]
    if len(body) != 8: raise ValueError(f"expected 8 data lines, got {len(body)}")
    rows = [r.split() for r in body[:6]]
    n = max(len(r) for r in rows)
    width = 12 if n <= 12 else n
    lines = [[x.split(":", 1)[1].strip()] for x in extra]
    for i, r in enumerate(rows):
        lines.append([(a, b)[i % 2]] + r + ["-/-"] * (width - len(r)))
    for lab, f in ((a, body[6]), (b, body[7])):
        lines.append([lab] + [f])
    return bs.rebuild(lines, lambda x, y, k: bs.career_headline(x, y, k, published))


def main(slugs):
    pub = {l.split("\t")[0]: l.split("\t")[2] or None for l in INDEX.read_text(encoding="utf-8").splitlines()} if INDEX.exists() else {}
    register = cbx.read_register(cbx.REGISTER)
    files = [HAND / f"{s}.txt" for s in slugs] if slugs else sorted(HAND.glob("*.txt"))
    bad = 0
    for f in files:
        slug = f.stem
        try:
            text = build(f, pub.get(slug))
            cbx.parse("bs:" + slug, text)
            register["bs:" + slug] = text; print("OK", slug)
        except Exception as e:
            bad += 1; print("REFUSED", slug, e)
    cbx.REGISTER.write_text("".join(f"{k}\t{v}\n" for k, v in sorted(register.items())), encoding="utf-8")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
