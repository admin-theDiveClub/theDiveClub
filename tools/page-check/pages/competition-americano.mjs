// An Americano on the tournament page (docs/systems/tournaments.md,
// "Americano"): a padel tournament made in the database as the director
// (tdc_create_tournament with padel's rules, the format americano) and six of
// the seed's players confirmed, then opened. The Format card offers Americano
// and its Mexicano switch for padel; Run the draw makes round 1 (one match,
// two sitting out); its score set, round 2 is made and the table counts the
// games. On the local copy, director only, one width: it writes.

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
const button = (words, within) => [...(within || document).querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(words) && b.getClientRects().length);
const runDraw = async () => {
	$('#mg-matches').click();   // a tap on the matches that is on no match opens it
	return (await until(() => card() && /Run the draw/.test(card().querySelector('h2').textContent))) ? null : 'Run the draw did not open';
};
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

export default {
	path: '/competition/',
	db: 'local',
	as: ['director'],
	dialogs: true,
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed) => [
		step('a padel Americano made, six players confirmed', `
			const id = await must(supabaseClient.rpc('tdc_create_tournament', { p_name: 'Check Americano ' + Date.now().toString(36), p_rules: TDCMatchDef.rulesFor('padel'),
				p_format: 'americano', p_venue_id: null, p_starts_at: null, p_max_entrants: null, p_entry_fee_credits: 0, p_entry_mode: 'td_only', p_paid_confirms: true,
				p_progression: 'automatic', p_create_matches: 'manual', p_third_place: false, p_is_listed: false }), 'create');
			for (const pid of ${JSON.stringify(seed.players.map((p) => p.player_id))}.slice(0, 6)) await must(supabaseClient.rpc('tdc_add_entrant', { p_tournament_id: id, p_player_id: pid, p_status: 'confirmed' }), 'enter');
			sessionStorage.setItem('pc.am', id);
			return null;`),
		step('open it', `location.assign('/competition/?c=' + sessionStorage.getItem('pc.am') + '&db=local'); return null;`, { wait: 2500 }),
		step('no rounds yet; Americano and Mexicano on the Format card', `
			if (!(await until(() => location.search.includes(sessionStorage.getItem('pc.am')) && $('#mg-matches .mg-matches-none')))) return 'the matches never came';
			await quiet();
			if (!/No rounds yet/.test($('#mg-matches').textContent)) return 'the matches say: ' + $('#mg-matches').textContent;
			const f = $$('button, [role=button]').find((b) => /^Format: Americano/.test(b.getAttribute('aria-label') || b.title || '') && b.getClientRects().length);
			if (!f) return 'no Americano card on the page';
			f.click();
			if (!(await until(() => card() && card().querySelector('[data-key="fmt:americano"]')))) return 'the Format card has no Americano';
			if (!card().querySelector('[data-key="mexicano"]')) return 'no Mexicano switch';
			return null;`, { shot: 'full' }),
		step('round 1 made: one match, two sitting out', `
			await close();
			let e = await runDraw(); if (e) return e;
			if (!/6 confirmed players: 1 match a round, 2 sitting out/.test(card().textContent)) return 'the card says: ' + card().textContent.slice(0, 200);
			const b = button('Make round 1', card()); if (!b) return 'no Make round 1';
			b.click();
			if (!(await until(() => !card() && $$('#mg-matches .mg-am-match').length === 1))) return 'round 1 not drawn: ' + said() + ' ' + $('#mg-status').textContent;
			await quiet();
			return $$('#mg-matches .mg-am-table tbody tr').length === 6 ? null : 'the table has ' + $$('#mg-matches .mg-am-table tbody tr').length + ' rows';`, { shot: 'full' }),
		step('the next round waits for a score', `
			let e = await runDraw(); if (e) return e;
			if (button('Make round 2', card())) return 'round 2 offered before round 1 has its score';
			if (!/Round 1 is being played/.test(card().textContent)) return 'the card says: ' + card().textContent.slice(0, 200);
			await close();
			return null;`),
		step('round 1 scored 6–3 by the director', `
			const id = new URL($('#mg-matches .mg-am-match').href).searchParams.get('id');
			await must(supabaseClient.rpc('tdc_set_match_override', { p_match_id: id, p_home_score: 6, p_away_score: 3, p_reason: 'Page check', p_mode: 'final' }), 'score');
			location.reload();
			return null;`, { wait: 2500 }),
		step('round 2 made; the table counts the games', `
			if (!(await until(() => $('#mg-matches .mg-am-match.is-done')))) return 'round 1 not shown settled';
			await quiet();
			let e = await runDraw(); if (e) return e;
			const b = button('Make round 2', card()); if (!b) return 'no Make round 2: ' + card().textContent.slice(0, 200);
			b.click();
			if (!(await until(() => !card() && $$('#mg-matches .mg-am-match').length === 2))) return 'round 2 not drawn: ' + said();
			await quiet();
			const top = $('#mg-matches .mg-am-table tbody tr td:last-child').textContent;
			return top === '6' ? null : 'the top of the table has ' + top + ' games';`, { shot: 'full' })
	]
};
