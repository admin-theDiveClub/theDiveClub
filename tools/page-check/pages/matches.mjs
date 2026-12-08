// My Matches (docs/design/new-ui.md §6, P8), on the local copy:
//   player      each match a row in its state's colour with its score at the
//               end, no badge; a row opens the match page; the icon switch
//               (All, Leagues, Tournaments, Singles) narrows the list and
//               All brings it back; New Match opens the match page before a
//               match (/match/?new=1). The seed's match still to come (set
//               for 19:00 the day after tomorrow) reads Upcoming, with its
//               day and time.
//   director    the same, with the matches they are in.
//   signed-out  the sign-in card, and no list.
// It changes nothing in the database.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const rows = () => $$('#match-list .mg-match-row');
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

const list = [
	{ name: 'the list', expect: '#match-list .mg-match-row, #mm-none:not([hidden])', shot: 'full' },
	step('rows in a state colour, no badges', `
		if ($('#match-list .badge, .match-card')) return 'a badge or an old card is on the list';
		const bad = rows().filter((r) => !/is-(scheduled|in_progress|complete|abandoned|asked|disputed)/.test(r.className) || !/^\\/match\\/\\?(id|m)=[0-9a-f-]{36}$/.test(r.getAttribute('href')));
		return bad.length ? bad.length + ' rows without a state or with another address: ' + bad[0].getAttribute('href') : null;`),
	step('the switch narrows the list and All brings it back', `
		if (!rows().length) return null;
		const all = rows().length;
		if ($$('#mm-filter .mg-stops-stop').length !== 4) return $$('#mm-filter .mg-stops-stop').length + ' stops on the switch';
		const counts = [];
		for (const i of [1, 2, 3]) {
			$$('#mm-filter .mg-stops-stop')[i].click(); await sleep(250);
			counts.push(rows().length);
			if (!rows().length && $('#mm-none').hidden) return 'nothing shown and nothing said at stop ' + i;
		}
		$$('#mm-filter .mg-stops-stop')[0].click(); await sleep(250);
		if (counts.some((c) => c > all)) return 'a stop shows more than All: ' + counts.join(', ') + ' of ' + all;
		return rows().length === all ? null : 'All shows ' + rows().length + ' of ' + all;`, { shot: true }),
	step('nothing scrolls sideways', `
		const w = document.documentElement;
		return w.scrollWidth > w.clientWidth + 1 ? 'the page is ' + w.scrollWidth + ' wide in ' + w.clientWidth : null;`),
	step('New Match opens the match page', `return $('#new-match').getAttribute('href') === '/match/?new=1' ? null : 'New Match opens ' + $('#new-match').getAttribute('href');`)
];

// The seed's match still to come, Player 01's (docs/STATUS.md §6, fixed 8 Dec:
// it showed a bare date and "Not started", as if long past)
const soonStep = (id) => step('a match still to come reads as upcoming', `
	const r = rows().find((x) => x.getAttribute('href') === '/match/?id=' + ${JSON.stringify(id)});
	if (!r) return 'the match to come is not on the list';
	const t = r.textContent;
	if (!/Upcoming/.test(t) || /Not started/.test(t)) return 'it does not say Upcoming: ' + t;
	if (!/is-scheduled/.test(r.className)) return 'it is not in the not-started colour: ' + r.className;
	return /(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\\w*,? \\d{1,2} \\w+ 19:00/.test(t) ? null : 'it does not give its day and time: ' + t;`, { shot: true });

export default {
	db: 'local',
	as: ['player', 'director', 'signed-out'],
	path: () => '/matches/',
	ready: '!!document.querySelector("#match-list .mg-match-row, #mm-none:not([hidden]), dialog[open]")',
	steps: (seed, visitor) => (visitor === 'signed-out'
		? [step('the sign-in card, and no list', `return (await until(() => document.querySelector('dialog[open]'), 6000)) ? (rows().length ? 'the list is drawn for nobody' : null) : 'no sign-in card';`, { shot: true })]
		: visitor === 'player' ? [list[0], soonStep(seed.match_soon_id), ...list.slice(1)] : list)
};
