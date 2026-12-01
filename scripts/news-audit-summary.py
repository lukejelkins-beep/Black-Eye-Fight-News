"""Print the duplicate audit of the news feed just written, as Markdown for the GitHub run summary.

Owner, 2 Dec 2026: "do an audit when you push news articles each time whether there is duplication".
scripts/refresh-news.py folds repeated stories (scripts/news_dedupe.py) and records the audit in
data/news-live.json -> deduplication; this lists what was folded and the look-alikes left for review.
Run: python scripts/news-audit-summary.py >> "$GITHUB_STEP_SUMMARY"
"""
import json
import sys
from pathlib import Path


def main(path='data/news-live.json'):
    d = json.loads(Path(path).read_text()).get('deduplication') or {}
    a = d.get('audit') or {}
    print('\n### Duplicate audit\n')
    print(f"{d.get('removedArticles', 0)} repeated stories folded into the story they repeat. "
          f"{a.get('possibleDuplicateCount', 0)} look-alike pairs left among {a.get('checked', 0)} published stories.\n")
    folded = [e for e in d.get('examples') or [] if e.get('keptTitle')]
    if folded:
        print('<details><summary>Folded</summary>\n')
        for e in folded[:60]:
            print(f"- {e.get('source') or 'copy'}: {e.get('title')} → kept: {e.get('keptTitle')}")
        print('\n</details>\n')
    if a.get('possibleDuplicates'):
        print('Look-alikes left (check by eye; not removed):\n')
        for p in a['possibleDuplicates']:
            print(f"- {p.get('a')} / {p.get('b')}")


if __name__ == '__main__':
    main(*sys.argv[1:])
