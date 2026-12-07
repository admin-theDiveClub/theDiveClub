// A test tournament on the local copy of the database, for the page checks
// (docs/systems/tests.md, "A page against the local copy").
//
//   node tools/page-check/seed.mjs            accounts (kept) and a new tournament
//   node tools/page-check/seed.mjs --players 8
//
// Accounts: a director and 16 players (Page Check Director, Player 01 …), each
// signing in with a password, made once through the local auth's own admin API
// so the sign-up trigger gives each a player row, exactly as a real sign-up
// does. Then, signed in as the director, two new tournaments through the
// site's own functions (today's tdc_create_tournament with TDCMatchDef's
// DEFAULT_RULES, players confirmed by tdc_add_entrant), so they are what the
// live pages make:
//   tournament_id       "Page check …": not visible to the public, no date,
//                       no venue, the 16 players confirmed (every empty part)
//   full_tournament_id  "Page check full …": visible to the public, a date and
//                       time a week on, two venues, a referee, recurring, four
//                       players confirmed (every part filled)
// Then a singles league like Summer Singles (docs/design/new-ui.md §5, P3;
// pages/competition-league.mjs), through today's league functions as the
// league pages call them: "Page check singles …", an earlier season finished
// (for History) and the season the check opens:
//   league_id, league_season_id   visible to the public, players put their
//                       name down, Paid also confirms, The Dive Club, dates;
//                       the 16 players in the league, Player 02 to 13 having
//                       said they are playing (Player 01 not yet: the check's
//                       player); three more accounts with a name down
//                       (Player 17 to 19); Player 20 in nothing
//   league_past_season_id   the earlier season, finished
//   mainstream_season_id    "Page check mainstream …", a team league like the
//                       Mainstream league: fours, two reserves, two teams with
//                       captains, three players on no team, one join request
//   knockouts_season_id     "Page check knockouts …", a singles league whose
//                       nights are tournaments (the check chooses the format)
//   socials_season_id       "Page check socials …", a singles league made on
//                       the night
//   team_league_season_id   "Page check teams …", a team league's season with
//                       Player 01 and 02 in it, on no team (Away and Suspend)
//   nights_season_id    "Page check nights …", a second singles league's
//                       season for the nights (P4): Player 01 to 06 in it,
//                       running, The Dive Club, first night today at 19:30
//   owner               an account that owns a venue no check uses and runs
//                       nothing: the one who may make a league (--as owner)
// The director is made an admin of the two venues first, straight in the
// local database (docker exec … psql, as postgres: a venue's staff is set by
// migrations, not by a function). Each step 1 to 13 of
// docs/design/competition-page.md moves this onto the new functions as they
// are built.
//
// Writes private-data/page-check/seed.json (git ignores it): the accounts and
// the tournament's id, read by check.mjs. Local only: localEnv() refuses any
// other database. A db reset empties the accounts; run this again after one.

import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import vm from 'node:vm';
import { ROOT, OUT, SEED_FILE, localEnv } from './lib.mjs';

const PASSWORD = 'page-check-local';   // local accounts only, on a database reset at will
const arg = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i > 0 ? process.argv[i + 1] : fallback; };
const COUNT = Number(arg('players', 16));

const env = localEnv();

async function call(path, { method = 'GET', token, key = env.publishable, body } = {}) {
	const res = await fetch(env.url + path, {
		method,
		headers: { apikey: key, Authorization: 'Bearer ' + (token || key), 'Content-Type': 'application/json' },
		body: body === undefined ? undefined : JSON.stringify(body)
	});
	const text = await res.text();
	const data = text ? JSON.parse(text) : null;
	if (!res.ok) {
		const err = new Error(method + ' ' + path + ' → ' + res.status + ': ' + (data && (data.message || data.msg || data.error_description || data.error) || text));
		err.status = res.status;
		err.data = data;
		throw err;
	}
	return data;
}

// An account, made if missing (the admin API, with the local service key read
// from the CLI); then signed in for its token
async function account(email, display, given, family) {
	try {
		await call('/auth/v1/admin/users', {
			method: 'POST', key: env.service,
			body: { email, password: PASSWORD, email_confirm: true, user_metadata: { display_name: display, given_name: given, family_name: family } }
		});
	} catch (e) {
		if (e.status !== 422) throw e;   // 422: already registered
	}
	const s = await call('/auth/v1/token?grant_type=password', { method: 'POST', body: { email, password: PASSWORD } });
	return { email, password: PASSWORD, display_name: display, user_id: s.user.id, token: s.access_token };
}

// The site's own default rules (defined once, in match-settings.js)
function defaultRules(which = 'DEFAULT_RULES') {
	const code = readFileSync(join(ROOT, 'src', 'scripts', 'match-settings.js'), 'utf8');
	const ctx = vm.createContext({});
	return vm.runInContext(code + ';TDCMatchDef.' + which, ctx);
}

const director = await account('director@page-check.local', 'Page Check Director', 'Page', 'Director');
const players = [];
for (let i = 1; i <= COUNT; i++) {
	const n = String(i).padStart(2, '0');
	players.push(await account('player' + n + '@page-check.local', 'Player ' + n, 'Player', n));
}
// Four more for the league alone (17 to 20), in no tournament, so the
// tournaments stay as they were
const extras = [];
for (let i = COUNT + 1; i <= COUNT + 4; i++) {
	const n = String(i).padStart(2, '0');
	extras.push(await account('player' + n + '@page-check.local', 'Player ' + n, 'Player', n));
}
const rows = await call('/rest/v1/tbl_players?select=id,user_id&user_id=in.(' + [director, ...players, ...extras].map((a) => a.user_id).join(',') + ')', { token: director.token });
const playerOf = new Map(rows.map((r) => [r.user_id, r.id]));
for (const a of [director, ...players, ...extras]) {
	a.player_id = playerOf.get(a.user_id);
	if (!a.player_id) throw new Error('no player row for ' + a.email + ': the sign-up trigger did not run.');
}

const stamp = new Date().toISOString().slice(0, 16).replace('T', ' ');
const tournament = await call('/rest/v1/rpc/tdc_create_tournament', {
	method: 'POST', token: director.token,
	body: { p_name: 'Page check ' + stamp, p_rules: defaultRules() }
});
for (const p of players) {
	await call('/rest/v1/rpc/tdc_add_entrant', {
		method: 'POST', token: director.token,
		body: { p_tournament_id: tournament, p_player_id: p.player_id, p_status: 'confirmed' }
	});
}

// The second: every part of the banner filled, and visible to the public.
// SQL as postgres in the local database's container, for the venue staff only
const sql = (q) => execFileSync('docker', ['exec', '-i', 'supabase_db_theDiveClub', 'psql', '-U', 'postgres', '-tA', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim();
const venues = sql("select id from public.tbl_venues where active and name in ('The Dive Club', 'Basil''s Billiards Pool Lounge') order by name desc").split('\n').filter(Boolean);
if (venues.length !== 2) throw new Error('the local database does not have The Dive Club and Basil\'s as active venues (a migration adds them).');
sql("insert into public.tbl_venue_staff (venue_id, user_id, role) select v, '" + director.user_id + "'::uuid, 'admin' from unnest(array['" + venues.join("','") + "']::uuid[]) v on conflict (venue_id, user_id) do nothing");
const weekOn = new Date();
weekOn.setDate(weekOn.getDate() + 7);
weekOn.setHours(19, 0, 0, 0);
const full = await call('/rest/v1/rpc/tdc_create_tournament', {
	method: 'POST', token: director.token,
	body: { p_name: 'Page check full ' + stamp, p_rules: defaultRules(), p_starts_at: weekOn.toISOString(), p_is_listed: true }
});
await call('/rest/v1/rpc/tdc_set_tournament_venues', { method: 'POST', token: director.token, body: { p_tournament_id: full, p_venue_ids: venues } });
await call('/rest/v1/rpc/tdc_add_competition_role', { method: 'POST', token: director.token, body: { p_tournament_id: full, p_player_id: players[COUNT - 1].player_id, p_role: 'referee' } });
await call('/rest/v1/rpc/tdc_set_tournament_recurring', { method: 'POST', token: director.token, body: { p_tournament_id: full, p_on: true } });
for (const p of players.slice(0, 4)) {
	await call('/rest/v1/rpc/tdc_add_entrant', { method: 'POST', token: director.token, body: { p_tournament_id: full, p_player_id: p.player_id, p_status: 'confirmed' } });
}

// Two matches for the match page's message pill (pages/match-message.mjs):
// Player 01 at home to Player 02, breaks recorded and nobody known to break,
// so the page asks on the pill. One lags every frame ("Who won the lag?"),
// one follows a schedule ("Who breaks this frame?"): under both the answer is
// for the frame only and is kept in the browser, so a check may answer it and
// the match is as it was for the next run.
const askRules = (how) => Object.assign({}, defaultRules(), { track_breaks: true, break_determination: how });
const newMatch = (how) => call('/rest/v1/rpc/tdc_create_match', {
	method: 'POST', token: players[0].token,
	body: { p_opponent_player_id: players[1].player_id, p_rules: askRules(how), p_first_break_side: null, p_venue_id: null, p_i_am: 'home' }
});
const matchLag = await newMatch('lag_each_frame'), matchSchedule = await newMatch('by_schedule');
if (typeof matchLag !== 'string' || typeof matchSchedule !== 'string') throw new Error('tdc_create_match did not give a match id: ' + JSON.stringify([matchLag, matchSchedule]));

// The singles league (the header says what it holds). A league's default
// rules are a team's; a singles league is the same with one a side, a race
const rpc = (fn, body, as = director) => call('/rest/v1/rpc/' + fn, { method: 'POST', token: as.token, body });
const day = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return d.toISOString().slice(0, 10); };
const league = await rpc('tdc_create_league', { p_name: 'Page check singles ' + stamp, p_venue_id: null,
	p_rules: Object.assign({}, defaultRules('LEAGUE_DEFAULT_RULES'), { team_size: 1, win_condition_type: 'race_to', win_condition_target: 5, draws_allowed: false }) });
const pastSeason = await rpc('tdc_create_league_season', { p_league_id: league, p_name: 'Winter', p_season_name: 'Page check winter ' + stamp, p_starts_on: day(-120), p_ends_on: day(-30), p_max_reserves: 0 });
await rpc('tdc_set_league_season_venues', { p_league_season_id: pastSeason, p_venue_ids: [venues[0]] });
await rpc('tdc_set_league_season_status', { p_league_season_id: pastSeason, p_status: 'finished' });
const season = await rpc('tdc_create_league_season', { p_league_id: league, p_name: 'Summer', p_season_name: 'Page check summer ' + stamp, p_starts_on: day(14), p_ends_on: day(98), p_max_reserves: 0 });
if (typeof league !== 'string' || typeof season !== 'string' || typeof pastSeason !== 'string') throw new Error('the league was not made: ' + JSON.stringify([league, pastSeason, season]));
await rpc('tdc_update_league_season', { p_league_season_id: season, p_entry_mode: 'interested', p_paid_confirms: true, p_is_listed: true });
for (const p of players) await rpc('tdc_add_league_entrant', { p_league_season_id: season, p_player_id: p.player_id, p_status: 'active' });
for (const p of players.slice(1, 13)) await rpc('tdc_confirm_league_entry', { p_league_season_id: season }, p);
for (const p of extras.slice(0, 3)) await rpc('tdc_league_show_interest', { p_league_season_id: season }, p);

// A team league, its season with two players in it and on no team yet: the
// person screen's Away and Suspend, which today's database keeps in a team
// league only (teams themselves come with P5)
const teamLeague = await rpc('tdc_create_league', { p_name: 'Page check teams ' + stamp, p_venue_id: null, p_rules: defaultRules('LEAGUE_DEFAULT_RULES') });
const teamSeason = await rpc('tdc_create_league_season', { p_league_id: teamLeague, p_name: 'Summer', p_season_name: 'Page check teams summer ' + stamp, p_starts_on: day(14), p_ends_on: day(98), p_max_reserves: 2 });
if (typeof teamSeason !== 'string') throw new Error('the team league was not made: ' + JSON.stringify([teamLeague, teamSeason]));
for (const p of players.slice(0, 2)) await rpc('tdc_add_league_entrant', { p_league_season_id: teamSeason, p_player_id: p.player_id, p_status: 'active' });

// A second singles league for the nights (pages/competition-nights.mjs, P4):
// six players in it, The Dive Club, running, its first night today (the night
// of the week is today's, at 19:30), visible to the public. The check makes
// its schedule on the page and runs a night; nothing else writes to it
const nightLeague = await rpc('tdc_create_league', { p_name: 'Page check nights ' + stamp, p_venue_id: null,
	p_rules: Object.assign({}, defaultRules('LEAGUE_DEFAULT_RULES'), { team_size: 1, win_condition_type: 'race_to', win_condition_target: 5, draws_allowed: false }) });
const nightSeason = await rpc('tdc_create_league_season', { p_league_id: nightLeague, p_name: 'Nights', p_season_name: 'Page check nights ' + stamp, p_starts_on: day(0), p_ends_on: day(70), p_max_reserves: 0 });
if (typeof nightSeason !== 'string') throw new Error('the nights league was not made: ' + JSON.stringify([nightLeague, nightSeason]));
await rpc('tdc_set_league_season_venues', { p_league_season_id: nightSeason, p_venue_ids: [venues[0]] });
await rpc('tdc_update_league_season', { p_league_season_id: nightSeason, p_is_listed: true });
for (const p of players.slice(0, 6)) await rpc('tdc_add_league_entrant', { p_league_season_id: nightSeason, p_player_id: p.player_id, p_status: 'active' });
await rpc('tdc_set_league_season_schedule', { p_league_season_id: nightSeason, p_schedule: { weekday: (new Date().getDay() + 6) % 7, time: '19:30' } });
await rpc('tdc_set_league_season_status', { p_league_season_id: nightSeason, p_status: 'running' });

// Three leagues for the teams and the other two season formats (P5). Each
// check writes only to its own.
// A team league like the Mainstream league (pages/competition-teams.mjs):
// teams of four with two reserves, twelve players in it, visible to the
// public. Breakers has five (Player 01 its captain, the fifth a reserve) and
// Chalkers four (Player 06 its captain); Players 10 to 12 are on no team, and
// Player 10 has asked to join Breakers
const mainLeague = await rpc('tdc_create_league', { p_name: 'Page check mainstream ' + stamp, p_venue_id: null, p_rules: Object.assign({}, defaultRules('LEAGUE_DEFAULT_RULES'), { team_size: 4 }) });
const mainSeason = await rpc('tdc_create_league_season', { p_league_id: mainLeague, p_name: 'Summer', p_season_name: 'Page check mainstream ' + stamp, p_starts_on: day(7), p_ends_on: day(91), p_max_reserves: 2 });
if (typeof mainSeason !== 'string') throw new Error('the mainstream league was not made: ' + JSON.stringify([mainLeague, mainSeason]));
await rpc('tdc_set_league_season_venues', { p_league_season_id: mainSeason, p_venue_ids: [venues[0]] });
await rpc('tdc_update_league_season', { p_league_season_id: mainSeason, p_is_listed: true });
for (const p of players.slice(0, 12)) await rpc('tdc_add_league_entrant', { p_league_season_id: mainSeason, p_player_id: p.player_id, p_status: 'active' });
const breakers = await rpc('tdc_create_team', { p_league_season_id: mainSeason, p_name: 'Breakers' });
const chalkers = await rpc('tdc_create_team', { p_league_season_id: mainSeason, p_name: 'Chalkers' });
if (typeof breakers !== 'string' || typeof chalkers !== 'string') throw new Error('the teams were not made: ' + JSON.stringify([breakers, chalkers]));
const done = (r, what) => { if (r && typeof r === 'object' && (r.message || r.code)) throw new Error(what + ': ' + JSON.stringify(r)); };
for (const p of players.slice(0, 5)) done(await rpc('tdc_team_claim_player', { p_team_id: breakers, p_player_id: p.player_id }), 'a player was not put on Breakers');
for (const p of players.slice(5, 9)) done(await rpc('tdc_team_claim_player', { p_team_id: chalkers, p_player_id: p.player_id }), 'a player was not put on Chalkers');
done(await rpc('tdc_team_set_captain', { p_team_id: breakers, p_player_id: players[0].player_id, p_is_captain: true }), 'Breakers has no captain');
done(await rpc('tdc_team_set_captain', { p_team_id: chalkers, p_player_id: players[5].player_id, p_is_captain: true }), 'Chalkers has no captain');
done(await rpc('tdc_request_team', { p_team_id: breakers }, players[9]), 'Player 10 could not ask to join Breakers');

// A singles league whose nights are tournaments (pages/competition-night-tournaments.mjs):
// eight players in it, The Dive Club, running, visible to the public
const singles = Object.assign({}, defaultRules('LEAGUE_DEFAULT_RULES'), { team_size: 1, win_condition_type: 'race_to', win_condition_target: 5, draws_allowed: false });
const koLeague = await rpc('tdc_create_league', { p_name: 'Page check knockouts ' + stamp, p_venue_id: null, p_rules: singles });
const koSeason = await rpc('tdc_create_league_season', { p_league_id: koLeague, p_name: 'Knockouts', p_season_name: 'Page check knockouts ' + stamp, p_starts_on: day(0), p_ends_on: day(70), p_max_reserves: 0 });
if (typeof koSeason !== 'string') throw new Error('the knockouts league was not made: ' + JSON.stringify([koLeague, koSeason]));
await rpc('tdc_set_league_season_venues', { p_league_season_id: koSeason, p_venue_ids: [venues[0]] });
await rpc('tdc_update_league_season', { p_league_season_id: koSeason, p_is_listed: true });
for (const p of players.slice(0, 8)) await rpc('tdc_add_league_entrant', { p_league_season_id: koSeason, p_player_id: p.player_id, p_status: 'active' });
await rpc('tdc_set_league_season_status', { p_league_season_id: koSeason, p_status: 'running' });

// A singles league made on the night (pages/competition-on-the-night.mjs):
// eight players in it, The Dive Club, running. The check chooses the format
// on the page
const socialLeague = await rpc('tdc_create_league', { p_name: 'Page check socials ' + stamp, p_venue_id: null, p_rules: singles });
const socialSeason = await rpc('tdc_create_league_season', { p_league_id: socialLeague, p_name: 'Socials', p_season_name: 'Page check socials ' + stamp, p_starts_on: day(0), p_ends_on: day(70), p_max_reserves: 0 });
if (typeof socialSeason !== 'string') throw new Error('the socials league was not made: ' + JSON.stringify([socialLeague, socialSeason]));
await rpc('tdc_set_league_season_venues', { p_league_season_id: socialSeason, p_venue_ids: [venues[0]] });
await rpc('tdc_update_league_season', { p_league_season_id: socialSeason, p_is_listed: true });
for (const p of players.slice(0, 8)) await rpc('tdc_add_league_entrant', { p_league_season_id: socialSeason, p_player_id: p.player_id, p_status: 'active' });
await rpc('tdc_set_league_season_status', { p_league_season_id: socialSeason, p_status: 'running' });

// A venue's owner who runs nothing yet (pages/leagues-forward.mjs, P4): only a
// venue's owner may make a league (TDC.canCreateCompetitions; UV, 27 Nov), and
// the director above is an admin. Owner of a venue no check uses, so nothing
// else on any page changes
const owner = await account('owner@page-check.local', 'Page Check Owner', 'Page', 'Owner');
sql("insert into public.tbl_venue_staff (venue_id, user_id, role) select id, '" + owner.user_id + "'::uuid, 'owner' from public.tbl_venues where name = 'Billiard Café (Rivonia)' on conflict (venue_id, user_id) do nothing");
if (sql("select count(*) from public.tbl_venue_staff where user_id = '" + owner.user_id + "'::uuid and role = 'owner'") !== '1') throw new Error('the owner account was not made an owner: the local database has no Billiard Café (Rivonia).');

const strip = ({ token, ...a }) => a;   // tokens expire; check.mjs signs in itself
mkdirSync(OUT, { recursive: true });
writeFileSync(SEED_FILE, JSON.stringify({ made: new Date().toISOString(), tournament_id: tournament, full_tournament_id: full, match_lag_id: matchLag, match_schedule_id: matchSchedule,
	league_id: league, league_season_id: season, league_past_season_id: pastSeason, team_league_season_id: teamSeason, nights_league_id: nightLeague, nights_season_id: nightSeason,
	mainstream_season_id: mainSeason, breakers_team_id: breakers, chalkers_team_id: chalkers, knockouts_season_id: koSeason, socials_season_id: socialSeason, league_extras: extras.map(strip), director: strip(director), owner: strip(owner), players: players.map(strip) }, null, '\t') + '\n');
console.log('Seeded the local copy: ' + COUNT + ' players confirmed in "Page check ' + stamp + '" (' + tournament + '), and "Page check full ' + stamp + '" (' + full + '); a singles league, "Page check singles ' + stamp + '", its season ' + season + '. Accounts and ids in ' + SEED_FILE);
