# BEFN safe Render deployments

Production serves `main` on [Render](https://dashboard.render.com/static/srv-dbnftjqjnfac73c9746g). The build publishes `dist/` and generates `release-manifest.json` with the source revision and SHA-256 hashes of the files in the built site.

## Publication and verification

- **Release readiness** runs offline tests on normal main pushes. Render is configured for **After CI Checks Pass**.
- **Render recovery** checks at minutes 31 and 57 UTC, after successful release readiness and on dispatch. It compares the complete built output with the release manifests on both public hostnames. Changes confined to unpublished files leave the public digest stable.
- Actions-token collector pushes can bypass normal push workflows. Recovery starts from the last passing readiness revision, checks the complete Git tree diff, and runs offline readiness tests against the exact candidate. Unchecked code, certification flag or approval-anchor changes, and assets outside the Sumo portrait intake path require a passing exact-revision readiness run.
- If the Render origin already has the expected output, recovery leaves the deploy alone. A lagging custom hostname is reported as a delivery issue. If recovery requests a deployment, it verifies the candidate manifest on both hostnames and probes the built shell and a bounded sample of changed public files before dispatching browser QA.
- **Build budget** (28 Dec 2026): Render's free plan has 500 build minutes and 5 GB a month. Before validating, recovery asks `scripts/publish-policy.mjs` whether the change is worth a build now. Page and code changes go at once; Sumo results during a basho at most every 4 hours, plus once when the day is complete (the Sumo pages read the files a basho changes from GitHub first, `SUMO_FETCH` in `sumo.html`, so new bouts show without a build and the build only refreshes the backup copy); results from recent fight cards at most every 4 hours; everything else at most every 12 hours. Run the workflow by hand with **force** to publish now.
- **Live UFC profile QA** runs daily and after code deployments, because each run downloads about 22 MB from the live site. It checks out the revision reported by both hostnames and verifies the built files for that revision before running the browser checks. Changes still waiting on main belong to ingestion or deployment freshness monitoring.

## Deploy credentials

The current installation uses the repository secret `RENDER_DEPLOY_HOOK_URL`. Recovery rechecks main immediately before using the branch hook and detects a revision mismatch after deployment. A branch update between those operations can still cause Render to choose a later head.

For exact-revision fallback, configure a Render API credential as the GitHub Actions secret `RENDER_API_KEY` for the production service. Recovery then sends the validated commit ID to the Render API. Render's hook `ref` option disables automatic deploys. The API commit-ID request preserves the Render auto-deploy setting. Keep credentials in [GitHub Actions secrets](https://github.com/lukejelkins-beep/Black-Eye-Fight-News/settings/secrets/actions). [Render deploy methods](https://render.com/docs/deploys#deploying-a-specific-commit)

## First release checks

1. Confirm both hostnames serve `/release-manifest.json` and agree on the revision.
2. Run conditional recovery on matching output and confirm the summary says **Current**.
3. After an ordinary feed-only update, confirm the public digest changes and then converges. Repeat for the next editorially approved photo-only update.
4. Confirm the live profile job selected the deployed SHA and ran its browser step. Scheduled start and publish gaps still need separate monitoring.

Recovery does not make sports-provider calls. Keep Render source validation, production QA and editorial source review as separate checks.
