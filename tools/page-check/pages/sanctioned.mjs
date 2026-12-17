// Sanctioned events first, with their trophy (UV, 14 Dec; parts/sanctioned.js):
//   venue-owner  The Dive Club's owner, so every league and tournament is theirs to see:
//                marks the seed's singles league and its full tournament sanctioned, then
//                on the Leagues and tournaments page, the home page's two pop-ups, a club's
//                page, a player's profile, the profile menu and the owner's page: the
//                sanctioned first, the trophy on it and on no other, and the trophy opening
//                the comparison while the card still opens the event; on the event's own
//                page the trophy over the picture, inside the picture's column; signed out
//                the event still says it is sanctioned. Puts both back.
// The pop-up from inside another (the home page's) has Back, the list still there.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(100); } return null; };
const C = 'dialog.mg-card[open] ';
const shut = async () => { $(C + '.cc-icon[aria-label=Close]').click(); await until(() => !$(C)); await sleep(300); };
// The trophies on what is listed: the first rows have one, none after them does
const first = (rows, least) => { const has = rows.map((r) => !!r.querySelector('.tdc-trophy')), n = has.filter(Boolean).length; return n < least ? n + ' trophies in ' + rows.length : has.slice(0, n).every(Boolean) ? null : 'a sanctioned event is not first: ' + has.join(); };
const told = async (kind) => {
	const t = await until(() => $(C + '.mg-sanctioned'));
	if (!t) return 'no pop-up';
	await sleep(600);
	if ($('#mg-card-title').textContent !== 'Sanctioned ' + kind) return $('#mg-card-title').textContent;
	if (t.querySelectorAll('tbody tr').length !== 9 || !/subject to update$/.test(t.textContent)) return 'the table: ' + t.innerText;
	return t.scrollWidth > t.clientWidth + 1 ? 'wider than its card' : null;
};
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});
const mark = (seed, on) => `
	for (const id of ['${seed.league_season_id}', '${seed.full_tournament_id}']) {
		const { error } = await supabaseClient.rpc('tdc_set_competition_sanctioned', { p_competition_id: id, p_on: ${on} });
		if (error) return error.message;
	}
	return null;`;

export default {
	db: 'local',
	as: ['venue-owner'],
	path: () => '/competitions/',
	ready: '!!document.querySelector(".cl-list .mg-small")',
	steps: (seed) => [
		step('two marked', mark(seed, true)),
		{ name: 'the list', goto: '/competitions/', expect: '.cl-list .mg-small' },
		step('the list: first, with the trophy', `
			$('#cl-when [data-stop="all"]').click();
			await sleep(300);
			return first($$('#cl-mine .mg-small'), 2);`, { shot: true }),
		step('the trophy opens what it means', `
			const at = location.href;
			$('#cl-mine .is-league .tdc-trophy-tap').click();
			return (await told('league')) || (location.href === at ? null : 'the page moved');`, { shot: true }),
		step('closed, the card itself opens the event', `
			await shut();
			const go = $('#cl-mine .is-league .mg-small-go');
			go.scrollIntoView({ block: 'center' });
			await sleep(300);
			const q = go.getBoundingClientRect();
			return document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2) === go && go.getAttribute('href') === '/competition/?c=${seed.league_season_id}' ? null : 'the link is not over the card';`),
		{ name: 'the home page', goto: '/', expect: '#home-sports' },
		step('its pop-up', `
			TDCFind.open('leagues');
			if (!(await until(() => $(C + '.fd-events .mg-small .tdc-trophy')))) return 'no trophy';
			await sleep(500);
			for (const l of $$(C + '.fd-list')) { const no = first([...l.querySelectorAll('.mg-small')], 0); if (no) return no; }
			return null;`, { shot: true }),
		step('a screen further', `
			$(C + '.tdc-trophy-tap').click();
			return (await told('league')) || ($(C + '.mg-card-back').hidden ? 'no Back' : null);`, { shot: true }),
		step('and Back', `
			$(C + '.mg-card-back').click();
			await until(() => !$(C + '.mg-sanctioned'));
			await sleep(400);
			return $('#mg-card-title').textContent === 'Leagues' && $(C + '.fd-events .mg-small') ? null : 'the list is gone';`, { shot: true }),
		step('the menu', `
			await shut();
			$('#nav-profile').click();
			if (!(await until(() => $('#nav-account .tdc-trophy')))) return 'no trophy';
			await sleep(700);
			for (const s of $$('#nav-account .nav-account-section')) { const no = first([...s.querySelectorAll('.nav-account-row')], 0); if (no) return no; }
			return null;`, { shot: true }),
		step('its trophy', `
			const b = $('#nav-account .tdc-trophy-tap'), kind = b.dataset.sanctioned;
			b.click();
			return told(kind);`),
		{ name: 'a club', goto: '/venues/?v=' + seed.venue_id, expect: '.mg-small' },
		step('its lists', `
			if (!(await until(() => $('.mg-small .tdc-trophy')))) return 'no trophy';
			for (const g of new Set($$('.mg-small').map((b) => b.parentNode))) { const no = first([...g.querySelectorAll('.mg-small')], 0); if (no) return no; }
			$('.mg-small .tdc-trophy').scrollIntoView({ block: 'center' });
			await sleep(300);
			return null;`, { shot: true }),
		{ name: 'a player', goto: '/players/?p=' + seed.players[0].player_id, expect: '#pp-views [data-stop]' },
		// Somebody else's opens on Compare, each player's leagues in half the width
		step('their leagues, beside yours', `
			if (!(await until(() => $('[data-side="them"] .pp-team .tdc-trophy')))) return 'no trophy';
			return first($$('[data-side="them"][data-part="teams"] .pp-team'), 1);`),
		step('their leagues', `
			$('#pp-views [data-stop]:not([aria-checked="true"])').click();
			await until(() => $('#pp-tab-profile .pp-team').offsetHeight);
			const no = first($$('#pp-tab-profile .pp-team'), 1);
			if (no) return no;
			$('#pp-tab-profile .pp-team .tdc-trophy').scrollIntoView({ block: 'center' });
			await sleep(500);
			return null;`, { shot: true }),
		{ name: 'the owner’s page', goto: '/staff/events/', expect: '.staff-events tbody tr' },
		step('its tables', `
			for (const t of $$('.staff-events')) { const no = first([...t.querySelectorAll('tbody tr')], 1); if (no) return no; }
			$('.staff-events .tdc-trophy-tap').click();
			return (await told('league')) || ($(C + '[data-key=sanctioned]') ? 'the event’s card opened too' : null);`),
		step('closed', 'await shut(); return null;', { shot: true }),
		{ name: 'the league', goto: '/competition/?c=' + seed.league_season_id, expect: '.mg-sport.is-banner' },
		step('over its picture', `
			const t = await until(() => { const x = $('.mg-sanction'); return x && x.offsetHeight && x; });
			if (!t) return 'no trophy';
			await sleep(900);
			const box = (e) => e.getBoundingClientRect(), a = box(t.querySelector('.tdc-trophy')), p = box($('.mg-sport.is-banner .mg-pic')), s = box($('.mg-sport.is-banner .mg-status .badge'));
			return a.bottom <= p.top + 1 && p.bottom <= s.top + 1 && Math.abs((a.left + a.right) / 2 - (p.left + p.right) / 2) < 2 ? null : JSON.stringify([a, p, s]);`, { shot: true }),
		step('a tap on it', `
			$('.mg-sanction').click();
			return told('league');`, { shot: true }),
		{ name: 'the tournament', goto: '/competition/?c=' + seed.full_tournament_id, expect: '.mg-sport.is-banner' },
		step('its own', `
			if (!(await until(() => { const x = $('.mg-sanction'); return x && x.offsetHeight; }))) return 'no trophy';
			$('.mg-sanction').click();
			return told('tournament');`, { shot: true }),
		step('signed out, the same answer', `
			const out = supabase.createClient(supabaseClient.supabaseUrl, supabaseClient.supabaseKey, { auth: { persistSession: false, storageKey: 'pc-out' } });
			const { data, error } = await out.rpc('tdc_competition_view', { p_competition_id: '${seed.full_tournament_id}' });
			return error ? error.message : data.competition.settings.sanctioned === true ? null : 'not said';`),
		step('put back', mark(seed, false)),
		{ name: 'the league again', goto: '/competition/?c=' + seed.league_season_id, expect: '.mg-sport.is-banner' },
		step('no trophy, no space', `
			await sleep(900);
			return $('.mg-sanction').offsetHeight ? 'still there' : null;`)
	]
};
