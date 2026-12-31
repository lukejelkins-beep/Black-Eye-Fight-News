#!/usr/bin/env bash
set -euo pipefail

node --check assets/fighter-power-index.js
node --check assets/fighter-insights.js
node --check assets/ufc-prospect-contender.js
node --check assets/upcoming-cards.js
node --check assets/results.js
node --check assets/fighter-profile-a.js
node --check assets/news-front.js

node --test tests/test-ufc-fighter-v3.mjs
node --test tests/test-ufc-leaderboards-page.mjs
node --test tests/test-who-wins.cjs
node --test tests/test-boxing-careers.cjs
node tests/test-ufc-title-match.cjs
node tests/test-ufc-profile-card-qa.cjs
node tests/test-ufc-public-profile-clean.cjs
node tests/test-ufc-prospect-contender.cjs
node tests/test-fighter-power-index.cjs
node tests/test-event-names.cjs
node tests/test-fighter-stats-profile.cjs
node tests/test-snapshot-tiles.cjs
node tests/test-sport-overview.cjs
node tests/test-mma-overview-layers.cjs
node tests/test-fight-analysis.cjs
node --test tests/test-ko-clips.mjs
node tests/test-fight-predictions.cjs
node tests/test-result-chip.cjs
node tests/test-fight-film.cjs
node tests/test-fights-route.cjs
node tests/test-results-layout.cjs
node tests/test-service-worker.cjs
node tests/test-also-soon.cjs
node tests/test-form-rule.cjs
node tests/test-talk-status.cjs
node tests/test-sport-url.cjs
node tests/test-overview-poster.cjs
node tests/test-overview-first-screen.cjs
node tests/test-news-page-a.cjs
node tests/test-news-labels.cjs
node tests/test-sumo-news-photos.cjs
node --test tests/test-ufc-async-authority.cjs
node --test tests/test-ufc-profile-queue.mjs
node --test tests/test-ufc-postfight-metrics.mjs
node --test tests/test-ufc-qa-freshness.mjs
node --test tests/test-fighter-profile-a.cjs
node tests/test-fighter-finish-clips.cjs

node tests/test-upcoming-ui.cjs
node tests/test-boxing-card-photos.cjs
node tests/test-upcoming-merge.cjs
python3 -m unittest discover -s tests -p 'test_results.py'
python3 -m unittest discover -s tests -p 'test_fighter_records.py'
python3 -m unittest discover -s tests -p 'test_upcoming_cards.py'
python3 -m unittest discover -s tests -p 'test_build_boxing_careers.py'
