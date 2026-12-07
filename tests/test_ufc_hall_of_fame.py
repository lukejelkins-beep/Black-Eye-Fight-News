import unittest
from importlib.machinery import SourceFileLoader
from pathlib import Path

m = SourceFileLoader('ufc_hall_of_fame', str(Path(__file__).parents[1] / 'scripts/build-ufc-hall-of-fame.py')).load_module()


def fighter(slug, name, fights, departed=True, last='2015-01-01', peak=90.0):
    return {'slug': slug, 'name': name, 'division': 'Lightweight', 'departed': departed, 'since': '2005-01-01',
            'lastFight': last, 'careerHighs': {'score': [peak, last]}, 'fights': fights}


def win(opp, method='ko', date='2010-01-01'):
    return {'opponentSlug': opp, 'outcome': 'W', 'method': method, 'date': date, 'boutId': f'b-{opp}'}


OFFICIAL = {'inductees': [
    {'wing': 'modern', 'inducted': 2020, 'ceremony': 'x', 'name': 'Alpha One'},
    {'wing': 'pioneer', 'inducted': 2003, 'ceremony': 'x', 'name': 'Early Legend'},
    {'wing': 'contributor', 'inducted': 2009, 'ceremony': 'x', 'name': 'Matchmaker'},
    {'wing': 'fight', 'inducted': 2021, 'ceremony': 'x', 'winner': 'Alpha One', 'loser': 'Beta Two',
     'event': 'UFC 1', 'date': '2010-01-02'},
]}
CHAMPS = {'alpha-one': {'name': 'Alpha One', 'undisputed': [
    {'division': 'lightweight', 'days': 500, 'defences': 2},
    {'division': 'welterweight', 'days': 100, 'defences': 0}], 'interim': []}}


class HallOfFameTests(unittest.TestCase):
    def setUp(self):
        self.files = {
            'alpha-one': fighter('alpha-one', 'Alpha One', [win('beta-two', 'sub'), win('gamma-three', 'dec')]),
            'beta-two': fighter('beta-two', 'Beta Two', [win('alpha-one'), {'opponentSlug': 'alpha-one', 'outcome': 'L'}]),
            'active': fighter('active', 'Still Active', [win('beta-two')], departed=False, last='2026-10-01'),
        }
        self.out = m.build(OFFICIAL, self.files, CHAMPS, {'alphaone': 3}, {}, '2026-11-21')

    def test_title_points(self):
        pts, info = m.title_points(CHAMPS['alpha-one'])
        # 2 reigns x10 + 2 defences x4 + 600 days /100 + two divisions 5
        self.assertAlmostEqual(pts, 20 + 8 + 6 + 5)
        self.assertEqual(info['divisions'], ['lightweight', 'welterweight'])

    def test_breakdown_sums_and_order(self):
        cls = self.out['befnGreats']['class']
        self.assertEqual(cls[0]['slug'], 'alpha-one')
        top = cls[0]
        self.assertAlmostEqual(top['score'], round(sum(top['breakdown'].values()), 2))
        self.assertEqual(top['breakdown']['bonuses'], 1.5)
        self.assertTrue(top['official'])
        # Beta Two beat a champion once
        beta = next(e for e in cls if e['slug'] == 'beta-two')
        self.assertEqual(beta['facts']['championWins'], ['alpha-one'])
        self.assertEqual(beta['facts']['ufcRecord'], '1-1')

    def test_active_fighters_are_not_eligible(self):
        slugs = [e['slug'] for e in self.out['befnGreats']['class']]
        self.assertNotIn('active', slugs)

    def test_official_matching(self):
        rows = {r['name']: r for r in self.out['official'] if r['wing'] != 'fight'}
        self.assertEqual(rows['Alpha One']['slug'], 'alpha-one')
        self.assertIsNone(rows['Early Legend']['slug'])
        self.assertNotIn('slug', rows['Matchmaker'])
        fight = next(r for r in self.out['official'] if r['wing'] == 'fight')
        self.assertEqual(fight['boutId'], 'b-beta-two')  # a day apart still matches

    def test_on_course_and_records(self):
        # The active fighter beat Beta Two and passes the (tiny) class line, so is on course, never in the class.
        slugs = [e['slug'] for e in self.out['onCourse']]
        self.assertIn('active', slugs)
        self.assertNotIn('active', [e['slug'] for e in self.out['befnGreats']['class']])
        recs = {r['id']: r for r in self.out['records']}
        self.assertEqual(recs['longestReign']['slug'], 'alpha-one')
        self.assertEqual(recs['longestReign']['value'], 500)
        self.assertEqual(recs['mostDaysChampion']['value'], 600)
        self.assertEqual(recs['mostWins']['value'], 2)

    def test_features_need_a_file_and_a_listed_fighter(self):
        import tempfile
        with tempfile.TemporaryDirectory() as tmp:
            (Path(tmp) / 'a.webp').write_bytes(b'x')
            curated = [{'slug': 'alpha-one', 'src': 'a.webp'}, {'slug': 'alpha-one', 'src': 'missing.webp'},
                       {'slug': 'nobody', 'src': 'a.webp'}, {'slug': 'active', 'src': 'a.webp'}]
            got = m.features(self.out, curated, Path(tmp))
        self.assertEqual([(f['slug'], f['onCourse']) for f in got], [('alpha-one', False), ('active', True)])
        self.assertEqual(got[0]['rank'], 1)

    def test_photo_slug_only_for_unmatched_inductees(self):
        rows = [{'wing': 'pioneer', 'name': 'Dan Severn', 'slug': None}, {'wing': 'pioneer', 'name': 'Bas Rutten', 'slug': None},
                {'wing': 'modern', 'name': 'Ronda Rousey', 'slug': 'ronda-rousey'}, {'wing': 'contributor', 'name': 'Dan Severn'}]
        m.photo_slugs(rows, {'ufc': ['dan-severn', 'ronda-rousey']})
        self.assertEqual([r.get('photoSlug') for r in rows], ['dan-severn', None, None, None])

    def test_two_belts_at_once_count_once(self):
        reigns = [{'won': '2016-07-09', 'days': 1981}, {'won': '2018-12-29', 'days': 1634},
                  {'won': '2022-07-30', 'days': 325}]
        # 2016-07-09 .. 2023-03-23 except the gap after the first bantamweight reign is covered by featherweight.
        self.assertEqual(m.champion_days(reigns), 2537)
        self.assertEqual(m.champion_days([{'won': '2020-01-01', 'days': 10}, {'won': '2020-02-01', 'days': 5}]), 15)

    def test_bonus_counts(self):
        bouts = [{'bonuses': ['fight_of_the_night', 'performance_of_the_night'],
                  'fighters': [{'name': 'A B', 'result': 'W'}, {'name': 'C D', 'result': 'L'}]}]
        self.assertEqual(m.bonus_counts(bouts), {'ab': 2, 'cd': 1})


class RepoDataTests(unittest.TestCase):
    def test_saved_file_is_consistent(self):
        import json
        d = json.loads((Path(__file__).parents[1] / 'data/ufc-hall-of-fame.json').read_text())
        g = d['befnGreats']
        self.assertEqual(len(g['class']), g['classSize'])
        self.assertEqual([e['rank'] for e in g['class']], list(range(1, g['classSize'] + 1)))
        wings = {r['wing'] for r in d['official']}
        self.assertEqual(wings, {'pioneer', 'modern', 'contributor', 'fight'})
        root = Path(__file__).parents[1]
        for f in d.get('features', []):
            self.assertTrue((root / f['src']).is_file(), f['src'])
            self.assertTrue(f.get('credit') and f.get('sourcePage'), f['slug'])


if __name__ == '__main__':
    unittest.main()
