#!/usr/bin/env python3
"""List UFC roster and Fighters hub fighters who have no action photo or no full-body cut-out.

Owner request, 8 Dec 2026 ("Can you automate it please?"): when new fighters join the UFC roster or the
Fighters hub, their action and full-body photos should be found without anyone being asked. UFC.com turns
away GitHub's and the cloud's addresses (403 from its Varnish cache, checked 8 Dec 2026), so the fetching is
done by the owner's own Mac (scripts/mac/befn-action-photos.py), which reads the list this script writes.

Writes qa/action-photos/wanted.csv (the Mac runner's input) and qa/action-photos/wanted.md (for people).
Fighters in qa/action-photos/skips.json (no UFC.com page, refused on review, ...) are left out until the
skip's `until` date passes, so the same miss is not fetched every week.

Priority: 1 champions, officially ranked fighters and everyone on an upcoming UFC card (data/upcoming-cards.json),
newcomers included, so photos land before fight week (owner, 9 Dec 2026); 2 the hub's reviewed cohorts (contenders,
prospects, roster profiles); 3 everyone else on the current roster.
"""
import argparse
import csv
import json
import re
import sys
import unicodedata
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HUB_FILES = ("data/ufc-contender-profiles.json", "data/ufc-prospect-profiles.json", "data/ufc-roster-profiles.json")
FIELDS = ["priority", "sport", "division", "rank_or_belt", "fighter", "slug", "needs", "ufc_page", "have_now"]


def read_json(path, default=None):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def ufc_page_slug(source):
    """The slug of a https://www.ufc.com/athlete/<slug> page, or ''."""
    source = source or ""
    marker = "ufc.com/athlete/"
    return source.split(marker, 1)[1].split("?")[0].strip("/") if marker in source else ""


def name_key(name):
    t = unicodedata.normalize("NFKD", name or "")
    return re.sub(r"[^a-z0-9]", "", "".join(c for c in t if not unicodedata.combining(c)).lower())


def slugify(name):
    t = unicodedata.normalize("NFKD", (name or "").replace("'", "").replace("\u2019", ""))
    t = "".join(c for c in t if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9]+", "-", t).strip("-")


def upcoming_newcomers(root, people, today):
    """Moves roster fighters on UFC cards from today on to priority 1 and returns the ones not on the roster yet
    (debuts, returns) as new rows. Matched to the roster
    through data/ufc-stats/names.json (Benoît Saint Denis is benoit-saint-denis, Cam Nelson is cameron-nelson)."""
    names = ((read_json(root / "data/ufc-stats/names.json", {}) or {}).get("names")) or {}
    aliases = (((read_json(root / "data/cutout-standard-index.json", {}) or {}).get("aliases")) or {}).get("ufc") or {}
    by_alias = {v: k for k, v in aliases.items()}
    out = {}
    for ev in (read_json(root / "data/upcoming-cards.json", {}) or {}).get("events") or []:
        if ev.get("promotion") != "UFC" or (ev.get("date") or "") < today:
            continue
        for bout in ev.get("bouts") or []:
            for name in bout.get("fighters") or []:
                key = name_key(name)
                slug = names.get(key) or names.get(re.sub(r"(jr|sr|ii|iii)$", "", key)) or slugify(name)
                slug = by_alias.get(slug, slug)
                if not slug or slug in out:
                    continue
                if slug in people:
                    people[slug]["priority"] = 1
                    people[slug]["rank_or_belt"] = people[slug]["rank_or_belt"] or f"upcoming {ev.get('date')}"
                    continue
                out[slug] = {"slug": slug, "fighter": name, "division": bout.get("division") or bout.get("weightClass") or "",
                             "rank_or_belt": f"upcoming {ev.get('date')}", "priority": 1,
                             "ufc_page": f"https://www.ufc.com/athlete/{slug}"}
    return out


def cohort(root, today=None):
    """{slug: row} for the current UFC roster, the hub's reviewed profiles and newcomers on upcoming UFC cards."""
    today = today or date.today().isoformat()
    people = {}
    for f in sorted((root / "data/ufc-stats/fighters").glob("*.json")):
        d = read_json(f, {}) or {}
        slug = d.get("slug") or f.stem
        champ = str(d.get("champion")).lower() == "true"
        rank = str(d.get("officialRank") or "").strip()
        ranked = champ or (rank.isdigit() and 0 < int(rank) <= 15)
        people[slug] = {"slug": slug, "fighter": d.get("name") or slug, "division": d.get("division") or "",
                        "rank_or_belt": "C" if champ else (rank if ranked else ""),
                        "priority": 1 if ranked else 3, "ufc_page": f"https://www.ufc.com/athlete/{slug}"}
    for rel in HUB_FILES:
        d = read_json(root / rel, {}) or {}
        for slug, v in (d.get("fighters") or {}).items():
            row = people.setdefault(slug, {"slug": slug, "fighter": v.get("name") or slug,
                                           "division": v.get("division") or "", "rank_or_belt": "", "priority": 2,
                                           "ufc_page": f"https://www.ufc.com/athlete/{slug}"})
            row["priority"] = min(row["priority"], 2)
            if not row["rank_or_belt"]:
                row["rank_or_belt"] = (v.get("category") or "").lower()
            page = ufc_page_slug(v.get("source"))
            if page:  # the hub records the exact UFC.com page (e.g. Alatengheili is heili-alateng)
                row["ufc_page"] = f"https://www.ufc.com/athlete/{page}"
    people.update(upcoming_newcomers(root, people, today))
    return people


def has_file(root, rel):
    """A register row only counts when its picture is really there (Ikram Aliskerov's full-body cut-out was a
    0-byte file on main on 8 Dec 2026)."""
    p = root / rel if rel else None
    return bool(p and p.is_file() and p.stat().st_size > 0)


def has_action(root, action, slug):
    return slug in action and has_file(root, action[slug].get("file") or f"assets/img/action/{slug}.webp")


def has_fullbody(root, full, slug):
    return bool((full.get(slug) or {}).get("ok")) and has_file(root, f"assets/img/fullbody-cutouts/{slug}.webp")


def active_skips(root, today):
    doc = read_json(root / "qa/action-photos/skips.json", {}) or {}
    out = {}
    for slug, s in (doc.get("skips") or {}).items():
        until = s.get("until") or "9999-12-31"
        if until >= today:
            out[slug] = s
    return out


def compute(root, today=None):
    today = today or date.today().isoformat()
    action = (read_json(root / "data/ufc-action-photo-register.json", {}) or {}).get("photos") or {}
    full = (read_json(root / "data/fullbody-cutout-register.json", {}) or {}).get("cutouts") or {}
    skips = active_skips(root, today)
    rows, skipped = [], []
    for slug, r in cohort(root, today).items():
        has_act = has_action(root, action, slug)
        has_full = has_fullbody(root, full, slug)
        needs = [k for k, have in (("action", has_act), ("fullbody", has_full)) if not have]
        s = skips.get(slug) or {}
        needs = [k for k in needs if k not in (s.get("kinds") or ["action", "fullbody"])] if s else needs
        if s and not needs:
            skipped.append({**r, "reason": s.get("reason", "")})
            continue
        if not needs:
            continue
        have = [k for k, h in (("action", has_act), ("full-body", has_full)) if h]
        rows.append({**r, "sport": "UFC", "needs": "+".join(needs), "have_now": "+".join(have) or "none"})
    rows.sort(key=lambda r: (r["priority"], r["division"], r["fighter"]))
    skipped.sort(key=lambda r: r["fighter"])
    return rows, skipped


def write(root, rows, skipped, today):
    out = root / "qa/action-photos"
    out.mkdir(parents=True, exist_ok=True)
    with (out / "wanted.csv").open("w", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=FIELDS, extrasaction="ignore", lineterminator="\n")
        w.writeheader()
        w.writerows(rows)
    by = {1: "Champions, ranked and on upcoming cards", 2: "Fighters hub profiles", 3: "Rest of the roster"}
    lines = [f"# Fighters without an action photo or full-body cut-out ({today})", "",
             f"{len(rows)} fighters: {sum(1 for r in rows if 'action' in r['needs'])} need an action photo, "
             f"{sum(1 for r in rows if 'fullbody' in r['needs'])} need a full-body cut-out. "
             f"{len(skipped)} left out by qa/action-photos/skips.json.", ""]
    for p in (1, 2, 3):
        group = [r for r in rows if r["priority"] == p]
        lines += [f"## {by[p]} ({len(group)})", ""]
        lines += [f"- {r['fighter']} ({r['division'] or 'no division'}{', ' + r['rank_or_belt'] if r['rank_or_belt'] else ''}): "
                  f"needs {r['needs'].replace('+', ' and ')}" for r in group] or ["- none"]
        lines.append("")
    if skipped:
        lines += ["## Left out (skips.json)", ""] + [f"- {r['fighter']}: {r['reason']}" for r in skipped] + [""]
    (out / "wanted.md").write_text("\n".join(lines), encoding="utf-8")


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    ap.add_argument("--root", default=str(ROOT))
    ap.add_argument("--today", default=None)
    a = ap.parse_args(argv)
    root, today = Path(a.root), a.today or date.today().isoformat()
    rows, skipped = compute(root, today)
    write(root, rows, skipped, today)
    p1 = sum(1 for r in rows if r["priority"] == 1)
    print(f"{len(rows)} fighters need a photo ({p1} champions, ranked or on upcoming cards); {len(skipped)} skipped.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
