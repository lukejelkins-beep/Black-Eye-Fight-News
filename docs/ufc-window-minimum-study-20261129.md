# Two fights for the 12-month skill boards: study

Quarterly point-in-time builds from 2023-01-01; each sees only fights before its cut. Minimum at 2 in every build below unless it says 3. Results is the 12-month Results board; the others are the skill boards.

## 1. Next fight: does a high 12-month percentile win the next fight?

Each fighter on the 12-month board (minimum 2) in their next decided UFC fight in the following quarter, from 2024: 1089 fighter-fights. Slope fitted on earlier quarters only. Coin flip: Brier 0.2500, accuracy 50%.

| Board | Qualified on 3+ fights: fights, accuracy, Brier | Qualified on 2 fights: fights, accuracy, Brier |
|---|---|---|
| Striking | 243, 57.2%, 0.2461 | 846, 54.1%, 0.2479 |
| Wrestling | 243, 45.3%, 0.2545 | 846, 55.0%, 0.2476 |
| Grappling | 243, 47.7%, 0.2549 | 846, 52.8%, 0.2486 |
| Results | 243, 55.1%, 0.2483 | 846, 53.9%, 0.2475 |

## 2. Does it hold up 12 months later?

Rank correlation between a fighter's 12-month percentile at a cut and their 12-month percentile one year later (no fights shared), for fighters on both boards. 1 is the same order, 0 is no link.

| Board | Qualified on 3+ fights: fighters, correlation | Qualified on 2 fights: fighters, correlation |
|---|---|---|
| Striking | 374, 0.23 | 925, 0.13 |
| Wrestling | 374, 0.28 | 925, 0.41 |
| Grappling | 374, 0.17 | 925, 0.23 |
| Results | 374, 0.24 | 925, 0.17 |

## 3. Who is added (latest build)

| Minimum | Men on the 12-month board | Women |
|---|---:|---:|
| 3 | 76 | 0 |
| 2 | 247 | 42 |

Top-10 places (men, all divisions) that go to fighters with only 2 fights in the window, minimum 2:

- Striking: 3 of 10
- Wrestling: 5 of 10
- Grappling: 6 of 10
- Results: 7 of 10

Average board size over the quarterly builds: 55 at 3 fights, 263 at 2.

## Reading (Claude, 29 Nov 2026)

- Over 12 months every board is a weak signal whichever minimum is used: Brier 0.246 to 0.255 against a coin flip's 0.250, and the same-fighter correlation one year later is 0.13 to 0.41. Twelve months is two or three fights for most fighters, so these boards describe a recent run more than they predict.
- Fighters who qualify on 2 fights are not measurably worse than those on 3 or more. They are a little worse on Striking and Results and better on Wrestling and Grappling, with no consistent direction. The 3+ group is small (243 fights, 374 pairs), and on Wrestling and Grappling it does worse than a coin flip, which points to noise rather than a real difference. No confidence intervals were worked out.
- What 2 changes is who is listed. At the latest build there are 247 men instead of 76, and 42 women instead of none. Fighters on 2 fights take 3 to 7 of each men's top 10; on Results that is mostly fighters who are 2-0 in the year.
- Run: `python3 scripts/ufc-window-minimum-study.py`, which takes about 8 minutes, on main data as of `data/ufc-stats/index.json` asOf. Offline; nothing on the site changed.
