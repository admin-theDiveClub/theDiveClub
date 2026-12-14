// What a demo does, proved on the copy it runs on (src/resources/demo/site.txt), in
// the engine it runs in (PGlite), started as scripts/demo-db.js starts it:
//
//   the same ids and the same draw when the acts are run again, as every page does
//   a refusal is the real one; a page's own read of a table; what is off
//   a match, a team match, a tournament and a league at each of the four states
//
//   node --test tools/demo-db/test.mjs      part of npm run demo, after the copy is made
//
// The database's own tests (supabase/tests) cannot see any of this: it is not there.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SITE = readFileSync(join(ROOT, 'src', 'resources', 'demo', 'site.txt'), 'utf8');
// The site's own default rules (defined once, in match-settings.js)
const DEFAULTS = new Function(readFileSync(join(ROOT, 'src', 'scripts', 'match-settings.js'), 'utf8') + '\nreturn TDCMatchDef;')().DEFAULT_RULES;
const rules = (over = {}) => Object.assign({}, DEFAULTS, over);
const ME = { id: '11111111-1111-4111-8111-111111111111', user_id: '22222222-2222-4222-8222-222222222222', display_name: 'Dee', first_name: 'Dee', last_name: 'Dm' };

// An engine with me signed in to it, and what was done in it so far
async function open(acts = []) {
	const db = await PGlite.create();
	await db.exec(SITE);
	await db.query('select public.tdc_demo_add($1)', [JSON.stringify(ME)]);
	await db.query('select public.tdc_demo_venues($1, $2)', ['[]', ME.user_id]);
	await db.query("select set_config('request.jwt.claims', $1, false), set_config('role', 'authenticated', false)", [JSON.stringify({ sub: ME.user_id, role: 'authenticated' })]);
	const run = async (what) => (await db.query('select public.tdc_demo_ask($1) as answer', [JSON.stringify(what)])).rows[0].answer;
	for (const a of acts) assert.equal((await run(a)).error, undefined, a.fn + ', run again');
	const done = [...acts];
	let n = done.length;
	// As scripts/demo.js: an act that went through joins the list
	const ask = async (fn, args = {}) => {
		const act = { n: n += 1, fn, args }, got = await run(act);
		if (got.wrote) done.push(act);
		return got;
	};
	return {
		done, ask, close: () => db.close(),
		read: (spec) => run({ n: n += 1, read: spec }),
		// What must go through
		async data(fn, args) { const got = await ask(fn, args); assert.equal(got.error, undefined, fn + ': ' + JSON.stringify(got.error)); return got.data; }
	};
}

test('what is done in a demo', async () => {
	const d = await open();
	const t = await d.data('tdc_create_tournament', { p_name: 'Demo Night', p_rules: rules() });
	assert.match(t, /^de3[0-9a-f]{5}-[0-9a-f]{4}-[0-9a-f]{4}-8000-/, 'a thing made in a demo has the demo\'s own id');
	assert.equal((await d.data('tdc_competition_view', { p_competition_id: t })).competition.name, 'Demo Night', 'it is read back');
	assert.equal((await d.data('tdc_add_walk_in_entrants', { p_tournament_id: t, p_names: ['Ann D', 'Ben D', 'Cat D', 'Dan D'], p_status: 'confirmed' })).length, 4, 'a table of answers, a list of words for arguments');
	await d.data('tdc_generate_draw', { p_tournament_id: t, p_confirmed_only: true });
	await d.data('tdc_shuffle_draw', { p_tournament_id: t });
	const draw = await d.data('tdc_tournament_draw', { p_tournament_id: t });
	assert.equal(draw.length, 3, 'four players, three matches');

	// The next page: a new engine, the same acts
	const next = await open(d.done);
	assert.deepEqual(await next.data('tdc_tournament_draw', { p_tournament_id: t }), draw, 'the same draw on the next page, ids and all');
	await next.close();

	await d.data('tdc_update_tournament', { p_tournament_id: t, p_status: 'in_progress' });
	const m = await d.data('tdc_create_fixture_match', { p_fixture_id: draw.filter((f) => f.round === 1).sort((a, b) => a.position - b.position)[0].fixture_id });
	await d.data('tdc_set_match_override', { p_match_id: m, p_home_score: 5, p_away_score: 2, p_reason: 'Demo', p_mode: 'final' });
	await d.data('tdc_resolve_draw', { p_tournament_id: t });
	assert.ok((await d.data('tdc_tournament_draw', { p_tournament_id: t })).some((f) => f.round === 2 && (f.home_name || f.away_name)), 'a match scored, and its winner through');

	// A refusal
	const acts = d.done.length;
	assert.equal((await d.ask('tdc_set_entrant', { p_entrant_id: t, p_status: 'confirmed' })).error.code, 'P0001', 'a refusal is said as it is');
	assert.equal((await d.ask('tdc_nothing')).error.code, '42883', 'and what does not exist does not');
	assert.equal(d.done.length, acts, 'neither joins the acts');

	// A page's own read
	assert.deepEqual((await d.read({ table: 'tbl_tournament_fixtures', cols: ['round'], with: [{ table: 'tbl_tournaments', by: 'tournament_id', cols: ['name'] }], where: [{ col: 'match_id', eq: m }] })).data,
		[{ round: 1, tbl_tournaments: { name: 'Demo Night' } }], 'a row with its linked row inside');
	assert.equal((await d.read({ table: 'tbl_tournaments', cols: ['name'], with: [{ table: 'tbl_tournament_fixtures', of: 'tournament_id', cols: ['round'] }], where: [{ col: 'id', eq: t }] })).data[0].tbl_tournament_fixtures.length, 3, 'and the rows that point at one, as a list');
	assert.match((await d.read({ table: 'tbl_payment_accounts; drop' })).error.message, /is not a table of the site\.$/, 'a table by its name alone');
	assert.equal((await d.read({ table: 'tbl_players', cols: ['display_name'], where: [{ col: 'id', in: [ME.id] }] })).data[0].display_name, 'Dee', 'and one of several');

	// Off, and no limit
	assert.equal((await d.ask('tdc_redeem_code', { p_code: 'X', p_venue_id: null })).error.message, 'That is off in a demo: nothing here is real.', 'a code cannot be tried in a demo');
	for (const name of ['Two', 'Three', 'Four']) await d.data('tdc_create_tournament', { p_name: name, p_rules: rules() });
	await d.close();
});

test('each thing at each of its four states', async () => {
	const d = await open();
	const make = (what, state, over, home) => d.data('tdc_demo_make', { p_what: what, p_state: state, p_rules: rules(over), p_home: home || [] });
	const frames = async (...a) => {
		const { data } = await d.read({ table: 'tbl_frames', cols: ['winner_side'], where: [{ col: 'match_id', eq: await make(...a) }] });
		const won = (side) => data.filter((f) => f.winner_side === side).length;
		return won('home') + ' ' + won('away') + ' of ' + data.length;
	};
	const five = { win_condition_target: 5 };
	assert.equal(await frames('singles', 'blank', five, [ME.id]), '0 0 of 0', 'a match, blank');
	assert.equal(await frames('singles', 'running', five, [ME.id]), '3 2 of 5', 'running: part of it played');
	assert.equal(await frames('doubles', 'completed', five), '5 3 of 8', 'completed: every frame of it, doubles, with nobody chosen');
	assert.equal(await frames('scotch_doubles', 'completed', five), '5 3 of 8', 'scotch doubles the same');
	assert.equal(await frames('team', 'blank', {}, [ME.id]), '0 0 of 0', 'a team match with one player');
	assert.equal(await frames('team', 'players', {}, [ME.id]), '0 0 of 9', 'its players in: three a side');
	assert.equal(await frames('team', 'running', {}, [ME.id]), '2 1 of 9', 'part played');
	assert.equal(await frames('team', 'completed', {}, [ME.id]), '6 3 of 9', 'all played');

	const entrants = async (state) => d.data('tdc_tournament_entrants', { p_tournament_id: await make('tournament', state) });
	const count = (list, status) => list.filter((e) => e.status === status).length;
	assert.deepEqual(await entrants('blank'), [], 'a tournament, blank');
	const waiting = await entrants('players');
	assert.deepEqual([count(waiting, 'confirmed'), count(waiting, 'interested')], [6, 5], 'at its players: some confirmed, some not');
	for (const [state, rounds, made, status] of [['running', [1], 3, 'in_progress'], ['completed', [1, 2, 3], 7, 'complete']]) {
		const t = await make('tournament', state), draw = await d.data('tdc_tournament_draw', { p_tournament_id: t });
		assert.equal(draw.length, 7, state + ': its draw');
		assert.equal(draw.filter((f) => rounds.includes(f.round) && f.match_id).length, made, state + ': three of its first four matches made, or all of them');
		assert.equal((await d.data('tdc_tournament_status', { p_tournament_id: t }))[0].status, status, state + ': and it says so');
	}

	const one = { team_size: 1 };
	assert.ok((await d.data('tdc_competition_view', { p_competition_id: await make('league', 'blank', one) })).competition.name, 'a league');
	assert.equal((await d.data('tdc_league_season_entrants', { p_league_season_id: await make('league', 'players', one) })).length, 9, 'at its players');
	for (const [state, made] of [['running', 8], ['completed', 15]]) {
		const list = await d.data('tdc_league_fixtures', { p_league_season_id: await make('league', state, one) });
		assert.deepEqual([list.filter((f) => f.match_id).length, list.length], [made, 15], state + ': its matches made');
	}
	await d.close();
});
