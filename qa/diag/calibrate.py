import json, sys, random, importlib.util
from pathlib import Path
root = Path('.')
spec = importlib.util.spec_from_file_location("imp", "scripts/import-action-photos.py"); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
F = m.Faces(); print("faces ok", F.ok)
act = json.load(open('data/ufc-action-photo-register.json'))['photos']
full = json.load(open('data/fullbody-cutout-register.json'))['cutouts']
slugs = [s for s in act if m.reference_for(root, s)]
random.seed(1)
out = []
for s in sorted(act):
    ref = m.reference_for(root, s)
    v, sc = F.verdict(act[s]['file'], ref)
    other = random.choice([x for x in slugs if x != s])
    v2, sc2 = F.verdict(act[s]['file'], m.reference_for(root, other))
    out.append(("action", s, v, sc, v2, sc2))
for s in sorted(full):
    if not full[s].get('ok'): continue
    p = f'assets/img/fullbody-cutouts/{s}.webp'
    if not Path(p).exists() or Path(p).stat().st_size == 0: continue
    v, sc = F.verdict(p, m.reference_for(root, s))
    other = random.choice([x for x in slugs if x != s])
    v2, sc2 = F.verdict(p, m.reference_for(root, other))
    out.append(("fullbody", s, v, sc, v2, sc2))
from collections import Counter
lines = [f"{k}\t{s}\t{v}\t{sc}\tother:{v2}\t{sc2}" for k, s, v, sc, v2, sc2 in out]
c = Counter((k, v) for k, s, v, sc, v2, sc2 in out); c2 = Counter((k, v2) for k, s, v, sc, v2, sc2 in out)
Path('qa/diag').mkdir(parents=True, exist_ok=True)
Path('qa/diag/face-calibration.txt').write_text("own: " + str(c) + "\nother: " + str(c2) + "\n" + "\n".join(lines) + "\n")
print(c, c2)
