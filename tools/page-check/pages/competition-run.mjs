// The tournament page run through as its director, every write made on the
// local copy (docs/design/competition-page.md; docs/systems/competition.md):
// a tournament created from the blank page by its name's Save, then each
// banner card (date and time, venues and tables, an official, Recurring), each
// tile (win condition, discipline, format), the players (accounts added,
// walk-ins pasted, Paid, a remove, the entry settings), the draw (cleared,
// Shuffle and fill, the round started, a match scored and published, a
// walkover and its undo, a table, a round's own rule), the standings (a column
// added and removed), the status, and Make the next one with History. Each
// step reads back what the page shows after the database's answer. Every run
// makes new tournaments (named "Check run …"), so run it after a db reset
// and the seed, as the other checks. Director only, at one width: it writes.

// What every step's script starts with: small helpers to wait, type and save
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const set = (sel, v) => { const el = typeof sel === 'string' ? $(sel) : sel; if (!el) throw new Error('nothing matches ' + sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
const tick = (sel, on) => { const el = $(sel); if (!el) throw new Error('nothing matches ' + sel); if (el.checked !== on) el.click(); };
const card = () => $('dialog.mg-card[open]');
const said = () => (card() ? card().querySelector('.status').textContent : '');
const pressSave = () => card().querySelector('.mg-card-save').click();
const save = async () => { pressSave(); await quiet(); return (await until(() => !card(), 10000)) ? null : 'the card stayed open: ' + said(); };
const close = async () => { if (card()) card().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(500); };
const part = async (sel) => { const el = $('.mg-sport.is-banner ' + sel); if (!el) return 'no ' + sel + ' on the banner'; el.click(); return (await until(card, 3000)) ? null : 'no card opened for ' + sel; };
const tile = async (key) => { $('#mg-rules .mg-rule[data-rule=' + key + ']').click(); return (await until(card, 3000)) ? null : 'no card for the ' + key + ' tile'; };
const button = (words, within) => [...(within || document).querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(words) && b.getClientRects().length);
const press = async (words, within) => { const b = button(words, within); if (!b) return 'no button "' + words + '"'; b.click(); await quiet(); return null; };
const banner = () => $('.mg-sport.is-banner .mg-details').textContent;
const count = (list) => Number(($('.mg-entity-list[data-list=' + list + '] .mg-entity-count') || {}).textContent);
const asked = () => JSON.parse(sessionStorage.getItem('pc.dialogs') || '[]');
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const NAME = 'Check run ' + new Date().toISOString().slice(5, 16).replace('T', ' ');

export default {
	path: '/competition/',
	db: 'local',
	as: ['director'],
	dialogs: true,
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: () => [
		// Creating: the blank page, its name's Save makes the tournament and the page moves to it
		step('create by naming it', `
			if (location.search.includes('c=')) return 'the blank page already had a tournament';
			const e = await part('.mg-event'); if (e) return e;
			set('#mg-name', ${JSON.stringify(NAME)});
			pressSave();
			return null;`, { wait: 2500 }),
		step('the page is the new tournament', `
			if (!(await until(() => location.search.includes('c=') && $('.mg-sport.is-banner .mg-event')))) return 'the page did not move to the new tournament: ' + location.search;
			await quiet();
			return banner().includes(${JSON.stringify(NAME)}) ? null : 'the banner says ' + banner();`, { shot: true }),
		// The banner's cards
		step('date and time', `
			let e = await part('.mg-when'); if (e) return e;
			set('#mg-date', '2026-12-20'); set('#mg-time', '19:30');
			e = await save(); if (e) return e;
			return /20 Dec/.test(banner()) && /19:30/.test(banner()) ? null : 'the banner says ' + banner();`),
		step('a venue and its tables', `
			let e = await part('.mg-venue'); if (e) return e;
			const input = await until(() => { const i = $('#mg-venues input'); return i && i.placeholder === 'Search your venues' ? i : null; }); if (!input) return 'the venue search never opened';
			set(input, 'Dive');
			const hit = await until(() => [...$$('#mg-venues .pick-result')].find((b) => /Dive Club/.test(b.textContent))); if (!hit) return 'The Dive Club was not offered';
			hit.click();
			set('#mg-tables', '1-4');
			e = await save(); if (e) return e;
			return /The Dive Club/.test(banner()) ? null : 'the banner says ' + banner();`),
		step('a referee added', `
			let e = await part('.mg-directors'); if (e) return e;
			if (!(await until(() => $('#mg-official-role') && $('#mg-official-role').options.length))) return 'the roles never came';
			set('#mg-official-role', 'referee');
			set('#mg-official-search', 'Player 05');
			const hit = await until(() => [...card().querySelectorAll('.pick-result')].find((b) => /Player 05/.test(b.textContent))); if (!hit) return 'Player 05 was not found';
			hit.click();
			card().querySelector('.mg-add-go').click();
			await quiet();
			if (!(await until(() => /Player 05/.test(card().querySelector('.mg-officials').textContent)))) return 'Player 05 is not on the card: ' + said();
			await close();
			return /Player 05/.test(banner()) ? null : 'the banner does not show Player 05';`),
		// The tiles' cards
		step('win condition: best of 7', `
			let e = await tile('win'); if (e) return e;
			card().querySelector('tr[data-win=best_of]').click();
			set('#mg-win-n', '7');
			e = await save(); if (e) return e;
			const t = $('#mg-rules .mg-rule[data-rule=win]').textContent;
			return /Best/i.test(t) && /7/.test(t) ? null : 'the tile says ' + t;`),
		step('discipline: 9-ball', `
			let e = await tile('discipline'); if (e) return e;
			card().querySelector('.mg-discipline[data-discipline="9ball"]').click();
			e = await save(); if (e) return e;
			const t = $('#mg-rules .mg-rule[data-rule=discipline]').textContent;
			return /9/.test(t) ? null : 'the tile says ' + t;`),
		step('format: double elimination, then single with third place', `
			let e = await tile('format'); if (e) return e;
			set('#mg-format-select', 'double_elimination');
			e = await save(); if (e) return e;
			let t = $('#mg-rules .mg-rule[data-rule=format]').textContent;
			if (!/Double/.test(t)) return 'the tile says ' + t;
			e = await tile('format'); if (e) return e;
			set('#mg-format-select', 'single_elimination');
			tick('#mg-third', true);
			e = await save(); if (e) return e;
			t = $('#mg-rules .mg-rule[data-rule=format]').textContent;
			return /Single/.test(t) ? null : 'the tile says ' + t;`),
		// The players
		step('fifteen accounts added to Confirmed', `
			$('.mg-entity-list[data-list=confirmed]').click();
			if (!(await until(card))) return 'the Confirmed card did not open';
			for (const n of ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15']) {
				set('#mg-entry-search', 'Player ' + n);
				const hit = await until(() => [...card().querySelectorAll('.pick-result')].find((b) => b.textContent.includes('Player ' + n)));
				if (!hit) return 'Player ' + n + ' was not found';
				hit.click();
				await quiet();
				if (!(await until(() => card().querySelector('.mg-entry-rows').textContent.includes('Player ' + n)))) return 'Player ' + n + ' did not join the list: ' + said();
			}
			return null;`),
		step('two walk-ins pasted to Interested', `
			set('#mg-entry-paste', 'Walk One\\n2. Walk Two');
			card().querySelector('.mg-paste .mg-add-go').click();
			await quiet();
			if (!(await until(() => /Added 2 walk-ins/.test(said())))) return 'the card says ' + said();
			await close();
			return count('interested') === 2 && count('confirmed') === 15 ? null : 'Interested ' + count('interested') + ', Confirmed ' + count('confirmed');`),
		step('a walk-in paid moves to Confirmed; the other removed', `
			$('.mg-entity-list[data-list=interested]').click();
			if (!(await until(card))) return 'the Interested card did not open';
			let row = [...card().querySelectorAll('.mg-entry')].find((b) => /Walk One/.test(b.textContent)); if (!row) return 'Walk One is not on the card';
			row.click();
			if (!(await until(() => $('#mg-entry-paid')))) return 'Walk One’s card did not open';
			await sleep(500);
			$('#mg-entry-paid').click();
			await quiet();
			if (!(await until(() => /moved to Confirmed/.test(said())))) return 'the card says ' + said();
			await close();
			$('.mg-entity-list[data-list=interested]').click();
			if (!(await until(card))) return 'the Interested card did not open again';
			row = [...card().querySelectorAll('.mg-entry')].find((b) => /Walk Two/.test(b.textContent)); if (!row) return 'Walk Two is not on the card';
			row.click();
			await sleep(600);
			const e = await press('Remove', card()); if (e) return e;
			await until(() => !/Walk Two/.test(card().textContent));
			await close();
			return count('interested') === 0 && count('confirmed') === 16 ? null : 'Interested ' + count('interested') + ', Confirmed ' + count('confirmed');`),
		step('entry settings', `
			$('.mg-entity-list[data-list=confirmed]').click();
			if (!(await until(card))) return 'the Confirmed card did not open';
			card().querySelector('.mg-entry-settings').click();
			if (!(await until(() => $('#mg-set-max')))) return 'the entry settings did not open';
			await sleep(500);
			set('#mg-set-max', '32'); set('#mg-set-mode', 'interested'); tick('#mg-set-listed', true);
			pressSave();
			await quiet();
			if (!(await until(() => /Entry settings saved/.test(said())))) return 'the card says ' + said();
			const t = card().querySelector('.mg-entry-settings').textContent;
			await close();
			return /Up to 32/.test(t) && /Public/.test(t) ? null : 'the settings say ' + t;`),
		// The draw
		step('the draw cleared, then shuffled and filled', `
			$('#mg-matches').click();
			if (!(await until(card))) return 'Run the draw did not open';
			if (button('Clear the draw', card())) { const e = await press('Clear the draw', card()); if (e) return e; await until(() => !card()); }
			$('#mg-matches').click();
			if (!(await until(card))) return 'Run the draw did not open again';
			const e = await press('Shuffle and fill the draw', card()); if (e) return e + ': ' + said();
			await until(() => !card());
			await quiet();
			const boxes = $$('#mg-matches .mg-match.has-sides').length;
			const badge = ($('.mg-sport.is-banner .mg-status') || {}).textContent || '';
			return boxes >= 8 && /Under way/i.test(badge) ? null : boxes + ' boxes, the badge says ' + badge;`, { shot: 'full' }),
		step('the first round started', `
			$('#mg-matches').click();
			if (!(await until(card))) return 'Run the draw did not open';
			const b = button('Start ', card()); if (!b) return 'no Start button: ' + card().textContent;
			b.click();
			await quiet();
			await until(() => !card());
			await quiet();
			return $$('#mg-matches .mg-side-score.is-draft').length >= 2 ? null : 'no match shows a started score';`),
		step('a match scored 5-2 and published', `
			const box = [...$$('#mg-matches .mg-match.has-sides')].find((b) => b.querySelectorAll('.mg-side[data-key]').length === 2 && b.querySelector('.mg-side-score'));
			if (!box) return 'no started match with two players';
			const placedBefore = $$('#mg-matches .mg-side[data-key]').length;
			box.click();
			if (!(await until(() => $('#mg-mc-home')))) return 'the match card has no score boxes';
			set('#mg-mc-home', '5'); await sleep(900); await quiet();
			set('#mg-mc-away', '2'); await sleep(900); await quiet();
			const e = await press('Publish', card()); if (e) return e + ': ' + said();
			if (!(await until(() => card() && card().querySelector('.mg-mc-summary')))) return 'no summary after Publish: ' + said();
			await close();
			if (!$$('#mg-matches .mg-side-score.is-won').length) return 'no winner shown on the draw';
			// The database moved the winner on (tdc_resolve_draw): one more place filled
			return $$('#mg-matches .mg-side[data-key]').length > placedBefore ? null : 'the winner did not move on: ' + placedBefore + ' places filled before, ' + $$('#mg-matches .mg-side[data-key]').length + ' after';`, { shot: true }),
		step('a walkover given, then undone', `
			const box = [...$$('#mg-matches .mg-match.has-sides')].find((b) => b.querySelectorAll('.mg-side[data-key]').length === 2 && b.querySelector('.mg-side-score.is-draft'));
			if (!box) return 'no other started match';
			box.click();
			if (!(await until(card))) return 'the match card did not open';
			let e = await press('W/O to ', card()); if (e) return e;
			if (!(await until(() => card() && /Walkover/.test(card().textContent)))) return 'no walkover shown: ' + said();
			e = await press('Undo the walkover', card()); if (e) return e;
			if (!(await until(() => card() && !/Walkover/.test(card().textContent)))) return 'the walkover stayed: ' + said();
			await close();
			return null;`),
		step('a match put on table 2', `
			const box = [...$$('#mg-matches .mg-match.has-sides')].find((b) => b.querySelectorAll('.mg-side[data-key]').length === 2 && b.querySelector('.mg-side-score.is-draft'));
			if (!box) return 'no match being played';
			box.click();
			if (!(await until(() => card() && card().querySelector('.mg-mc-tables')))) return 'the match card shows no tables';
			const b = [...card().querySelectorAll('.mg-mc-tables button')].find((x) => /^2/.test(x.textContent)); if (!b) return 'no table 2';
			b.click();
			await quiet();
			if (!(await until(() => card() && /Table 2/.test(card().querySelector('.mg-mc-table-line').textContent)))) return 'the card says ' + (card() ? card().querySelector('.mg-mc-table-line').textContent : 'nothing') + ' ' + said();
			await close();
			return null;`),
		step('a round’s own rule: race to 3', `
			const head = [...$$('#mg-matches .mg-round-head')].find((h) => /Semi/.test(h.textContent)); if (!head) return 'no Semi-finals heading';
			head.click();
			if (!(await until(card))) return 'the round card did not open';
			card().querySelector('tr[data-win=race_to]').click();
			set('#mg-win-n', '3');
			const e = await save(); if (e) return e;
			const now = [...$$('#mg-matches .mg-round-head')].find((h) => /Semi/.test(h.textContent));
			return /Race to 3/.test(now.textContent) ? null : 'the heading says ' + now.textContent;`),
		// The standings, once under way
		step('a standings column added and removed', `
			const st = $('.mg-standings'); if (!st) return 'no standings while under way';
			st.querySelector('.mg-standings-head').click();
			if (!(await until(() => card() && card().querySelector('.mg-sc-cols')))) return 'the standings card did not open';
			set('#mg-sc-name', 'Win pct');
			const key = (w) => [...card().querySelectorAll('.sc-key')].find((b) => b.textContent.trim() === w);
			key('Matches won').click(); key('÷') ? key('÷').click() : key('/').click(); key('Matches played').click();
			card().querySelector('.mg-sc-add').click();
			await quiet();
			if (!(await until(() => /Added "Win pct"/.test(said())))) return 'the card says ' + said();
			const cols = [...card().querySelectorAll('.sc-names .sc-name')].map((x) => x.firstChild.textContent);
			const i = cols.indexOf('Win pct'); if (i < 0) return 'Win pct is not among ' + cols.join(', ');
			card().querySelectorAll('.fx-icon[data-act=remove]')[i].click();
			await quiet();
			if (!(await until(() => /Removed "Win pct"/.test(said())))) return 'the card says ' + said();
			await close();
			return null;`),
		step('status Finished, then Automatic', `
			let e = await part('.mg-status'); if (e) return e;
			card().querySelector('[data-status=complete]').click();
			e = await save(); if (e) return e;
			if (!/Finished/i.test($('.mg-sport.is-banner .mg-status').textContent)) return 'the badge says ' + $('.mg-sport.is-banner .mg-status').textContent;
			e = await part('.mg-status'); if (e) return e;
			if (card().querySelector('.mg-delete:not([hidden])')) return 'Delete shows to a director who is not the site owner';
			card().querySelector('[data-status=auto]').click();
			return await save();`),
		// The series
		step('Recurring, then Make the next one', `
			let e = await part('.mg-series'); if (e) return e;
			tick('#mg-recurring', true);
			e = await save(); if (e) return e;
			if (!/Recurring/.test(banner())) return 'the banner says ' + banner();
			e = await part('.mg-series'); if (e) return e;
			if (!(await until(() => $('#mg-next-name')))) return 'no Make the next one';
			set('#mg-next-name', ${JSON.stringify(NAME + ' 2')});
			set('#mg-next-date', '2026-12-27'); set('#mg-next-time', '19:30');
			sessionStorage.setItem('pc.first', location.search);
			card().querySelector('.mg-next').click();
			return null;`, { wait: 3000 }),
		step('the next one, with the first in History', `
			if (!(await until(() => location.search !== sessionStorage.getItem('pc.first') && $('.mg-sport.is-banner .mg-event')))) return 'the page did not move to the next one';
			await quiet();
			if (!banner().includes(${JSON.stringify(NAME + ' 2')})) return 'the banner says ' + banner();
			const e = await part('.mg-series'); if (e) return e;
			if (!(await until(() => /History/.test(card().textContent)))) return 'no History on the next one';
			const ok = card().textContent.includes(${JSON.stringify(NAME)});
			await close();
			return ok ? null : 'the first is not in History';`, { shot: true }),
		step('every question asked was answered', `
			const q = asked();
			return q.some((x) => /Set the tournament to/.test(x)) ? null : 'the Under way question was not asked: ' + JSON.stringify(q);`)
	]
};
