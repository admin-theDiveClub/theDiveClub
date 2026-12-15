// Anyone opens a tournament's cards and sees what is set; the controls are
// locked for whoever does not run it (UV, 8 Dec; DECISIONS 8 Dec; ui-list 178,
// 183, 186). On the seed's full tournament (public: a date, two venues, a
// referee, recurring, four confirmed, a draw), as a player, signed out, and
// the director, who sees it as a player through the Status card's switch.
//
// For whoever only looks, each card opens locked: the line under its title,
// no Save, every control off but the rows that only move to another screen
// (which are locked in turn), and none of what acts (Add, a cross, Delete,
// Start, Publish, Clear result). The picture, the short code, Interested and
// Run the draw stay closed; signed out, a round's win condition too. A match's
// card is one card for everybody. For the director nothing is locked. No
// writes but the director's switch, which is kept in the browser. A started
// match's card is competition-locked-match's, on the seed's other tournament
// (a match once started cannot be put back to not started, and this
// tournament's players must stay its entries for the other checks).
export const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(120); } return null; };
// The network gone quiet, waited for no longer than 10 s (a call that never comes back must fail a step, not hang the run)
let stalled = false;
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await Promise.race([TDCNet.quiet(), sleep(10000).then(() => { stalled = true; })]); await sleep(350); };
const card = () => $('dialog.mg-card[open]');
const close = async () => { if (card()) card().querySelector('.cc-icon[aria-label=Close]').click(); await until(() => !card()); await sleep(250); };
const LINE = 'Only the people running this tournament can change it.';
const LIVE = '.mg-entry-settings, .mg-mc-open, .mg-as-player, .mg-series-box .mg-entry, .mg-sc-out';
// What is wrong with the locked card that is up, or null
const lockedCard = (what) => {
	const d = card();
	if (!d) return what + ': no card opened';
	if (!d.classList.contains('is-locked')) return what + ': the card is not locked';
	const line = d.querySelector('.mg-card-locked');
	if (!line || line.hidden || line.textContent !== LINE) return what + ': the line says ' + JSON.stringify(line && !line.hidden ? line.textContent : null);
	if (!d.querySelector('.mg-card-save').hidden) return what + ': Save is shown';
	const on = [...d.querySelectorAll('.mg-card-body :is(button, input, select, textarea)')].filter((el) => !el.closest('[hidden]') && !el.disabled && !el.closest(LIVE));
	if (on.length) return what + ': still live: ' + on.slice(0, 4).map((el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + '.' + el.className + ' ' + JSON.stringify((el.textContent || '').trim().slice(0, 24))).join('; ');
	const arrows = [...d.querySelectorAll('.mg-card-body .tdc-stepper > .tdc-chevron')].filter((el) => el.getClientRects().length);
	if (arrows.length) return what + ': ' + arrows.length + ' number arrow(s) shown';
	return null;
};
// A tap that opens a locked card: tap, check, then what the card must hold
// (has) and must not (hasNot), then close
const opens = async (sel, what, has, hasNot) => {
	const el = $(sel);
	if (!el) return 'no ' + what + ' on the page';
	el.click();
	await until(card);
	await quiet();
	let bad = lockedCard(what);
	const d = card();
	if (!bad && d) {
		for (const h of has || []) if (!d.querySelector('.mg-card-body ' + h) || !d.querySelector('.mg-card-body ' + h).getClientRects().length) { bad = what + ': not shown: ' + h; break; }
		for (const h of hasNot || []) { const x = [...d.querySelectorAll('.mg-card-body ' + h)].find((n) => n.getClientRects().length); if (x) { bad = what + ': should not be there: ' + h; break; } }
	}
	if (bad) { await close(); return bad; }
	return null;
};
const actButton = (words) => card() && [...card().querySelectorAll('.mg-run-actions button, .mg-mc-acts button')].find((b) => b.textContent.trim().startsWith(words));
// See it as a player, through the Status card's switch (locked or not)
const seeAs = async (on) => {
	$('.mg-sport .mg-status').click(); await until(card); await quiet();
	const sw = $('#mg-as-player');
	if (!sw) { await close(); return 'no switch on the Status card'; }
	if (sw.disabled) { await close(); return 'the switch is off'; }
	if (sw.checked === on) { await close(); return null; }
	sw.click(); await until(() => !card(), 9000); await quiet();
	const p = $('#mg-seen-as'), shown = !!(p && !p.hidden);
	return shown === on ? null : 'the pill is ' + (shown ? 'still shown' : 'not shown');
};
// A tap that must open nothing
const shut = async (sel, what) => { const el = $(sel); if (!el) return 'no ' + what + ' on the page'; el.click(); await sleep(500); if (!card()) return null; const t = card().querySelector('h2').textContent; await close(); return 'a tap on ' + what + ' opened ' + t; };
`;
export const js = (body) => '(async () => { ' + H + body + ' })()';
// One card opened locked, pictured, closed
const locked = (name, sel, has, hasNot, shot) => [
	{ name, eval: js('return await opens(' + JSON.stringify(sel) + ', ' + JSON.stringify(name) + ', ' + JSON.stringify(has || []) + ', ' + JSON.stringify(hasNot || []) + ');'), shot: shot === false ? undefined : true },
	{ name: name + ': closed', eval: js('await close(); return null;') }
];

const looking = (visitor) => [
	...locked('Event name', '.mg-sport .mg-event', ['#mg-name']),
	{ name: 'the name is shown in its box', eval: js(`$('.mg-sport .mg-event').click(); await until(card); const v = $('#mg-name').value; await close(); return v.includes('Page check full') ? null : 'the name box holds ' + JSON.stringify(v);`) },
	...locked('Season name', '.mg-sport .mg-series', ['#mg-season', '#mg-recurring'], ['.mg-next-box']),
	...locked('Date and time', '.mg-sport .mg-when', ['.mg-cal']),
	...locked('Venues', '.mg-sport .mg-venue', ['.venue-pill'], ['.venue-pill-remove', 'input']),
	{ name: 'both venues named', eval: js(`$('.mg-sport .mg-venue').click(); await until(card); const t = card().querySelector('.mg-card-body').textContent; await close(); return t.includes('The Dive Club') && t.includes('Basil') ? null : 'the venues card says ' + JSON.stringify(t);`) },
	...locked('Co-ordinators', '.mg-sport .mg-directors', ['.mg-official', '.mg-approval-open'], ['.mg-remove', '.mg-add-box', '.mg-add-go']),
	{ name: 'Scores and approval, locked in turn', eval: js(`$('.mg-sport .mg-directors').click(); await until(card); await quiet(); card().querySelector('.mg-approval-open').click(); await sleep(900);
		const t = card().querySelector('h2').textContent; if (t !== 'Scores and approval') { await close(); return 'the row went to ' + JSON.stringify(t); }
		const bad = lockedCard('Scores and approval'); if (bad) { await close(); return bad; }
		if (!card().querySelector('.mg-approval button')) { await close(); return 'no approval tree on the screen'; }
		return null;`), shot: true },
	{ name: 'Back still works', eval: js(`card().querySelector('.mg-card-back').click(); await sleep(900); const t = card().querySelector('h2').textContent; const bad = lockedCard('Co-ordinators again'); await close(); return bad || (/ordinator/i.test(t) ? null : 'Back went to ' + JSON.stringify(t));`) },
	...locked('Status', '.mg-sport .mg-status', ['.mg-status-table', '#mg-set-listed'], visitor === 'director' ? ['.mg-delete'] : ['.mg-delete', '.mg-as-player']),
	...locked('Win condition', '#mg-rules .mg-rule[data-rule=win]', []),
	...locked('Discipline', '#mg-rules .mg-rule[data-rule=discipline]', []),
	...locked('Format', '#mg-rules .mg-rule[data-rule=format]', ['.mg-format-choice', '#mg-format-max']),   // the maximum is on the Format and the Players cards (UV, 8 and 15 Dec; ui-list 190)
	...locked('Players', '#mg-rules .mg-rule[data-rule=team]', ['.mg-sizes', '#mg-set-fee', '#mg-format-max']),   // the team size and the entry settings (UV, 15 Dec)
	...locked('Entries', '#mg-entities .mg-places', ['.mg-places-head', '.mg-entry-settings'], ['.mg-entry-rows', '.mg-add-box', 'textarea']),
	{ name: 'Entry settings, locked in turn', eval: js(`$('#mg-entities .mg-places').click(); await until(card); await quiet(); card().querySelector('.mg-entry-settings').click(); await sleep(900);
		const bad = lockedCard('Entry settings'); if (bad) { await close(); return bad; }
		if (!card().querySelector('#mg-set-fee')) { await close(); return 'no entry settings on the screen'; }
		if (card().querySelector('#mg-set-max')) { await close(); return 'the maximum is still on Entry settings'; }
		return null;`), shot: true },
	{ name: 'Entry settings: closed', eval: js('await close(); return null;') },
	{ name: 'the picture stays closed', eval: js(`return await shut('.mg-sport .mg-pic', 'the picture');`) },
	{ name: 'the short code stays closed', eval: js(`return $('.mg-sport .mg-code') ? await shut('.mg-sport .mg-code', 'the short code') : null;`) },
	{ name: 'Interested stays closed', eval: js(`return await shut('#mg-entities .mg-entity-list[data-list=interested]', 'the Interested list');`) },
	{ name: 'Run the draw stays closed', eval: js(`return await shut('#mg-matches', 'the draw’s own space');`) },
	visitor === 'signed-out'
		? { name: 'a round’s win condition stays closed, signed out', eval: js(`return await shut('#mg-matches .mg-round-head', 'a round’s name');`) }
		: { name: 'a round’s win condition', eval: js(`const bad = await opens('#mg-matches .mg-round-head', 'a round', [], ['.mg-rule-reset', '.mg-run-actions']); await close(); return bad;`) },
	// A match: one card for everybody
	{ name: 'a match’s card, locked', eval: js(`const bad = await opens('#mg-matches .mg-match.has-sides', 'a match', [], ['.mg-run-actions', '.mg-mc-acts', '.mg-mc-hang']); if (bad) return bad;
		if (!card().querySelector('.mg-mc')) { await close(); return 'no match card'; }
		return null;`), shot: true },
	{ name: 'a match’s card: closed', eval: js('await close(); return null;') },
	// The Account card is the person's own, so the page's lock is never on it, nor on
	// its screens; the event's cards stay locked after it (UV, 15 Dec)
	...(visitor === 'signed-out' ? [] : [
		{ name: 'the Account card is never locked', eval: js(`$('#nav-profile').click(); await until(() => $('#nav-account.open')); $('#nav-account-open').click(); await until(card); await quiet();
			const free = (what) => { const d = card(); return !d ? what + ': no card' : d.classList.contains('is-locked') ? what + ': locked' : [...d.querySelectorAll('.mg-card-body button')].some((b) => b.disabled) ? what + ': a button is off' : null; };
			let bad = free('Account');
			if (!bad) { card().querySelector('.mg-account-rows button').click(); await until(() => card().querySelector('h2').textContent === 'Personal details'); await quiet(); bad = card().querySelector('h2').textContent !== 'Personal details' ? 'Personal details did not open' : free('Personal details') || (card().querySelector('.mg-card-save').hidden ? 'Personal details: no Save' : null); }
			if (!bad) { card().querySelector('.mg-card-back').click(); await until(() => card().querySelector('h2').textContent === 'Account'); await quiet(); bad = free('Account, after Back'); }
			return bad;`), shot: true },
		{ name: 'the event’s cards are still locked after it', eval: js(`await close(); if ($('#nav-account.open')) $('#nav-profile').click(); await sleep(400); const bad = await opens('.mg-sport .mg-event', 'Event name after Account', [], []); await close(); return bad;`) }
	]),
	// The QR and the details are everybody's, as before
	{ name: 'the QR is everybody’s', eval: js(`$('.mg-sport .mg-qr').click(); await until(card); const d = card(); if (!d) return 'no QR card'; const bad = d.classList.contains('is-locked') ? 'the QR card is locked' : !d.querySelector('.mg-card-qr-share') || d.querySelector('.mg-card-qr-share').disabled ? 'Share is off' : null; await close(); return bad;`) }
];

export default {
	path: (seed) => '/competition/?c=' + seed.full_tournament_id,
	db: 'local',
	as: ['player', 'signed-out', 'director'],
	ready: '!!document.querySelector(".mg-sport.is-banner") && document.querySelectorAll("#mg-rules .mg-rule").length === 4',
	steps: (seed, visitor) => (visitor !== 'director' ? looking(visitor) : [
		// The director: nothing locked
		{ name: 'the director’s name card is not locked', eval: js(`$('.mg-sport .mg-event').click(); await until(card); const d = card(); const bad = !d ? 'no card' : d.classList.contains('is-locked') ? 'locked for the director' : d.querySelector('.mg-card-save').hidden ? 'no Save' : $('#mg-name').disabled ? 'the name box is off' : null; await close(); return bad;`) },
		{ name: 'the director’s match card has its buttons', eval: js(`$('#mg-matches .mg-match.has-sides').click(); await until(card); await quiet(); const d = card(); const bad = !d ? 'no card' : d.classList.contains('is-locked') ? 'locked for the director' : !actButton('Start match') ? 'no Start match' : null; await close(); return bad;`), shot: true },
		// Seen as a player: the Status card's switch, then every card as a player has it
		{ name: 'See it as a player', eval: js('return await seeAs(true);') },
		...looking(visitor),
		// The way back: the same switch, live on the locked Status card
		{ name: 'the switch is live on the locked Status card', eval: js(`$('.mg-sport .mg-status').click(); await until(card); await quiet(); const bad = lockedCard('Status, as a player'); const sw = $('#mg-as-player'); const off = bad || (!sw ? 'no switch' : sw.disabled ? 'the switch is off' : !sw.checked ? 'the switch is not on' : null); if (off) { await close(); return off; } return null;`), shot: true },
		{ name: 'and switches back', eval: js(`$('#mg-as-player').click(); await until(() => !card(), 9000); await quiet(); const p = $('#mg-seen-as'); if (p && !p.hidden) return 'the pill still shows'; $('.mg-sport .mg-event').click(); await until(card); const bad = card().classList.contains('is-locked') ? 'still locked after switching back' : null; await close(); return bad;`) }
	])
};
