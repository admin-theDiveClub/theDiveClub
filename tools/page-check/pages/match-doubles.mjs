// A doubles match played through on the match page (docs/design/new-ui.md §6,
// P6), on the local copy, each run a match of its own:
//   Player 01   New Match (/match/?new=1): the type to Doubles, Player 03 as
//               partner, Players 02 and 04 opposite, the opponents' seats
//               swapped on their ordered rows, Start; five frames; the card.
//   Player 02   (an opponent) opens it and agrees the card.
//   Player 03   (the partner) sees the finished match.
//   director    (in no way part of it) watches.
// The match Player 01 makes is handed on to the runs after (check.mjs, keep);
// run for one visitor alone, they open the seed's doubles match instead, which
// has not been played.
import { give } from './match-singles.mjs';

const closeCard = { name: 'close the card', eval: 'document.querySelector("dialog.mg-card .cc-icon[aria-label=Close]").click()', wait: 500 };
const search = (name) => [
	{ name: 'search for ' + name, eval: `(() => { const s = document.getElementById('nm-search'); if (!s) return 'no search on the card'; s.value = ${JSON.stringify(name)}; s.dispatchEvent(new Event('input', { bubbles: true })); return null; })()`, wait: 1200 },
	{ name: 'tap ' + name, eval: `(() => { const b = [...document.querySelectorAll('dialog.mg-card[open] .pick-result')].find((r) => r.querySelector('.person-name').textContent === ${JSON.stringify(name)}); if (!b) return ${JSON.stringify(name)} + ' is not among the results'; b.click(); return null; })()`, wait: 800 }
];
const seatsSay = (side, names) => `(() => { const t = [...document.querySelectorAll('#nm-places .nm-place[data-side=${side}] .nm-seat-name')].map((n) => n.textContent).join(', '); return t === ${JSON.stringify(names)} ? null : 'the ${side} side says ' + t; })()`;

export default {
	db: 'local',
	state: 'match-toured',
	as: ['player', 'player2', 'player3', 'director'],
	path: (seed, visitor, width, kept) => (visitor === 'player' ? '/match/?new=1' : '/match/?m=' + (kept.doubles || seed.match_doubles_id)),
	ready: '!document.getElementById("new-match").hidden ? !!document.querySelector("#nm-places .nm-place[data-side=away]") : (!document.getElementById("result-view").hidden || !!document.getElementById("mv-score-home").textContent)',
	steps: (seed, visitor, width, kept) => {
		if (visitor !== 'player') {
			if (!kept.doubles) return [{ name: 'the doubles stage', wait: 900, shot: true }];
			return visitor === 'player2' ? [
				{ name: 'the finished match, settled', eval: '/Final/.test(document.querySelector(".mv-new-final-label")?.textContent || "") && document.querySelectorAll(".mv-new-who .mv-new-name-line").length === 4 ? null : "not the finished doubles match"', wait: 1000, shot: true },
				{ name: 'agree the card', eval: `(() => { const b = document.querySelector('#result-view [data-act=agreecard]'); if (b) b.click(); return null; })()`, wait: 1800 },
				{ name: 'the card agreed', eval: `document.querySelector('#result-view [data-act=agreecard]') ? 'Looks right is still offered' : null`, shot: 'full' }
			] : [
				{ name: 'the finished doubles match', eval: '/Final/.test(document.querySelector(".mv-new-final-label")?.textContent || "") && document.querySelectorAll(".mv-new-who .mv-new-name-line").length === 4 ? null : "not the finished doubles match"', wait: 1000, shot: true },
				{ name: 'open Details', click: '#mv-new-more button', wait: 600 },
				{ name: 'Details says doubles', eval: `(() => { const t = document.querySelector('dialog.mg-card[open] .mg-facts').textContent; return /Type\\s*Doubles/.test(t) ? null : 'Details says ' + t; })()`, shot: true },
				closeCard
			];
		}
		return [
			{ name: 'open the type', click: '#nm-rules .mg-rule[data-rule=team]', wait: 600 },
			{ name: 'choose Doubles', eval: `(() => { const b = document.querySelector('dialog.mg-card[open] .mg-size[data-type=doubles]'); if (!b) return 'no Doubles'; b.click(); return null; })()`, wait: 300, shot: true },
			{ name: 'Save', eval: 'document.querySelector("dialog.mg-card[open] .mg-card-save").click()', wait: 700 },
			{ name: 'two seats a side', eval: `(() => { const n = document.querySelectorAll('#nm-places .nm-seat').length; return n === 4 && document.getElementById('nm-start').disabled ? null : n + ' seats, or Start can be pressed'; })()`, shot: true },
			{ name: 'tap your side', click: '#nm-places .nm-place[data-side=home]', wait: 600 },
			{ name: 'your side’s card', expect: 'dialog.mg-card[open] #nm-search', shot: true },
			...search('Player 03'),
			{ name: 'your side filled', eval: seatsSay('home', 'Player 01, Player 03') },
			{ name: 'tap the opponents', click: '#nm-places .nm-place[data-side=away]', wait: 600 },
			...search('Player 02'),
			...search('Player 04'),
			{ name: 'the opponents filled', eval: seatsSay('away', 'Player 02, Player 04'), shot: true },
			{ name: 'open the opponents again', click: '#nm-places .nm-place[data-side=away]', wait: 600 },
			{ name: 'their seats as ordered rows', eval: `(() => { const rows = document.querySelectorAll('dialog.mg-card[open] .mg-member'); if (rows.length !== 2) return rows.length + ' rows'; return document.querySelectorAll('dialog.mg-card[open] .mg-member .mg-drag').length === 2 && document.querySelector('dialog.mg-card[open] .mg-member-number').textContent === '1' ? null : 'the rows have no handle or number'; })()`, shot: true },
			{ name: 'move the second up by its arrow key', eval: `(() => { const h = document.querySelectorAll('dialog.mg-card[open] .mg-member .mg-drag')[1]; h.focus(); h.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true })); return null; })()`, wait: 500 },
			{ name: 'the seats swapped', eval: seatsSay('away', 'Player 04, Player 02'), shot: true },
			closeCard,
			{ name: 'Start', eval: 'document.getElementById("nm-start").click()', leaves: true },
			{ name: 'the match opens', keep: 'doubles', from: 'new URLSearchParams(location.search).get("m")', wait: 1500 },
			{ name: 'the doubles stage', eval: '(() => { const n = [...document.querySelectorAll(".mv-new-who .mv-new-name-line")]; return n.length === 4 && n.every((x) => x.scrollWidth <= x.clientWidth + 1) ? null : n.length + " names on the stage, or one is cut"; })()', shot: true },
			...[1, 2, 3, 4, 5].map((n) => ({ name: 'frame ' + n + ' to the home pair', eval: give('home'), wait: 1300 })),
			{ name: 'send the card', eval: '(() => { const b = [...document.querySelectorAll("#mv-new button")].find((x) => /^Submit/.test(x.textContent) && x.getClientRects().length); if (!b) return "no Submit on the table"; b.click(); return null; })()', wait: 2200, shot: true },
			{ name: 'the finished match', eval: '/Final/.test(document.querySelector(".mv-new-final-label")?.textContent || "") && document.querySelectorAll(".mv-new-who .mv-new-name-line").length === 4 ? null : "not the finished doubles match"', wait: 1000, shot: true }
		];
	}
};
