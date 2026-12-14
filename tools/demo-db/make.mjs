// The site's tables and functions in one file, for the copy of the database that
// runs in a phone during a demo (docs/design/demo-in-the-phone.md): read from the
// local database, which is made from the migrations, so no rule is written twice.
// Nobody's rows are in it, only those every copy of the site has (FIXED).
//
//   node tools/demo-db/make.mjs      after npx supabase db reset
//
// Written to src/resources/demo/site.txt: .txt, as GitHub Pages compresses text
// (1.7 MB, 0.3 MB on the way to the phone).
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, '..', '..');
const OUT = join(ROOT, 'src', 'resources', 'demo', 'site.txt');
const FIXED = ['tbl_title_groups', 'tbl_titles', 'tbl_competition_role_types'];
// The container of this laptop's own copy: there is no way from here to production
const local = (...args) => execFileSync('docker', ['exec', 'supabase_db_theDiveClub', ...args], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).replace(/\r\n/g, '\n');

const at = local('psql', '-U', 'postgres', '-At', '-c', 'select max(version) from supabase_migrations.schema_migrations').trim();
const newest = readdirSync(join(ROOT, 'supabase', 'migrations')).filter((f) => f.endsWith('.sql')).sort().at(-1).split('_')[0];
if (at !== newest) { console.error('[Demo] the local database is at migration ' + at + ', the newest file is ' + newest + ': run npx supabase db reset first.'); process.exit(1); }

const tidy = (sql) => sql
	.replace(/^\\(un)?restrict.*$/gm, '')
	.replace(/^CREATE SCHEMA public;$/m, '')
	.replace(/^COMMENT ON (?:[^';]|'(?:[^']|'')*')*;$/gm, '')
	.replace(/^SET .*$|^SELECT pg_catalog\.set_config\(.*$/gm, '')
	.replace(/^--.*$/gm, '')
	.replace(/\n{3,}/g, '\n\n');
const tables = local('pg_dump', '-U', 'postgres', '--schema-only', '--no-owner', '-n', 'public', '-n', 'private', 'postgres');
const rows = local('pg_dump', '-U', 'postgres', '--data-only', '--inserts', '--no-owner', ...FIXED.flatMap((t) => ['-t', 'public.' + t]), 'postgres');

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, [
	'-- Made by tools/demo-db/make.mjs from the migrations up to ' + at + '. Never edited by hand.',
	readFileSync(join(HERE, 'supabase.sql'), 'utf8'),
	"set check_function_bodies = off; set search_path = '';",
	tidy(tables),
	tidy(rows),
	// Outside the two schemas above, and the migrations': a new account's player
	'create trigger on_auth_user_created_create_player after insert on auth.users for each row execute function public.tdc_create_player_for_new_user();',
	'set check_function_bodies = on; set search_path = public, extensions;',
	''
].join('\n').replace(/\n{3,}/g, '\n\n'));
console.log('[Demo] src/resources/demo/site.txt made, up to migration ' + at + '.');
