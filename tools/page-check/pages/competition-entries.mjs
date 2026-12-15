// The Entries card (UV, 15 Dec; docs/systems/competition.md, "The Entries
// card"), on the local copy, as whoever runs it. Every run makes its own
// tournament and two leagues ("Check entries …") and touches nothing of the
// seed's.
//   A tournament: both lists and the places open the one card, Entries; people
//     added from the search and walk-ins pasted start Interested; the order is
//     the order they entered; Withdrawn, Interested, Confirmed and Paid move
//     nobody in it; a name opens their own screen and Back returns to it; the
//     places stay in sight as the list scrolls; the places' squares are the
//     entries in that same order, the paid with the yellow line; a square
//     tapped, on the page or on the card, brings its player into sight
//   A singles league: the same buttons, each read back from the database
//   A team league: the teams first, then whoever is on none; the suspended in
//     their place with Paid alone beside them
const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(120); } return null; };
const rpc = async (fn, args) => { const { data, error } = await supabaseClient.rpc(fn, args); if (error) throw new Error(fn + ': ' + error.message); return data; };
const cid = () => new URLSearchParams(location.search).get('c');
const card = () => $('dialog.mg-card[open]');
const title = () => card().querySelector('h2').textContent;
const said = () => card().querySelector('.status').textContent;
const set = (sel, v) => { const el = $(sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
const shut = async () => { if (card()) { card().querySelector('.cc-icon[aria-label=Close]').click(); await until(() => !card()); await sleep(300); } };
const isList = () => card() && title() === 'Entries' && card().querySelector('.mg-places-head .mg-places') && card().querySelector('.mg-entry-settings') && card().querySelector('.mg-card-back').hidden;
const open = async (list) => { await shut(); $('.mg-entity-list[data-list=' + list + '] .mg-entity-open').click(); if (!(await until(isList))) return 'the ' + list + ' list did not open Entries'; await sleep(500); return null; };
const lines = () => [...card().querySelectorAll('.mg-entry-line')];
const nameOf = (l) => l.querySelector('.person-name').textContent;
const names = () => lines().map(nameOf).join(', ');
const line = (who) => lines().find((l) => nameOf(l) === who);
const b = (who, k) => line(who).querySelector(k === 'paid' ? '.mg-quick-paid' : '[data-choice=' + k + ']');
const on = (who, k) => !!b(who, k) && b(who, k).classList.contains('is-on');
const add = async (who) => { set('#mg-entry-search', who); const hit = await until(() => $$('dialog.mg-card[open] .pick-result').find((r) => r.querySelector('.person-name').textContent === who)); if (!hit) return who + ' was not found'; hit.click(); await quiet(); return (await until(() => line(who))) ? null : who + ' was not added: ' + said(); };
const squares = () => [...card().querySelectorAll('.mg-places-head .mg-sq-box')];
const tapAt = (el) => { const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2; (document.elementFromPoint(x, y) || el).dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: x, clientY: y })); };
const inSight = (who) => { const l = line(who) || [...card().querySelectorAll('[data-team]')].find((t) => t.textContent.includes(who)), r = l.getBoundingClientRect(), h = card().querySelector('.mg-places-head').getBoundingClientRect(), c = card().getBoundingClientRect(); if (r.top < h.bottom || r.bottom > c.bottom) return who + ' is at ' + r.top + ', under ' + h.bottom + ' or past ' + c.bottom; return l.classList.contains('mg-tap-cue') ? null : who + ' is not outlined'; };
// A button tapped: it takes, and nobody in the list moves
const tap = async (who, k, want = true) => { const was = names(); b(who, k).click(); await quiet(); if (!(await until(() => on(who, k) === want))) return k + ' did not take for ' + who + ': ' + said(); return names() === was ? null : 'the list was ' + was + ' and is ' + names(); };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const league = (name, size) => step(name, `
	const l = await rpc('tdc_create_league', { p_name: 'Check entries ' + Date.now(), p_rules: Object.assign({}, TDCMatchDef.DEFAULT_RULES, { team_size: ${size} }) });
	const s = await rpc('tdc_create_league_season', { p_league_id: l, p_name: 'Check' });
	location.replace('/competition/?c=' + s);`, { leaves: true, wait: 3000 });

export default {
	path: '/competition/',
	db: 'local',
	as: ['director'],
	dialogs: true,
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: () => [
		step('a tournament made', `location.replace('/competition/?c=' + await rpc('tdc_create_tournament', { p_name: 'Check entries ' + Date.now(), p_rules: TDCMatchDef.DEFAULT_RULES, p_format: 'single_elimination', p_max_entrants: 32 }));`, { leaves: true, wait: 3000 }),
		step('both lists and the places open Entries', `
			for (const l of ['interested', 'confirmed']) { const e = await open(l); if (e) return e; }
			await shut(); $('#mg-entities .mg-places').click();
			return (await until(isList)) ? null : 'the places opened ' + (card() ? title() : 'nothing');`),
		step('added in the order entered, Interested', `
			for (const who of ['Player 03', 'Player 01', 'Player 02']) { const e = await add(who); if (e) return e; if (!on(who, 'interested') || on(who, 'confirmed')) return who + ' did not start Interested'; }
			set('#mg-entry-paste', ['Zed', 'Amo'].concat(Array.from({ length: 18 }, (x, i) => 'Guest ' + String.fromCharCode(65 + i))).join('\\n'));
			card().querySelector('.mg-paste .mg-add-go').click();
			if (!(await until(() => /Added 20 walk-ins, Interested/.test(said())))) return 'the card says ' + said();
			await quiet();
			const n = names();
			return n.startsWith('Player 03, Player 01, Player 02, Amo, Guest A, Guest B') && n.endsWith('Zed') ? null : 'the order is ' + n;`),
		step('each status tapped, nobody moves; the withdrawn grey', `
			let e = (await tap('Player 01', 'confirmed')) || (await tap('Player 03', 'withdrawn')) || (await tap('Player 02', 'paid')) || (await tap('Amo', 'confirmed')); if (e) return e;
			if (!on('Player 02', 'interested')) return 'Paid moved Player 02';
			if (!line('Player 03').classList.contains('is-out') || line('Player 01').classList.contains('is-out')) return 'the withdrawn is not the grey one';
			const op = (who) => getComputedStyle(line(who).querySelector('.mg-entry')).opacity;
			if (op('Player 03') === '1' || op('Player 01') !== '1') return 'greyed at ' + op('Player 03') + ' and ' + op('Player 01');
			e = (await tap('Player 01', 'interested')) || (await tap('Player 01', 'confirmed')); if (e) return e;
			return /21 interested|20 interested/.test(card().querySelector('.mg-places-head').textContent) ? null : 'the places say ' + card().querySelector('.mg-places-head').textContent;`, { shot: true }),
		step('the places stay in sight as the list scrolls', `
			const d = card(), head = d.querySelector('.mg-places-head');
			if (d.scrollHeight - d.clientHeight < 300) return 'the card does not scroll: ' + d.scrollHeight + ' in ' + d.clientHeight;
			d.scrollTop = 300; await sleep(300);
			const r = head.getBoundingClientRect(), c = d.getBoundingClientRect(), off = r.top - c.top;
			if (off < 0 || off > 40) return 'the places are ' + off + 'px from the card’s top';
			if (d.querySelector('h2').getBoundingClientRect().bottom > r.top) return 'the title is still in sight';
			const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height - 6);
			if (!head.contains(hit)) return 'something lies over them: ' + hit.className;
			for (const x of [c.left + 4, c.right - 24]) { const at = document.elementFromPoint(x, r.top + r.height / 2); if (!head.contains(at)) return 'the list shows beside them at ' + x; }
			return null;`, { shot: true }),
		step('the squares are the entries in order, the paid outlined', `
			card().scrollTop = 0;
			const want = lines().filter((l) => !l.classList.contains('is-out')).map((l) => (l.querySelector('[data-choice=confirmed]').classList.contains('is-on') ? 'in' : 'waiting') + (l.querySelector('.mg-quick-paid').classList.contains('is-on') ? '$' : ''));
			const got = squares().map((q) => (q.classList.contains('is-in') ? 'in' : q.classList.contains('is-waiting') ? 'waiting' : 'free') + (q.classList.contains('is-broke') ? '$' : ''));
			if (got.length !== 32) return got.length + ' squares';
			if (want.slice(0, 3).join() !== 'in,waiting$,in') return 'the list starts ' + want.slice(0, 3).join();
			return got.slice(0, want.length).join() === want.join() && got.slice(want.length).every((x) => x === 'free') ? null : 'the squares are ' + got.join() + ' for ' + want.join();`, { shot: true }),
		step('a square on the card goes to its player', `
			const live = lines().filter((l) => !l.classList.contains('is-out')), i = live.findIndex((l) => nameOf(l) === 'Guest K');
			tapAt(squares()[i]); await sleep(900);
			const e = inSight('Guest K'); if (e) return e;
			tapAt(squares()[1]); await sleep(900);
			const f = inSight('Player 02'); if (f) return f;
			const was = card().scrollTop; tapAt(squares()[31]); await sleep(600);
			return card().scrollTop === was && isList() ? null : 'a free square moved the list';`, { shot: true }),
		step('a square on the page opens the card at its player; a free one the card alone', `
			await shut();
			const page = () => [...document.querySelectorAll('#mg-entities .mg-places .mg-sq-box')];
			if (page().filter((q) => q.classList.contains('is-broke')).length !== 1) return 'the page outlines ' + page().filter((q) => q.classList.contains('is-broke')).length;
			tapAt(page()[21]); if (!(await until(isList))) return 'the square did not open Entries';
			await sleep(700); const e = inSight('Zed'); if (e) return e;
			if (card().scrollTop < 200) return 'the card is not scrolled';
			await shut(); tapAt(page()[30]); if (!(await until(isList))) return 'a free square did not open Entries';
			await sleep(700); if (card().scrollTop !== 0 || card().querySelector('.mg-tap-cue')) return 'a free square went to somebody: ' + card().scrollTop + ' ' + !!card().querySelector('.mg-tap-cue');
			return null;`, { shot: true }),
		step('a name opens their own screen, Back returns', `
			line('Player 01').querySelector('.mg-entry').click();
			if (!(await until(() => card().querySelector('#mg-entry-paid')))) return 'no screen';
			if (title() !== 'Confirmed') return 'it is titled ' + title();
			await sleep(500); card().querySelector('.mg-card-back').click();
			if (!(await until(isList))) return 'Back went to ' + title();
			await sleep(500);
			line('Guest B').querySelector('.mg-entry').click();
			if (!(await until(() => card().querySelector('#mg-entry-paid')))) return 'no screen for Guest B';
			await sleep(500); $$('dialog.mg-card[open] .mg-player-actions button').find((x) => x.textContent === 'Remove').click();
			if (!(await until(() => isList() && !line('Guest B')))) return 'Remove did not go back to Entries: ' + said();
			await sleep(500);
			card().querySelector('.mg-entry-settings').click(); if (!(await until(() => $('#mg-set-fee')))) return 'no Entry settings';
			await sleep(500); card().querySelector('.mg-card-back').click();
			return (await until(isList)) ? null : 'Back from Entry settings went to ' + title();`),
		step('the same after a reload; the page’s two lists as they were', `
			sessionStorage.setItem('pc.names', names()); location.reload();`, { leaves: true, wait: 3000 }),
		step('read again', `
			const c = (l) => $('.mg-entity-list[data-list=' + l + '] .mg-entity-count').textContent;
			if (c('confirmed') !== '2' || c('interested') !== '19') return 'Confirmed ' + c('confirmed') + ', Interested ' + c('interested');
			const e = await open('confirmed'); if (e) return e;
			return names() === sessionStorage.getItem('pc.names') ? null : 'the order is now ' + names();`),

		league('a singles league made', 1),
		step('a league: added Interested, each status kept, nobody moves', `
			let e = await open('interested'); if (e) return e;
			for (const who of ['Player 05', 'Player 04', 'Player 06']) { e = await add(who); if (e) return e; if (!on(who, 'interested')) return who + ' did not start Interested'; }
			if (names() !== 'Player 05, Player 04, Player 06') return 'the order is ' + names();
			e = (await tap('Player 05', 'confirmed')) || (await tap('Player 04', 'withdrawn')) || (await tap('Player 06', 'paid')) || (await tap('Player 04', 'interested')) || (await tap('Player 04', 'withdrawn')); if (e) return e;
			if (!/withdrew/.test(said())) return 'the card says ' + said();
			const now = (await rpc('tdc_league_season_entrants', { p_league_season_id: cid() })).map((x) => x.display_name + ' ' + x.status + (x.paid_at ? ' paid' : '')).sort().join(', ');
			return now === 'Player 04 withdrawn, Player 05 active, Player 06 interested paid' ? null : 'the database has ' + now;`, { shot: true }),
		step('Paid confirms where the season says so', `
			await rpc('tdc_update_league_season', { p_league_season_id: cid(), p_paid_confirms: true }); location.reload();`, { leaves: true, wait: 3000 }),
		step('Player 06 paid again is confirmed, in their place', `
			let e = (await open('confirmed')) || (await tap('Player 06', 'paid', false)) || (await tap('Player 06', 'paid')); if (e) return e;
			if (!on('Player 06', 'confirmed')) return 'not confirmed: ' + said();
			return /so moved to Confirmed/.test(said()) ? null : 'the card says ' + said();`),

		league('a team league made', 2),
		step('a team league: the teams, then whoever is on none', `
			let e = await open('confirmed'); if (e) return e;
			for (const who of ['Player 08', 'Player 07', 'Player 09', 'Player 10']) { e = await add(who); if (e) return e; }
			set('#mg-team-new', 'Cuemen'); card().querySelector('.mg-team-new button').click();
			if (!(await until(() => card().querySelector('.mg-entry-group[data-group=teams] [data-team]')))) return 'no team: ' + said();
			await quiet();
			e = (await tap('Player 08', 'confirmed')) || (await tap('Player 07', 'confirmed')) || (await tap('Player 09', 'withdrawn')); if (e) return e;
			if (!/Waiting for a team/.test(line('Player 08').textContent) || /Waiting for a team/.test(line('Player 10').textContent)) return 'who waits for a team is wrong';
			const rows = await rpc('tdc_league_season_entrants', { p_league_season_id: cid() }), team = card().querySelector('[data-team]').dataset.team;
			await rpc('tdc_set_league_entrant', { p_entrant_id: rows.find((x) => x.display_name === 'Player 08').entrant_id, p_team_id: team });
			await rpc('tdc_set_league_entrants_status', { p_entrant_ids: [rows.find((x) => x.display_name === 'Player 07').entrant_id], p_status: 'suspended' });
			location.reload();`, { leaves: true, wait: 3000 }),
		step('on a team, off the list; suspended, grey with Paid alone', `
			const e = await open('interested'); if (e) return e;
			if (names() !== 'Player 07, Player 09, Player 10') return 'on no team: ' + names();
			if (!/1 of 4/.test(card().querySelector('[data-group=teams]').textContent)) return 'the team says ' + card().querySelector('[data-group=teams]').textContent;
			const sq = squares(); if (sq.length !== 3 || !sq[0].classList.contains('is-in') || !sq[1].classList.contains('is-waiting')) return 'the squares are ' + sq.map((q) => q.className).join(', ');
			tapAt(sq[0]); await sleep(600); const at = inSight('Cuemen'); if (at) return at;
			const s = line('Player 07');
			return s.classList.contains('is-out') && /Suspended/.test(s.textContent) && !s.querySelector('[data-choice]') && s.querySelector('.mg-quick-paid') ? null : 'the suspended row is ' + s.textContent;`, { shot: true }),
		step('a team’s screen and a player’s, Back to Entries', `
			card().querySelector('[data-team]').click(); if (!(await until(() => title() === 'Cuemen'))) return 'the team did not open';
			await sleep(600); card().querySelector('.mg-card-back').click(); if (!(await until(isList))) return 'Back from the team went to ' + title();
			await sleep(500); line('Player 07').querySelector('.mg-entry').click(); if (!(await until(() => title() === 'Suspended' && card().querySelector('[data-act=suspend]')))) return 'the suspended player opened ' + title();
			await sleep(500); card().querySelector('[data-act=suspend]').click(); if (!(await until(() => /suspension is lifted/.test(said())))) return 'not lifted: ' + said();
			card().querySelector('.mg-card-back').click(); if (!(await until(isList))) return 'Back went to ' + title();
			return on('Player 07', 'confirmed') ? null : 'Player 07 is not Confirmed again';`)
	]
};
