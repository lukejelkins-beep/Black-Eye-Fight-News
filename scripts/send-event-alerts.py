#!/usr/bin/env python3
"""Event push alerts through OneSignal: "main card starting" and "result posted".

Owner, 1 Dec 2026: "Event alerts: yes, 'main card starting' and 'result posted', for numbered
UFC events and any card with an Australian fighter, through the existing OneSignal Alerts."
Owner answers, 1 Dec 2026 (#697): local means Australians AND New Zealanders (the same AU/NZ data as
the fight-card markers); per card, "Result posted" covers the main event plus at most three local
fighters' results, chosen by card order, headliner first; boxing comes later, in a separate PR.

Run on a schedule by .github/workflows/send-event-alerts.yml. Each run reads the files the
site already publishes and decides which alerts are due:

- Main card starting: an in-scope card in data/upcoming-cards.json whose UFC.com main-card
  start (event.segments, section "main") is between 10 minutes before and 45 minutes after
  now. A card without an official main-card time gets no alert (nothing is guessed).
- Result posted: in data/results.json, the main event of an in-scope card, plus at most three
  bouts with a local fighter in it (the first three in card order, headliner first, not counting
  a local main event), once the bout has a published outcome. Other local results are site-only.

Scope: numbered UFC events ("UFC 335: ...") and any MMA card with a local fighter
(data/ufc-fighter-countries.json, codes "au" and "nz", as assets/mma-filter.js marks them).
Boxing has no country list and is left for a separate PR.

Each alert is sent at most once: data/event-alerts-state.json (committed by the workflow,
never published, since no page requests it) records every key that was sent, and each
OneSignal request also carries a deterministic idempotency_key. On the first run (no state
file) every result already in the data is recorded as "backfill" and not sent, and a result
from a card more than two days old is never sent.

Without ONESIGNAL_REST_API_KEY the script is a dry run: it prints what it would send and
writes nothing. It never prints the key.

Usage:
  python scripts/send-event-alerts.py                  # live if the key is set, else dry run
  python scripts/send-event-alerts.py --dry-run --now 2026-12-13T02:05:00Z
  python scripts/send-event-alerts.py --test-to SUBSCRIPTION_ID   # one test push to yourself
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import unicodedata
import uuid
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

try:
    from zoneinfo import ZoneInfo
    SYDNEY = ZoneInfo("Australia/Sydney")
except Exception:  # pragma: no cover - tzdata missing; fall back to a fixed AEDT offset
    SYDNEY = timezone(timedelta(hours=11), "AEDT")

ROOT = Path(__file__).resolve().parents[1]
UPCOMING = ROOT / "data/upcoming-cards.json"
RESULTS = ROOT / "data/results.json"
COUNTRIES = ROOT / "data/ufc-fighter-countries.json"
STATE = ROOT / "data/event-alerts-state.json"
PUSH_CONFIG = ROOT / "assets/push-config.js"

API_URL = "https://api.onesignal.com/notifications?c=push"
SITE = "https://blackeyefightnews.com.au/"
LINKS = {"main": SITE + "?sport=mma#fights", "result": SITE + "?sport=mma#fights/results"}
# OneSignal tags set by assets/notifications.js when a reader ticks the box ('1' on, '0' off).
TAGS = {"main": "befn_main_card", "result": "befn_event_result"}

MAIN_EARLY = timedelta(minutes=10)   # send up to 10 minutes before the official start
MAIN_LATE = timedelta(minutes=45)    # and never more than 45 minutes after it
LOCAL_RESULTS_PER_CARD = 3           # owner, 1 Dec 2026: main event + at most three local results
RESULT_MAX_AGE_DAYS = 2              # never alert a result from a card older than this
STATE_KEEP_DAYS = 180
NAMESPACE = uuid.UUID("5b0f3c3e-9d6a-4f3e-9a51-befe00a1e275")  # fixed: keys map to stable UUIDs
NUMBERED = re.compile(r"^\s*UFC\s+\d+\b", re.I)
PARTICLES = {"da", "de", "del", "della", "der", "di", "do", "dos", "du", "la", "le", "saint", "st", "van", "von"}
FINISHED = {"completed", "draw", "no_contest"}


def fold(text) -> str:
    """Same key as data/ufc-fighter-countries.json and assets/mma-filter.js: letters only."""
    text = unicodedata.normalize("NFKD", str(text or ""))
    return re.sub(r"[^a-z]", "", "".join(c for c in text if not unicodedata.combining(c)).lower())


def pair_key(names) -> str:
    return "|".join(sorted(fold(n) for n in names))


def parse_time(value):
    if not value:
        return None
    try:
        when = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return when if when.tzinfo else when.replace(tzinfo=timezone.utc)


def parse_date(value):
    try:
        return date.fromisoformat(str(value)[:10])
    except ValueError:
        return None


def load(path, default=None):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return default


LOCAL_CODES = {"au": "AUS", "nz": "NZ"}  # the same markers as assets/mma-filter.js localCode()
SECTION_RANK = {"main card": 0, "main": 0, "prelims": 1, "preliminary card": 1, "early prelims": 2, "early": 2}


def local_fighters(countries) -> dict:
    """Folded name -> 'AUS' or 'NZ' for every Australian and New Zealander on the list."""
    return {key: LOCAL_CODES[code] for key, code in ((countries or {}).get("fighters") or {}).items()
            if code in LOCAL_CODES}


def tagged(name, local) -> str:
    return f"{name} ({local[fold(name)]})" if fold(name) in local else str(name)


def pair_has_local(key, local) -> bool:
    return any(part in local for part in key.split("|"))


def surname(name: str, title: str = "") -> str:
    """The name the alert uses: as the event title spells it ("Saint Denis"), else the last word
    with any particle before it ("Della Maddalena")."""
    full = fold(name)
    head = title.split(":", 1)[-1]
    for part in re.split(r"\s+vs\.?\s+", head, flags=re.I):
        part = part.strip()
        if part and full.endswith(fold(part)) and fold(part):
            return part
    words = str(name).split()
    if not words:
        return str(name)
    out = [words[-1]]
    for word in reversed(words[:-1]):
        if word.lower() in PARTICLES:
            out.insert(0, word)
        else:
            break
    return " ".join(out)


def sydney_time(when: datetime) -> str:
    """'1:00 pm AEDT, Sunday 13 Dec'"""
    local = when.astimezone(SYDNEY)
    hour = local.strftime("%I").lstrip("0") or "12"
    return f"{hour}:{local:%M} {local.strftime('%p').lower()} {local.tzname()}, {local:%A} {local.day} {local:%b}"


def method_text(method, rnd) -> str:
    m = str(method or "").lower()
    if "submission" in m or m.startswith("sub"):
        label = "Submission"
    elif "ko" in m or "knockout" in m:
        label = "KO/TKO"
    elif "decision" in m or m in {"ud", "sd", "md"}:
        kind = next((k for k in ("unanimous", "split", "majority") if k in m), "")
        kind = kind or {"ud": "unanimous", "sd": "split", "md": "majority"}.get(m, "")
        return f"{kind.capitalize()} decision" if kind else "Decision"
    elif "dq" in m or "disqualif" in m:
        label = "DQ"
    else:
        label = str(method or "").strip().capitalize() or "Result"
    return f"{label} R{rnd}" if isinstance(rnd, int) and rnd > 0 else label


# ---------------------------------------------------------------------------------------- scope

def card_fighters(event) -> list:
    return [name for bout in event.get("bouts") or [] for name in bout.get("fighters") or []]


def scope(title, sport, fighters, au) -> tuple[bool, str, list]:
    """(in scope, reason, local fighters on the card). `au` is local_fighters(): AU and NZ."""
    locals_ = []
    for name in fighters:
        if fold(name) in au and name not in locals_:
            locals_.append(name)
    if str(sport or "").lower() != "mma":
        return False, "not an MMA card", []
    if NUMBERED.match(str(title or "")):
        return True, "numbered UFC event", locals_
    if locals_:
        return True, "local fighter on the card", locals_
    return False, "not a numbered UFC event and no Australian or New Zealander on the card", []


def track_upcoming(upcoming, au, state, now) -> dict:
    """Remember each in-scope MMA card seen in Upcoming within three days of now: a card leaves
    Upcoming once its results are imported, and the live results feed can name it differently
    ("UFC: X vs Y"). Only near cards, so the state file changes only around event weekends."""
    tracked = state.setdefault("events", {})
    for event in (upcoming or {}).get("events") or []:
        day = parse_date(event.get("date"))
        if not day or abs((day - now.date()).days) > 3:
            continue
        ok, why, locals_ = scope(event.get("title"), event.get("sport"), card_fighters(event), au)
        if not ok:
            continue
        mains = [b for b in event.get("bouts") or [] if b.get("section") == "main"] or event.get("bouts") or []
        tracked[event["id"]] = {
            "id": event["id"], "title": event.get("title", ""), "date": event.get("date", ""), "scope": why,
            "headline": pair_key(mains[0].get("fighters") or []) if mains else "",
            "pairs": [pair_key(b.get("fighters") or []) for b in event.get("bouts") or []],
        }
    return tracked


# ------------------------------------------------------------------------------------ main card

def main_card_alerts(upcoming, au, now) -> list:
    """Every MMA card with its decision, so a dry run shows why a card is or is not alerted."""
    out = []
    for event in (upcoming or {}).get("events") or []:
        if str(event.get("sport", "")).lower() != "mma":
            continue
        title = event.get("title", "")
        ok, why, locals_ = scope(title, event.get("sport"), card_fighters(event), au)
        start = next((parse_time(s.get("startAt")) for s in event.get("segments") or []
                      if s.get("section") == "main"), None)
        alert = {"key": f"main:{event['id']}", "kind": "main", "event": event["id"], "scope": why,
                 "date": event.get("date"),
                 "startAt": start.strftime("%Y-%m-%dT%H:%M:%SZ") if start else None}
        if not ok:
            alert["decision"] = "out of scope"
        elif not start:
            alert["decision"] = "no official main-card time"
        elif now < start - MAIN_EARLY:
            alert["decision"] = "not yet due"
        elif now > start + MAIN_LATE:
            alert["decision"] = "too late (start passed)"
        else:
            alert["decision"] = "due"
        mains = [b for b in event.get("bouts") or [] if b.get("section") == "main"] or event.get("bouts") or []
        headline = mains[0].get("fighters") if mains else None
        body = f"Starts {sydney_time(start)}." if start else ""
        if headline and len(headline) == 2:
            pair = f"{surname(headline[0], title)} vs {surname(headline[1], title)}"
            if fold(pair) not in fold(title):  # the title usually names the headline already
                body += f" {pair} tops the card."
        if locals_:
            named = [tagged(n, au) for n in locals_[:3]]
            more = f" and {len(locals_) - 3} more" if len(locals_) > 3 else ""
            body += " On the card: " + ", ".join(named) + more + "."
        alert.update(title=f"{title} — main card starting", body=body.strip())
        out.append(alert)
    return out


# --------------------------------------------------------------------------------------- results

def match_tracked(event_id, when, pairs, tracked):
    if event_id in tracked:
        return tracked[event_id]
    for meta in tracked.values():
        day = parse_date(meta.get("date"))
        if day and when and abs((day - when).days) <= 1 and pairs & set(meta.get("pairs") or []):
            return meta
    return None


def card_order(rows, known, meta) -> list:
    """Pair keys in card order, headliner first: the order Upcoming listed the card in when it is
    known (it holds every bout, so the choice does not shift as results arrive prelims-first),
    then any posted bout it lacked, by section and running order."""
    flip = {k: v == "opener-first" for k, v in (meta.get("sectionOrder") or {}).items()}

    def rank(row):
        section = str(row.get("section") or "").lower()
        number = row.get("order") if isinstance(row.get("order"), int) else 99
        reverse = flip.get("main" if SECTION_RANK.get(section) == 0 else "prelims", False)
        return (SECTION_RANK.get(section, 3), -number if reverse else number)

    order = list((known or {}).get("pairs") or [])
    for row in sorted(rows, key=rank):
        key = pair_key([f.get("name") for f in row.get("fighters") or []])
        if key not in order:
            order.append(key)
    return order


def chosen_locals(rows, known, meta, main_key, local) -> set:
    """The (at most three) local bouts on this card that get a push; a local main event is the main
    alert and does not use a place."""
    picks = [k for k in card_order(rows, known, meta) if k != main_key and pair_has_local(k, local)]
    return set(picks[:LOCAL_RESULTS_PER_CARD])


def result_alerts(results, tracked, au, now) -> list:
    rows_by_event = {}
    for row in (results or {}).get("results") or []:
        rows_by_event.setdefault(row.get("eventId"), []).append(row)
    events = {e.get("id"): e for e in (results or {}).get("events") or []}
    out = []
    for event_id, rows in rows_by_event.items():
        meta = events.get(event_id) or {}
        when = parse_date(meta.get("date") or rows[0].get("date"))
        pairs = {pair_key([f.get("name") for f in r.get("fighters") or []]) for r in rows}
        known = match_tracked(event_id, when, pairs, tracked)
        title = (known or {}).get("title") or meta.get("name") or rows[0].get("event") or ""
        numbered_name = NUMBERED.match(str(meta.get("name") or rows[0].get("event") or "")) and str(meta.get("name") or rows[0].get("event"))
        if not NUMBERED.match(title) and numbered_name:
            title = numbered_name
        sport = "mma" if str(rows[0].get("sport", "")).lower() == "mma" else rows[0].get("sport")
        names = [f.get("name") for r in rows for f in r.get("fighters") or []]
        ok, why, _ = scope(title, sport, names, au)
        if not ok:
            continue
        main_id = meta.get("mainBoutId")
        headline = (known or {}).get("headline")
        main_row = next((r for r in rows if r.get("id") == main_id), None) if main_id else None
        main_key = pair_key([f.get("name") for f in main_row.get("fighters") or []]) if main_row else headline
        card = (known or {}).get("id") or event_id
        chosen = chosen_locals(rows, known, meta, main_key, au)
        for row in rows:
            fighters = [f.get("name") or "" for f in row.get("fighters") or []]
            if len(fighters) != 2:
                continue
            key = pair_key(fighters)
            is_main = bool(main_key) and key == main_key
            locals_ = [n for n in fighters if fold(n) in au]
            if not is_main and not locals_:
                continue
            alert = {"key": f"result:{row.get('date') or when}:{key}", "kind": "result", "event": event_id,
                     "card": card, "role": "main" if is_main else "local",
                     "scope": why, "date": str(row.get("date") or when)}
            status = row.get("status")
            winner = row.get("winner")
            a, b = (surname(n, title) for n in fighters)
            if status == "no_contest" or "no contest" in str(row.get("method", "")).lower():
                alert["title"] = f"Result: {a} vs {b} — no contest"
            elif status == "draw" or (status == "completed" and winner is None and "draw" in str(row.get("method", "")).lower()):
                alert["title"] = f"Result: {a} vs {b} — draw"
            elif status == "completed" and winner in (0, 1):
                w, l = (a, b) if winner == 0 else (b, a)
                alert["title"] = f"Result: {w} def. {l} ({method_text(row.get('method'), row.get('round'))})"
            else:
                alert["title"] = None
            day = parse_date(alert["date"])
            if not is_main and key not in chosen:
                alert["decision"] = f"site only (main event + {LOCAL_RESULTS_PER_CARD} local results per card)"
            elif alert["title"] is None or status not in FINISHED:
                alert["decision"] = "no published outcome yet"
            elif day and day < (now.date() - timedelta(days=RESULT_MAX_AGE_DAYS)):
                alert["decision"] = "too old"
            else:
                alert["decision"] = "due"
            role = "Main event" if is_main else " and ".join(tagged(n, au) for n in locals_)
            alert["body"] = " · ".join(x for x in (title, role, row.get("division")) if x) + ". Full results on BEFN."
            out.append(alert)
    return out


# --------------------------------------------------------------------------------------- sending

def payload(alert, app_id, test_to=None) -> dict:
    """POST body for https://api.onesignal.com/notifications (documentation.onesignal.com,
    'Create notification'): tag filter on the reader's opt-in, headings/contents per language."""
    body = {
        "app_id": app_id,
        "target_channel": "push",
        "headings": {"en": alert["title"]},
        "contents": {"en": alert["body"] or alert["title"]},
        "url": LINKS[alert["kind"]],
        "idempotency_key": str(uuid.uuid5(NAMESPACE, alert["key"] + (":test:" + test_to if test_to else ""))),
    }
    if test_to:
        body["include_subscription_ids"] = [test_to]
    else:
        body["filters"] = [{"field": "tag", "key": TAGS[alert["kind"]], "relation": "=", "value": "1"}]
    if alert["kind"] == "main":
        body["ttl"] = int(MAIN_LATE.total_seconds())  # a late "starting" push is worse than none
    return body


def post(body, api_key, opener=urlopen) -> dict:
    request = Request(API_URL, data=json.dumps(body).encode("utf-8"), method="POST", headers={
        "Authorization": f"Key {api_key}", "Content-Type": "application/json", "Accept": "application/json"})
    try:
        with opener(request, timeout=20) as response:
            return {"ok": True, "status": response.status, "body": json.loads(response.read() or b"{}")}
    except HTTPError as exc:
        return {"ok": False, "status": exc.code, "body": exc.read()[:300].decode("utf-8", "replace")}
    except (URLError, TimeoutError, OSError) as exc:
        return {"ok": False, "status": None, "body": type(exc).__name__}


def app_id_from_config(path=PUSH_CONFIG) -> str:
    try:
        match = re.search(r"oneSignalAppId\s*:\s*['\"]([^'\"]*)['\"]", Path(path).read_text(encoding="utf-8"))
    except FileNotFoundError:
        return ""
    return match.group(1).strip() if match else ""


# ------------------------------------------------------------------------------------------ run

def near(alert, now) -> bool:
    """Worth a line in the log: a card within three days of now."""
    when = parse_time(alert.get("startAt")) or parse_time(f"{alert.get('date')}T12:00:00Z")
    return bool(when) and abs((when - now).total_seconds()) <= 3 * 86400


def run(now, upcoming, results, countries, state, *, live, app_id, api_key, opener=urlopen, log=print, verbose=False):
    """Decide, send (live) or print (dry run), and return the new state and a list of failures."""
    au = local_fighters(countries)
    first_run = not state.get("initialisedAt")
    state = {"schema": 1, "initialisedAt": state.get("initialisedAt"), "sent": dict(state.get("sent") or {}),
             "events": dict(state.get("events") or {})}
    tracked = track_upcoming(upcoming, au, state, now)
    mains = main_card_alerts(upcoming, au, now)
    found = result_alerts(results, tracked, au, now)
    stamp = now.strftime("%Y-%m-%dT%H:%M:%SZ")
    if first_run:
        held = [a for a in found if a["key"] not in state["sent"] and not a["decision"].startswith("site only")]
        for alert in held:
            state["sent"][alert["key"]] = {"at": stamp, "status": "backfill", "card": alert.get("card"),
                                           "role": alert.get("role")}
        state["initialisedAt"] = stamp
        log(f"First run: {len(held)} existing result(s) recorded as backfill and not sent.")
    failures, sent = [], 0
    for alert in mains + found:
        label = f"[{alert['kind']}] {alert['event']}: {alert['decision']} ({alert['scope']})"
        if alert["decision"] != "due" or not alert.get("title"):
            if verbose or near(alert, now):
                log("  skip " + label)
            continue
        if alert["key"] in state["sent"]:
            log(f"  skip {label}, already {state['sent'][alert['key']].get('status', 'sent')}")
            continue
        if alert.get("role") == "local" and sum(
                1 for v in state["sent"].values() if v.get("card") == alert["card"] and v.get("role") == "local"
        ) >= LOCAL_RESULTS_PER_CARD:
            log(f"  skip {label}, card already has {LOCAL_RESULTS_PER_CARD} local result alerts")
            continue
        body = payload(alert, app_id or "<ONESIGNAL_APP_ID>")
        if not live:
            log("  WOULD SEND " + label)
            log("    " + json.dumps(body, ensure_ascii=False))
            continue
        response = post(body, api_key, opener)
        if response["ok"]:
            notice = response["body"] if isinstance(response["body"], dict) else {}
            state["sent"][alert["key"]] = {"at": stamp, "status": "sent", "title": alert["title"],
                                           "id": notice.get("id"), "card": alert.get("card"),
                                           "role": alert.get("role")}
            sent += 1
            log(f"  SENT {label}: {alert['title']}")
        else:
            failures.append(alert["key"])
            log(f"  FAILED {label}: HTTP {response['status']} {response['body']}")
    cutoff = (now - timedelta(days=STATE_KEEP_DAYS)).strftime("%Y-%m-%dT%H:%M:%SZ")
    state["sent"] = {k: v for k, v in state["sent"].items() if v.get("at", "") >= cutoff}
    oldest = (now.date() - timedelta(days=STATE_KEEP_DAYS)).isoformat()
    state["events"] = {k: v for k, v in state["events"].items() if v.get("date", "") >= oldest}
    log(f"{'Sent' if live else 'Dry run:'} {sent if live else 'nothing sent'}; "
        f"{sum(1 for a in mains + found if a['decision'] == 'due')} alert(s) due this run.")
    return state, failures


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--dry-run", action="store_true", help="print only, even when the key is set")
    parser.add_argument("--now", help="pretend it is this UTC time (ISO 8601), for checks")
    parser.add_argument("--upcoming", default=str(UPCOMING))
    parser.add_argument("--results", default=str(RESULTS))
    parser.add_argument("--state", default=str(STATE))
    parser.add_argument("--countries", default=str(COUNTRIES))
    parser.add_argument("--write-state", action="store_true", help="write the state file in a dry run too")
    parser.add_argument("--verbose", action="store_true", help="list every card, not only those near now")
    parser.add_argument("--test-to", metavar="SUBSCRIPTION_ID",
                        help="send one sample alert to this OneSignal subscription only; records nothing")
    args = parser.parse_args(argv)

    now = parse_time(args.now) if args.now else datetime.now(timezone.utc)
    api_key = os.environ.get("ONESIGNAL_REST_API_KEY", "").strip()
    app_id = os.environ.get("ONESIGNAL_APP_ID", "").strip() or app_id_from_config()
    live = bool(api_key and app_id) and not args.dry_run
    if api_key and not app_id:
        print("ONESIGNAL_REST_API_KEY is set but no app ID (secret ONESIGNAL_APP_ID or assets/push-config.js): dry run.")
    print(f"Event alerts at {now:%Y-%m-%d %H:%M} UTC: {'LIVE' if live else 'dry run (no OneSignal key)' if not api_key else 'dry run'}")

    upcoming, results = load(args.upcoming, {}), load(args.results, {})
    countries = load(args.countries, {})

    if args.test_to:
        au = local_fighters(countries)
        sample = next((a for a in main_card_alerts(upcoming, au, now) if a["scope"] != "not an MMA card"
                       and a["decision"] != "out of scope"), None)
        if not sample:
            print("No in-scope card to build a sample from.")
            return 1
        sample = dict(sample, title="[Test] " + sample["title"])
        body = payload(sample, app_id or "<ONESIGNAL_APP_ID>", test_to=args.test_to)
        print(json.dumps(body, ensure_ascii=False, indent=1))
        if not live:
            print("Dry run: test alert not sent.")
            return 0
        response = post(body, api_key)
        print(f"Test alert: HTTP {response['status']} {response['body']}")
        return 0 if response["ok"] else 1

    state = load(args.state, {}) or {}
    new_state, failures = run(now, upcoming, results, countries, state, live=live, app_id=app_id, api_key=api_key,
                                verbose=args.verbose)
    if live or args.write_state:
        Path(args.state).write_text(json.dumps(new_state, ensure_ascii=False, indent=1, sort_keys=True) + "\n",
                                    encoding="utf-8")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
