// The tournament page with each format's real draw (docs/systems/competition.md,
// "The draw"): double elimination, round robin, and groups then a knockout,
// each made in the database as the director (tdc_create_tournament, the seed's
// players entered, tdc_generate_draw), then opened: every fixture laid out in
// a box (none left out as a shape the page cannot lay out), the Rounds view
// too, the first round started and its matches published, and what the
// database did with them shown (the losers' side filling, the table counting,
// the knockout made from the groups). On the local copy, director only, one
// width: it writes.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(400); };
const until = async (fn, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const card = () => $('dialog.mg-card[open]');
const said = () => (card() ? card().querySelector('.status').textContent : '');
const close = async () => { if (card()) card().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(500); };
const must = async (p, what) => { const { data, error } = await p; if (error) throw new Error(what + ': ' + error.message); return data; };
const seedIds = () => JSON.parse(sessionStorage.getItem('pc.players'));
const button = (words, within) => [...(within || document).querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(words) && b.getClientRects().length);
// A tournament of format made in the database with n of the seed's players confirmed, and its draw
const make = async (format, n, options) => {
	const id = await must(supabaseClient.rpc('tdc_create_tournament', { p_name: 'Check ' + format + ' ' + Date.now().toString(36), p_rules: TDCMatchDef.DEFAULT_RULES,
		p_format: format, p_venue_id: null, p_starts_at: null, p_max_entrants: null, p_entry_fee_credits: 0, p_entry_mode: 'td_only', p_paid_confirms: true,
		p_progression: 'automatic', p_create_matches: 'manual', p_third_place: false, p_is_listed: false }), 'create');
	if (options) await must(supabaseClient.rpc('tdc_set_format_options', { p_tournament_id: id, p_options: options }), 'options');
	for (const pid of seedIds().slice(0, n)) await must(supabaseClient.rpc('tdc_add_entrant', { p_tournament_id: id, p_player_id: pid, p_status: 'confirmed' }), 'enter');
	const st = await must(supabaseClient.rpc('tdc_draw_state', { p_tournament_id: id }), 'state');
	const fx = await must(supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: id }), 'draw');
	if (!fx.length) await must(supabaseClient.rpc('tdc_generate_draw', { p_tournament_id: id, p_confirmed_only: true, p_replace: false }), 'generate');
	return id;
};
// Every fixture the database has, shown in a box (a bye's two places too)
const allShown = async (id) => {
	const fx = await must(supabaseClient.rpc('tdc_tournament_draw', { p_tournament_id: id }), 'draw');
	const boxes = $$('#mg-matches .mg-match.has-sides, #mg-matches .mg-cross-cell').length;
	const errs = $('#mg-status').textContent;
	if (/cannot lay out/.test(errs)) return errs;
	return boxes ? null : 'no matches drawn for ' + fx.length + ' fixtures';
};
// Every started match published at a score of its rule's winning number to 0, through the page's match cards
const publishAll = async (pick) => {
	for (let round = 0; round < 40; round++) {
		const box = [...$$('#mg-matches .mg-match.has-sides, #mg-matches .mg-cross-cell')].find((b) => (pick ? pick(b) : true) && b.querySelector ? (b.classList.contains('mg-cross-cell') ? b.classList.contains('is-draft') && b.textContent === '0' : b.querySelector('.mg-side-score.is-draft')) : false);
		if (!box) return null;
		box.click();
		if (!(await until(() => card() && $('#mg-mc-home')))) return 'no score boxes on ' + (card() ? card().querySelector('h2').textContent : 'the card');
		const set = (sel, v) => { const el = $(sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
		set('#mg-mc-home', '5'); set('#mg-mc-away', '1');
		await sleep(1000); await quiet();
		const pub = await until(() => { const b = button('Publish', card()); return b && !b.disabled ? b : null; }); if (!pub) return 'no Publish: ' + said();
		pub.click(); await quiet();
		// The final's publish finishes the tournament, which locks every card (10 Dec): no Publish left on it
		const finished = () => /Finished/.test(($('.mg-sport.is-banner .mg-status') || {}).textContent || '');
		if (!(await until(() => card() && card().querySelector('.mg-sq-box.is-in') && (button('Publish', card()) ? button('Publish', card()).disabled : finished())))) return 'not published: ' + said();
		await close();
	}
	return null;
};
const startRound = async () => {
	$('#mg-matches').click();
	if (!(await until(card))) return 'Run the draw did not open';
	const b = button('Start ', card()); if (!b) { const t = card().textContent; await close(); return 'no Start button: ' + t; }
	b.click(); await quiet(); await until(() => !card()); await quiet();
	return null;
};
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const open = (key) => step('open it', `location.assign('/competition/?c=' + sessionStorage.getItem('${key}') + '&db=local'); return null;`, { wait: 2500 });
const ready = (key) => step('its draw drawn', `
	if (!(await until(() => location.search.includes(sessionStorage.getItem('${key}')) && $('#mg-matches .mg-match, #mg-matches .mg-cross-cell')))) return 'the draw never came';
	await quiet();
	return await allShown(sessionStorage.getItem('${key}'));`, { shot: 'full' });
const roundsView = step('the Rounds view', `
	const stop = (k) => $('#mg-rounds-view .mg-stops-stop[data-stop=' + k + ']');
	if (!stop('rounds')) return 'no Rounds stop';
	stop('rounds').click(); await sleep(600);
	const n = $$('#mg-matches .mg-rounds-round').length;
	stop('draw').click(); await sleep(600);
	return n ? null : 'the Rounds view shows no rounds';`);

export default {
	path: '/competition/',
	db: 'local',
	as: ['director'],
	dialogs: true,
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed) => [
		step('the seed’s players', `sessionStorage.setItem('pc.players', JSON.stringify(${JSON.stringify(seed.players.map((p) => p.player_id))})); return null;`),
		// Double elimination, 8 players
		step('a double knockout made', `sessionStorage.setItem('pc.de', await make('double_elimination', 8)); return null;`),
		open('pc.de'), ready('pc.de'), roundsView,
		step('its first round started and played', `
			let e = await startRound(); if (e) return e;
			e = await publishAll(); if (e) return e;
			const losers = [...$$('#mg-matches .mg-round-head')].some((h) => /Losers/.test(h.textContent));
			const filled = $$('#mg-matches .mg-side[data-key]').length;
			return losers && filled > 16 ? null : 'losers’ side ' + losers + ', ' + filled + ' places filled';`, { shot: 'full' }),
		// Round robin, 5 players (one rests each round)
		step('a round robin made', `sessionStorage.setItem('pc.rr', await make('round_robin', 5)); return null;`),
		open('pc.rr'), ready('pc.rr'), roundsView,
		step('its matches played; the points counted', `
			let e = await startRound(); if (e) return e;
			e = await publishAll(); if (e) return e;
			const pts = $$('#mg-matches td.mg-cross-pts').map((td) => Number(td.textContent));
			return pts.some((p) => p >= 3) ? null : 'no points on the table: ' + pts.join(',');`, { shot: 'full' }),
		// Groups then knockout, 8 players in two groups, two through from each
		step('groups then a knockout made', `sessionStorage.setItem('pc.gk', await make('groups_knockout', 8, { groups: 2, through: 2, meetings: 1, knockout_format: 'single_elimination' })); return null;`),
		open('pc.gk'), ready('pc.gk'),
		// One group settled: its places filled, the other's said as B1, B2; the second starts the knockout by itself (UV, 4 Dec)
		step('group A played: its places filled, the other group’s waited for', `
			const first = () => $('#mg-matches .mg-cross');
			for (let i = 0; i < 4; i++) {
				const s = await startRound(); if (s && !/no Start/.test(s)) return s;
				const e = await publishAll((b) => b.closest('.mg-cross') === first()); if (e) return e;
			}
			const ko = $$('#mg-matches .mg-bracket .mg-match.has-sides').slice(0, 2).map((b) => b.textContent);
			const placed = $$('#mg-matches .mg-bracket .mg-side[data-key]').length;
			return placed === 2 && /B2/.test(ko.join()) && /B1/.test(ko.join()) ? null : placed + ' placed; the semi-finals read ' + ko.join(' / ');`, { shot: 'full' }),
		step('the groups played, the knockout filled and started', `
			const rows = $$('#mg-matches .mg-cross tbody tr').length;
			if (rows !== 8) return 'the groups show ' + rows + ' players, not 8';
			const e = await publishAll(); if (e) return e;   // no Start pressed: group B, then the knockout to its final
			const pts = $$('#mg-matches td.mg-cross-pts').map((td) => Number(td.textContent));
			if (!(pts.length === 8 && pts.reduce((a, b) => a + b, 0) === 3 * 6 * 2)) return 'the groups’ points are ' + pts.join(',') + ' (12 matches played, 3 a win)';
			const ko = [...$$('#mg-matches .mg-round-head')].some((h) => /Semi|Final/.test(h.textContent));
			const placed = [...$$('#mg-matches .mg-bracket .mg-side[data-key]')].length;   // the semi-finals played too, started by themselves
			return ko && placed >= 6 ? null : 'knockout ' + ko + ', ' + placed + ' placed: ' + $('#mg-status').textContent;`, { shot: 'full' })
	]
};
