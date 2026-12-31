import importlib.util
from datetime import datetime, timedelta, timezone
from pathlib import Path
import unittest

SCRIPT = Path(__file__).resolve().parents[1] / "scripts" / "check-refresh-health.py"
SPEC = importlib.util.spec_from_file_location("refresh_health", SCRIPT)
HEALTH = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(HEALTH)
NOW = datetime(2026, 11, 30, 1, tzinfo=timezone.utc)


class TestRefreshHealth(unittest.TestCase):
    def test_missing_invalid_and_future_stamps_fail(self):
        for value in (None, "2026-11-30", "2026-11-30T00:45:00", "2026-11-30T01:10:00Z"):
            self.assertFalse(HEALTH.check_time(value, NOW, 60)[1], value)

    def test_healthy_source_does_not_mask_overdue_public_delivery(self):
        source = (NOW - timedelta(minutes=10)).isoformat()
        public = (NOW - timedelta(minutes=75)).isoformat()
        self.assertTrue(HEALTH.check_time(source, NOW, 45)[1])
        detail, ok = HEALTH.compare_check(source, public, NOW, 45)
        self.assertFalse(ok)
        self.assertIn("65 min behind", detail)

    def test_live_result_window_needs_a_recent_successful_check(self):
        event = {"date": "2026-11-29", "liveUntil": "2026-11-30T04:00:00Z", "feeds": ["official"]}
        payload = {"events": [event]}
        self.assertFalse(HEALTH.age_results(payload, NOW)[1])
        event["checkedAt"] = "2026-11-30T00:55:00Z"
        self.assertTrue(HEALTH.age_results(payload, NOW)[1])
        event["feedDelayed"] = True
        self.assertFalse(HEALTH.age_results(payload, NOW)[1])
        self.assertTrue(HEALTH.age_results(payload, NOW + timedelta(hours=4))[1])
        event["status"] = "completed"
        self.assertTrue(HEALTH.age_results(payload, NOW)[1])

    def test_boxing_schedule_age_uses_the_newest_read(self):
        old, new = "2026-11-25T00:00:00Z", (NOW - timedelta(hours=2)).isoformat()
        self.assertFalse(HEALTH.boxing_schedule_age({"lastCheckedAt": new, "scheduleLastCheckedAt": old}, NOW)[1])
        self.assertTrue(HEALTH.boxing_schedule_age({"scheduleLastCheckedAt": old, "secondScheduleLastCheckedAt": new}, NOW)[1])
        self.assertFalse(HEALTH.boxing_schedule_age({}, NOW)[1])

    def test_a_future_first_run_is_distinct_from_missing_a_run(self):
        self.assertTrue(HEALTH.scheduled_status(None, "2026-12-01T04:41:00Z", NOW, 240)[1])
        self.assertFalse(HEALTH.scheduled_status(None, "2026-11-29T04:41:00Z", NOW, 240)[1])
