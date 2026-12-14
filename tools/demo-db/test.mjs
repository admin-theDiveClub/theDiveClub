// What a demo does, proved on the copy it runs on (src/resources/demo/site.txt), in
// the engine it runs in (PGlite), started as scripts/demo-db.js starts it:
//
//   the same ids and the same draw when the acts are run again, as every page does
//   a refusal is the real one; a page's own read of a table; what is off
//   a match, a team match, a tournament and a league at each of the four states
//   a tournament from a link an AI wrote (scripts/ai-link.js), and what is wrong with one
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
// What reads an AI's link, as /ai has it
const AI = new Function(readFileSync(join(ROOT, 'src', 'scripts', 'ai-link.js'), 'utf8') + '\nreturn TDCAiLink;')();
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

// Its draw as words, a line a round: "Ann 4-1 Ben", "Cy v Di", "Eve bye"
const drawn = async (d, t) => {
	const rounds = {};
	for (const f of (await d.data('tdc_tournament_draw', { p_tournament_id: t })).sort((a, b) => a.position - b.position)) {
		const key = f.bracket === 'main' ? f.round : f.bracket, won = f.advance_reason && f.advance_reason !== 'bye' ? ' (' + f.advance_reason + ')' : '';
		(rounds[key] = rounds[key] || []).push(f.advance_reason === 'bye' ? (f.home_name || f.away_name) + ' bye'
			: (f.home_name || '…') + ' ' + (f.home_frames || f.away_frames ? f.home_frames + '-' + f.away_frames : 'v') + ' ' + (f.away_name || '…') + won);
	}
	return rounds;
};
test('a tournament from a link an AI wrote', async () => {
	const d = await open();
	const make = async (hash, over = {}) => { const e = AI.read(hash); return d.data('tdc_demo_import', { p_event: e, p_rules: rules(Object.assign(e.race ? { win_condition_target: e.race } : {}, over)) }); };

	// The two on /ai itself, as an AI is shown them
	const page = readFileSync(join(ROOT, 'src', 'ai', 'index.html'), 'utf8');
	const [played, part] = [...page.matchAll(/<pre>https:\/\/thediveclub\.org\/ai(#event.*?)<\/pre>/g)].map((m) => m[1]);
	let t = await make(played);
	assert.deepEqual(await drawn(d, t), { 1: ['Ann Botha bye', 'Di 4-1 Eve', 'Ben bye', 'Cy bye'], 2: ['Ann Botha 2-4 Di', 'Ben 3-4 Cy'], 3: ['Di 4-0 Cy'] }, 'every match played');
	assert.equal((await d.data('tdc_tournament_status', { p_tournament_id: t }))[0].status, 'complete', 'and it says so');
	t = await make(part);
	assert.deepEqual((await drawn(d, t))[3], ['Di v …'], 'the final waits for the match not played');
	assert.equal((await d.data('tdc_tournament_status', { p_tournament_id: t }))[0].status, 'in_progress', 'and it is running');
	assert.equal((await d.data('tdc_competition_view', { p_competition_id: t })).competition.name, 'Friday Knockout');

	// Not seeded, so drawn as the sheet has it: a play-off for third, two people of one
	// name, a walkover, a score nobody could read, and somebody who came in at the final
	t = await make('#event&name=Cup&format=single&race=3&date=2026-01-31&players=1.Ann,2.Ben,3.Ann,4.D.+%22Dee%22+O%27Dea%2C+Jr,5.Eve,6.Flo,7.Gus,8.Hal&M1=1-2:3-1&M2=3-4:W-L&M3=5-6:?-3&M4=7-8:0-3&M5=1-3:2-3&M6=6-8:3-0&M7=1-8:1-0&M8=3-6');
	assert.deepEqual(await drawn(d, t), { 1: ['Ann 3-1 Ben', 'Ann v D. "Dee" O\'Dea, Jr (walkover)', 'Eve v Flo (decision)', 'Gus 0-3 Hal'], 2: ['Ann 2-3 Ann', 'Flo 3-0 Hal'], 3: ['Ann v Flo'], third_place: ['Ann 1-0 Hal'] }, 'as the sheet has it');
	t = await make('#event&format=single&players=1.Ann,2.Ben,3.Cy,4.Di,5.Eve&M1=1-2:3-1&M2=1-3:3-1&M3=1-4:3-1&M4=5-1');
	assert.deepEqual(await drawn(d, t).then((r) => [r[1].filter((x) => x === 'Eve bye').length, r[4]]), [1, ['Eve v Ann']], 'a player straight into the final');
	assert.equal((await d.data('tdc_tournament_draw', { p_tournament_id: t })).length, 10, 'a bye for each round before it');

	// 41 players, as a Challonge bracket numbers its matches and as an AI may: one draw
	const names = Array.from({ length: 41 }, (_, i) => (i + 1) + '.P' + (i + 1)).join(',');
	const same = [['32-33:4-0', 1, 1], ['25-40:4-1', 2, 2], ['24-41:4-1', 3, 3], ['29-36:4-0', 4, 4], ['28-37:4-2', 5, 5], ['31-34:4-2', 6, 6], ['26-39:1-4', 7, 7], ['30-35:4-2', 8, 8], ['27-38:3-4', 9, 9], ['1-32:2-4', 17, 10], ['16-17:4-0', 10, 11], ['8-25:4-2', 18, 12],
		['9-24:4-1', 19, 13], ['4-29:0-1', 20, 14], ['13-20:3-4', 11, 15], ['5-28:3-4', 21, 16], ['12-21:4-1', 12, 17], ['2-31:3-4', 22, 18], ['15-18:4-1', 13, 19], ['7-39:3-4', 23, 20], ['10-23:4-3', 14, 21], ['3-30:4-1', 24, 22], ['14-19:0-1', 15, 23], ['6-38:4-3', 25, 24], ['11-22:4-3', 16, 25],
		...['32-16:2-4', '8-9:0-4', '29-20:4-2', '28-12:4-3', '31-15:0-4', '39-10:1-4', '3-19:4-3', '6-11:4-1', '16-9:4-2', '29-28', '15-10:0-4', '3-6', '16-W35', '10-W37', 'W38-W39'].map((m, i) => [m, 26 + i, 26 + i])];
	const draws = [];
	const label = (by, m) => String(by(m)), numbered = (m, by) => m[0].replace(/W(\d+)/g, (x, n) => 'W' + label(by, same.find((s) => s[1] === Number(n))));
	const big = (list, by) => '#event&name=Big&format=single&race=4&players=' + names + list.map((m) => '&M' + label(by, m) + '=' + numbered(m, by)).join('');
	const late = [...same.slice(0, 34), same[35], same[37], same[38], same[34], same[36], same[39]];
	for (const [list, by] of [[same, (m) => m[1]], [same, (m) => m[2]], [same, (m) => 900 - 7 * m[1]], [late, (m) => m[1]]]) draws.push(await drawn(d, await make(big(list, by))));
	assert.deepEqual(draws[1], draws[0], 'the same draw, however its matches are numbered');
	assert.deepEqual(draws[2], draws[0], 'nor if the numbers run backwards');
	assert.deepEqual(draws[3], draws[0], 'nor if a match waits for one written after it');
	assert.deepEqual([Object.values(draws[0]).map((r) => r.length), draws[0][4], draws[0][5], draws[0][6]],
		[[32, 16, 8, 4, 2, 1], ['P16 4-2 P9', 'P29 v P28', 'P15 0-4 P10', 'P3 v P6'], ['P16 v …', 'P10 v …'], ['… v …']], 'its rounds');
	assert.equal(draws[0][2][4], 'P4 0-1 P29', 'an odd score as it was printed');
	await d.close();
});

test('a link that does not add up says what is wrong', () => {
	const of = (rest) => '#event&format=single&players=1.Ann,2.Ben,3.Cy,4.Di' + rest;
	for (const [hash, words] of [
		[of('&M1=1-2:3-1&M2=3-4:3-0&M3=2-3'), 'Ben is in Ben v Cy after losing Ann v Ben.'],
		[of('&M1=1-2:3-1&M2=3-4:3-0'), /^Only the final has no match after it, but these have none: Ann v Ben and Cy v Di\./],
		[of('&M1=1-2:3-1&M2=1-3'), 'Di is in the list of players but in no match.'],
		[of('&M1=1-2:3-3'), 'Ann v Ben is 3–3, so nobody won it.'],
		[of('&M1=1-9:3-1'), 'Match 1 has player 9, who is not in the list of players.'],
		[of('&M1=1-2&M2=3-W1&M3=4-W1'), 'Whoever won Ann v Ben is in two matches after it: Cy v the winner of Ann v Ben, and Di v the winner of Ann v Ben.'],
		[of('&M1=1-2:3-1&M1=3-4'), 'Match 1 is in the link twice.'],
		[of('&M1=1-W2&M2=2-W1'), 'Matches 1 and 2 wait for each other.'],
		[of('&M1=1-2:3'), 'Match 1’s score can’t be read: “3”.'],
		[of('&M1=1-?'), 'Match 1 can’t be read: “1-?”.'],
		['#event&format=double&players=1.Ann,2.Ben', 'A double elimination can’t be opened from a link yet.'],
		['#match&home=Ann&away=Cy', /^A link to a single match can’t be opened yet/],
		['#hello', /^The link does not start with/]
	]) assert.throws(() => AI.read(hash), (e) => e.link && (words.test ? words.test(e.message) : words === e.message) || assert.fail(hash + ' says: ' + e.message));
	// As an app may pass it on: escaped whole, or with what followed it in the message
	const good = of('&M1=1-2:3-1&M2=3-4:3-0&M3=1-3');
	assert.deepEqual(AI.read('#' + encodeURIComponent(good.slice(1))), AI.read(good));
	assert.deepEqual(AI.read(good + ')**'), AI.read(good));
	assert.equal(AI.read(good).race, 3, 'no race given: the most anybody won');
});
