// The site's one search on every page that has one (UV, 15 Dec; docs/ui-list.md
// item 379): a name misspelt, so nobody matches as typed, finds them all the same,
// closest first. Nothing is kept but a venue taken off and put back.
//   director     a tournament's list, its Co-ordinators and Venues cards; a league's
//                list; New Match's side and referee; the profile's search; clubs; events
//   venue-owner  the staff page, its new walk-in offered after the close ones
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const C = 'dialog.mg-card[open] ';
const shut = async () => { if ($(C)) { $(C + '.cc-icon[aria-label=Close]').click(); await until(() => !$(C)); await sleep(300); } };
const type = (sel, v) => { const el = $(sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
// What is typed, then the first result's name; with a picture, as a person's row is
const first = async (sel, typed, name) => {
	if (!(await until(() => $(sel) && $(sel).getBoundingClientRect().width))) return 'no search at ' + sel;
	await sleep(500);
	type(sel, typed);
	const box = $(sel).closest('.mg-add-box, .player-pick');
	const hit = await until(() => box.querySelector('.pick-result'));
	if (!hit) return '"' + typed + '" found ' + (box.textContent || 'nothing');
	const n = hit.querySelector('.person-name').textContent;
	if (!hit.querySelector('.person-pic')) return 'the results have no pictures';
	return n === name ? null : '"' + typed + '" found ' + n + ' first';
};
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const shot = { shot: true };

export default {
	path: (seed, visitor) => (visitor === 'director' ? '/competition/?c=' + seed.full_tournament_id : '/staff/'),
	db: 'local',
	as: ['director', 'venue-owner'],
	ready: '!!document.querySelector("#mg-rules .mg-rule") || !!document.querySelector("#staff-area:not([hidden])")',
	steps: (seed, visitor) => (visitor === 'venue-owner' ? [
		step('the staff page', `const bad = await first('#staff-search input', 'Playr 05', 'Player 05'); if (bad) return bad; return $('#staff-search .pick-result:last-child').matches('.staff-offer') ? null : 'no new walk-in offered last';`, shot),
		step('the staff page: as typed', `type('#staff-search input', 'Player 05'); return (await until(() => $$('#staff-search .pick-result').length === 2)) ? null : $$('#staff-search .pick-result').length + ' results for a name as typed';`)
	] : [
		step('a tournament’s list', `$('.mg-entity-list[data-list=confirmed] .mg-entity-open').click(); return await first('#mg-entry-search', 'Playr 10', 'Player 10');`, shot),
		step('the Co-ordinators card', `await shut(); $('.mg-sport.is-banner .mg-directors').click(); return await first('#mg-official-search', 'Playr 11', 'Player 11');`, shot),
		step('…chosen, Add is on', `$(C + '.pick-result').click(); await sleep(300); return $('#mg-official-search').value === 'Player 11' && !$(C + '.pick-result') && !$(C + '.mg-add-go').disabled ? null : 'Player 11 is not the one chosen';`),
		step('the Venues card', `await shut(); $('.mg-sport.is-banner .mg-venue').click(); const i = await until(() => $(C + '.venue-pick input:not([disabled])')); if (!i) return 'no venue search';
			const x = await until(() => $(C + '.venue-pill-remove')); if (!x) return 'no venue to take off'; x.click(); await sleep(300); i.value = 'Dve Club'; i.dispatchEvent(new Event('input', { bubbles: true }));
			return (await until(() => $$(C + '.pick-result').some((b) => /The Dive Club/.test(b.textContent)))) ? null : 'found ' + $(C + '.pick-results').textContent;`, shot),
		step('…put back', `const had = $$(C + '.venue-pill').length; $$(C + '.pick-result').find((b) => /The Dive Club/.test(b.textContent)).click(); await sleep(300); return $$(C + '.venue-pill').length === had + 1 && !$(C + '.pick-result') ? null : 'it was not put back';`),
		{ name: 'a league', goto: '/competition/?c=' + seed.league_season_id, wait: 2500 },
		step('a league’s list', `$('.mg-entity-list[data-list=confirmed] .mg-entity-open').click(); return await first('#mg-entry-search', 'Playr 20', 'Player 20');`, shot),
		{ name: 'a new match', goto: '/match/?new=1', wait: 2500 },
		step('New Match’s side', `const p = await until(() => $('#nm-places .nm-place[data-side=away]')); if (!p) return 'no sides'; p.click(); return await first('#nm-search', 'Playr 12', 'Player 12');`, shot),
		step('…a tap fills it', `$(C + '.pick-result').click(); return (await until(() => !$(C) && /Player 12/.test($('#nm-places .nm-place[data-side=away]').textContent))) ? null : 'Player 12 is not in the seat';`),
		step('the referee', `await sleep(400); const b = $$('#new-match button').find((x) => /Official|Referee/i.test(x.textContent + (x.getAttribute('aria-label') || ''))); if (!b) return 'no Officials'; b.click(); return await first('#nm-referee-search', 'Playr 13', 'Player 13');`, shot),
		{ name: 'the players page', goto: '/players/', wait: 2500 },
		step('the profile’s search', `return await first('#pp-find-input', 'Playr 02', 'Player 02');`, shot),
		{ name: 'the clubs', goto: '/venues/', wait: 2000 },
		step('the clubs’ search', `if (!(await until(() => $$('.venue-card').length))) return 'no clubs'; const all = $$('.venue-card').length; type('#venue-search', 'Dve Club'); await sleep(400); const n = $$('.venue-card'); return n.some((c) => /The Dive Club/.test(c.textContent)) && n.length < all ? null : n.length + ' of ' + all + ' clubs';`, shot),
		{ name: 'the events', goto: '/competitions/', wait: 2500 },
		step('the events’ search', `type('#cl-search', 'Pge chek'); await sleep(700); const n = $$('.cl-list .mg-small'); return n.length && n.every((c) => /Page check/i.test(c.textContent)) ? null : n.length + ' found: ' + n.map((c) => c.textContent).join(' | ').slice(0, 300);`, shot)
	])
};
