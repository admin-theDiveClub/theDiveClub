// A league season on the competition page (docs/design/new-ui.md §5.1, §5.3,
// §5.4, P3; docs/systems/competition.md, "A league season"), on the seed's
// singles league (seed.mjs: 16 in the league, 12 having said they are playing,
// 3 names down, an earlier season finished), at /competition/?c=<season id>.
//
// As whoever runs it: the banner in a league's words (the league's name, the
// season under it, the season's nights in a line, the status in the league's
// words, the L- code), then every card opened and every write made through the
// page, each read back after the database's answer and again after a reload:
//   the league's name and the season's name; the season's dates on the range
//   calendar (first and last night, the night of the week, a night skipped,
//   the time); a venue; a referee and Scores and approval; the short code;
//   the status, with Ready to begin (the said-playing squares, each line
//   opening the card that fixes it); Details, the notes (the pill under the
//   banner, no room without one) and the Rules screen (a file that is not a
//   PDF refused, a PDF uploaded, the generated rules hidden and shown, the
//   document removed); the tiles (win condition, discipline, the season
//   format with Each pair meets and Matches a night as squares; Team size
//   opens the league's card on 1 vs 1); the players (an account added at once, no walk-in; the
//   person screen's Paid, Away, the moves, Suspend and Lift, Remove; Paid
//   also confirms; the entry settings); the standings and their columns; New
//   season, with the first in History, and its own Ready to begin lines; an
//   earlier season shown read only; See it as a player.
// It puts the season back as it found it (the names, the rules, the status,
// the notes, the entry settings, who is on which list), so the runs after it
// (the other width, the player, signed out) start from the seed's state. What
// stays changed: the dates and schedule, a second venue, the referee, the
// code, and a new empty season in History for each run.
//
// As a player (Player 01, in the league, not yet said playing): the same
// banner, what whoever runs it taps opening locked (DECISIONS 8 Dec;
// competition-locked.mjs), the names down a count only,
// Confirm you are playing and I am not playing (each read back after a
// reload), Details and the Rules screen with no controls, the standings.
// Signed out (the season is visible to the public): the same banner, Join this
// league, the standings by display name, the same cards locked, the
// standings' own (its data needs a sign-in) closed.
//
// Its pictures are plain ones (shot: true), as competition-run's.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const set = (sel, v) => { const el = typeof sel === 'string' ? $(sel) : sel; if (!el) throw new Error('nothing matches ' + sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
const tick = (sel, on) => { const el = typeof sel === 'string' ? $(sel) : sel; if (!el) throw new Error('nothing matches ' + sel); if (el.checked !== on) el.click(); };
const card = () => $('dialog.mg-card[open]');
const title = () => (card() ? card().querySelector('h2').textContent : '');
const said = () => (card() ? card().querySelector('.status').textContent : '');
const pressSave = () => card().querySelector('.mg-card-save').click();
const save = async () => { pressSave(); await quiet(); return (await until(() => !card(), 10000)) ? null : 'the card stayed open: ' + said(); };
const close = async () => { if (card()) card().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(500); };
const part = async (sel) => { await close(); const el = $('.mg-sport.is-banner ' + sel); if (!el) return 'no ' + sel + ' on the banner'; el.click(); return (await until(card, 3000)) ? null : 'no card opened for ' + sel; };
const space = async () => { await close(); $('.mg-sport.is-banner').click(); return (await until(() => card() && card().querySelector('.mg-facts'), 3000)) ? null : 'the Details card did not open'; };
const tile = async (key) => { await close(); $('#mg-rules .mg-rule[data-rule=' + key + ']').click(); return (await until(card, 3000)) ? null : 'no card for the ' + key + ' tile'; };
const button = (words, within) => [...(within || document).querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(words) && b.getClientRects().length);
const banner = () => $('.mg-sport.is-banner .mg-details').textContent;
const badge = () => $('.mg-sport.is-banner .mg-status').textContent;
const count = (list) => Number(($('.mg-entity-list[data-list=' + list + '] .mg-entity-count') || {}).textContent);
const asked = () => JSON.parse(sessionStorage.getItem('pc.dialogs') || '[]');
const tb = (k) => card().querySelector('.mg-break[data-key="' + k + '"]');
const places = (root) => { const m = (root || $('#mg-entities')).querySelector('.mg-places'); return m ? { tag: m.tagName, words: m.querySelector('.mg-sq-words').textContent, n: (st) => m.querySelectorAll('.mg-sq-box.is-' + st).length } : null; };
// A tap that must open nothing: what it opened, if it did
const nothing = async (sel, what) => { const el = $(sel); if (!el) return 'no ' + what + ' on the page'; el.click(); await sleep(500); if (!card()) return null; const t = title(); await close(); return 'a tap on ' + what + ' opened the ' + t + ' card'; };
// A tap that must open a locked card, saying why on its line: what is wrong, if anything
const locks = async (sel, what, line) => { const el = $(sel); if (!el) return 'no ' + what + ' on the page'; el.click(); const d = await until(card, 3000); if (!d) return 'a tap on ' + what + ' opened nothing'; await sleep(300); const said = d.querySelector('.mg-card-locked'); const bad = !d.classList.contains('is-locked') ? 'is not locked' : !d.querySelector('.mg-card-save').hidden ? 'shows Save' : line && (!said || said.hidden || said.textContent !== line) ? 'says ' + JSON.stringify(said && !said.hidden ? said.textContent : null) : null; await close(); return bad ? 'the card a tap on ' + what + ' opened ' + bad : null; };
// Every tap of whoever does not run it, in turn: what is set opens locked,
// the picture and the names down stay closed. The Team size tile's card, signed
// out, holds the entry settings alone (UV, 15 Dec)
const allSeen = async (signedIn) => {
	for (const [sel, what] of [['.mg-sport .mg-event', 'the name'], ['.mg-sport .mg-series', 'the season'], ['.mg-sport .mg-when', 'the dates'], ['.mg-sport .mg-venue', 'the venues'], ['.mg-sport .mg-directors', 'the co-ordinators'],
		['.mg-sport .mg-status', 'the status badge'], ['#mg-rules .mg-rule[data-rule=win]', 'the Win condition tile'], ['#mg-rules .mg-rule[data-rule=discipline]', 'the Discipline tile'], ['#mg-rules .mg-rule[data-rule=format]', 'the Format tile'],
		['#mg-entities .mg-places', 'the places'], ['#mg-entities .mg-entity-list[data-list=confirmed]', 'the Confirmed list']].concat([['#mg-rules .mg-rule[data-rule=team]', 'the Team size tile']])) {
		const e = await locks(sel, what, 'Only the people running this league can change it.'); if (e) return e;
	}
	for (const [sel, what] of [['.mg-sport .mg-pic', 'the picture'], ['#mg-entities .mg-entity-list[data-list=interested]', 'the Interested list']]) {
		const e = await nothing(sel, what); if (e) return e;
	}
	return null;
};
const pill = () => { const p = $('#mg-seen-as'); return p && !p.hidden && p.hasAttribute('data-shown') ? p.textContent : null; };
const notes = () => { const p = $('#mg-notes'); return p && !p.hidden && p.hasAttribute('data-shown') ? p.querySelector('.mg-msg-q').textContent : null; };
// A list's card, a player's row on it, and their screen with its Director section
const openList = async (list) => { await close(); $('.mg-entity-list[data-list=' + list + ']').click(); return (await until(() => card() && card().querySelector('#mg-entry-search'))) ? null : 'the ' + list + ' card did not open'; };
const rowOf = (name) => [...card().querySelectorAll('.mg-entry-rows .mg-entry')].find((b) => b.querySelector('.person-name').textContent === name);
const lineOf = (name) => { const r = rowOf(name); return r && r.closest('.mg-entry-line'); };
const quick = (name, k) => lineOf(name).querySelector(k === 'paid' ? '.mg-quick-paid' : '[data-choice=' + k + ']');
const openPerson = async (list, name) => { let e = await openList(list); if (e) return e; const r = await until(() => rowOf(name), 4000); if (!r) return name + ' is not on the ' + list + ' card'; r.click(); if (!(await until(() => card().querySelector('.mg-person-section[data-role=director]')))) return name + ' has no Director section'; await sleep(500); return null; };
const act = (a) => card().querySelector('.mg-person-section [data-act=' + a + ']');
const flip = (words) => { const f = [...card().querySelectorAll('.mg-person-section .field')].find((x) => x.querySelector('label').textContent === words); return f ? f.querySelector('input') : null; };
const told = async (re) => (await until(() => re.test(said()), 8000)) ? null : 'the card says ' + JSON.stringify(said());
// The switch of three over the players
const view = async (v) => { $('#mg-entities .mg-view3-stop[data-view=' + v + ']').click(); await sleep(400); };
// A number typed into a squares picker's box
const typed = async (sel, v) => { const el = $(sel); el.focus(); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); await sleep(40); el.dispatchEvent(new Event('change', { bubbles: true })); el.blur(); await sleep(80); };
// A file chosen on a file field
const choose = (input, name, type, bytes) => { const dt = new DataTransfer(); dt.items.add(new File([new Uint8Array(bytes)], name, { type })); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); };
const PDF = [...'%PDF-1.4\\n1 0 obj\\n<< /Type /Catalog >>\\nendobj\\ntrailer\\n<< /Root 1 0 R >>\\n%%EOF\\n'].map((c) => c.charCodeAt(0));
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const RUN = new Date().toISOString().slice(5, 19).replace('T', ' ');
const NOTE = 'First night moved to the back room. Bring your own chalk.';

// What every visitor sees the same: the banner in a league's words
const bannerSteps = (visitor) => [
	{ name: 'banner open', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900, shot: true },
	step('the banner, in a league’s words', `
		const b = banner();
		if (!/Page check singles/.test($('.mg-details .mg-event').textContent)) return 'the name is ' + $('.mg-details .mg-event').textContent;
		if (!/^Summer/.test($('.mg-details .mg-series').textContent)) return 'the season line is ' + $('.mg-details .mg-series').textContent;
		if (!/ – /.test($('.mg-details .mg-when').textContent)) return 'the dates line is ' + $('.mg-details .mg-when').textContent;
		if (!/The Dive Club/.test($('.mg-details .mg-venue').textContent)) return 'the venues line is ' + $('.mg-details .mg-venue').textContent;
		const who = $('.mg-details .mg-directors').textContent;
		if (!/Page Check Director/.test(who) || !/Director/.test(who.replace('Page Check Director', '')) || /League director/.test(who)) return 'the co-ordinators are ' + who;
		if (!/Taking entries/.test(badge())) return 'the status badge says ' + badge();
		if (!/^L-[A-Z0-9]+$/.test($('.mg-sport.is-banner .mg-code').textContent)) return 'the code is ' + $('.mg-sport.is-banner .mg-code').textContent;
		if (document.title.indexOf('Page check singles') !== 0) return 'the tab is titled ' + document.title;
		return null;`),
	// The nights and their matches are competition-nights.mjs's (P4): here a season with no schedule yet
	step('no schedule yet, said where the matches will be, and the tiles', `
		const m = await until(() => /No schedule yet|The schedule has not been made yet/.test($('#mg-matches').textContent) && $('#mg-matches').textContent);
		if (!m) return 'where the matches will be says ' + $('#mg-matches').textContent.slice(0, 120);
		if ($('#mg-matches .mg-match')) return 'a match shows on a season with no schedule';
		if (${visitor === 'director' ? 'false' : 'true'} && (/Tap here/.test(m) || $('#mg-tables-step').getClientRects().length)) return 'somebody who does not run it is offered the schedule or the tables';
		const t = (k) => $('#mg-rules .mg-rule[data-rule=' + k + ']').textContent;
		if (!/Fixtures set in advance/.test(t('format'))) return 'the Format tile says ' + t('format');
		if (!/1 vs 1/.test(t('team'))) return 'the Team size tile says ' + t('team');
		return /5/.test(t('win')) && /8/.test(t('discipline')) ? null : 'the tiles say ' + t('win') + ' / ' + t('discipline');`),
	step('the QR opens for everyone', `
		let e = await part('.mg-qr'); if (e) return e;
		const ok = await until(() => card().querySelector('.mg-card-qr svg'));
		await close();
		return ok ? null : 'the QR card has no QR';`)
];

const director = (seed) => [
	...bannerSteps('director'),
	step('what can be tapped was shown once', `
		const n = Number($('.mg-page').dataset.tapCue || 0);
		if (n < 12) return 'only ' + n + ' parts were shown as ones to tap';
		sessionStorage.setItem('pc.league', $('.mg-details .mg-event').textContent);
		return (await until(() => !$('.mg-tap-cue'), 4000)) ? null : 'the outline did not go';`),
	step('no note, so no pill and no room for one', `
		if (notes()) return 'a note shows: ' + notes();
		return $('#mg-notes').getClientRects().length ? 'the empty pill takes room on the page' : null;`),

	// ── The banner's cards ──
	step('the league’s name', `
		let e = await part('.mg-event'); if (e) return e;
		if (title() !== 'League name') return 'the card is titled ' + title();
		set('#mg-name', sessionStorage.getItem('pc.league') + ' renamed');
		e = await save(); if (e) return e;
		return / renamed/.test($('.mg-details .mg-event').textContent) ? null : 'the banner says ' + banner();`),
	step('the season’s name, with New season and History on its card', `
		let e = await part('.mg-series'); if (e) return e;
		if (title() !== 'Season name') return 'the card is titled ' + title();
		if (!$('#mg-next-name') || !button('New season', card())) return 'no New season on the card';
		const t = card().querySelector('.mg-series-box').textContent;
		if (!/History/.test(t) || !/Winter/.test(t) || !/Finished/.test(t)) return 'History says ' + t;
		set('#mg-season', 'Summer ${RUN}');
		e = await save(); if (e) return e;
		return $('.mg-details .mg-series').textContent === 'Summer ${RUN}' ? null : 'the season line is ' + $('.mg-details .mg-series').textContent;`),
	step('the season’s dates: the range calendar and the time', `
		let e = await part('.mg-when'); if (e) return e;
		if (title() !== 'Season dates') return 'the card is titled ' + title();
		const c = card().querySelector('.mg-range'); if (!c) return 'no range calendar on the card';
		set(c.querySelector('input[id$=-first]'), '2027-01-04'); await sleep(80);
		set(c.querySelector('input[id$=-last]'), '2027-03-29'); await sleep(80);
		const mon = c.querySelector('.mg-range-days [data-weekday="0"]');
		if (!mon.classList.contains('is-on')) { mon.click(); await sleep(80); }
		c.querySelector('.mg-range-every [data-every="1"]').click(); await sleep(80);
		// One night skipped, if none is (a second run finds the first's)
		if (!c.querySelector('.cal-day.is-skipped')) { const nights = [...c.querySelectorAll('.cal-day.is-night')]; if (nights.length < 2) return 'no nights marked on the calendar'; nights[1].click(); await sleep(80); }
		const line = c.querySelector('.mg-range-line').textContent;
		if (line !== '12 nights · 1 skipped') return 'the calendar counts ' + line;
		set('#mg-season-time', '19:30');
		e = await save(); if (e) return e;
		const w = $('.mg-details .mg-when').textContent;
		return /Mondays/.test(w) && /4/.test(w) && /29/.test(w) && /19:30/.test(w) ? null : 'the dates line is ' + w;`, { shot: true }),
	step('a second venue', `
		let e = await part('.mg-venue'); if (e) return e;
		if (!/Basil/.test(banner())) {
			const input = await until(() => { const i = $('#mg-venues input'); return i && i.placeholder === 'Search your venues' ? i : null; }); if (!input) return 'the venue search never opened';
			set(input, 'Basil');
			const hit = await until(() => [...$$('#mg-venues .pick-result')].find((b) => /Basil/.test(b.textContent))); if (!hit) return 'Basil’s was not offered';
			hit.click();
			e = await save(); if (e) return e;
		} else await close();
		return /The Dive Club/.test(banner()) && /Basil/.test(banner()) ? null : 'the banner says ' + banner();`),
	step('a referee taken off if there, and added', `
		let e = await part('.mg-directors'); if (e) return e;
		if (!(await until(() => $('#mg-official-role') && $('#mg-official-role').options.length))) return 'the roles never came';
		const off = card().querySelector('.mg-officials button[aria-label^="Take Player 16 off"]');
		if (off) { off.click(); await quiet(); if (!(await until(() => !/Player 16/.test(card().querySelector('.mg-officials').textContent)))) return 'Player 16 was not taken off: ' + said(); }
		set('#mg-official-role', 'referee');
		set('#mg-official-search', 'Player 16');
		const hit = await until(() => [...card().querySelectorAll('.pick-result')].find((b) => /Player 16/.test(b.textContent))); if (!hit) return 'Player 16 was not found';
		hit.click();
		card().querySelector('.mg-add-go').click();
		await quiet();
		if (!(await until(() => /Player 16/.test(card().querySelector('.mg-officials').textContent)))) return 'Player 16 is not on the card: ' + said();
		await close();
		return /Player 16/.test(banner()) && /Referee/.test(banner()) ? null : 'the banner does not show the referee: ' + banner();`),
	step('Scores and approval: the dispute window saved and read back', `
		const open = async () => {
			let e = await part('.mg-directors'); if (e) return e;
			const go = await until(() => card().querySelector('.mg-approval-open')); if (!go) return 'no Scores and approval on the Co-ordinators card';
			go.click();
			if (!(await until(() => card().querySelector('.mg-approval .mg-sq-ladder') && !card().querySelector('.mg-officials')))) return 'the approval screen did not open';
			await sleep(500); return null;
		};
		const lit = (k) => !!tb(k) && tb(k).classList.contains('is-on');
		const chip = (h) => card().querySelector('.mg-break[data-key=dispute_window_hours] button[data-value="' + h + '"]');
		let e = await open(); if (e) return e;
		// A league's own default: the co-ordinator approves; with a dispute window too, its hours open
		const want = lit('ap:both') ? 'coordinator_approval' : 'both';
		tb('ap:' + want).click(); await sleep(100);
		if (want === 'both') { if (chip(24).disabled) return 'the hours are shut with a dispute window on'; chip(24).click(); await sleep(100); }
		pressSave(); await quiet();
		if (!(await until(() => card() && card().querySelector('.mg-officials')))) return 'not back on the Co-ordinators card: ' + said();
		e = await open(); if (e) return e;
		const ok = lit('ap:' + want) && (want !== 'both' || chip(24).classList.contains('is-on'));
		sessionStorage.setItem('pc.approval', want);
		await close();
		return ok ? null : 'the approval was not kept as ' + want;`),
	step('the short code changed on its card', `
		let e = await part('.mg-code'); if (e) return e;
		const i = await until(() => card() && card().querySelector('#mg-code-in')); if (!i) return 'the code card has no field';
		if (card().querySelector('.mg-code-prefix').textContent !== 'L-') return 'the card’s prefix is ' + card().querySelector('.mg-code-prefix').textContent;
		const code = 'PL' + Date.now().toString(36).slice(-5).toUpperCase();
		set(i, code); pressSave(); await quiet();
		if (!(await until(() => !card()))) return 'the card stayed open: ' + said();
		sessionStorage.setItem('pc.code', 'L-' + code);
		return (await until(() => $('.mg-sport.is-banner .mg-code').textContent === 'L-' + code)) ? null : 'the banner says ' + $('.mg-sport.is-banner .mg-code').textContent;`),

	// ── The status, and Ready to begin ──
	step('Ready to begin: the said-playing squares and the line that opens the Entries card', `
		let e = await part('.mg-status'); if (e) return e;
		const picks = [...card().querySelectorAll('[data-status]')].map((b) => b.dataset.status + ':' + b.textContent).join(' | ');
		if (picks !== 'open:Taking entries | in_progress:Running | on_break:On break | complete:Finished') return 'the statuses are ' + picks;
		if (!card().querySelector('[data-status=open]').classList.contains('is-on')) return 'Taking entries is not the one lit';
		const r = card().querySelector('.mg-ready'); if (!r) return 'no Ready to begin on the Status card';
		const words = r.querySelector('.mg-sq-words').textContent;
		if (words !== '12 of 16 in the league have said they are playing') return 'Ready to begin says ' + words;
		if (r.querySelectorAll('.mg-sq-box.is-in').length !== 12 || r.querySelectorAll('.mg-sq-box.is-waiting').length !== 4) return 'not 12 green squares and 4 waiting';
		const lines = [...r.querySelectorAll('.mg-ready-line')];
		if (lines.length !== 1 || !/Waiting for 4 players/.test(lines[0].textContent) || !/Player 01/.test(lines[0].textContent)) return 'the lines are ' + lines.map((l) => l.textContent).join(' | ');
		if (!$('#mg-as-player')) return 'no See it as a player on the Status card';
		lines[0].click();
		if (!(await until(() => card() && card().querySelector('#mg-entry-search') && title() === 'Entries'))) return 'the line did not open the Entries card';
		await close();
		return null;`, { shot: true }),
	step('status Running: the players become standings', `
		let e = await part('.mg-status'); if (e) return e;
		card().querySelector('[data-status=in_progress]').click();
		e = await save(); if (e) return e;
		if (!/Running/.test(badge())) return 'the badge says ' + badge();
		const v = $('#mg-entities .mg-view3'); if (!v || v.dataset.at !== '2') return 'the switch is not on Standings while running';
		return (await until(() => $$('.mg-standings-table tbody tr[data-key]').length === 16)) ? null : $$('.mg-standings-table tbody tr[data-key]').length + ' rows in the standings';`, { shot: true }),

	// ── Details: the notes and the Rules screen ──
	step('Details, and a note written: the pill under the banner', `
		let e = await space(); if (e) return e;
		const facts = card().querySelector('.mg-facts').textContent;
		for (const w of ['League', 'Season', 'Fixtures set in advance', 'Race to', '8-Ball', '1 vs 1', 'Running']) if (!facts.includes(w)) return 'Details lacks ' + w + ': ' + facts;
		card().querySelector('.mg-notes-open').click();
		const box = await until(() => card().querySelector('#mg-notes-in')); if (!box) return 'the Notes screen did not open';
		await sleep(500);
		set(box, ${JSON.stringify(NOTE)});
		pressSave(); await quiet();
		if (!(await until(() => card() && card().querySelector('.mg-facts') && /Notes saved/.test(said())))) return 'not back on Details: ' + said();
		if (!card().querySelector('.mg-notes-text') || card().querySelector('.mg-notes-text').textContent !== ${JSON.stringify(NOTE)}) return 'Details does not show the note';
		await close();
		if (notes() !== ${JSON.stringify(NOTE)}) return 'the pill says ' + notes();
		const p = $('#mg-notes').getBoundingClientRect(), b = $('#mg-sport-step').getBoundingClientRect(), t = $('#mg-rules-step').getBoundingClientRect();
		return p.top >= b.bottom - 1 && p.bottom <= t.top + 1 ? null : 'the pill is not between the banner and the tiles';`, { shot: true }),
	step('the Rules screen: a file that is not a PDF refused, a PDF uploaded', `
		let e = await space(); if (e) return e;
		card().querySelector('.mg-rules-open').click();
		if (!(await until(() => card().querySelector('.mg-rules-doc .mg-rules-body') && card().querySelector('.mg-rules-body').children.length))) return 'the Rules screen has no written rules';
		await sleep(500);
		const tools = card().querySelector('.mg-league-doc-tools'); if (!tools) return 'no document tools for whoever manages the league';
		if (!/No document yet/.test(tools.textContent) || !button('Upload a PDF', card())) return 'the tools say ' + tools.textContent;
		if (!card().querySelector('.mg-rules-people').textContent.includes('Page Check Director')) return 'who runs it is not on the Rules screen';
		choose(tools.querySelector('input[type=file]'), 'rules.txt', 'application/pdf', [...'not a pdf at all'].map((c) => c.charCodeAt(0)));
		e = await told(/That file is not a PDF/); if (e) return e;
		choose(card().querySelector('.mg-league-doc-tools input[type=file]'), 'rules.pdf', 'application/pdf', PDF);
		e = await told(/Document saved/); if (e) return e;
		const link = card().querySelector('.mg-league-doc-link'); if (!link || link.textContent !== 'League document') return 'no League document link';
		if (!button('Replace the PDF', card()) || !button('Remove', card())) return 'no Replace and Remove once there is a document';
		return $('#mg-doc-show-rules').checked ? null : 'Show the generated rules is off to start';`),
	step('the generated rules hidden, shown again, and the document removed', `
		const body = () => card().querySelector('.mg-rules-body').children.length;
		$('#mg-doc-show-rules').click();
		let e = await told(/generated rules are hidden/); if (e) return e;
		if (body()) return 'the written rules still show';
		if (!card().querySelector('.mg-league-doc-link')) return 'the document went with the rules';
		$('#mg-doc-show-rules').click();
		e = await told(/generated rules show/); if (e) return e;
		if (!body()) return 'the written rules did not come back';
		button('Remove', card().querySelector('.mg-league-doc-tools')).click();
		e = await told(/Document removed/); if (e) return e;
		if (card().querySelector('.mg-league-doc-link')) return 'the link is still there';
		if (!asked().some((q) => /Remove the league document/.test(q))) return 'removing did not ask first';
		await close();
		return null;`),

	// ── The tiles ──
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
	step('the season format: Each pair meets and Matches a night, as squares', `
		let e = await tile('format'); if (e) return e;
		const picks = [...card().querySelectorAll('.mg-season-formats [data-format]')];
		// The other two formats are competition-night-tournaments' and competition-on-the-night's to check
		if (picks.map((b) => b.textContent).join(', ') !== 'Fixtures set in advance, Nights are tournaments, Made on the night' || !picks[0].classList.contains('is-on')) return 'the season formats are ' + picks.map((b) => b.textContent).join(', ');
		if (!$('#mg-season-meets') || !$('#mg-season-per-night')) return 'no number boxes beside the squares';
		if (card().querySelectorAll('.mg-season-pick .mg-sq-set').length !== 2) return 'the two settings are not squares';
		// Past its reach a number is refused in words and put back
		await typed('#mg-season-meets', 9);
		if (!/4 at most/.test(said())) return 'nine meetings: ' + said();
		const next = Number($('#mg-season-meets').value) === 2 ? 3 : 2, nights = Number($('#mg-season-per-night').value) === 2 ? 1 : 2;
		await typed('#mg-season-meets', next);
		await typed('#mg-season-per-night', nights);
		e = await save(); if (e) return e;
		sessionStorage.setItem('pc.meets', next + ',' + nights);
		e = await tile('format'); if (e) return e;
		const got = $('#mg-season-meets').value + ',' + $('#mg-season-per-night').value;
		await close();
		return got === next + ',' + nights ? null : 'kept as ' + got + ', not ' + next + ',' + nights;`, { shot: true }),
	// A team league's card is competition-teams' to check: here, that a singles league opens it on 1 vs 1 with nothing of teams shown
	step('Team size: the league’s own card, on 1 vs 1 in a singles league', `
		let e = await tile('team'); if (e) return e;
		const one = card().querySelector('.mg-league-size [data-size=one]');
		if (!one) return 'the Team size tile opened "' + title() + '"';
		if (one.getAttribute('aria-pressed') !== 'true') return '1 vs 1 is not the one chosen';
		const shown = ['.mg-size-players', '.mg-reserves', '.mg-lineups'].filter((q) => !card().querySelector(q).hidden);
		await close();
		return shown.length ? 'a singles league shows ' + shown.join(', ') : null;`),

	// ── The players ──
	step('status back to Taking entries: the places and the two lists', `
		let e = await part('.mg-status'); if (e) return e;
		card().querySelector('[data-status=open]').click();
		e = await save(); if (e) return e;
		if (!/Taking entries/.test(badge())) return 'the badge says ' + badge();
		const p = places();
		if (!p || p.words !== '3 interested · 16 confirmed' || p.n('in') !== 16 || p.n('waiting') !== 3 || p.n('open') !== 1 || p.tag !== 'BUTTON') return 'the places say ' + (p ? p.words + ' as a ' + p.tag : 'nothing');
		return count('confirmed') === 16 && count('interested') === 3 ? null : 'Confirmed ' + count('confirmed') + ', Interested ' + count('interested');`),
	step('an account added at once, Interested, and confirmed beside their name; no walk-in', `
		$('#mg-entities .mg-places').click();
		if (!(await until(() => card() && card().querySelector('#mg-entry-search') && title() === 'Entries'))) return 'the places did not open the Entries card';
		if (card().querySelector('#mg-entry-paste') || /walk-in/i.test(card().querySelector('.mg-add-box').textContent.replace('a league takes no walk-ins', ''))) return 'a walk-in is offered on a league’s card';
		set('#mg-entry-search', 'Player 01');
		let hit = await until(() => [...card().querySelectorAll('.pick-result')].find((b) => b.textContent.includes('Player 01'))); if (!hit) return 'Player 01 was not found';
		if (!/In the league/.test(hit.textContent)) return 'Player 01 is not said to be in the league: ' + hit.textContent;
		hit.click(); await sleep(300);
		if (!/already here/.test(said())) return 'a player already in was not refused: ' + said();
		set('#mg-entry-search', 'Player 20');
		hit = await until(() => [...card().querySelectorAll('.pick-result')].find((b) => b.textContent.includes('Player 20'))); if (!hit) return 'Player 20 was not found';
		hit.click(); await quiet();
		if (!(await until(() => rowOf('Player 20')))) return 'Player 20 did not join the list: ' + said();
		// Added Interested (UV, 15 Dec); confirmed by the button beside them, where they stay
		if (!quick('Player 20', 'interested').classList.contains('is-on')) return 'Player 20 was not added Interested';
		quick('Player 20', 'confirmed').click(); await quiet();
		if (!(await until(() => quick('Player 20', 'confirmed').classList.contains('is-on')))) return 'Player 20 was not confirmed: ' + said();
		const head = await until(() => { const h = places(card()); return h && /17 confirmed/.test(h.words) ? h : null; }, 4000);
		await close();
		return head && count('confirmed') === 17 ? null : 'the places did not follow: ' + (places() || {}).words;`),
	step('the person screen: Paid, and back; no Away or Suspend in a singles league', `
		let e = await openPerson('confirmed', 'Player 20'); if (e) return e;
		if (title() !== 'Confirmed') return 'the screen is titled ' + title();
		if (act('team') || act('away') || flip('Away') || act('suspend')) return 'a team row, Away or Suspend shows in a singles league, where the database keeps none';
		const moves = [...card().querySelectorAll('.mg-player-actions button')].map((b) => b.textContent).join(' | ');
		if (moves !== 'Move to Interested | Withdraw | Remove') return 'the buttons are ' + moves;
		flip('Paid').click(); e = await told(/Player 20 is marked paid/); if (e) return e;
		if (!flip('Paid').checked) return 'the switch did not hold';
		card().querySelector('.mg-card-back').click();
		if (!(await until(() => card().querySelector('#mg-entry-search') && rowOf('Player 20')))) return 'Back did not return to the list';
		if (!quick('Player 20', 'paid').classList.contains('is-on')) return 'Paid is not on beside them';
		rowOf('Player 20').click();
		if (!(await until(() => flip('Paid')))) return 'the screen did not open again';
		await sleep(500);
		if (!flip('Paid').checked) return 'Paid was not read back';
		flip('Paid').click(); e = await told(/Paid taken off Player 20/); if (e) return e;
		await close();
		return null;`, { shot: true }),
	step('Withdraw: grey in their place; then Remove, asked first', `
		let e = await openPerson('confirmed', 'Player 20'); if (e) return e;
		act('withdraw').click();
		e = await told(/Player 20 withdrew/); if (e) return e;
		if (title() !== 'Withdrawn') return 'the screen is titled ' + title();
		await close();
		if (count('confirmed') !== 16 || count('interested') !== 3) return 'Confirmed ' + count('confirmed') + ', Interested ' + count('interested');
		e = await openPerson('interested', 'Player 20'); if (e) return e;
		card().querySelector('.mg-card-back').click();
		if (!(await until(() => card().querySelector('#mg-entry-search') && rowOf('Player 20')))) return 'Back did not return to the list';
		if (!lineOf('Player 20').classList.contains('is-out') || !quick('Player 20', 'withdrawn').classList.contains('is-on')) return 'Player 20 is not grey and Withdrawn';
		rowOf('Player 20').click();
		if (!(await until(() => act('remove')))) return 'no Remove';
		await sleep(500);
		act('remove').click(); await quiet();
		if (!(await until(() => card().querySelector('#mg-entry-search') && !rowOf('Player 20')))) return 'Player 20 is still on the card: ' + said();
		await close();
		return asked().some((q) => /Take Player 20 out of this league/.test(q)) ? null : 'removing did not ask first';`),
	step('Paid also confirms: a name down marked paid moves to Confirmed; a move by hand', `
		let e = await openPerson('interested', 'Player 17'); if (e) return e;
		const moves = [...card().querySelectorAll('.mg-player-actions button')].map((b) => b.textContent).join(' | ');
		if (moves !== 'Move to Confirmed | Withdraw | Remove') return 'the buttons are ' + moves;
		flip('Paid').click();
		e = await told(/marked paid, so moved to Confirmed/); if (e) return e;
		if (title() !== 'Confirmed') return 'the screen is titled ' + title();
		e = await openPerson('interested', 'Player 18'); if (e) return e;
		act('confirmed').click();
		e = await told(/Player 18 moved to Confirmed/); if (e) return e;
		await close();
		const p = places();
		return count('confirmed') === 18 && count('interested') === 1 && p.words === '1 interested · 18 confirmed' ? null : 'Confirmed ' + count('confirmed') + ', Interested ' + count('interested') + ', ' + p.words;`, { shot: true }),
	step('the entry settings', `
		let e = await openList('confirmed'); if (e) return e;
		const row = [...card().querySelectorAll('.mg-entry-settings')].find((b) => /Entry settings/.test(b.textContent)); if (!row) return 'no Entry settings on the Entries card';
		if (!/put their name down/.test(row.textContent) || !/Public/.test(row.textContent) || !/Paid confirms/.test(row.textContent)) return 'the row says ' + row.textContent;
		row.click();
		if (!(await until(() => $('#mg-set-mode')))) return 'the entry settings did not open';
		await sleep(500);
		if ($('#mg-set-max') || $('#mg-set-fee')) return 'a maximum or a fee shows, which a league does not keep';
		if ($('#mg-set-mode').value !== 'interested' || !$('#mg-set-listed').checked || !$('#mg-set-paid').checked || $('#mg-set-faces').checked) return 'not the seed’s settings to start';
		set('#mg-set-mode', 'self_confirm'); tick('#mg-set-faces', true); tick('#mg-set-paid', false);
		pressSave(); await quiet();
		if (!(await until(() => /Entry settings saved/.test(said())))) return 'the card says ' + said();
		const t = [...card().querySelectorAll('.mg-entry-settings')].find((b) => /Entry settings/.test(b.textContent)).textContent;
		await close();
		return /join straight away/.test(t) && !/Paid confirms/.test(t) ? null : 'the row now says ' + t;`),

	// ── The standings ──
	step('Live: over the standings alone, off to start with; on, the matches being played are asked for', `
		const row = () => $('#mg-entities .mg-live-view'), sent = [], was = supabaseClient.rpc;
		await view('entries');
		if (row().getClientRects().length) return 'Live shows over the entries';
		await view('standings');
		if (!row().getClientRects().length || row().querySelector('label').textContent !== 'Live') return 'no Live switch over the standings';
		if (row().querySelector('input').checked) return 'Live is on to start with';
		await sleep(5000); await quiet();   // the step before wrote, and the page reads that again by itself
		supabaseClient.rpc = function (fn, args) { if (fn === 'tdc_league_standings') sent.push(args.p_live); return was.apply(this, arguments); };
		try { row().querySelector('input').click(); await quiet(); row().querySelector('input').click(); await quiet(); } finally { supabaseClient.rpc = was; }
		return sent.join() === 'true,false' ? null : 'the standings were asked for as ' + sent.join();`),
	{ name: 'look: Live over the standings', shot: true },
	step('Players and Standings on the switch of three; the columns card', `
		await view('standings');
		if (!(await until(() => $$('.mg-standings-table tbody tr[data-key]').length === 18))) return $$('.mg-standings-table tbody tr[data-key]').length + ' rows in the standings, not 18';
		const heads = [...$$('.mg-standings-table thead th')].map((x) => x.textContent).join(' ');
		if (!/FW|Won|Played/.test(heads)) return 'the columns are ' + heads;
		await view('players');
		if (!(await until(() => !$('.mg-standings-table') && $$('.mg-standings-list > li[data-key]').length === 18))) return 'the compact view did not set the table aside';
		await view('standings');
		$('#mg-entities .mg-view3-name').click();
		if (!(await until(() => card() && card().querySelector('.mg-sc-cols .sc-names')))) return 'the standings card did not open';
		if (card().querySelector('.mg-sc-out').getClientRects().length) return 'Knocked out shows on a league';
		const key = (w) => [...card().querySelectorAll('.sc-key')].find((b) => b.textContent.trim() === w);
		if (!key('Frames won at home') || !key('Lags won')) return 'the values are not a league player’s';
		set('#mg-sc-name', 'Diff');
		key('Frames won').click(); (key('−') || key('-')).click(); key('Frames lost').click();
		card().querySelector('.mg-sc-add').click();
		await quiet();
		if (!(await until(() => /Added "Diff"/.test(said()) || /already works that out/.test(said())))) return 'the card says ' + said();
		let cols = [...card().querySelectorAll('.sc-names .sc-name')].map((x) => x.firstChild.textContent);
		const i = cols.indexOf('Diff');
		if (i >= 0) {
			card().querySelectorAll('.fx-icon[data-act=remove]')[i].click();
			await quiet();
			if (!(await until(() => /Removed "Diff"/.test(said())))) return 'the card says ' + said();
		}
		await close();
		await view('entries');
		return $$('.mg-standings-table thead th').length ? 'the standings still show on Entries' : null;`, { shot: true }),

	// ── Read back after a reload ──
	{ name: 'reloaded', goto: '/competition/?c=' + seed.league_season_id },
	step('everything kept, read again from the database', `
		if (!(await until(() => $('.mg-sport.is-banner .mg-details .mg-event') && $('#mg-entities .mg-view3')))) return 'the page did not come back';
		await quiet();
		await view('entries');
		const b = banner();
		if (!/ renamed/.test($('.mg-details .mg-event').textContent)) return 'the name: ' + $('.mg-details .mg-event').textContent;
		if ($('.mg-details .mg-series').textContent !== 'Summer ${RUN}') return 'the season: ' + $('.mg-details .mg-series').textContent;
		const w = $('.mg-details .mg-when').textContent;
		if (!/Mondays/.test(w) || !/19:30/.test(w)) return 'the dates: ' + w;
		if (!/Basil/.test(b) || !/Player 16/.test(b)) return 'the venues or the referee: ' + b;
		if ($('.mg-sport.is-banner .mg-code').textContent !== sessionStorage.getItem('pc.code')) return 'the code: ' + $('.mg-sport.is-banner .mg-code').textContent;
		if (notes() !== ${JSON.stringify(NOTE)}) return 'the note: ' + notes();
		const t = (k) => $('#mg-rules .mg-rule[data-rule=' + k + ']').textContent;
		if (!/Best/i.test(t('win')) || !/7/.test(t('win')) || !/9/.test(t('discipline'))) return 'the tiles: ' + t('win') + ' / ' + t('discipline');
		if (count('confirmed') !== 18 || count('interested') !== 1) return 'Confirmed ' + count('confirmed') + ', Interested ' + count('interested');
		let e = await part('.mg-when'); if (e) return e;
		const c = card().querySelector('.mg-range');
		if (c.querySelector('.mg-range-line').textContent !== '12 nights · 1 skipped' || $('#mg-season-time').value !== '19:30') return 'the calendar: ' + c.querySelector('.mg-range-line').textContent + ' at ' + $('#mg-season-time').value;
		e = await tile('format'); if (e) return e;
		if ($('#mg-season-meets').value + ',' + $('#mg-season-per-night').value !== sessionStorage.getItem('pc.meets')) return 'the season format: ' + $('#mg-season-meets').value + ',' + $('#mg-season-per-night').value;
		e = await openList('confirmed'); if (e) return e;
		if (!rowOf('Player 17') || !quick('Player 17', 'paid').classList.contains('is-on') || !rowOf('Player 18')) return 'Player 17 and 18 are not on the Entries card as left';
		[...card().querySelectorAll('.mg-entry-settings')].find((x) => /Entry settings/.test(x.textContent)).click();
		if (!(await until(() => $('#mg-set-mode')))) return 'the entry settings did not open';
		const s = $('#mg-set-mode').value + ' ' + $('#mg-set-listed').checked + ' ' + $('#mg-set-faces').checked + ' ' + $('#mg-set-paid').checked;
		await close();
		return s === 'self_confirm true true false' ? null : 'the entry settings: ' + s;`, { shot: 'full' }),

	// ── Each card as it looks, open (pictures to look at; nothing changed) ──
	step('look: the Season name card', `const e = await part('.mg-series'); await sleep(500); return e;`, { shot: true }),
	step('look: the Season dates card', `const e = await part('.mg-when'); await sleep(500); return e;`, { shot: true }),
	step('look: the Status card', `const e = await part('.mg-status'); await sleep(500); return e;`, { shot: true }),
	step('look: the Details card', `const e = await space(); await sleep(500); return e;`, { shot: true }),
	step('look: the Notes screen', `card().querySelector('.mg-notes-open').click(); return (await until(() => card().querySelector('#mg-notes-in'))) ? (await sleep(600), null) : 'the Notes screen did not open';`, { shot: true }),
	step('look: the Rules screen', `let e = await space(); if (e) return e; card().querySelector('.mg-rules-open').click(); return (await until(() => card().querySelector('.mg-rules-body') && card().querySelector('.mg-rules-body').children.length)) ? (await sleep(600), null) : 'the Rules screen did not open';`, { shot: true }),
	step('look: the season format card', `const e = await tile('format'); await sleep(500); return e;`, { shot: true }),
	step('look: the Entries card', `const e = await openList('confirmed'); await sleep(500); return e;`, { shot: true }),
	step('look: a player’s screen', `const e = await openPerson('confirmed', 'Player 17'); await sleep(900); return e;`, { shot: true }),
	step('look: the entry settings', `let e = await openList('confirmed'); if (e) return e; [...card().querySelectorAll('.mg-entry-settings')].find((x) => /Entry settings/.test(x.textContent)).click(); return (await until(() => $('#mg-set-mode'))) ? (await sleep(600), null) : 'the entry settings did not open';`, { shot: true }),
	step('look: the standings and their columns card', `await close(); await view('standings'); $('#mg-entities .mg-view3-name').click(); const ok = await until(() => card() && card().querySelector('.mg-sc-cols .sc-names')); await sleep(500); return ok ? null : 'the standings card did not open';`, { shot: true }),
	step('look: the standings', `await close(); await sleep(300); return null;`, { shot: true }),
	step('back on Entries', `await view('entries'); return null;`),

	// ── Put back as the seed left it ──
	step('put back: the names, the rules, the notes', `
		let e = await part('.mg-event'); if (e) return e;
		set('#mg-name', sessionStorage.getItem('pc.league')); e = await save(); if (e) return e;
		e = await part('.mg-series'); if (e) return e;
		set('#mg-season', 'Summer'); e = await save(); if (e) return e;
		e = await tile('win'); if (e) return e;
		card().querySelector('tr[data-win=race_to]').click(); set('#mg-win-n', '5'); e = await save(); if (e) return e;
		e = await tile('discipline'); if (e) return e;
		card().querySelector('.mg-discipline[data-discipline="8ball"]').click(); e = await save(); if (e) return e;
		e = await space(); if (e) return e;
		card().querySelector('.mg-notes-open').click();
		const box = await until(() => card().querySelector('#mg-notes-in')); if (!box) return 'the Notes screen did not open';
		await sleep(500);
		set(box, '');
		pressSave(); await quiet();
		if (!(await until(() => /Notes cleared/.test(said())))) return 'the card says ' + said();
		await close();
		if (notes() || $('#mg-notes').getClientRects().length) return 'the pill stayed, or keeps room, with no note';
		return $('.mg-details .mg-event').textContent === sessionStorage.getItem('pc.league') && $('.mg-details .mg-series').textContent === 'Summer' ? null : 'the banner says ' + banner();`),
	step('put back: the entry settings and who is on which list', `
		let e = await openList('confirmed'); if (e) return e;
		[...card().querySelectorAll('.mg-entry-settings')].find((x) => /Entry settings/.test(x.textContent)).click();
		if (!(await until(() => $('#mg-set-mode')))) return 'the entry settings did not open';
		await sleep(500);
		set('#mg-set-mode', 'interested'); tick('#mg-set-faces', false); tick('#mg-set-paid', true);
		pressSave(); await quiet();
		if (!(await until(() => /Entry settings saved/.test(said())))) return 'the card says ' + said();
		for (const name of ['Player 17', 'Player 18']) {
			e = await openPerson('confirmed', name); if (e) return e;
			if (flip('Paid').checked) { flip('Paid').click(); e = await told(/Paid taken off/); if (e) return e; }
			act('interested').click();
			e = await told(/moved to Interested/); if (e) return e;
		}
		await close();
		const p = places();
		return count('confirmed') === 16 && count('interested') === 3 && p.words === '3 interested · 16 confirmed' ? null : 'Confirmed ' + count('confirmed') + ', Interested ' + count('interested');`),

	// ── New season, History, an earlier season read only ──
	step('New season: made, and the page moves to it', `
		let e = await part('.mg-series'); if (e) return e;
		set('#mg-next-name', 'Check ${RUN}');
		sessionStorage.setItem('pc.first', location.search);
		button('New season', card()).click();
		return null;`, { wait: 3000 }),
	step('the new season: the league’s, empty, with the first in History', `
		if (!(await until(() => location.search !== sessionStorage.getItem('pc.first') && $('.mg-sport.is-banner .mg-event') && $('#mg-entities .mg-places')))) return 'the page did not move to the new season';
		await quiet();
		if ($('.mg-details .mg-series').textContent !== 'Check ${RUN}') return 'the season line is ' + $('.mg-details .mg-series').textContent;
		if ($('.mg-details .mg-event').textContent !== sessionStorage.getItem('pc.league')) return 'not the same league: ' + $('.mg-details .mg-event').textContent;
		if (!/The Dive Club/.test(banner())) return 'the venues were not carried over: ' + banner();
		if (count('confirmed') !== 0 || count('interested') !== 0) return 'somebody is entered in a new season';
		const e = await part('.mg-series'); if (e) return e;
		const t = card().querySelector('.mg-series-box').textContent;
		await close();
		return /History/.test(t) && /Summer/.test(t) && /Winter/.test(t) ? null : 'History says ' + t;`, { shot: true }),
	step('its Ready to begin: each line opens the card that fixes it', `
		const lines = async () => { const e = await part('.mg-status'); if (e) throw new Error(e); return [...card().querySelectorAll('.mg-ready-line')]; };
		let l = await lines();
		const words = card().querySelector('.mg-ready .mg-sq-words').textContent;
		if (words !== 'Nobody is in the league yet') return 'Ready to begin says ' + words;
		const said2 = l.map((x) => x.querySelector('.person-name').textContent).join(' | ');
		if (said2 !== 'Nobody is in the league yet | No season dates yet') return 'the lines are ' + said2;
		l[0].click();
		if (!(await until(() => card() && card().querySelector('#mg-entry-search') && title() === 'Entries'))) return 'the first line did not open the Entries card';
		l = await lines();
		l[1].click();
		if (!(await until(() => card() && card().querySelector('.mg-range') && title() === 'Season dates'))) return 'the second line did not open the Season dates card';
		await close();
		return null;`),
	step('an earlier season from History: shown in place, read only', `
		let e = await part('.mg-series'); if (e) return e;
		const row = [...card().querySelectorAll('.mg-series-box .mg-entry')].find((b) => /Winter/.test(b.textContent)); if (!row) return 'Winter is not in History';
		row.click();
		return null;`, { wait: 3000 }),
	step('the earlier season says it is one, and its cards open locked', `
		if (!(await until(() => /back=/.test(location.search) && $('.mg-sport.is-banner .mg-event') && $('.mg-viewing-said')))) return 'the earlier season did not open';
		await quiet();
		if (!/another season of the league, read only/.test($('.mg-viewing-said').textContent)) return 'the line says ' + $('.mg-viewing-said').textContent;
		if (!/Finished/.test(badge())) return 'the badge says ' + badge();
		if (!/^Winter/.test($('.mg-details .mg-series').textContent)) return 'the season line is ' + $('.mg-details .mg-series').textContent;
		for (const [sel, what] of [['.mg-sport .mg-event', 'the name'], ['.mg-sport .mg-series', 'the season'], ['.mg-sport .mg-when', 'the dates'], ['.mg-sport .mg-status', 'the status badge'], ['#mg-rules .mg-rule[data-rule=win]', 'the Win condition tile'], ['#mg-rules .mg-rule[data-rule=format]', 'the Format tile']]) {
			const e = await locks(sel, what, 'This is an earlier season, shown as it was.'); if (e) return e;
		}
		return null;`, { shot: true }),

	// ── See it as a player ──
	{ name: 'back on the season', goto: '/competition/?c=' + seed.league_season_id },
	step('See it as a player: the cards lock, and the player’s own view shows', `
		if (!(await until(() => $('.mg-sport.is-banner .mg-details .mg-event') && $('#mg-entities .mg-places')))) return 'the page did not come back';
		await quiet();
		if (pill()) return 'the pill shows before the switch is on';
		let e = await part('.mg-status'); if (e) return e;
		const sw = await until(() => card().querySelector('#mg-as-player')); if (!sw) return 'no See it as a player on the Status card';
		await sleep(400);
		sw.click();
		if (!(await until(() => !card() && pill()))) return 'the card did not close on a pill: ' + pill();
		await quiet();
		if (!/Seeing it as a player/.test(pill())) return 'the pill says ' + pill();
		if ($$('.mg-entity-list[data-list=interested] .mg-entity-display').length || !/3 names down/.test($('.mg-entity-list[data-list=interested]').textContent)) return 'the names down show as to whoever runs it';
		const seen = [['.mg-sport .mg-event', 'the name'], ['.mg-sport .mg-series', 'the season'], ['.mg-sport .mg-when', 'the dates'], ['#mg-rules .mg-rule[data-rule=format]', 'the Format tile'], ['#mg-entities .mg-places', 'the places'], ['#mg-entities .mg-entity-list[data-list=confirmed]', 'the Confirmed list']];
		for (const [sel, what] of seen) { e = await locks(sel, what, 'Only the people running this league can change it.'); if (e) return e; }
		e = await space(); if (e) return e;
		if (card().querySelector('.mg-notes-open')) return 'Notes can be written while seen as a player';
		await close();
		const back = [...$('#mg-seen-as').querySelectorAll('button')].find((x) => /Run it again/.test(x.textContent)); if (!back) return 'the pill has no way back';
		back.click();
		if (!(await until(() => !pill()))) return 'the pill stayed';
		await quiet();
		return $('#mg-entities .mg-places').tagName === 'BUTTON' ? null : 'the places are not a button again';`, { shot: true }),

	// ── A team league: Away and Suspend, which the database keeps there alone ──
	{ name: 'a team league’s season', goto: '/competition/?c=' + seed.team_league_season_id },
	step('a team league: the players on no team are a Ready to begin line', `
		if (!(await until(() => $('.mg-sport.is-banner .mg-details .mg-event') && $('#mg-entities .mg-places')))) return 'the page did not come back';
		await quiet();
		if (!/Page check teams/.test($('.mg-details .mg-event').textContent)) return 'not the team league: ' + banner();
		if (!/5 vs 5/.test($('#mg-rules .mg-rule[data-rule=team]').textContent)) return 'the Team size tile says ' + $('#mg-rules .mg-rule[data-rule=team]').textContent;
		let e = await part('.mg-status'); if (e) return e;
		const lines = [...card().querySelectorAll('.mg-ready-line')].map((x) => x.querySelector('.person-name').textContent);
		if (!lines.includes('2 players are on no team')) return 'the lines are ' + lines.join(' | ');
		[...card().querySelectorAll('.mg-ready-line')].find((x) => /on no team/.test(x.textContent)).click();
		if (!(await until(() => card() && card().querySelector('#mg-entry-search') && title() === 'Entries'))) return 'the line did not open the Entries card';
		await close();
		return count('confirmed') === 2 ? null : 'Confirmed ' + count('confirmed');`),
	step('Away, a switch: the player keeps their place, marked Away', `
		let e = await openPerson('confirmed', 'Player 02'); if (e) return e;
		const moves = [...card().querySelectorAll('.mg-player-actions button')].map((b) => b.textContent).join(' | ');
		if (moves !== 'Move to Interested | Withdraw | Suspend | Remove') return 'the buttons are ' + moves;
		if (!flip('Away') || /Away until/.test(card().textContent)) return 'Away is not a switch';
		if (!act('team') || !/Move to a team/.test(act('team').textContent)) return 'no Move to a team for a player on no team';   // the move itself: competition-teams
		if (flip('Away').checked) return 'away to start';
		flip('Away').click(); e = await told(/Player 02 is away/); if (e) return e;
		if (!flip('Away').checked) return 'the switch did not hold';
		card().querySelector('.mg-card-back').click();
		if (!(await until(() => card().querySelector('#mg-entry-search') && rowOf('Player 02')))) return 'Back did not return to the list';
		if (!/Away/.test(rowOf('Player 02').textContent)) return 'the row says ' + rowOf('Player 02').textContent;
		await close();
		if (count('confirmed') !== 2) return 'a player away lost their place: ' + count('confirmed');
		if (!/Away/.test($('.mg-entity-list[data-list=confirmed]').textContent)) return 'the list does not say Away';
		e = await openPerson('confirmed', 'Player 02'); if (e) return e;
		if (!flip('Away').checked) return 'Away was not read back';
		flip('Away').click(); e = await told(/Player 02 is back/); if (e) return e;
		await close();
		return null;`, { shot: true }),
	step('Suspend asks first, the suspended grey in their place with Paid alone beside them, then lifted', `
		let e = await openPerson('confirmed', 'Player 02'); if (e) return e;
		sessionStorage.setItem('pc.confirm', 'no');
		act('suspend').click(); await quiet();
		sessionStorage.removeItem('pc.confirm');
		if (act('suspend').textContent !== 'Suspend') return 'answered no, the player was suspended all the same';
		act('suspend').click();
		e = await told(/Player 02 is suspended/); if (e) return e;
		if (title() !== 'Suspended' || act('suspend').textContent !== 'Lift the suspension' || flip('Away')) return 'suspended, the screen shows ' + title() + ' / ' + act('suspend').textContent;
		card().querySelector('.mg-card-back').click();
		if (!(await until(() => card().querySelector('#mg-entry-search') && rowOf('Player 02')))) return 'Back did not return to the list';
		if (!lineOf('Player 02').classList.contains('is-out') || lineOf('Player 02').querySelector('[data-choice]')) return 'Player 02 is not grey with Paid alone';
		if (!/Suspended/.test(rowOf('Player 02').textContent)) return 'the row does not say Suspended';
		await close();
		if (count('confirmed') !== 1) return 'the suspended still count as confirmed: ' + count('confirmed');
		e = await openPerson('confirmed', 'Player 02'); if (e) return e;
		act('suspend').click();
		e = await told(/suspension is lifted/); if (e) return e;
		await close();
		return count('confirmed') === 2 && asked().some((q) => /Suspend Player 02\\?/.test(q)) ? null : 'Confirmed ' + count('confirmed') + ' after lifting';`, { shot: true }),
	step('every question asked was answered', `
		const q = asked();
		return q.length >= 3 ? null : 'only these were asked: ' + JSON.stringify(q);`)
];

// Anyone who does not run it: what whoever runs it taps opens locked, Details and Rules as they are
const reader = (visitor) => [
	step('nothing outlined, no pill, and what whoever runs it taps opens locked', `
		await sleep(1800);
		if ($('.mg-page').dataset.tapCue || $('.mg-tap-cue')) return 'parts were outlined to tap for the ${visitor}';
		if (pill() || $('#mg-seen-as').getClientRects().length) return 'the seen-as pill shows to the ${visitor}';
		if (notes() || $('#mg-notes').getClientRects().length) return 'a note, or room for one, shows with none written';
		return await allSeen(${visitor === 'player'});`),
	step('the places and the lists: the names down a count only', `
		const p = places();
		if (!p || p.words !== '3 interested · 16 confirmed' || p.tag !== 'BUTTON') return 'the places say ' + (p ? p.words + ' as a ' + p.tag : 'nothing');
		if ($$('.mg-entity-list[data-list=confirmed] .mg-entity-display').length !== 16) return $$('.mg-entity-list[data-list=confirmed] .mg-entity-display').length + ' confirmed shown';
		const names = $$('.mg-entity-list[data-list=confirmed] .mg-entity-display').map((x) => x.textContent.trim());
		if (names[0] !== 'Player 01' || names[15] !== 'Player 16') return 'the confirmed are not in order of name: ' + names.join(', ');
		const i = $('.mg-entity-list[data-list=interested]');
		return count('interested') === 3 && /3 names down/.test(i.textContent) && !/Player 1[789]/.test(i.textContent) ? null : 'Interested shows ' + i.textContent;`),
	step('Details and the Rules screen, with nothing to change', `
		let e = await space(); if (e) return e;
		const facts = card().querySelector('.mg-facts').textContent;
		for (const w of ['Fixtures set in advance', 'Race to', '8-Ball', '1 vs 1', 'Taking entries']) if (!facts.includes(w)) return 'Details lacks ' + w + ': ' + facts;
		if (card().querySelector('.mg-notes-open')) return 'Notes can be written by the ${visitor}';
		card().querySelector('.mg-rules-open').click();
		if (!(await until(() => card().querySelector('.mg-rules-doc .mg-rules-body') && card().querySelector('.mg-rules-body').children.length))) return 'the Rules screen has no written rules';
		const tools = card().querySelector('.mg-league-doc-tools, input[type=file], #mg-doc-show-rules');
		const who = card().querySelector('.mg-rules-people').textContent;
		await close();
		if (tools) return 'the document tools show to the ${visitor}';
		return /Page Check Director/.test(who) ? null : 'who runs it is not on the Rules screen: ' + who;`, { shot: true }),
	step('the standings: sixteen players, by name while nothing is played', `
		await view('standings');
		if (!(await until(() => $$('.mg-standings-table tbody tr[data-key]').length === 16))) return $$('.mg-standings-table tbody tr[data-key]').length + ' rows in the standings';
		const e = ${visitor === 'player'} ? await locks('#mg-entities .mg-view3-name', 'beside the standings', 'Only the people running this league can change it.') : await nothing('#mg-entities .mg-view3-name', 'beside the standings');
		await view('entries');
		return e;`, { shot: true })
];

const player = (seed) => [
	...bannerSteps('player'),
	...reader('player'),
	step('Confirm you are playing, then read back after a reload', `
		const b = $('#mg-entities .mg-enter'); if (!b || b.textContent.trim() !== 'Confirm you are playing') return 'the button says ' + (b ? b.textContent : 'nothing');
		if (!/Are you playing/.test($('.mg-enter-line').textContent)) return 'the line says ' + $('.mg-enter-line').textContent;
		if ($$('#mg-entities .mg-enter').some((x) => /away/i.test(x.textContent))) return 'away is offered in a singles league';
		b.click(); await quiet();
		if (!(await until(() => $('#mg-entities .mg-enter') && $('#mg-entities .mg-enter').textContent.trim() === 'I am not playing'))) return 'the button did not change: ' + $('#mg-status').textContent;
		return /have said you are playing/.test($('.mg-enter-line').textContent) ? null : 'the line says ' + $('.mg-enter-line').textContent;`),
	{ name: 'reloaded', goto: '/competition/?c=' + seed.league_season_id },
	step('still said playing; then I am not playing, put back', `
		if (!(await until(() => $('#mg-entities .mg-enter')))) return 'the page did not come back';
		await quiet();
		const b = $('#mg-entities .mg-enter');
		if (b.textContent.trim() !== 'I am not playing') return 'after a reload the button says ' + b.textContent;
		b.click(); await quiet();
		return (await until(() => $('#mg-entities .mg-enter') && $('#mg-entities .mg-enter').textContent.trim() === 'Confirm you are playing')) ? null : 'the button did not change back: ' + $('#mg-status').textContent;`, { shot: true })
];

const signedOut = () => [
	...bannerSteps('signed-out'),
	...reader('signed-out'),
	step('Join this league is offered, and no rating shows', `
		const b = $('#mg-entities .mg-enter'); if (!b || b.textContent.trim() !== 'Join this league') return 'the button says ' + (b ? b.textContent : 'nothing');
		return null;`)
];

export default {
	path: (seed) => '/competition/?c=' + seed.league_season_id,
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	dialogs: true,
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed, visitor) => (visitor === 'director' ? director(seed) : visitor === 'player' ? player(seed) : signedOut())
};
