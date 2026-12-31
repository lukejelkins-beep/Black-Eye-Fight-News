"""Boxerbook's 30-day list as the second source for upcoming boxing cards.

Dan Rafael's site refuses most reads from GitHub (10 of 60 got through, 10-31 Dec 2026), so
changes could wait days. Boxerbook's API takes automatic reads, and its terms allow personal,
non-commercial use with credit (https://boxerbook.com/terms). One request per run, no paging.

Boxerbook can be wrong too: on 23 Dec 2026 it still listed Garner v Dickens after it was
called off. So Dan Rafael's schedule has the last word, and Boxerbook acts only on NEWS:
  - when the schedule was read this run, Boxerbook changes nothing. Bouts both agree on are
    marked (secondSource), and Boxerbook cards the schedule leaves out are noted as skipped;
  - when it was not, a card that is new since then is added; a marked bout whose fighter now
    has another opponent is changed; and an automatic card Boxerbook used to list is removed
    after MISSES reads in a row without either main-event fighter.
Cards entered by hand are marked but never changed. Start times are not used: Boxerbook's were
hours out for two cards in December.
"""
from __future__ import annotations

from datetime import date
import re

import boxing_schedule as schedule

URL = "https://boxerbook.com/v1/schedule?when=30d"
CREDIT = "Data from Boxerbook (https://boxerbook.com)"
NOTE = CREDIT + "; bout order and start time not confirmed."
MISSES = 2
DIVISIONS = {
    "hea": "Heavyweight", "bri": "Bridgerweight", "cru": "Cruiserweight", "lhea": "Light Heavyweight",
    "smid": "Super Middleweight", "mid": "Middleweight", "swel": "Super Welterweight", "wel": "Welterweight",
    "slig": "Super Lightweight", "lig": "Lightweight", "sfea": "Super Featherweight", "fea": "Featherweight",
    "sban": "Super Bantamweight", "ban": "Bantamweight", "sfly": "Super Flyweight", "fly": "Flyweight",
    "lfly": "Light Flyweight", "min": "Minimumweight", "atom": "Atomweight",
}
COUNTRIES = {
    "US": "USA", "GB": "UK", "JP": "Japan", "MX": "Mexico", "PR": "Puerto Rico", "AU": "Australia", "NZ": "New Zealand",
    "CA": "Canada", "DE": "Germany", "FR": "France", "ES": "Spain", "IT": "Italy", "IE": "Ireland", "DK": "Denmark",
    "PL": "Poland", "TH": "Thailand", "PH": "Philippines", "ZA": "South Africa", "AR": "Argentina", "BR": "Brazil",
    "SA": "Saudi Arabia", "AE": "United Arab Emirates", "KZ": "Kazakhstan", "UA": "Ukraine", "BE": "Belgium",
}


def tokens(name):
    return {t for t in schedule.slug(name).split("-") if t not in ("jr", "sr", "ii", "iii")}


def same_person(a, b):
    """Same name, or the longest part shared ("Zhanibek"/"Janibek Alimkhanuly", "Jahyden [Franklin] Britton")."""
    ta, tb = tokens(a), tokens(b)
    if not ta or not tb:
        return False
    return ta == tb or any(len(t) >= 4 and t in other for t, other in ((max(ta, key=len), tb), (max(tb, key=len), ta)))


def same_bout(p, q):
    return any(same_person(p[0], x) and same_person(p[1], y) for x, y in (q, q[::-1]))


def read(payload):
    """Rows of the list: [{date, fighters, division, rounds, title, url, event}]. Raises when it is not a full list."""
    if not isinstance(payload, dict) or not isinstance(payload.get("events"), list) or not payload["events"]:
        raise ValueError("Boxerbook: no events in the answer")
    if payload.get("truncated"):
        raise ValueError("Boxerbook: the answer is cut short")
    rows = []
    for event in payload["events"]:
        for bout in event.get("bouts") or []:
            order = bout.get("display") if sorted(bout.get("display") or []) == ["a", "b"] else ["a", "b"]
            fighters = [" ".join(str((bout.get(side) or {}).get("name") or "").split()) for side in order]
            if bout.get("status") != "scheduled" or not all(fighters) or {schedule.key(f) for f in fighters} & {"tba", "tbd", "tbc"}:
                continue
            code = str(bout.get("division") or "")
            rows.append({
                "date": str(bout.get("date") or event.get("date")), "fighters": fighters,
                "division": DIVISIONS.get(code.removeprefix("w_"), "Weight class not confirmed"),
                "rounds": bout.get("scheduled_rounds"), "title": bout.get("title_text") or "",
                "url": bout.get("url") or event.get("url"), "event": event,
            })
    if not rows:
        raise ValueError("Boxerbook: no scheduled bouts in the answer")
    return rows


def bout_from(row):
    stake = schedule.title_note(row["title"])
    slugs = "-".join(schedule.slug(f) for f in row["fighters"])
    return {
        "id": f"boxerbook-{slugs}", "section": "announced", "fighters": list(row["fighters"]), "division": row["division"],
        "note": " · ".join(x for x in (stake, f"{row['rounds']} rounds" if row["rounds"] else "") if x),
        "source": row["url"], "secondSource": row["url"],
    }


def build_cards(rows, checked_at, today):
    """Televised or world-title cards after today, main event (biggest stake, then longest) first."""
    groups = {}
    for row in rows:
        groups.setdefault(row["event"]["id"], []).append(row)
    cards = []
    for group in groups.values():
        event, day = group[0]["event"], group[0]["date"]
        if day <= today.isoformat():
            continue
        world = [schedule.is_world_title(r["title"]) for r in group]
        if not (event.get("broadcasts") or any(world)):
            continue
        group = sorted(group, key=lambda r: (-schedule.is_world_title(r["title"]), -(r["rounds"] or 0)))
        bouts, seen = [], []
        for row in group:
            if not any(same_person(f, s) for f in row["fighters"] for s in seen):
                seen += row["fighters"]
                bouts.append(bout_from(row))
        first, second = bouts[0]["fighters"]
        cards.append({
            "id": f"{schedule.slug(first)}-{schedule.slug(second)}-{day}", "date": day, "sport": "boxing", "promotion": "Boxing",
            "title": f"{first} vs {second}",
            "location": ", ".join(x for x in (event.get("venue"), event.get("city"), COUNTRIES.get(event.get("country"))) if x),
            "source": event.get("url") or bouts[0]["source"], "verifiedAt": checked_at[:10], "addedBy": schedule.ADDED_BY,
            "note": NOTE, "bouts": bouts, "sourceAccessible": True, "sourceLastCheckedAt": checked_at,
        })
    return cards


def near(a, b):
    return abs((date.fromisoformat(a) - date.fromisoformat(b)).days) <= 1


def listed(card, events):
    names = [f for b in card["bouts"] for f in b["fighters"]]
    return any(e.get("sport") == "boxing" and near(card["date"], e["date"])
               and any(same_person(n, f) for n in names for b in e["bouts"] for f in b["fighters"]) for e in events)


def apply(events, rows, checked_at, today, schedule_read, skipped):
    """Update `events` in place. Returns (log lines, card ids to skip until the schedule is read again)."""
    log, last = [], max(r["date"] for r in rows)
    for card in [e for e in events if e.get("sport") == "boxing" and today.isoformat() < e["date"] <= last]:
        day = [r for r in rows if near(r["date"], card["date"])]
        auto = schedule.is_auto(card)
        main = card["bouts"][0]
        was_listed = bool(main.get("secondSource"))
        present = any(same_person(f, x) for f in main["fighters"] for r in day for x in r["fighters"])
        for i, bout in enumerate(card["bouts"]):
            match = next((r for r in day if same_bout(bout["fighters"], r["fighters"])), None)
            if match:
                bout["secondSource"] = match["url"]
                continue
            if schedule_read or not auto or not bout.get("secondSource"):
                continue
            change = next((r for r in day if sum(any(same_person(f, x) for x in r["fighters"]) for f in bout["fighters"]) == 1), None)
            others = [f for b in card["bouts"] if b is not bout for f in b["fighters"]]
            if not change or any(same_person(f, o) for f in change["fighters"] for o in others):
                continue
            log.append(f"{' vs '.join(bout['fighters'])} is now {' vs '.join(change['fighters'])}")
            card["bouts"][i] = {**bout_from(change), "section": bout["section"]}
            if i == 0:
                card["title"] = " vs ".join(change["fighters"])
        if schedule_read or present or not (auto and was_listed):
            card.pop("secondSourceMisses", None)
            continue
        card["secondSourceMisses"] = card.get("secondSourceMisses", 0) + 1
        if card["secondSourceMisses"] >= MISSES:
            events.remove(card)
            log.append(f"removed {card['title']} ({card['date']}): Boxerbook no longer lists it")
    unlisted = [c for c in build_cards(rows, checked_at, today) if not listed(c, events)]
    if schedule_read:
        return log, sorted(c["source"] for c in unlisted)
    # Without a list from a day both were read, a card called off cannot be told from a new one.
    if skipped is not None:
        for card in unlisted:
            if card["source"] not in skipped:
                events.append(card)
                log.append(f"added {card['title']} ({card['date']})")
    return log, skipped
