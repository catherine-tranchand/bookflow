// Runs the database tests against the local Supabase started by `npm run db:start`.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';

const status = spawnSync('supabase', ['status', '-o', 'json'], { encoding: 'utf8' });
let config;
try {
  config = JSON.parse(status.stdout.slice(status.stdout.indexOf('{')));
} catch { /* reported below */ }
if (!config?.API_URL) {
  console.error('Local Supabase is not running. Start Docker, then: npm run db:start');
  process.exit(1);
}

const files = readdirSync('tests/db').filter((f) => f.endsWith('.test.mjs')).map((f) => `tests/db/${f}`);
const run = spawnSync(process.execPath, ['--test', ...files], {
  stdio: 'inherit',
  env: {
    ...process.env,
    TEST_SUPABASE_URL: config.API_URL,
    TEST_SUPABASE_ANON_KEY: config.ANON_KEY,
    TEST_SUPABASE_SERVICE_KEY: config.SERVICE_ROLE_KEY,
  },
});
process.exit(run.status ?? 1);
