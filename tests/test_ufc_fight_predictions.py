"""Tests for scripts/build-ufc-fight-predictions.py and the committed prediction files (26 Nov 2026)."""
import importlib.util
import json
import pathlib
import unittest

ROOT = pathlib.Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location("ufc_fight_predictions", ROOT / "scripts/build-ufc-fight-predictions.py")
gen = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gen)
PRED = json.loads((ROOT / "data/ufc-fight-predictions.json").read_text())
MODEL = json.loads((ROOT / "data/ufc-prediction-model.json").read_text())
STATS = json.loads((ROOT / "data/ufc-stats/index.json").read_text())


class Reconcile(unittest.TestCase):
    def test_six_outcomes_add_up_and_finish_total_is_the_finish_models(self):
        cells = gen.reconcile(0.35, [0.36, 0.11, 0.53], [0.43, 0.07, 0.50], 0.42)
        self.assertAlmostEqual(sum(cells.values()), 1.0, places=9)
        self.assertAlmostEqual(sum(v for (s, c), v in cells.items() if c != "dec"), 0.42, places=9)

    def test_winner_probability_is_unchanged_by_it(self):
        cells = gen.reconcile(0.35, [0.36, 0.11, 0.53], [0.43, 0.07, 0.50], 0.60)
        # the two sides' totals move only through the finish/decision rescale, so the favourite stays the favourite
        a = sum(v for (s, c), v in cells.items() if s == "a")
        self.assertLess(a, 0.5)

    def test_a_finisher_keeps_his_win_probability(self):
        # Pinas v Susurkaev, 30 Nov 2026: a KO-heavy side and a high finish chance used to move side a from 0.443 to 0.475
        cells = gen.reconcile(0.4426, [0.75, 0.05, 0.20], [0.30, 0.15, 0.55], 0.6769)
        self.assertAlmostEqual(sum(v for (s, c), v in cells.items() if s == "a"), 0.4426, places=9)
        self.assertAlmostEqual(sum(v for (s, c), v in cells.items() if c != "dec"), 0.6769, places=9)
        self.assertAlmostEqual(sum(cells.values()), 1.0, places=9)

    def test_title_marker(self):
        self.assertTrue(gen.is_title({"division": "Lightweight", "note": "BMF title"}))
        self.assertTrue(gen.is_title({"division": "Flyweight", "note": "Interim title · card placement TBC"}))
        self.assertFalse(gen.is_title({"division": "Middleweight", "note": ""}))


class Committed(unittest.TestCase):
    def test_built_from_the_current_stats_and_model(self):
        self.assertEqual(PRED["statsAsOf"], STATS["asOf"])
        self.assertEqual(PRED["modelStatsAsOf"], MODEL["statsAsOf"])

    def test_every_predicted_bout_is_internally_consistent(self):
        n = 0
        for e in PRED["events"]:
            for b in e["bouts"]:
                if b["status"] != "ok":
                    self.assertTrue(b.get("reason"))
                    continue
                n += 1
                self.assertIn(b["pool"], ("men", "women"))
                self.assertAlmostEqual(sum(b["winProbability"]), 1.0, places=3)
                self.assertAlmostEqual(sum(b["outcomes"].values()), 1.0, delta=0.002)
                fin = sum(v for k, v in b["outcomes"].items() if not k.endswith("dec"))
                self.assertAlmostEqual(fin, b["finishProbability"], delta=0.002)
                a = sum(v for k, v in b["outcomes"].items() if k.startswith("a-"))
                self.assertAlmostEqual(a, b["winProbability"][0], delta=0.03)
                self.assertEqual(len(b["details"]), 2)
                self.assertEqual(b["confidence"] == "low", bool(b["lowConfidenceFor"]))
        self.assertGreater(n, 0)

    def test_model_file_has_a_record_for_each_pool(self):
        for pool in ("men", "women"):
            w = MODEL["winner"][pool]
            self.assertGreater(w["k"], 0)
            self.assertGreater(w["bouts"], 100)
            self.assertLess(w["brier"], 0.25)          # better than a coin flip
        self.assertGreater(MODEL["method"]["logLossGain"], 0)


class Log(unittest.TestCase):
    """scripts/update-ufc-prediction-log.py: follows the Predictions page until the card's day, then frozen and scored."""

    @classmethod
    def setUpClass(cls):
        s = importlib.util.spec_from_file_location("ufc_prediction_log", ROOT / "scripts/update-ufc-prediction-log.py")
        cls.log = importlib.util.module_from_spec(s)
        s.loader.exec_module(cls.log)

    def preds(self, p=0.35):
        bout = {"id": "b1", "status": "ok", "pool": "men", "fighters": [{"name": "Israel Adesanya"}, {"name": "Shara Magomedov"}],
                "winProbability": [p, round(1 - p, 4)], "finishProbability": 0.42, "confidence": "normal"}
        return {"statsAsOf": "2026-11-21", "events": [{"id": "ev1", "title": "T", "date": "2026-12-05", "bouts": [bout]},
                                                      {"id": "ev0", "title": "Today", "date": "2026-11-26", "bouts": [dict(bout, id="b9")]}]}

    def result(self, winner_first):
        names = ["Shara Magomedov", "Israel Adesanya"]          # result lists them in the other order
        return {"results": [{"sport": "MMA", "status": "completed", "eventId": "ev1", "date": "2026-12-05", "winner": 0 if winner_first else 1,
                             "method": "TKO (punches)", "round": 2, "fighters": [{"name": n} for n in names]}]}

    def test_logs_future_cards_only_and_once(self):
        log = self.log.update({}, self.preds(), {"results": []}, "2026-11-26")
        self.assertEqual([e["eventId"] for e in log["entries"]], ["ev1"])      # a card dated today is not logged
        again = self.log.update(log, self.preds(0.9), {"results": []}, "2026-11-27")
        self.assertEqual(len(again["entries"]), 1)
        e = again["entries"][0]
        self.assertEqual(e["winProbability"][0], 0.9)                          # before the card: the latest pick, as on Predictions
        self.assertEqual((e["firstLoggedOn"], e["loggedOn"]), ("2026-11-26", "2026-11-27"))
        self.assertEqual(again["since"], "2026-11-26")

    def test_frozen_from_the_cards_day(self):
        log = self.log.update({}, self.preds(), {"results": []}, "2026-11-26")
        log = self.log.update(log, self.preds(0.9), {"results": []}, "2026-12-05")
        self.assertEqual(log["entries"][0]["winProbability"][0], 0.35)         # fight day: nothing changes any more
        log = self.log.update(log, self.preds(0.9), self.result(True), "2026-12-06")
        self.assertEqual(log["entries"][0]["winProbability"][0], 0.35)

    def test_basis_dropped_when_the_market_line_goes(self):
        log = self.log.update({}, self.preds(), {"results": []}, "2026-11-26")
        log["entries"][0].update(basis="market+rating", ratingWinProbability=[0.3, 0.7])
        log = self.log.update(log, self.preds(0.4), {"results": []}, "2026-11-28")
        self.assertNotIn("basis", log["entries"][0])

    def test_scores_by_names_whatever_the_order(self):
        log = self.log.update({}, self.preds(), {"results": []}, "2026-11-26")
        log = self.log.update(log, self.preds(), self.result(True), "2026-12-06")
        r = log["entries"][0]["result"]
        self.assertEqual((r["winner"], r["method"], r["round"]), (1, "ko", 2))   # Magomedov is index 1 in the logged order

    def test_draw_is_recorded_not_scored(self):
        log = self.log.update({}, self.preds(), {"results": []}, "2026-11-26")
        res = self.result(True); res["results"][0].update(winner=None, method="draw")
        log = self.log.update(log, self.preds(), res, "2026-12-06")
        self.assertEqual(log["entries"][0]["result"]["winner"], None)
        self.assertEqual(log["entries"][0]["result"]["method"], "other")

    def test_committed_log_is_well_formed(self):
        log = json.loads((ROOT / "data/ufc-prediction-log.json").read_text())
        keys = [e["key"] for e in log["entries"]]
        self.assertEqual(len(keys), len(set(keys)))
        for e in log["entries"]:
            self.assertLess(e["loggedOn"], e["date"])                          # always saved before the card's day

    def test_saved_picks_match_the_predictions_page(self):
        """One fight, one pick (14 Dec 2026): an unscored saved pick on a future card is the one Predictions shows."""
        log = json.loads((ROOT / "data/ufc-prediction-log.json").read_text())
        by_key = {e["key"]: e for e in log["entries"]}
        last = max(e["loggedOn"] for e in log["entries"])
        for ev in PRED["events"]:
            if ev["date"] <= last:
                continue
            for b in ev["bouts"]:
                e = by_key.get(self.log.key_of(ev["id"], [f["name"] for f in b["fighters"]])) if b["status"] == "ok" else None
                if e and e["result"] is None:
                    self.assertEqual(e["winProbability"], b["winProbability"], e["key"])
                    self.assertEqual(e.get("finishProbability"), b.get("finishProbability"), e["key"])


class Market(unittest.TestCase):
    """The market-odds blend (29 Nov 2026): used only with fitted weights and a recent line, otherwise the rating."""

    def odds(self, fetched="2026-11-29", p=0.6):
        return {"events": {"ufc:1": {"date": "2026-12-05", "fetchedAt": fetched + "T02:00:00+00:00", "bouts": [
            {"a": {"name": "Israel Adesanya", "slug": "israel-adesanya"}, "b": {"name": "Shara Magomedov", "slug": "shara-magomedov"}, "pA": p},
            {"a": {"name": "No Price", "slug": "no-price"}, "b": {"name": "Other One", "slug": "other-one"}, "pA": None}]}}}

    def test_matches_by_name_or_slug_in_either_order_and_a_day_either_side(self):
        idx = gen.market_index(self.odds(), gen.dt.date(2026, 11, 30), 10)
        self.assertAlmostEqual(gen.market_p(idx, "2026-12-05", [{"slug": "israel-adesanya"}, {"name": "Shara Magomedov"}]), 0.6)
        self.assertAlmostEqual(gen.market_p(idx, "2026-12-06", [{"name": "Shara Magomedov"}, {"slug": "israel-adesanya"}]), 0.4)
        self.assertIsNone(gen.market_p(idx, "2026-12-05", [{"slug": "no-price"}, {"slug": "other-one"}]))
        self.assertIsNone(gen.market_p(idx, "2026-12-09", [{"slug": "israel-adesanya"}, {"slug": "shara-magomedov"}]))

    def test_a_stale_line_is_not_used(self):
        self.assertEqual(gen.market_index(self.odds(fetched="2026-11-15"), gen.dt.date(2026, 11, 30), 10), {})
        self.assertEqual(gen.market_index(self.odds(fetched="2026-12-02"), gen.dt.date(2026, 11, 30), 10), {})   # future-dated

    def test_blend(self):
        self.assertAlmostEqual(gen.blend(0.6, 0.0, {"market": 1.0, "rating": 0.0}), 0.6, places=6)
        self.assertAlmostEqual(gen.blend(0.5, 0.8, {"market": 1.0, "rating": 0.25}), 1 / (1 + gen.math.exp(-0.2)), places=6)
        self.assertGreater(gen.blend(0.6, 0.5, {"market": 1.0, "rating": 0.3}), 0.6)          # the rating pushes the same way
        self.assertLess(gen.blend(0.9999999, 0, {"market": 1, "rating": 0}), 1)

    def test_committed_predictions_say_what_they_are_based_on(self):
        has_weights = bool((MODEL.get("market") or {}).get("weights"))
        for e in PRED["events"]:
            for b in e["bouts"]:
                if b["status"] != "ok" or "basis" not in b:
                    continue
                self.assertIn(b["basis"], ("rating", "market+rating"))
                self.assertAlmostEqual(sum(b["ratingWinProbability"]), 1.0, places=3)
                if b["basis"] == "rating":
                    self.assertEqual(b["winProbability"], b["ratingWinProbability"])
                else:
                    self.assertTrue(has_weights)

    def test_no_odds_are_published_in_predictions(self):
        text = json.dumps(PRED)
        for word in ("marketProbability", "american", '"pA"'):
            self.assertNotIn(word, text)


class LogBasis(unittest.TestCase):
    def test_rating_only_pick_is_frozen_with_the_blend(self):
        s = importlib.util.spec_from_file_location("ufc_prediction_log2", ROOT / "scripts/update-ufc-prediction-log.py")
        log = importlib.util.module_from_spec(s)
        s.loader.exec_module(log)
        bout = {"id": "b1", "status": "ok", "pool": "men", "fighters": [{"name": "A"}, {"name": "B"}], "winProbability": [0.6, 0.4],
                "ratingWinProbability": [0.55, 0.45], "basis": "market+rating", "finishProbability": 0.4, "confidence": "normal"}
        out = log.update({}, {"statsAsOf": "x", "events": [{"id": "e", "title": "T", "date": "2026-12-05", "bouts": [bout]}]},
                         {"results": []}, "2026-11-30")
        e = out["entries"][0]
        self.assertEqual((e["basis"], e["ratingWinProbability"], e["winProbability"]), ("market+rating", [0.55, 0.45], [0.6, 0.4]))


if __name__ == "__main__":
    unittest.main()
