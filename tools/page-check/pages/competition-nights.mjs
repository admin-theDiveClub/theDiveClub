// A league's nights, run end to end on the competition page
// (docs/design/new-ui.md §3.3, §5.3, §5.6, §5.7, P4; docs/systems/competition.md,
// "A league's nights"), on the seed's second singles league (seed.mjs: "Page
// check nights …", six players, running, The Dive Club, first night today at
// 19:30), at /competition/?c=<season id>.
//
// As whoever runs it, every write made through the page and read back after
// the database's answer:
//   the night strip under the tiles (the season's nights from its dates,
//   tonight chosen); an earlier run's schedule cleared; the tables in use and
//   Tables a match on the Tables card; Make the schedule from Run the night
//   (five nights of three, each match on a table); the view switch (the
//   season's cross table, who has played whom); the night's card from a second
//   tap on its square (its rows, the night's own win condition); a swap by
//   dragging a place onto another; a match dragged onto the next night's
//   square; Start all; a score typed and one dragged on the squares, the lag,
//   Publish; the standings read again; on the next night a walkover and its
//   undo, a match's table, Add a match and Remove from the schedule, the
//   night's time; the last night removed; all of it read back after a reload.
// It clears the schedule first, so it runs again at the other width.
//
// As a player in the league: the strip and the night's matches, the cross
// table, and the night's card, the tables' and a match's opening locked, with
// none of the buttons that act (DECISIONS 8 Dec; competition-locked.mjs).
// Signed out (the season is visible to the public): the strip, the night's
// card locked, and no pairings on the page or on that card (supabase/tests/069:
// a stranger is not shown who plays whom).
//
// A mouse is played by pointer events sent to the page (the draw's drag takes
// a mouse that moves 6px; a finger's hold is the same code after it begins).
// Its pictures are plain ones (shot: true), as competition-run's.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const set = (sel, v) => { const el = typeof sel === 'string' ? $(sel) : sel; if (!el) throw new Error('nothing matches ' + sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
const card = () => $('dialog.mg-card[open]');
const title = () => (card() ? card().querySelector('h2').textContent : '');
const said = () => (card() ? card().querySelector('.status').textContent : '');
const pressSave = () => card().querySelector('.mg-card-save').click();
const close = async () => { if (card()) card().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(500); };
const button = (words, within) => [...(within || document).querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(words) && b.getClientRects().length);
const press = async (words, within) => { const b = button(words, within); if (!b) return 'no button "' + words + '"'; b.click(); await quiet(); return null; };
const asked = () => JSON.parse(sessionStorage.getItem('pc.dialogs') || '[]');
const pageSaid = () => $('#mg-status').textContent;
// The draw's stops, as a tournament's (UV, 20 Dec): Draw the season's cross table, Rounds the chosen night's matches
const stop = async (k) => { const b = $('#mg-rounds-view .mg-stops-stop[data-stop=' + k + ']'); if (!b) return 'no ' + k + ' stop over the matches'; if (b.getAttribute('aria-checked') !== 'true') { b.click(); await sleep(500); } return null; };
const view = async (v) => { $('#mg-entities .mg-view3-stop[data-view=' + v + ']').click(); await sleep(400); };
// The strip's squares, the chosen one, the ones holding matches, and the line under them
const squares = () => $$('#mg-nights .mg-night');
const chosen = () => $('#mg-nights .mg-night.is-chosen');
const line = () => $('#mg-nights .mg-nights-line').textContent;
const choose = async (i) => { const b = squares()[i]; if (!b) return 'no night ' + i; if (!b.classList.contains('is-chosen')) b.click(); await sleep(400); return chosen() === squares()[i] ? null : 'night ' + i + ' was not chosen'; };
const at = () => squares().indexOf(chosen());
// The chosen night's matches, and a match's two names
const boxes = () => $$('#mg-matches .mg-night-rounds .mg-match.has-sides');
const names = (b) => [...b.querySelectorAll('.mg-side-name')].map((x) => x.textContent.trim());
const scores = (b) => [...b.querySelectorAll('.mg-side-score')].map((x) => x.textContent.trim());
const openMatch = async (b) => { await close(); b.click(); return (await until(card, 3000)) ? null : 'the match card did not open'; };
const openNight = async () => { await close(); chosen().click(); return (await until(() => card() && card().querySelector('.mg-night-card'), 3000)) ? null : 'the night’s card did not open'; };
const row = (words) => [...card().querySelectorAll('.mg-entry-settings')].find((b) => b.querySelector('.person-name').textContent === words);
// A mouse: down on one element, moved, then over another and let go; whether the other showed as where it would land
const mid = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const mouse = (type, el, p) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, pointerId: 1, pointerType: 'mouse', button: 0, isPrimary: true }));
const drag = async (from, to) => {
	from.scrollIntoView({ block: 'center' }); await sleep(250);
	const a = mid(from);
	mouse('pointerdown', from, a);
	mouse('pointermove', document, { x: a.x + 12, y: a.y + 12 }); await sleep(60);
	if (!$('.mg-ghost')) { mouse('pointerup', document, a); return 'the drag did not begin'; }
	to.scrollIntoView({ block: 'center' }); await sleep(250);
	const b = mid(to);
	mouse('pointermove', document, b); await sleep(60);
	const lit = to.classList.contains('is-drop');
	mouse('pointerup', document, b);
	await quiet();
	return lit ? null : 'the place it was dragged to did not show as one to drop on';
};
// A match card's scores: a side's row of squares, its number box, and a finger on the row
const sqSide = (i) => [...card().querySelectorAll('.mg-sq-side')][i];
const sqRow = (i) => sqSide(i).querySelector('.mg-sq-set');
const sqBox = (i) => sqSide(i).querySelector('input[type=number]');
const sqScore = (i) => Number(sqBox(i).value);
const sqFilled = (i) => [...sqRow(i).children].filter((b) => /is-(live|in|off)\\b/.test(b.className)).length;
const sqPtr = (type, el, p) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, pointerId: 7, pointerType: 'touch', button: 0, isPrimary: true }));
const dragTo = async (i, a, b) => {
	const r = sqRow(i);
	sqPtr('pointerdown', r, mid(r.children[a - 1]));
	const d = Math.sign(b - a);
	for (let n = a; n !== b; n += d) { sqPtr('pointermove', window, mid(r.children[n + d - 1])); await sleep(15); }
	const bub = sqSide(i).querySelector('.mg-sq-bubble'), over = bub.hasAttribute('data-shown') ? bub.textContent : null;
	sqPtr('pointerup', window, mid(r.children[b - 1]));
	await sleep(40);
	return over;
};
const sqType = async (i, v) => { const el = sqBox(i); el.focus(); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); await sleep(40); el.dispatchEvent(new Event('change', { bubbles: true })); el.blur(); await sleep(80); };
const draftKept = async () => { await sleep(900); await quiet(); };   // a draft is kept a moment after the last change
// A tap that must open nothing: what it opened, if it did
const nothing = async (el, what) => { if (!el) return 'no ' + what + ' on the page'; el.click(); await sleep(500); if (!card()) return null; const t = title(); await close(); return 'a tap on ' + what + ' opened the ' + t + ' card'; };
// A tap that must open a locked card, holding none of what is listed: what is wrong, if anything (the card is left up when all is well)
const locks = async (el, what, not) => { await close(); if (!el) return 'no ' + what + ' on the page'; el.click(); const d = await until(card, 3000); if (!d) return 'a tap on ' + what + ' opened nothing'; await quiet(); const has = (not || []).find((x) => [...d.querySelectorAll('.mg-card-body ' + x)].some((n) => n.getClientRects().length)); const live = [...d.querySelectorAll('.mg-card-body :is(input, select, textarea, button)')].find((x) => !x.disabled && !x.closest('[hidden]') && !x.closest('[data-card-live]')); const bad = !d.classList.contains('is-locked') ? 'is not locked' : !d.querySelector('.mg-card-save').hidden ? 'shows Save' : has ? 'holds ' + has : live ? 'has a live control: ' + (live.textContent || live.className).trim().slice(0, 40) : null; if (bad) { const t = title(); await close(); return 'the ' + t + ' card a tap on ' + what + ' opened ' + bad; } return null; };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

// What every visitor sees the same: the strip under the tiles
const stripSteps = [
	{ name: 'banner open', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900, shot: true },
	step('the night strip, under the tiles', `
		if (!(await until(() => squares().length >= 5))) return squares().length + ' nights on the strip';
		const step = $('#mg-nights-step');
		if (!($('#mg-rules-step').compareDocumentPosition(step) & Node.DOCUMENT_POSITION_FOLLOWING) || !(step.compareDocumentPosition($('#mg-entities-step')) & Node.DOCUMENT_POSITION_FOLLOWING)) return 'the strip is not between the tiles and the players';
		// A league's fixtures, then the Tables card, above the players (UV, 9 Dec)
		const order = ['mg-nights-step', 'mg-matches-step', 'mg-tables-step', 'mg-entities-step'].map((id) => document.getElementById(id));
		if (!order.every((el, i) => !i || (order[i - 1].compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))) return 'the order is not strip, fixtures, tables, players: ' + [...document.querySelectorAll('.mg-page > .mg-step')].map((x) => x.id).join(', ');
		if (!squares()[0].classList.contains('is-tonight')) return 'the first night is not tonight’s: ' + squares()[0].className;
		if (squares()[0].getClientRects()[0].width < 20) return 'a night’s square is ' + squares()[0].getClientRects()[0].width + 'px wide';
		if (document.documentElement.scrollWidth > innerWidth + 1) return 'the page is wider than the screen';
		return /Running/.test($('.mg-sport.is-banner .mg-status').textContent) ? null : 'the status says ' + $('.mg-sport.is-banner .mg-status').textContent;`)
];

const director = [
	...stripSteps,
	step('an earlier run’s schedule cleared', `
		await until(() => $('#mg-matches .mg-matches-none') || boxes().length || $('#mg-matches .mg-robin'), 6000);
		if (/No schedule yet/.test($('#mg-matches').textContent)) return null;
		await stop('rounds');
		// A published score comes off on its match's card first (Clear result, Undo the walkover): the database keeps a schedule that holds a signed match
		for (let i = 0; i < squares().length; i++) {
			await choose(i);
			for (let guard = 0; guard < 8; guard++) {
				const b = boxes().find((x) => x.querySelector('.mg-side-score.is-won'));
				if (!b) break;
				const e = await openMatch(b); if (e) return e;
				const undo = card().querySelector('.mg-mc-hang button.is-on') || ((b) => b && !b.disabled ? b : null)(button('Clear result', card()));
				if (!undo) return 'a published match has no Clear result';
				undo.click(); await quiet();
				if (!(await until(() => card() && !card().querySelector('.mg-mc-hang button.is-on') && !card().querySelector('.mg-sq-side.is-won'), 8000))) return 'the result was not cleared: ' + said();   // settled, the winner's number green (ui-list 225)
				await close();
			}
		}
		await choose(0);
		$('#mg-matches').click();
		if (!(await until(() => card() && button('Clear the schedule', card())))) return 'Run the night has no Clear the schedule';
		button('Clear the schedule', card()).click(); await quiet();
		if (!(await until(() => !card()))) return 'the card stayed open: ' + said();
		if (!asked().some((q) => /Clear the whole schedule/.test(q))) return 'Clear was not asked first';
		return (await until(() => /No schedule yet/.test($('#mg-matches').textContent))) ? null : 'the schedule is still there: ' + $('#mg-matches').textContent.slice(0, 120);`),
	step('the tables in use, and Tables a match', `
		localStorage.removeItem('tdc.competition.league-cross');
		const tc = await until(() => { const s = $('#mg-tables-step'); return s && !s.hidden ? $('#mg-table-list') : null; }); if (!tc) return 'no tables card for whoever runs it';
		tc.click();
		if (!(await until(() => card() && button('Tables in use', card())))) return 'the Tables card did not open';
		button('Tables in use', card()).click();
		if (!(await until(() => card() && card().querySelector('#mg-tables-per')))) return 'Tables in use has no Tables a match';
		set('#mg-tables', '1-3');
		set('#mg-tables-per', '');
		pressSave(); await sleep(400);
		if (!/0 to 20/.test(said())) return 'no Tables a match was not refused: ' + said();
		set('#mg-tables-per', '1');
		pressSave(); await quiet();
		if (!(await until(() => card() && card().querySelector('#mg-table-3')))) return 'not back on the tables: ' + said();
		await close();
		return (await until(() => $$('#mg-table-list .mg-table-box').length === 3)) ? null : 'the tables card shows ' + $$('#mg-table-list .mg-table-box').length + ' tables';`),
	step('Make the schedule, from Run the night', `
		$('#mg-matches').click();
		if (!(await until(card))) return 'Run the night did not open';
		if (title() !== 'Run the night') return 'the card is titled ' + title();
		const uses = card().textContent;
		if (!/each pair meets once/.test(uses) || !/19:30/.test(uses) || !/tables 1-3, 1 a match/.test(uses)) return 'what the schedule will use is said as: ' + uses.slice(0, 300);
		const e = await press('Make the schedule', card()); if (e) return e;
		if (!(await until(() => !card()))) return 'the card stayed open: ' + said();
		await until(() => $('#mg-rounds-view') && !$('#mg-matches .mg-matches-bar').hidden);
		await stop('rounds');   // the schedule made, the draw shows as a tournament's: the night's matches are Rounds
		if (!(await until(() => boxes().length === 3))) return boxes().length + ' matches on the chosen night, not 3';
		if (at() !== 0) return 'the schedule did not open on tonight: night ' + at();
		if (!/19:30/.test(line()) || !/3 matches/.test(line())) return 'the line under the strip says ' + line();
		// Each match on a table of its own, said under its box before it is played (UV, 9 Dec: "show tables under each fixture card") and on its card
		const under = boxes().map((x) => (x.querySelector('.mg-match-table') || {}).textContent || '');
		if (new Set(under).size !== 3 || !under.every((x) => /^Table [123]$/.test(x))) return 'the tables under the boxes are ' + JSON.stringify(under);
		const tables = [];
		for (let i = 0; i < 3; i++) { const e = await openMatch(boxes()[i]); if (e) return e; tables.push((card().querySelector('.mg-mc-table-line') || {}).textContent || ''); }
		await close();
		if (new Set(tables).size !== 3 || !tables.every((x) => /^Table [123]\.$/.test(x))) return 'the matches’ tables are ' + JSON.stringify(tables);
		if (!/19:30/.test($('#mg-matches .mg-round-head').textContent)) return 'the night’s heading says ' + $('#mg-matches .mg-round-head').textContent;
		// Five nights of three: every pair of six once
		let n = 0;
		for (let i = 0; i < squares().length; i++) { await choose(i); n += boxes().length; if (i < 5 && boxes().length !== 3) return 'night ' + i + ' holds ' + boxes().length; if (i >= 5 && !/No matches on this night yet/.test($('#mg-matches').textContent)) return 'an empty night says ' + $('#mg-matches').textContent.slice(0, 100); }
		await choose(0);
		return n === 15 ? null : n + ' matches over the season, not 15';`, { shot: true }),
	step('the view switch: who has played whom', `
		const no = await stop('draw'); if (no) return no;
		const t = $('#mg-matches .mg-robin.is-league'); if (!t) return 'no cross table';
		if (t.querySelectorAll('tbody tr').length !== 6) return t.querySelectorAll('tbody tr').length + ' rows in the cross table';
		if ($('#mg-matches .mg-night-rounds')) return 'the night’s matches still show';
		return null;`, { shot: true }),
	step('and back to the night', `
		await stop('rounds');
		return boxes().length === 3 && !$('#mg-matches .mg-robin') ? null : 'the night’s matches did not come back';`),
	step('the night’s card, from a second tap on its square', `
		let e = await openNight(); if (e) return e;
		if (!/\\d/.test(title())) return 'the card is titled ' + title();
		for (const w of ['Date and time', 'Tables', 'Win condition', 'Discipline']) if (!row(w)) return 'no ' + w + ' row';
		if (!/the season’s/.test(row('Win condition').textContent) || !/the season’s/.test(row('Discipline').textContent)) return 'the rules rows say ' + row('Win condition').textContent + ' / ' + row('Discipline').textContent;
		if (!button('Start all (3 matches)', card())) return 'no Start all (3 matches)';
		if (!button('Add the match', card()) || !button('Remove night', card())) return 'no Add the match or Remove night';
		return $('#mg-night-venue') ? 'a venue is asked with one venue to choose from' : null;`, { shot: true }),
	step('the night’s own win condition: race to 3', `
		row('Win condition').click();
		if (!(await until(() => card().querySelector('tr[data-win=race_to]')))) return 'the win condition screen did not open';
		await sleep(500);
		card().querySelector('tr[data-win=race_to]').click();
		set('#mg-win-n', '3');
		pressSave(); await quiet();
		if (!(await until(() => card() && card().querySelector('.mg-night-card') && row('Win condition')))) return 'not back on the night: ' + said();
		if (!/this night’s own/.test(row('Win condition').textContent) || !/3/.test(row('Win condition').textContent)) return 'the row says ' + row('Win condition').textContent;
		await close();
		const head = $('#mg-matches .mg-round-head');
		return head.classList.contains('is-own') && /3/.test(head.textContent) ? null : 'the night’s heading does not show its own rule: ' + head.textContent;`),
	step('the heading over the matches opens the same card', `
		$('#mg-matches .mg-round-head').click();
		const ok = await until(() => card() && card().querySelector('.mg-night-card'), 3000);
		await close();
		return ok ? null : 'the heading did not open the night’s card';`),
	step('a swap: a place dragged onto another', `
		const [a, b] = boxes(), before = [names(a), names(b)];
		const e = await drag(a.querySelectorAll('.mg-side')[0], b.querySelectorAll('.mg-side')[1]); if (e) return e;
		if (!(await until(() => /swapped/.test(pageSaid())))) return 'the page says ' + pageSaid();
		const after = [names(boxes()[0]), names(boxes()[1])];
		if (after[0][0] !== before[1][1] || after[1][1] !== before[0][0]) return 'before ' + JSON.stringify(before) + ', after ' + JSON.stringify(after);
		return after[0][1] === before[0][1] && after[1][0] === before[1][0] ? null : 'the other two places moved: ' + JSON.stringify(after);`),
	step('a match dragged onto the next night’s square', `
		const m = boxes()[2], who = names(m).join(' v ');
		const e = await drag(m.querySelectorAll('.mg-side')[0], squares()[1]); if (e) return e;
		if (!(await until(() => /moved to/.test(pageSaid())))) return 'the page says ' + pageSaid();
		if (!(await until(() => boxes().length === 2))) return boxes().length + ' matches left tonight';
		if (!/2 matches/.test(line())) return 'the line says ' + line();
		await choose(1);
		if (boxes().length !== 4) return boxes().length + ' matches on the next night';
		if (!boxes().some((b) => names(b).join(' v ') === who)) return who + ' is not on the next night';
		await choose(0);
		return null;`, { shot: true }),
	step('Start all', `
		let e = await openNight(); if (e) return e;
		e = await press('Start all (2 matches)', card()); if (e) return e + ': ' + said();
		if (!(await until(() => /Started/.test(said())))) return 'the card says ' + said();
		if (button('Start all', card())) return 'Start all is still offered';
		await close();
		if (!boxes().every((b) => /^Table [123]$/.test((b.querySelector('.mg-match-table') || {}).textContent || ''))) return 'a match being played does not show its table';
		return boxes().every((b) => scores(b).join('-') === '0-0' && b.querySelectorAll('.mg-side-score.is-draft').length === 2) ? null : 'the matches do not show as started: ' + JSON.stringify(boxes().map(scores));`),
	step('a score typed, and the lag on its switch', `
		const b = boxes()[0], who = names(b);
		let e = await openMatch(b); if (e) return e;
		if (!(await until(() => $('#mg-mc-home') && card().querySelectorAll('.mg-sq-side').length === 2))) return 'the match card has no score boxes';
		if (sqRow(0).children.length !== 3 || sqRow(1).children.length !== 3) return 'not 3 squares a side under the night’s race to 3: ' + sqRow(0).children.length;
		if (!((b) => b && !b.disabled ? b : null)(button('W/O to ' + who[0], card())) || !((b) => b && !b.disabled ? b : null)(button('W/O to ' + who[1], card()))) return 'no two walkover buttons at 0-0';
		await sqType(0, 9); await sleep(300);
		if (sqScore(0) === 9) return '9 was taken in a race to 3';
		await sqType(0, 3); await draftKept();
		await sqType(1, 1); await draftKept();
		if (sqScore(0) !== 3 || sqScore(1) !== 1 || sqFilled(0) !== 3 || sqFilled(1) !== 1) return 'the score shows ' + sqScore(0) + '-' + sqScore(1) + ', squares ' + sqFilled(0) + '-' + sqFilled(1);
		if (((b) => b && !b.disabled ? b : null)(button('W/O to', card()))) return 'a walkover is still offered with a score typed';
		// The lag: the site's three-stop switch between the two names (UV, 8 Dec; ui-list 176); changed, and back to nobody (ui-list 209)
		const lagSel = () => card().querySelector('#mg-mc-lag');
		const lagAt = () => (lagSel() ? lagSel().value : null);
		const lagTap = (i) => { const w = lagSel().closest('.tdc-tri'), r = w.getBoundingClientRect(); w.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.height / 2 + i * (r.width - r.height) / 2, clientY: r.top + r.height / 2 })); };
		if (!lagSel() || !lagSel().closest('.tdc-tri') || lagAt()) return 'the lag is not the site’s switch at its middle: ' + lagAt();
		lagTap(2); await quiet();
		if (!(await until(() => card() && lagSel() && lagAt() === 'away'))) return 'the lag was not kept: ' + said();
		lagTap(1); await quiet();
		if (!(await until(() => card() && lagSel() && lagAt() === ''))) return 'the lag put back to the middle was not cleared: ' + said();
		lagTap(0); await quiet();
		if (!(await until(() => card() && lagSel() && lagAt() === 'home'))) return 'the lag did not change to the other player: ' + said();
		return null;`, { shot: true }),
	step('the match published from its card', `
		let e = await press('Publish', card()); if (e) return e + ': ' + said();
		if (!(await until(() => card() && card().querySelectorAll('.mg-sq-side').length === 2 && button('Publish', card()) && button('Publish', card()).disabled))) return 'not published: ' + said();
		if (!/is-in/.test(sqRow(0).children[0].className) || !/is-in/.test(sqRow(1).children[0].className)) return 'published, a frame won is not green (UV, 9 Dec)';
		// The lag stays on every card (ui-list 204), locked once published
		if (!card().querySelector('#mg-mc-lag') || !card().querySelector('#mg-mc-lag').disabled) return 'the lag can still be changed once published';
		await close();
		const now = boxes()[0];
		sessionStorage.setItem('pc.won', now.querySelectorAll('.mg-side')[0].dataset.key);
		sessionStorage.setItem('pc.lost', now.querySelectorAll('.mg-side')[1].dataset.key);
		return scores(now).join('-') === '3-1' && now.querySelector('.mg-side-score.is-won') && now.querySelectorAll('.mg-side')[1].classList.contains('is-lost') ? null : 'the box shows ' + scores(now).join('-');`, { shot: true }),
	step('a score dragged on the squares, and Publish', `
		const b = boxes()[1];
		let e = await openMatch(b); if (e) return e;
		if (!(await until(() => $('#mg-mc-home') && card().querySelectorAll('.mg-sq-side').length === 2))) return 'the match card has no score boxes';
		const over = await dragTo(1, 1, 3); await draftKept();
		if (over !== '3') return 'the number over the finger was ' + over;
		await dragTo(0, 1, 2); await draftKept();
		if (sqScore(0) !== 2 || sqScore(1) !== 3) return 'the score shows ' + sqScore(0) + '-' + sqScore(1);
		if (!/is-in/.test(sqRow(0).children[0].className)) return 'a frame won in a draft is not green';
		await close();
		if (scores(boxes()[1]).join('-') !== '2-3' || !boxes()[1].querySelector('.mg-side-score.is-draft')) return 'the draft does not show on the night: ' + scores(boxes()[1]).join('-');
		e = await openMatch(boxes()[1]); if (e) return e;
		if (!(await until(() => ((b) => b && !b.disabled ? b : null)(button('Publish', card()))))) return 'no Publish';
		e = await press('Publish', card()); if (e) return e;
		if (!(await until(() => card() && card().querySelector('.mg-sq-side.is-won')))) return 'not published: ' + said();
		await close();
		return scores(boxes()[1]).join('-') === '2-3' && boxes()[1].querySelectorAll('.mg-side')[0].classList.contains('is-lost') ? null : 'the box shows ' + scores(boxes()[1]).join('-');`),
	step('the standings read again', `
		await view('standings');
		if (!(await until(() => $$('.mg-standings-table tbody tr[data-key]').length === 6))) return $$('.mg-standings-table tbody tr[data-key]').length + ' rows in the standings';
		const keys = $$('.mg-standings-table tbody tr[data-key]').map((r) => r.dataset.key);
		const won = keys.indexOf(sessionStorage.getItem('pc.won')), lost = keys.indexOf(sessionStorage.getItem('pc.lost'));
		if (won < 0 || lost < 0) return 'the two who played are not in the standings';
		if (won > 1) return 'a winner is at place ' + (won + 1);
		return lost > won ? null : 'the loser is above the winner';`, { shot: true }),
	step('the cross table shows the two results', `
		await stop('draw');
		const t = $('#mg-matches .mg-robin.is-league'); if (!t) return 'no cross table';
		const text = t.textContent;
		await stop('rounds');
		return /3/.test(text) && /1/.test(text) ? null : 'the cross table says ' + text.slice(0, 200);`),
	step('the next night: a walkover and its undo', `
		let e = await choose(1); if (e) return e;
		const b = boxes()[0], who = names(b);
		e = await openMatch(b); if (e) return e;
		if (!((b) => b && !b.disabled ? b : null)(button('Start match', card()))) return 'no Start match on a match not started';
		e = await press('W/O to ' + who[1], card()); if (e) return e;
		const given = () => card().querySelector('.mg-mc-hang button.is-on');
		if (!(await until(() => card() && given() && given().textContent.includes(who[1])))) return 'the walkover is not shown on its card: ' + said();
		await close();
		if (scores(boxes()[0]).join(' ') !== '0 W/O') return 'the box shows ' + scores(boxes()[0]).join(' ');
		e = await openMatch(boxes()[0]); if (e) return e;
		if (!given()) return 'the walkover’s card is not green';
		given().click(); await quiet();
		if (!(await until(() => card() && $('#mg-mc-home') && !given()))) return 'the match is not back to just started: ' + said();
		if (!asked().some((q) => /Undo the walkover in/.test(q))) return 'the undo was not asked first';
		await close();
		return scores(boxes()[0]).join('-') === '0-0' ? null : 'the box shows ' + scores(boxes()[0]).join('-');`),
	step('a match’s table, on its card', `
		const b = boxes()[1];
		let e = await openMatch(b); if (e) return e;
		const picks = () => [...card().querySelectorAll('.mg-mc-tables .mg-size')];
		if (picks().length !== 4) return picks().length + ' table choices, not No table and three';
		picks()[0].click(); await quiet();
		if (!(await until(() => card() && /No table yet/.test(card().querySelector('.mg-mc-table-line').textContent)))) return 'No table was not kept: ' + said();
		picks()[3].click(); await quiet();
		// Table 3 may be another match's: the swap is asked, and answered yes
		if (!(await until(() => card() && /Table 3\\./.test(card().querySelector('.mg-mc-table-line').textContent)))) return 'table 3 was not kept: ' + said();
		e = await openMatch(boxes()[1]); if (e) return e;
		const kept = card().querySelector('.mg-mc-table-line').textContent;
		await close();
		return /Table 3\./.test(kept) ? null : 'opened again, the card says ' + kept;`),
	step('Add a match, then Remove from the schedule', `
		let e = await openNight(); if (e) return e;
		const home = $('#mg-night-home'), away = $('#mg-night-away');
		if (home.options.length !== 7 || away.options.length !== 7) return home.options.length + ' and ' + away.options.length + ' choices, not the six and a blank';
		e = await press('Add the match', card());
		if (!/Choose who is at home/.test(said())) return 'no home was not refused: ' + said();
		set(home, home.options[1].value); set(away, home.options[1].value);
		await press('Add the match', card());
		if (!/cannot play itself/.test(said())) return 'a side against itself was not refused: ' + said();
		set(away, '');
		await press('Add the match', card());
		if (!(await until(() => /Match added/.test(said())))) return 'the card says ' + said();
		await close();
		const bye = $('#mg-matches .mg-night-rounds .mg-match.is-bye');
		if (!bye) return 'the added bye does not show';
		e = await openMatch(bye); if (e) return e;
		if (!/has a bye/.test(card().textContent)) return 'the bye’s card says ' + card().textContent.slice(0, 100);
		e = await press('Remove from the schedule', card()); if (e) return e;
		if (!(await until(() => !card()))) return 'the card stayed open: ' + said();
		return $('#mg-matches .mg-night-rounds .mg-match.is-bye') ? 'the bye is still on the night' : boxes().length === 4 ? null : boxes().length + ' matches on the night';`),
	step('the night’s time', `
		let e = await openNight(); if (e) return e;
		row('Date and time').click();
		if (!(await until(() => $('#mg-night-time')))) return 'Date and time did not open';
		await sleep(500);
		set('#mg-night-time', '20:15');
		pressSave(); await quiet();
		if (!(await until(() => card() && card().querySelector('.mg-night-card') && /moved/.test(said())))) return 'not back on the night: ' + said();
		if (!/20:15/.test(row('Date and time').textContent)) return 'the row says ' + row('Date and time').textContent;
		await close();
		return /20:15/.test(line()) && /20:15/.test($('#mg-matches .mg-round-head').textContent) ? null : 'the line says ' + line();`),
	step('the last night removed', `
		let e = await choose(4); if (e) return e;
		if (boxes().length !== 3) return boxes().length + ' matches on the last night';
		e = await openNight(); if (e) return e;
		e = await press('Remove night', card()); if (e) return e;
		await until(() => !card(), 6000);
		await close();
		if (!asked().some((q) => /Remove 3 matches on/.test(q))) return 'Remove night was not asked first';
		await choose(4);
		return (await until(() => /No matches on this night yet/.test($('#mg-matches').textContent))) ? null : 'the night still holds ' + boxes().length;`),
	step('the tables under the matches', `
		await choose(1);
		const t = $$('#mg-table-list .mg-table-box');
		if (t.length !== 3) return t.length + ' tables';
		return /Player|\\w/.test(t[2].textContent) ? null : 'table 3 shows nobody';`, { shot: true }),
	{ name: 'reloaded', goto: (seed) => '/competition/?c=' + seed.nights_season_id },
	step('all of it read back', `
		if (!(await until(() => boxes().length === 2))) return boxes().length + ' matches tonight after a reload';
		if (at() !== 0) return 'the page did not open on tonight';
		if (scores(boxes()[0]).join('-') !== '3-1' || scores(boxes()[1]).join('-') !== '2-3') return 'the scores are ' + JSON.stringify(boxes().map(scores));
		if (boxes().some((b) => !b.querySelector('.mg-side-score.is-won'))) return 'a published score does not show its winner';
		const head = $('#mg-matches .mg-round-head');
		if (!head.classList.contains('is-own')) return 'the night’s own rule did not hold';
		await choose(1);
		if (boxes().length !== 4 || !/20:15/.test(line())) return 'the next night: ' + boxes().length + ' matches, ' + line();
		$('#mg-matches').click();
		if (!(await until(() => card() && title() === 'Run the night'))) return 'Run the night did not open';
		const t = card().textContent;
		await close();
		return /12 matches over 4 nights, 3 started/.test(t) && /Make the schedule again/.test(t) ? null : 'Run the night says ' + t.slice(0, 200);`, { shot: true })
];

const player = [
	...stripSteps,
	step('the night’s matches (Rounds)', `return stop('rounds');`),
	step('the night’s card, locked', `
		if (!(await until(() => boxes().length === 2))) return boxes().length + ' matches tonight';
		const e = await locks(chosen(), 'the chosen night', ['.mg-run-actions', '.btn-danger']); if (e) return e;
		if (button('Start all', card()) || button('Add a match', card())) return 'the night’s card offers a player ' + card().textContent.slice(0, 160);
		return null;`, { shot: true }),
	step('the night’s heading, the tables and a match: locked, nothing that acts', `
		let e = await locks($('#mg-matches .mg-round-head'), 'the night’s heading', ['.mg-run-actions']); if (e) return e;
		await close();
		e = await nothing($('#mg-matches'), 'the space round the matches'); if (e) return e;
		// The tables show to everybody, as a tournament's, and their card opens locked
		if ($$('#mg-table-list .mg-table-box').length !== 3) return $$('#mg-table-list .mg-table-box').length + ' tables shown to a player';
		e = await locks($('#mg-table-list'), 'the tables', ['.mg-run-actions']); if (e) return e;
		// A match: the one card, locked, its way to the match page live
		e = await locks(boxes()[0], 'a played match', ['.mg-run-actions', '.mg-mc-acts', '.mg-mc-hang']); if (e) return e;
		const go = card().querySelector('.mg-mc-open');
		if (!go || go.disabled) return 'a played match’s card has no way to its page';
		return null;`, { shot: true }),
	step('the match card closed', `await close(); return null;`),
	step('another night, and who has played whom', `
		let e = await choose(1); if (e) return e;
		if (boxes().length !== 4) return boxes().length + ' matches on the next night';
		e = await openMatch(boxes()[2]); if (e) return e;
		if (!/ vs /.test(card().textContent) || button('Start match', card()) || button('W/O', card()) || button('Remove', card())) return 'a match to come says ' + card().textContent.slice(0, 120);
		await close();
		await stop('draw');
		const ok = !!$('#mg-matches .mg-robin.is-league');
		await stop('rounds');
		return ok ? null : 'no cross table';`),
	step('a drag moves nothing', `
		await choose(0); await choose(1);
		const [a, b] = boxes(), before = JSON.stringify(boxes().map(names));
		const from = a.querySelectorAll('.mg-side')[0], to = b.querySelectorAll('.mg-side')[1];
		from.scrollIntoView({ block: 'center' }); await sleep(200);
		const p = mid(from), q = mid(to);
		mouse('pointerdown', from, p); mouse('pointermove', document, { x: p.x + 12, y: p.y + 12 }); await sleep(60);
		mouse('pointermove', document, q); await sleep(60); mouse('pointerup', document, q); await quiet();
		return JSON.stringify(boxes().map(names)) === before ? null : 'a player moved a place';`)
];

const signedOut = [
	...stripSteps,
	step('no pairings for a stranger', `
		if (!(await until(() => $('#mg-matches .mg-matches-none')))) return 'nothing said where the matches would be';
		if (!/Sign in to see who plays whom/.test($('#mg-matches').textContent)) return 'the page says ' + $('#mg-matches').textContent.slice(0, 120);
		if ($('#mg-matches .mg-match')) return 'a match shows to a stranger';
		return /match/.test(line()) ? null : 'the line under the strip says ' + line();`, { shot: true }),
	step('the night’s card for a stranger: locked, and nobody named', `
		const e = await locks(chosen(), 'the chosen night', ['.mg-run-actions', '.mg-match', '.btn-danger']); if (e) return e;
		const t = card().querySelector('.mg-card-body').textContent;
		return /Player [0-9]/.test(t) ? 'the night’s card names players to a stranger: ' + t.slice(0, 160) : null;`, { shot: true }),
	step('the night’s card closed', `await close(); return null;`),
	step('the standings, by display name', `
		await view('standings');
		return (await until(() => $$('.mg-standings-table tbody tr[data-key]').length === 6)) ? null : $$('.mg-standings-table tbody tr[data-key]').length + ' rows in the standings';`)
];

export default {
	path: (seed) => '/competition/?c=' + seed.nights_season_id,
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	dialogs: true,
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed, visitor) => (visitor === 'director' ? director : visitor === 'player' ? player : signedOut)
		.map((s) => (typeof s.goto === 'function' ? Object.assign({}, s, { goto: s.goto(seed) }) : s))
};
