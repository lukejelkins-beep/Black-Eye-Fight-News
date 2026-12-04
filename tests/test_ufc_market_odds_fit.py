"""Tests for scripts/ufc-market-odds-fit.py (29 Nov 2026): matching closing lines to backtest bouts, and the fit."""
import datetime as dt
import json
import importlib.util
import math
import pathlib
import random
import unittest

ROOT = pathlib.Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location("ufc_market_odds_fit", ROOT / "scripts/ufc-market-odds-fit.py")
fit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fit)


def history(bouts, date="2025-03-01"):
    return {"events": {"ufc:1": {"date": date, "bouts": bouts}}}


def bout(a, b, closing=None, consensus=None):
    return {"a": {"name": a.replace("-", " ").title(), "slug": a}, "b": {"name": b.replace("-", " ").title(), "slug": b},
            "closing": None if closing is None else {"pA": closing}, "consensus": None if consensus is None else {"pA": consensus}}


class Matching(unittest.TestCase):
    def test_closing_line_preferred_and_corner_order_respected(self):
        idx = fit.history_index(history([bout("alpha-one", "beta-two", closing=0.7, consensus=0.6)]))
        rows = [{"date": "2025-03-01", "a": "beta-two", "b": "alpha-one"}, {"date": "2025-03-02", "a": "alpha-one", "b": "beta-two"}]
        self.assertEqual(fit.attach(rows, idx), 2)
        self.assertAlmostEqual(rows[0]["pm"], 0.3)
        self.assertAlmostEqual(rows[1]["pm"], 0.7)

    def test_consensus_used_when_no_closing_line_and_bad_values_dropped(self):
        idx = fit.history_index(history([bout("alpha-one", "beta-two", consensus=0.55), bout("c-c", "d-d", closing=1.0)]))
        rows = [{"date": "2025-03-01", "a": "alpha-one", "b": "beta-two"}, {"date": "2025-03-01", "a": "c-c", "b": "d-d"},
                {"date": "2025-05-01", "a": "alpha-one", "b": "beta-two"}]
        self.assertEqual(fit.attach(rows, idx), 1)
        self.assertEqual([r["pm"] for r in rows], [0.55, None, None])


class Fitting(unittest.TestCase):
    def synthetic(self, n=900, seed=3):
        """Bouts where the market knows the truth better than the rating: the fit should lean on the market."""
        rng = random.Random(seed)
        rows, start = [], dt.date(2023, 10, 1)
        for i in range(n):
            skill = rng.gauss(0, 1)
            p_true = 1 / (1 + math.exp(-skill))
            d = 100 * (skill + rng.gauss(0, 1.2))           # noisy rating difference
            pm = 1 / (1 + math.exp(-(skill + rng.gauss(0, 0.3))))
            day = start + dt.timedelta(days=i)
            rows.append({"id": str(i), "fold": (day.year - 2023) * 4 + (day.month - 1) // 3 - 3, "date": day.isoformat(),
                         "y": 1 if rng.random() < p_true else 0, "d": d, "a": f"a{i}", "b": f"b{i}", "na": 5, "nb": 5, "pm": pm})
        return rows

    def test_fit_prefers_the_better_source_and_scores_walk_forward(self):
        weights, report, n = fit.fit(self.synthetic(), {})
        self.assertEqual(n, 900)
        self.assertGreater(weights["market"], 0.5)
        self.assertGreater(weights["market"], weights["rating"])
        allp = report["all"]
        self.assertLess(allp["market"]["brier"], allp["rating"]["brier"])
        self.assertGreater(allp["blend"]["gain"], 0)
        self.assertEqual(allp["from"][:4], "2024")

    def test_fixed_rating_shares_cost_accuracy_when_the_market_is_better(self):
        out = fit.score_shares(self.synthetic(), {}, [0.0, 0.25, 0.5])["all"]
        self.assertEqual(set(out) - {"bouts"}, {"rating", "fitted", "share0", "share0.25", "share0.5"})
        self.assertLess(out["share0"]["brier"], out["share0.5"]["brier"])      # more rating, worse here
        self.assertLess(out["share0.5"]["brier"], out["rating"]["brier"])      # still better than the rating alone

    def test_fixed_rating_share_keeps_the_ratio(self):
        weights, report, _ = fit.fit(self.synthetic(), {}, share=0.25)
        self.assertAlmostEqual(weights["rating"] / (weights["market"] + weights["rating"]), 0.25, places=3)
        free, free_report, _ = fit.fit(self.synthetic(), {})
        self.assertLess(free_report["all"]["blend"]["brier"], report["all"]["blend"]["brier"] + 0.01)
        self.assertGreater(report["all"]["blend"]["gain"], 0)                  # still beats the rating alone here

    def test_too_few_lines_means_no_weights(self):
        rows = self.synthetic(n=150)
        weights, _, n = fit.fit(rows, {})
        self.assertIsNone(weights)
        self.assertEqual(n, 150)


class PastPicks(unittest.TestCase):
    """Owner, 4 Dec 2026: past picks with betting prices, from data known before each fight."""

    def rows(self):
        rows = Fitting().synthetic()
        for r in rows[::3]:
            r["pm"] = None                                          # a third without a line: rating only
        return rows

    def test_one_pick_per_scored_bout_and_no_market_number(self):
        rows = self.rows()
        names = {"a5": {"name": "Alpha Five", "events": {"5": "UFC Test"}}}
        out = fit.picks(rows, {}, 0.25, names, since="2023-01-01")
        self.assertTrue(out)
        self.assertEqual({e["basis"] for e in out}, {"market+rating", "rating"})
        for e in out:
            self.assertAlmostEqual(sum(e["winProbability"]), 1, places=3)
            self.assertNotIn("pm", e)
            self.assertNotIn("market", json.dumps(e).replace("market+rating", ""))
        self.assertEqual(out[0]["date"], max(e["date"] for e in out))    # newest first
        named = [e for e in out if e["id"] == "5"]
        if named:
            self.assertEqual((named[0]["fighters"][0]["name"], named[0]["event"]), ("Alpha Five", "UFC Test"))

    def test_first_quarter_has_no_pick_and_test_window_respected(self):
        rows = self.rows()
        out = fit.picks(rows, {})
        self.assertTrue(all(e["date"] >= "2024-01-01" for e in out))
        first = min(r["fold"] for r in rows)
        early = {r["id"] for r in rows if r["fold"] == first}
        self.assertFalse(early & {e["id"] for e in fit.picks(rows, {}, since="2000-01-01")})

    def test_pick_uses_only_earlier_quarters(self):
        rows = self.rows()
        base = {e["id"]: e["winProbability"][0] for e in fit.picks(rows, {}, 0.25)}
        late = max(r["fold"] for r in rows)
        for r in rows:                                                # flip every result in the last quarter
            if r["fold"] == late:
                r["y"] = 1 - r["y"]
        after = {e["id"]: e["winProbability"][0] for e in fit.picks(rows, {}, 0.25)}
        self.assertEqual(base, after)

    def test_record_counts_right_picks(self):
        f = fit.picks_file([{"basis": "rating", "winProbability": [0.6, 0.4], "winner": 0},
                            {"basis": "market+rating", "winProbability": [0.3, 0.7], "winner": 0}], 0.25)
        self.assertEqual(f["record"]["all"], {"fights": 2, "right": 1})
        self.assertEqual(f["record"]["market+rating"], {"fights": 1, "right": 0})
        f["bouts"] = [{"id": "1", "winProbability": [0.6, 0.4]}]
        self.assertEqual(json.loads(fit.dump_picks(f)), f)


if __name__ == "__main__":
    unittest.main()
