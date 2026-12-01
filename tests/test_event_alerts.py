"""Tests for scripts/send-event-alerts.py. Offline: fixtures in tests/fixtures/event-alerts, and a fake
HTTP opener, so no request ever reaches OneSignal."""
import contextlib
import copy
import importlib.util
import io
import json
import os
import pathlib
import tempfile
import unittest
import uuid
from datetime import datetime, timedelta, timezone
from unittest import mock

ROOT = pathlib.Path(__file__).parents[1]
FIX = ROOT / "tests/fixtures/event-alerts"
spec = importlib.util.spec_from_file_location("event_alerts", ROOT / "scripts/send-event-alerts.py")
alerts = importlib.util.module_from_spec(spec)
spec.loader.exec_module(alerts)

UPCOMING = json.loads((FIX / "upcoming.json").read_text(encoding="utf-8"))
RESULTS = json.loads((FIX / "results.json").read_text(encoding="utf-8"))
COUNTRIES = json.loads((FIX / "countries.json").read_text(encoding="utf-8"))
AU = alerts.local_fighters(COUNTRIES)
SYDNEY_RESULTS = json.loads((FIX / "results-sydney.json").read_text(encoding="utf-8"))
UFC335_MAIN = datetime(2026, 12, 13, 2, 0, tzinfo=timezone.utc)


def at(text):
    return datetime.fromisoformat(text.replace("Z", "+00:00"))


class FakeResponse:
    status = 200

    def __init__(self, body):
        self.body = body

    def read(self):
        return json.dumps(self.body).encode()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


class FakeOneSignal:
    """Records each request instead of sending it."""

    def __init__(self, fail=False):
        self.requests, self.fail = [], fail

    def __call__(self, request, timeout=None):
        self.requests.append(request)
        if self.fail:
            raise alerts.HTTPError(request.full_url, 400, "Bad Request", {}, io.BytesIO(b'{"errors":["x"]}'))
        return FakeResponse({"id": f"notification-{len(self.requests)}"})

    def bodies(self):
        return [json.loads(r.data) for r in self.requests]


def run(now, state=None, results=None, opener=None, live=True):
    logs = []
    new_state, failures = alerts.run(
        now, UPCOMING, RESULTS if results is None else results, COUNTRIES, state if state is not None else {},
        live=live, app_id="app-123", api_key="secret-key", opener=opener or FakeOneSignal(), log=logs.append)
    return new_state, failures, logs


def seeded():
    """State after a first run before any of the fixture results existed."""
    state, _, _ = run(at("2026-12-01T00:00:00Z"), results={"events": [], "results": []})
    return state


def mains(now):
    return {a["event"]: a for a in alerts.main_card_alerts(UPCOMING, AU, now)}


class Timing(unittest.TestCase):
    def test_main_card_due_from_ten_minutes_before_to_45_after(self):
        for offset, expected in [(-11, "not yet due"), (-10, "due"), (0, "due"), (45, "due"), (46, "too late (start passed)")]:
            with self.subTest(offset=offset):
                self.assertEqual(mains(UFC335_MAIN + timedelta(minutes=offset))["ufc-335-2026-12-12"]["decision"], expected)

    def test_card_without_official_main_time_never_alerts(self):
        self.assertEqual(mains(at("2027-01-31T03:00:00Z"))["ufc-336-2027-01-30"]["decision"], "no official main-card time")

    def test_main_card_text_uses_sydney_time(self):
        alert = mains(UFC335_MAIN)["ufc-335-2026-12-12"]
        self.assertEqual(alert["title"], "UFC 335: Oliveira vs Lopes — main card starting")
        self.assertIn("1:00 pm AEDT, Sunday 13 Dec", alert["body"])
        self.assertIn("On the card: Michelle Montague (NZ), Junior Tafa (AUS).", alert["body"])
        riyadh = mains(at("2026-12-05T18:00:00Z"))["ufc-riyadh-2026-12-05"]
        self.assertIn("5:00 am AEDT, Sunday 6 Dec", riyadh["body"])


class Scope(unittest.TestCase):
    def test_numbered_ufc_event_is_in_scope(self):
        self.assertEqual(mains(UFC335_MAIN)["ufc-335-2026-12-12"]["scope"], "numbered UFC event")

    def test_fight_night_without_australian_is_out(self):
        self.assertEqual(mains(at("2026-12-05T18:00:00Z"))["ufc-riyadh-2026-12-05"]["decision"], "out of scope")

    def test_fight_night_with_australian_is_in(self):
        alert = mains(at("2027-02-07T03:00:00Z"))["ufc-sydney-2027-02-06"]
        self.assertEqual((alert["decision"], alert["scope"]), ("due", "local fighter on the card"))
        self.assertIn("On the card: Quillan Salkilld (AUS), Robert Whittaker (AUS), Jonathan Micallef (AUS) and 3 more.",
                      alert["body"])

    def test_new_zealander_counts_as_local(self):
        # Owner, 1 Dec 2026: local = Australians and New Zealanders (the fight-card AUS / NZ markers).
        alert = mains(at("2027-01-10T01:00:00Z"))["ufc-nz-only-2027-01-09"]
        self.assertEqual((alert["decision"], alert["scope"]), ("due", "local fighter on the card"))
        self.assertIn("Dan Hooker (NZ)", alert["body"])

    def test_local_codes_follow_the_country_file(self):
        self.assertEqual(AU["juniortafa"], "AUS")
        self.assertEqual(AU["danhooker"], "NZ")
        self.assertNotIn("charlesoliveira", AU)

    def test_boxing_is_out_of_scope(self):
        self.assertNotIn("lara-tszyu-2026-12-13", mains(at("2026-12-14T01:00:00Z")))
        self.assertFalse(alerts.scope("Lara vs Tszyu", "boxing", ["Junior Tafa"], AU)[0])

    def test_numbered_match_is_strict(self):
        for title, ok in [("UFC 335: A vs B", True), ("UFC 1: The Beginning", True), ("UFC Fight Night 250: A vs B", False),
                          ("UFC on ESPN 70: A vs B", False), ("UFC: Cortes Acosta vs Walker", False)]:
            self.assertEqual(bool(alerts.NUMBERED.match(title)), ok, title)


class Results(unittest.TestCase):
    def due_results(self, now=at("2026-12-13T06:00:00Z")):
        state, _, _ = run(now, state=seeded())
        return {k: v for k, v in state["sent"].items() if v["status"] == "sent" and k.startswith("result:")}

    def test_main_event_and_local_results_only(self):
        titles = sorted(v["title"] for v in self.due_results().values())
        self.assertEqual(titles, ["Result: Montague def. Cavalcanti (Split decision)",
                                  "Result: Oliveira def. Lopes (KO/TKO R2)",
                                  "Result: Tafa def. Pasley (Unanimous decision)"])

    def test_fight_night_without_australian_sends_no_result(self):
        sent = self.due_results(at("2026-12-06T00:00:00Z"))
        self.assertFalse([k for k in sent if "2026-12-05" in k])

    def test_live_feed_name_is_matched_to_the_numbered_card(self):
        renamed = copy.deepcopy(RESULTS)
        for event in renamed["events"]:
            if event["id"] == "ufc-335-2026-12-12":
                event.update(id="ufc-oliveira-lopes-2026-12-12", name="UFC: Oliveira vs Lopes",
                             mainBoutId="ufc-oliveira-lopes-2026-12-12-charlesoliveira")
        for row in renamed["results"]:
            if row["eventId"] == "ufc-335-2026-12-12":
                row.update(eventId="ufc-oliveira-lopes-2026-12-12", event="UFC: Oliveira vs Lopes",
                           id=row["id"].replace("ufc-335-2026-12-12", "ufc-oliveira-lopes-2026-12-12"))
        state = seeded()
        state, _, _ = run(UFC335_MAIN - timedelta(hours=6), state=state, results={"events": [], "results": []})
        state, _, _ = run(at("2026-12-13T06:00:00Z"), state=state, results=renamed)
        bodies = [v for k, v in state["sent"].items() if k.startswith("result:") and v["status"] == "sent"]
        self.assertIn("Result: Oliveira def. Lopes (KO/TKO R2)", [v["title"] for v in bodies])

    def test_outcome_wording(self):
        self.assertEqual(alerts.method_text("TKO (punches)", 3), "KO/TKO R3")
        self.assertEqual(alerts.method_text("Submission (rear-naked choke)", 1), "Submission R1")
        self.assertEqual(alerts.method_text("split decision", 3), "Split decision")
        self.assertEqual(alerts.method_text("Decision", 5), "Decision")
        self.assertEqual(alerts.surname("Benoît Saint Denis", "UFC Fight Night: Salkilld vs Saint Denis"), "Saint Denis")
        self.assertEqual(alerts.surname("Jack Della Maddalena"), "Della Maddalena")

    def test_draw_and_no_contest(self):
        rows = copy.deepcopy(RESULTS)
        main = rows["results"][0]
        main.update(status="draw", winner=None, method="Majority draw")
        found = alerts.result_alerts(rows, {}, AU, at("2026-12-13T06:00:00Z"))
        self.assertIn("Result: Oliveira vs Lopes — draw", [a["title"] for a in found])
        main.update(status="no_contest", method="no contest")
        found = alerts.result_alerts(rows, {}, AU, at("2026-12-13T06:00:00Z"))
        self.assertIn("Result: Oliveira vs Lopes — no contest", [a["title"] for a in found])

    def test_unfinished_bout_waits(self):
        rows = copy.deepcopy(RESULTS)
        rows["results"][0].update(status="scheduled", winner=None)
        found = {a["key"]: a for a in alerts.result_alerts(rows, {}, AU, at("2026-12-13T06:00:00Z"))}
        self.assertEqual(found["result:2026-12-12:charlesoliveira|diegolopes"]["decision"], "no published outcome yet")


class LocalCap(unittest.TestCase):
    """Owner, 1 Dec 2026: per card, the main event plus at most three local results, by card order
    with the headliner first; a local main event does not use one of the three."""
    NOW = at("2027-02-07T09:00:00Z")

    def sent_titles(self, results, state=None, fake=None):
        state = state if state is not None else run(at("2027-02-06T00:00:00Z"), results={"events": [], "results": []})[0]
        state, _, _ = run(self.NOW, state=state, results=results, opener=fake or FakeOneSignal())
        return state, [v["title"] for k, v in state["sent"].items() if k.startswith("result:2027") and v["status"] == "sent"]

    def test_six_locals_give_main_plus_three(self):
        _, titles = self.sent_titles(SYDNEY_RESULTS)
        self.assertEqual(sorted(titles), sorted([
            "Result: Salkilld def. Saint Denis (Submission R2)",
            "Result: Whittaker def. Guskov (Unanimous decision)",
            "Result: Micallef def. Patterson (Split decision)",
            "Result: Tafa def. Heavyweight (KO/TKO R1)"]))
        found = {a["key"]: a for a in alerts.result_alerts(SYDNEY_RESULTS, {}, AU, self.NOW)}
        site_only = [a["title"] for a in found.values() if a["decision"].startswith("site only")]
        self.assertEqual(sorted(site_only), ["Result: Hooker def. Lightweight (Unanimous decision)",
                                             "Result: Montague def. Bantamweight (Submission R1)"])

    def test_prelims_posted_first_do_not_take_the_places(self):
        # Results arrive prelims first; the three places still go to the highest-billed locals.
        rows = SYDNEY_RESULTS["results"]
        early = {"events": SYDNEY_RESULTS["events"], "results": [r for r in rows if r["section"] == "Prelims"]}
        state, titles = self.sent_titles(early)
        self.assertEqual(titles, ["Result: Tafa def. Heavyweight (KO/TKO R1)"])
        state, titles = self.sent_titles(SYDNEY_RESULTS, state=state)
        self.assertEqual(len(titles), 4)
        self.assertNotIn("Result: Hooker def. Lightweight (Unanimous decision)", titles)

    def test_cap_holds_without_the_upcoming_card(self):
        # The card already left Upcoming and was never tracked: order comes from the results rows.
        found = alerts.result_alerts(SYDNEY_RESULTS, {}, AU, self.NOW)
        chosen = [a for a in found if a["role"] == "local" and not a["decision"].startswith("site only")]
        self.assertEqual(len(chosen), 3)
        self.assertEqual([a["role"] for a in found if "Salkilld" in a["title"]], ["main"])

    def test_sent_log_caps_a_card_at_three(self):
        state = {"initialisedAt": "2027-01-01T00:00:00Z", "sent": {
            f"result:2027-02-07:x{i}": {"at": "2027-02-07T05:00:00Z", "status": "sent", "card": "ufc-sydney-2027-02-06",
                                         "role": "local"} for i in range(3)}}
        fake = FakeOneSignal()
        run(self.NOW, state=state, results=SYDNEY_RESULTS, opener=fake)
        self.assertEqual([b["headings"]["en"] for b in fake.bodies()], ["Result: Salkilld def. Saint Denis (Submission R2)"])


class Idempotency(unittest.TestCase):
    def test_each_alert_sends_once(self):
        fake = FakeOneSignal()
        state = seeded()
        for minute in (0, 10, 20, 30, 40):
            state, failures, _ = run(UFC335_MAIN + timedelta(minutes=minute), state=state, opener=fake)
            self.assertEqual(failures, [])
        self.assertEqual(len([b for b in fake.bodies() if b["headings"]["en"].endswith("main card starting")]), 1)
        for hour in (4, 5, 30):
            state, _, _ = run(UFC335_MAIN + timedelta(hours=hour), state=state, opener=fake)
        self.assertEqual(len(fake.requests), 4)  # main card + three results, never again
        self.assertEqual(len({b["idempotency_key"] for b in fake.bodies()}), 4)

    def test_failed_send_is_not_recorded_and_retried(self):
        state = seeded()
        none = {"events": [], "results": []}
        state, failures, _ = run(UFC335_MAIN, state=state, opener=FakeOneSignal(fail=True), results=none)
        self.assertEqual(failures, ["main:ufc-335-2026-12-12"])
        self.assertNotIn("main:ufc-335-2026-12-12", state["sent"])
        fake = FakeOneSignal()
        state, failures, _ = run(UFC335_MAIN + timedelta(minutes=10), state=state, opener=fake, results=none)
        self.assertEqual((failures, len(fake.requests)), ([], 1))


class Backfill(unittest.TestCase):
    def test_first_run_sends_no_existing_result(self):
        fake = FakeOneSignal()
        state, _, logs = run(at("2026-12-13T06:00:00Z"), state={}, opener=fake)
        self.assertEqual(fake.requests, [])
        self.assertTrue(state["initialisedAt"])
        self.assertTrue(all(v["status"] == "backfill" for v in state["sent"].values()))
        self.assertIn("First run: 3 existing result(s) recorded as backfill and not sent.", logs)

    def test_result_from_an_old_card_is_never_sent(self):
        fake = FakeOneSignal()
        run(at("2026-12-20T06:00:00Z"), state=seeded(), opener=fake)
        self.assertEqual(fake.requests, [])

    def test_past_main_card_is_never_sent(self):
        fake = FakeOneSignal()
        run(UFC335_MAIN + timedelta(hours=2), state={}, opener=fake, results={"events": [], "results": []})
        self.assertEqual(fake.requests, [])


class Payload(unittest.TestCase):
    def test_request_matches_onesignal_create_notification(self):
        fake = FakeOneSignal()
        run(UFC335_MAIN, state=seeded(), opener=fake)
        request = fake.requests[0]
        self.assertEqual(request.full_url, "https://api.onesignal.com/notifications?c=push")
        self.assertEqual(request.get_method(), "POST")
        self.assertEqual(request.get_header("Authorization"), "Key secret-key")
        self.assertEqual(request.get_header("Content-type"), "application/json")
        body = json.loads(request.data)
        self.assertEqual(set(body), {"app_id", "target_channel", "headings", "contents", "url", "idempotency_key", "filters", "ttl"})
        self.assertEqual(body["app_id"], "app-123")
        self.assertEqual(body["target_channel"], "push")
        self.assertEqual(body["filters"], [{"field": "tag", "key": "befn_main_card", "relation": "=", "value": "1"}])
        self.assertEqual(body["url"], "https://blackeyefightnews.com.au/?sport=mma#fights")
        self.assertEqual(uuid.UUID(body["idempotency_key"]).version, 5)
        self.assertEqual(body["ttl"], 2700)

    def test_result_payload_uses_result_tag(self):
        fake = FakeOneSignal()
        run(at("2026-12-13T06:00:00Z"), state=seeded(), opener=fake)
        body = fake.bodies()[0]
        self.assertEqual(body["filters"][0]["key"], "befn_event_result")
        self.assertEqual(body["url"], "https://blackeyefightnews.com.au/?sport=mma#fights/results")
        self.assertNotIn("ttl", body)

    def test_test_send_targets_one_subscription(self):
        alert = mains(UFC335_MAIN)["ufc-335-2026-12-12"]
        body = alerts.payload(alert, "app-123", test_to="sub-1")
        self.assertEqual(body["include_subscription_ids"], ["sub-1"])
        self.assertNotIn("filters", body)  # OneSignal does not allow both

    def test_tags_match_the_preferences_panel(self):
        source = (ROOT / "assets/notifications.js").read_text(encoding="utf-8")
        for tag in alerts.TAGS.values():
            self.assertIn(tag, source)


class DryRun(unittest.TestCase):
    def test_without_key_prints_and_writes_nothing(self):
        with tempfile.TemporaryDirectory() as tmp:
            state = pathlib.Path(tmp) / "state.json"
            out = io.StringIO()
            env = {k: v for k, v in os.environ.items() if not k.startswith("ONESIGNAL_")}
            with mock.patch.dict(os.environ, env, clear=True), \
                    mock.patch.object(alerts, "urlopen", side_effect=AssertionError("network")), \
                    contextlib.redirect_stdout(out):
                code = alerts.main(["--now", "2026-12-13T02:03:00Z", "--upcoming", str(FIX / "upcoming.json"),
                                    "--results", str(FIX / "results.json"), "--countries", str(FIX / "countries.json"),
                                    "--state", str(state)])
            self.assertEqual(code, 0)
            self.assertFalse(state.exists())
            text = out.getvalue()
            self.assertIn("dry run (no OneSignal key)", text)
            self.assertIn("WOULD SEND [main] ufc-335-2026-12-12", text)
            self.assertIn("UFC 335: Oliveira vs Lopes — main card starting", text)

    def test_key_never_printed(self):
        out = io.StringIO()
        with mock.patch.dict(os.environ, {"ONESIGNAL_REST_API_KEY": "very-secret", "ONESIGNAL_APP_ID": "app"}), \
                contextlib.redirect_stdout(out):
            alerts.main(["--dry-run", "--now", "2026-12-13T02:03:00Z", "--upcoming", str(FIX / "upcoming.json"),
                         "--results", str(FIX / "results.json"), "--countries", str(FIX / "countries.json"),
                         "--state", "/nonexistent/state.json"])
        self.assertNotIn("very-secret", out.getvalue())


if __name__ == "__main__":
    unittest.main()
