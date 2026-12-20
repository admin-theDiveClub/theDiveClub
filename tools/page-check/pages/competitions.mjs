// The one list of leagues and tournaments (docs/design/new-ui.md §6, P8), on
// the local copy:
//   director     runs the seed's leagues and tournaments: an event card for
//                each event at the top (UV, 19 Dec), its status its outline
//                (green finished, grey not open, else yellow), the part that
//                slides up empty; a tap on one with one event under it opens
//                that event's summary, else the pop-up of what is under it as
//                event cards (no full-width card), one turning to its summary
//                with Back; the seed's championship
//                under Championships, its pop-up a tree (UV, 20 Dec): its name,
//                a link to its page, over its events' names over their seasons'
//                cards, none of them again below; how rows go under
//                one card (TDCEventCard.tops); the tree (UV, 20 Dec): a sport
//                narrows the list to its events (Racing to none) and releases
//                on a second tap, a club the same, a kind to its cards (Championships hides
//                Yours and Public); the choice in the address and kept, so
//                ?sport=&show= sets it and a reload finds it; every status
//                shows; the search. Run a league
//                and Run a tournament, for anybody signed in (UV, 14 Dec),
//                each opening the blank page.
//   venue-owner  the same.
//   player       the same; their own under Yours, the rest under
//                Public.
//   signed-out   the list with no sign-in card (UV, 11 Dec): Public alone, no
//                Yours, no Run buttons; the seed's public tournament on it,
//                its private one not.
// /leagues/ and /tournaments/ forward here.
// It changes nothing in the database. Re-run as often as wanted.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const cards = () => $$('.cl-list .ev-card');
const names = () => cards().map((b) => b.querySelector('.ev-name').textContent);
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
// A card's pop-up opened, what is in it read, and closed again
const popUp = async (card) => {
	card.click();
	const pop = await until(() => TDCCard.dlg.open && TDCCard.dlg.querySelector('.ev-pop'), 4000);
	if (!pop) return null;
	const got = { title: TDCCard.els.title.textContent, inside: [...pop.querySelectorAll('.ev-card')], heads: [...pop.querySelectorAll('.mg-add-head')].map((h) => h.textContent), go: pop.querySelector('.ev-pop-go') };
	// A championship's tree: its name at the top, a link to its page, over its events' names
	got.top = pop.querySelector('.ev-tree > a.mg-break-top');
	got.names = [...pop.querySelectorAll('.ev-tree > .mg-break-row > .mg-break-col > .mg-break')].map((n) => n.textContent);
	// An event's summary (one event under the card) or the pop-up of them all
	got.summary = pop.classList.contains('ev-summary');
	got.ids = got.summary ? [new URL(got.go.href).searchParams.get('c')] : got.inside.map((b) => new URL(b.dataset.href, location.origin).searchParams.get('c'));
	got.full = pop.querySelectorAll('.mg-small').length;
	TDCCard.close();
	await until(() => !TDCCard.dlg.open, 2000);
	await sleep(350);
	return got;
};
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

const list = (visitor) => [
	{ name: 'the list', expect: '.cl-list .ev-card', shot: 'full' },
	step('an event card for each event at the top, each in its status colour', `
		const colour = (v) => { const p = document.createElement('i'); p.style.color = 'var(' + v + ')'; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
		const yellow = colour('--color-warning'), grey = colour('--text-muted'), green = colour('--color-primary');
		const tops = cards().map((c) => c.dataset.top);
		if (new Set(tops).size !== tops.length) return 'an event at the top has two cards';
		for (const c of cards()) {
			const name = c.querySelector('.ev-name').textContent.trim();
			if (!name) return 'a card without a name';
			const want = c.dataset.status === 'complete' ? green : ['draft', 'cancelled'].includes(c.dataset.status) ? grey : yellow, got = getComputedStyle(c).borderTopColor;
			if (got !== want) return name + ' (' + c.dataset.status + ') is outlined ' + got + ', not ' + want;
			if (c.querySelector('.ev-details').childElementCount) return name + ': the part that slides up is not empty';
		}
		return null;`),
	step('each pop-up lists what is under it as event cards, no full-width card', `
		for (const c of cards()) {
			const got = await popUp(c);
			if (!got) return 'the pop-up of ' + c.querySelector('.ev-name').textContent + ' did not open';
			if (got.full) return got.title + ': ' + got.full + ' full-width cards in its pop-up';
			if (got.summary) {
				if (c.dataset.kind === 'championship') return got.title + ': a championship opened a summary';
				if (!/^Go to the (league|tournament)$/.test(got.go.textContent) || !/^\\/competition\\/\\?c=[0-9a-f-]{36}$/.test(got.go.getAttribute('href'))) return got.title + ': its summary says ' + got.go.textContent + ' to ' + got.go.getAttribute('href');
				continue;
			}
			if (c.dataset.kind !== 'championship' && got.inside.length < 2) return got.title + ': a list of ' + got.inside.length + ', not its summary';
			const bad = got.inside.filter((b) => !/^\\/competition\\/\\?c=[0-9a-f-]{36}$/.test(b.dataset.href));
			if (bad.length) return got.title + ': a card for another address';
			if (c.dataset.kind === 'championship' && (!got.top || !got.names.length || got.go)) return got.title + ': not its tree, its name at the top over its events\\' names';
			if (c.dataset.kind === 'championship' && !/^\\/championship\\/\\?c=[0-9a-f-]{36}$/.test(got.top.getAttribute('href'))) return got.title + ': its name goes to ' + got.top.getAttribute('href');
			if (c.dataset.kind !== 'championship' && got.go) return got.title + ': a way to a championship it is not';
		}
		return null;`),
	step('a league or a series with more under it is one card: the seasons of one, the nights of the other', `
		const row = (id, kind, name, season, series, day, status) => ({ id, kind, name, season, series_id: series, starts_on: day, status, championship_id: null });
		const tops = TDCEventCard.tops([row('a', 'league', 'Thursday', 'Summer', 'L', '2026-11-01', 'open'), row('b', 'tournament', 'Night 2', 'Friday 9-Ball', 'T', '2026-12-05', 'complete'),
			row('c', 'league', 'Thursday', 'Winter', 'L', '2026-06-01', 'complete'), row('d', 'tournament', 'Night 3', 'Friday 9-Ball', 'T', '2026-12-12', 'draft')]);
		const said = tops.map((t) => t.kind + ' ' + t.name + ': ' + t.rows.map((r) => r.id).join(',')).join('; ');
		if (said !== 'league Thursday: a,c; tournament Friday 9-Ball: d,b') return 'grouped as ' + said;
		const shown = (t) => TDCEventCard.liveliest(t.rows).status;
		return shown(tops[0]) === 'open' && shown(tops[1]) === 'complete' ? null : 'its colours from ' + shown(tops[0]) + ' and ' + shown(tops[1]);`),
	step('the championship: its card under Championships, its events not again below, its pop-up a tree of them', `
		const champ = $$('#cl-champs .ev-card').find((c) => /^Page check championship/.test(c.querySelector('.ev-name').textContent));
		const below = $$('#cl-mine .ev-card, #cl-open .ev-card').map((c) => c.querySelector('.ev-name').textContent).filter((n) => /^Page check (singles|full|\\d)/.test(n));
		const got = champ && await popUp(champ);
		if (!champ) return 'no card for the seed\\'s championship';
		if (champ.dataset.kind !== 'championship') return 'its card is a ' + champ.dataset.kind;
		if (below.length) return 'shown again below: ' + below.join(', ');
		if (!got) return 'its pop-up did not open';
		if (!got.top) return 'no name at the top of its tree, to its page';
		return got.names.some((h) => /^Page check singles/.test(h)) ? null : 'its tree names ' + JSON.stringify(got.names);`, { shot: 'full' }),
	step('the championship\'s pop-up, open', `
		const champ = $$('#cl-champs .ev-card').find((c) => /^Page check championship/.test(c.querySelector('.ev-name').textContent));
		if (!champ) return 'no card for the championship';
		champ.click();
		return (await until(() => TDCCard.dlg.open && TDCCard.dlg.querySelector('.ev-pop'), 4000)) ? null : 'it did not open';`, { shot: true }),
	step('a card in it turns to the way to its page, with Back', `
		const inner = TDCCard.dlg.querySelector('.ev-pop .ev-card');
		const href = inner.dataset.href;
		inner.click();
		const go = await until(() => { const a = TDCCard.dlg.querySelector('.ev-pop-go'); return a && a.getAttribute('href') === href && a; }, 4000);
		if (!go) return 'no way to ' + href;
		if (!/^Go to the (league|tournament)$/.test(go.textContent)) return 'it says ' + go.textContent;
		if (TDCCard.els.back.hidden) return 'no Back';
		await sleep(400);
		return null;`, { shot: true }),
	step('…and Back to the championship', `
		TDCCard.els.back.click();
		return (await until(() => TDCCard.dlg.querySelectorAll('.ev-pop .ev-card').length && /^Page check championship/.test(TDCCard.els.title.textContent), 4000)) ? null : 'Back did not bring the championship';`),
	step('…closed again', `
		TDCCard.close(); await until(() => !TDCCard.dlg.open, 2000); await sleep(350);
		return null;`),
	step('nothing scrolls sideways', `
		const w = document.documentElement;
		return w.scrollWidth > w.clientWidth + 1 ? 'the page is ' + w.scrollWidth + ' wide in ' + w.clientWidth : null;`),
	step('every status shows, with no switches or racks left', `
		if ($('#cl-when, #cl-type, #cl-kind, #cl-racks, .mg-discipline')) return 'a switch or a rack is still there';
		const statuses = new Set(cards().map((b) => b.dataset.status));
		return statuses.size > 1 ? null : 'only ' + [...statuses].join(', ') + ' shows';`),
	step('the tree: the sports and the clubs side by side, a line down from each to the kinds; no names on them', `
		const wide = $$('#cl-tree .mg-break-wide');
		if (wide.length !== 3) return wide.length + ' cards in the tree';
		const [sp, cl] = wide.map((w) => w.getBoundingClientRect());
		if (Math.abs(sp.top - cl.top) > 1 || Math.abs(sp.height - cl.height) > 1 || cl.left < sp.right) return 'the sports and the clubs are not side by side, as tall';
		const lines = $$('#cl-tree .mg-break-lines');
		if (lines.length !== 1 || lines[0].querySelectorAll('path').length !== 2) return 'not a line from each';
		if ([...lines[0].querySelectorAll('path')].some((p) => !/^M[0-9.]+ 0V40$/.test(p.getAttribute('d')))) return 'a line is not straight down';
		if ($('#cl-tree .cl-options button:not(.mg-break)') || $$('#cl-tree button.mg-break').length !== 8) return 'an option that is not a card button';
		if ($('#cl-tree .mg-break-num-name')) return 'a card has a name';
		const words = (w) => [...w.querySelectorAll('button')].map((b) => b.textContent).join(', ');
		if (words(wide[0]) !== 'Cue sports, Snooker, Padel, Soccer, Racing') return 'the sports are ' + words(wide[0]);
		if (words(wide[2]) !== 'Championships, Leagues, Tournaments') return 'the kinds are ' + words(wide[2]);
		const rows = [...wide[1].querySelectorAll('button.mg-rrow')];
		if (!rows.length) return 'no clubs';
		if (rows.some((r) => !r.querySelector('.mg-rrow-pic > *') || !r.querySelector('.mg-rrow-name').textContent)) return 'a club without its picture or name';
		const box = $('.cl-clubs');
		if (getComputedStyle(box).overflowY !== 'auto') return 'the clubs do not scroll';
		return document.documentElement.scrollWidth > document.documentElement.clientWidth + 1 ? 'the page scrolls sideways' : null;`, { shot: { of: '#cl-tree' } }),
	step('choosing a sport or a club lets go of the kind', `
		$('#cl-tree button[data-value=league]').click(); await sleep(200);
		$('#cl-tree button[data-value=cue_sports]').click(); await sleep(200);
		if ($('#cl-tree button[data-value=league]').getAttribute('aria-pressed') !== 'false') return 'a sport kept Leagues';
		$('#cl-tree button[data-value=cue_sports]').click();
		$('#cl-tree button[data-value=league]').click(); await sleep(200);
		$('.cl-clubs button.mg-rrow').click(); await sleep(200);
		if ($('#cl-tree button[data-value=league]').getAttribute('aria-pressed') !== 'false') return 'a club kept Leagues';
		$('.cl-clubs button.mg-rrow').click(); await sleep(250);
		return null;`),
	step('a club narrows the list, and a second tap lets it go', `
		const all = cards().length;
		const row = $('.cl-clubs button.mg-rrow');
		row.click(); await sleep(250);
		if (row.getAttribute('aria-pressed') !== 'true') return 'the club is not pressed';
		if (new URL(location.href).searchParams.get('club') !== row.dataset.value) return 'the address is ' + location.search;
		if (!$('#cl-tree .mg-break-lines path[data-key=club].is-on')) return 'its line is not lit';
		const some = cards().length;
		if (some > all) return 'more with a club chosen';
		$('.cl-clubs button.mg-rrow').click(); await sleep(250);
		if (/[?&]club=/.test(location.search)) return 'the address kept ' + location.search;
		return cards().length === all ? null : 'the list did not come back: ' + cards().length + ' against ' + all;`, { shot: { of: '#cl-tree' } }),
	step('a sport narrows the list, Racing to nothing, and a second tap lets it go', `
		const all = cards().length;
		const sport = (k) => $('#cl-tree button[data-value="' + k + '"]');
		sport('cue_sports').click(); await sleep(250);
		if (sport('cue_sports').getAttribute('aria-pressed') !== 'true') return 'Cue sports is not pressed';
		const pool = cards().length;
		if (!pool || pool > all) return pool + ' cue sports events of ' + all;
		if (new URL(location.href).searchParams.get('sport') !== 'cue_sports') return 'the address is ' + location.search;
		sport('racing').click(); await sleep(250);
		if (sport('cue_sports').getAttribute('aria-pressed') !== 'false') return 'two sports chosen at once';
		if (cards().length) return cards().length + ' racing events';
		sport('racing').click(); await sleep(250);
		if (/[?&](sport|show)=/.test(location.search)) return 'the address kept ' + location.search;
		return cards().length === all ? null : 'the list did not come back: ' + cards().length + ' against ' + all;`, { shot: true }),
	step('Leagues and Tournaments show their own; Championships hides Yours and Public', `
		const all = cards().length;
		const kind = (k) => $('#cl-tree button[data-value="' + k + '"]');
		for (const k of ['league', 'tournament']) {
			kind(k).click(); await sleep(250);
			const other = cards().filter((b) => b.dataset.kind !== k);
			if (other.length) return k + 's shows a ' + other[0].dataset.kind;
		}
		// a championship's own events show as theirs under Tournaments (the seed's championship holds one)
		kind('tournament').click(); await sleep(250);
		const ids = [];
		for (const c of cards()) { const got = await popUp(c); if (got) ids.push(...got.ids); }
		const { data } = await supabaseClient.rpc('tdc_competitions_list', { p_limit: 500 });
		const held = data.filter((c) => c.kind === 'tournament' && c.championship_id).map((c) => c.id);
		const lost = held.filter((id) => !ids.includes(id));
		if (lost.length) return lost.length + ' tournaments held in a championship not under Tournaments';
		kind('championship').click(); await sleep(250);
		if (!$('#cl-mine').closest('.cl-section').hidden || !$('#cl-open').closest('.cl-section').hidden) return 'Yours or Public shows under Championships';
		if (cards().some((b) => b.dataset.kind !== 'championship')) return 'Championships shows another kind';
		kind('championship').click(); await sleep(250);
		return cards().length === all ? null : 'the list did not come back: ' + cards().length + ' against ' + all;`),
	{ name: 'from a sport on the home page', goto: '/competitions/?sport=cue_sports&show=tournament' },
	step('…its sport and kind already chosen', `
		if (!(await until(() => $('#cl-tree button[data-value="cue_sports"][aria-pressed="true"]') && $('#cl-tree button[data-value="tournament"][aria-pressed="true"]'), 8000))) return 'not chosen from the address';
		await until(() => cards().length, 8000);
		return cards().every((b) => b.dataset.kind === 'tournament') ? null : 'another kind shows';`, { shot: { of: '#cl-tree' } }),
	{ name: 'come back with no address', goto: '/competitions/' },
	step('…the choice kept, and let go again', `
		if (!(await until(() => $('#cl-tree button[data-value="tournament"][aria-pressed="true"]'), 8000))) return 'the kept choice is gone';
		if (new URL(location.href).searchParams.get('sport') !== 'cue_sports') return 'the address does not say it: ' + location.search;
		await until(() => cards().length, 8000);
		$('#cl-tree button[data-value="cue_sports"]').click(); $('#cl-tree button[data-value="tournament"]').click(); await sleep(250);
		return /[?&](sport|show)=/.test(location.search) ? 'the address kept ' + location.search : null;`),
	step('the search', `
		const all = cards().length, first = names()[0];
		const box = $('#cl-search');
		box.value = first; box.dispatchEvent(new Event('input', { bubbles: true })); await sleep(300);
		const found = names();
		box.value = ''; box.dispatchEvent(new Event('input', { bubbles: true })); await sleep(300);
		if (!found.includes(first)) return 'searching ' + first + ' gave ' + JSON.stringify(found);
		return cards().length === all ? null : 'the list did not come back after the search';`),
	step('Run a league, Run a tournament', `
		if (!(await until(() => !$('#cl-run').hidden, 4000))) return 'no Run buttons';
		const a = $('#cl-run-league').getAttribute('href'), b = $('#cl-run-tournament').getAttribute('href');
		return a === '/competition/?new=league' && b === '/competition/' ? null : 'they open ' + a + ' and ' + b;`, { shot: { of: '#cl-run' } }),
	{ name: 'the old league list forwards', goto: '/leagues/' },
	step('…to /competitions/', `return (await until(() => location.pathname === '/competitions/' && cards().length, 8000)) ? null : 'at ' + location.pathname;`),
	{ name: 'the old tournament list forwards', goto: '/tournaments/' },
	step('…to /competitions/ too', `return (await until(() => location.pathname === '/competitions/' && cards().length, 8000)) ? null : 'at ' + location.pathname;`)
];

export default {
	db: 'local',
	as: ['director', 'venue-owner', 'player', 'signed-out'],
	path: () => '/competitions/',
	ready: '!!document.querySelector(".cl-list .ev-card, dialog[open]")',
	steps: (seed, visitor) => (visitor === 'signed-out'
		? [step('the public ones, signed out', `
			if (!(await until(() => cards().length, 8000))) return 'no list';
			if (document.querySelector('dialog[open]')) return 'a sign-in card opened';
			if (!$('#cl-mine').closest('.cl-section').hidden) return 'Yours shows for nobody';
			if (!$('#cl-run').hidden) return 'Run buttons for nobody';
			const ids = [];
			for (const c of cards()) { const got = await popUp(c); if (!got) return 'a pop-up did not open'; ids.push(...got.ids); }
			if (!ids.includes(${JSON.stringify(seed.full_tournament_id)})) return 'the public tournament is missing';
			if (ids.includes(${JSON.stringify(seed.tournament_id)})) return 'a tournament not visible to the public is listed';
			return null;`, { shot: 'full' })]
		: list(visitor))
};
