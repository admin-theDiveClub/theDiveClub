// A singles match played through on the match page (docs/design/new-ui.md §6,
// P6), on the local copy, each run a match of its own:
//   Player 01   opens the old New Match address (it forwards to /match/?new=1),
//               adds Player 02 in the empty place, looks at each tile's card,
//               sets a time, starts the match, sees the More card (the four
//               tiles, When, Details), gives five frames, sends the card, and
//               sees the finished match: Final score as squares, Details.
//   Player 02   opens that match and agrees the card.
//   director    (in no way part of it) watches the finished match.
//   signed out  is asked to sign in.
// The match Player 01 makes is handed on to the runs after (check.mjs, keep);
// run for one visitor alone, they open the seed's finished match instead.

const shown = (sel) => `(() => { const el = document.querySelector(${JSON.stringify(sel)}); return !!el && el.getClientRects().length > 0; })()`;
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
			{ name: 'the Discipline card', expect: 'dialog.mg-card[open] .mg-card-save', shot: true },
			closeCard,
			{ name: 'open Team size', click: '#nm-rules .mg-rule[data-rule=team]', wait: 600 },
			{ name: 'the Team size card', expect: 'dialog.mg-card[open] .mg-sizes .mg-size.is-on', shot: true },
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
			{ name: 'open More', eval: more, wait: 700 },
			{ name: 'the More card', expect: 'dialog.mg-card[open] .mv-more-card .mg-rule', shot: true },
			{ name: 'the four tiles on the match', eval: '(() => { const t = [...document.querySelectorAll("dialog.mg-card[open] .mv-more-card .mg-rule")]; if (t.length !== 4) return t.length + " tiles"; return t[2].getAttribute("aria-disabled") === "true" ? null : "Team size can be pressed on a match that exists"; })()' },
			{ name: 'open Win condition from More', click: 'dialog.mg-card[open] .mg-rule[data-rule=win]', wait: 700 },
			{ name: 'the competition’s Win condition card', expect: 'dialog.mg-card[open] .mg-card-save', shot: true },
			{ name: 'Save keeps it', eval: 'document.querySelector("dialog.mg-card[open] .mg-card-save").click()', wait: 1800 },
			{ name: 'back on More, saved', expect: 'dialog.mg-card[open] .mv-more-card .mg-rule' },
			{ name: 'open Details from More', eval: '(() => { const b = [...document.querySelectorAll("dialog.mg-card[open] .mv-more-card .mg-entry-settings")].find((r) => r.querySelector(".person-name").textContent === "Details"); if (!b) return "no Details row"; b.click(); return null; })()', wait: 700 },
			{ name: 'Details on a live match', expect: 'dialog.mg-card[open] .mg-facts', shot: true },
			closeCard,
			...[1, 2, 3, 4, 5].flatMap((n) => [
				{ name: 'frame ' + n + ' to Player 01', eval: give('home'), wait: 1300 },
				...(n < 5 ? [{ name: 'the score after frame ' + n, eval: score(n, 0) }] : [])
			]),
			{ name: 'the card asked for', expect: '#overlay:not([hidden]) [data-act=finishmatch]', shot: true },
			{ name: 'send the card', click: '#overlay [data-act=finishmatch]', wait: 2200 },
			...finished
		];
	}
};
