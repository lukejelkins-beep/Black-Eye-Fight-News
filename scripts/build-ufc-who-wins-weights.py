#!/usr/bin/env python3
"""Evidence for the "Who wins?" weight edge, and each fighter's home division (owner, 8 Dec 2026).

Reads the saved UFC stats build (data/ufc-stats/fighters/*.json and departed/*.json) and the bout weight classes:
data/ufc-bout-weight-classes.json by bout ID, else data/ufc-history-fights.json by date and both fighters (both UFCStats). A fighter's home division is the division of most of their labelled UFC
bouts (ties go to the latest). For the evidence, each bout between two fighters whose home divisions differ (each home
worked out without that bout) counts once: did the naturally heavier fighter win? Draws, no contests, catchweights and
unlabelled bouts are left out. Women and men are counted apart.

The raw count mixes in fighter quality (good fighters move up), so the edge used is fitted against the BEFN results
rating each fighter had going into the bout (data/ufc-stats/rating-timeline.json, with the win-chance scale k from
leaderboards.json): one number, the log-odds a fighter gains per division heavier, by maximum likelihood with the rating
gap as a fixed offset. Writes data/ufc-who-wins-weights.json.
No network; run after the stats build: python3 scripts/build-ufc-who-wins-weights.py [--check]
"""
import glob, json, math, sys
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "data/ufc-who-wins-weights.json"
MEN = ["flyweight", "bantamweight", "featherweight", "lightweight", "welterweight", "middleweight", "light-heavyweight", "heavyweight"]
WOMEN = ["womens-strawweight", "womens-flyweight", "womens-bantamweight", "womens-featherweight"]


def slug(label):
    return label.lower().replace("'", "").replace(" ", "-")


def build():
    weights = json.loads((ROOT / "data/ufc-bout-weight-classes.json").read_text())
    by_bout = {k: slug(v) for k, v in weights["bouts"].items() if slug(v) in MEN + WOMEN}
    history = json.loads((ROOT / "data/ufc-history-fights.json").read_text())["fights"]
    by_pair = {}
    for key, f in history.items():
        d = slug(f.get("weightClass") or "")
        if d in MEN + WOMEN:
            date, a, b = key.split("|")
            by_pair[(date, min(a, b), max(a, b))] = d
    fights, current, rounds_fields, as_of = {}, {}, {}, ""
    for path in sorted(glob.glob(str(ROOT / "data/ufc-stats/fighters/*.json")) + glob.glob(str(ROOT / "data/ufc-stats/departed/*.json"))):
        doc = json.loads(Path(path).read_text())
        fights[doc["slug"]] = doc.get("fights") or []
        current[doc["slug"]] = doc.get("divisionSlug")
        rounds_fields[doc["slug"]] = doc.get("roundFields") or []
        as_of = max(as_of, doc.get("asOf") or "")

    def label(slug_, f):
        d = by_bout.get(f.get("boutId"))
        if d:
            return d
        a, b = slug_.replace("-", ""), str(f.get("opponentSlug") or "").replace("-", "")
        return by_pair.get((f.get("date"), min(a, b), max(a, b)))

    def tally(slug_, skip=None):
        seen = Counter()
        latest = {}
        for f in fights.get(slug_, []):
            d = label(slug_, f)
            if not d or f.get("boutId") == skip:
                continue
            seen[d] += 1
            latest[d] = max(latest.get(d, ""), f.get("date") or "")
        return seen, latest

    def home(slug_, skip=None):
        seen, latest = tally(slug_, skip)
        if not seen:
            return None
        return max(seen, key=lambda d: (seen[d], latest[d]))

    timeline = json.loads((ROOT / "data/ufc-stats/rating-timeline.json").read_text())["fighters"]
    scale = json.loads((ROOT / "data/ufc-stats/leaderboards.json").read_text())["winChance"]

    def before(slug_, date):
        rating = scale["centre"]
        for point in timeline.get(slug_) or []:
            if point[0] < date:
                rating = point[1]
        return rating

    evidence = {"men": {}, "women": {}}
    fit_rows = []
    done = set()
    for s, fs in fights.items():
        for f in fs:
            bout, opp = f.get("boutId"), f.get("opponentSlug")
            if bout in done or not label(s, f) or opp not in fights or f.get("outcome") not in ("W", "L"):
                continue
            ha, hb = home(s, bout), home(opp, bout)
            if not ha or not hb:
                continue
            ladder = MEN if ha in MEN else WOMEN
            if (ha in MEN) != (hb in MEN):
                continue
            steps = ladder.index(ha) - ladder.index(hb)
            if steps == 0:
                continue
            done.add(bout)
            heavier_won = (f["outcome"] == "W") == (steps > 0)
            row = evidence["men" if ladder is MEN else "women"].setdefault(str(abs(steps)), [0, 0])
            row[0] += int(heavier_won)
            row[1] += 1
            heavy, light = (s, opp) if steps > 0 else (opp, s)
            k = scale["k"]["men" if ladder is MEN else "women"]
            fit_rows.append((abs(steps), k * (before(heavy, f["date"]) - before(light, f["date"])), heavier_won))
    edge, info = 0.0, 0.0
    for _ in range(50):
        grad = info = 0.0
        for steps, offset, won in fit_rows:
            p = 1 / (1 + math.exp(-(offset + edge * steps)))
            grad += (won - p) * steps
            info += p * (1 - p) * steps * steps
        edge += grad / info
    # Only departed fighters need a home division here: the active roster's division is the one they fight in now.
    homes = {}
    for s in fights:
        if Path(ROOT / f"data/ufc-stats/departed/{s}.json").exists():
            h = home(s)
            if h and h != current.get(s):
                homes[s] = h
    # Takedown defence for fighters the stats boards leave blank because opponents tried fewer than 20 takedowns on
    # them (owner, 9 Dec 2026, on Khabib's blank TD defence): [stopped, attempts faced], from 5 attempts up.
    alltime = json.loads((ROOT / "data/ufc-stats/alltime.json").read_text())
    td_col = alltime["rowFields"].index("tdDef")
    blank = {alltime["fighters"][r[0]][0] for r in alltime["rows"] if r[td_col] is None}
    td_small = {}
    for s in sorted(blank):
        fields = rounds_fields.get(s) or []
        if "takedowns" not in fields or "takedownAttempts" not in fields:
            continue
        t, a = fields.index("takedowns"), fields.index("takedownAttempts")
        landed = tried = 0
        for f in fights.get(s, []):
            if not f.get("statsComplete"):
                continue
            for rnd in f.get("rounds") or []:
                if len(rnd) > 3 and rnd[3]:
                    landed += rnd[3][t] or 0
                    tried += rnd[3][a] or 0
        if tried >= 5:
            td_small[s] = [tried - landed, tried]
    # Late rounds (owner, 9 Dec 2026: Khabib "dominated with takedowns and control ... isn't that pace?"): in rounds 2
    # and later of fights with full stats, the average of the fighter's share of significant strikes landed and their
    # share of control time (30 s added to each side, so a few seconds of control do not count as 100%). Needs 15
    # minutes of such rounds.
    late = {}
    for s, fs in fights.items():
        fields = rounds_fields.get(s) or []
        if "sigLanded" not in fields or "controlSec" not in fields:
            continue
        sl, cs = fields.index("sigLanded"), fields.index("controlSec")
        own_s = opp_s = own_c = opp_c = secs = 0
        for f in fs:
            if not f.get("statsComplete"):
                continue
            for rnd in f.get("rounds") or []:
                if rnd[0] < 2 or len(rnd) < 4 or not rnd[2] or not rnd[3]:
                    continue
                own_s += rnd[2][sl] or 0
                opp_s += rnd[3][sl] or 0
                own_c += rnd[2][cs] or 0
                opp_c += rnd[3][cs] or 0
                secs += rnd[1] or 0
        if secs >= 900 and own_s + opp_s:
            late[s] = round((own_s / (own_s + opp_s) + (own_c + 30) / (own_c + opp_c + 60)) / 2, 4)
    return {
        "schema": 1,
        "asOf": as_of,
        "source": "data/ufc-stats fighter files and rating-timeline.json (UFC bouts since Nov 2000); weight classes from data/ufc-bout-weight-classes.json and data/ufc-history-fights.json (UFCStats)",
        "method": "Bouts between fighters whose home divisions differ (home = division of most labelled UFC bouts, worked out without that bout). evidence: [heavier fighter won, bouts] by how many divisions apart. edgePerDivision: log-odds per division heavier, fitted with the BEFN results-rating gap going into each bout as an offset.",
        "divisions": {"men": MEN, "women": WOMEN},
        "evidence": {k: dict(sorted(v.items())) for k, v in evidence.items()},
        "edgePerDivision": round(edge, 3),
        "edgeStdErr": round(1 / math.sqrt(info), 3),
        "fitBouts": len(fit_rows),
        "home": dict(sorted(homes.items())),
        "tdDefSmall": td_small,
        "lateRounds": dict(sorted(late.items())),
    }


def main():
    doc = build()
    text = json.dumps(doc, ensure_ascii=False, separators=(",", ":")) + "\n"
    if "--check" in sys.argv:
        old = json.loads(OUT.read_text()) if OUT.exists() else None
        if old and {k: v for k, v in old.items() if k != "asOf"} == {k: v for k, v in doc.items() if k != "asOf"}:
            print("ok")
            return 0
        print("data/ufc-who-wins-weights.json is out of date", file=sys.stderr)
        return 1
    OUT.write_text(text)
    print(json.dumps(doc["evidence"]), len(doc["home"]), "home divisions")
    return 0


if __name__ == "__main__":
    sys.exit(main())
