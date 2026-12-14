// Whether the copy a demo runs on (src/resources/demo/site.txt) is as new as the
// migrations: part of npm run check, so a rule changed on the site and not in a
// demo is never deployed. It reads two lines and asks no database.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const newest = readdirSync(join(ROOT, 'supabase', 'migrations')).filter((f) => f.endsWith('.sql')).sort().at(-1).split('_')[0];
const made = (readFileSync(join(ROOT, 'src', 'resources', 'demo', 'site.txt'), 'utf8').match(/^-- Made by .* up to (\d+)\./) || [])[1];
if (made !== newest) {
	console.error('[Demo] the demo\'s copy is made up to migration ' + (made || '(none)') + ', the newest is ' + newest + '. After npx supabase db reset, run: npm run demo');
	process.exit(1);
}
console.log('[Demo] the demo\'s copy is up to date');
