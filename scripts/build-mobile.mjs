/** Build the same reader-facing files as Render into Capacitor's web folder. */
import { fileURLToPath } from 'node:url';
import { build } from './build-site.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = fileURLToPath(new URL('../www', import.meta.url));
const report = build(root, output);
if (report.missing.length) {
  console.error('Capacitor build is missing required public files: ' + report.missing.join(', '));
  process.exitCode = 1;
} else {
  console.log('Built Capacitor web assets in www/ (' + report.megabytes + ' MB)');
}
