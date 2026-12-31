"""Check announced cards every three hours; add only explicitly published named pairings.
No guesses about opponents, weight divisions, undercard placement, or event dates.
"""
from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from html import unescape
from html.parser import HTMLParser
from http.client import IncompleteRead
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import Request, urlopen
import hashlib
import json
import os
import re
import sys
import unicodedata
import xml.etree.ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parent))
import boxing_schedule  # noqa: E402
import boxing_second_source  # noqa: E402
import one_schedule  # noqa: E402  (sibling module; works when loaded by path in tests)
import espn_pfl_schedule  # noqa: E402
import ksw_schedule  # noqa: E402
import upcoming_two_source_records  # noqa: E402

DATA = Path("data/upcoming-cards.json")
USER_AGENT = "Mozilla/5.0 (compatible; BlackEyeFightNews/1.0; card-monitor)"
FALLBACK_SCHEDULE = "https://danrafael.substack.com/p/the-updated-daily-fight-schedule-799"
FEED = "https://danrafael.substack.com/feed"
SPORTS = {"boxing"}
MONTHS = "January February March April May June July August September October November December".split()
MONTH_NUMBER = {m.lower(): i + 1 for i, m in enumerate(MONTHS)}
ROUND_BOUT = re.compile(
    r"^\s*([^,\n]{3,100}?)\s+vs\.?\s+([^,\n]{3,100}?),(?:\s*rematch,)?\s*(\d{1,2}(?:\s+or\s+\d{1,2})?)\s+rounds?\b(?:,\s*(.*))?$",
    re.IGNORECASE,
)
HEADING = re.compile(r"^(" + "|".join(MONTHS) + r")\s+(\d{1,2}):\s*(.{2,120})$", re.I)


class PageText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.lines = []
        self.buf = []
        self.skip = 0

    def handle_starttag(self, tag, attrs):
        if tag in ("script", "style"):
            self.skip += 1
        if tag in ("p", "li", "h1", "h2", "h3", "h4", "br"):
            self.flush()

    def handle_endtag(self, tag):
        if tag in ("script", "style") and self.skip:
            self.skip -= 1
        if tag in ("p", "li", "h1", "h2", "h3", "h4"):
            self.flush()

    def handle_data(self, data):
        if not self.skip:
            self.buf.append(data)

    def flush(self):
        if self.buf:
            line = re.sub(r"\s+", " ", unescape("".join(self.buf))).strip()
            if line:
                self.lines.append(line)
            self.buf = []


def webpage(url, cap=1_200_000, timeout=14):
    if urlsplit(url).scheme != "https":
        raise ValueError("HTTPS sources only")
    req = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "text/html,application/rss+xml,*/*"})
    with urlopen(req, timeout=timeout) as response:
        status = response.status
        data = response.read(cap)
    if status != 200 or not data:
        raise ValueError(f"Source returned HTTP {status}")
    return data.decode("utf-8", "replace")


def latest_schedule():
    try:
        feed = ET.fromstring(webpage(FEED))
        for item in feed.findall(".//item"):
            title = item.findtext("title", "")
            link = item.findtext("link", "").strip()
            if "daily fight schedule" in title.lower() and link.startswith("https://"):
                return link
    except Exception as exc:
        print(f"Schedule feed unavailable ({type(exc).__name__}); using last-known source.")
    return FALLBACK_SCHEDULE


def simplify(s):
    """Accents are folded so "Cédric Doumbé" and the schedule's "Cedric Doumbe" are one fighter."""
    plain = unicodedata.normalize("NFKD", str(s))
    plain = "".join(c for c in plain if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9]", "", plain.casefold())


def round_count(text):
    """12 from "12"; None from "10 or 12", which is still undecided."""
    return int(text) if text.isdigit() else None


def weight_class(detail):
    # The schedule is typed by hand ("junor featherweights"): a misspelt "junior" must not
    # turn a super bantamweight bout into a featherweight one.
    text = re.sub(r"\bjun[a-z]{0,4}r\b", "junior", (detail or "").lower())
    for key, output in [
        ("super middleweight", "Super Middleweight"),
        ("super welterweight", "Super Welterweight"),
        ("junior middleweight", "Super Welterweight"),
        ("light heavyweight", "Light Heavyweight"),
        ("super featherweight", "Super Featherweight"),
        ("junior lightweight", "Super Featherweight"),
        ("super lightweight", "Super Lightweight"),
        ("junior welterweight", "Super Lightweight"),
        ("super bantamweight", "Super Bantamweight"),
        ("junior featherweight", "Super Bantamweight"),
        ("light flyweight", "Light Flyweight"),
        ("junior flyweight", "Light Flyweight"),
        ("super flyweight", "Super Flyweight"),
        ("junior bantamweight", "Super Flyweight"),
        ("heavyweight", "Heavyweight"),
        ("cruiserweight", "Cruiserweight"),
        ("middleweight", "Middleweight"),
        ("welterweight", "Welterweight"),
        ("lightweight", "Lightweight"),
        ("featherweight", "Featherweight"),
        ("bantamweight", "Bantamweight"),
        ("flyweight", "Flyweight"),
        ("strawweight", "Strawweight"),
    ]:
        if key in text:
            return output
    return "Weight class not confirmed"


def parse_bout_lines(page):
    """Read only clearly structured matchup lines within dated place sections."""
    p = PageText()
    p.feed(page)
    p.flush()
    grouped = {}
    current = None
    for line in p.lines:
        h = HEADING.match(line)
        if h:
            current = (MONTH_NUMBER[h.group(1).lower()], int(h.group(2)), h.group(3).strip())
            grouped.setdefault(current, [])
            continue
        if current is None or " vs" not in line.lower():
            continue
        m = ROUND_BOUT.match(line)
        if not m:
            continue
        left, right, rounds, detail = m.groups()
        # Jaron “Boots” Ennis is Jaron Ennis everywhere else on the site.
        left, right = (" ".join(re.sub('[“"][^”"]*[”"]', " ", n).split()) for n in (left, right))
        if not left or not right:
            continue
        if (not left[0].isupper() or not right[0].isupper() or
                simplify(right) in ("tba", "opponenttba") or
                simplify(left) in ("tba", "opponenttba")):
            continue
        if len(left.split()) > 7 or len(right.split()) > 7:
            continue
        grouped[current].append((left, right, round_count(rounds), detail or ""))
    return grouped


def matching_block(event, sections):
    if event.get("sport") not in SPORTS:
        return []
    try:
        when = date.fromisoformat(event["date"])
    except (ValueError, KeyError):
        return []
    # The schedule prints no year. Its December page lists January cards, so a card counts as
    # this one's when it is under a year away; the headline names below must match as well.
    if abs((when - datetime.now(timezone.utc).date()).days) > 330:
        return []
    existing = event.get("bouts", [])
    if not existing or len(existing[0].get("fighters", [])) < 2:
        return []
    primary = existing[0]["fighters"]
    aliases = [
        (simplify(primary[0]), simplify(primary[1])),
        (simplify(event.get("title", "").split(" vs ")[0]), simplify(event.get("title", "").split(" vs ")[-1])),
    ]
    for (mm, dd, location), rows in sections.items():
        if (mm, dd) != (when.month, when.day):
            continue
        if any((simplify(a), simplify(b)) in aliases or (simplify(b), simplify(a)) in aliases for a, b, _, _ in rows):
            return rows
    return []


def merge_bouts(event, rows, source):
    """Only append undisputed two-name matchups in the same event; order stays TBC."""
    existing = event.get("bouts", [])
    found = 0
    for first, second, rounds, detail in rows:
        pair = {simplify(first), simplify(second)}
        if len(pair) != 2 or "tba" in pair:
            continue
        duplicate = any({simplify(n) for n in b.get("fighters", [])} == pair for b in existing)
        if duplicate:
            continue
        # A TBA pairing may be upgraded, but a fighter already booked against
        # a named opponent must NEVER receive a second bout automatically.
        unknown = {"tba", "opponenttba", "fightertbc"}
        tba = next((b for b in existing
                    if simplify(first) in {simplify(n) for n in b.get("fighters", [])}
                    and any(simplify(n) in unknown for n in b.get("fighters", []))), None)
        if tba:
            # The second name could already belong to another fight.
            if any(b is not tba and simplify(second) in
                   {simplify(n) for n in b.get("fighters", [])} for b in existing):
                print(f"Conflicting schedule replacement skipped: {first} vs {second}")
                continue
            tba["fighters"] = [first, second]
            tba["source"] = source
            tba["note"] = (tba.get("note", "") + " · Opponent named in independent schedule").strip(" ·")
        else:
            known = {simplify(n) for b in existing for n in b.get("fighters", [])}
            if pair & known:
                print(f"Conflicting schedule pairing skipped pending editorial review: {first} vs {second}")
                continue
            event["bouts"].append({
                "id": "schedule-" + hashlib.sha256((event["id"] + first + second).encode()).hexdigest()[:10],
                "section": "announced",
                "fighters": [first, second],
                "division": weight_class(detail),
                "note": (f"{rounds} rounds · " if rounds else "") + "Named in independent schedule; placement awaiting verification",
                "source": source,
            })
        found += 1
    return found



# These public event pages list the named pairings and both fighters' records.
# Records are accepted only when BOTH names match an existing scheduled bout.
FIGHTMAG_RECORD_PAGES = {
    "pacheco-fulghum-2026-11-14": "https://schedule.fightmag.com/events/diego-pacheco-vs-darius-fulghum/",
    "pfl-dubai-2026-11-14": "https://schedule.fightmag.com/events/pfl-dubai-november-14-2026/",
    "ufc-334-2026-11-14": "https://schedule.fightmag.com/events/ufc-334/",
    "azim-valenzuela-2026-12-04": "https://schedule.fightmag.com/events/adam-azim-vs-gabriel-gollaz-valenzuela/",
}
RECORD_TOKEN = r"\d{1,3}-\d{1,3}(?:-\d{1,3})?(?:,\s*\d{1,3}\s*KOs?)?"
RECORD_PAIR = re.compile(
    r"^\s*(?P<first>[^()\n]{2,85}?)\s*\((?P<first_record>" + RECORD_TOKEN
    + r")\)\s+vs\.?\s+(?P<second>[^()\n]{2,85}?)\s*\((?P<second_record>"
    + RECORD_TOKEN + r")\)",
    re.IGNORECASE,
)
FIGHTMAG_NAME_ALIASES = {
    "sergeybilostenniy": "sergeibilostenniy",
}


def record_key(name):
    """Strip accents but NEVER fuzzy-match people with similar last names."""
    import unicodedata
    plain = unicodedata.normalize("NFKD", str(name or ""))
    plain = "".join(c for c in plain if not unicodedata.combining(c))
    key = re.sub(r"[^a-z0-9]", "", plain.casefold())
    return FIGHTMAG_NAME_ALIASES.get(key, key)


def normalize_record(value):
    """W-L[-D] and an optional documented KO count, never a ranking."""
    cleaned = re.sub(r"\s+", " ", str(value or "")).strip()
    m = re.fullmatch(r"(\d{1,3}-\d{1,3}(?:-\d{1,3})?)(?:,\s*(\d{1,3})\s*KOs?)?", cleaned, re.I)
    if not m:
        return None
    return m.group(1) + (f" ({m.group(2)} KOs)" if m.group(2) else "")


def parse_fightmag_records(page):
    parser = PageText()
    parser.feed(page)
    parser.flush()
    rows = []
    for line in parser.lines:
        m = RECORD_PAIR.match(line)
        if m:
            one = normalize_record(m.group("first_record"))
            two = normalize_record(m.group("second_record"))
            if one and two:
                rows.append((m.group("first").strip(), one, m.group("second").strip(), two))
    return rows


def apply_source_records(event, rows, source):
    """Match whole pairs exactly, retaining a known record if the source cannot resolve it."""
    current = event.get("bouts", [])
    if not current or not rows:
        return 0
    headline = {record_key(n) for n in current[0].get("fighters", [])}
    # Do not enrich cards using a similar-looking event page.
    if not any({record_key(a), record_key(b)} == headline for a, _, b, _ in rows):
        return 0
    updates = 0
    for b in current:
        pair = b.get("fighters", [])
        if len(pair) != 2:
            continue
        expected = [record_key(n) for n in pair]
        if not expected[0] or not expected[1] or expected[0] == expected[1]:
            continue
        candidates = next((x for x in rows if
                           {record_key(x[0]), record_key(x[2])} == set(expected)), None)
        if not candidates:
            continue
        by_name = {record_key(candidates[0]): candidates[1],
                   record_key(candidates[2]): candidates[3]}
        records = list(b.get("records", [None, None]))
        sources = list(b.get("recordSources", [None, None]))
        while len(records) < 2:
            records.append(None)
        while len(sources) < 2:
            sources.append(None)
        for index, key in enumerate(expected):
            new = by_name.get(key)
            if new and (records[index] != new or sources[index] != source):
                records[index] = new
                sources[index] = source
                updates += 1
        if updates:
            b["records"] = records
            b["recordSources"] = sources
    return updates


def refresh_fightmag_record_sources(event, now):
    source = FIGHTMAG_RECORD_PAGES.get(event.get("id"))
    if not source:
        return 0
    html = webpage(source, cap=1_000_000)
    rows = parse_fightmag_records(html)
    changed = apply_source_records(event, rows, source)
    if rows:
        event["recordsLastCheckedAt"] = now
        event["recordsSource"] = source
    return changed


# UFC.com event pages mark each card section with an anchor id and give its
# official start as a UTC epoch in data-timestamp. The visible <time> beside it
# carries US Eastern time labelled as Z, so it is never read.
UFC_SEGMENT_ANCHORS = (("main-card", "main"), ("prelims-card", "prelims"), ("early-prelims", "early"))
UFC_SEGMENT_TIME = re.compile(r'c-event-fight-card-broadcaster__time[^>]*?data-timestamp="(\d{9,11})"')


def ufc_segment_times(body, event_date):
    """Official start of each card segment on a UFC.com event page, or [] when unsure.

    Returns [{"section": "main"|"prelims"|"early", "startAt": "...Z"}] in card order.
    Every start must fall within two days of the venue date, and early prelims,
    prelims and main card must start in that order; otherwise nothing is returned.
    """
    starts = [(body.find(f'id="{anchor}"'), section) for anchor, section in UFC_SEGMENT_ANCHORS]
    starts = sorted((pos, section) for pos, section in starts if pos >= 0)
    found = {}
    for index, (pos, section) in enumerate(starts):
        end = starts[index + 1][0] if index + 1 < len(starts) else len(body)
        match = UFC_SEGMENT_TIME.search(body, pos, end)
        if match:
            found[section] = datetime.fromtimestamp(int(match.group(1)), timezone.utc)
    if not found:
        return []
    try:
        venue = datetime.strptime(event_date, "%Y-%m-%d").replace(tzinfo=timezone.utc)
    except (TypeError, ValueError):
        return []
    if any(abs((when - venue).total_seconds()) > 2 * 86400 for when in found.values()):
        return []
    ordered = [found[s] for s in ("early", "prelims", "main") if s in found]
    if ordered != sorted(ordered) or len(set(ordered)) != len(ordered):
        return []
    return [{"section": s, "startAt": found[s].strftime("%Y-%m-%dT%H:%M:%SZ")}
            for s in ("main", "prelims", "early") if s in found]


def check_event(event):
    source = event.get("source", "")
    try:
        body = webpage(source, cap=400_000, timeout=12)
        segments = []
        if urlsplit(source).hostname in ("www.ufc.com", "ufc.com"):
            segments = ufc_segment_times(body, event.get("date"))
        return event["id"], hashlib.sha256(body.encode()).hexdigest()[:24], True, segments
    except Exception:
        return event["id"], None, False, []


def refresh_fightmag(event, now):
    """Secondary named-bout schedule when a primary journalist site blocks automated reads."""
    if event.get("id") != "pacheco-fulghum-2026-11-14":
        return 0
    source = "https://schedule.fightmag.com/events/diego-pacheco-vs-darius-fulghum/"
    page = webpage(source, cap=1_200_000)
    parsed = PageText()
    parsed.feed(page)
    parsed.flush()
    candidates = []
    for line in parsed.lines:
        # Published cards can include "(26-0, 19 KOs)" beside names.
        clean = re.sub(r"\([^)]*\)", "", line).strip()
        m = ROUND_BOUT.match(clean)
        if m:
            a, b, rounds, detail = m.groups()
            candidates.append((a.strip(), b.strip(), round_count(rounds), detail or ""))
    first_pair = {simplify(n) for n in event["bouts"][0]["fighters"]}
    if not any({simplify(a), simplify(b)} == first_pair for a, b, *_ in candidates):
        raise ValueError("Published event headline not confirmed in schedule")
    event["scheduleLastCheckedAt"] = now
    event["scheduleMirror"] = source
    return merge_bouts(event, candidates, source)



BOXEN1_FEED = "https://www.boxen1.com/feed/"
BOXEN1_EVENT = "kabayel-hysa-2026-11-28"
ARTICLE_PAIR = re.compile(
    r"^\s*Auf\s+Agit\s+Kabayel[-–]Undercard:\s*"
    r"([A-ZÄÖÜ][\wÄÖÜäöüß'’-]+(?:\s+[A-ZÄÖÜ][\wÄÖÜäöüß'’-]+){1,3})"
    r"\s+vs\.?\s+"
    r"([A-ZÄÖÜ][\wÄÖÜäöüß'’-]+(?:\s+[A-ZÄÖÜ][\wÄÖÜäöüß'’-]+){1,3})\s*$",
    re.I,
)
ARTICLE_ON = re.compile(
    r"^\s*([A-ZÄÖÜ][\wÄÖÜäöüß'’-]+(?:\s+[A-ZÄÖÜ][\wÄÖÜäöüß'’-]+){1,3})"
    r"\s+trifft\s+bei\s+Kabayel[-–]Event\s+auf\s+"
    r"([A-ZÄÖÜ][\wÄÖÜäöüß'’-]+(?:\s+[A-ZÄÖÜ][\wÄÖÜäöüß'’-]+){1,3})\s*$",
    re.I,
)


def article_undercard_pairs(body):
    """Only explicit, fully named two-person matchups in an event-related headline."""
    parser = PageText()
    parser.feed(body)
    parser.flush()
    pairs = []
    for line in parser.lines:
        # Parse headings explicitly tied to the Kabayel card; a generic "X vs Y"
        # in an unrelated recommendation/sidebar must never become an undercard.
        if not re.search(r"kabayel", line, re.I):
            continue
        if len(line) > 160:
            continue
        match = ARTICLE_PAIR.match(line) or ARTICLE_ON.match(line)
        if not match:
            continue
        first, second = (x.strip() for x in match.groups())
        if (simplify(first) != simplify(second) and
                all(len(name.split()) >= 2 for name in (first, second))):
            pairs.append((first, second))
    return list(dict.fromkeys(pairs))


def boxen1_article_urls():
    """Find fresh undercard articles by publisher RSS; do not invent Tapology URLs."""
    try:
        feed = ET.fromstring(webpage(BOXEN1_FEED, timeout=10))
        urls = []
        for item in feed.findall(".//item"):
            title = item.findtext("title", "").casefold()
            link = item.findtext("link", "").strip()
            if ("kabayel" in title and
                    ("undercard" in title or "vorprogramm" in title) and
                    urlsplit(link).hostname in {"www.boxen1.com", "boxen1.com"}):
                urls.append(link)
        return urls[:10]
    except Exception:
        return []


def refresh_kabayel_undercard(event, now):
    """Check boxer-news reports for clearly identified undercard pairings only.

    All secondary-source matchups are 'reported' and remain without main/prelim
    placement until the promoter publishes a full running order.
    """
    if event.get("id") != BOXEN1_EVENT:
        return 0
    sources = [
        x for x in event.get("additionalSources", [])
        if urlsplit(x).hostname in {"www.boxen1.com", "boxen1.com"}
    ]
    sources = list(dict.fromkeys(sources + boxen1_article_urls()))
    added = 0
    for url in sources[:12]:
        try:
            body = webpage(url, cap=850_000, timeout=10)
            text = PageText()
            text.feed(body)
            text.flush()
            article_text = " ".join(text.lines).casefold()
            if "kabayel" not in article_text or not re.search(r"28[.]?\s*(?:11[.]?|november)", article_text):
                continue
            for first, second in article_undercard_pairs(body):
                pair = {simplify(first), simplify(second)}
                if pair == {simplify(n) for n in event["bouts"][0]["fighters"]}:
                    continue
                if any(pair & {simplify(n) for n in b.get("fighters", [])}
                       for b in event.get("bouts", [])):
                    # An updated opponent requires an editorial review, not a
                    # new duplicate fight row on a live card.
                    continue
                event["bouts"].append({
                    "id": "boxen1-" + hashlib.sha256((first + second).encode()).hexdigest()[:10],
                    "section": "announced",
                    "status": "reported",
                    "fighters": [first, second],
                    "records": [None, None],
                    "division": "Weight class not confirmed",
                    "note": "Undercard pairing reported by Boxen1; promoter confirmation and running order pending",
                    "source": url,
                })
                event.setdefault("additionalSources", []).append(url)
                added += 1
        except Exception:
            pass
    if sources:
        event["independentUndercardCheckedAt"] = now
    return added

def refresh_boxing_second_source(data, now, schedule_read):
    """Boxerbook's list beside Dan Rafael's schedule (scripts/boxing_second_source.py)."""
    headers = {"User-Agent": USER_AGENT, "Accept": "application/json"}
    key = os.getenv("BOXERBOOK_API_KEY", "")
    if key:
        headers["Authorization"] = "Bearer " + key
    with urlopen(Request(boxing_second_source.URL, headers=headers), timeout=20) as response:
        rows = boxing_second_source.read(json.loads(response.read(4_000_000)))
    log, skipped = boxing_second_source.apply(data["events"], rows, now, datetime.now(timezone.utc).date(),
                                              schedule_read, data.get("secondScheduleSkipped"))
    if skipped is not None:
        data["secondScheduleSkipped"] = skipped
    data["secondScheduleSource"] = "https://boxerbook.com/schedule"
    data["secondScheduleLastCheckedAt"] = now
    return len(rows), log


def refresh_one(events, now):
    """Add upcoming ONE Championship cards that have named MMA bouts (scripts/one_schedule.py).
    Existing events are never changed; any fetch or parse problem keeps what is there."""
    try:
        listing = webpage(one_schedule.EVENTS_URL)
    except IncompleteRead as exc:
        # The upcoming list sits near the top of the page; parse_upcoming still requires
        # its closing tag, so a cut-off read either has the whole list or raises.
        listing = exc.partial.decode("utf-8", "replace")
    cards = one_schedule.parse_upcoming(listing)
    start_of_today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    known = {e.get("source") for e in events}
    new = []
    for card in cards:
        if card["start"] < start_of_today or card["url"] in known:
            continue
        # Event pages must be read in full (an IncompleteRead propagates and skips ONE this
        # run): a cut-off card could miss bouts, and added events are not revisited.
        event = one_schedule.build_event(card, one_schedule.parse_matchups(webpage(card["url"])), now)
        if event:
            new.append(event)
    return one_schedule.merge_new(events, new), len(cards)


def refresh_pfl(events, now):
    """Add scheduled PFL cards from ESPN's scoreboard (scripts/espn_pfl_schedule.py).
    Existing events are never changed; any fetch or parse problem keeps what is there."""
    today = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    board = json.loads(webpage(espn_pfl_schedule.scoreboard_url(today)))
    new = espn_pfl_schedule.build_events(board, now)
    return espn_pfl_schedule.merge_new(events, new), len(board.get("events") or [])


def refresh_ksw(events, now):
    """Add KSW cards where Wikipedia's fight card matches KSW's official event list on
    number, date and main event (scripts/ksw_schedule.py). KSW's /apiksw is never read.
    Existing events are never changed; any fetch or parse problem keeps what is there."""
    official = ksw_schedule.parse_official(webpage(ksw_schedule.OFFICIAL_URL))
    year = datetime.now(timezone.utc).year
    wiki = {}
    for y in (year, year + 1):
        try:
            page = json.loads(webpage(ksw_schedule.WIKI_API.format(year=y)))
        except Exception:
            continue
        if "parse" in page:
            wiki.update(ksw_schedule.parse_wikipedia(page["parse"]["wikitext"]["*"], y))
    new, skipped = ksw_schedule.build_events(official, wiki, now, now[:10])
    return ksw_schedule.merge_new(events, new), skipped


def main():
    data = json.loads(DATA.read_text(encoding="utf-8"))
    events = data["events"]
    now = datetime.now(timezone.utc).isoformat(timespec="seconds")
    data["lastAttemptAt"] = now
    valid = 0
    with ThreadPoolExecutor(max_workers=6) as pool:
        # Automatic boxing cards all share the schedule page, which is read once below.
        own_page = [e for e in events if not boxing_schedule.is_auto(e)]
        for event_id, digest, ok, segments in pool.map(check_event, own_page):
            event = next(e for e in events if e["id"] == event_id)
            event["sourceAccessible"] = ok
            if ok:
                valid += 1
                event["sourceLastCheckedAt"] = now
                if event.get("sourceDigest") != digest:
                    event["sourceDigest"] = digest
                    event["sourceChangedAt"] = now
            # Keep the last official segment times when a check finds none (page down or times removed).
            if segments:
                event["segments"] = segments
                event["segmentsSource"] = event.get("source", "")
                event["segmentsCheckedAt"] = now
    schedule_read = False
    try:
        schedule = latest_schedule()
        blocks = parse_bout_lines(webpage(schedule, cap=2_000_000))
        added = 0
        for event in events:
            if boxing_schedule.is_auto(event):
                continue
            bouts = matching_block(event, blocks)
            if bouts:
                added += merge_bouts(event, bouts, schedule)
                event["scheduleLastCheckedAt"] = now
        data["scheduleSource"] = schedule
        data["scheduleLastCheckedAt"] = now
        print(f"Crosschecked schedule: {len(blocks)} venue/date sections, {added} additional named pairings")
        today = datetime.now(timezone.utc).date()
        cards = boxing_schedule.build_cards(blocks, schedule, now, today, weight_class)
        boxing = boxing_schedule.sync(events, cards, today)
        print(f"Boxing cards from the schedule: {len(cards)} listed, added {boxing['added']}, removed {boxing['removed']}"
              + ("; far fewer cards than before, so nothing was removed" if boxing["held"] else ""))
        schedule_read = not boxing["held"]
    except Exception as exc:
        print(f"Independent schedule check failed ({type(exc).__name__} {getattr(exc, 'code', '')}): retained previously verified bouts")
    try:
        listed, changes = refresh_boxing_second_source(data, now, schedule_read)
        print(f"Boxerbook second source: {listed} bouts read" + ("; " + "; ".join(changes) if changes else ", no changes"))
    except Exception as exc:
        print(f"Boxerbook second source unavailable ({type(exc).__name__} {getattr(exc, 'code', '')}); boxing cards retained")
    for event in events:
        if event.get("id") == "pacheco-fulghum-2026-11-14":
            try:
                new_pairs = refresh_fightmag(event, now)
                print(f"Fightmag undercard cross-check successful; {new_pairs} newly listed pairings")
            except Exception as exc:
                print(f"Fightmag check unavailable ({type(exc).__name__}); previous verified pairings retained")
    record_updates = 0
    for event in events:
        if event.get("id") not in FIGHTMAG_RECORD_PAGES:
            continue
        try:
            record_updates += refresh_fightmag_record_sources(event, now)
        except Exception as exc:
            print(f"Record cross-check unavailable for {event['id']} ({type(exc).__name__}); prior records retained")
    print(f"Verified fighter records updated: {record_updates}")
    for event in events:
        if event.get("id") == BOXEN1_EVENT:
            updated = refresh_kabayel_undercard(event, now)
            print(f"Boxen1 independent Kabayel undercard: {updated} newly verified named reports")
    try:
        added_one, listed = refresh_one(events, now)
        print(f"ONE official schedule: {listed} upcoming cards listed, {len(added_one)} added with MMA bouts"
              + (": " + ", ".join(e["title"] for e in added_one) if added_one else ""))
    except Exception as exc:
        print(f"ONE schedule unavailable ({type(exc).__name__}); existing ONE entries retained")
    try:
        added_pfl, listed = refresh_pfl(events, now)
        print(f"ESPN PFL schedule: {listed} scheduled cards listed, {len(added_pfl)} added"
              + (": " + ", ".join(e["title"] for e in added_pfl) if added_pfl else ""))
    except Exception as exc:
        print(f"ESPN PFL schedule unavailable ({type(exc).__name__}); existing PFL entries retained")
    try:
        added_ksw, skipped = refresh_ksw(events, now)
        print(f"KSW official list + Wikipedia: {len(added_ksw)} added"
              + (": " + ", ".join(e["title"] for e in added_ksw) if added_ksw else "")
              + ("; " + "; ".join(skipped) if skipped else ""))
    except Exception as exc:
        print(f"KSW schedule unavailable ({type(exc).__name__}); existing KSW entries retained")
    try:
        counts = upcoming_two_source_records.fill_all(events, USER_AGENT, now)
        print(f"Two-source MMA records (BEFN saved + ESPN): {counts['filled']} filled, {counts['cleared']} cleared,"
              f" {counts['kept']} kept while ESPN was unreachable")
    except Exception as exc:
        print(f"Two-source MMA record check unavailable ({type(exc).__name__}); existing records retained")
    for event in events:
        participants = {}
        for bout in event.get("bouts", []):
            for fighter in bout.get("fighters", []):
                key = simplify(fighter)
                if key in ("tba", "opponenttba", "fightertbc"):
                    continue  # several open slots are not one fighter booked twice
                if key and key in participants:
                    raise ValueError(
                        f"Duplicate fighter in {event['id']}: {fighter} "
                        f"(bouts {participants[key]} and {bout.get('id')})"
                    )
                participants[key] = bout.get("id")
    checked = [e for e in events if not boxing_schedule.is_auto(e)]
    if valid:
        data["lastCheckedAt"] = now
        data["lastSuccessfulAt"] = now
    data["sourceChecks"] = {"accessible": valid, "total": len(checked)}
    DATA.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Upcoming cards checked: {valid}/{len(checked)} source pages accessible at {now}")


if __name__ == "__main__":
    main()
