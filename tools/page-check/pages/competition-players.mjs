// The Players pop-up (UV, 15 Dec; docs/ui-list.md item 382): the Team size tile's
// card, the team size with the Entry settings under it, as the Confirmed card
// still has them, on one Save. As the director, on the seed's second tournament
// (its draw filled, so a new team size is refused and nothing else is kept) and
// its league of fours (Who meets whom and back keeps what is set); every change
// put back. As a player and signed out, locked; a league signed out shows the
// Entry settings alone.
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const card = () => $('dialog.mg-card[open]');
const title = () => card().querySelector('h2').textContent;
const heads = () => [...card().querySelectorAll('.mg-players-card > .mg-add-head')].map((p) => p.textContent).join(', ');
const said = () => (card() ? card().querySelector('.status').textContent : '');
const on = (id) => card().querySelector(id).checked;
const press = (id) => card().querySelector(id).click();
const type = (id, v) => { const el = card().querySelector(id); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
const save = () => card().querySelector('.mg-card-save').click();
const shut = async () => { if (card()) { card().querySelector('.cc-icon[aria-label=Close]').click(); await until(() => !card()); await sleep(300); } };
const tile = async () => { await shut(); $('#mg-rules .mg-rule[data-rule=team]').click(); if (!(await until(card, 4000))) return 'the tile opened nothing'; await sleep(700); return title() === 'Players' ? null : 'the tile opened ' + title(); };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const LEAGUE = '.mg-players-card #mg-set-mode';

const director = (seed) => [
	step('a tournament: the team size, then the entry settings', `
		const e = await tile(); if (e) return e;
		if (heads() !== 'Team size, Entry settings') return 'its parts are ' + heads();
		for (const s of ['[data-size=one].is-on', '#mg-set-fee', '.mg-entry-table', '#mg-set-pay', '#mg-set-paid-confirms', '#mg-set-listed']) if (!card().querySelector(s)) return 'not shown: ' + s;
		return on('#mg-set-listed') ? null : 'Visible to public is off';`, { shot: true }),
	step('a team size refused keeps nothing else', `
		card().querySelector('[data-size=team]').click(); press('#mg-set-listed'); save();
		if (!(await until(() => /draw is filled/.test(said())))) return 'the card says ' + said();
		await sleep(600);
		await shut(); const e = await tile(); if (e) return e;
		return on('#mg-set-listed') && card().querySelector('[data-size=one].is-on') ? null : 'a setting was kept beside the refused team size';`),
	step('Visible to public off and a fee, saved: the card closes', `
		sessionStorage.setItem('pc.fee', card().querySelector('#mg-set-fee').value);
		press('#mg-set-listed'); type('#mg-set-fee', '35'); save();
		return (await until(() => !card())) ? null : 'the card stayed: ' + said();`),
	step('the Confirmed card has the same', `
		await sleep(600); const v = [...document.querySelectorAll('#mg-entities [data-view]')].find((b) => b.dataset.view === 'entries'); if (v) v.click();
		$('#mg-entities .mg-entity-list[data-list=confirmed] .mg-entity-open').click();
		const row = await until(() => card().querySelector('.mg-entry-settings')); if (!row) return 'no Entry settings on the Confirmed card';
		if (!/35 credits/.test(row.textContent) || !/Not public/.test(row.textContent)) return 'its row says ' + row.textContent;
		row.click(); if (!(await until(() => title() === 'Entry settings' && card().querySelector('#mg-set-fee')))) return 'the row did not open them';
		await sleep(700);
		return card().querySelector('#mg-set-fee').value === '35' && !on('#mg-set-listed') ? null : 'they differ there';`, { shot: true }),
	step('saved from the Confirmed card, as before: put back', `
		type('#mg-set-fee', sessionStorage.getItem('pc.fee')); press('#mg-set-listed'); save();
		if (!(await until(() => /Entry settings saved/.test(said())))) return 'the card says ' + said();
		const back = title() === 'Confirmed'; const e = await tile(); if (e) return e;
		const ok = on('#mg-set-listed') && card().querySelector('#mg-set-fee').value === sessionStorage.getItem('pc.fee'); await shut();
		return !back ? 'it did not go back to the list' : ok ? null : 'not put back';`),
	{ name: 'a league', goto: '/competition/?c=' + seed.mainstream_season_id, wait: 2500 },
	step('a league: the team size and lineups, then the entry settings', `
		const e = await tile(); if (e) return e;
		if (heads() !== 'Team size, Entry settings') return 'its parts are ' + heads();
		sessionStorage.setItem('pc.faces', String(on('#mg-set-faces')));
		return card().querySelector('${LEAGUE}') && card().querySelector('.mg-lineups') ? null : 'a part is missing';`, { shot: true }),
	step('Who meets whom and back keeps what is set, and Save keeps it', `
		const was = on('#mg-set-faces'); press('#mg-set-faces');
		card().querySelector('.mg-lineups button[data-key=rotation]').click();
		if (!(await until(() => title() === 'Who meets whom'))) return 'Who meets whom did not open';
		await sleep(700); card().querySelector('.mg-card-back').click();
		if (!(await until(() => title() === 'Players'))) return 'Back went to ' + title();
		await sleep(700); if (on('#mg-set-faces') === was) return 'the switch was lost on the way';
		save(); if (!(await until(() => !card()))) return 'the card stayed: ' + said();
		await sleep(600); const e = await tile(); if (e) return e;
		if (on('#mg-set-faces') === was) return 'it was not kept';
		press('#mg-set-faces'); save();
		return (await until(() => !card())) ? null : 'not put back: ' + said();`)
];
const looking = (seed, visitor) => [
	step('a tournament, locked', `
		const e = await tile(); if (e) return e;
		if (!card().classList.contains('is-locked') || !card().querySelector('.mg-card-save').hidden) return 'the card is not locked';
		return heads() === 'Team size, Entry settings' && card().querySelector('#mg-set-listed').disabled ? null : 'its parts are ' + heads();`, { shot: true }),
	{ name: 'a league', goto: '/competition/?c=' + (visitor === 'signed-out' ? seed.league_season_id : seed.mainstream_season_id), wait: 2500 },
	step('a league, locked', `
		const e = await tile(); if (e) return e;
		if (!card().classList.contains('is-locked') || !card().querySelector('.mg-card-save').hidden) return 'the card is not locked';
		if (!card().querySelector('${LEAGUE}')) return 'no entry settings';
		return heads() === '${visitor === 'signed-out' ? 'Entry settings' : 'Team size, Entry settings'}' ? null : 'its parts are ' + heads();`, { shot: true })
];

export default {
	path: (seed) => '/competition/?c=' + seed.full_tournament_id,
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	allow: ['status of 400 \\(Bad Request\\).*rpc/tdc_set_sides', 'The draw is filled, so the team size is fixed'],   // refused on purpose
	ready: '!!document.querySelector("#mg-rules .mg-rule")',
	steps: (seed, visitor) => (visitor === 'director' ? director(seed) : looking(seed, visitor))
};
