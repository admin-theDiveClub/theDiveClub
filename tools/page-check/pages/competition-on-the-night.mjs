// A league made on the night, on the competition page (docs/design/new-ui.md
// §5.2 and §5.6, P5; docs/systems/competition.md, "The season formats"), on
// the seed's socials league (seed.mjs: "Page check socials …", a singles
// league of eight, running), at /competition/?c=<season id>.
//
// As whoever runs it, through the page, read back after the database's
// answer: the Format card offering the three season formats, Made on the
// night chosen and saved (how often each pair meets hidden for it); an
// earlier run's matches cleared; Run the night: Who's here as faces, two
// tapped off (two no-shows), Pair them: three matches, neither no-show in
// one; the night on the strip; Run the night again, the two still tapped off
// (kept in this browser), Pair them again: three more and no pair twice;
// Start all. It clears first, so it runs again at the other width.
//
// As a player: the night's matches, and nothing opening Run the night.
// Signed out: the strip alone (no pairings: supabase/tests/069).

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const card = () => $('dialog.mg-card[open]');
const title = () => (card() ? card().querySelector('h2').textContent : '');
const said = () => (card() ? card().querySelector('.status').textContent : '');
const pressSave = () => card().querySelector('.mg-card-save').click();
const close = async () => { if (card()) card().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(500); };
const button = (words, within) => [...(within || document).querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(words) && b.getClientRects().length);
const tile = async (key) => { await close(); $('#mg-rules .mg-rule[data-rule=' + key + ']').click(); return (await until(card, 3000)) ? null : 'no card for the ' + key + ' tile'; };
const pageSaid = () => $('#mg-status').textContent;
const season = () => new URLSearchParams(location.search).get('c');
const squares = () => $$('#mg-nights .mg-night');
const boxes = () => $$('#mg-matches .mg-night-rounds .mg-match.has-sides');
const names = (b) => [...b.querySelectorAll('.mg-side-name')].map((x) => x.textContent.trim());
const openRun = async () => { await close(); $('#mg-matches').click(); return (await until(() => card() && title() === 'Run the night' && card().querySelector('.mg-run-here'), 4000)) ? null : 'Run the night did not open'; };
const faces = () => [...card().querySelectorAll('.mg-here-face')];
const nothing = async (el, what) => { if (!el) return 'no ' + what + ' on the page'; el.click(); await sleep(600); if (!card()) return null; const t = title(); await close(); return 'a tap on ' + what + ' opened "' + t + '"'; };
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

const director = [
	{ name: 'banner open', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900 },
	step('an earlier run’s matches cleared, and who was tapped off forgotten', `
		const { error } = await supabaseClient.rpc('tdc_clear_league_fixtures', { p_league_season_id: season(), p_detach_matches: true });
		if (error) return error.message;
		Object.keys(sessionStorage).filter((k) => k.startsWith('tdc.league.away.')).forEach((k) => sessionStorage.removeItem(k));
		return null;`),
	{ name: 'opened again', goto: (seed) => '/competition/?c=' + seed.socials_season_id },
	{ name: 'banner open again', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900 },
	step('the Format card offers the three formats; Made on the night chosen and saved', `
		let e = await tile('format'); if (e) return e;
		const picks = [...card().querySelectorAll('.mg-season-formats [data-format]')];
		if (picks.map((b) => b.dataset.format).join() !== 'fixed,tournaments,on_the_night') return 'the formats offered: ' + picks.map((b) => b.textContent).join(', ');
		picks[2].click(); await sleep(500);
		if (picks[2].getAttribute('aria-pressed') !== 'true') return 'Made on the night was not chosen';
		if ([...card().querySelectorAll('.mg-season-pick')].some((x) => !x.hidden)) return 'how often each pair meets still shows';
		if (!/tap who is here/.test(card().querySelector('.mg-season-format-hint').textContent)) return 'the hint says ' + card().querySelector('.mg-season-format-hint').textContent;
		pressSave();
		if (!(await until(() => !card(), 10000))) return 'the format was not saved: ' + said();
		await quiet();
		return /Made on the night/.test($('#mg-rules .mg-rule[data-rule=format]').textContent) ? null : 'the Format tile says ' + $('#mg-rules .mg-rule[data-rule=format]').textContent;`, { shot: true }),
	step('Run the night: Who’s here, two tapped off', `
		let e = await openRun(); if (e) return e;
		if (faces().length !== 8) return faces().length + ' faces';
		if (!/8 of 8/.test(card().querySelector('.mg-here-count').textContent)) return card().querySelector('.mg-here-count').textContent;
		faces()[6].click(); faces()[7].click(); await sleep(200);
		if (!/6 of 8/.test(card().querySelector('.mg-here-count').textContent)) return 'after two taps: ' + card().querySelector('.mg-here-count').textContent;
		if (!faces()[7].classList.contains('is-off') || faces()[7].getAttribute('aria-pressed') !== 'false') return 'a face tapped off does not show it';
		sessionStorage.setItem('pc.noshow', JSON.stringify([6, 7].map((i) => faces()[i].querySelector('.mg-here-name').textContent)));
		return button('Pair them', card()) ? null : 'no Pair them';`, { shot: true }),
	step('Pair them: three matches, neither no-show in one', `
		button('Pair them', card()).click();
		if (!(await until(() => !card() && boxes().length === 3, 12000))) return 'after Pair them: ' + boxes().length + ' matches; ' + (said() || pageSaid());
		if (!/3 matches made/.test(pageSaid())) return 'the page says: ' + pageSaid();
		const out = JSON.parse(sessionStorage.getItem('pc.noshow')), playing = boxes().flatMap(names);
		if (out.some((n) => playing.includes(n))) return 'a no-show was paired: ' + playing.join(', ');
		if (new Set(playing).size !== 6) return 'somebody plays twice: ' + playing.join(', ');
		return squares().length >= 1 ? null : 'no night on the strip';`, { shot: true }),
	step('Pair them again: the two still off, three more, nobody meeting twice', `
		let e = await openRun(); if (e) return e;
		if (!/6 of 8/.test(card().querySelector('.mg-here-count').textContent)) return 'who is here was not kept: ' + card().querySelector('.mg-here-count').textContent;
		if (!/3 matches made so far/.test(card().querySelector('.mg-run-here').textContent)) return 'the card says ' + card().querySelector('.mg-run-here').textContent.slice(0, 200);
		button('Pair them again', card()).click();
		if (!(await until(() => !card() && boxes().length === 6, 12000))) return 'after pairing again: ' + boxes().length + ' matches; ' + (said() || pageSaid());
		if (/met before/.test(pageSaid())) return 'a pair repeated: ' + pageSaid();
		const pairs = boxes().map((b) => names(b).sort().join(' v '));
		return new Set(pairs).size === 6 ? null : 'a pair meets twice: ' + pairs.join(' | ');`),
	step('Start all', `
		let e = await openRun(); if (e) return e;
		const go = button('Start all (6 matches)', card());
		if (!go) return 'no Start all (6 matches): ' + [...card().querySelectorAll('button')].map((b) => b.textContent).join(' | ');
		go.click();
		if (!(await until(() => !card(), 15000))) return 'Start all did not finish: ' + said();
		const { data, error } = await supabaseClient.rpc('tdc_league_draw', { p_league_season_id: season() });
		if (error) return error.message;
		return data.length === 6 && data.every((f) => f.match_id) ? null : data.filter((f) => f.match_id).length + ' of ' + data.length + ' matches started';`, { shot: true })
];

const player = [
	{ name: 'banner open', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900 },
	step('a player: the night’s matches, and nothing opening Run the night', `
		if (!(await until(() => boxes().length === 6))) return boxes().length + ' matches shown';
		return await nothing($('#mg-matches'), 'the draw’s empty space');`, { shot: true })
];

const signedOut = [
	{ name: 'banner open', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900 },
	step('signed out: the strip, no pairings', `
		if (!(await until(() => squares().length >= 1))) return 'no night on the strip';
		return boxes().length ? 'a stranger is shown ' + boxes().length + ' pairings' : null;`, { shot: true })
];

export default {
	path: (seed) => '/competition/?c=' + seed.socials_season_id,
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	dialogs: true,
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed, visitor) => (visitor === 'director' ? director : visitor === 'player' ? player : signedOut)
		.map((s) => (typeof s.goto === 'function' ? Object.assign({}, s, { goto: s.goto(seed) }) : s))
};
