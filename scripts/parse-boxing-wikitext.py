#!/usr/bin/env python3
"""Turn fetched Wikipedia wikitext (research/boxing-careers/wikitext/<slug>.wiki, scripts/fetch-boxing-wikipedia.py)
into the extract that scripts/build-boxing-careers.py reads: per boxer the "Professional boxing record" table rows,
cleaned of wiki markup, in table order, plus four infobox facts. Same shape as the hand-made 10 Dec extract.

A table that cannot be read cleanly (wrong column count, rowspans) is left out and listed, never guessed.
Wikipedia text is CC BY-SA 4.0.
"""
from __future__ import annotations
import argparse, json, re, sys, urllib.parse
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
WT = ROOT / "research" / "boxing-careers" / "wikitext"
KEEP_LAST = {"sort", "sortname", "nts", "dts"}


def templates(s: str) -> str:
    # innermost first
    pat = re.compile(r"\{\{([^{}]*)\}\}")
    while True:
        m = pat.search(s)
        if not m: return s
        parts = [p.strip() for p in m[1].split("|")]
        n = parts[0].strip().lower()
        args = [p for p in parts[1:] if "=" not in p or re.match(r"^\d+\s*=", p)]
        named = dict(p.split("=", 1) for p in parts[1:] if "=" in p)
        named = {k.strip().lower(): v.strip() for k, v in named.items()}
        if n in ("small", "nowrap", "nobr", "center", "big", "tooltip", "lang", "nobold", "smaller"):
            out = args[0] if n != "lang" else (args[1] if len(args) > 1 else "")
        elif n in ("abbr", "abbreviation"):
            out = args[0] if args else ""
        elif n in KEEP_LAST:
            out = args[-1] if args else ""
        elif n in ("dash", "ndash", "snd", "spaced ndash"):
            out = " – "
        elif n.startswith("birth date") or n == "bda" or n.startswith("birth-date"):
            nums = [a for a in args if re.fullmatch(r"\d{1,4}", a)]
            out = "%s-%02d-%02d" % (nums[0], int(nums[1]), int(nums[2])) if len(nums) >= 3 else ""
        elif n in ("height",):
            ft, inch = named.get("ft", ""), named.get("in", "")
            out = (ft + " ft " + inch + " in").strip() if ft else (named.get("m", "") + " m" if named.get("m") else "")
        elif n in ("convert", "cvt"):
            out = (args[0] + " " + args[1]) if len(args) >= 2 else ""
        elif n in ("frac",):
            out = "+".join(args[:1]) + ("+" + "/".join(args[1:3]) if len(args) >= 3 else ("/".join(args) if len(args) == 2 else ""))
        else:
            out = ""
        s = s[:m.start()] + out + s[m.end():]


def clean(s: str) -> str:
    s = re.sub(r"<ref[^>/]*/>", "", s)
    s = re.sub(r"<ref[^>]*>.*?</ref>", "", s, flags=re.S)
    s = re.sub(r"<!--.*?-->", "", s, flags=re.S)
    s = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]|]*)\]\]", r"\1", s)
    s = templates(s)
    s = re.sub(r"\[https?://\S+ ([^\]]*)\]", r"\1", s)
    s = re.sub(r"\s*<br\s*/?>\s*", ";;", s)
    s = re.sub(r";*;;", ";;", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = s.replace("'''", "").replace("''", "").replace("&nbsp;", " ")
    return re.sub(r"\s+", " ", s).strip()


def cell_value(c: str) -> str:
    # strip a leading attribute block: style="..."| or align=left|
    if "|" in c and not re.search(r"\[\[[^\]]*\|", c.split("|", 1)[0]) and "{{" not in c.split("|", 1)[0] and re.search(r"=", c.split("|", 1)[0]):
        c = c.split("|", 1)[1]
    return clean(c)


def record_table(text: str):
    m = re.search(r"^=+\s*Professional (?:boxing )?record\s*=+\s*$", text, re.I | re.M)
    if not m: return None, "no record section"
    rest = text[m.end():]
    nxt = re.search(r"^==[^=]", rest, re.M)
    sec = rest[:nxt.start()] if nxt else rest
    for t in re.findall(r"^\{\|.*?^\|\}", sec, re.S | re.M):
        if "rowspan" in t: return None, "rowspan in table"
        rows, cur = [], None
        header = []
        for line in t.splitlines()[1:]:
            if line.startswith("|-") or line.startswith("|}"):
                if cur is not None: rows.append(cur)
                cur = []
                continue
            if line.startswith("!"):
                header += [clean(x) for x in re.split(r"!!", line[1:])]
                continue
            if line.startswith("|") and cur is not None:
                body = line[1:]
                parts = re.split(r"\|\|", body) if "||" in body else [body]
                if body.startswith("|"):  # "||" at line start: an empty attribute
                    parts = [body[1:]]
                cur += parts
            elif cur is not None and cur:
                cur[-1] += " " + line
        rows = [r for r in rows if r]
        if not header or "Opponent" not in " ".join(header): continue
        out = [[cell_value(c) for c in r] for r in rows]
        if any(len(r) != len(header) for r in out):
            return None, "rows with %s cells, header %d" % (sorted({len(r) for r in out}), len(header))
        rows9, why = canonical(header, out)
        if why: return None, why
        return {"header": header, "rows": rows9}, ""
    return None, "no table with an Opponent column"


COLS = [("no", r"^no\.?$|^#$|^number"), ("result", r"^res(ult|\.)?$"), ("record", r"^record$"), ("opponent", r"^opponent"),
        ("type", r"^(type|method)$"), ("round", r"^(round|rd\.?|rnd\.?)(s)?(,? ?time)?$|^round, time$"), ("time", r"^time$"),
        ("date", r"^date$"), ("location", r"^(location|venue)$"), ("notes", r"^notes?$")]


def canonical(header, rows):
    """Rows in the 9-column order build-boxing-careers.py reads; a separate Time column joins the round."""
    pos = {}
    for i, h in enumerate(header):
        hl = h.strip().lower()
        for k, pat in COLS:
            if k not in pos and re.search(pat, hl): pos[k] = i; break
    need = ["no", "result", "record", "opponent", "type", "round", "date"]
    miss = [k for k in need if k not in pos]
    if miss: return None, "columns missing: " + ", ".join(miss) + " (header " + " | ".join(header) + ")"
    out = []
    for r in rows:
        rnd = r[pos["round"]] + (", " + r[pos["time"]] if "time" in pos and r[pos["time"]] else "")
        out.append([r[pos["no"]], r[pos["result"]], r[pos["record"]], r[pos["opponent"]], r[pos["type"]], rnd,
                    r[pos["date"]], r[pos["location"]] if "location" in pos else "", r[pos["notes"]] if "notes" in pos else ""])
    return out, ""


def infobox(text: str) -> dict:
    out = {}
    for k in ("birth_date", "height", "reach", "stance"):
        m = re.search(r"^\|\s*" + k + r"\s*=\s*(.*)$", text, re.M)
        if m: out[k] = clean(m[1])
    return {k: v for k, v in out.items() if v}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", required=True)
    ap.add_argument("slugs", nargs="*")
    a = ap.parse_args()
    idx = {l.split("\t")[0]: l.split("\t") for l in (WT / "index.tsv").read_text().splitlines()[1:]}
    names = {}
    boxers, skipped = {}, {}
    for slug in (a.slugs or sorted(idx)):
        f = WT / (slug + ".wiki")
        if not f.exists(): skipped[slug] = idx.get(slug, ["", "", "", "not fetched"])[3] or "not fetched"; continue
        text = f.read_text()
        tab, why = record_table(text)
        if not tab: skipped[slug] = why; continue
        title = idx[slug][1]
        boxers[slug] = {"name": re.sub(r"\s*\(boxer\)$", "", title), "page": "https://en.wikipedia.org/wiki/" + urllib.parse.quote(title.replace(" ", "_"), safe="_()'-.,"),
                        "boxrec": idx[slug][2], "infobox": infobox(text), "header": tab["header"], "rows": tab["rows"]}
    Path(a.out).write_text(json.dumps({"schema": 1, "retrieved": "", "how": "Wikipedia wikitext via the API (scripts/fetch-boxing-wikipedia.py), parsed by scripts/parse-boxing-wikitext.py.",
                                       "licence": "Wikipedia text CC BY-SA 4.0", "boxers": boxers, "skipped": skipped}, ensure_ascii=False, indent=1))
    print(len(boxers), "parsed;", len(skipped), "skipped")
    for k, v in skipped.items(): print("  skip", k, v)


if __name__ == "__main__":
    sys.exit(main())
