#!/usr/bin/env python3
"""Check saved source freshness, live delivery and recurring GitHub job completions."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import gzip
import json
from pathlib import Path
import subprocess
from urllib.request import Request, urlopen
from zoneinfo import ZoneInfo

ORIGINS = ("https://black-eye-fight-news.onrender.com", "https://blackeyefightnews.com.au")
FEEDS = (
    ("Headlines", "news-live.json", "lastSuccessfulAt", 45),
    ("Translated headlines", "news-language-live.json", "lastSuccessfulAt", 240),
    ("Fight Talk source reads", "fight-talk-live.json", "checkedAt", 60),
    ("Publisher embeds", "fight-talk-embedded.json", "checkedAt", 60),
    ("Upcoming cards", "upcoming-cards.json", "lastSuccessfulAt", 240),
    ("Sumo daily snapshot", "sumo/preview-details.json", "dailyCollectedAt", 36 * 60),
)
# A successful workflow proves execution. Feed timestamps below independently
# show whether the source check or publication produced current data.
JOBS = (
    ("refresh-results", 135), ("refresh-fight-film", 120),
    ("refresh-grappling-calendar", 36 * 60), ("cache-event-posters", 18 * 60),
    ("source-event-posters", 36 * 60), ("audit-image-urls", 8 * 1440),
    ("build-ufc-stats", 180), ("audit-ufc-research-pipeline", 180),
    ("verify-live-ufc-profiles", 36 * 60), ("sumo-banzuke-release-watch", 36 * 60),
    ("sumo-portrait-intake", 36 * 60), ("photo-runner", 8 * 1440),
    ("refresh-ufc-rankings", 8 * 1440),
)

FIRST_SCHEDULES = (
    ("ufc-weekly-certification", "2026-11-30T03:37:00Z", 8 * 1440),
    ("refresh-ufc-bonuses", "2026-11-30T05:23:00Z", 8 * 1440),
    ("refresh-ufc-rating-timeline", "2026-12-01T04:41:00Z", 8 * 1440),
    ("refresh-ufc-rosters", "2026-12-01T06:41:00Z", 33 * 1440),
    ("refresh-ufc-gyms", "2026-12-02T03:47:00Z", 33 * 1440),
    ("sumo-predictor-refit", "2027-02-03T02:41:00Z", 187 * 1440),
)


def as_time(value):
    try:
        result = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        return result if result.utcoffset() is not None else None
    except (ValueError, TypeError):
        return None


def check_time(value, now, minutes):
    stamp = as_time(value)
    if stamp is None:
        return "Missing check timestamp", False
    age = (now - stamp).total_seconds() / 60
    if age < -5:
        return "Timestamp is in the future", False
    return f"{max(0, int(age))} min old (target {minutes} min)", age <= minutes


def compare_check(source, delivered, now, minutes):
    status, ok = check_time(delivered, now, minutes)
    if as_time(delivered) and as_time(source) and as_time(delivered) < as_time(source):
        lag = int((as_time(source) - as_time(delivered)).total_seconds() / 60)
        status += f", {lag} min behind saved source"
    return status, ok


def active_results(payload, now):
    for event in payload.get("events", []):
        cutoff = as_time(event.get("liveUntil"))
        event_day = event.get("date", "")
        if (event.get("status") not in ("completed", "cancelled", "postponed") and
                event.get("feeds") and cutoff and cutoff > now and event_day <= now.date().isoformat()):
            yield event


def age_results(payload, now):
    events = list(active_results(payload, now))
    if not events:
        return "No enrolled event is inside a live window", True
    status = [check_time(event.get("checkedAt"), now, 90) for event in events]
    delayed = sum(bool(event.get("feedDelayed")) for event in events)
    return f"{len(events)} enrolled live events, {sum(not x[1] for x in status)} late checks, {delayed} delayed feeds", all(x[1] for x in status) and not delayed


def boxing_cards(payload, now):
    """An empty Boxing tab went unnoticed on 19-23 Dec 2026: the feed itself was fresh."""
    today = now.date().isoformat()
    count = sum(e.get("sport") == "boxing" and e.get("date", "") >= today for e in payload.get("events", []))
    return f"{count} upcoming boxing cards listed", count > 0


def boxing_schedule_age(payload, now):
    """lastCheckedAt says the job ran, not that either boxing schedule could be read."""
    stamps = [s for s in (as_time(payload.get(k)) for k in ("scheduleLastCheckedAt", "secondScheduleLastCheckedAt")) if s]
    return check_time(max(stamps).isoformat() if stamps else None, now, 24 * 60)


def get_json(origin, file):
    request = Request(f"{origin}/data/{file}?befn_health={int(datetime.now(timezone.utc).timestamp())}",
                      headers={"Cache-Control": "no-cache", "Accept-Encoding": "gzip", "User-Agent": "BEFN Refresh Health/1.0"})
    with urlopen(request, timeout=12) as response:
        body = response.read()
        # Compressed: these feeds are several MB uncompressed, and Render counts every byte (5 GB a month).
        return json.loads(gzip.decompress(body) if response.headers.get("Content-Encoding") == "gzip" else body)


def latest_success(repository, workflow):
    endpoint = f"repos/{repository}/actions/workflows/{workflow}.yml/runs?branch=main&event=schedule&status=success&per_page=1"
    result = subprocess.run(["gh", "api", endpoint, "--jq", ".workflow_runs[0].updated_at // empty"],
                            capture_output=True, text=True, check=True, timeout=15)
    return result.stdout.strip()


def scheduled_status(stamp, first_due, now, minutes):
    if as_time(stamp) is not None:
        return check_time(stamp, now, minutes)
    if first_due is not None and now < as_time(first_due) + timedelta(hours=12):
        return f"Waiting for the first scheduled completion (due {first_due})", True
    return "No successful scheduled completion", False


def render(data, now, download, run_status=None):
    checks = []

    def record(label, location, status):
        detail, ok = status
        checks.append((label, location, detail, ok))

    files = [file for _, file, _, _ in FEEDS] + ["results.json"]
    payloads = {}
    with ThreadPoolExecutor(max_workers=8) as pool:
        responses = {(origin, file): pool.submit(download, origin, file) for origin in ORIGINS for file in files}
        for key, future in responses.items():
            try:
                payload = future.result()
                if not isinstance(payload, dict):
                    raise ValueError("Feed must be a JSON object")
                payloads[key] = payload
            except (OSError, ValueError) as error:
                record(key[1], key[0], (f"Delivery failed ({type(error).__name__})", False))

    for label, file, field, minutes in FEEDS:
        source = json.loads((data / file).read_text(encoding="utf8"))
        source_stamp = source.get(field)
        record(label, "GitHub source", check_time(source_stamp, now, minutes))
        for origin in ORIGINS:
            payload = payloads.get((origin, file))
            if payload is not None:
                record(label, origin, compare_check(source_stamp, payload.get(field), now, minutes))
    cards = json.loads((data / "upcoming-cards.json").read_text(encoding="utf8"))
    record("Upcoming boxing cards", "GitHub source", boxing_cards(cards, now))
    record("Boxing schedule reads", "GitHub source", boxing_schedule_age(cards, now))
    results = json.loads((data / "results.json").read_text(encoding="utf8"))
    record("Event results", "GitHub source", age_results(results, now))
    for origin in ORIGINS:
        payload = payloads.get((origin, "results.json"))
        if payload is not None:
            # A missing live event on Render must not look like a quiet day.
            required = {event["id"] for event in active_results(results, now)}
            delivered = {event["id"] for event in active_results(payload, now)}
            record("Event results", origin, ("Missing an enrolled live event", False)
                   if required - delivered else age_results(payload, now))

    if run_status:
        with ThreadPoolExecutor(max_workers=6) as pool:
            timings = [(name, None, minutes) for name, minutes in JOBS] + list(FIRST_SCHEDULES)
            statuses = [(name, due, minutes, pool.submit(run_status, name)) for name, due, minutes in timings]
            for name, due, minutes, future in statuses:
                try:
                    record(name, "GitHub Actions", scheduled_status(future.result(), due, now, minutes))
                except (OSError, subprocess.SubprocessError) as error:
                    record(name, "GitHub Actions", (f"Run history unavailable ({type(error).__name__})", False))

    lines = [
        "# Website refresh health", "",
        f"Checked {now.astimezone(ZoneInfo('Australia/Melbourne')):%d %b %Y %H:%M %Z}.",
        "", "| Check | Location | State | Detail |", "|---|---|---|---|",
    ]
    for title, location, detail, ok in checks:
        lines.append(f"| {title} | {location} | {'OK' if ok else 'Needs attention'} | {detail} |")
    failed = sum(not row[3] for row in checks)
    return "\n".join(lines) + f"\n\n{failed} of {len(checks)} checks need attention.\n", failed


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--data", type=Path, default=Path("data"))
    parser.add_argument("--repository")
    args = parser.parse_args()
    status = (lambda name: latest_success(args.repository, name)) if args.repository else None
    report, failed = render(args.data, datetime.now(timezone.utc), get_json, status)
    print(report, end="")
    return bool(failed)


if __name__ == "__main__":
    raise SystemExit(main())
