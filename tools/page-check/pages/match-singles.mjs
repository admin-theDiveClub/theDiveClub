// A singles match played through on the match page (docs/design/new-ui.md §6,
// P6), on the local copy, each run a match of its own:
//   Player 01   opens the old New Match address (it forwards to /match/?new=1),
//               adds Player 02 in the empty place, looks at each tile's card
//               (on Discipline: Record who breaks and B&F on, kept), sets a
//               time, starts the match, sees the More card (the four
//               tiles, When, Details), gives two frames, corrects the first
//               from the history on its card (tap the winner, new-ui.md §3.4,
//               P9: a break and finish on its chip; who broke moved, which
//               the card asks about first, left, then recorded as a win; the
//               way back to the break rule; the break's event; the other
//               player; the winner tapped again refused; Abandoned; then put
//               right), gives three more, sends the card,
//               and sees the finished match: Final score as squares, Details.
//   Player 02   opens that match and agrees the card.
//   director    (in no way part of it) watches the finished match: the
//               scorecard's card (who agreed it, Share) last on the page
//               (UV, 8 Dec; ui-list 184).
// On the stage, Player 01 also scrolls down and back to the top of the page:
// the bar goes again and its small arrow is left (UV, 8 Dec; ui-list 185).
//   signed out  is asked to sign in.
// The match Player 01 makes is handed on to the runs after (check.mjs, keep);
// run for one visitor alone, they open the seed's finished match instead.

const shown = (sel) => `(() => { const el = document.querySelector(${JSON.stringify(sel)}); return !!el && el.getClientRects().length > 0; })()`;
// The scorecard's card is the last thing on a finished match, Share in it
const cardLast = { name: 'the scorecard’s card is last on the page, Share in it', eval: `(() => {
	const c = document.getElementById('rv-card'); if (!c || !c.getClientRects().length) return 'no scorecard card on the finished match';
	let n = c.nextElementSibling; while (n && !n.getClientRects().length) n = n.nextElementSibling;
	if (n) return 'under the scorecard’s card: ' + (n.id || n.className || n.tagName);
	const below = [...c.parentElement.children].filter((x) => x !== c && x.getClientRects().length && x.getBoundingClientRect().top >= c.getBoundingClientRect().bottom - 1);
	if (below.length) return 'drawn under the scorecard’s card: ' + (below[0].id || below[0].className);
	return [...c.querySelectorAll('#result-actions button')].some((b) => b.textContent.trim() === 'Share') ? null : 'no Share on the scorecard’s card';
})()` };
// The bar on a page that keeps it out of the way: brought back by a long
// scroll up, it goes again at the top of the page, its arrow left. The page is
// made tall for the step, so there is a top to scroll back to.
const barAtTop = { name: 'at the top of the page the bar goes again, its arrow left', eval: `(async () => {
	const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
	const bar = document.querySelector('.site-nav'), tab = document.querySelector('.nav-peek');
	if (!bar || !tab) return 'no bar or no arrow on the page';
	if (!document.body.hasAttribute('data-nav-auto')) return 'the match page does not keep the bar out of the way';
	const was = document.body.style.minHeight;
	document.body.style.minHeight = '400vh';
	try {
		for (let y = 0; y <= 900; y += 150) { window.scrollTo(0, y); await sleep(60); }
		for (let y = 900; y >= 300; y -= 150) { window.scrollTo(0, y); await sleep(60); }
		await sleep(150);
		if (bar.classList.contains('is-hidden')) return 'a long scroll up did not bring the bar back';
		for (let y = 300; y >= 0; y -= 100) { window.scrollTo(0, y); await sleep(60); }
		await sleep(1600);
		if (!bar.classList.contains('is-hidden')) return 'the bar stayed at the top of the page';
		if (tab.hidden || !tab.getClientRects().length) return 'the bar went, and no arrow was left to bring it back';
		tab.click(); await sleep(400);
		return bar.classList.contains('is-hidden') ? 'the arrow did not bring the bar back' : null;
	} finally { document.body.style.minHeight = was; window.scrollTo(0, 0); }
})()` };
const closeCard = { name: 'close the card', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 500 };
// One frame to a side: the lag answered if it is asked, then the side's half of the pill
export const give = (side) => `(async () => {
	const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
	for (let i = 0; i < 30; i++) {
		const ask = document.querySelector('.mv-choice[data-for=home]');
		if (document.getElementById('mv-stage').hasAttribute('data-choice') && ask && !ask.disabled) { ask.click(); await sleep(500); }
		const hit = document.querySelector('#mv-p${side === 'home' ? 0 : 1} .mv-hit[data-act=result]');
		if (hit) { hit.click(); return null; }
		await sleep(200);
	}
	return 'the ${side} side could not be given a frame';
})()`;
// A frame's card, opened from the history (match.js, openFrameCard): tap the
// winner on the pop-up card, each tap kept at once, the card staying up
const fc = `
	const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
	const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await sleep(100); } return false; };
	const card = () => document.querySelector('dialog.mg-card[open] .mv-frame-card');
	const tw = () => card() && card().querySelector('.mg-tw');
	const ring = (i) => tw().querySelectorAll('.mg-tw-ring')[i];
	// Who broke: the site's three-stop switch between the sides (ui-list 176), read and tapped by its ends
	const cueOf = (root, i) => { const sel = root && root.querySelector('select.mg-tw-lag'); if (!sel) return null; const w = sel.closest('.tdc-tri'), mid = sel.closest('.mg-tw-mid'); return { sel, wrap: w, closest: (s) => w.closest(s), click: () => { const r = w.getBoundingClientRect(); w.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: r.left + r.height / 2 + (i ? 2 : 0) * (r.width - r.height) / 2, clientY: r.top + r.height / 2 })); }, classList: { contains: (c) => (c === 'is-on' ? sel.value === (i ? 'R' : 'L') : mid.classList.contains(c)) } }; };
	const cue = (i) => cueOf(tw(), i);
	const chip = (words) => [...card().querySelectorAll('.mg-chip')].find((b) => b.textContent === words);
	const line = () => document.querySelector('dialog.mg-card[open] .status').textContent;
	const stage = () => document.getElementById('mv-score-home').textContent + ':' + document.getElementById('mv-score-away').textContent;
	// Kept: the card and the stage both say it, and nothing is said of it (UV, 30 Oct: no line saying what a call did; only an error is)
	const kept = async (value, score) => { const ok = await until(() => tw() && tw().dataset.value === value && stage() === score); await sleep(900); return ok && tw().dataset.value === value && stage() === score && !line() ? null : 'the card says ' + (tw() && tw().dataset.value) + ', the stage ' + stage() + ', the line: ' + line(); };
`;
const frameCard = () => [
	{ name: 'a tap on frame 1 in the history', eval: `(() => { if (document.getElementById('cell-menu')) return 'the old menu is still on the page'; const c = document.querySelector('[data-act=editside][data-no="1"]'); if (!c) return 'frame 1 has no cell to tap'; c.click(); return null; })()`, wait: 700 },
	{ name: 'frame 1 on its card: tap the winner', eval: `(async () => {
		${fc}
		if (!tw()) return 'no card for the frame';
		if (document.querySelector('dialog.mg-card[open] h2').textContent !== 'Frame 1') return 'the card is called ' + document.querySelector('dialog.mg-card[open] h2').textContent;
		if (!document.querySelector('dialog.mg-card[open] .mg-card-save').hidden) return 'the card has a Save: a correction is kept at once';
		if (tw().dataset.value !== 'home' || ring(0).getAttribute('aria-pressed') !== 'true') return 'Player 01 is not shown as the winner';
		if ([...tw().querySelectorAll('.mg-tw-name')].map((n) => n.textContent).join(' v ') !== 'Player 01 v Player 02') return 'the sides are ' + [...tw().querySelectorAll('.mg-tw-name')].map((n) => n.textContent).join(' v ');
		return chip('Abandoned') && chip('Abandoned').getAttribute('aria-pressed') === 'false' ? null : 'no Abandoned chip';
	})()`, shot: true },
	{ name: 'a break and finish on its chip, kept at once', eval: `(async () => {
		${fc}
		if (!cue(0)) return 'who broke is not on the card, though this match records it';
		if (!cue(0).classList.contains('is-on')) return 'Player 01, who won the lag, is not shown as breaking frame 1';
		if (!chip('B&F') || chip('rB&F')) return 'the breaker who won is offered: ' + [...card().querySelectorAll('.mg-tw-chips .mg-chip')].map((b) => b.textContent).join(' ');
		// With nothing potted on the break it cannot be one: the frame stays a win, and the card says why
		chip('B&F').click(); await sleep(1500);
		if (chip('B&F').getAttribute('aria-pressed') === 'true' || !/needs a ball potted on the break/.test(line())) return 'a break and finish with no ball in off the break: ' + chip('B&F').getAttribute('aria-pressed') + ', the line: ' + line();
		chip('In').click();
		if (!(await until(() => chip('In') && chip('In').getAttribute('aria-pressed') === 'true'))) return 'In was not kept: ' + line();
		await sleep(700);
		chip('B&F').click();
		if (!(await until(() => chip('B&F') && chip('B&F').getAttribute('aria-pressed') === 'true'))) return 'the break and finish was not kept: ' + line();
		await sleep(900);
		if (chip('B&F').getAttribute('aria-pressed') !== 'true' || line()) return 'read again, the break and finish is gone, or something is said: ' + line();
		return stage() === '2:0' ? null : 'the score moved: ' + stage();
	})()`, wait: 600, shot: true },
	{ name: 'who broke moved under a break and finish: the card asks first', eval: `(async () => {
		${fc}
		const ask = () => card() && card().querySelector('.mv-frame-q');
		const answer = (words) => [...card().querySelectorAll('.mv-frame-row .btn')].find((b) => b.textContent === words);
		cue(1).click();
		if (!(await until(ask))) return 'nothing was asked: ' + line();
		if (ask().textContent !== 'Frame 1 can no longer be a break & finish' || !/has to go to the side that broke/.test(card().textContent)) return 'the card asks: ' + card().textContent;
		answer('Leave it as it is').click();
		if (!(await until(() => tw() && cue(0).classList.contains('is-on') && chip('B&F').getAttribute('aria-pressed') === 'true'))) return 'left as it is, the frame changed';
		cue(1).click();
		if (!(await until(ask))) return 'nothing was asked the second time';
		answer('Record it as a win').click();
		if (!(await until(() => tw() && cue(1).classList.contains('is-on') && tw().dataset.value === 'home' && !chip('B&F') && !!chip('rB&F') && chip('rB&F').getAttribute('aria-pressed') === 'false'))) return 'recorded as a win, the card says: ' + card().textContent + ' ' + line();
		return stage() === '2:0' ? null : 'the score moved: ' + stage();
	})()`, wait: 600, shot: true },
	{ name: 'back to the break rule, and the break’s event', eval: `(async () => {
		${fc}
		if (chip('Back to the rule').disabled) return 'Back to the rule is not offered once who broke was set by hand';
		chip('Back to the rule').click();
		if (!(await until(() => tw() && cue(0).classList.contains('is-on') && chip('Back to the rule').disabled))) return 'the break did not go back to the rule: ' + line();
		chip('Dry').click();
		if (!(await until(() => chip('Dry') && chip('Dry').getAttribute('aria-pressed') === 'true'))) return 'Dry was not kept: ' + line();
		chip('None').click();
		return (await until(() => chip('None') && chip('None').getAttribute('aria-pressed') === 'true' && chip('Dry').getAttribute('aria-pressed') === 'false')) ? null : 'None was not kept: ' + line();
	})()`, wait: 600, shot: true },
	{ name: 'the frame corrected to the other player, the card staying up', eval: `(async () => { ${fc} ring(1).click(); return kept('away', '1:1'); })()`, shot: true },
	{ name: 'the winner tapped again is refused, in words', eval: `(async () => {
		${fc}
		ring(1).click(); await sleep(600);
		return tw().dataset.value === 'away' && stage() === '1:1' && /Tap the other player/.test(line()) ? null : 'a second tap on the winner: ' + tw().dataset.value + ' ' + stage() + ' ' + line();
	})()` },
	{ name: 'abandoned, then given back to Player 01', eval: `(async () => {
		${fc}
		chip('Abandoned').click();
		if (!(await until(() => tw() && tw().dataset.value === '' && chip('Abandoned').getAttribute('aria-pressed') === 'true' && stage() === '1:0'))) return 'the frame was not abandoned: ' + stage() + ' ' + line();
		await sleep(500);
		ring(0).click();
		return kept('home', '2:0');
	})()`, wait: 600, shot: true },
	closeCard,
	{ name: 'the card put away, the score as it was', eval: `document.querySelector('dialog.mg-card[open]') ? 'the card is still up' : (${score(2, 0)})`, wait: 400 }
];
const more = `(() => { const q = document.querySelector('.mv-more-q'); if (!q) return 'no more button on the stage'; q.dispatchEvent(new MouseEvent('click', { bubbles: true })); return null; })()`;
const score = (home, away) => `(() => { const h = document.getElementById('mv-score-home').textContent, a = document.getElementById('mv-score-away').textContent; return h === '${home}' && a === '${away}' ? null : 'the stage says ' + h + ' : ' + a; })()`;
export const finished = [
	{ name: 'the finished match', expect: '#result-view:not([hidden]) #final-squares .mg-sq-meter', wait: 1200 },
	{ name: 'Final score as squares', eval: `(() => {
		const rows = document.querySelectorAll('#final-squares .rv-sq-side');
		if (rows.length !== 2) return rows.length + ' rows of squares';
		const won = (r) => r.querySelectorAll('.mg-sq-row > .is-in').length, all = (r) => r.querySelectorAll('.mg-sq-row > *').length;
		if (won(rows[0]) !== 5 || won(rows[1]) !== 0 || all(rows[0]) !== 5 || all(rows[1]) !== 5) return 'the squares say ' + won(rows[0]) + ' of ' + all(rows[0]) + ' and ' + won(rows[1]) + ' of ' + all(rows[1]);
		return document.getElementById('rv-frames-fold').open ? 'Frame by frame is open' : null;
	})()`, shot: 'full' },
	{ name: 'open Details', click: '#rv-details button', wait: 600 },
	{ name: 'the Details card', expect: 'dialog.mg-card[open] .mg-facts', shot: true },
	{ name: 'the Details card says the match', eval: `(() => { const t = document.querySelector('dialog.mg-card[open] .mg-facts').textContent; return /Win condition/.test(t) && /Discipline/.test(t) && /Frames played\\s*5/.test(t) ? null : 'Details says ' + t; })()` },
	closeCard
];

export default {
	db: 'local',
	state: 'match-toured',
	as: ['player', 'player2', 'director', 'signed-out'],
	path: (seed, visitor, width, kept) => (visitor === 'player' ? '/matches/new/' : '/match/?m=' + (kept.match || seed.match_done_id)),
	ready: '!document.getElementById("new-match").hidden ? !!document.querySelector("#nm-places .nm-place[data-side=away]") : (!document.getElementById("result-view").hidden || !document.getElementById("match-notice").hidden || !!document.getElementById("mv-score-home").textContent)',
	steps: (seed, visitor, width, kept) => {
		if (visitor === 'signed-out') return [
			{ name: 'asked to sign in', eval: '/Please sign in/.test(document.getElementById("match-notice").textContent) ? null : "no sign-in asked"', shot: true }
		];
		if (visitor === 'player2') return [
			{ name: 'the card to answer', expect: '#result-view:not([hidden]) #final-squares .mg-sq-meter', wait: 1000, shot: 'full' },
			{ name: 'agree the card', eval: `(() => { const b = document.querySelector('#result-view [data-act=agreecard]'); if (b) { b.click(); return null; } return /agreed|approved|published/i.test(document.getElementById('result-agreed').textContent + document.getElementById('result-label').textContent) || !${JSON.stringify(!!kept.match)} ? null : 'nothing to agree and the card is not agreed'; })()`, wait: 1800 },
			{ name: 'the card agreed', eval: `document.querySelector('#result-view [data-act=agreecard]') ? 'Looks right is still offered' : null`, shot: 'full' }
		];
		if (visitor === 'director') return [
			{ name: 'a watcher sees the finished match', expect: '#result-view:not([hidden]) #final-squares .mg-sq-meter', wait: 1000, shot: 'full' },
			{ name: 'nothing for a watcher to answer', eval: `document.querySelector('#result-view [data-act=agreecard], #result-view [data-act=submitcard]') ? 'a watcher is offered the card' : null` },
			cardLast,
			{ name: 'open Details', click: '#rv-details button', wait: 600 },
			{ name: 'the Details card', expect: 'dialog.mg-card[open] .mg-facts', shot: true },
			closeCard
		];
		return [
			{ name: 'the old address forwards', eval: 'location.pathname === "/match/" && new URLSearchParams(location.search).has("new") ? null : "New Match is at " + location.pathname + location.search' },
			{ name: 'New Match, one place empty', wait: 600, shot: true },
			{ name: 'Start waits for an opponent', eval: 'document.getElementById("nm-start").disabled ? null : "Start can be pressed with nobody to play"' },
			{ name: 'the four tiles', eval: '(() => { const n = document.querySelectorAll("#nm-rules .mg-rule").length; return n === 4 ? null : n + " tiles"; })()' },
			{ name: 'tap the empty place', click: '#nm-places .nm-place[data-side=away]', wait: 600 },
			{ name: 'the add box', expect: 'dialog.mg-card[open] #nm-search' },
			{ name: 'search', eval: '(() => { const s = document.getElementById("nm-search"); s.value = "Player 02"; s.dispatchEvent(new Event("input", { bubbles: true })); return null; })()', wait: 1200 },
			{ name: 'the player found', expect: 'dialog.mg-card[open] .pick-result', shot: true },
			{ name: 'tap the player', eval: '(() => { const b = [...document.querySelectorAll("dialog.mg-card[open] .pick-result")].find((r) => r.querySelector(".person-name").textContent === "Player 02"); if (!b) return "Player 02 is not among the results"; b.click(); return null; })()', wait: 700 },
			{ name: 'both places filled', eval: '(() => { if (document.querySelector("dialog.mg-card[open]")) return "the card stayed up"; const t = document.querySelector("#nm-places .nm-place[data-side=away]").textContent; return /Player 02/.test(t) && !document.getElementById("nm-start").disabled ? null : "the away place says " + t; })()', shot: true },
			{ name: 'open Win condition', click: '#nm-rules .mg-rule[data-rule=win]', wait: 600 },
			{ name: 'the Win condition card', expect: 'dialog.mg-card[open] .mg-card-save', shot: true },
			closeCard,
			{ name: 'open Discipline', click: '#nm-rules .mg-rule[data-rule=discipline]', wait: 600 },
			{ name: 'the Discipline card', expect: 'dialog.mg-card[open] .mg-card-save' },
			// Who breaks recorded and the break and finish on, so a frame's card has its cue balls and its special wins (P9)
			{ name: 'Record who breaks and B&F on', eval: `(() => {
				const key = (k) => document.querySelector('dialog.mg-card[open] button.mg-break[data-key=' + k + ']');
				if (!key('track_breaks') || !key('break_finish')) return 'the Breaks tree is not on the Discipline card';
				if (!key('track_breaks').classList.contains('is-on')) key('track_breaks').click();
				if (!key('break_finish').classList.contains('is-on')) key('break_finish').click();
				return key('track_breaks').classList.contains('is-on') && key('break_finish').classList.contains('is-on') ? null : 'the tree did not take the taps';
			})()`, wait: 300, shot: true },
			{ name: 'Save keeps the discipline', eval: 'document.querySelector("dialog.mg-card[open] .mg-card-save").click()', wait: 900 },
			{ name: 'the card put away', eval: 'document.querySelector("dialog.mg-card[open]") ? "the Discipline card stayed up" : null' },
			{ name: 'open the type', click: '#nm-rules .mg-rule[data-rule=team]', wait: 600 },
			{ name: 'the type’s card', expect: 'dialog.mg-card[open] .mg-types .mg-size[data-type=singles].is-on', shot: true },
			closeCard,
			{ name: 'open Officials', click: '#nm-rules .mg-rule[data-rule=officials]', wait: 600 },
			{ name: 'the Officials card', expect: 'dialog.mg-card[open] #nm-referee-search', shot: true },
			closeCard,
			{ name: 'open When', click: '#nm-when button', wait: 600 },
			{ name: 'the date card', expect: 'dialog.mg-card[open] .mg-cal', shot: true },
			closeCard,
			{ name: 'Start', eval: 'document.getElementById("nm-start").click()', leaves: true },
			{ name: 'the match opens', keep: 'match', from: 'new URLSearchParams(location.search).get("m")', wait: 1500 },
			{ name: 'on the stage', eval: 'location.pathname === "/match/" && !new URLSearchParams(location.search).has("new") && !document.getElementById("match-page").hidden ? null : "not on the match: " + location.pathname + location.search', shot: true },
			barAtTop,
			{ name: 'open More', eval: more, wait: 700 },
			{ name: 'the More card', expect: 'dialog.mg-card[open] .mv-more-card .mg-rule', shot: true },
			{ name: 'the four tiles on the match', eval: '(() => { const t = [...document.querySelectorAll("dialog.mg-card[open] .mv-more-card .mg-rule")]; if (t.length !== 4) return t.length + " tiles"; return t[2].getAttribute("aria-disabled") === "true" ? "the type cannot be changed before a frame is in" : null; })()' },
			{ name: 'open Win condition from More', click: 'dialog.mg-card[open] .mg-rule[data-rule=win]', wait: 700 },
			{ name: 'the competition’s Win condition card', expect: 'dialog.mg-card[open] .mg-card-save', shot: true },
			{ name: 'Save keeps it', eval: 'document.querySelector("dialog.mg-card[open] .mg-card-save").click()', wait: 1800 },
			{ name: 'back on More, saved', expect: 'dialog.mg-card[open] .mv-more-card .mg-rule' },
			{ name: 'open Details from More', eval: '(() => { const b = [...document.querySelectorAll("dialog.mg-card[open] .mv-more-card .mg-entry-settings")].find((r) => r.querySelector(".person-name").textContent === "Details"); if (!b) return "no Details row"; b.click(); return null; })()', wait: 700 },
			{ name: 'Details on a live match', expect: 'dialog.mg-card[open] .mg-facts', shot: true },
			closeCard,
			...[1, 2, 3, 4, 5].flatMap((n) => [
				{ name: 'frame ' + n + ' to Player 01', eval: give('home'), wait: 1300 },
				...(n < 5 ? [{ name: 'the score after frame ' + n, eval: score(n, 0) }] : []),
				// A frame corrected from the history, with two played
				...(n === 2 ? frameCard() : [])
			]),
			{ name: 'the card asked for', expect: '#overlay:not([hidden]) [data-act=finishmatch]', shot: true },
			{ name: 'send the card', click: '#overlay [data-act=finishmatch]', wait: 2200 },
			...finished
		];
	}
};
