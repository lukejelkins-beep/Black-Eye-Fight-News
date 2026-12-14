"""scripts/upcoming_two_source_records.py: an MMA card shows a record only when BEFN's saved record and ESPN agree."""
import importlib.util
import pathlib
import unittest

ROOT = pathlib.Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location("two_source", ROOT / "scripts/upcoming_two_source_records.py")
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)

OVERALL = {"sharedNames": ["brunosilva"], "records": {
    "sean-brady": {"W": 19, "L": 2, "D": 0, "observedOn": "2026-11-11"},
    "gabriel-bonfim": {"W": 20, "L": 1, "D": 0, "observedOn": "2026-11-11"},
    "bryan-battle": {"W": 13, "L": 3, "D": 0, "observedOn": "2026-11-11"},
    "bruno-silva": {"W": 23, "L": 11, "D": 0, "observedOn": "2026-11-11"},
}}
ESPN = {"Sean Brady": ("1", "19-2-0"), "Gabriel Bonfim": ("2", "20-1-0"), "Bryan Battle": ("3", "14-3-0"),
        "Bruno Silva": ("4", "23-11-0")}


def fake_fetch(espn=ESPN, fail=False):
    def fetch(url):
        if fail:
            raise OSError("down")
        if url.startswith(m.ESPN_SEARCH):
            from urllib.parse import unquote
            name = unquote(url[len(m.ESPN_SEARCH):])
            hit = espn.get(name)
            return {"results": [{"type": "player", "contents": [
                {"displayName": name, "uid": "s:3301~a:" + hit[0], "sport": "mma"}] if hit else []}]}
        aid = url[len(m.ESPN_ATHLETE):]
        rec = next(r for i, r in espn.values() if i == aid)
        return {"athlete": {"statsSummary": {"statistics": [{"name": "wins-losses-draws", "displayValue": rec}]}}}
    return fetch


def card(*pairs, sport="mma"):
    return {"sport": sport, "bouts": [{"fighters": list(p)} for p in pairs]}


class TwoSource(unittest.TestCase):
    def setUp(self):
        self.befn = m.befn_records(OVERALL)

    def test_agreeing_sources_fill_the_record_with_its_evidence(self):
        e = card(("Sean Brady", "Gabriel Bonfim"))
        self.assertEqual(m.fill_event(e, self.befn, fake_fetch(), "t")["filled"], 2)
        b = e["bouts"][0]
        self.assertEqual(b["records"], ["19-2-0", "20-1-0"])
        self.assertEqual(b["recordSources"][0], m.ESPN_PAGE + "1")
        self.assertEqual(b["recordChecks"][0]["befnSlug"], "sean-brady")
        self.assertEqual(b["recordChecks"][0]["rule"], m.SOURCE_TAG)

    def test_disagreement_shared_name_or_unknown_fighter_stays_blank(self):
        e = card(("Bryan Battle", "Bruno Silva"), ("Nobody Known", "Sean Brady"))
        m.fill_event(e, self.befn, fake_fetch(), "t")
        self.assertNotIn("records", e["bouts"][0])  # 13-3-0 v 14-3-0; Bruno Silva is a shared name
        self.assertEqual(e["bouts"][1]["records"], [None, "19-2-0"])

    def test_a_record_from_another_source_is_left_alone(self):
        e = card(("Sean Brady", "Gabriel Bonfim"))
        e["bouts"][0].update(records=["19-2", None], recordSources=["https://fightmag.example/", None])
        m.fill_event(e, self.befn, fake_fetch(), "t")
        self.assertEqual(e["bouts"][0]["records"], ["19-2", "20-1-0"])
        self.assertEqual(e["bouts"][0]["recordSources"][0], "https://fightmag.example/")

    def test_own_record_is_cleared_when_sources_stop_agreeing_and_kept_when_espn_is_down(self):
        e = card(("Sean Brady", "Gabriel Bonfim"))
        m.fill_event(e, self.befn, fake_fetch(), "t")
        self.assertEqual(m.fill_event(e, self.befn, fake_fetch(fail=True), "t2")["kept"], 2)
        self.assertEqual(e["bouts"][0]["records"], ["19-2-0", "20-1-0"])
        moved = dict(ESPN, **{"Sean Brady": ("1", "20-2-0")})
        self.assertEqual(m.fill_event(e, self.befn, fake_fetch(moved), "t3")["cleared"], 1)
        self.assertEqual(e["bouts"][0]["records"], [None, "20-1-0"])

    def test_boxing_cards_are_not_touched(self):
        e = card(("Sean Brady", "Gabriel Bonfim"), sport="boxing")
        m.fill_event(e, self.befn, fake_fetch(), "t")
        self.assertNotIn("records", e["bouts"][0])


if __name__ == "__main__":
    unittest.main()
