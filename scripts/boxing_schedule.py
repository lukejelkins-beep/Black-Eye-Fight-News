"""Upcoming boxing cards from Dan Rafael's daily fight schedule.

refresh-upcoming-cards.py already read this schedule, but only to add bouts to boxing
cards an editor had typed in. Nothing could add a boxing card, so when the last typed-in
card finished (19 Dec 2026) the Boxing tab went empty.

Rules:
  - a card is listed when the schedule names a broadcaster for it or it holds a world
    title fight, and it is at most HORIZON_DAYS away. Small club shows are left out;
  - only pairings with two named fighters are listed; TBA opponents are left out;
  - a card an editor entered always wins: no automatic card is made for a day (either
    side) on which an editor's boxing card holds one of the same fighters;
  - automatic cards (addedBy below) follow the schedule until the day before the event, so
    a changed opponent, a new date or a cancelled card is picked up. To take a card over
    by hand, delete its addedBy field;
  - if far fewer cards are read than are listed, the page has probably changed layout or
    been cut short, and nothing is removed.
Pure functions; the fetch is in refresh-upcoming-cards.py.
"""
from __future__ import annotations

from datetime import date, timedelta
import re
import unicodedata

ADDED_BY = "scripts/boxing_schedule.py"
HORIZON_DAYS = 60
# The schedule keeps a card for a few days after it was held; older than this means next year.
PAST_DAYS = 30
# "WBA-NABA title", "WBC International title": regional belts that carry a world body's name.
REGIONAL_BELT = re.compile(r"\b(?:NAB[AFO]|Inter-?Continental|International|Continental|Silver|Youth|Oriental|Asia\w*|Latino)\b", re.I)
BODIES = re.compile(r"\b(?:WBC|WBA|IBF|WBO)\b")
NOTE = "From Dan Rafael's fight schedule; bout order and start time not confirmed."


def key(name):
    plain = unicodedata.normalize("NFKD", str(name or ""))
    plain = "".join(c for c in plain if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]", "", plain.casefold())


def slug(name):
    plain = unicodedata.normalize("NFKD", str(name or "")).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", plain).strip("-")


def section_date(month, day, today):
    """The schedule prints no year: the first such date that is not well in the past."""
    for year in (today.year, today.year + 1):
        try:
            when = date(year, month, day)
        except ValueError:
            continue
        if when >= today - timedelta(days=PAST_DAYS):
            return when
    return None


def split_place(place):
    """('San Juan, Puerto Rico', 'DAZN, TNT, truTV') from 'San Juan, Puerto Rico (DAZN, TNT, truTV)'."""
    m = re.match(r"^(.*?)\s*\(([^()]+)\)\s*$", place)
    return (m.group(1).strip(), m.group(2).strip()) if m else (place.strip(), "")


def title_note(detail):
    """What the schedule says is at stake, or '' when it names no title."""
    text = detail or ""
    body = "/".join(dict.fromkeys(BODIES.findall(text)))
    if re.search(r"\bexhibition\b", text, re.I):
        return "Exhibition"
    if re.search(r"\beliminator\b", text, re.I):
        return f"{body} title eliminator".strip()
    if body and REGIONAL_BELT.search(text):
        return "Regional title"
    if body and re.search(r"\bunification\b", text, re.I):
        return f"{body} world title unification"
    if body and re.search(r"\btitles?\b", text, re.I):
        vacant = "Vacant " if re.search(r"(?:\bfor|^) ?vacant (?!.*\band\b)", text, re.I) else ""
        if re.search(r"\binterim\b", text, re.I):
            return f"{vacant}{body} interim title"
        if re.search(r"\bregular\b", text, re.I):
            return f"{vacant}{body} regular title"
        return f"{vacant}{body} world title" + ("s" if "/" in body else "")
    regional = [n for n in ("British", "Commonwealth", "European") if re.search(rf"\b{n}\b", text)]
    if regional and re.search(r"\btitles?\b", text, re.I):
        return " and ".join(regional) + (" titles" if len(regional) > 1 else " title")
    return ""


def is_world_title(detail):
    return " world title" in title_note(detail)


def build_cards(sections, source, checked_at, today, weight_class):
    """Card per (month, day, place) section of parse_bout_lines that passes the rules above."""
    cards = []
    for (month, day, place), rows in sections.items():
        when = section_date(month, day, today)
        if when is None or not today <= when <= today + timedelta(days=HORIZON_DAYS):
            continue
        location, broadcaster = split_place(place)  # only used to tell a televised card from a club show
        if location.upper().startswith("TBA"):
            continue
        if not broadcaster and not any(is_world_title(detail) for *_, detail in rows):
            continue
        bouts, seen = [], set()
        for first, second, rounds, detail in rows:
            pair = {key(first), key(second)}
            # One fighter in two bouts of a card is a source error; the first listed stands.
            if len(pair) != 2 or "" in pair or pair & seen:
                continue
            seen |= pair
            stake = title_note(detail)
            bouts.append({
                "id": f"rafael-{slug(first)}-{slug(second)}",
                "section": "announced",
                "fighters": [first, second],
                "division": weight_class(detail),
                "note": " · ".join(x for x in (stake, f"{rounds} rounds" if rounds else "") if x),
                "source": source,
            })
        if not bouts:
            continue
        first, second = bouts[0]["fighters"]
        cards.append({
            "id": f"{slug(first)}-{slug(second)}-{when.isoformat()}",
            "date": when.isoformat(),
            "sport": "boxing",
            "promotion": "Boxing",
            "title": f"{first} vs {second}",
            "location": location,
            "source": source,
            "verifiedAt": checked_at[:10],
            "addedBy": ADDED_BY,
            "note": NOTE,
            "bouts": bouts,
            "sourceAccessible": True,
            "sourceLastCheckedAt": checked_at,
        })
    return cards


def is_auto(event):
    return event.get("addedBy") == ADDED_BY


def _fighters(event):
    return {key(n) for b in event.get("bouts", []) for n in b.get("fighters", [])}


def _same_card(card, event):
    gap = abs((date.fromisoformat(card["date"]) - date.fromisoformat(event["date"])).days)
    return gap <= 1 and bool(_fighters(card) & _fighters(event))


def sync(events, cards, today):
    """Bring the automatic boxing cards in `events` in line with `cards`, in place.

    Returns {"added": titles, "removed": titles, "held": bool}; held means the read looked
    incomplete, so nothing was removed."""
    by_hand = [e for e in events if e.get("sport") == "boxing" and not is_auto(e)]
    cards = [c for c in cards if not any(_same_card(c, e) for e in by_hand)]
    # A card is frozen from its own day on: results import retires it, and the schedule drops it.
    live = [e for e in events if is_auto(e) and e["date"] > today.isoformat()]
    frozen = {e["id"] for e in events if is_auto(e)} - {e["id"] for e in live}
    wanted = {c["id"]: c for c in cards if c["id"] not in frozen}
    held = len(wanted) * 2 < len(live)
    added, removed = [], []
    for event in live:
        card = wanted.pop(event["id"], None)
        if card:
            old = {frozenset(map(key, b["fighters"])): b for b in event["bouts"]}
            card["bouts"] = [{**old.get(frozenset(map(key, b["fighters"])), {}), **b} for b in card["bouts"]]
            card["verifiedAt"] = event.get("verifiedAt", card["verifiedAt"])
            event.update(card)
        elif not held or any(_same_card(event, e) for e in by_hand):
            events.remove(event)
            removed.append(event["title"])
    for card in wanted.values():
        events.append(card)
        added.append(card["title"])
    return {"added": added, "removed": removed, "held": held}
