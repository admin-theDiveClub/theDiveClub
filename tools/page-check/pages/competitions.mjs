// The one list of leagues and tournaments (docs/design/new-ui.md §6, P8), on
// the local copy:
//   director     runs the seed's leagues and tournaments: each a small banner
//                under Yours, the status colour down its edge, its places as
//                squares; a rack narrows the list to its discipline and
//                releases on a second tap; Singles and Teams; Active only
//                (off shows the finished ones); the search. No Run buttons:
//                making one is for a venue's owner (TDC.canCreateCompetitions).
//   venue-owner  the same list, and Run a league and Run a tournament, each
//                opening the blank page.
//   player       no Run buttons; their own under Yours, the rest under Open
//                to enter; a banner opens /competition/?c=.
//   signed-out   sent to sign in, as every page that needs an account.
// /leagues/ and /tournaments/ forward here.
// It changes nothing in the database. Re-run as often as wanted.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const banners = () => $$('.cl-list .mg-small');
const names = () => banners().map((b) => b.querySelector('.mg-small-name').textContent);
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

const list = (visitor) => [
	{ name: 'the list', expect: '.cl-list .mg-small', shot: 'full' },
	step('every banner opens the one page', `
		const bad = banners().filter((b) => !/^\\/competition\\/\\?c=[0-9a-f-]{36}$/.test(b.getAttribute('href')));
		return bad.length ? bad.length + ' banners with another address: ' + bad[0].getAttribute('href') : null;`),
	step('each has a status colour and a name', `
		const bad = banners().filter((b) => !/is-(in|live|waiting|off)/.test(b.className) || !b.querySelector('.mg-small-name').textContent.trim());
		return bad.length ? bad.length + ' banners without a state or a name' : null;`),
	step('nothing scrolls sideways', `
		const w = document.documentElement;
		return w.scrollWidth > w.clientWidth + 1 ? 'the page is ' + w.scrollWidth + ' wide in ' + w.clientWidth : null;`),
	step('Active only: off shows more, on again the same', `
		const box = $('#cl-active'); if (!box.checked) return 'Active only starts off';
		const on = banners().length;
		box.click(); await sleep(250);
		const off = banners().length;
		box.click(); await sleep(250);
		if (off < on) return 'fewer with Active only off: ' + off + ' against ' + on;
		return banners().length === on ? null : 'the list did not come back: ' + banners().length + ' against ' + on;`),
	step('a rack narrows the list and releases', `
		const all = banners().length;
		const racks = $$('#cl-racks .mg-discipline');
		if (racks.length < 2) return racks.length + ' racks';
		racks[0].click(); await sleep(250);
		if (racks[0].getAttribute('aria-pressed') !== 'true') return 'the rack is not pressed';
		const some = banners().length;
		$$('#cl-racks .mg-discipline')[0].click(); await sleep(250);
		if (some > all) return 'more with a rack chosen';
		return banners().length === all ? null : 'the list did not come back after the rack: ' + banners().length + ' against ' + all;`, { shot: true }),
	step('Singles and Teams', `
		const all = banners().length;
		const stops = $$('#cl-kind button');
		if (stops.length !== 3) return stops.length + ' stops on the switch';
		stops[1].click(); await sleep(250); const singles = banners().length;
		$$('#cl-kind button')[2].click(); await sleep(250); const teams = banners().length;
		$$('#cl-kind button')[0].click(); await sleep(250);
		if (singles + teams !== all) return singles + ' singles and ' + teams + ' teams of ' + all;
		return banners().length === all ? null : 'the list did not come back';`),
	step('the search', `
		const all = banners().length, first = names()[0];
		const box = $('#cl-search');
		box.value = first; box.dispatchEvent(new Event('input', { bubbles: true })); await sleep(300);
		const found = names();
		box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); await sleep(300);
		if (!found.length || found.some((n) => n.toLowerCase().indexOf(first.toLowerCase()) < 0)) return 'searching ' + first + ' gave ' + JSON.stringify(found);
		return banners().length === all ? null : 'the list did not come back after the search';`),
	visitor !== 'venue-owner'
		? step('no Run buttons', `await sleep(600); return $('#cl-run').hidden ? null : 'offered Run a league without owning a venue';`)
		: step('Run a league, Run a tournament', `
			if (!(await until(() => !$('#cl-run').hidden, 4000))) return 'no Run buttons';
			const a = $('#cl-run-league').getAttribute('href'), b = $('#cl-run-tournament').getAttribute('href');
			return a === '/competition/?new=league' && b === '/competition/' ? null : 'they open ' + a + ' and ' + b;`, { shot: { of: '#cl-run' } }),
	{ name: 'the old league list forwards', goto: '/leagues/' },
	step('…to /competitions/', `return (await until(() => location.pathname === '/competitions/' && banners().length, 8000)) ? null : 'at ' + location.pathname;`),
	{ name: 'the old tournament list forwards', goto: '/tournaments/' },
	step('…to /competitions/ too', `return (await until(() => location.pathname === '/competitions/' && banners().length, 8000)) ? null : 'at ' + location.pathname;`)
];

export default {
	db: 'local',
	as: ['director', 'venue-owner', 'player', 'signed-out'],
	path: () => '/competitions/',
	ready: '!!document.querySelector(".cl-list .mg-small, dialog[open]")',
	steps: (seed, visitor) => (visitor === 'signed-out'
		? [step('sent to sign in', `return (await until(() => document.querySelector('dialog[open]'), 6000)) ? (banners().length ? 'the list is drawn for nobody' : null) : 'no sign-in card';`, { shot: true })]
		: list(visitor))
};
