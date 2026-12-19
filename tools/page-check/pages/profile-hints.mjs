// The profile's hint cards (UV, 19 Dec: "almost every visualization we show
// should be interactive"; parts/hint.js), on the local copy: a tap on a mark of
// each drawing shows a card over it saying what it stands for, with the matches
// involved as rows; Form is a square a match. Player 01's own profile, then
// Player 02 on Compare (each card names both players).

const hint = '.mg-hint[data-shown]';
// A tap where the mark is: a click at the middle of its box, on whatever is on top there
const tap = (sel, pick) => `(() => {
	const all = [...document.querySelectorAll(${JSON.stringify(sel)})].filter((e) => e.getBoundingClientRect().width && !e.closest('[hidden]'));
	if (!all.length) return 'NOTHING TO TAP: ${sel.replace(/'/g, '')}';
	const e = all[${pick === 'last' ? 'all.length - 1' : '0'}];
	e.scrollIntoView({ block: 'center' });
	const r = e.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
	(document.elementFromPoint(x, y) || e).dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: x, clientY: y }));   // what a finger lands on: the topmost thing there
	return null;
})()`;
// The card shows, says something, and sits inside the screen
const shown = (what, rows) => `(() => {
	const c = document.querySelector('${hint}');
	if (!c) return 'NO HINT CARD for ${what}';
	if (!c.querySelector('.mg-hint-head, .mg-hint-line')) return 'THE HINT CARD for ${what} SAYS NOTHING';
	const r = c.getBoundingClientRect();
	if (r.left < 0 || r.right > document.documentElement.clientWidth + 1) return 'THE HINT CARD for ${what} LEAVES THE SCREEN: ' + Math.round(r.left) + '–' + Math.round(r.right);
	${rows ? `if (!c.querySelector('.mg-rrow')) return 'THE HINT CARD for ${what} HAS NO MATCH';` : ''}
	if (!document.querySelector('.mg-hint-lit')) return 'NOTHING LIT for ${what}';
	return null;
})()`;
const one = (name, sel, rows, pick) => [
	{ name: 'tap ' + name, eval: tap(sel, pick), wait: 300 },
	{ name: name + ': its card', eval: shown(name, rows), shot: true }
];
const sec = (key) => ({ name: key, click: `#pp-secs [data-sec=${key}]`, wait: 500 });

const steps = () => [
	...one('a Form square', '#pp-form .mg-sq-box', true, 'last'),
	{ name: 'Form is a square a match', eval: `(() => { const n = document.querySelectorAll('#pp-form .pp-form-row:first-child .mg-sq-box').length; const m = Math.min(10, Number([...document.querySelectorAll('#pp-numbers [data-list=matches] .mg-tile-val')].slice(-1)[0].textContent.split('–').reduce((a, b) => a + Number(b), 0))); return n === m ? null : 'FORM HAS ' + n + ' SQUARES FOR ' + m + ' MATCHES'; })()` },
	{ name: 'a tap elsewhere closes it', eval: `(() => { document.querySelector('.pp-section h2').dispatchEvent(new MouseEvent('click', { bubbles: true })); return document.querySelector('${hint}') ? 'THE CARD STAYED' : null; })()` },
	...one('the rating line', '#pp-trend .pg-end', true, 'last'),
	...one('a night of the year', '#pp-year .mg-hint-hit', true, 'last'),
	...one('a star label', '#pp-star [data-spoke=win]', false),
	...one('a row of Where you stand', '#pp-stand .mg-hint-hit', false),
	...one('the Streaks strip', '#pp-streaks .mg-hint-hit', true),
	...one('a Moment', '#pp-moments .mg-hintable', true),
	sec('break'),
	...one('a row of Break split', '#pp-split .mg-hint-hit', false),
	sec('pressure'),
	...one('a square of Win from here', '#pp-from .ps-heat:not(.is-none)', true),
	...one('a Scoreline', '#pp-scores .mg-hint-hit', true),
	sec('opponents'),
	...one('a dot of Beating better players', '#pp-beat .mg-hint-hit', true),
	sec('events'),
	...one('a night of League nights', '#pp-nights .mg-hint-hit', true),
	sec('game'),
	...one('a game', '#pp-games .mg-hint-hit', false),
	...one('a club', '#pp-clubs .mg-hintable', true)
];

export default {
	db: 'local',
	as: ['player', 'player2'],
	path: (seed) => '/players/?p=' + seed.players[0].player_id,
	ready: '!document.getElementById("pp-body").hidden',
	steps
};
