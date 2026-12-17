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
const MATCH_DEF = new Function(readFileSync(join(ROOT, 'src', 'scripts', 'match-settings.js'), 'utf8') + '\nreturn TDCMatchDef;')();
const DEFAULTS = MATCH_DEF.DEFAULT_RULES;
// What reads an AI's link, as /ai has it: after match-settings.js, whose disciplines it reads
const AI = new Function('TDCMatchDef', readFileSync(join(ROOT, 'src', 'scripts', 'ai-link.js'), 'utf8') + '\nreturn TDCAiLink;')(MATCH_DEF);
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
	const make = async (hash) => { const e = AI.read(hash); return d.data('tdc_demo_import', { p_event: e, p_rules: rules(e.race ? { win_condition_target: e.race } : {}) }); };
	const moved = async (t) => (((await d.data('tdc_cascade_draw', { p_tournament_id: t, p_apply: false })) || {}).changes || []).map((c) => c.round + '.' + c.position + ' ' + c.was + ' → ' + c.now);

	// The one on /ai, as an AI is shown it, and the scoresheet over it says the same
	const page = readFileSync(join(ROOT, 'src', 'ai', 'index.html'), 'utf8'), pre = (id) => new RegExp('<pre id="' + id + '">([^<]*)</pre>').exec(page)[1].replace(/&amp;/g, '&');
	const sheet = pre('ai-sheet').split('\n\n').slice(1).map((r) => r.split('\n').slice(1).join(','));
	assert.deepEqual([...new URLSearchParams(pre('ai-link').split('#')[1])].filter(([k]) => /^round/.test(k)).map(([, v]) => v), sheet, 'the link is the scoresheet on one line');
	assert.equal(pre('ai-reply').split(pre('ai-link')).length, 3, 'the reply shown holds that link twice, whole');
	let t = await make(pre('ai-link').split('/ai')[1]);
	assert.deepEqual(await drawn(d, t), { 1: ['Ann Botha bye', 'Di 4-1 Eve', 'Ben bye', 'Cy bye'], 2: ['Ann Botha 2-4 Di', 'Ben v Cy'], 3: ['Di v …'] }, 'the final waits for the match not played');
	assert.equal((await d.data('tdc_tournament_status', { p_tournament_id: t }))[0].status, 'in_progress', 'and it is running');
	assert.equal((await d.data('tdc_competition_view', { p_competition_id: t })).competition.name, 'Friday Knockout');
	t = await make('#event&format=single&round1=Di 4-1 Eve&round2=Ann 2-4 Di,Ben 3-4 Cy&round3=Di 4-0 Cy');
	assert.equal((await d.data('tdc_tournament_status', { p_tournament_id: t }))[0].status, 'complete', 'every match played, it is finished');

	// A play-off for third, a walkover, a score nobody could read, an apostrophe, a hyphen
	t = await make('#event&format=single&race=3&date=2026-01-31&round1=Ann 3-1 Ben,Laura-Lee W-L D. "Dee" O\'Dea Jr,Eve ?-3 Flo,Gus 0–3 Hal&round2=Ann 2-3 Laura-Lee,Flo 3-0 Hal&round3=Laura-Lee v Flo&third=Ann 1-0 Hal&name=Cup');
	assert.deepEqual(await drawn(d, t), { 1: ['Ann 3-1 Ben', 'Laura-Lee v D. "Dee" O\'Dea Jr (walkover)', 'Eve v Flo (decision)', 'Gus 0-3 Hal'], 2: ['Ann 2-3 Laura-Lee', 'Flo 3-0 Hal'], 3: ['Laura-Lee v Flo'], third_place: ['Ann 1-0 Hal'] }, 'as the sheet has it');
	t = await make('#event&format=single&round1=Ann 3-1 Ben&round2=Ann 3-1 Cy&round3=Ann 3-1 Di&round4=Eve - Ann');
	assert.deepEqual(await drawn(d, t).then((r) => [r[4], r[3], r[2].includes('Di v ? (decision)')]), [['Eve v Ann'], ['Eve v ? (decision)', 'Ann 3-1 Di'], true], 'somebody into a later round from no match: the one left out is there, against "?"');
	t = await make('#event&format=single&round1=Ann 3-1 Ben,Cy 3-0 Di,Eve - Flo,Gus - Hal');
	assert.deepEqual(await drawn(d, t).then((r) => [r[2], r[3]]), [['Ann v Cy', '… v …'], ['… v …']], 'the rounds not printed yet');

	// 41 players, as a Challonge bracket prints them: nine matches, then 23 who had a bye
	const n = (m) => m.split(' ').map((w) => (/^\d+$/.test(w) ? 'P' + w : w)).join(' ');
	const big = [['32 4-0 33', '25 4-1 40', '24 4-1 41', '29 4-0 36', '28 4-2 37', '31 4-2 34', '26 1-4 39', '30 4-2 35', '27 3-4 38'],
		['1 2-4 32', '16 4-0 17', '8 4-2 25', '9 4-1 24', '4 0-1 29', '13 3-4 20', '5 3-4 28', '12 4-1 21', '2 3-4 31', '15 4-1 18', '7 3-4 39', '10 4-3 23', '3 4-1 30', '14 0-1 19', '6 4-3 38', '11 4-3 22'],
		['32 2-4 16', '8 0-4 9', '29 4-2 20', '28 4-3 12', '31 0-4 15', '39 1-4 10', '3 4-3 19', '6 4-1 11'],
		['16 4-2 9', '29 - 28', '15 0-4 10', '3 - 6'], ['16 - ?', '10 - ?'], ['? - ?']].map((r) => r.map(n));
	const link = (rounds) => '#event&format=single&race=4&' + rounds.map((r, i) => 'round' + (i + 1) + '=' + r.join(',').replace(/ /g, '+')).join('&') + '&name=Big';
	t = await make(link(big));
	const draw = await drawn(d, t);
	assert.deepEqual([Object.values(draw).map((r) => r.length), draw[4], draw[5], draw[6]],
		[[32, 16, 8, 4, 2, 1], ['P16 4-2 P9', 'P29 v P28', 'P15 0-4 P10', 'P3 v P6'], ['P16 v …', 'P10 v …'], ['… v …']], 'its rounds');
	assert.deepEqual(draw[2], big[1], 'the second round as it is printed, an odd score too');
	assert.deepEqual(await moved(t), [], 'nothing differs from its results');

	// What does not agree with itself opens all the same, and the draw says where: the last
	// match of round 2 copied twice, then a score the wrong way round
	const twice = big.map((r) => [...r]); twice[1][15] = twice[1][14];
	t = await make(link(twice));
	assert.equal((await drawn(d, t))[3][7], 'P6 4-1 P11', 'the next round as it is printed');
	assert.equal((await moved(t))[0], '3.8 P11 → P6');
	// A match left out, the ones not played yet printed again in the next round, and the
	// final filled in before its semi-finals (a link UV was given, 14 Dec)
	const slips = big.map((r) => [...r]); slips[1].splice(5, 1); slips[4] = ['P16 - ?', 'P29 - P28', 'P10 - ?', 'P3 - P6']; slips[5] = ['P16 - P10'];
	t = await make(link(slips));
	const slipped = await drawn(d, t);
	assert.deepEqual([slipped[2][5], slipped[2][6], slipped[4], slipped[5], slipped[6]], ['P20 v ? (decision)', 'P5 3-4 P28', draw[4], draw[5], ['P16 v P10']], 'it opens, and the match left out is seen');
	const turned = big.map((r) => [...r]); turned[2][0] = 'P32 4-2 P16';
	t = await make(link(turned));
	assert.equal((await drawn(d, t))[4][0], 'P16 4-2 P9');
	assert.ok((await moved(t)).includes('4.1 P16 → P32'));
	await d.close();
});

test('a link that can’t be read says what is wrong', () => {
	const of = (rest) => '#event&format=single' + rest;
	for (const [hash, words] of [
		[of(''), 'The link has no matches in it.'],
		['#event&format=double&round1=Ann - Ben', 'A double elimination can’t be opened from a link yet.'],
		['#event&format=Double elimination&round1=Ann - Ben', 'A double elimination can’t be opened from a link yet.'],
		['#match&home=Ann&away=Cy', /^A link to a single match can’t be opened yet/],
		['#hello', /^The link does not start with/]
	]) assert.throws(() => AI.read(hash), (e) => e.link && (words.test ? words.test(e.message) : words === e.message) || assert.fail(hash + ' says: ' + e.message));
	// What is odd or left out opens all the same, each match as far as it can be read
	const first = (rest) => { const e = AI.read(of(rest)), who = Object.fromEntries(e.players.map((p) => [p.no, p.name])); return e.places.filter((p) => p.round === 1).map((p) => [p.home, p.away].map((s) => (s ? who[s.player] || '…' : 'bye')).join(' ')); };
	assert.deepEqual(first('&round1=Ann 3-1 Ben&round1=Cy - Di'), ['Ann Ben', 'Cy Di'], 'a round in two parts');
	assert.deepEqual(first('&round1=Ann and Ben,Cy - Di'), ['Ann and Ben ?', 'Cy Di'], 'a match that can’t be read keeps its words');
	assert.deepEqual(first('&round1=Ann - ann'), ['Ann ?'], 'one name on both sides');
	assert.deepEqual(first('&round1=Ann 3-1 Ben,Cy - Di,Eve - Flo&round2=Ann - ?').slice(0, 3), ['Ann Ben', 'Cy Di', 'Eve Flo'], 'too few places in the next round: they are added');
	assert.deepEqual(first('&round1=Ann - Ben,Cy - Di&round2=&round3=').length, 2, 'a round with nothing in it');
	const odd = AI.read('#event&game=snooker&race=four&date=2026-02-31&round1=Ann - Ben');
	assert.deepEqual([odd.game, odd.race, odd.date], [null, null, null], 'a game, a race and a date that are not: left for the event’s page');
	// As an app may pass it on: escaped whole, its spaces as %20, with what followed it in
	// the message, or a "?" at its end taken for the sentence's
	const good = of('&round1=Ann+3-1+Ben,Cy+3-0+Di&round2=Ann+-+?');
	assert.deepEqual(AI.read('#' + encodeURIComponent(good.slice(1))), AI.read(good));
	assert.deepEqual(AI.read(good.replace(/\+/g, '%20').replace(/,/g, '%2C')), AI.read(good));
	assert.deepEqual(AI.read(good + ')**'), AI.read(good));
	assert.deepEqual(AI.read(good.slice(0, -1)), AI.read(good));
	assert.equal(AI.read(good).race, 3, 'no race given: the most anybody won');
	assert.deepEqual([AI.read(good).game, AI.read(good + '&game=8-Ball').game, AI.read(good + '&game=Blackball').game], [null, '8ball', 'blackball']);
});
