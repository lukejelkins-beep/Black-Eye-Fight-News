# Handoff, 1 Dec 2026: retired UFC fighter photos

For a Claude session on the owner's Mac (Claude desktop app or Claude Code there), where Claude in Chrome works. The cloud
session that did the work so far cannot reach Chrome, and the Mac's Claude Code sandbox blocks github.com for commands.

## Where things stand
- **PR #655 (merged, live):** Totals boards, Record book, every UFC fighter since UFC 28 (all-time view), profiles for
  the 1,674 retired fighters (`data/ufc-stats/departed/`).
- **PR #656 (open, CI green, awaiting the owner's "Merge 656"), branch `claude/zealous-hamilton-8p45ke`:**
  - photos for retired fighters through the photo runner: `drop --sport ufc` accepts them by name or profile slug;
    `espn-ids <file>` stages ESPN headshots from ids looked up on the Mac;
  - ratings for retired fighters as of their last UFC fight, the score history and career highs
    (`scripts/build-ufc-retired-ratings.py`, `data/ufc-retired-ratings.json`, monthly workflow);
  - the photo name map drops any name two UFC fighters share.
- **The photos:** the owner collected 1,118 ESPN headshots, one file per fighter named after the fighter
  (`Georges St-Pierre.jpg`), in
  `~/Documents/ChatGPT/fight website/befn-qa/assets/fighter-portraits/retired-fighter-photos.zip`
  (40 MB, SHA-256 `b00af89c95b3e18ebd905d55e52b7a0e4a9180c4110d86adbf7fe3ed15ed97f7`).
  It is split for GitHub's 25 MB upload limit into `retired-photos-part-aa` (20 MB) and `retired-photos-part-ab`
  (19 MB) in the same folder (`cat retired-photos-part-aa retired-photos-part-ab > retired-fighter-photos.zip`).
- **Rights:** the owner, 30 Nov 2026: "ESPN headshots, same clearance as 24 Nov". Record every photo with credit `ESPN`
  and attestation `owner, 2026-11-30: ESPN headshots, same clearance as 24 Nov`.

## The one step left on the Mac
Upload the two parts to GitHub with Chrome:
1. Open https://github.com/lukejelkins-beep/Black-Eye-Fight-News, then **Add file → Upload files**.
2. Add `retired-photos-part-aa` and `retired-photos-part-ab` from the folder above.
3. Choose **Create a new branch for this commit**, name it `photos-upload`, and click **Propose changes**.
   Do not open or merge a pull request for it.
4. Tell the owner it is done, so the cloud session (or any session with the repository) can carry on below.

## After the upload (any session with the repository)
1. `git fetch origin photos-upload`, rejoin the parts, check the SHA-256 above, unzip into a new empty folder.
2. Check out `claude/zealous-hamilton-8p45ke` (PR #656: the retired-fighter drop rules are only there until it merges).
3. `python3 scripts/photo-runner.py drop <folder> --sport ufc --credit "ESPN" --attest "owner, 2026-11-30: ESPN headshots, same clearance as 24 Nov"`.
   Files whose name matches no UFC fighter, a name two fighters share, or a fighter who already has a photo are refused
   and listed; nothing is guessed.
4. Show the owner the contact sheet (`qa/photo-runner/staging/<run>/contact.png`) and the refused list. Never identify
   a fighter from a face: the file name is the only identity.
5. On the owner's OK: `python3 scripts/photo-runner.py approve <run> --all` (add `--reject "Name:reason"` for any they
   turn down). This registers the photos (`data/ufc-image-register.json`, `rights: owner-supplied`), builds cut-outs
   (rembg) and the photo map and credits page.
6. Commit on a branch from PR #656's branch (or on it), push, open or update the PR with the contact sheets, delete
   the `photos-upload` branch, and wait for the owner's "Merge N".
