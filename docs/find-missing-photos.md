# Find the missing fighter photos (on the Mac)

1. Open **Terminal** (Spotlight: ⌘ Space, type "Terminal", Enter).
2. Paste this line and press Enter:

```bash
D=~/BEFN-photo-run; [ -d "$D" ] || git clone --depth 1 --branch claude/nifty-darwin-97batj https://github.com/lukejelkins-beep/Black-Eye-Fight-News.git "$D"; cd "$D" && bash scripts/find-missing-photos-mac.sh
```

3. Leave it running (about 2 hours). The contact sheets open by themselves at the end.
4. Press **Enter** when it asks, then tell Claude "photos pushed" and which photos to keep.

It works in its own folder (`~/BEFN-photo-run`), so it never touches any other copy of the site. Nothing goes on the
site: it only collects photos for you to look at. To try 3 fighters first (a few minutes), add ` --quick` to the end
of the line.

If Terminal asks for a GitHub login, sign in with GitHub Desktop first (or run `gh auth login`), then paste the line again.
