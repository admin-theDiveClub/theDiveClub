"""Runs every test file with the mirror's check at its end (migration
20261203093325; the check is tools/competitions-move/mirror-check.sql), so
each of the suite's scenarios also proves the new tables hold what the move
would make of the old ones. Run after `npx supabase db reset`, beside
`npx supabase test db`:

	python -I tools/competitions-move/mirror-tests.py

Copies supabase/tests into the local database's container with the check
put before each file's finish(), runs each file with psql and lists every
file whose tests or check fail. Changes nothing: every test file rolls back,
and the copy is removed afterwards.
"""
import pathlib, shutil, subprocess, sys, tempfile

root = pathlib.Path(__file__).resolve().parents[2]
tests = root / 'supabase' / 'tests'
check = root / 'tools' / 'competitions-move' / 'mirror-check.sql'
container = 'supabase_db_theDiveClub'
finish = 'select * from finish();'
# These write the new tables directly, as nothing else did before the
# functions moved: the mirror's check does not apply to them.
skip = {'141_competitions_tables.test.sql', '143_merge_players_competitions.test.sql'}

with tempfile.TemporaryDirectory() as tmp:
	d = pathlib.Path(tmp) / 'mirror-tests'
	d.mkdir()
	names = []
	for f in sorted(tests.iterdir()):
		text = f.read_text(encoding='utf-8')
		if f.name.endswith('.test.sql') and f.name not in skip:
			if text.count(finish) != 1:
				sys.exit(f'TDC (Error): {f.name} does not end with one finish().')
			text = text.replace(finish, '\\ir mirror-check.sql\n' + finish)
			names.append(f.name)
		# open() rather than write_text(newline=), which needs Python 3.10.
		with open(d / f.name, 'w', encoding='utf-8', newline='\n') as o:
			o.write(text)
	shutil.copy(check, d / 'mirror-check.sql')
	subprocess.run(['docker', 'exec', container, 'rm', '-rf', '/tmp/mirror-tests'], check=True)
	subprocess.run(['docker', 'cp', str(d), f'{container}:/tmp/mirror-tests'], check=True, capture_output=True)

failed = []
for name in names:
	r = subprocess.run(['docker', 'exec', container, 'psql', '-U', 'postgres', '-d', 'postgres', '-X', '-q',
		'-v', 'ON_ERROR_STOP=1', '-f', f'/tmp/mirror-tests/{name}'], capture_output=True, text=True, encoding='utf-8')
	out = (r.stdout + r.stderr).splitlines()
	bad = [l.strip() for l in out if l.strip().startswith('not ok') or 'ERROR' in l or 'Looks like' in l]
	if r.returncode != 0 or bad:
		failed.append((name, bad[:4]))

subprocess.run(['docker', 'exec', container, 'rm', '-rf', '/tmp/mirror-tests'], check=True)
for name, bad in failed:
	print(name)
	for l in bad:
		print('   ', l[:400])
print(f'{len(names) - len(failed)} of {len(names)} files pass with the mirror check.')
sys.exit(1 if failed else 0)
