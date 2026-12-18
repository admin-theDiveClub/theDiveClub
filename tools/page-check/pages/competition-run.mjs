// The tournament page run through as its director, every write made on the
// local copy (docs/design/competition-page.md; docs/systems/competition.md):
// an official refused on the blank page, said on its card; a tournament
// created from the blank page by its name's Save, then each
// banner card (date and time, venues and tables, an official, Recurring), each
// tile (win condition, discipline, format), the players (accounts added,
// walk-ins pasted, Paid, a remove, the entry settings), the draw (cleared,
// Shuffle and fill, the round started, a match scored and published, a
// walkover and its undo, a table, a round's own rule), the standings (a column
// added and removed), the status, and Make the next one with History. Each
// step reads back what the page shows after the database's answer. Every run
// makes new tournaments (named "Check run …"), so run it after a db reset
// and the seed, as the other checks. Director only: it writes (a new
// tournament each run, so it runs at both widths).
//
// The new UI's parts on the page (docs/design/new-ui.md §4, 7 Dec):
//   what can be tapped is shown once as the page opens (the blank page's parts)
//   Player over the draw (UV, 18 Dec): a prompt with nobody in focus, then the
//     leader's tiles, star and matches, as many rows as their matches tile
//   the settings that had no home, each saved and read back: When time runs
//     out (Win condition), Who breaks next and B&F needs the breaker
//     (Discipline), and Scores and approval on the Co-ordinators card
//     (Referee at every match, Scores entered by, Approval, Dispute window)
//   the places meter over the players and at the head of the list cards,
//     following every change, a tap on it opening the Entries card
//   a match's scores as squares beside the two number boxes, under every win
//     condition (race to, best of, fixed frames, timed, free play), each set
//     as that match's own on its card: typed, dragged (the number over the
//     finger), a number the win condition cannot take refused in words and
//     put back, the draft kept, then Publish (Publish greyed, every frame won green)
// A finger is played by pointer events sent to the page, as sandbox-parts does.
// Its pictures are plain ones (shot: true).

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
// A rule tree's card or button on the open card, and whether it is lit
const tb = (k) => card().querySelector('.mg-break[data-key="' + k + '"]');
const lit = (k) => !!tb(k) && tb(k).classList.contains('is-on');
// The places meter: its words (its label on the Entries card, where the summary over it says them), and its squares by state
const places = (root) => { const m = (root || $('#mg-entities')).querySelector('.mg-places'); return m ? { tag: m.tagName, words: (m.querySelector('.mg-sq-words') || { textContent: m.getAttribute('aria-label') }).textContent, n: (st) => m.querySelectorAll('.mg-sq-box.is-' + st).length, all: m.querySelectorAll('.mg-sq-box').length } : null; };
// A match card's scores: a side's row of squares, its number box, and a finger on the row
const sqSide = (i) => [...card().querySelectorAll('.mg-sq-side')][i];
const sqRow = (i) => sqSide(i).querySelector('.mg-sq-set');
const sqBox = (i) => sqSide(i).querySelector('input[type=number]');
const sqScore = (i) => Number(sqBox(i).value);
const sqFilled = (i) => [...sqRow(i).children].filter((b) => /is-(live|in|off)\\b/.test(b.className)).length;
const sqMid = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
const sqPtr = (type, el, p) => el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, clientX: p.x, clientY: p.y, pointerId: 7, pointerType: 'touch', button: 0, isPrimary: true }));
// A finger put down on square a of side i and moved to square b, then lifted; the number over it while it was down
const dragTo = async (i, a, b) => {
	const r = sqRow(i);
	sqPtr('pointerdown', r, sqMid(r.children[a - 1]));
	const d = Math.sign(b - a);
	for (let n = a; n !== b; n += d) { sqPtr('pointermove', window, sqMid(r.children[n + d - 1])); await sleep(15); }
	const bub = sqSide(i).querySelector('.mg-sq-bubble'), over = bub.hasAttribute('data-shown') ? bub.textContent : null;
	sqPtr('pointerup', window, sqMid(r.children[b - 1]));
	await sleep(40);
	return over;
};
const sqType = async (i, v) => { const el = sqBox(i); el.focus(); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); await sleep(40); };
const sqLeave = async (i) => { const el = sqBox(i); el.dispatchEvent(new Event('change', { bubbles: true })); el.blur(); await sleep(80); };
const sqWrong = (i) => sqBox(i).closest('.mg-sq-num').classList.contains('is-wrong');
const draftKept = async () => { await sleep(900); await quiet(); };   // a draft is kept a moment after the last change
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const NAME = 'Check run ' + new Date().toISOString().slice(5, 16).replace('T', ' ');
// A started match at 0-0 given its own win condition on its card, then its
// scores set as body says (the two rows, the two boxes), the draft kept and
// published at home-away: the squares then the winner's green and the
// loser's grey (no summary since 9 Dec, ui-list 204)
const scored = (name, rule, frames, minutes, n, body, home, away, extra) => step(name, `
	const m = [...$$('#mg-matches .mg-match.has-sides')].find((b) => b.querySelectorAll('.mg-side[data-key]').length === 2 && b.querySelectorAll('.mg-side-score.is-draft').length === 2 && [...b.querySelectorAll('.mg-side-score')].every((x) => x.textContent === '0'));
	if (!m) return 'no started match at 0-0';
	const names = [...m.querySelectorAll('.mg-side-name')].map((x) => x.textContent.trim());
	const placedBefore = $$('#mg-matches .mg-side[data-key]').length;
	m.click();
	if (!(await until(() => card() && $('#mg-mc-home')))) return 'the match card has no score boxes';
	// Its own win condition, on its screen of the card
	[...card().querySelectorAll('.mg-entry-settings')].pop().click();
	if (!(await until(() => card().querySelector('tr[data-win=${rule}]')))) return 'the win condition screen did not open';
	await sleep(500);
	card().querySelector('tr[data-win=${rule}]').click();
	${frames == null ? '' : "set('#mg-win-n', '" + frames + "');"}
	${minutes == null ? '' : "set('#mg-win-m', '" + minutes + "');"}
	pressSave(); await quiet();
	if (!(await until(() => card() && $('#mg-mc-home') && !card().querySelector('tr[data-win]') && card().querySelectorAll('.mg-sq-side').length === 2))) return 'not back on the match: ' + said();
	await sleep(600);
	if (sqRow(0).getAttribute('aria-hidden') !== 'true' || sqBox(0).getAttribute('aria-label') !== names[0]) return 'the number box is not the control a screen reader has';
	if (sqRow(0).children.length !== ${n} || sqRow(1).children.length !== ${n}) return 'not ${n} squares a side: ' + sqRow(0).children.length + ' and ' + sqRow(1).children.length;
	${body}
	await draftKept();
	if (sqScore(0) !== ${home} || sqScore(1) !== ${away}) return 'the boxes say ' + sqScore(0) + '-' + sqScore(1) + ', not ${home}-${away}';
	if (sqFilled(0) !== ${home} || sqFilled(1) !== ${away}) return 'the squares show ' + sqFilled(0) + '-' + sqFilled(1) + ', not ${home}-${away}';
	if (!/is-in/.test(sqRow(0).children[0].className)) return 'a frame won in a draft is not green';
	// The lag: the site's three-stop switch between the two names (UV, 8 Dec; ui-list 176), kept; put back to the middle, nobody (ui-list 209)
	const lagSel = () => card().querySelector('#mg-mc-lag');
	const lagAt = () => (lagSel() ? lagSel().value : null);
	const lagTap = (i) => { const w = lagSel().closest('.tdc-tri'), r = w.getBoundingClientRect(); w.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.height / 2 + i * (r.width - r.height) / 2, clientY: r.top + r.height / 2 })); };
	if (!lagSel() || !lagSel().closest('.tdc-tri') || card().querySelector('.mg-mc-lag .mg-tw, .mg-mc-lag .mg-size')) return 'the lag is not the site’s switch';
	if (!card().querySelector('.mg-sq-scores > .mg-mc-lag-box #mg-mc-lag') || card().querySelector('.mg-mc-lag-name')) return 'the lag is not between the names, without names of its own';
	if (!lagAt()) {
		lagTap(2); await quiet();
		if (!(await until(() => card() && lagSel() && lagAt() === 'away'))) return 'the lag was not kept: ' + said();
		lagTap(1); await quiet();
		if (!(await until(() => card() && lagSel() && lagAt() === ''))) return 'the lag put back to the middle was not cleared: ' + said();
		lagTap(2); await quiet();
		if (!(await until(() => card() && lagSel() && lagAt() === 'away'))) return 'the lag was not kept again: ' + said();
	}
	const e = await press('Publish', card()); if (e) return e + ': ' + said();
	if (!(await until(() => card() && card().querySelectorAll('.mg-sq-side').length === 2 && button('Publish', card()) && button('Publish', card()).disabled))) return 'not published: ' + said();
	if (!/is-in/.test(sqRow(0).children[0].className) || !/is-in/.test(sqRow(1).children[0].className)) return 'published, a frame won is not green (UV, 9 Dec): ' + sqRow(0).children[0].className + ' / ' + sqRow(1).children[0].className;
	if (!button('Publish', card()).disabled) return 'Publish is not greyed once published';
	await close();
	if (!$$('#mg-matches .mg-side-score.is-won').length) return 'no winner shown on the draw';
	// The database moved the winner on (tdc_resolve_draw): one more place filled
	return $$('#mg-matches .mg-side[data-key]').length > placedBefore ? null : 'the winner did not move on: ' + placedBefore + ' places filled before, ' + $$('#mg-matches .mg-side[data-key]').length + ' after';`, extra);

export default {
	path: '/competition/',
	db: 'local',
	as: ['director'],
	dialogs: true,
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: () => [
		// What can be tapped, shown once as the page opens (new-ui.md §7 item 5):
		// the blank page's banner parts and tiles, for whoever is making it
		step('what can be tapped was shown as the page opened', `
			const n = Number($('.mg-page').dataset.tapCue || 0);
			if (n < 10) return 'only ' + n + ' parts were shown as ones to tap';
			if (!(await until(() => !$('.mg-tap-cue'), 4000))) return 'the outline did not go';
			const t = $('#mg-rules .mg-rule');
			t.classList.add('mg-tap-cue');
			const a = getComputedStyle(t).animationName, o = getComputedStyle(t).outlineStyle;
			t.classList.remove('mg-tap-cue');
			const still = matchMedia('(prefers-reduced-motion: reduce)').matches;   // --still: it stands, and does not pulse
			return a === (still ? 'none' : 'mg-tap-cue') && o === 'solid' ? null : 'the cue is not a pulsing outline: ' + a + ', ' + o;`),
		// Before it is saved: an official cannot be added, and the card says why (UV, 6 Dec)
		step('no official before it is saved', `
			if (location.search.includes('c=')) return 'the blank page already had a tournament';
			let e = await part('.mg-directors'); if (e) return e;
			if (!(await until(() => $('#mg-official-role') && $('#mg-official-role').options.length))) return 'the roles never came';
			set('#mg-official-search', 'Player 05');
			const hit = await until(() => [...card().querySelectorAll('.pick-result')].find((b) => /Player 05/.test(b.textContent))); if (!hit) return 'Player 05 was not found';
			hit.click();
			card().querySelector('.mg-add-go').click();
			await quiet();
			const words = said();
			await close();
			return /saving its name creates it, then it can have co-ordinators/.test(words) ? null : 'the card said: ' + words;`, { shot: true }),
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
			e = await save(); if (e) return e;
			if (!/The Dive Club/.test(banner())) return 'the banner says ' + banner();
			// The tables, on their own card under the draw (UV, 5 Dec)
			const tc = await until(() => { const s = $('#mg-tables-step'); return s && !s.hidden ? $('#mg-table-list') : null; }); if (!tc) return 'no tables card for the director';
			if (!/No tables yet/.test(tc.textContent)) return 'the tables card says ' + tc.textContent;
			tc.click();
			if (!(await until(() => card() && button('Tables in use', card())))) return 'the Tables card did not open';
			button('Tables in use', card()).click();
			if (!(await until(() => card() && card().querySelector('#mg-tables')))) return 'Tables in use did not open';
			set('#mg-tables', '1-4');
			pressSave(); await quiet();
			if (!(await until(() => card() && card().querySelector('#mg-table-4')))) return 'not back on the tables: ' + said();
			await close();
			return (await until(() => $$('#mg-table-list .mg-table-box').length === 4)) ? null : 'the tables card shows ' + $$('#mg-table-list .mg-table-box').length + ' tables';`),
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
		// Scores and approval, a screen of the Co-ordinators card with its own Save (new-ui.md §3.8)
		step('scores and approval: each setting saved and read back', `
			const openApproval = async () => {
				let e = await part('.mg-directors'); if (e) return e;
				const go = await until(() => card().querySelector('.mg-approval-open')); if (!go) return 'no Scores and approval on the Co-ordinators card';
				go.click();
				return (await until(() => card().querySelector('.mg-approval .mg-sq-ladder') && !card().querySelector('.mg-officials'))) ? null : 'the approval screen did not open';
			};
			const rung = (k) => card().querySelector('.mg-sq-rung[data-key=' + k + ']');
			const chip = (h) => card().querySelector('.mg-break[data-key=dispute_window_hours] button[data-value="' + h + '"]');
			const read = () => ({ ref: lit('referee_required'), by: (card().querySelector('.mg-sq-rung[aria-checked=true]') || {}).dataset.key, ap: ['none', 'dispute_window', 'coordinator_approval', 'both'].filter((m) => lit('ap:' + m)).join(','),
				hours: [...card().querySelectorAll('.mg-break[data-key=dispute_window_hours] button.is-on')].map((b) => b.dataset.value).join(','), shut: chip(48).disabled });
			let e = await openApproval(); if (e) return e;
			await sleep(500);
			let r = read();
			if (r.ref || r.by !== 'players' || r.ap !== 'dispute_window' || r.hours !== '48' || r.shut) return 'not the defaults to start: ' + JSON.stringify(r);
			if (!card().querySelector('.mg-card-save') || card().querySelector('.mg-card-save').hidden) return 'the approval screen has no Save';
			// No approval: the window's chips shut
			tb('ap:none').click();
			if (!chip(48).disabled) return 'the dispute window is open with no approval';
			tb('referee_required').click(); rung('referee').click(); tb('ap:both').click(); chip(12).click();
			if ([...card().querySelectorAll('.mg-sq-rung.is-on')].map((b) => b.dataset.key).join(',') !== 'referee,td_only') return 'the ladder does not fill the role chosen and every one above it';
			pressSave(); await quiet();
			if (!(await until(() => card() && card().querySelector('.mg-officials') && /Scores and approval saved/.test(said())))) return 'not back on the people, saved: ' + said();
			const line = card().querySelector('.mg-approval-open').textContent;
			if (!/Referee at every match/.test(line) || !/Referee and above/.test(line) || !/12h/.test(line)) return 'the row says ' + line;
			await close();
			e = await openApproval(); if (e) return e;
			await sleep(500);
			r = read();
			if (!r.ref || r.by !== 'referee' || r.ap !== 'both' || r.hours !== '12') return 'not read back: ' + JSON.stringify(r);
			// The other two approvals and the other chips, then back as it was for the rest of the run
			tb('ap:coordinator_approval').click(); rung('scorer').click();
			pressSave(); await quiet();
			if (!(await until(() => card() && card().querySelector('.mg-officials') && /saved/.test(said())))) return 'the second save: ' + said();
			await close();
			e = await openApproval(); if (e) return e;
			await sleep(500);
			r = read();
			if (r.by !== 'scorer' || r.ap !== 'coordinator_approval' || !r.shut) return 'not read back the second time: ' + JSON.stringify(r);
			tb('referee_required').click(); rung('players').click(); tb('ap:dispute_window').click(); chip(48).click();
			pressSave(); await quiet();
			if (!(await until(() => card() && card().querySelector('.mg-officials') && /saved/.test(said())))) return 'the third save: ' + said();
			await sleep(700);
			// Back, with nothing kept: the people again
			card().querySelector('.mg-approval-open').click();
			if (!(await until(() => card().querySelector('.mg-approval') && !card().querySelector('.mg-officials')))) return 'the approval screen did not open again';
			await sleep(500);
			r = read();
			if (r.ref || r.by !== 'players' || r.ap !== 'dispute_window' || r.hours !== '48') return 'not back as it was: ' + JSON.stringify(r);
			tb('ap:none').click();
			card().querySelector('.mg-card-back').click();
			if (!(await until(() => card().querySelector('.mg-officials') && !card().querySelector('.mg-approval')))) return 'Back did not go back to the people';
			await sleep(500);
			const still = card().querySelector('.mg-approval-open').textContent;
			await close();
			return /Open to dispute/.test(still) ? null : 'Back kept a change: ' + still;`, { shot: true }),
		// The tiles' cards
		// When time runs out, on the Win condition card's Timing tree (new-ui.md §3.8): open while there is a match clock
		step('when time runs out: saved and read back', `
			const te = (k) => tb('te:' + k);
			let e = await tile('win'); if (e) return e;
			if (!tb('max_match_minutes') || !/No match clock/.test(tb('max_match_minutes').textContent)) return 'the Timing tree does not say there is no match clock: ' + (tb('max_match_minutes') || {}).textContent;
			if (!te('stop_immediately').disabled || !te('finish_current_frame').disabled) return 'When time runs out is open with no match clock';
			card().querySelector('tr[data-win=timed]').click();
			set('#mg-win-m', '30');
			if (!/30m/.test(tb('max_match_minutes').textContent)) return 'the tree’s match clock does not follow the card’s: ' + tb('max_match_minutes').textContent;
			if (te('stop_immediately').disabled) return 'When time runs out stayed shut with a match clock';
			if (!lit('te:finish_current_frame')) return 'Finish the current frame is not the choice to start';
			te('stop_immediately').click();
			e = await save(); if (e) return e;
			const t = $('#mg-rules .mg-rule[data-rule=win]').textContent;
			if (!/30m/.test(t)) return 'the tile says ' + t;
			e = await tile('win'); if (e) return e;
			if (!lit('te:stop_immediately') || lit('te:finish_current_frame')) return 'Stop play at once was not read back';
			te('finish_current_frame').click();
			e = await save(); if (e) return e;
			e = await tile('win'); if (e) return e;
			const back = lit('te:finish_current_frame');
			te('stop_immediately').click();
			e = await save(); if (e) return e;
			return back ? null : 'Finish the current frame was not read back';`),
		step('win condition: best of 7', `
			let e = await tile('win'); if (e) return e;
			card().querySelector('tr[data-win=best_of]').click();
			set('#mg-win-n', '7');
			e = await save(); if (e) return e;
			const t = $('#mg-rules .mg-rule[data-rule=win]').textContent;
			if (!(/Best/i.test(t) && /7/.test(t))) return 'the tile says ' + t;
			// No clock now: When time runs out shut, and what was chosen still kept under it
			e = await tile('win'); if (e) return e;
			if (!tb('te:stop_immediately').disabled) return 'When time runs out is open on a best of 7';
			card().querySelector('tr[data-win=timed]').click();
			const keptChoice = lit('te:stop_immediately');
			await close();
			return keptChoice ? null : 'the choice kept under a timed match was lost when the win condition changed';`),
		step('discipline: 9-ball', `
			let e = await tile('discipline'); if (e) return e;
			card().querySelector('.mg-discipline[data-discipline="9ball"]').click();
			e = await save(); if (e) return e;
			const t = $('#mg-rules .mg-rule[data-rule=discipline]').textContent;
			if (!/9/.test(t)) return 'the tile says ' + t;
			// The match rules on the same card (UV, 5 Dec), kept in the tournament's rules
			e = await tile('discipline'); if (e) return e;
			tb('track_breaks').click(); tb('break_finish').click();
			e = await save(); if (e) return e;
			// Draws and Timing on the Win condition card (UV, 5 Dec)
			e = await tile('win'); if (e) return e;
			tb('shot_clock_enabled').click();
			e = await save(); if (e) return e;
			e = await tile('discipline'); if (e) return e;
			const kept = ['track_breaks', 'break_finish', 'reverse_bf'].filter((k) => !tb(k).classList.contains('is-on'));
			await close();
			e = await tile('win'); if (e) return e;
			if (!tb('shot_clock_enabled').classList.contains('is-on')) kept.push('shot_clock_enabled');
			await close();
			return kept.length ? 'not kept: ' + kept.join(', ') : null;`),
		// Who breaks next and B&F needs the breaker, on the Discipline card's Breaks tree (new-ui.md §3.8)
		step('who breaks next and B&F needs the breaker: saved and read back', `
			const next = (v) => card().querySelector('.mg-break[data-key=break_determination] button[data-value=' + v + ']');
			const chosen = () => [...card().querySelectorAll('.mg-break[data-key=break_determination] button.is-on')].map((b) => b.dataset.value).join(',');
			let e = await tile('discipline'); if (e) return e;
			if (chosen() !== 'alternate') return 'Who breaks next does not start on Alternate: ' + chosen();
			if (!lit('break_finish_requires_breaker')) return 'B&F needs the breaker is not on to start, with B&F on';
			const all = ['alternate', 'winner_breaks', 'loser_breaks', 'by_schedule', 'lag_each_frame'].filter((v) => !next(v));
			if (all.length) return 'no choice for ' + all.join(', ');
			next('winner_breaks').click(); tb('break_finish_requires_breaker').click();
			e = await save(); if (e) return e;
			e = await tile('discipline'); if (e) return e;
			if (chosen() !== 'winner_breaks' || lit('break_finish_requires_breaker')) return 'not read back: ' + chosen() + ', needs the breaker ' + lit('break_finish_requires_breaker');
			// Each other choice kept in turn
			for (const v of ['loser_breaks', 'by_schedule', 'lag_each_frame', 'alternate']) {
				next(v).click();
				e = await save(); if (e) return v + ': ' + e;
				e = await tile('discipline'); if (e) return e;
				if (chosen() !== v) return v + ' was not read back: ' + chosen();
			}
			// Record who breaks off: the choice and the cards under it shut
			tb('track_breaks').click();
			const shut = next('winner_breaks').disabled && tb('break_finish_requires_breaker').disabled;
			tb('track_breaks').click(); tb('break_finish').click(); tb('break_finish_requires_breaker').click();
			e = await save(); if (e) return e;
			e = await tile('discipline'); if (e) return e;
			const on = lit('break_finish_requires_breaker') && lit('break_finish');
			await close();
			return !shut ? 'with Record who breaks off, the choices under it stayed open' : on ? null : 'B&F needs the breaker was not read back on';`, { shot: true }),
		step('format: double elimination, then single with third place', `
			// The formats are the tree's cards (UV, 9 Dec): a tap chooses one, its own cards under it
			const fmtCard = (k) => card().querySelector('button.mg-break[data-key="fmt:' + k + '"]');
			let e = await tile('format'); if (e) return e;
			if (!fmtCard('double_elimination')) return 'no Double elimination card on the Format card';
			fmtCard('double_elimination').click();
			if (!(await until(() => card().querySelector('button.mg-break[data-key="fin:grand_final"]')))) return 'Double Life did not come under Double elimination';
			e = await save(); if (e) return e;
			let t = $('#mg-rules .mg-rule[data-rule=format]').textContent;
			if (!/Double/.test(t)) return 'the tile says ' + t;
			e = await tile('format'); if (e) return e;
			if (!fmtCard('double_elimination').classList.contains('is-on')) return 'Double elimination was not read back chosen';
			fmtCard('single_elimination').click();
			const third = await until(() => card().querySelector('button.mg-break[data-key=third_place]'));
			if (!third) return 'Third-place playoff did not come under Single elimination';
			if (!third.classList.contains('is-on')) third.click();
			e = await save(); if (e) return e;
			t = $('#mg-rules .mg-rule[data-rule=format]').textContent;
			return /Single/.test(t) ? null : 'the tile says ' + t;`),
		// The players
		step('fifteen accounts added, Interested, and confirmed beside their names', `
			$('.mg-entity-list[data-list=confirmed]').click();
			if (!(await until(card))) return 'the Entries card did not open';
			for (const n of ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12', '13', '14', '15']) {
				set('#mg-entry-search', 'Player ' + n);
				const hit = await until(() => [...card().querySelectorAll('.pick-result')].find((b) => b.textContent.includes('Player ' + n)));
				if (!hit) return 'Player ' + n + ' was not found';
				hit.click();
				await quiet();
				if (!(await until(() => card().querySelector('.mg-entry-rows').textContent.includes('Player ' + n)))) return 'Player ' + n + ' did not join the list: ' + said();
				// Added Interested (UV, 15 Dec); confirmed by the button beside them, where they stay
				const mine = () => [...card().querySelectorAll('.mg-entry-line')].find((l) => l.querySelector('.person-name').textContent === 'Player ' + n);
				if (!mine().querySelector('[data-choice=interested]').classList.contains('is-on')) return 'Player ' + n + ' was not added Interested';
				mine().querySelector('[data-choice=confirmed]').click();
				await quiet();
				if (!(await until(() => mine().querySelector('[data-choice=confirmed]').classList.contains('is-on')))) return 'Player ' + n + ' was not confirmed: ' + said();
			}
			// The places at the card's head follow each one added
			const head = await until(() => { const h = places(card()); return h && /15 confirmed/.test(h.words) ? h : null; }) || places(card());
			return head && /0 interested · 15 confirmed/.test(head.words) && head.n('in') === 15 && head.n('open') === 1 ? null : 'the card’s places say ' + (head ? head.words + ' (' + head.n('in') + ' in)' : 'nothing');`),
		step('two walk-ins pasted, Interested', `
			set('#mg-entry-paste', 'Walk One\\n2. Walk Two');
			card().querySelector('.mg-paste .mg-add-go').click();
			await quiet();
			if (!(await until(() => /Added 2 walk-ins/.test(said())))) return 'the card says ' + said();
			if (!(await until(() => { const h = places(card()); return h && /2 interested · 15 confirmed/.test(h.words); }))) return 'the card’s places say ' + ((places(card()) || {}).words || 'nothing');
			await close();
			if (!(count('interested') === 2 && count('confirmed') === 15)) return 'Interested ' + count('interested') + ', Confirmed ' + count('confirmed');
			// The places over the players: the confirmed green, the interested a green outline, a dotted square for no limit
			const p = places();
			if (!p) return 'no places over the players';
			if (!/2 interested · 15 confirmed/.test(p.words) || p.n('in') !== 15 || p.n('waiting') !== 2 || p.n('open') !== 1 || p.all !== 18) return 'the places say ' + p.words + ': ' + p.n('in') + ' in, ' + p.n('waiting') + ' waiting, ' + p.n('open') + ' open of ' + p.all;
			const m = $('#mg-entities .mg-places');
			if (!(m.compareDocumentPosition($('#mg-entities .mg-entity-sides')) & Node.DOCUMENT_POSITION_FOLLOWING)) return 'the places are not above the players';
			// A tap on them is the page's: the Entries card, for whoever runs it
			if (p.tag !== 'BUTTON') return 'the places are not a button for whoever runs it';
			m.click();
			if (!(await until(() => card() && card().querySelector('#mg-entry-search') && card().querySelector('h2').textContent === 'Entries'))) return 'a tap on the places did not open the Entries card';
			await close();
			return null;`, { shot: true }),
		step('a walk-in paid stays where they are, then is moved to Confirmed still paid; the other removed', `
			$('.mg-entity-list[data-list=interested]').click();
			if (!(await until(card))) return 'the Entries card did not open';
			let row = [...card().querySelectorAll('.mg-entry')].find((b) => /Walk One/.test(b.textContent)); if (!row) return 'Walk One is not on the card';
			row.click();
			if (!(await until(() => $('#mg-entry-paid')))) return 'Walk One’s card did not open';
			await sleep(500);
			// Paid moves nobody (UV, 8 Dec: the player's own screen as the quick buttons)
			$('#mg-entry-paid').click();
			await quiet();
			if (!$('#mg-entry-paid').checked) return 'Paid did not take: ' + said();
			if (count('interested') !== 2 || /Confirmed/.test(card().querySelector('h2').textContent)) return 'Paid moved Walk One: Interested ' + count('interested') + ', the card ' + card().querySelector('h2').textContent;
			// The move is its own button, and leaves Paid on
			let e0 = await press('Move to Confirmed', card()); if (e0) return e0;
			if (!(await until(() => /moved to Confirmed/.test(said())))) return 'the card says ' + said();
			if (/Paid taken off/.test(said()) || !$('#mg-entry-paid').checked) return 'the move took Paid off';
			await close();
			$('.mg-entity-list[data-list=interested]').click();
			if (!(await until(card))) return 'the Entries card did not open again';
			row = [...card().querySelectorAll('.mg-entry')].find((b) => /Walk Two/.test(b.textContent)); if (!row) return 'Walk Two is not on the card';
			row.click();
			await sleep(600);
			const e = await press('Remove', card()); if (e) return e;
			await until(() => !/Walk Two/.test(card().textContent));
			await close();
			return count('interested') === 0 && count('confirmed') === 16 ? null : 'Interested ' + count('interested') + ', Confirmed ' + count('confirmed');`),
		// The maximum is the Format card's (UV, 8 Dec: "The max players in a tournament should be set on the format pop-up"; ui-list 190)
		step('the maximum, on the Format card: kept and read back', `
			let e = await tile('format'); if (e) return e;
			if (!$('#mg-format-max')) return 'no Maximum entrants on the Format card';
			if ($('#mg-format-max').value !== '') return 'a new tournament has a maximum: ' + $('#mg-format-max').value;
			set('#mg-format-max', '32');
			e = await save(); if (e) return e;
			e = await tile('format'); if (e) return e;
			const kept = $('#mg-format-max').value, chip = card().querySelector('.mg-format-max button.mg-chip.is-on');
			const fmt = (card().querySelector('button.mg-break.is-on[data-key^="fmt:"]') || { dataset: {} }).dataset.key;
			const third = card().querySelector('button.mg-break[data-key=third_place]');
			await close();
			if (!chip || chip.dataset.value !== '32') return 'the chip lit for the maximum is ' + (chip ? chip.dataset.value : 'none');
			if (!third || !third.classList.contains('is-on')) return 'Third-place playoff was not read back on';
			return kept === '32' && fmt === 'fmt:single_elimination' ? null : 'read back: maximum ' + kept + ', format ' + fmt;`),
		step('Visible to public, on the Status card', `
			let e = await part('.mg-status'); if (e) return e;
			tick('#mg-set-listed', true);
			e = await save(); if (e) return e;
			e = await part('.mg-status'); if (e) return e;
			const kept = $('#mg-set-listed').checked; await close();
			return kept ? null : 'it was not kept';`),
		step('entry settings', `
			$('.mg-entity-list[data-list=confirmed]').click();
			if (!(await until(card))) return 'the Entries card did not open';
			card().querySelector('.mg-entry-settings').click();
			if (!(await until(() => $('#mg-set-fee')))) return 'the entry settings did not open';
			await sleep(500);
			if ($('#mg-set-max')) return 'the maximum is still on Entry settings';
			set('#mg-set-mode', 'interested');
			pressSave();
			await quiet();
			if (!(await until(() => /Entry settings saved/.test(said())))) return 'the card says ' + said();
			const t = card().querySelector('.mg-entry-settings').textContent;
			const head = await until(() => { const h = places(card()); return h && /16\/32 confirmed/.test(h.words) ? h : null; }, 3000);
			await close();
			if (/Up to/.test(t)) return 'the settings say ' + t;
			// With a maximum the places are its squares: 16 confirmed, 16 free, smaller past 16
			const p = places();
			if (!p || !/0 interested · 16\/32 confirmed/.test(p.words) || p.all !== 32 || p.n('in') !== 16 || p.n('free') !== 16) return 'the places say ' + (p ? p.words + ' in ' + p.all + ' squares' : 'nothing');
			if (!head || !/16\/32 confirmed/.test(head.words)) return 'the card’s places did not follow the maximum: ' + (head ? head.words : 'none');
			if (!$('#mg-entities .mg-places').classList.contains('is-mid')) return 'thirty-two places are not drawn smaller';
			const line = ($('#mg-entities .mg-enter-info') || {}).textContent || '';
			return /16 places left/.test(line) ? null : 'the entry button lost its places left line: ' + line;`, { shot: true }),
		// The quick buttons beside each entry (UV, 8 Dec; ui-list 192): one of
		// Withdrawn, Interested, Confirmed on; Paid yellow and moving nobody; the
		// name still opens the entry's own screen. Left as it was found
		step('quick buttons on the Entries card: the row stays where it is', `
			const WHO = 'Player 15';
			const openList = async (list) => { await close(); $('.mg-entity-list[data-list=' + list + ']').click(); return (await until(() => card() && card().querySelector('#mg-entry-search'))) ? null : 'the ' + list + ' card did not open'; };
			const line = () => [...card().querySelectorAll('.mg-entry-line')].find((l) => l.querySelector('.person-name').textContent === WHO);
			const q = (k) => line() && line().querySelector(k === 'paid' ? '.mg-quick-paid' : '.mg-quick [data-choice=' + k + ']');
			const on = (k) => !!q(k) && q(k).classList.contains('is-on');
			const shown = () => ['withdrawn', 'interested', 'confirmed'].filter(on).join(' ');
			const tap = async (k) => { q(k).click(); await quiet(); };
			let e = await openList('confirmed'); if (e) return e;
			if (!line()) return WHO + ' has no row with quick buttons';
			if (card().querySelectorAll('.mg-entry-line').length !== card().querySelectorAll('.mg-entry-rows .mg-entry').length) return 'not every row has its quick buttons';
			if (shown() !== 'confirmed' || on('paid')) return 'on the Entries card ' + WHO + ' shows ' + shown() + (on('paid') ? ', paid' : '');
			// Paid: yellow, and nobody moves
			await tap('paid');
			if (!(await until(() => on('paid')))) return 'Paid did not take: ' + said();
			const probe = document.createElement('i'); probe.style.color = 'var(--color-warning)'; card().append(probe);
			const yellow = getComputedStyle(probe).color; probe.remove();
			if (getComputedStyle(q('paid')).color !== yellow || getComputedStyle(q('paid')).borderTopColor !== yellow) return 'Paid is not yellow when on';
			if (shown() !== 'confirmed') return 'Paid moved ' + WHO + ' to ' + shown();
			// The one chosen again does nothing; another moves them, Paid kept
			await tap('confirmed');
			if (shown() !== 'confirmed') return 'Confirmed tapped again turned it off';
			const at = () => [...card().querySelectorAll('.mg-entry-line')].indexOf(line()), was = at();
			await tap('interested');
			if (!(await until(() => shown() === 'interested'))) return WHO + ' shows ' + (line() ? shown() : 'no row') + ': ' + said();
			if (!/moved to Interested/.test(said())) return 'the card says ' + said();
			if (at() !== was) return WHO + ' went from row ' + was + ' to ' + at();
			if (!on('paid')) return 'a move took Paid off';
			if (count('interested') !== 1 || count('confirmed') !== 15) return 'Interested ' + count('interested') + ', Confirmed ' + count('confirmed');
			// The name still opens their own screen
			line().querySelector('.mg-entry').click();
			if (!(await until(() => $('#mg-entry-paid')))) return 'the name did not open ' + WHO + '’s own screen';
			// Back as they were: Confirmed, not paid
			e = await openList('interested'); if (e) return e;
			await tap('paid');
			if (!(await until(() => line() && !on('paid')))) return 'Paid did not come off: ' + said();
			if (shown() !== 'interested') return 'taking Paid off moved ' + WHO + ' to ' + shown();
			await tap('confirmed');
			if (!(await until(() => shown() === 'confirmed'))) return WHO + ' shows ' + shown() + ': ' + said();   // open for the picture
			return count('interested') === 0 && count('confirmed') === 16 ? null : 'Interested ' + count('interested') + ', Confirmed ' + count('confirmed');`, { shot: true }),
		step('the Entries card closed again', `await close(); return null;`),
		// The button counts as the database does (8 Dec: it counted Confirmed alone,
		// so 16 confirmed and 1 interested of 32 read "16 places left")
		step('an Interested entry takes a place on the entry button too', `
			const line = () => ($('#mg-entities .mg-enter-info') || {}).textContent || '';
			$('.mg-entity-list[data-list=confirmed]').click();
			if (!(await until(() => card() && card().querySelector('#mg-entry-paste')))) return 'the Entries card did not open';
			set('#mg-entry-paste', 'Walk Three');
			card().querySelector('.mg-paste .mg-add-go').click();
			await quiet();
			if (!(await until(() => /Added 1 walk-in/.test(said())))) return 'the card says ' + said();
			await close();
			if (!(await until(() => count('interested') === 1 && count('confirmed') === 16))) return 'this step needs the walk-in Interested: Interested ' + count('interested') + ', Confirmed ' + count('confirmed');
			if (!(await until(() => /15 places left/.test(line())))) return 'with 16 confirmed and 1 interested of 32 the button says: ' + line();
			const p = places();
			if (!p || !/1 interested · 16\/32 confirmed/.test(p.words)) return 'the places say ' + (p ? p.words : 'nothing');
			$('.mg-entity-list[data-list=interested]').click();
			if (!(await until(card))) return 'the Entries card did not open';
			const row = [...card().querySelectorAll('.mg-entry')].find((b) => /Walk Three/.test(b.textContent)); if (!row) return 'Walk Three is not on the card';
			row.click();
			await sleep(600);
			const e = await press('Remove', card()); if (e) return e;
			await until(() => !/Walk Three/.test(card().textContent));
			await close();
			return (await until(() => /16 places left/.test(line()))) ? null : 'back at 16 confirmed the button says: ' + line();`, { shot: true }),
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
			// 10 Dec: a filled draw sets the status to Ready to start by itself
			return boxes >= 8 && /Ready to start/i.test(badge) ? null : boxes + ' boxes, the badge says ' + badge;`, { shot: 'full' }),
		step('the first round started', `
			$('#mg-matches').click();
			if (!(await until(card))) return 'Run the draw did not open';
			const b = button('Start ', card()); if (!b) return 'no Start button: ' + card().textContent;
			b.click();
			await quiet();
			await until(() => !card());
			await quiet();
			if ($$('#mg-matches .mg-side-score.is-draft').length < 2) return 'no match shows a started score';
			// 10 Dec: starting a round sets the status to Running by itself
			const badge = () => ($('.mg-sport.is-banner .mg-status') || {}).textContent || '';
			return (await until(() => /Running/i.test(badge()))) ? null : 'after the start the badge says ' + badge();`),
		// A match's scores (new-ui.md §4, §3.2): the two number boxes, each with
		// its row of squares, bounded by the match's own win condition; under each
		// of the five, typed and dragged, the draft kept, then Publish
		scored('scores, race to 5: typed, dragged, bounded, published 5-2', 'race_to', 5, null, 5, `
			await sqType(0, 3);
			if (sqScore(0) !== 3 || sqFilled(0) !== 3) return 'typed 3: the squares show ' + sqFilled(0);
			await sqType(0, 9);
			if (!sqWrong(0) || !/Race to 5: 5 at most/.test(said())) return 'a typed 9 was not refused in words: ' + said();
			if (sqFilled(0) !== 3) return 'a refused number moved the squares';
			await sqLeave(0);
			if (sqScore(0) !== 3 || sqWrong(0)) return 'the box was not put back to 3: ' + sqBox(0).value;
			const over = await dragTo(1, 1, 2);
			if (sqScore(1) !== 2 || sqFilled(1) !== 2) return 'dragged to 2: the box says ' + sqScore(1) + ', the squares ' + sqFilled(1);
			if (over !== '2') return 'the number was not over the finger while it dragged: ' + over;
			// A tap on the last filled square steps back one, and a tap on a square sets it
			await dragTo(1, 2, 2);
			if (sqScore(1) !== 1) return 'a tap on the last filled square did not step back: ' + sqScore(1);
			await dragTo(1, 2, 2);
			if (sqScore(1) !== 2) return 'a tap on the second square did not set 2: ' + sqScore(1);
			await dragTo(0, 3, 5);
			if (sqScore(0) !== 5) return 'dragged to 5: ' + sqScore(0);
			if (!/is-out/.test(sqRow(1).children[4].className)) return 'with one side on 5 the other’s fifth square is not faded';
			await sqType(1, 5);
			if (!sqWrong(1) || !/Only one side can reach 5/.test(said())) return 'a second 5 was not refused in words: ' + said();
			await sqLeave(1);
			if (sqScore(1) !== 2) return 'the box was not put back to 2: ' + sqBox(1).value;`, 5, 2, { shot: true }),
		scored('scores, best of 7: four squares a side, published 4-2', 'best_of', 7, null, 4, `
			await sqType(0, 5);
			if (!sqWrong(0) || !/Best of 7: 4 at most/.test(said())) return 'a typed 5 was not refused in words: ' + said();
			await sqLeave(0);
			if (sqScore(0) !== 0) return 'the box was not put back to 0: ' + sqBox(0).value;
			if ((await dragTo(0, 1, 4)) !== '4') return 'the number was not over the finger at 4';
			await sqType(1, 2);
			if (sqFilled(1) !== 2) return 'typed 2: the squares show ' + sqFilled(1);`, 4, 2),
		scored('scores, fixed 6: the two together never past 6, published 4-2', 'fixed_frames', 6, null, 6, `
			await sqType(0, 4);
			await sqType(1, 3);
			if (!sqWrong(1) || !/Fixed 6: 6 frames in all, and .+ has 4/.test(said())) return 'a seventh frame was not refused in words: ' + said();
			await sqLeave(1);
			if (!/is-out/.test(sqRow(1).children[2].className) || /is-out/.test(sqRow(1).children[1].className)) return 'the other side’s reach is not the frames left';
			await dragTo(1, 1, 6);
			if (sqScore(1) !== 2) return 'a drag past the frames left did not stop at 2: ' + sqScore(1);
			// Level: nothing to publish in a knockout
			await sqType(0, 2); await draftKept();
			if (!button('Publish', card()).disabled) return 'a level score can be published in a knockout';
			await sqType(0, 4);`, 4, 2),
		scored('scores, timed to 4: as a race, published 4-1', 'timed', 4, 20, 4, `
			await dragTo(0, 1, 4);
			await sqType(1, 4);
			if (!sqWrong(1) || !/Only one side can reach 4/.test(said())) return 'a second 4 was not refused in words: ' + said();
			await sqLeave(1);
			await sqType(1, 1);`, 4, 1),
		step('scores, free play: one empty square past the higher score, published 3-2', `
			const m = [...$$('#mg-matches .mg-match.has-sides')].find((b) => b.querySelectorAll('.mg-side[data-key]').length === 2 && b.querySelectorAll('.mg-side-score.is-draft').length === 2 && [...b.querySelectorAll('.mg-side-score')].every((x) => x.textContent === '0'));
			if (!m) return 'no started match at 0-0';
			m.click();
			if (!(await until(() => card() && $('#mg-mc-home')))) return 'the match card has no score boxes';
			[...card().querySelectorAll('.mg-entry-settings')].pop().click();
			if (!(await until(() => card().querySelector('tr[data-win=free_play]')))) return 'the win condition screen did not open';
			await sleep(500);
			card().querySelector('tr[data-win=free_play]').click();
			pressSave(); await quiet();
			if (!(await until(() => card() && $('#mg-mc-home') && !card().querySelector('tr[data-win]') && card().querySelectorAll('.mg-sq-side').length === 2))) return 'not back on the match: ' + said();
			await sleep(600);
			if (sqRow(0).children.length !== 1 || !/is-open/.test(sqRow(0).children[0].className)) return 'free play at 0-0 is not one dotted square a side';
			await sqType(0, 3);
			if (sqRow(0).children.length !== 4 || sqRow(1).children.length !== 4) return 'not one empty square past the higher score: ' + sqRow(0).children.length + ' and ' + sqRow(1).children.length;
			if ((await dragTo(1, 1, 2)) !== '2') return 'the number was not over the finger at 2';
			await sqType(1, 51);
			if (!/A score is a whole number from 0 to 50/.test(said())) return 'a score past 50 was not said: ' + said();
			await sqType(1, 2);
			await draftKept();
			if (sqScore(0) !== 3 || sqScore(1) !== 2 || sqFilled(0) !== 3 || sqFilled(1) !== 2) return 'the draft is ' + sqScore(0) + '-' + sqScore(1);
			const e = await press('Publish', card()); if (e) return e + ': ' + said();
			if (!(await until(() => card() && card().querySelectorAll('.mg-sq-side').length === 2 && button('Publish', card()) && button('Publish', card()).disabled))) return 'not published: ' + said();
			if (!/is-in/.test(sqRow(0).children[0].className) || !/is-in/.test(sqRow(1).children[0].className)) return 'published, a frame won is not green (UV, 9 Dec)';
			// A published score changed is a draft again, its frames still green
			await dragTo(1, 2, 2);
			if (!/is-in/.test(sqRow(0).children[0].className)) return 'a published score changed did not keep its frames green';
			await draftKept();
			await dragTo(1, 2, 2);
			await draftKept();
			const e2 = await press('Publish', card()); if (e2) return 'publishing it again: ' + e2 + ': ' + said();
			if (!(await until(() => card() && card().querySelectorAll('.mg-sq-side').length === 2 && button('Publish', card()) && button('Publish', card()).disabled))) return 'not published again: ' + said();
			await close();
			return null;`),
		step('a walkover given, then undone', `
			const box = [...$$('#mg-matches .mg-match.has-sides')].find((b) => b.querySelectorAll('.mg-side[data-key]').length === 2 && b.querySelector('.mg-side-score.is-draft'));
			if (!box) return 'no other started match';
			box.click();
			if (!(await until(card))) return 'the match card did not open';
			// The W/O cards hang from the scores card (ui-list 203): the one given green, the other greyed; tapped again, undone
			let e = await press('W/O to ', card()); if (e) return e;
			const wo = () => card().querySelector('button[data-key^="wo:"].is-on');
			if (!(await until(() => card() && wo()))) return 'no walkover shown: ' + said();
			if (!card().querySelector('button[data-key^="wo:"]:not(.is-on)').disabled) return 'the other W/O is not greyed';
			wo().click(); await quiet();
			if (!(await until(() => card() && !wo()))) return 'the walkover stayed: ' + said();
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
		step('the tables in their own card under the draw, in a row', `
			const step = $('#mg-tables-step'), sec = step && !step.hidden ? step.querySelector('.mg-tables') : null; if (!sec) return 'no tables card';
			if (!($('#mg-matches-step').compareDocumentPosition(step) & Node.DOCUMENT_POSITION_FOLLOWING)) return 'the tables card is not under the draw';
			if ($('#mg-matches .mg-table-box')) return 'tables still inside the draw';
			const t = [...sec.querySelectorAll('.mg-table-box')]; if (t.length !== 4) return t.length + ' tables, not 4';
			if (t.some((b) => !b.querySelector('svg.sport-icon'))) return 'a table without its outline';
			if (new Set(t.map((b) => Math.round(b.getBoundingClientRect().top))).size !== 1) return 'the tables are not in one row';
			const two = t.find((b) => b.dataset.table === '2'); if (!two || two.classList.contains('is-free')) return 'table 2 is not taken';
			return null;`),
		step('table 2 freed on the Tables card, then its match put back', `
			const two = () => $('#mg-table-list .mg-table-box[data-table="2"]');
			const onTwo = () => { const p = card() && card().querySelector('#mg-table-2'); return p ? p.value : null; };
			two().click();
			if (!(await until(() => card() && card().querySelector('#mg-table-2')))) return 'the Tables card did not open from a table';
			const mk = onTwo(); if (!mk) return 'table 2 shows no match on the card';
			set('#mg-table-2', ''); await quiet();
			// Freed, the table goes to the next match waiting for one, if any (the handout)
			if (!(await until(() => onTwo() !== null && onTwo() !== mk))) return 'the match stayed on table 2: ' + said();
			set('#mg-table-2', mk); await quiet();
			if (!(await until(() => onTwo() === mk))) return 'the match did not go back on table 2: ' + said();
			await close();
			return null;`),
		step('a finished match given a table afterwards', `
			const done = [...$$('#mg-matches .mg-match.has-sides')].find((b) => b.querySelector('.mg-side.is-lost') && b.querySelector('.mg-side-score.is-won'));
			if (!done) return 'no finished match';
			const who = [...done.querySelectorAll('.mg-side-name')].map((x) => x.textContent.trim());
			done.click();
			if (!(await until(() => card() && card().querySelector('.mg-mc-tables')))) return 'the finished match offers no tables';
			const b = [...card().querySelectorAll('.mg-mc-tables button')].find((x) => /^3/.test(x.textContent)); if (!b) return 'no table 3 on the finished match';
			b.click();
			await quiet();
			if (!(await until(() => card() && /Played on table 3/.test(card().querySelector('.mg-mc-table-line').textContent)))) return 'the card says ' + (card() ? card().querySelector('.mg-mc-table-line').textContent : 'nothing') + ' ' + said();
			await close();
			const three = $('#mg-table-list .mg-table-box[data-table="3"] .mg-table-on');
			return three && !who.every((n) => three.textContent.includes(n)) ? null : 'table 3 shows the finished match as playing on it';`),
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
		step('Players and Standings on the switch of three', `
			const v = $('#mg-entities .mg-view3'); if (!v || v.dataset.at !== '2') return 'the switch is not on Standings while under way';
			$('#mg-entities .mg-view3-stop[data-view=players]').click();
			if (!(await until(() => !$('.mg-standings-table') && $$('.mg-standings-list > li[data-key] .mg-entity-display').length))) return 'the compact view did not set the table aside for the players';
			$('#mg-entities .mg-view3-stop[data-view=standings]').click();
			if (!(await until(() => $$('.mg-standings-table tbody tr[data-key]').length))) return 'the table did not come back';
			return null;`),
		step('a player put in focus and out', `
			const row = $('.mg-standings-table tbody tr[data-key]'); if (!row) return 'no standings row';
			row.click();
			if (!(await until(() => $('#mg-matches.is-focused') && $$('#mg-matches .mg-match.is-focus').length))) return 'their matches are not in focus';
			$('#mg-entities .mg-view3-name').click();
			if (!(await until(() => !$('.is-focused')))) return 'the focus did not end';
			return null;`),
		// Player, the third stop over the draw (UV, 18 Dec): how the player in focus played here
		step('Player: nobody in focus', `
			const stop = (k) => $('#mg-rounds-view .mg-stops-stop[data-stop=' + k + ']');
			if (!stop('player')) return 'no Player stop over the draw';
			stop('player').click();
			if (!(await until(() => $('#mg-matches .mg-pv')))) return 'the Player view did not show';
			if ($('#mg-matches .mg-bracket:not([hidden]), #mg-matches .mg-rounds:not([hidden])')) return 'the draw still shows beside it';
			return /Tap a player in the standings/.test($('#mg-matches .mg-pv').textContent) ? null : 'with nobody in focus it says ' + $('#mg-matches .mg-pv').textContent;`, { shot: true }),
		step('Player: the leader, how they played', `
			$('.mg-standings-table tbody tr[data-key]').click();
			if (!(await until(() => $('#mg-matches .mg-pv .mg-pv-who')))) return 'the player in focus is not shown';
			if (!(await until(() => $('#mg-matches .mg-pv :is(.mg-tiles, .mg-matches-none)')))) return 'nothing of how they played';
			if (!$('#mg-matches .mg-pv .mg-tiles')) return 'the leader has no finished match: ' + $('#mg-matches .mg-pv').textContent;
			const rows = $$('#mg-matches .mg-pv .mg-rrow').length, won = $('#mg-matches .mg-pv .mg-tile:nth-child(2) .mg-tile-val').textContent.split('–').map(Number);
			if (rows !== won[0] + won[1]) return rows + ' matches listed for ' + won.join('–') + ' on the tile';
			$('#mg-rounds-view').scrollIntoView({ block: 'start' });
			await sleep(300);
			return $('#mg-matches .mg-pv .star-svg') ? null : 'no star';`, { shot: true }),
		step('back to the draw, the focus ended', `
			$('#mg-rounds-view .mg-stops-stop[data-stop=draw]').click();
			$('#mg-entities .mg-view3-name').click();
			if (!(await until(() => !$('#mg-matches .mg-pv') && $('#mg-matches .mg-match') && !$('.is-focused')))) return 'the draw did not come back';
			return null;`),
		step('a standings column added and removed', `
			const st = $('.mg-standings'); if (!st) return 'no standings while under way';
			$('#mg-entities .mg-view3-name').click();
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
		step('the short code changed on its card', `
			const c = $('.mg-sport.is-banner .mg-code'); if (!c || c.hidden) return 'no code under the QR';
			c.click();
			const i = await until(() => card() && card().querySelector('#mg-code-in')); if (!i) return 'the code card has no field';
			const code = 'PC' + Date.now().toString(36).slice(-5).toUpperCase();
			set(i, code); pressSave(); await quiet();
			if (!(await until(() => !card()))) return 'the card stayed open: ' + said();
			return (await until(() => $('.mg-sport.is-banner .mg-code').textContent === 'T-' + code)) ? null : 'the banner says ' + $('.mg-sport.is-banner .mg-code').textContent;`),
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
			// 10 Dec: the status follows the draw by itself, so the old Set to Under way? question is gone
			return q.some((x) => /Set the tournament to/.test(x)) ? 'the old Under way question was asked: ' + JSON.stringify(q) : null;`)
	]
};
