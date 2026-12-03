"""Rehearses a push of the competitions migrations on a production backup, in
the local copy (docs/systems/tests.md, "Backing up production and proving the
backup"; STATUS-detail RD1). One run does what each step's rehearsal did by
hand:

  1. builds a load of the backup (load-backup.py) into private-data/;
  2. rebuilds the local copy up to production's last migration (the backup
     was taken there) and loads the backup into it;
  3. before: the move's fingerprints (checks.sql part A), the mirror's check
     (mirror-check.sql), every read asked as every account
     (compare-reads.sql, label before);
  4. applies each newer migration in order, one transaction each, as
     `npx supabase db push` applies them, with the mirror's check after each;
  5. after: part A again (every line compared), part B (every line ok), the
     mirror's check, the reads again (their differences listed);
  6. resets the local copy and deletes the load, so no real data is left
     (--keep leaves both, for looking into a failure).

	python3 -I tools/competitions-move/rehearse.py private-data/backup-2026-12-03-stage3/data.sql 20261203160712

The second argument is production's last migration when the backup was
taken (`npx supabase migration list`, its last remote version). Everything
the run prints is also written to private-data/rehearsal/ (git ignores it):
part A before and after, part B, the reads' differences.
"""
import pathlib, subprocess, sys

root = pathlib.Path(__file__).resolve().parents[2]
tools = root / 'tools' / 'competitions-move'
container = 'supabase_db_theDiveClub'
args = [a for a in sys.argv[1:] if not a.startswith('--')]
keep = '--keep' in sys.argv
if len(args) != 2:
	sys.exit(__doc__)
data, prod_version = pathlib.Path(args[0]), args[1]
out = root / 'private-data' / 'rehearsal'
out.mkdir(parents=True, exist_ok=True)
load = root / 'private-data' / 'rehearsal-load.sql'


def say(*parts):
	line = ' '.join(str(p) for p in parts)
	print(line, flush=True)
	with open(out / 'log.txt', 'a', encoding='utf-8') as f:
		f.write(line + '\n')


def run(cmd, stdin=None, check=True):
	r = subprocess.run(cmd, cwd=root, input=stdin, capture_output=True, text=True, encoding='utf-8')
	if check and r.returncode != 0:
		say('TDC (Error):', ' '.join(cmd[:6]), '…\n', (r.stdout + r.stderr)[-3000:])
		sys.exit(1)
	return r


def psql(sql_text, user='postgres', label=None, single=False):
	cmd = ['docker', 'exec', '-i', container, 'psql', '-U', user, '-d', 'postgres', '-X', '-q', '-At',
		'-v', 'ON_ERROR_STOP=1']
	if label:
		cmd += ['-v', 'label=' + label]
	if single:
		cmd += ['-1']
	return run(cmd, stdin=sql_text)


def text(name):
	return (tools / name).read_text(encoding='utf-8')


def part(which):
	"""checks.sql's part A lines, or its part B lines."""
	lines = psql(text('checks.sql')).stdout.splitlines()
	if which == 'A':
		return [l for l in lines if l.startswith('A ')]
	return [l for l in lines if l.startswith('ok') or l.startswith('FAIL')]


(out / 'log.txt').write_text('', encoding='utf-8')
say('Rehearsal of the push after', prod_version, 'on', data)

# 1, 2: the load, and the local copy as production stands.
r = run([sys.executable, '-I', str(tools / 'load-backup.py'), str(data), str(load)])
say('Load built:', r.stdout.strip())
run(['npx', 'supabase', 'db', 'reset', '--version', prod_version])
say('Local copy rebuilt up to', prod_version)
psql(load.read_text(encoding='utf-8'), user='supabase_admin')
say('Backup loaded')

pending = sorted(f for f in (root / 'supabase' / 'migrations').glob('*.sql') if f.name[:14] > prod_version)
say(len(pending), 'migrations to push:', ', '.join(f.name[:14] for f in pending))

# 3: before.
a_before = part('A')
(out / 'part-a-before.txt').write_text('\n'.join(a_before) + '\n', encoding='utf-8')
psql(text('mirror-check.sql'))
say('Before: part A', len(a_before), "tables; the mirror's check passes")
psql(text('compare-reads.sql'), label='before')
say('Before: every read asked')

# 4: each migration, as db push applies it.
for f in pending:
	psql(f.read_text(encoding='utf-8'), single=True)
	psql(text('mirror-check.sql'))
	say('Pushed', f.name, "- the mirror's check passes")

# 5: after.
a_after = part('A')
(out / 'part-a-after.txt').write_text('\n'.join(a_after) + '\n', encoding='utf-8')
changed = [b.split(' | ')[0] for b, a in zip(a_before, a_after) if b != a]
if len(a_before) != len(a_after):
	changed.append('(a different number of tables)')
say('After: part A', len(a_after), 'tables,', len(changed), 'changed', ('- ' + ', '.join(changed)) if changed else '')
b = part('B')
(out / 'part-b.txt').write_text('\n'.join(b) + '\n', encoding='utf-8')
fails = [l for l in b if l.startswith('FAIL')]
say('After: part B', len(b) - len(fails), 'of', len(b), 'ok', ('- ' + '; '.join(fails)) if fails else '')
reads = psql(text('compare-reads.sql'), label='after').stdout
(out / 'reads-after.txt').write_text(reads, encoding='utf-8')
summary = [l for l in reads.splitlines() if l.endswith(' differences')]
say('After: the reads,', summary[0] if summary else '(no count)', '- the first 50 in private-data/rehearsal/reads-after.txt')

# 6: clean up.
if keep:
	say('Kept: the local copy holds the backup, and', load, 'is still there. Reset and delete it when done.')
else:
	load.unlink()
	run(['npx', 'supabase', 'db', 'reset'])
	say('Cleaned up: the local copy reset, the load deleted')
say('Done.' if not changed and not fails else 'Done, with the differences above to read.')
