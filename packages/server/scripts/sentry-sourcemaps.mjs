/**
 * Inject debug IDs into the server build and upload its source maps to Sentry.
 *
 * `@sentry/cli` v4 renamed its binary from `sentry-cli` to `sentry`, so the old
 * npm script called a command that does not exist. It also failed the build
 * whenever `SENTRY_AUTH_TOKEN` was absent. This wrapper fixes both: it uses the
 * binary the package actually ships, and without a token it warns and exits 0
 * so local/CI builds still succeed (stack traces will stay minified).
 */
import { spawnSync } from 'node:child_process';

const ORG = 'university-of-british-colum-p0';
const PROJECT = 'helpme-nestjs';
const DIST = './dist';

if (!process.env.SENTRY_AUTH_TOKEN) {
  console.warn(
    '[sentry] SENTRY_AUTH_TOKEN is not set; skipping server source map upload. Production stack traces will stay minified.',
  );
  process.exit(0);
}

const steps = [
  ['sourcemaps', 'inject', '--org', ORG, '--project', PROJECT, DIST],
  [
    '--url',
    'https://sentry.io/',
    'sourcemaps',
    'upload',
    '--org',
    ORG,
    '--project',
    PROJECT,
    DIST,
  ],
];

for (const args of steps) {
  const result = spawnSync('sentry', args, { stdio: 'inherit' });
  if (result.error) {
    console.error('[sentry] failed to run the Sentry CLI:', result.error);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
