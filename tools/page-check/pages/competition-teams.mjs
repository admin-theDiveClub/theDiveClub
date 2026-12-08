// A team league on the competition page (docs/design/new-ui.md §5.8, P5;
// docs/systems/competition.md, "A team league"), on the seed's league like
// the Mainstream league (seed.mjs: "Page check mainstream …": fours with two
// reserves; Breakers with five, Player 01 its captain; Chalkers with four;
// three players on no team, one of whom has asked to join Breakers), at
// /competition/?c=<season id>.
//
// As whoever runs it, every write made through the page and read back after
// the database's answer, and each put back so it runs again at the other
// width:
//   the Confirmed list showing the teams with their players under them, then
//   those on no team; the view switch's stops Entries, Individual and Team,
//   and the two tables; the Confirmed card (the teams, Waiting for a team,
//   Add a team, and a team deleted from its own screen); the team screen (the
//   seats as squares, a reserve, a row moved with the arrow keys and back, the
//   Captain switch, those who asked to join first with Add and Decline, then
//   those waiting for a team, one added and taken off with the cross, the
//   name, the picture's screen); the person screen opened from a team (the
//   Captain section with their seat, Move to a team and back); the Team size
//   card (X vs X, the reserves' squares, the cutoff chips with no 30 min, Who
//   meets whom on its own screen, two cells swapped, saved, read back and put
//   back).
//
// As Player 01, Breakers' captain: their own team's screen with every
// control but Delete, a row moved and back; another team's screen read only;
// the Team size tile and the Confirmed heading opening their cards locked
// (DECISIONS 8 Dec; competition-locked.mjs), the Confirmed card with no rows
// and nothing to add with. Signed out: the teams on the Confirmed list, and a
// tap on one opening that same locked card.

const H = `
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const quiet = async () => { await sleep(200); if (typeof TDCNet !== 'undefined') await TDCNet.quiet(); await sleep(350); };
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { let v; try { v = fn(); } catch (e) { v = null; } if (v) return v; await sleep(150); } return null; };
const set = (sel, v) => { const el = typeof sel === 'string' ? $(sel) : sel; if (!el) throw new Error('nothing matches ' + sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
const card = () => $('dialog.mg-card[open]');
const title = () => (card() ? card().querySelector('h2').textContent : '');
const said = () => (card() ? card().querySelector('.status').textContent : '');
const pressSave = () => card().querySelector('.mg-card-save').click();
const pressBack = async () => { card().querySelector('.cc-icon[aria-label=Back]').click(); await sleep(700); };
const close = async () => { if (card()) card().querySelector('.cc-icon[aria-label=Close]').click(); await sleep(500); };
const button = (words, within) => [...(within || document).querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(words) && b.getClientRects().length);
const tile = async (key) => { await close(); $('#mg-rules .mg-rule[data-rule=' + key + ']').click(); return (await until(card, 3000)) ? null : 'no card for the ' + key + ' tile'; };
const view = async (v) => { $('#mg-entities .mg-view3-stop[data-view=' + v + ']').click(); await sleep(500); };
const nothing = async (el, what) => { if (!el) return 'no ' + what + ' on the page'; el.click(); await sleep(600); if (!card()) return null; const t = title(); await close(); return 'a tap on ' + what + ' opened "' + t + '"'; };
// A tap that must open a locked card by that name, holding none of what is listed: what is wrong, if anything
const locks = async (el, what, name, not) => { if (!el) return 'no ' + what + ' on the page'; el.click(); const d = await until(card, 3000); if (!d) return 'a tap on ' + what + ' opened nothing'; await quiet(); const t = title(); const has = (not || []).find((x) => [...d.querySelectorAll('.mg-card-body ' + x)].some((n) => n.getClientRects().length)); const bad = t !== name ? 'opened "' + t + '"' : !d.classList.contains('is-locked') ? 'opened a card that is not locked' : !d.querySelector('.mg-card-save').hidden ? 'opened a card with Save' : has ? 'opened a card holding ' + has : null; await close(); return bad ? 'a tap on ' + what + ' ' + bad : null; };
// The Confirmed list on the page: its team rows and the rows of those on no team
const list = () => $('#mg-entities .mg-entity-list[data-list=confirmed]');
const teamRows = () => [...list().querySelectorAll('tr[data-team]')];
const teamRow = (name) => teamRows().find((r) => r.querySelector('.mg-entity-display').textContent === name);
// A team's screen: its member rows, their names, the seats' words
const members = () => [...card().querySelectorAll('.mg-team-members .mg-member')];
const names = () => members().map((r) => r.querySelector('.person-name').textContent);
const seats = () => (card().querySelector('.mg-team-seats .mg-sq-words') || card().querySelector('.mg-team-seats')).textContent.trim();
const foot = () => card().querySelector('.mg-team-foot');
const footDrawn = () => until(() => card() && foot() && !foot().querySelector('.tdc-dots') && (foot().children.length || true), 6000);
const openTeam = async (name) => {
	await close();
	const r = await until(() => teamRow(name), 6000);
	if (!r) return 'no team called ' + name + ' on the Confirmed list';
	r.querySelector('.mg-entity-display').click();
	if (!(await until(() => card() && card().querySelector('.mg-team-members') && title() === name && members().length, 6000))) return name + '’s screen did not open (the card says "' + title() + '")';
	await quiet();
	return null;
};
const openList = async () => { await close(); list().querySelector('.mg-entity-open').click(); return (await until(() => card() && card().querySelector('#mg-entry-search'), 5000)) ? null : 'the Confirmed card did not open'; };
const act = (a) => card().querySelector('.mg-person-section [data-act=' + a + ']');
`;
const step = (name, body, extra) => Object.assign({ name, eval: '(async () => { ' + H + body + ' })()' }, extra || {});

// What everybody sees: the teams where a singles league shows its players
const listSteps = [
	{ name: 'banner open', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900 },
	step('the Confirmed list shows the teams, their players under them', `
		if (!(await until(() => teamRows().length >= 2))) return teamRows().length + ' teams on the Confirmed list';
		const teams = teamRows().map((r) => r.querySelector('.mg-entity-display').textContent).sort().join(', ');
		if (teams !== 'Breakers, Chalkers') return 'the teams are ' + teams;
		const under = teamRow('Breakers').querySelector('.mg-entity-full');
		if (!under || under.textContent.split(',').length !== 5) return 'under Breakers: ' + (under ? under.textContent : 'nothing');
		if (!teamRow('Breakers').querySelector('.team-pic')) return 'a team has no team picture';
		if (!/4 vs 4/.test($('#mg-rules .mg-rule[data-rule=team]').textContent + $('#mg-rules .mg-rule[data-rule=team]').getAttribute('aria-label'))) return 'the Team size tile does not say 4 vs 4';
		return null;`, { shot: true }),
	step('the switch: Entries, Individual and Team', `
		const stops = $$('#mg-entities .mg-view3-stop').map((b) => b.getAttribute('aria-label')).join(', ');
		if (stops !== 'Entries, Individual, Team') return 'the stops are ' + stops;
		await view('standings');
		if ($('#mg-entities .mg-view3-name').textContent !== 'Team') return 'the third stop is named ' + $('#mg-entities .mg-view3-name').textContent;
		const rows = $$('#mg-entities .mg-standings tbody tr');
		if (rows.length !== 2 || !/Breakers|Chalkers/.test(rows[0].textContent)) { await view('entries'); return 'the Team table has ' + rows.length + ' rows: ' + rows.map((r) => r.textContent).join(' | ').slice(0, 200); }
		await view('players');
		if ($('#mg-entities .mg-view3-name').textContent !== 'Individual') return 'the second stop is named ' + $('#mg-entities .mg-view3-name').textContent;
		if (!$('#mg-entities .mg-standings table')) return 'Individual is not a table';
		const people = $$('#mg-entities .mg-standings tbody tr').length;
		await view('entries');
		return people >= 9 ? null : 'the Individual table has ' + people + ' rows';`, { shot: true })
];

const director = listSteps.concat([
	step('those on no team after the teams, and the count is the players', `
		const loose = [...list().querySelectorAll('tbody tr:not([data-team])')].length;
		if (loose !== 3) return loose + ' players on no team under the teams';
		const count = list().querySelector('.mg-entity-count').textContent;
		return count === '12' ? null : 'the Confirmed count is ' + count;`),
	step('the Confirmed card: the teams, those waiting, a team added', `
		let e = await openList(); if (e) return e;
		const teams = () => [...card().querySelectorAll('.mg-entry-group[data-group=teams] [data-team]')];
		if (teams().length !== 2) return teams().length + ' teams on the card';
		if (!/5 of 6/.test(teams().find((b) => /Breakers/.test(b.textContent)).textContent) || !/Captain/.test(teams()[0].textContent)) return 'a team’s row says ' + teams()[0].textContent;
		const waiting = card().querySelectorAll('.mg-entry-group[data-group=waiting] .mg-entry').length;
		if (waiting !== 3) return waiting + ' waiting for a team';
		set('#mg-team-new', 'Cuemen');
		card().querySelector('.mg-team-new button').click();
		if (!(await until(() => teams().length === 3, 8000))) return 'the new team did not show: ' + said();
		return /Cuemen is a team/.test(said()) ? null : 'after adding a team the card says: ' + said();`),
	step('the new team’s screen, empty, and deleted from it', `
		const b = [...card().querySelectorAll('.mg-entry-group[data-group=teams] [data-team]')].find((x) => /Cuemen/.test(x.textContent));
		b.click();
		if (!(await until(() => title() === 'Cuemen' && card().querySelector('.mg-team-members'), 5000))) return 'Cuemen’s screen did not open';
		if (!(await until(() => /Nobody on this team yet/.test(card().querySelector('.mg-team-members').textContent), 4000))) return 'an empty team shows: ' + card().querySelector('.mg-team-members').textContent;
		if (!/Players 0 of 4 · Reserves 0 of 2/.test(seats())) return 'the seats say ' + seats();
		const del = await until(() => button('Delete the team', card()), 6000);
		if (!del) return 'no Delete the team';
		del.click();
		if (!(await until(() => card() && card().querySelector('#mg-entry-search') && card().querySelectorAll('.mg-entry-group[data-group=teams] [data-team]').length === 2, 8000))) return 'the team was not deleted: ' + said();
		await close();
		return teamRows().length === 2 ? null : teamRows().length + ' teams on the page after the delete';`),
	step('a team’s screen: the seats, the reserve, the captain', `
		let e = await openTeam('Breakers'); if (e) return e;
		if (!/Players 4 of 4 · Reserves 1 of 2/.test(seats())) return 'the seats say ' + seats();
		if (members().length !== 5) return members().length + ' rows';
		if (!members()[4].classList.contains('is-reserve') || members()[3].classList.contains('is-reserve')) return 'the fifth is not the only reserve';
		const caps = members().map((r) => r.querySelector('.mg-captain input').checked);
		if (caps.filter(Boolean).length !== 1) return caps.filter(Boolean).length + ' captains';
		if (members().some((r) => !r.querySelector('.mg-drag') || !r.querySelector('.mg-remove'))) return 'a row has no handle or no cross';
		return null;`, { shot: true }),
	step('a row moved down with the arrow keys, kept, and back', `
		const was = names();
		const key = (i, k) => members()[i].querySelector('.mg-drag').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
		key(0, 'ArrowDown');
		if (!(await until(() => names()[1] === was[0] && names()[0] === was[1], 8000))) return 'the order is ' + names().join(', ') + ' (' + said() + ')';
		await quiet();
		// Read again from the database: the page's own re-read drew it
		const { data, error } = await supabaseClient.rpc('tdc_league_team_rosters', { p_league_season_id: new URLSearchParams(location.search).get('c') });
		if (error) return error.message;
		const kept = data.find((t) => t.name === 'Breakers').members.map((m) => m.display_name);
		if (kept[0] !== was[1] || kept[1] !== was[0]) return 'the database holds ' + kept.join(', ');
		key(1, 'ArrowUp');
		return (await until(() => names().join() === was.join(), 8000)) ? null : 'not put back: ' + names().join(', ');`),
	step('the Captain switch, kept at once and put back', `
		await quiet();
		const who = names()[1], box = () => members()[1].querySelector('.mg-captain input');
		box().click();
		if (!(await until(() => /is a captain/.test(said()), 8000))) return 'after naming a captain: ' + said();
		if (!box().checked) return 'the switch is off again';
		await quiet();
		box().click();
		if (!(await until(() => /no longer a captain/.test(said()), 8000))) return 'after unnaming: ' + said();
		return box().checked ? who + ' is still a captain' : null;`),
	step('adding: those who asked to join first, then those waiting; one added and taken off', `
		await quiet();
		if (!(await until(() => card().querySelector('#mg-member-search'), 8000))) return 'no add box';
		const heads = [...foot().querySelectorAll('.mg-entry-group-name')].map((p) => p.textContent).join(', ');
		if (heads !== 'Asked to join, Waiting for a team') return 'the add box’s groups are: ' + heads;
		const asked = foot().querySelector('.mg-asked');
		if (!asked || !button('Add', asked) || !button('Decline', asked)) return 'somebody who asked has no Add or Decline';
		const waiting = [...foot().querySelectorAll('.pick-result')];
		if (waiting.length !== 2) return waiting.length + ' waiting for a team';
		const who = waiting[0].querySelector('.person-name').textContent;
		waiting[0].click();
		if (!(await until(() => members().length === 6 && names().includes(who), 8000))) return who + ' was not added: ' + said();
		if (!/Reserves 2 of 2/.test(seats())) return 'with six the seats say ' + seats();
		await quiet();
		members().find((r) => r.querySelector('.person-name').textContent === who).querySelector('.mg-remove').click();
		if (!(await until(() => members().length === 5, 8000))) return who + ' was not taken off: ' + said();
		await quiet();
		return (await until(() => foot().querySelectorAll('.pick-result').length === 2, 8000)) ? null : 'they are not waiting for a team again';`, { shot: true }),
	step('the name, kept and put back; the picture’s own screen', `
		const input = card().querySelector('#mg-team-name');
		set(input, 'Breakers A');
		if (!(await until(() => title() === 'Breakers A', 8000))) return 'the name was not kept: ' + said();
		await quiet();
		set(card().querySelector('#mg-team-name'), 'Breakers');
		if (!(await until(() => title() === 'Breakers', 8000))) return 'the name was not put back: ' + said();
		await quiet();
		card().querySelector('.mg-team-face').click();
		if (!(await until(() => title() === 'Picture' && button('Choose a picture', card()), 4000))) return 'the picture’s screen did not open';
		await pressBack();
		return title() === 'Breakers' ? null : 'Back from the picture went to "' + title() + '"';`),
	step('a player’s screen from the team: the Captain section, Move to a team and back', `
		await quiet();
		const who = names()[4];
		members()[4].querySelector('.person').click();
		if (!(await until(() => card().querySelector('.mg-person-section[data-role=captain]'), 6000))) return 'no Captain section on ' + who + '’s screen';
		const cap = card().querySelector('.mg-person-section[data-role=captain]');
		if (!/Reserve 1 of 2 · Breakers/.test(cap.textContent)) return 'the Captain section says ' + cap.textContent;
		if (!/Breakers/.test(act('team').textContent)) return 'Move to a team says ' + act('team').textContent;
		if (!act('away') && !card().querySelector('.mg-person-section[data-role=director] input[type=checkbox]')) return 'no Away in a team league';
		act('team').click();
		if (!(await until(() => title() === 'Move to a team', 4000))) return 'Move to a team did not open';
		const teams = () => [...card().querySelectorAll('[data-team]')];
		if (teams().length !== 3 || !/their team now/.test(teams()[0].textContent)) return 'the teams to move to: ' + teams().map((b) => b.textContent).join(' | ');
		teams().find((b) => /Chalkers/.test(b.textContent)).click();
		if (!(await until(() => act('team') && /Chalkers/.test(act('team').textContent), 8000))) return 'not moved to Chalkers: ' + said();
		await quiet();
		act('team').click();
		await until(() => title() === 'Move to a team', 4000);
		teams().find((b) => /Breakers/.test(b.textContent)).click();
		if (!(await until(() => act('team') && /Breakers/.test(act('team').textContent), 8000))) return 'not moved back: ' + said();
		await close();
		return /5 of|,/.test(teamRow('Breakers').querySelector('.mg-entity-full').textContent) && teamRow('Breakers').querySelector('.mg-entity-full').textContent.split(',').length === 5 ? null : 'Breakers does not have five again';`),
	step('Team size: X vs X, the reserves’ squares, the lineups tree', `
		let e = await tile('team'); if (e) return e;
		if (card().querySelector('[data-size=team]').getAttribute('aria-pressed') !== 'true') return 'X vs X is not on';
		if (card().querySelector('#mg-team-x').value !== '4') return 'players a side: ' + card().querySelector('#mg-team-x').value;
		if (card().querySelector('#mg-team-r').value !== '2' || !card().querySelector('.mg-reserves .mg-sq')) return 'the reserves are not two on squares';
		const chips = [...card().querySelectorAll('.mg-lineups .mg-chip')].map((b) => b.textContent.trim()).join(', ');
		if (chips !== 'none, 1 h, 2 h, 1 day') return 'the cutoff chips are: ' + chips;
		return null;`, { shot: true }),
	step('a cutoff and Who meets whom changed, saved and read back', `
		[...card().querySelectorAll('.mg-lineups .mg-chip')].find((b) => b.textContent.trim() === '2 h').click();
		card().querySelector('.mg-lineups button[data-key=rotation]').click();
		if (!(await until(() => title() === 'Who meets whom' && card().querySelector('.mg-rot-grid'), 4000))) return 'Who meets whom did not open';
		const cell = (h) => card().querySelector('.mg-rot-cell[data-session="2"][data-home="' + h + '"]');
		const a = cell(1).textContent, b = cell(2).textContent;
		cell(1).click(); await sleep(150); cell(2).click(); await sleep(250);
		if (cell(1).textContent !== b || cell(2).textContent !== a) return 'the two cells did not swap';
		if (!/Your own table/.test(card().querySelector('.mg-rot-note').textContent)) return 'the note says ' + card().querySelector('.mg-rot-note').textContent;
		await pressBack();
		if (title() !== 'Team size') return 'Back went to "' + title() + '"';
		pressSave();
		if (!(await until(() => !card(), 10000))) return 'Team size was not saved: ' + said();
		await quiet();
		e = await tile('team'); if (e) return e;
		const on = card().querySelector('.mg-lineups .mg-chip.is-on, .mg-lineups .mg-chip[aria-pressed=true]');
		if (!on || on.textContent.trim() !== '2 h') return 'the cutoff read back as ' + (on ? on.textContent : 'none chosen');
		card().querySelector('.mg-lineups button[data-key=rotation]').click();
		await until(() => title() === 'Who meets whom', 4000);
		if (cell(1).textContent !== b) return 'the swap was not kept';
		// Put back: the standard rotation, no cutoff
		card().querySelector('.mg-rot-reset').click(); await sleep(200);
		await pressBack();
		[...card().querySelectorAll('.mg-lineups .mg-chip')].find((x) => x.textContent.trim() === 'none').click();
		pressSave();
		return (await until(() => !card(), 10000)) ? null : 'Team size was not put back: ' + said();`),
	{ name: 'at the end', wait: 600, shot: true }
]);

const player = listSteps.concat([
	step('a captain’s own team: every control but Delete', `
		let e = await openTeam('Breakers'); if (e) return e;
		if (members().some((r) => !r.querySelector('.mg-drag') || !r.querySelector('.mg-captain input') || !r.querySelector('.mg-remove'))) return 'a row lacks a captain’s control';
		if (!(await until(() => card().querySelector('#mg-member-search'), 8000))) return 'a captain has no add box';
		if (!foot().querySelector('.mg-asked')) return 'a captain is not shown who asked to join';
		if (button('Delete the team', card())) return 'a captain is offered Delete the team';
		if (members()[0].querySelector('.person').getAttribute('role') === 'button') return 'a captain can open a player’s Director screen';
		return null;`, { shot: true }),
	step('a captain moves a row, kept, and back', `
		const was = names();
		const key = (i, k) => members()[i].querySelector('.mg-drag').dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
		key(3, 'ArrowDown');
		if (!(await until(() => names()[4] === was[3], 8000))) return 'the order is ' + names().join(', ') + ' (' + said() + ')';
		await quiet();
		key(4, 'ArrowUp');
		return (await until(() => names().join() === was.join(), 8000)) ? null : 'not put back: ' + names().join(', ');`),
	step('another team: read only', `
		let e = await openTeam('Chalkers'); if (e) return e;
		if (card().querySelector('.mg-drag') || card().querySelector('.mg-remove') || card().querySelector('.mg-captain input')) return 'another team’s rows can be changed';
		if (!card().querySelector('#mg-team-name').readOnly) return 'another team’s name can be typed over';
		await quiet();
		if (card().querySelector('#mg-member-search')) return 'another team has an add box';
		if (!/Captain/.test(members()[0].textContent + members().map((r) => r.textContent).join(' '))) return 'the captain is not named';
		await close();
		return null;`),
	step('the Team size tile and the Confirmed heading open locked', `
		let e = await locks($('#mg-rules .mg-rule[data-rule=team]'), 'the Team size tile', 'Team size', ['.tdc-stepper > .tdc-chevron']); if (e) return e;
		return await locks(list().querySelector('.mg-entity-open'), 'the Confirmed heading', 'Confirmed', ['.mg-entry-rows', '.mg-add-box', '.mg-team-add']);`, { shot: true })
]);

const signedOut = [
	{ name: 'banner open', expect: '.mg-sport.is-banner .mg-details .mg-event', wait: 900 },
	step('signed out: the teams on the Confirmed list, and a tap opening the Confirmed card locked', `
		if (!(await until(() => teamRows().length >= 2))) return teamRows().length + ' teams on the Confirmed list';
		const stops = $$('#mg-entities .mg-view3-stop').map((b) => b.getAttribute('aria-label')).join(', ');
		if (stops !== 'Entries, Individual, Team') return 'the stops are ' + stops;
		return await locks(teamRow('Breakers').querySelector('.mg-entity-display'), 'a team', 'Confirmed', ['.mg-entry-rows', '.mg-add-box', '.mg-team-add']);`, { shot: true })
];

export default {
	path: (seed) => '/competition/?c=' + seed.mainstream_season_id,
	db: 'local',
	as: ['director', 'player', 'signed-out'],
	dialogs: true,
	ready: '!!document.querySelector(".mg-sport.is-banner")',
	steps: (seed, visitor) => (visitor === 'director' ? director : visitor === 'player' ? player : signedOut)
};
