# Event push alerts (ops note)

Owner decision, 1 Dec 2026: "Event alerts: yes, 'main card starting' and 'result posted', for numbered UFC events and any card with an Australian fighter, through the existing OneSignal Alerts." Owner answers the same day (#697): "local" means Australians **and** New Zealanders; per card, the main event plus at most three local results; boxing later, in a separate PR.

## What sends what

| Alert | When | Who gets it (OneSignal tag) | Link |
|---|---|---|---|
| `UFC 335: Oliveira vs Lopes — main card starting` | From 10 min before to 45 min after the UFC.com main-card time (`segments[].section == "main"` in `data/upcoming-cards.json`). No official time, no alert. | `befn_main_card = 1` | `/?sport=mma#fights` |
| `Result: Oliveira def. Lopes (KO/TKO R2)` | When `data/results.json` has an outcome for the main event, or for one of the card's (at most) three chosen local bouts, on an in-scope card. | `befn_event_result = 1` | `/?sport=mma#fights/results` |

- **Scope:** numbered UFC events (`UFC 335: …`) and any MMA card with a local fighter on it: an Australian or New Zealander in `data/ufc-fighter-countries.json` (codes `au`, `nz`), the same data as the AUS / NZ markers on the fight cards (`assets/mma-filter.js`). Local fighters are named with their marker, e.g. "Junior Tafa (AUS)".
- **Result cap per card:** the main event, plus at most **three** local results. The three are the first local bouts in card order, headliner first, taken from the card as Upcoming listed it, so results that arrive prelims-first do not take the places. A local main event is the main alert and does not use a place. The other local results are site-only. The sent-log also caps each card at three local alerts.
- **Boxing is not covered yet.** Boxing cards with Australians (e.g. Lara vs Tszyu) come later, in a separate PR (owner, 1 Dec 2026); there is no boxing country list today.
- **Times** in the body are Sydney time (AEDT/AEST), e.g. "Starts 1:00 pm AEDT, Sunday 13 Dec."
- **Readers opt in** in Alerts (page footer): the "Event alerts" group, "Main card starting" and "Result posted", both off by default. The group shows only once push is connected (a OneSignal app ID in `assets/push-config.js`).

## Pieces

- `scripts/send-event-alerts.py`: decides and sends. Stdlib only.
- `.github/workflows/send-event-alerts.yml`: every 10 min Fri–Mon UTC, every 30 min Tue–Thu, and straight after the two results workflows. Most runs find nothing due and finish in seconds.
- `data/event-alerts-state.json`: the sent-log, committed by the workflow with `[skip render]`. Not published (no page requests it, so `scripts/build-site.mjs` leaves it out). Each alert key is sent at most once; each request also carries a fixed `idempotency_key`, so OneSignal drops a repeat within 30 days even if a commit is lost.
- **Backfill guard:** the first live run (no state file) records every result already in the data as `backfill` without sending. A result from a card more than two days old is never sent, nor is a main card more than 45 minutes after its start.

## Turn it on

1. In OneSignal, create (or open) the Web Push app for `https://blackeyefightnews.com.au`, with the service worker at `/push/OneSignalSDKWorker.js`, scope `/push/` (see `docs/mobile-app.md`).
2. Put the **public** App ID in `assets/push-config.js` (`oneSignalAppId`), in a PR. Until then the Alerts panel offers no push and no reader can subscribe.
3. In GitHub: Settings → Secrets and variables → Actions → New repository secret: `ONESIGNAL_REST_API_KEY` = the app's REST API key (OneSignal: Settings → Keys & IDs). Optionally `ONESIGNAL_APP_ID` too (otherwise the ID in `push-config.js` is used). Never put the REST key in website files.
4. Until the secret exists, every run is a dry run: it prints what it would send and passes.

## Test-send to yourself

1. On your own browser or phone, open the site, Alerts → "Enable push on this device", tick both event alerts.
2. In OneSignal: Audience → Subscriptions, find your device and copy its **Subscription ID**.
3. GitHub: Actions → "Send event push alerts" → Run workflow, untick "dry run", paste the ID into "test_to". It sends one `[Test]` copy of the next in-scope main-card alert to that device only, and records nothing.

Locally (no key needed, prints only):

```
python3 scripts/send-event-alerts.py --dry-run --now 2026-12-13T02:03:00Z
python3 scripts/send-event-alerts.py --dry-run --test-to YOUR_SUBSCRIPTION_ID
```

## Turn it off

Delete the `ONESIGNAL_REST_API_KEY` secret (runs fall back to dry runs) or disable the workflow in the Actions tab.
