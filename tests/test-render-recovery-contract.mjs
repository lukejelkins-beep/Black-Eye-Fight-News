import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const workflow = fs.readFileSync(".github/workflows/befn-render-deploy-recovery.yml", "utf8");

test("recovery is restricted to main and accepts successful release readiness events", () => {
 assert.match(workflow, /workflow_run:\s*\n\s*workflows: \["BEFN release readiness"\]/);
 assert.match(workflow, /if: github\.ref == 'refs\/heads\/main'.*workflow_run\.conclusion == 'success'/);
 assert.match(workflow, /31,57 \* \* \* \*/);
});

test("collector advances require a trusted ancestor, complete tree diff and exact offline validation", () => {
 // The conclusion is read in jq since 15 Dec 2026, because the API's status=success filter missed finished runs.
 assert.match(workflow, /head_sha=\$sha&per_page=20"[^\n]+select\(\.conclusion == "success"\)/);
 assert.match(workflow, /compare\/\$validated\.\.\.\$sha/);
 assert.match(workflow, /git diff --no-renames --name-only -z "\$validated" "\$sha"/);
 assert.match(workflow, /data\/ufc-v4-flags\.json\|data\/ufc-36-month-roster-approval\.json/);
 assert.match(workflow, /data\/\*\.json\|qa\/\*\.json\|assets\/sumo-photos/);
 assert.match(workflow, /bash scripts\/test-release-readiness\.sh/);
});

test("only built output drift triggers recovery and both hostnames gate post-deploy QA", () => {
 assert.match(workflow, /node scripts\/build-site\.mjs/);
 assert.match(workflow, /steps\.drift\.outputs\.needed == 'true'/);
 assert.match(workflow, /steps\.policy\.outputs\.publish == 'true'/);
 assert.match(workflow, /steps\.gate\.outputs\.sha != ''/);
 assert.match(workflow, /git ls-remote origin refs\/heads\/main/);
 assert.match(workflow, /commitId:\$sha/);
 assert.match(workflow, /\$RENDER_DEPLOY_HOOK_URL/);
 assert.match(workflow, /verify "\$manifest" "\$ORIGIN_URL"[^\n]+&&\n\s+node scripts\/release-manifest\.mjs verify "\$manifest" "\$PUBLIC_URL"/);
 assert.match(workflow, /verify-live-ufc-profiles\.yml\/dispatches/);
});

test("a newer main defers only the branch hook; the API deploys the exact validated commit", () => {
 const step = workflow.slice(workflow.indexOf("name: Request one Render deploy"), workflow.indexOf("name: Verify the deployed revision"));
 assert.match(step, /"\$latest" != "\$EXPECTED_SHA" && -z "\$RENDER_API_KEY"/);
 assert.match(step, /--arg sha "\$EXPECTED_SHA" '\{commitId:\$sha\}'/);
 // The hook deploys main's head, so it must still recheck main right before it is called.
 assert.match(step, /git ls-remote origin refs\/heads\/main \| cut -f1\)" != "\$EXPECTED_SHA"[\s\S]+RENDER_DEPLOY_HOOK_URL"/);
});

test("the offline V3 builder requests guarded recovery only for successfully published changes",()=>{
 const builder=fs.readFileSync(".github/workflows/build-ufc-fighter-v3.yml","utf8");
 assert.match(builder,/actions: write/);
 assert.match(builder,/echo "wrote=true" >> "\$GITHUB_OUTPUT"/);
 assert.match(builder,/if: steps\.publish\.outputs\.wrote == 'true'/);
 assert.match(builder,/befn-render-deploy-recovery\.yml\/dispatches/);
});
