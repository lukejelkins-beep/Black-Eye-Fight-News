#!/usr/bin/env python3
"""Turn a compact BoxRec reading into the "boxrec" format scripts/read-official-results.py reads.

Why compact: BoxRec is read in the owner's own signed-in Chrome (owner's permission, 10 Dec 2026), and only a little
text can leave the browser per step. So the browser compares each BoxRec row with the boxer's Wikipedia row and
sends back, per boxer, "#slug|boxrecId|height|reach|stance|BoxRec bouts|Wikipedia bouts|=<Wikipedia bout numbers
where BoxRec agreed on date, opponent, result-method and round/scheduled>" then "~<bout number>:<BoxRec's opponent name>" for rows that agree on everything but the opponent's spelling,
then every other BoxRec row that did
not agree, in full ("date|opponent|W-UD|12/12"). Agreeing rows are rebuilt here from the Wikipedia row
(same normalisation as the browser), so the output holds every BoxRec row; opponents in agreeing rows are in the
spelling both sources share.
"""
from __future__ import annotations
import argparse, json, re, sys
from pathlib import Path

MONTHS = {m: i + 1 for i, m in enumerate("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split())}
RES = {"Win": "W", "Loss": "L", "Draw": "D", "NC": "NC", "No contest": "NC"}


def wdate(s):
    s = re.sub(r"\s+", " ", s.strip())
    m = re.fullmatch(r"(\d{1,2}) ([A-Z][a-z]+) (\d{4})", s)
    if m: d, mo, y = m[1], m[2], m[3]
    else:
        m = re.fullmatch(r"([A-Z][a-z]+) (\d{1,2}), (\d{4})", s)
        if not m: return s
        mo, d, y = m[1], m[2], m[3]
    k = MONTHS.get(mo[:3])
    return f"{y}-{k:02d}-{int(d):02d}" if k else s


def wnorm(r):
    res = RES.get(re.sub(r"^\{\{[a-z0-9]+(?=[A-Z])", "", r[1]), r[1])
    meth = r[4].split("|")[0].strip()
    m = re.match(r"^(\d+)(?: \((\d+)\))?", r[5].strip())
    rd = r[5]
    if m:
        sch = m[2] or (m[1] if re.fullmatch(r"UD|SD|MD|PTS|TD", meth) else "")
        rd = m[1] + "/" + sch
    return [wdate(r[6]), r[3].strip(), res + "-" + meth, rd]


def nums(spec):
    out = []
    for part in filter(None, spec.split(",")):
        a, _, b = part.partition("-")
        out += list(range(int(a), int(b or a) + 1))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("compact", type=Path)
    ap.add_argument("extract", type=Path)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--retrieved", required=True)
    a = ap.parse_args()
    ext = json.loads(a.extract.read_text())["boxers"]
    boxers, problems, tape = {}, {}, {}
    cur = None
    for line in a.compact.read_text().splitlines():
        if not line.strip(): continue
        if line.startswith("#"):
            p = line[1:].split("|")
            slug = p[0]
            if len(p) < 8 or not p[1].isdigit():
                problems[slug] = "|".join(p[1:]); cur = None; continue
            rows_by_no = {int(r[0]): wnorm(r) for r in ext[slug]["rows"]}
            eq = nums(p[7].lstrip("="))
            cur = boxers[slug] = {"boxrecId": int(p[1]), "rows": [rows_by_no[n] for n in eq], "boxrecBouts": int(p[5])}
            tape[slug] = {"height": p[2], "reach": p[3], "stance": p[4]}
        elif cur is not None and line.startswith("~"):
            no, _, opp = line[1:].partition(":")
            row = list(rows_by_no[int(no)]); row[1] = opp
            cur["rows"].append(row)
        elif cur is not None:
            cur["rows"].append(line.split("|"))
    for slug, v in boxers.items():
        if len(v["rows"]) != v.pop("boxrecBouts"):
            problems[slug] = "row count does not add up"
        v["rows"].sort(key=lambda r: r[0], reverse=True)
    boxers = {k: v for k, v in boxers.items() if k not in problems}
    a.out.write_text(json.dumps({
        "source": "BoxRec (boxrec.com), box-pro record per boxer", "format": "boxrec", "kind": "record-keeper",
        "url": "https://boxrec.com/en/box-pro/{id}", "retrieved": a.retrieved,
        "permission": "Owner says (10 Dec 2026) he has BoxRec's permission to use its data. Read signed in to the owner's account in his Chrome.",
        "columns": ["date", "opponent", "result-method", "round reached / scheduled"],
        "how": __doc__.split("\n\n")[1].replace("\n", " "),
        "tape": tape, "problems": problems, "boxers": boxers}, ensure_ascii=False, indent=1) + "\n")
    print(len(boxers), "boxers;", len(problems), "problems", problems)


if __name__ == "__main__":
    sys.exit(main())
