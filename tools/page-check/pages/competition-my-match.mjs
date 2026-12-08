// The one my-match page (/competition/my-match/?c=<id>; docs/design/new-ui.md
// §6, P8), where the TV page's QR sends a player, on the local copy:
//   player      (in the seed's nights league and on the full tournament)
//               the league: "Your matches tonight", the league's name, and
//               either rows in a state colour or "You have no matches
//               tonight"; the old league address forwards here with the id;
//               the tournament: it leaves at once for the tournament's page
//               or the player's match; the old tournament address forwards.
//   director    the league they run and are not in: sent on to its page.
//   signed-out  the league: the sign-in card; the tournament: its page on
//               Rounds, no sign-in asked.
// An address with no id says so. It changes nothing in the database.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const until = async (fn, ms = 12000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const here = () => location.pathname + location.search.replace(/[?&]db=local/, '');
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
// The page has settled: the league's list, the sign-in card, another page, or an error said
const settled = `(location.pathname !== '/competition/my-match/' || !!document.querySelector('#mm-list .mg-match-row, #mm-none:not([hidden]), dialog[open]') || /TDC \\(Error\\)/.test(document.getElementById('page-status').textContent))`;

const league = (seed, visitor) => {
	const id = seed.nights_season_id;
	if (visitor === 'signed-out') return [step('the league, signed out: the sign-in card', `return (await until(() => $('dialog[open]'))) ? ($('#mm-list .mg-match-row') ? 'matches drawn for nobody' : null) : 'no sign-in card';`, { shot: true })];
	if (visitor === 'director') return [step('the league, not in it: its page', `return (await until(() => here() === '/competition/?c=${id}')) ? null : 'at ' + here();`)];
	return [
		step('the league: your matches tonight', `
			if (!(await until(() => $('#mm-list .mg-match-row, #mm-none:not([hidden])')))) return 'neither matches nor a line saying there are none; the page says ' + $('#page-status').textContent;
			if ($('#mm-head').textContent !== 'Your matches tonight') return 'the heading says ' + $('#mm-head').textContent;
			if (!/Page check nights/.test($('#mm-league').textContent)) return 'the league is said as ' + $('#mm-league').textContent;
			const rows = $$('#mm-list .mg-match-row');
			const bad = rows.filter((r) => !/is-(scheduled|in_progress|complete)/.test(r.className) || (r.tagName === 'A' && !/^\\/match\\/\\?id=[0-9a-f-]{36}$/.test(r.getAttribute('href'))));
			if (bad.length) return bad.length + ' rows without a state or with another address';
			if ($('#mm-list .btn, #mm-list .badge')) return 'a button or a badge on the list';
			const w = document.documentElement;
			return w.scrollWidth > w.clientWidth + 1 ? 'the page scrolls sideways' : null;`, { shot: 'full' }),
		{ name: 'the old league address', goto: '/leagues/my-matches/?s=' + id },
		step('…forwards with the id', `return (await until(() => here() === '/competition/my-match/?c=${id}' && ${settled})) ? null : 'at ' + here();`)
	];
};

const tournament = (seed, visitor) => {
	const id = seed.full_tournament_id;
	const to = visitor === 'signed-out' ? `here() === '/competition/?c=${id}&mode=rounds'` : `(here().indexOf('/competition/?c=${id}') === 0 || /^\\/match\\/\\?id=/.test(here()))`;
	return [
		{ name: 'the tournament', goto: '/competition/my-match/?c=' + id },
		step('…leaves at once, for the match or the tournament', `return (await until(() => ${to})) ? null : 'at ' + here() + ', saying ' + (($('#page-status') || {}).textContent || '');`),
		{ name: 'the old tournament address', goto: '/tournaments/my-match/?t=' + id },
		step('…forwards and leaves the same way', `return (await until(() => ${to})) ? null : 'at ' + here();`),
		{ name: 'no id in the address', goto: '/competition/my-match/' },
		step('…is said on the page', `return (await until(() => /TDC \\(Error\\): no tournament or league in the address/.test($('#page-status').textContent))) ? null : 'the page says ' + $('#page-status').textContent;`, { expectError: true })
	];
};

export default {
	db: 'local',
	as: ['player', 'director', 'signed-out'],
	path: (seed) => '/competition/my-match/?c=' + seed.nights_season_id,
	allow: [/no tournament or league in the address/],
	// No evaluation while a page may be leaving by itself (the browser drops it): a wait first, then where it is
	steps: (seed, visitor) => [{ name: 'the page settles', wait: 4000 }, ...league(seed, visitor), ...tournament(seed, visitor)].flatMap((s) => (s.goto ? [s, { name: s.name + ': settles', wait: 4000 }] : [s]))
};
