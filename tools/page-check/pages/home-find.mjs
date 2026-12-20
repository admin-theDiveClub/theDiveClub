// The home page's cards past the table's cross (UV, 13 Dec;
// parts/find.js), on the local copy: each opens a pop-up, and no card links straight
// to a page.
//   Player 01    The sport open is in the address (/?sport=cue_sports), as a tab;
//                Players: whom they follow, best rating first; a search; the
//                button. Tournaments and Leagues, of the sport open alone (UV, 20 Dec), its
//                button choosing that sport and kind on the list: championships, open for entries, then running,
//                an event card each (UV, 19 Dec), turning to its one event's summary or to what is
//                under it as cards, with Back.
//   signed out   Tournaments open with the public ones; Players asks for a sign-in.
// It follows two players and lets them go after.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(100); } return null; };
const C = 'dialog.mg-card[open] ';
const table = async () => { if ($('.mg-sport.is-full')) return; (await until(() => $('#home-sports .mg-sport .si-top') && $('#home-sports .mg-sport'))).click(); await until(() => $('#home-cards.is-shown')); await sleep(600); };
const shut = async () => { const x = $(C + '.cc-icon[aria-label=Close]'); if (x) { x.click(); await sleep(600); } };
const pop = async (key, title) => { await table(); await shut(); $('.mg-rule[data-card=' + key + ']').click(); if (!(await until(() => $(C) && $(C + 'h2').textContent === title))) return 'no pop-up for ' + key; await sleep(1500);
	const e = $(C + '.status'); if (e.classList.contains('error')) return e.textContent;
	return $(C).scrollWidth > $(C).clientWidth ? 'it scrolls sideways' : null; };
const btn = () => $(C + 'a.btn').getAttribute('href');
const type = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const events = (key, title, kind) => step(title, `
	const off = await pop('${key}', '${title}'); if (off) return off;
	const heads = $$(C + '.fd-head').map((h) => h.textContent).join().replace(/^Championships,/, ''); if (heads !== 'Open for entries,Running') return 'its parts are ' + heads;
	if ($(C + '.fd-events .mg-small')) return 'a full-width card for an event';
	// Each event card turns to what is under it, as event cards, and Back comes here
	const { data } = await supabaseClient.rpc('tdc_competitions_list', { p_limit: 500 });
	const want = data.filter((c) => c.kind === '${kind}' && ['open', 'in_progress', 'on_break'].includes(c.status) && TDCMatchDef.sportOfDiscipline(c.discipline) === 'cue_sports').map((c) => c.id).sort().join();
	const ids = [], n = $$(C + '.fd-events .ev-card').length;
	for (let i = 0; i < n; i++) {
		$$(C + '.fd-events .ev-card')[i].click();
		const pop = await until(() => $(C + '.ev-pop'));
		if (!pop) return 'a card did not turn to its screen';
		await sleep(300);
		if ($(C + '.mg-card-back').hidden) return 'no Back';
		// One event under it: its summary; more: them all as cards
		if (pop.classList.contains('ev-summary')) ids.push(new URL(pop.querySelector('.ev-pop-go').href).searchParams.get('c'));
		else ids.push(...[...pop.querySelectorAll('.ev-card')].map((b) => new URL(b.dataset.href, location.origin).searchParams.get('c')));
		$(C + '.mg-card-back').click();
		if (!(await until(() => !$(C + '.ev-pop') && $(C + '.fd-events .ev-card')))) return 'Back did not bring the list';
		await sleep(300);
	}
	if (ids.sort().join() !== want) return 'it lists ' + ids.length + ' of ' + want.split(',').filter(Boolean).length;
	return btn() === '/competitions/?sport=cue_sports&show=${kind}' ? null : 'its button goes to ' + btn();`, { shot: true });
// The sport open is in the address while it is, as a tab is (UV, 20 Dec), and gone once put back
const tab = step('the sport open is in the address, and leaves it when put back', `
	await shut(); document.querySelectorAll('dialog[open]').forEach((d) => d.close()); await sleep(300); await table();
	if (new URL(location.href).searchParams.get('sport') !== 'cue_sports') return 'open, the address is ' + location.search;
	document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
	if (!(await until(() => !$('.mg-sport.is-full')))) return 'it did not close';
	return new URL(location.href).searchParams.has('sport') ? 'closed, the address is ' + location.search : null;`);

export default {
	db: 'local',
	as: ['player', 'signed-out'],
	path: () => '/',
	ready: '!!document.querySelector("#home-sports .sport-icon")',
	steps: (seed, visitor) => visitor === 'signed-out' ? [
		events('find-tournaments', 'Tournaments', 'tournament'),
		step('Players asks for a sign-in', `await shut(); $('.mg-rule[data-card=find-players]').click(); return await until(() => $('dialog.si[open]')) && !$(C) ? null : 'no sign-in card';`),
		tab
	] : [
		step('follows two players', `const { data: me } = await supabaseClient.auth.getUser();
			for (const p of ${JSON.stringify(seed.players.slice(0, 5))}.filter((p) => p.user_id !== me.user.id).slice(0, 2)) { const { error } = await supabaseClient.rpc('tdc_set_follow', { p_player_id: p.player_id, p_follow: true }); if (error) return error.message; }`),
		step('Players', `
			const off = await pop('find-players', 'Players'); if (off) return off;
			const rows = $$(C + '.fd-player'), r = rows.map((x) => Number(x.querySelector('.fd-rating').textContent));
			if (rows.length !== 2 || r[0] < r[1] || r.some(isNaN)) return 'it lists ' + rows.map((x) => x.textContent).join(' | ');
			if (!rows.every((x) => x.getAttribute('href').startsWith('/players/?p='))) return 'a row does not open a profile';
			type($('#fd-search'), 'Player 1'); if (!(await until(() => $$(C + '.pick-result').length > 2))) return 'the search found nobody';
			return btn() === '/players/' ? null : 'its button goes to ' + btn();`, { shot: true }),
		events('find-tournaments', 'Tournaments', 'tournament'),
		events('find-leagues', 'Leagues', 'league'),
		tab,
		// The whole way (UV, 20 Dec): a sport, its Tournaments, the button to the list with the
		// filter set, then Back to the home page on that sport
		step('a sport\'s Tournaments button…', `await shut(); await table(); $('.mg-rule[data-card=find-tournaments]').click();
			const a = await until(() => $(C + 'a.btn[href^="/competitions/"]')); if (!a) return 'no button'; await sleep(600); a.click();`, { leaves: true }),
		step('…opens the list with the sport and kind chosen', `
			return (await until(() => location.pathname === '/competitions/' && $('#cl-tree button[data-value=cue_sports][aria-pressed=true]') && $('#cl-tree button[data-value=tournament][aria-pressed=true]'))) ? null : 'not chosen: ' + location.search;`, { shot: { of: '#cl-tree' } }),
		step('…and Back…', `history.back();`, { leaves: true }),
		step('…finds the home page on that sport', `
			if (!(await until(() => $('.mg-sport.is-full [data-sport=cue_sports]') && $('#home-cards.is-shown')))) return 'the sport is not open: ' + location.href;
			// let go on the list, so the next visit there starts with everything
			localStorage.removeItem('tdc.competitions.sport'); localStorage.removeItem('tdc.competitions.show');
			return null;`, { shot: true }),
		step('both are let go', `
			await shut();
			for (const p of (await supabaseClient.rpc('tdc_my_follows')).data) await supabaseClient.rpc('tdc_set_follow', { p_player_id: p.player_id, p_follow: false });
			return null;`),
		{ name: 'the table', shot: true }
	]
};
