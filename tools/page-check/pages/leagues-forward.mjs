// The old league addresses since the league's page became /competition/
// (docs/design/new-ui.md §5.5, P4, 7 Dec): each forwards with the season's id,
// as the tournaments' did on 5 Dec, and says "league" on the way (&k=league),
// so a season that is gone or not visible is said in a league's words.
//   /leagues/season/?s=X (any tab, the Rules tab too, and &team=),
//   /leagues/fixtures/, /leagues/manage/, /leagues/settings/   → /competition/?c=X&k=league
//   any of them with no id, and /leagues/new/?l=<league id>     → /competitions/
//   /leagues/new/                                               → /competition/?new=league
// As the director, a player and signed out, on the seed's nights league
// (visible to the public). As the owner (the seed's account that owns a venue:
// only a venue's owner may make a league): the blank league page, its name's
// first Save making the league and its first season together (the League
// preset: singles, players confirm themselves, the season named for the year),
// the page then on the new season. Every run as the owner makes a league
// ("Check league …").

const NONE = '00000000-0000-4000-8000-000000000000';
// The new page has drawn (or said why it cannot), or the list has
const landed = "(location.pathname === '/competition/' && (!!document.querySelector('.mg-sport.is-banner .mg-event') || /Sign in to see|no such/.test((document.getElementById('mg-status') || {}).textContent || ''))) || (location.pathname === '/competitions/' && document.readyState === 'complete')";
// Waits for the forward to arrive (a goto waits for the old address alone): the address, then the page drawn
const at = (want) => '(async () => { const here = () => location.pathname + location.search.replace(/[?&]db=local/, ""); const t = Date.now(); while (Date.now() - t < 12000) { if (here() === ' + JSON.stringify(want) + ' && (' + landed + ')) return null; await new Promise((r) => setTimeout(r, 150)); } return "landed on " + location.href; })()';
const said = '(document.getElementById("mg-status") || {}).textContent || ""';
const NAME = 'Check league ' + new Date().toISOString().slice(5, 19).replace('T', ' ');

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const set = (sel, v) => { const el = $(sel); if (!el) throw new Error('nothing matches ' + sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
const card = () => $('dialog.mg-card[open]');
const cardSaid = () => (card() ? card().querySelector('.status').textContent : '');
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

const forwards = (seed, visitor) => {
	const id = seed.nights_season_id, to = '/competition/?c=' + id + '&k=league';
	const old = [
		['the Fixtures tab', '/leagues/season/?s=' + id + '&tab=fixtures'],
		['the Rules tab', '/leagues/season/?s=' + id + '&tab=rules'],
		['a team’s link', '/leagues/season/?s=' + id + '&team=' + NONE],
		['Fixtures', '/leagues/fixtures/?s=' + id],
		['Run a League', '/leagues/manage/?s=' + id],
		['League Settings', '/leagues/settings/?s=' + id + '&tab=standings']
	];
	const steps = [
		{ name: 'the season’s own address: forwarded with the id', eval: at(to) },
		{ name: 'the league’s page shown', eval: '/Page check nights/.test((document.querySelector(".mg-details .mg-event") || {}).textContent || "") ? null : "the page says " + ' + said, shot: true }
	];
	for (const [name, path] of old) steps.push({ name: name + ': the old address', goto: path }, { name: name + ': forwarded with the id', eval: at(to) },
		{ name: name + ': the league’s page shown', eval: '/Page check nights/.test((document.querySelector(".mg-details .mg-event") || {}).textContent || "") ? null : "the page says " + ' + said });
	for (const page of ['season', 'fixtures', 'manage', 'settings']) steps.push({ name: '/leagues/' + page + '/ with no id', goto: '/leagues/' + page + '/' }, { name: '/leagues/' + page + '/ with no id: the list', eval: at('/competitions/') });
	steps.push({ name: 'a further season’s old address', goto: '/leagues/new/?l=' + seed.nights_league_id }, { name: 'a further season: the list', eval: at('/competitions/') });
	// A season that is not there, through an old address: a league's words
	steps.push({ name: 'an old address, a season that is gone', goto: '/leagues/season/?s=' + NONE });
	steps.push(visitor === 'signed-out'
		? { name: 'gone: asked to sign in, to see this league', eval: '/Sign in to see this league/.test(' + said + ') ? null : "says " + ' + said }
		: { name: 'gone: said on the page, in a league’s words', eval: '/TDC \\(Error\\): there is no such league/.test(' + said + ') ? null : "says " + ' + said, shot: true });
	// The old New League address: a blank league page
	steps.push({ name: 'the old New League address', goto: '/leagues/new/' }, { name: 'New League: a blank league page', eval: at('/competition/?new=league') },
		{ name: 'its labels are a league’s', eval: '/League name/.test(document.querySelector(".mg-sport.is-banner .mg-event").textContent) && /^New league/.test(document.title) ? null : "the banner says " + document.querySelector(".mg-sport.is-banner .mg-event").textContent + ", the tab " + document.title', shot: true },
		{ name: 'nothing under the banner yet', eval: 'document.getElementById("mg-entities-step").hidden && document.getElementById("mg-matches-step").hidden && document.getElementById("mg-nights-step").hidden ? null : "the players, the nights or the draw show"' });
	if (visitor === 'signed-out') steps.push({ name: 'signed out: asked to sign in', eval: '/A new league\\. Sign in to create it/.test(' + said + ') ? null : "says " + ' + said });
	else if (visitor !== 'owner') steps.push(step('not a venue’s owner: the name’s Save refused, in words', `
		$('.mg-sport.is-banner .mg-event').click();
		if (!(await until(() => card() && $('#mg-name')))) return 'no League name card';
		if (card().querySelector('h2').textContent !== 'League name') return 'the card is titled ' + card().querySelector('h2').textContent;
		set('#mg-name', ${JSON.stringify(NAME)});
		card().querySelector('.mg-card-save').click(); await quiet();
		if (!(await until(() => /Only a venue’s owner can create a league/.test(cardSaid())))) return 'the card says ' + cardSaid();
		return location.search.includes('new=league') ? null : 'the page moved to ' + location.href;`));
	else steps.push(
		step('a venue’s owner: a tile’s Save asks for the name first', `
			$('#mg-rules .mg-rule[data-rule=win]').click();
			if (!(await until(() => card() && card().querySelector('tr[data-win=race_to]')))) return 'no Win condition card';
			await sleep(400);
			set('#mg-win-n', '4');
			card().querySelector('.mg-card-save').click(); await sleep(600);
			if (!/Give the league a name first/.test(cardSaid())) return 'the card says ' + cardSaid();
			card().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(400);
			return location.search.includes('new=league') ? null : 'a tile made the league: ' + location.href;`),
		step('the name’s first Save makes the league and its season', `
			$('.mg-sport.is-banner .mg-event').click();
			if (!(await until(() => card() && $('#mg-name')))) return 'no League name card';
			set('#mg-name', 'L');
			card().querySelector('.mg-card-save').click(); await sleep(500);
			if (!/name first/.test(cardSaid())) return 'one letter was not refused: ' + cardSaid();
			set('#mg-name', ${JSON.stringify(NAME)});
			card().querySelector('.mg-card-save').click();
			return null;`, { wait: 2500 }),
		step('the new league, with the League preset', `
			if (!(await until(() => /[?&]c=[0-9a-f-]{36}/.test(location.search) && $('.mg-details .mg-event') && $('.mg-details .mg-event').textContent === ${JSON.stringify(NAME)}, 12000))) return 'the page is at ' + location.href + ' and says ' + (($('.mg-details .mg-event') || {}).textContent || $('#mg-status').textContent);
			const year = String(new Date().getFullYear());
			if (!$('.mg-details .mg-series').textContent.includes(year)) return 'the season is called ' + $('.mg-details .mg-series').textContent;
			const t = (k) => $('#mg-rules .mg-rule[data-rule=' + k + ']').textContent;
			if (!/5/.test(t('win')) || !/Race to/.test(t('win')) || !/8/.test(t('discipline'))) return 'the tiles say ' + t('win') + ' / ' + t('discipline');
			if (!/1 vs 1/.test(t('team')) || !/Fixtures set in advance/.test(t('format'))) return 'the tiles say ' + t('team') + ' / ' + t('format');
			if (!/^L-[A-Z0-9]+$/.test($('.mg-sport.is-banner .mg-code').textContent)) return 'the code is ' + $('.mg-sport.is-banner .mg-code').textContent;
			if (!/Page Check Owner/.test($('.mg-details .mg-directors').textContent)) return 'the co-ordinators are ' + $('.mg-details .mg-directors').textContent;
			// Players confirm themselves: said on the Confirmed card's Entry settings row, in the league's words (LEAGUE_ENTRY_MODE)
			$('.mg-entity-list[data-list=confirmed]').click();
			if (!(await until(() => card() && card().querySelector('.mg-entry-settings')))) return 'the Confirmed card did not open';
			const entry = card().querySelector('.mg-entry-settings').textContent;
			card().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(400);
			return /join straight away/i.test(entry) ? null : 'the entry settings say ' + entry;`, { shot: true })
	);
	return steps;
};

export default {
	path: (seed) => '/leagues/season/?s=' + seed.nights_season_id,
	db: 'local',
	as: ['director', 'owner', 'player', 'signed-out'],
	allow: ['there is no such league', 'tdc_competition_view answered nothing'],
	ready: landed,
	steps: (seed, visitor) => forwards(seed, visitor)
};
