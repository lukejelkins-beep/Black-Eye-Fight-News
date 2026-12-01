"""Automated live results (scripts/refresh-live-results.py): window, matching, never invent, never erase."""
import datetime as dt, importlib.util, pathlib, unittest

ROOT = pathlib.Path(__file__).parents[1]
spec = importlib.util.spec_from_file_location('live', ROOT / 'scripts/refresh-live-results.py')
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)
UTC = dt.timezone.utc

CARD = {
    'id': 'ufc-test-2026-12-05', 'date': '2026-12-05', 'promotion': 'UFC', 'title': 'UFC Fight Night: Adesanya vs Magomedov',
    'segments': [{'section': 'main', 'startAt': '2026-12-05T18:00:00Z'}, {'section': 'prelims', 'startAt': '2026-12-05T15:00:00Z'}],
    'bouts': [
        {'id': 'b1', 'section': 'main', 'fighters': ['Israel Adesanya', 'Shara Magomedov']},
        {'id': 'b2', 'section': 'prelims', 'fighters': ['Jafel Filho', 'Bruno Silva']},
        {'id': 'b3', 'section': 'prelims', 'fighters': ['Mateusz Rębecki', 'Elves Brener']},
    ]}
UP = {'events': [CARD, {'id': 'box', 'promotion': 'Matchroom', 'segments': CARD['segments'], 'bouts': []}]}
PRELIM_PAGE = ('<h1>Results</h1><h3>Bruno Silva defeats Jafel Filho by KO/TKO (punches) – Round 2, 3:14</h3>'
               '<h3>Elves Brener defeats Mateus Rebecki by Submission – Round 1, 1:02</h3>'   # wrong spelling: no match
               '<h3>Someone defeats Nobody by Decision</h3>')                                  # not on this card


def fetcher(pages):
    def fetch(url):
        if url in pages:
            return pages[url]
        raise OSError('404')
    return fetch


class LiveResultsTests(unittest.TestCase):
    def test_window_from_segments(self):
        start, end = m.window(CARD)
        self.assertEqual(start, dt.datetime(2026, 12, 5, 15, tzinfo=UTC))
        self.assertEqual(end, dt.datetime(2026, 12, 6, 0, tzinfo=UTC))
        self.assertIsNone(m.window({'promotion': 'UFC'}))
        self.assertIsNone(m.window(UP['events'][1]))  # not UFC
        self.assertEqual(m.live_cards(UP, dt.datetime(2026, 12, 5, 14, 59, tzinfo=UTC)), [])
        self.assertEqual(m.live_cards(UP, dt.datetime(2026, 12, 5, 15, tzinfo=UTC)), [CARD])
        self.assertEqual(m.live_cards(UP, dt.datetime(2026, 12, 6, 0, tzinfo=UTC)), [])

    def test_derived_feeds(self):
        self.assertEqual(m.feeds_for(CARD), ['https://www.ufc.com/news/ufc-fight-night-adesanya-vs-magomedov-results',
                                             'https://www.ufc.com/news/ufc-fight-night-adesanya-vs-magomedov-prelim-results'])
        own = dict(CARD, liveFeeds=['https://www.ufc.com/news/x', 'http://evil.example/y'])
        self.assertEqual(m.feeds_for(own), ['https://www.ufc.com/news/x'])

    def test_whole_pairs_only_and_no_invention(self):
        now = dt.datetime(2026, 12, 5, 16, tzinfo=UTC)
        pages = {m.feeds_for(CARD)[1]: PRELIM_PAGE}
        live, changed = m.refresh({}, UP, fetcher(pages), now)
        self.assertTrue(changed)
        [e] = live['events']
        self.assertEqual([r['boutId'] for r in e['results']], ['b2'])
        r = e['results'][0]
        self.assertEqual((r['winner'], r['method'], r['round'], r['time']), (1, 'KO/TKO (punches)', 2, '3:14'))
        self.assertEqual(r['source'], m.feeds_for(CARD)[1])
        self.assertFalse(e['feedDelayed'])
        self.assertEqual(e['checkedAt'], '2026-12-05T16:00:00Z')
        self.assertEqual(live['updatedAt'], '2026-12-05T16:00:00Z')

    def test_before_any_article_nothing_is_recorded(self):
        live, _ = m.refresh({}, UP, fetcher({}), dt.datetime(2026, 12, 5, 15, 5, tzinfo=UTC))
        [e] = live['events']
        self.assertEqual(e['results'], [])
        self.assertTrue(e['feedDelayed'])
        self.assertNotIn('checkedAt', e)

    def test_failed_source_keeps_results_and_heartbeat_is_rate_limited(self):
        now = dt.datetime(2026, 12, 5, 16, tzinfo=UTC)
        live, _ = m.refresh({}, UP, fetcher({m.feeds_for(CARD)[1]: PRELIM_PAGE}), now)
        # Same page 30 s later, no heartbeat: nothing to write.
        same, changed = m.refresh(live, UP, fetcher({m.feeds_for(CARD)[1]: PRELIM_PAGE}), now + dt.timedelta(seconds=30), heartbeat=False)
        self.assertFalse(changed)
        # Five minutes later with heartbeat: checkedAt moves.
        beat, changed = m.refresh(live, UP, fetcher({m.feeds_for(CARD)[1]: PRELIM_PAGE}), now + dt.timedelta(minutes=5))
        self.assertTrue(changed)
        self.assertEqual(beat['events'][0]['checkedAt'], '2026-12-05T16:05:00Z')
        # Every source down: the result stays, the feed is marked delayed.
        down, changed = m.refresh(live, UP, fetcher({}), now + dt.timedelta(minutes=6))
        self.assertTrue(changed)
        self.assertEqual([r['boutId'] for r in down['events'][0]['results']], ['b2'])
        self.assertTrue(down['events'][0]['feedDelayed'])
        self.assertEqual(down['events'][0]['checkedAt'], '2026-12-05T16:00:00Z')

    def test_finished_cards_drop_out_after_two_days(self):
        live, _ = m.refresh({}, UP, fetcher({m.feeds_for(CARD)[1]: PRELIM_PAGE}), dt.datetime(2026, 12, 5, 16, tzinfo=UTC))
        kept, changed = m.refresh(live, UP, fetcher({}), dt.datetime(2026, 12, 7, 0, tzinfo=UTC))
        self.assertFalse(changed)
        self.assertEqual(len(kept['events']), 1)
        gone, changed = m.refresh(live, UP, fetcher({}), dt.datetime(2026, 12, 8, 1, tzinfo=UTC))
        self.assertTrue(changed)
        self.assertEqual(gone['events'], [])

    def test_repository_file_is_valid(self):
        import json
        data = json.loads((ROOT / 'data/live-results.json').read_text())
        self.assertEqual(data['schema'], 1)
        self.assertIsInstance(data['events'], list)


if __name__ == '__main__':
    unittest.main()
