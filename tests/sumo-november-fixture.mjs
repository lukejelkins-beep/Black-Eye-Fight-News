/* The live Sumo snapshot (data/sumo/preview-details.json) moves to the next basho as soon as
   its banzuke is saved (owner, 20 Dec 2026), so tests that check results logic against a
   finished tournament read this frozen copy of the November 2026 snapshot instead: the
   preview-details.json written by the 20 Dec 2026 22:33 UTC rebuild (6376aae0), the last
   one before the January 2027 banzuke. Tests that check the live file itself still read it. */
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

export const novemberDetails = () =>
  JSON.parse(gunzipSync(readFileSync(new URL('./fixtures/sumo-preview-details-202611.json.gz', import.meta.url))).toString('utf8'));
