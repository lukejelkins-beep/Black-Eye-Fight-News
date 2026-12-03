# UFC photos wanted

Owner, 1 Dec 2026, on the standard cut-outs (decision 7): a current champion is never shown blank, and "a soft photo beats an empty space until a better one exists". These UFC fighters have a photograph whose standard cut-out is soft or oversized, because the ESPN or UFC headshot is a tight face-only crop (`scripts/standardise-cutouts.py`, `KEEP` and `BY_EYE`). A clean, high-resolution head-and-shoulders photograph (bare shoulders, facing the camera, plain background, at least 600 px wide) would give each a sharp standard cut-out.

**How to add one:** the photo runner's drop folder (`python3 scripts/photo-runner.py drop <folder> --sport ufc --credit "…" --attest "owner, YYYY-MM-DD: <wording>"`), then `approve`; the cut-out and its standard copy follow (`docs/design/IMAGE-GUIDE.md`). Tick a box when the photo is in.

## Shown soft for now (current champions)

| | Fighter | Why | Shown now |
|---|---|---|---|
| ☐ | Natália Silva | Current UFC women's flyweight champion. Face-only crop measured on braided hair: enlarged 1.54×, oversized and soft | yes, kept (`KEEP`) |
| ☐ | Islam Makhachev | Current UFC welterweight champion. No head-and-shoulders cut-out (the ESPN cut-out failed its checks), so the official belt portrait is standardised instead: enlarged 1.69× and soft | yes, kept (`KEEP`, belt portrait) |
| ☐ | Alexander Volkanovski | Current UFC featherweight champion. Same: no head-and-shoulders cut-out; the belt portrait enlarged 1.92× and soft | yes, kept (`KEEP`, belt portrait) |

## Not shown (dropped by eye, 1 Dec 2026)

Face-only crops whose head is measured on spiky or braided hair, so the standard cut-out comes out oversized and soft. Their space is empty until a better photograph arrives.

| | Fighter |
|---|---|
| ☐ | Godofredo Pepey |
| ☐ | Chelsea Chandler |
| ☐ | Brandon Thatch |
| ☐ | Takanori Gomi |
| ☐ | Rony Jason |
| ☐ | Alex da Silva |
| ☐ | Josh Grispi |
| ☐ | Ricardo Lamas |
| ☐ | Jeremy Stephens |
| ☐ | Colton Smith |
| ☐ | John Lineker |
| ☐ | Kurt Pellegrino |

## Not shown (dropped by eye, 3 Dec 2026)

Retired fighters whose first cut-out was made on 3 Dec 2026 from the fallback photos of 1 Dec, dropped on the contact sheet.

| | Fighter | Why |
|---|---|---|
| ☐ | Hermes Franca | blurry, skewed source |
| ☐ | Ricco Rodriguez | face turned, odd crop |
| ☐ | Semmy Schilt | a square of the photo background still shows |
| ☐ | Shane Nelson | distorted and blurry |
| ☐ | Jon Olav Einemo | blurry |
| ☐ | Paul Creighton | very dark and blurry |
| ☐ | Yuta Sasaki | feather headdress fills the frame |
