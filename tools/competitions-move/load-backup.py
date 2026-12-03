"""Builds a load of a production backup for the local copy, for rehearsing the
competitions move (tools/competitions-move/checks.sql, docs/systems/tests.md
"Backing up production and proving the backup").

Takes every public table, plus auth.users and auth.identities (the who-did-it
columns point at auth.users), and empties the public tables first, in replica
mode, as the backup proof did. The output holds personal data: write it into
private-data/ (git ignores it) and delete it after the rehearsal.

	python -I tools/competitions-move/load-backup.py private-data/backup-2026-12-03/data.sql private-data/rehearsal-load.sql
	npx supabase db reset
	docker exec -i supabase_db_theDiveClub psql -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -q < private-data/rehearsal-load.sql
"""
import sys, pathlib

src = pathlib.Path(sys.argv[1]).read_text(encoding='utf-8')
out = pathlib.Path(sys.argv[2])
if 'private-data' not in out.resolve().parts:
	sys.exit('TDC (Error): the load holds personal data; write it inside private-data/.')

keep_auth = {'"auth"."users"', '"auth"."identities"'}
lines = src.split('\n')
res = ["SET session_replication_role = replica;", "SET client_min_messages = warning;", "SET row_security = off;",
	"SELECT pg_catalog.set_config('search_path', '', false);",
	"DO $$ DECLARE r record; BEGIN FOR r IN SELECT tablename FROM pg_tables WHERE schemaname = 'public' LOOP "
	"EXECUTE format('TRUNCATE public.%I CASCADE', r.tablename); END LOOP; END $$;",
	"TRUNCATE auth.users CASCADE;"]
i = 0
tables = []
while i < len(lines):
	l = lines[i]
	if l.startswith('COPY '):
		name = l.split(' ')[1]
		block = [l]
		i += 1
		while lines[i] != r'\.':
			block.append(lines[i])
			i += 1
		block.append(r'\.')
		if name.startswith('"public".') or name in keep_auth:
			res.extend(block)
			tables.append((name, len(block) - 2))
	elif l.startswith('SELECT pg_catalog.setval(') and '"public"' in l:
		res.append(l)
	i += 1
res.append("SET session_replication_role = origin;")
# open() rather than write_text(newline=), which needs Python 3.10.
with open(out, 'w', encoding='utf-8', newline='\n') as f:
	f.write('\n'.join(res) + '\n')
print(len(tables), 'tables,', sum(n for _, n in tables), 'rows')
