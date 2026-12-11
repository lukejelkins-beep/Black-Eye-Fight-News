"""Oddities boards (owner, 10 Dec 2026): scripts/ufc_oddities.py, offline."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
import ufc_oddities as odd  # noqa: E402

FIELDS = ["sigLanded", "sigAttempted", "headLanded", "bodyLanded", "legLanded", "groundLanded", "clinchLanded"]


def fight(outcome, method, rnd, seconds, sig=None, leg=0, body=0, ground=0, clinch=0):
    f = {"outcome": outcome, "method": method, "endRound": rnd, "seconds": seconds, "statsComplete": sig is not None,
         "rounds": []}
    if sig is not None:
        f["rounds"] = [[1, seconds, [sig, sig * 2, sig - leg - body, body, leg, ground, clinch], [0] * 7]]
    return f


class FighterValues(unittest.TestCase):
    def test_times_finishes_and_targets(self):
        doc = {"roundFields": FIELDS, "fights": [
            fight("W", "ko", 1, 60, sig=100, leg=50, body=10, ground=5),
            fight("W", "sub", 3, 700, sig=100, leg=50, body=10, ground=5),
            fight("L", "dec", 3, 900, sig=200, leg=0, body=20, ground=0, clinch=40),
            {"outcome": "NC", "method": "nc", "endRound": 1, "seconds": 30, "rounds": []},
            fight("W", "tko", 2, 400),          # no round statistics
        ]}
        v = odd.fighter_values(doc)
        self.assertEqual(v["avgFightShort"], [round((60 + 700 + 900 + 400) / 4, 1), 4], "no contest left out")
        self.assertEqual(v["avgFinishTime"], [round((60 + 700 + 400) / 3, 1), 3])
        self.assertEqual(v["r1Finishes"][0], 1)
        self.assertEqual(v["lateFinishes"][0], 1)
        self.assertEqual(v["cageTime"][0], 60 + 700 + 900 + 30 + 400, "every fight's time counts in the Octagon")
        self.assertEqual(v["legShare"], [0.25, 3], "100 of 400 landed to the legs, 3 fights with statistics")
        self.assertEqual(v["bestNight"], [200, 3])
        self.assertEqual(v["clinchShare"], [0.1, 3])
        self.assertEqual(v["decisionShare"], [0.25, 4], "1 of 4 results went to the judges; the no contest is out")
        self.assertEqual(v["finishedShare"], [0.75, 4])

    def test_targets_need_enough_strikes(self):
        doc = {"roundFields": FIELDS, "fights": [fight("W", "dec", 3, 900, sig=50, leg=25)] * 5}
        v = odd.fighter_values(doc)
        self.assertIsNone(v["legShare"], "250 landed is under the 300 minimum")


class Trim(unittest.TestCase):
    def test_counts_leaders_and_ties(self):
        width = len(odd.STATS)
        avg = [s[0] for s in odd.STATS].index("avgFightShort") + 1
        rows = []
        for n in range(40):
            r = [f"f{n}"] + [None] * width
            r[avg] = [100 + n, 5]
            rows.append(r)
        divisions = {f"f{n}": ("womens-flyweight" if n % 2 else "lightweight") for n in range(40)}
        data, leaders, counts = odd.trim(rows, divisions)
        self.assertEqual(counts["avgFightShort"], {"all": 40, "men": 20, "women": 20, "lightweight": 20,
                                                   "womens-flyweight": 20})
        self.assertIn("f0", leaders)
        self.assertIn("f1", leaders, "the women's leader")
        kept = {data["fighters"][i] for i, *_ in data["boards"]["avgFightShort"]}
        self.assertIn("f29", kept, "top 30 of all")
        self.assertIn("f39", kept, "still top 30 among women (20 of them)")
        self.assertEqual(data["boards"]["avgFightLong"], [])


class BonusPool(unittest.TestCase):
    def test_bonuses_only_on_the_current_roster(self):
        import tempfile, json
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            (out / "fighters").mkdir()
            (out / "fighters" / "a.json").write_text(json.dumps({"roundFields": FIELDS, "fights": [fight("W", "ko", 1, 60)]}))
            col = [s[0] for s in odd.STATS].index("bonusTotal") + 1
            self.assertEqual(odd.pool_rows(out, ["a"], "active", {"a": 3})[0][col], [3, 1])
            self.assertIsNone(odd.pool_rows(out, ["a"], "alltime", {"a": 3})[0][col])


if __name__ == "__main__":
    unittest.main()
