import copy
from datetime import date
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import boxing_schedule as schedule
import boxing_second_source as second

TODAY, NOW = date(2026, 12, 31), "2026-12-31T08:00:00+00:00"


def event(id_, day, *pairs, tv=("DAZN",), title=None):
    return {"id": id_, "date": day, "venue": "Hall", "city": "Leeds", "country": "GB", "url": f"https://boxerbook.com/event/{id_}",
            "broadcasts": list(tv), "bouts": [
                {"status": "scheduled", "date": day, "a": {"name": a}, "b": {"name": b}, "division": "w_lig", "scheduled_rounds": 10,
                 "title_text": title, "url": f"https://boxerbook.com/bout/{id_}-{i}"} for i, (a, b) in enumerate(pairs)]}


# A far-off card keeps every test date inside the list's range.
FAR = event("far", "2027-01-25", ("Far Away", "Long Gone"), tv=())


def rows(*events):
    return second.read({"events": [*events, FAR], "truncated": False})


def card(a="Ann Archer", b="Bea Baker", day="2027-01-10", auto=True, marked=True):
    bout = {"id": "x", "section": "announced", "fighters": [a, b]}
    if marked:
        bout["secondSource"] = "https://boxerbook.com/bout/1"
    out = {"id": "c", "date": day, "sport": "boxing", "title": f"{a} vs {b}", "bouts": [bout]}
    return {**out, "addedBy": schedule.ADDED_BY} if auto else out


def run(events, listing, schedule_read=False, skipped=()):
    return second.apply(events, listing, NOW, TODAY, schedule_read, None if skipped is None else list(skipped))


class SecondSource(unittest.TestCase):
    def test_incomplete_answers_are_refused(self):
        for payload in ({}, {"events": []}, {"events": [FAR], "truncated": True}, {"events": [{**FAR, "bouts": []}]}):
            with self.assertRaises(ValueError):
                second.read(payload)

    def test_name_variants(self):
        self.assertTrue(second.same_person("Janibek Alimkhanuly", "Zhanibek Alimkhanuly"))
        self.assertTrue(second.same_person("Jahyden Britton", "Jahyden Franklin Britton"))
        self.assertFalse(second.same_person("Ann Archer", "Bea Baker"))
        self.assertTrue(second.same_bout(["Ann Archer", "Bea Baker"], ["Bea Baker", "Ann Archer"]))

    def test_new_card_is_added_with_credit(self):
        events = []
        run(events, rows(event("n", "2027-01-10", ("Cat Cole", "Dee Dunn"))))
        self.assertEqual([e["title"] for e in events], ["Cat Cole vs Dee Dunn"])
        self.assertIn(second.CREDIT, events[0]["note"])
        self.assertEqual((events[0]["bouts"][0]["division"], events[0]["location"]), ("Lightweight", "Hall, Leeds, UK"))
        self.assertTrue(schedule.is_auto(events[0]))

    def test_untelevised_card_needs_a_world_title(self):
        events = []
        run(events, rows(event("n", "2027-01-10", ("Cat Cole", "Dee Dunn"), tv=(), title="WBC International title")))
        self.assertEqual(events, [])
        run(events, rows(event("n", "2027-01-10", ("Cat Cole", "Dee Dunn"), tv=(), title="WBC world title")))
        self.assertEqual(len(events), 1)

    def test_card_the_schedule_leaves_out_stays_out(self):
        listing, events = rows(event("n", "2027-01-10", ("Cat Cole", "Dee Dunn"))), []
        _, skipped = run(events, listing, schedule_read=True, skipped=None)
        self.assertEqual(skipped, ["https://boxerbook.com/event/n"])
        run(events, listing, skipped=skipped)
        self.assertEqual(events, [])

    def test_nothing_is_added_before_the_two_were_compared(self):
        events = []
        run(events, rows(event("n", "2027-01-10", ("Cat Cole", "Dee Dunn"))), skipped=None)
        self.assertEqual(events, [])

    def test_opponent_change(self):
        listing = rows(event("n", "2027-01-10", ("Ann Archer", "Cat Cole")))
        events = [card()]
        run(events, listing)
        self.assertEqual((events[0]["title"], events[0]["bouts"][0]["fighters"]), ("Ann Archer vs Cat Cole", ["Ann Archer", "Cat Cole"]))
        # Unconfirmed pair (the schedule may be newer), hand-entered card, or schedule read this run: no change.
        for before, read in ((card(marked=False), False), (card(auto=False), False), (card(), True)):
            events = [copy.deepcopy(before)]
            run(events, listing, schedule_read=read)
            self.assertEqual(events, [before])

    def test_cancelled_card_goes_after_two_misses(self):
        events = [card()]
        run(events, rows())
        self.assertEqual(events[0]["secondSourceMisses"], 1)
        run(events, rows())
        self.assertEqual(events, [])

    def test_miss_count_resets_and_other_cards_stay(self):
        events = [card()]
        run(events, rows())
        run(events, rows(event("n", "2027-01-10", ("Bea Baker", "Ann Archer"))))
        self.assertNotIn("secondSourceMisses", events[0])
        for keep in (card(auto=False), card(marked=False), card(day="2027-02-20")):
            events = [copy.deepcopy(keep)]
            run(events, rows()); run(events, rows())
            self.assertEqual(events, [keep])


if __name__ == "__main__":
    unittest.main()
