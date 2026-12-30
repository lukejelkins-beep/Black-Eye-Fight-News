"""Tests for scripts/boxing_schedule.py. Offline; lines are in the schedule's own wording."""
import copy
from datetime import date, datetime, timezone
import importlib.util
from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]


def load(name, file):
    spec = importlib.util.spec_from_file_location(name, ROOT / "scripts" / file)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


refresh = load("upcoming_for_boxing", "refresh-upcoming-cards.py")
boxing = refresh.boxing_schedule
TODAY = date(2026, 12, 23)
NOW = "2026-12-23T03:00:00+00:00"
PAGE = "".join(f"<p>{line}</p>" for line in """December 19: San Francisco (DAZN PPV)
Devin Haney vs. Liam Paro, 12 rounds, for Haney's WBO welterweight title
December 24: Dubai, United Arab Emirates (DAZN PPV)
Jake Paul vs. Cedric Doumbe, 8 rounds, cruiserweights
Chantelle Cameron vs. Mikaela Mayer, rematch, 10 rounds, for Cameron's WBO/WBA women's junior middleweight titles
January 9: Topeka, Kansas
John Cantrell vs. Dimar Ortuz, 10 rounds, heavyweights
January 23: Horsens, Denmark
Janibek Alimkhanuly vs. Jacob Bank, 12 rounds, for vacant WBO super middleweight title
Linn Sandstrom vs. TBA, 10 rounds, female flyweights
February 5: Tucson, Ariz. (ESPN)
Oshae Jones vs. Femke Hermans, 10 rounds, rematch, for Jones' IBF and vacant WBC women's junior middleweight titles
February 6: London (DAZN)
Moses Itauma vs. Arslanbek Makhmudov, 10 or 12 rounds, heavyweights
March 13: Mexico City (DAZN)
William Zepeda vs. Jadier Herrera, 12 rounds, for Zepeda's WBC lightweight title""".split("\n"))


def cards(page=PAGE):
    return boxing.build_cards(refresh.parse_bout_lines(page), "https://example.org/s", NOW, TODAY, refresh.weight_class)


class Build(unittest.TestCase):
    def test_televised_and_world_title_cards_inside_the_horizon(self):
        self.assertEqual([(c["date"], c["title"]) for c in cards()], [
            ("2026-12-24", "Jake Paul vs Cedric Doumbe"),
            ("2027-01-23", "Janibek Alimkhanuly vs Jacob Bank"),
            ("2027-02-05", "Oshae Jones vs Femke Hermans"),
            ("2027-02-06", "Moses Itauma vs Arslanbek Makhmudov"),
        ], "past, club-show and far-off cards are left out, and January is next year")

    def test_bout_details(self):
        dubai, horsens, tucson, london = cards()
        self.assertEqual(dubai["bouts"][1]["fighters"], ["Chantelle Cameron", "Mikaela Mayer"], "rematch wording")
        self.assertEqual(dubai["bouts"][1]["division"], "Super Welterweight")
        self.assertEqual(dubai["bouts"][1]["note"], "WBO/WBA world titles · 10 rounds")
        self.assertEqual(horsens["location"], "Horsens, Denmark")
        self.assertEqual(horsens["bouts"][0]["note"], "Vacant WBO world title · 12 rounds")
        self.assertEqual(len(horsens["bouts"]), 1, "TBA opponent left out")
        self.assertEqual(tucson["bouts"][0]["note"], "IBF/WBC world titles · 10 rounds", "only one of the two is vacant")
        self.assertEqual(london["bouts"][0]["note"], "", "10 or 12 rounds is undecided")
        self.assertNotIn("startAt", dubai)

    def test_stakes(self):
        for detail, want in (("WBC final featherweight eliminator", "WBC title eliminator"),
                             ("WBC/WBO/WBA junior flyweight unification", "WBC/WBO/WBA world title unification"),
                             ("for vacant WBA “regular” flyweight title", "Vacant WBA regular title"),
                             ("for vacant WBC interim junior middleweight title", "Vacant WBC interim title"),
                             ("for Ursu’s British and Commonwealth welterweight titles", "British and Commonwealth titles"),
                             ("exhibition", "Exhibition"),
                             ("junior lightweights", "")):
            self.assertEqual(boxing.title_note(detail), want)

    def test_nicknames_are_dropped(self):
        rows = refresh.parse_bout_lines("<p>February 27: Atlanta (DAZN)</p><p>Jaron “Boots” Ennis vs. Josh Kelly, 12 rounds</p>")
        self.assertEqual(list(rows.values())[0][0][:2], ("Jaron Ennis", "Josh Kelly"))

    def test_misspelt_junior_is_not_the_heavier_division(self):
        self.assertEqual(refresh.weight_class("junor featherweights"), "Super Bantamweight")
        self.assertEqual(refresh.weight_class("junior flyweights"), "Light Flyweight")


class Sync(unittest.TestCase):
    def setUp(self):
        self.events = []
        boxing.sync(self.events, cards(), TODAY)

    def test_fills_an_empty_list_once(self):
        self.assertEqual(len(self.events), 4)
        self.assertEqual(boxing.sync(self.events, cards(), TODAY)["added"], [])
        self.assertEqual(len(self.events), 4)

    def test_editor_card_wins(self):
        hand = {"id": "paul-doumbe", "date": "2026-12-24", "sport": "boxing", "title": "Jake Paul vs Cédric Doumbé",
                "bouts": [{"fighters": ["Jake Paul", "Cédric Doumbé"]}]}
        events = [copy.deepcopy(hand)] + self.events
        done = boxing.sync(events, cards(), TODAY)
        self.assertEqual(done["removed"], ["Jake Paul vs Cedric Doumbe"])
        self.assertEqual(events[0], hand)

    def test_cancelled_moved_and_changed_cards_follow_the_schedule(self):
        page = PAGE.replace("January 23: Horsens", "January 30: Horsens").replace("Femke Hermans", "New Opponent")
        done = boxing.sync(self.events, cards(page), TODAY)
        self.assertFalse(done["held"])
        self.assertEqual(sorted(e["id"] for e in self.events), [
            "jake-paul-cedric-doumbe-2026-12-24", "janibek-alimkhanuly-jacob-bank-2027-01-30",
            "moses-itauma-arslanbek-makhmudov-2027-02-06", "oshae-jones-new-opponent-2027-02-05"])

    def test_added_details_survive_an_update(self):
        self.events[0]["bouts"][0]["records"] = ["12-2", "1-0"]
        self.events[0]["posterPortrait"] = {"url": "https://example.org/p.jpg"}
        boxing.sync(self.events, cards(), TODAY)
        self.assertEqual(self.events[0]["bouts"][0]["records"], ["12-2", "1-0"])
        self.assertIn("posterPortrait", self.events[0])

    def test_broken_page_removes_nothing(self):
        self.assertTrue(boxing.sync(self.events, [], TODAY)["held"])
        self.assertEqual(len(self.events), 4)

    def test_card_is_frozen_on_its_day(self):
        before = copy.deepcopy(self.events[0])
        boxing.sync(self.events, cards(PAGE.replace("Jake Paul", "Someone Else")), date(2026, 12, 24))
        self.assertIn(before, self.events)


class Health(unittest.TestCase):
    def test_empty_boxing_list_is_flagged(self):
        health = load("health_for_boxing", "check-refresh-health.py")
        now = datetime(2026, 12, 23, tzinfo=timezone.utc)
        self.assertFalse(health.boxing_cards({"events": [{"sport": "mma", "date": "2027-01-16"},
                                                         {"sport": "boxing", "date": "2026-12-19"}]}, now)[1])
        self.assertTrue(health.boxing_cards({"events": [{"sport": "boxing", "date": "2026-12-24"}]}, now)[1])


if __name__ == "__main__":
    unittest.main()
