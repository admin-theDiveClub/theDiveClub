// A name tapped in the page's Interested or Confirmed list opens the pop-up
// straight on that player (UV, 15 Dec; docs/ui-list.md item 378), Back going to
// the list's card; a tap on the heading still opens the list. On the seed's
// second tournament, its singles league and a pair made here, as the director;
// as a player, locked, a name opens the list alone, as before.
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const card = () => $('dialog.mg-card[open]');
const title = () => card().querySelector('h2').textContent;
const back = () => card().querySelector('.mg-card-back');
const shut = async () => { if (card()) { card().querySelector('.cc-icon[aria-label=Close]').click(); await until(() => !card()); await sleep(300); } };
const LIST = '#mg-entities .mg-entity-list[data-list=confirmed]';
const entries = async () => { if (!$(LIST)) { const v = [...document.querySelectorAll('#mg-entities [data-view]')].find((b) => b.dataset.view === 'entries'); if (v) v.click(); } return until(() => $(LIST + ' tr[data-entry]')); };
const tap = async () => { await shut(); const r = await entries(); if (!r) return null; const n = r.querySelector('.mg-entity-display'); const name = n.textContent; n.click(); await until(card); await sleep(700); return name; };
const isList = () => card() && card().querySelector('.mg-places-head') && !card().querySelector('.mg-entry-controls') && back().hidden;
const toList = async (name) => { back().click(); if (!(await until(isList))) return 'Back did not go to the list'; await sleep(700); return title() === 'Confirmed' && card().textContent.includes(name) ? null : 'Back went to ' + title(); };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const straight = (what, picked) => [
	step(what + ': a name opens on them', `
		const name = await tap(); if (!name) return 'no name in the Confirmed list';
		if (!card()) return 'no card opened';
		if (!card().querySelector('${picked}')) return 'the card is not on ' + name + ': ' + title();
		if (!card().textContent.includes(name) && card().querySelector('#mg-team-name') === null) return 'the card is not ' + name;
		if (back().hidden) return 'there is no Back';
		sessionStorage.setItem('pc.name', name);
		return null;`, { shot: true }),
	step(what + ': Back goes to the list', `return await toList(sessionStorage.getItem('pc.name'));`, { shot: true }),
	step(what + ': the heading opens the list', `await shut(); $(LIST + ' .mg-entity-open').click(); return (await until(isList)) ? null : 'the heading did not open the list';`)
];

export default {
	path: (seed) => '/competition/?c=' + seed.full_tournament_id,
	db: 'local',
	as: ['director', 'player'],
	ready: '!!document.querySelector("#mg-rules .mg-rule")',
	steps: (seed, visitor) => (visitor === 'player' ? [
		step('a name opens the list, locked', `const name = await tap(); if (!name) return 'no name in the Confirmed list'; return isList() && card().classList.contains('is-locked') ? null : 'not the locked list: ' + title();`)
	] : [
		...straight('a tournament', '.mg-player-name'),
		{ name: 'a league', goto: '/competition/?c=' + seed.league_season_id, wait: 2500 },
		...straight('a league', '.mg-player-star'),
		step('a pair made', `const { data, error } = await supabaseClient.rpc('tdc_create_tournament', { p_name: 'Check names ' + Date.now(), p_rules: TDCMatchDef.DEFAULT_RULES, p_format: 'single_elimination', p_entry_mode: 'interested', p_is_listed: false }); if (error) return error.message;
			const z = await supabaseClient.rpc('tdc_set_sides', { p_competition_id: data, p_side_size: 2, p_play: 'singles', p_reserves: 0 }); if (z.error) return z.error.message;
			const r = await supabaseClient.rpc('tdc_add_side', { p_competition_id: data, p_name: 'The Sharks', p_status: 'confirmed' }); if (r.error) return r.error.message;
			location.replace('/competition/?c=' + data);`, { leaves: true, wait: 3000 }),
		...straight('a pair', '#mg-team-name')
	])
};
