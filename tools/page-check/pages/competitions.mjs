// The one list of leagues and tournaments (docs/design/new-ui.md §6, P8), on
// the local copy:
//   director     runs the seed's leagues and tournaments: each a small banner
//                under Yours, its status its outline (grey finished, green
//                running, else yellow; no edge bar), the venues green, its places as
//                squares; a rack narrows the list to its discipline and
//                releases on a second tap; Leagues and Tournaments; Singles
//                and Teams; New, Active and Finished; the search. No Run buttons:
//                making one is for a venue's owner (TDC.canCreateCompetitions).
//   venue-owner  the same list, and Run a league and Run a tournament, each
//                opening the blank page.
//   player       no Run buttons; their own under Yours, the rest under
//                Public; a banner opens /competition/?c=.
//   signed-out   the list with no sign-in card (UV, 11 Dec): Public alone, no
//                Yours, no Run buttons; the seed's public tournament on it,
//                its private one not.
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
	step('each outlined in its status colour, no edge bar, venues green, with a name', `
		// The colours as the stylesheet resolves them (a probe takes each variable)
		const colour = (v) => { const p = document.createElement('i'); p.style.color = 'var(' + v + ')'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
		const yellow = colour('--color-warning'), grey = colour('--text-muted'), green = colour('--color-primary');
		for (const b of banners()) {
			const name = b.querySelector('.mg-small-name').textContent.trim();
			if (!name) return 'a banner without a name';
			const want = b.dataset.status === 'complete' ? grey : b.dataset.status === 'in_progress' ? green : yellow, got = getComputedStyle(b).borderTopColor;
			if (got !== want) return name + ' (' + b.dataset.status + ') is outlined ' + got + ', not ' + want;
			if (b.querySelector('.mg-small-edge').offsetWidth) return name + ' still has a bar down its edge';
			if (!b.querySelector('.mg-small-edge .mg-sr')?.textContent.trim()) return name + ' has lost its status read out';
			const v = b.querySelector('.cl-venues .venue-named');
			if (v && getComputedStyle(v).color !== green) return name + ': its venue is ' + getComputedStyle(v).color + ', not green';
		}
		return null;`),
	step('nothing scrolls sideways', `
		const w = document.documentElement;
		return w.scrollWidth > w.clientWidth + 1 ? 'the page is ' + w.scrollWidth + ' wide in ' + w.clientWidth : null;`),
	step('New, Active, Finished: each shows its own', `
		const stop = (k) => $('#cl-when [data-stop="' + k + '"]');
		if (stop('active')?.getAttribute('aria-checked') !== 'true') return 'the switch does not start on Active';
		const statuses = () => banners().map((b) => b.dataset.status);
		const active = banners().length;
		const idle = statuses().filter((x) => !x === 'in_progress');
		if (idle.length) return 'Active shows one that is not running: ' + idle.join(', ');
		stop('finished').click(); await sleep(250);
		if (statuses().some((x) => x !== 'complete')) return 'Finished shows one that is not: ' + statuses().join(', ');
		stop('new').click(); await sleep(250);
		const bad = statuses().filter((x) => !['draft', 'open', 'ready'].includes(x));
		if (bad.length) return 'New shows one that has started: ' + bad.join(', ');
		stop('all').click(); await sleep(250);
		if (banners().length < active) return 'All shows fewer than Active';
		stop('active').click(); await sleep(250);
		return banners().length === active ? null : 'the list did not come back: ' + banners().length + ' against ' + active;`),
	step('Leagues and Tournaments: each shows its own', `
		const stop = (k) => $('#cl-type [data-stop="' + k + '"]');
		const all = banners().length;
		for (const k of ['league', 'tournament']) {
			stop(k).click(); await sleep(250);
			const other = banners().filter((b) => b.dataset.kind !== k);
			if (other.length) return (k === 'league' ? 'Leagues' : 'Tournaments') + ' shows a ' + other[0].dataset.kind;
		}
		stop('all').click(); await sleep(250);
		return banners().length === all ? null : 'the list did not come back: ' + banners().length + ' against ' + all;`),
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
		? [step('the public ones, signed out', `
			if (!(await until(() => banners().length, 8000))) return 'no list';
			if (document.querySelector('dialog[open]')) return 'a sign-in card opened';
			if (!$('#cl-mine').closest('.cl-section').hidden) return 'Yours shows for nobody';
			if (!$('#cl-run').hidden) return 'Run buttons for nobody';
			// The list opens on Active; the seed's public tournament has not started
			$('#cl-when [data-stop="all"]').click(); await sleep(400);
			const ids = banners().map((b) => new URL(b.href).searchParams.get('c'));
			if (!ids.includes(${JSON.stringify(seed.full_tournament_id)})) return 'the public tournament is missing';
			if (ids.includes(${JSON.stringify(seed.tournament_id)})) return 'a tournament not visible to the public is listed';
			return null;`, { shot: 'full' })]
		: list(visitor))
};
