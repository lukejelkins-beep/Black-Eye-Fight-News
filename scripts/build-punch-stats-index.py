#!/usr/bin/env python3
"""List every boxer with CompuBox counts (data/boxing/punch-stats/<slug>.json) in data/boxing/punch-stats-index.json,
so a boxer with counts but no career file still opens a profile with the Stats tab (owner, 11 Dec 2026: "use all of
this data to help build fighter profiles"). Re-run after the CompuBox files change; tests/test-boxing-careers.cjs
checks it is current."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
idx = {}
for f in sorted((ROOT / "data/boxing/punch-stats").glob("*.json")):
    d = json.loads(f.read_text())
    b = d.get("boxer")
    idx[f.stem] = {"name": b if isinstance(b, str) else (b or {}).get("name", ""), "bouts": len(d.get("bouts", []))}
(ROOT / "data/boxing/punch-stats-index.json").write_text(json.dumps({"schema": 1, "boxers": idx}, ensure_ascii=False, indent=1) + "\n")
print(len(idx), "boxers")
