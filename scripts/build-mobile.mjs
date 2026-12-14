/** Build the same reader-facing files as Render into Capacitor's web folder. */
import { fileURLToPath } from 'node:url';
import { build } from './build-site.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = fileURLToPath(new URL('../www', import.meta.url));
// No Google Analytics in the app: the web tag is for measuring site visits (config/analytics.json).
const report = build(root, output, null, { analytics: false });
if (report.missing.length) {
  console.error('Capacitor build is missing required public files: ' + report.missing.join(', '));
  process.exitCode = 1;
} else {
  console.log('Built Capacitor web assets in www/ (' + report.megabytes + ' MB)');
}
