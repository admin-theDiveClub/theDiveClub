// The tournament page (/competition/?c=<id>; docs/design/competition-page.md,
// docs/systems/competition.md). UV, 4 Dec: "fully functional tournament page
// ... Every function wired in and working on actual DB. All working with new
// UI"; 5 Dec: "finish the full port please. My new UI but all functionality
// working with the live DB".
//
// The page everyone sees, edited in place (docs/design/in-place-editing.md):
// whoever runs the tournament taps a part and its pop-up card opens; anyone
// else sees the same page and opens only the QR's card and a match's summary.
// Built as designed on /sandbox/manage/create/: this script is that page's
// script (sandbox-create.js) with its dummy tournament replaced by the real
// one. Every part draws `event`, the shape the sandbox's parts were designed
// on, built by load() from the live database's own reads; every change goes
// to the live database's own tdc_ functions, the ones today's tournament
// pages call, and the page then reads the tournament whole again (CLAUDE.md
// §5.6). Who is in each match, who won, which table a match is on: the
// server's, never worked out here (below, "Playing the draw").
//
// The banner, the pop-up card, the tiles and their drawings are the new UI's
// shared parts (parts/common.js, card.js, fields.js, banner.js; their styles
// parts.css). Not linked from anywhere yet (UV, 4 Dec).
(() => {
	'use strict';
	const AREA = 'Competition';
	const statusEl = document.getElementById('mg-status');
	// The draw's own messages (a drop refused, a move made, the draw updated) on
	// a message pill at the foot of the screen, in sight wherever the page is
	// scrolled, with Done (UV, 9 Dec: the status line at the top was out of
	// sight while working on the draw). Written as any status line is
	// (TDC.status), into a hidden line the pill shows; the TV page has neither
	const drawSaid = document.getElementById('mg-draw-line') || statusEl;
	(() => {
		const pill = document.getElementById('mg-draw-said');
		if (!pill || drawSaid === statusEl) return;
		const done = document.createElement('button');
		done.type = 'button';
		done.className = 'btn btn-secondary btn-sm';
		done.textContent = 'Done';
		done.dataset.noDots = '';
		done.addEventListener('click', () => TDC.status(drawSaid, '', ''));
		new MutationObserver(() => {
			const text = drawSaid.textContent.trim(), cut = text.indexOf('\n');   // a first line, then the smaller one
			if (text) pill.hidden = false;
			TDCParts.message(pill, cut < 0 ? text : text.slice(0, cut), { hint: cut < 0 ? '' : text.slice(cut + 1), buttons: text ? [done] : [] });
			pill.classList.toggle('is-error', drawSaid.classList.contains('error'));
		}).observe(drawSaid, { childList: true, characterData: true, subtree: true, attributes: true, attributeFilter: ['class'] });
	})();
	const list = document.getElementById('mg-sports');
	// Hard shadows on the banner's pool table (sport-icons.js, "Shadows"), as the sandbox
	const SHADOWS = true;
	const ring = TDCParts.ring;

	/* ---------- The tournament, from the database ----------
	   ?c= is the tournament (a competition's id; a tournament's is the same).
	   With none, a blank tournament: its Event name card's Save creates it
	   (tdc_create_tournament) and the page moves to it. load() reads it whole,
	   with the reads that suit who is looking (the live reads differ by
	   audience): tdc_competition_view for the banner, the tiles and the
	   settings, for everyone the view lets in; the players from
	   tdc_tournament_entrants for whoever runs it (with Paid, walk-ins and
	   withdrawn), tdc_tournament_follow for anyone else signed in, the poster's
	   snapshot signed out; the draw from tdc_tournament_draw signed in,
	   tdc_public_draw signed out; the rounds' rules, the officials' role ids,
	   buy-ins, connect requests and matches off the draw for whoever runs it.
	   The date and time are Johannesburg's (the live database works the day out
	   there, private.tdc_put_tournament), whatever the browser's own. */
	const ZONE = 'Africa/Johannesburg', ZONE_OFFSET = '+02:00';   // no summer time there
	const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
	const CID = new URLSearchParams(location.search).get('c');
	let VIEW = null;          // tdc_competition_view's answer
	let CUESCORE = null;      // the CueScore event it was imported from (settings.cuescore_id)
	let RUNS = false;         // whoever is looking runs it (or it is a new one being made), with their controls on
	let SANCTIONED = false;   // marked so by The Dive Club's owner (/staff/events/): its trophy on the banner
	let CAN_RUN = false;      // the database's own answer (competition.i_run_it), whatever "See it as a player" says
	// A league season (docs/design/new-ui.md §5; 7 Dec) is the same page: the
	// view's own word for it (series.called). Its reads and writes are the
	// league's own functions (below, "A league season"); every part not named
	// there is the tournament's, as it is
	// A league not made yet (/leagues/new/ forwards to ?new=league; 7 Dec): the
	// blank page in a league's words, its name's first Save making the league
	// and its first season (createLeague)
	const NEW_LEAGUE = !CID && new URLSearchParams(location.search).get('new') === 'league';
	let LEAGUE = NEW_LEAGUE;
	const what = () => (LEAGUE ? 'league' : 'tournament');
	// See it as a player (docs/design/new-ui.md §4, §7 item 5; 7 Dec): for
	// whoever runs it, a switch on the Status card that turns their controls
	// off, so the page is the one a player has, read as a player reads it (no
	// Paid, no withdrawn, no empty part's label), until it is switched back.
	// Kept in this browser, for every tournament. While it is on, a tap on the
	// status badge opens the switch alone, and a pill over the page says so
	// with the way back (Claude's: nothing else would say why the controls
	// have gone). Not on a tournament being made: there is nothing to see yet.
	const AS_PLAYER_STORE = 'tdc.competition.as-player';
	let asPlayer = false;
	try { asPlayer = localStorage.getItem(AS_PLAYER_STORE) === '1'; }
	catch (e) { TDC.error(AREA, 'whether to see it as a player, kept in this browser, could not be read, so the controls are on.', e, statusEl); }
	let SIGNED_IN = false;
	let RULES3 = null;        // the tournament's rules as tdc_update_tournament takes them (tbl_tournaments.rules)
	let FIX = new Map();      // a drawn match's key (SRC) -> its fixture, tdc_tournament_draw's row
	let ROLE_ID = new Map();  // player id + ':' + role -> the official's role id, for taking them off
	let LOOSE = [];           // matches taken off the draw (tdc_tournament_loose_matches)
	let AMERICANO = null;     // an Americano's rounds and table (tdc_americano), signed in; null otherwise
	let PLAYED_FOR = null;    // a tournament of teams' players, each with their counts (tdc_tournament_players), by player id; signed in; null otherwise
	let HISTORY = [];         // the series' other tournaments (tdc_tournament_history)
	let PAYMENTS = null;      // how it is paid, for whoever runs it (tdc_competition_payments; Payments Stage 2)
	let MY_PAY = null;        // the signed-in player's entry and buy-ins to pay (tdc_my_entry_payment), or null
	let COLUMNS = null;       // the standings' columns, tbl_league_standing_columns; null: the defaults
	let ROUND_FULL = new Map();   // a round's own rules whole (tdc_round_rules), by bracket and round
	const DR = TDCMatchDef.DEFAULT_RULES;   // a race (race to 5)
	// The rules the cards' trees keep under their own names (TDCMatchDef's keys):
	// draws and the shot clock (5 Dec); since 7 Dec who breaks next and B&F
	// needs the breaker (the Discipline card), when time runs out (Win
	// condition) and the approval tree's four (Co-ordinators), the settings
	// that had no home (docs/design/new-ui.md §3.8, §4)
	// A sport's own rules (TDCMatchDef.SPORTS: padel's sets and points): on a
	// ruleset only where its sport has them, so kept apart from SAME_RULES
	// (rulesWith, setRules)
	const SET_START = TDCMatchDef.SPORTS.padel.rules;
	const ownOf = (r) => TDCMatchDef.sportOf(r).own || [];
	const OWN_KEYS = [...new Set(Object.values(TDCMatchDef.SPORTS).flatMap((s) => s.own || []))];
	const setRules = (want) => Object.fromEntries(ownOf(want).map((k) => [k, want[k]]));
	const SAME_RULES = ['draws_allowed', 'tiebreak_method', 'shot_clock_enabled', 'shot_clock_seconds', 'shot_clock_first_shot_seconds', 'extensions_per_player', 'extension_seconds',
		'break_determination', 'break_finish_requires_breaker', 'on_time_expiry', 'referee_required', 'score_entry_mode', 'approval_mode', 'dispute_window_hours'];
	const FRESH = { picture: null, picture_path: null, name: '', season: '', recurring: false, date: '', time: '', sport: DR.sport, discipline: DR.discipline,
		win_type: DR.win_condition_type, target: DR.win_condition_target, minutes: 45, team_size: 1,
		set_games: SET_START.set_games, deciding_set: SET_START.deciding_set, deuce_rule: SET_START.deuce_rule,   // padel's, read only where the sport has them
		track_breaks: !!DR.track_breaks, break_finish: !!DR.break_finish_enabled, reverse_bf: !!DR.reverse_break_finish_enabled, golden_break: !!DR.golden_break_enabled,
		draws_allowed: DR.draws_allowed, tiebreak_method: DR.tiebreak_method, shot_clock_enabled: DR.shot_clock_enabled, shot_clock_seconds: DR.shot_clock_seconds,
		shot_clock_first_shot_seconds: DR.shot_clock_first_shot_seconds, extensions_per_player: DR.extensions_per_player, extension_seconds: DR.extension_seconds,
		break_determination: DR.break_determination, break_finish_requires_breaker: DR.break_finish_requires_breaker, on_time_expiry: DR.on_time_expiry,
		referee_required: DR.referee_required, score_entry_mode: DR.score_entry_mode, approval_mode: DR.approval_mode, dispute_window_hours: DR.dispute_window_hours,
		format: 'single_elimination', venues: [], officials: [], entries: [], tables: [],
		max_entries: null, entry_fee: 0, entry_fee_in: 'cash', entry_fee_cash: 0, entry_fee_currency: 'ZAR', credit_price: null, prize: null, fee_count: null, entry_mode: 'td_only', listed: true, paid_confirms: true, progression: 'automatic', auto_start: true, play: 'singles', max_reserves: 0,
		status: 'auto', status_now: 'open', short_code: null, draw: null, results: {}, round_rules: {}, match_rules: {}, confirmed_count: 0, interested_count: 0 };
	const event = JSON.parse(JSON.stringify(FRESH));
	const copyOf = (o) => JSON.parse(JSON.stringify(o));
	const pad2 = (n) => String(n).padStart(2, '0');
	// A moment as Johannesburg's day and time ('YYYY-MM-DD', 'HH:MM'), and back
	function zoned(iso) {
		const parts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(iso));
		const g = (t) => (parts.find((p) => p.type === t) || {}).value;
		return { date: g('year') + '-' + g('month') + '-' + g('day'), time: g('hour') + ':' + g('minute') };
	}
	// A day with no time is kept at midnight, as the live database keeps one
	// moment (Claude's, Q6), and shown with no time
	const instant = (date, time) => date + 'T' + (time || '00:00') + ':00' + ZONE_OFFSET;
	// A database answer, or its error thrown with what was being read
	function must(r, what) {
		if (r && r.error) { r.error.message = what + ': ' + r.error.message; throw r.error; }
		return r ? r.data : null;
	}
	const rpc = (fn, args) => supabaseClient.rpc(fn, args);
	// The entry fee (entry_fee the credits, 0 in cash), the prize money as set and how many have paid,
	// never who, as a tournament's view gives them (docs/systems/payments.md, "The entry fee and the prize money")
	const moneyOf = (s, c) => ({ entry_fee: s.entry_fee_credits || 0, entry_fee_in: s.entry_fee_in || 'cash', entry_fee_cash: s.entry_fee_cash || 0,
		entry_fee_currency: s.entry_fee_currency || 'ZAR', credit_price: s.credit_price || null, prize: s.prize || null, fee_count: c.fee_count || null });
	const ENTRY_MODE_DB = { director_only: 'td_only', interested: 'interested', self_confirm: 'self_confirm' };
	// The full names of those whose read did not bring them (TDCParts.readNames), for
	// the line under a name; the page is drawn without them if they cannot be read
	const readFullNames = (people) => TDCParts.readNames(people.filter((p) => !p.surname).map((p) => p.person_id || p.player_id))
		.catch((e) => TDC.error(AREA, 'the players’ full names could not be read, so only their display names show.', e, statusEl));
	// The tournament read whole into event; false when there is none for this visitor
	async function load() {
		if (!CID) { RUNS = SIGNED_IN; if (NEW_LEAGUE) freshLeague(); return true; }
		const v = must(await rpc('tdc_competition_view', { p_competition_id: CID }), 'the tournament');
		if (!v) return false;
		VIEW = v;
		LEAGUE = !!(v.series && v.series.called === 'league');
		if (LEAGUE) return loadLeague(v);
		const c = v.competition, s = c.settings || {}, st = (v.stages || [])[0] || {}, r = c.rules || {}, fo = st.format_options || {};
		CAN_RUN = !!c.i_run_it;
		SANCTIONED = s.sanctioned === true;
		CUESCORE = s.cuescore_id || null;
		RUNS = CAN_RUN && !asPlayer;
		const id = { p_tournament_id: CID };
		const [people, fixtures, rounds, roles, buyIns, asks, loose, history, cols, rules3, placeRules, pays, myPay, sidesIn, am, players] = await Promise.all([
			RUNS ? rpc('tdc_tournament_entrants', id) : SIGNED_IN ? rpc('tdc_tournament_follow', id) : rpc('tdc_tournament_poster', id),
			SIGNED_IN ? rpc('tdc_tournament_draw', id) : rpc('tdc_public_draw', id),
			SIGNED_IN ? rpc('tdc_round_rules', id) : null,
			RUNS ? rpc('tdc_competition_officials', id) : null,
			RUNS ? rpc('tdc_tournament_buy_ins', id) : null,
			RUNS ? rpc('tdc_tournament_connect_requests', id) : null,
			RUNS ? rpc('tdc_tournament_loose_matches', id) : null,
			SIGNED_IN && v.series && v.series.recurring ? rpc('tdc_tournament_history', id) : null,
			SIGNED_IN ? supabaseClient.from('tbl_league_standing_columns').select('id, name, equation, decimals, rank_priority, higher_first, position')
				.eq('tournament_id', CID).eq('scope', 'entrant').order('position') : null,
			SIGNED_IN ? supabaseClient.from('tbl_tournaments').select('rules').eq('id', CID).maybeSingle() : null,   // anyone signed in, for the Rules screen (as the old Rules tab read them)
			SIGNED_IN ? rpc('tdc_fixture_rules', id) : null,
			RUNS ? rpc('tdc_competition_payments', { p_competition_id: CID }) : null,
			SIGNED_IN ? rpc('tdc_my_entry_payment', { p_competition_id: CID }) : null,
			SIGNED_IN && s.side_size > 1 ? rpc('tdc_tournament_sides', id) : null,
			SIGNED_IN && st.format === 'americano' ? rpc('tdc_americano', { p_competition_id: CID }) : null,
			SIGNED_IN && s.side_size > 1 ? rpc('tdc_tournament_players', id) : null
		]);
		// Each player of its teams as a side of their own (entryByKey), for the Individual table and its focus
		PLAYED_FOR = players ? new Map((must(players, 'each player’s counts') || []).map((p) => [p.player_id, { key: p.player_id, kind: 'player', player_id: p.player_id, person_id: p.player_id,
			walk_in: false, display_name: p.display_name || 'Player', full_name: p.full_name || null, surname: p.surname || null, avatar_path: p.avatar_path || null, rating: null,
			status: 'side', entrant_id: p.entrant_id, stats: p.stats || {} }])) : null;
		PAYMENTS = pays ? must(pays, 'how it is paid') : null;
		MY_PAY = myPay ? must(myPay, 'your payment') : null;
		const siteE = new Set(PAYMENTS ? PAYMENTS.paid_on_site || [] : []), siteB = new Set(PAYMENTS ? PAYMENTS.buy_ins_paid_on_site || [] : []);
		// What each paid on the site, and whether the rest of a raised fee is marked paid by hand (PM9)
		const sitePaid = (list) => new Map(((PAYMENTS && PAYMENTS.site_paid && PAYMENTS.site_paid[list]) || []).map((x) => [x.id, x]));
		const paidE = sitePaid('entries'), paidB = sitePaid('buy_ins');
		const when = st.starts_at ? zoned(st.starts_at) : null;
		const opts = {
			grand_final_reset: fo.grand_final_reset === true, meetings: Number(fo.meetings) || 1, groups: fo.groups ?? null,
			through: fo.through ?? 2, knockout_top: fo.knockout_top ?? null, swiss_rounds: fo.swiss_rounds ?? null,
			knockout_format: fo.knockout_format || 'single_elimination', de_finish: fo.de_finish === 'plate' ? 'plate' : 'grand_final',
			mexicano: fo.mexicano === true,
			group_names: fo.group_names && typeof fo.group_names === 'object' ? fo.group_names : null
		};
		RULES3 = rules3 ? (must(rules3, 'its rules') || {}).rules || null : null;
		const fresh = Object.assign(copyOf(FRESH), opts, {
			picture: c.picture_path ? TDC.pictureUrl('tournament-pictures', c.picture_path) : null, picture_path: c.picture_path || null,
			name: c.name || '',
			// The series' name where it has one of its own: it follows its first
			// tournament's until then, which is no season name. Recurring or not
			// (8 Dec: shown only while Recurring was on, so a season named on a
			// tournament that is not recurring was kept and never drawn)
			season: v.series && v.series.name && v.series.name !== c.name ? v.series.name : '',
			recurring: !!(v.series && v.series.recurring),
			date: when ? when.date : c.starts_on || '', time: when && when.time !== '00:00' ? when.time : '',
			sport: r.sport || DR.sport, discipline: r.discipline || DR.discipline, win_type: r.win_condition_type || DR.win_condition_type,
			track_breaks: !!r.track_breaks, break_finish: !!r.break_finish_enabled, reverse_bf: !!r.reverse_break_finish_enabled, golden_break: !!r.golden_break_enabled,
			...Object.fromEntries(SAME_RULES.map((k) => [k, r[k] !== undefined ? r[k] : DR[k]])),
			set_games: r.set_games ?? SET_START.set_games, deciding_set: r.deciding_set || SET_START.deciding_set, deuce_rule: r.deuce_rule || SET_START.deuce_rule,
			target: Number.isInteger(r.win_condition_target) ? r.win_condition_target : DR.win_condition_target,
			minutes: r.max_match_minutes > 0 ? r.max_match_minutes : 45,
			team_size: s.side_size || 1, play: s.play === 'together' ? (s.scotch ? 'scotch_doubles' : 'doubles') : 'singles', max_reserves: s.max_reserves || 0,
			format: st.format || 'single_elimination', progression: st.progression || 'automatic', third_place: st.third_place === true,
			auto_start: st.auto_start !== false,
			venues: (c.venues || []).map((x) => ({ id: x.id, name: x.name })),
			tables: (st.tables || []).map((t) => t.number).filter((n) => Number.isInteger(n)).sort((x, y) => x - y),   // the view's { number, name, table_id }
			officials: (v.officials || []).map((o) => Object.assign({}, o)),
			max_entries: s.max_entries ?? null, ...moneyOf(s, c), entry_mode: ENTRY_MODE_DB[s.entry_mode] || 'td_only',
			listed: !!s.is_listed, paid_confirms: !!s.paid_confirms,
			status: c.status_manual ? c.status : 'auto', status_now: c.status, would_be: c.would_be_status,
			short_code: c.short_code || null,
			// The places taken, for the meter: the view's own counts, which everyone
			// it lets in is given (a visitor's players' read may hold no names)
			confirmed_count: Number(c.confirmed_count) || 0,
			interested_count: Math.max(0, (Number(c.entries_count) || 0) - (Number(c.confirmed_count) || 0))
		});
		ROLE_ID = new Map((roles ? must(roles, 'who runs it') || [] : []).map((o) => [o.player_id + ':' + o.role, o.role_id]));
		LOOSE = loose ? must(loose, 'the matches off the draw') || [] : [];
		AMERICANO = am ? must(am, 'its rounds') : null;
		HISTORY = history ? (must(history, 'the earlier tournaments') || []).filter((h) => h.tournament_id !== CID) : [];
		const colRows = cols ? must(cols, 'the standings’ columns') || [] : [];
		COLUMNS = colRows.length ? colRows : null;
		// The players. Each entry's key is its entrant's id (the writes take it)
		const fullName = (p) => [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || null;
		let entries = [];
		const got = must(people, 'its players');
		// The pairs and teams entered, by their entry, each with its players in
		// order (tdc_tournament_sides, 13 Dec): an entry on it is a team's row
		const sideOfEntry = new Map((sidesIn ? must(sidesIn, 'its ' + (s.side_size === 2 ? 'pairs' : 'teams')) || [] : []).map((x) => [x.entrant_id, x]));
		const asSide = (e, entryId) => {
			const x = sideOfEntry.get(entryId);
			if (!x) return e;
			return Object.assign(e, { key: entryId, kind: 'team', team_id: x.entity_id, player_id: null, person_id: null, walk_in: false, name: x.name || '', display_name: x.display_name,
				full_name: null, rating: null, picture_path: x.picture_path || null, picture: x.picture_path ? TDC.pictureUrl('team-pictures', x.picture_path) : null,
				members: (x.members || []).map((m) => ({ key: m.player_id, kind: 'player', player_id: m.has_account ? m.player_id : null, person_id: m.player_id, walk_in: !m.has_account,
					display_name: m.display_name || 'Player', full_name: m.full_name || null, avatar_path: m.avatar_path || null, rating: null, captain: !!m.captain })) });
		};
		if (RUNS) {
			enteredRead(got || []);
			const bought = new Map();
			for (const b of (buyIns ? must(buyIns, 'the buy-ins') || [] : [])) {
				if (!bought.has(b.entrant_id)) bought.set(b.entrant_id, []);
				bought.get(b.entrant_id).push({ id: b.buy_in_id, number: b.number, paid: !!b.paid_at, site: siteB.has(b.buy_in_id),
					sitePaid: paidB.has(b.buy_in_id) ? paidB.get(b.buy_in_id).paid : 0, restPaid: !!(paidB.get(b.buy_in_id) || {}).rest_paid });
			}
			const asked = new Map((asks ? must(asks, 'the connect requests') || [] : []).map((a) => [a.walk_in_player_id, a]));
			entries = (got || []).map((e) => asSide({ key: e.entrant_id, kind: 'player', player_id: e.has_account ? e.player_id : null, person_id: e.player_id,
				walk_in: !e.has_account, display_name: e.display_name || 'Player', full_name: fullName(e), surname: e.last_name, avatar_path: e.avatar_path || null,
				rating: e.has_account && rating.has(e.player_id) ? rating.get(e.player_id) : null, status: e.status, paid: !!e.paid, seed: e.seed,
				entered_at: e.entered_at,
				site: siteE.has(e.entrant_id),   // paid on the site: locked (only Refund to credits undoes it)
				sitePaid: paidE.has(e.entrant_id) ? paidE.get(e.entrant_id).paid : 0, restPaid: !!(paidE.get(e.entrant_id) || {}).rest_paid,   // PM9
				buy_ins: (bought.get(e.entrant_id) || []).sort((a, b) => a.number - b.number),
				asked: asked.has(e.player_id) ? { id: asked.get(e.player_id).id, display_name: asked.get(e.player_id).account_name, avatar_path: asked.get(e.player_id).account_avatar || null } : null }, e.entrant_id));
		} else {
			// Signed in: the follow read's entrants; signed out: the poster's
			// snapshot, its players as four lists side by side (ids, names,
			// pictures, statuses; there when the poster shows its entrants)
			const snap = SIGNED_IN ? null : ((got || [])[0] || {}).snapshot || {};
			const list = SIGNED_IN ? ((got || {}).entrants || [])
				: (Array.isArray(snap.entrant_ids) ? snap.entrant_ids : []).map((pid, i) => ({ player_id: pid, display_name: (snap.entrant_names || [])[i],
					avatar_path: (snap.entrant_avatars || [])[i], status: (snap.entrant_statuses || [])[i] }));
			entries = list.map((e) => asSide({ key: 'p:' + (e.player_id || e.display_name), kind: 'player', player_id: e.player_id || null, person_id: e.player_id || null,
				walk_in: false, display_name: e.display_name || e.name || 'Player', full_name: null, avatar_path: e.avatar_path || null,
				rating: e.player_id && rating.has(e.player_id) ? rating.get(e.player_id) : null, status: e.status || 'confirmed', paid: false }, e.entrant_id));
		}
		// The draw. The fixtures' entrants are the entries; anybody the players'
		// read did not give (a visitor's reads give no entrant ids) is put in by
		// the draw's own names
		const rows = must(fixtures, 'its draw') || [];
		const keyOfEntrant = new Map();
		if (RUNS) for (const e of entries) keyOfEntrant.set(e.key, e.key);
		else for (const f of rows) for (const side of ['home', 'away']) {
			const eid = f[side + '_entrant_id'];
			if (!eid || keyOfEntrant.has(eid)) continue;
			// A pair or team by its entry, or signed out by its name: its id is no player's
			const own = s.side_size > 1, pid = own ? null : f[side + '_player_id'];
			const known = entries.find((e) => (own ? e.key === eid || (!SIGNED_IN && e.display_name === f[side + '_name']) : pid && e.player_id === pid));
			if (known) { keyOfEntrant.set(eid, known.key); continue; }
			const added = { key: eid, kind: 'player', player_id: pid || null, person_id: pid || null, walk_in: false, display_name: f[side + '_name'] || 'Player',
				full_name: f[side + '_full_name'] || null, avatar_path: f[side + '_avatar'] || null, rating: null, status: 'confirmed', paid: false };
			entries.push(added);
			keyOfEntrant.set(eid, eid);
		}
		await readFullNames([...entries, ...entries.flatMap((e) => e.members || []), ...fresh.officials]);
		fresh.entries = entries;
		fresh.round_rules = {};
		ROUND_FULL = new Map();
		for (const x of (rounds ? must(rounds, 'the rounds’ rules') || [] : [])) {
			if (!x.rules || !x.rules.win_condition_type) continue;
			ROUND_FULL.set(x.bracket + ':' + x.round, x.rules);
			fresh.round_rules[x.bracket + ':' + x.round] = { win_type: x.rules.win_condition_type, target: x.rules.win_condition_target ?? fresh.target,
				minutes: x.rules.max_match_minutes > 0 ? x.rules.max_match_minutes : fresh.minutes };
		}
		Object.keys(event).forEach((k) => delete event[k]);
		Object.assign(event, fresh);
		layFixtures(rows, keyOfEntrant);
		// A match's own win condition: its rules where they differ from its
		// round's; a match not made yet, its place's own (tdc_fixture_rules)
		event.match_rules = {};
		const ruleOf = (r) => ({ win_type: r.win_condition_type, target: r.win_condition_target ?? 0, minutes: r.max_match_minutes > 0 ? r.max_match_minutes : event.minutes });
		for (const x of (placeRules ? must(placeRules, 'the matches’ own win conditions') || [] : [])) {
			const mk = MK_OF_ID.get(x.fixture_id);
			if (mk && x.rules && x.rules.win_condition_type && okRule(ruleOf(x.rules))) event.match_rules[mk] = ruleOf(x.rules);
		}
		const ids = [...FIX.values()].map((x) => x.match_id).filter(Boolean);
		if (SIGNED_IN && ids.length) {
			const byId = new Map((must(await supabaseClient.from('tbl_matches').select('id, rules').in('id', ids), 'the matches’ rules') || []).map((x) => [x.id, x.rules || {}]));
			for (const [mk, x] of FIX) {
				const mr = x.match_id && byId.get(x.match_id);
				if (!mr || !mr.win_condition_type) continue;
				const own = { win_type: mr.win_condition_type, target: mr.win_condition_target ?? 0, minutes: mr.max_match_minutes > 0 ? mr.max_match_minutes : event.minutes };
				if (okRule(own) && !sameRule(own, roundRule(mk.split('-')[0]))) event.match_rules[mk] = own;
			}
		}
		return true;
	}
	// The fixtures onto the page's draw: each its match's key, as the parts key
	// them (SRC: a knockout's winners' rounds k and their rounds to the final,
	// k1 the final; the losers' side l and its round; third place tp; the
	// grand final gf and its reset gr; a table format's rounds r, or g with
	// groups; a dash, then its place from the top, 0 first), the first round's
	// places as the draw's (event.draw.places), each match's result as the parts
	// read one (event.results), its table and its round's own rule
	const RULE_KEY = new Map();   // a round's key (rk) -> the database's bracket and round, for its rules
	const MK_OF_ID = new Map();   // a fixture's id -> its match's key
	function layFixtures(rows, keyOfEntrant) {
		FIX = new Map();
		RULE_KEY.clear();
		MK_OF_ID.clear();
		TABLE_SET = {};
		TABLE_AUTO = {};
		const ent = (id) => (id ? keyOfEntrant.get(id) || null : null);
		const main = rows.filter((f) => f.bracket === 'main');
		const firsts = main.filter((f) => f.round === 1).sort((a, b) => a.position - b.position);
		const double = rows.some((f) => f.bracket === 'losers');
		const groupRows = rows.filter((f) => f.bracket === 'group');
		// A knockout's winners' rounds: as many as halve its first round to one
		const R = firsts.length ? Math.round(Math.log2(firsts.length * 2)) : 0;
		const prefix = event.format === 'groups_knockout' ? 'g' : 'r';
		const mkOf = (f) => {
			const i = f.position - 1;
			if (f.bracket === 'third_place') return { rk: 'tp', mk: 'tp-' + i };
			if (f.bracket === 'losers') return { rk: 'l' + f.round, mk: 'l' + f.round + '-' + i };
			if (f.bracket === 'group') return { rk: prefix + f.round, mk: prefix + f.round + '-' + i };
			if (f.bracket === 'plate') return { rk: 'p' + f.round, mk: 'p' + f.round + '-' + i };   // its keys its rounds (plateOf)
			if (f.bracket !== 'main') return null;
			if (f.round <= R) return { rk: 'k' + (R - f.round + 1), mk: 'k' + (R - f.round + 1) + '-' + i };
			if (double && f.round === R + 1) return { rk: 'gf', mk: 'gf-' + i };
			if (double && f.round === R + 2) return { rk: 'gr', mk: 'gr-' + i };
			return null;
		};
		const results = {}, unplaced = [];
		for (const f of rows) {
			const at = mkOf(f);
			if (!at) { unplaced.push(f); continue; }
			f.key_home = ent(f.home_entrant_id);
			f.key_away = ent(f.away_entrant_id);
			f.key_winner = ent(f.winner_entrant_id);
			f.key_advanced = ent(f.advanced_entrant_id);
			FIX.set(at.mk, f);
			MK_OF_ID.set(f.fixture_id, at.mk);
			if (f.table_manual) TABLE_SET[at.mk] = f.table_no == null ? 'none' : f.table_no;
			else if (f.table_no != null) TABLE_AUTO[at.mk] = f.table_no;
			RULE_KEY.set(at.rk, { bracket: f.bracket, round: f.round });
			const sides = [f.key_home, f.key_away];
			const award = f.advanced_entrant_id && f.advance_reason && f.advance_reason !== 'bye' && f.advance_reason !== 'not_needed';
			if (award) results[at.mk] = { sides, started: false, home: 0, away: 0, lag: null, published: true,
				award: f.advanced_entrant_id === f.home_entrant_id ? 'home' : 'away', reason: f.advance_reason };
			else if (f.match_id) results[at.mk] = { sides, started: true, home: f.home_frames || 0, away: f.away_frames || 0,
				lag: f.first_break_side || null, published: !!f.published, award: null, status: f.match_status, match_id: f.match_id,
				overridden: !!f.overridden, card_state: f.card_state, needs_approval: !!f.needs_approval, objection: !!f.objection,
				winner: ent(f.winner_entrant_id) };
		}
		// A shape the page cannot lay out (a round put in on the old draw page):
		// said, never drawn wrongly (CLAUDE.md §1)
		if (unplaced.length) TDC.error(AREA, 'this draw has ' + unplaced.length + (unplaced.length === 1 ? ' match' : ' matches') +
			' in a round the page cannot lay out yet (a round put in on the old draw page), so ' + (unplaced.length === 1 ? 'it is' : 'they are') + ' not shown.', null, statusEl);
		event.results = results;
		// A table format's places are its tables' order (its knockout, once made,
		// its own places: draw.knockout, as the parts keep a knockout made from
		// the tables); a knockout's, its first round's
		const firstPlaces = firsts.flatMap((f) => [ent(f.home_entrant_id), ent(f.away_entrant_id)]);
		const table = event.format === 'round_robin' || event.format === 'groups_knockout';
		// One the tables fill (tdc_fill_from_tables) is laid from its sources, each
		// place saying where its player comes from; one made by hand, from its places
		const fromTables = firsts.some((f) => f.home_source === 'group_position' || f.away_source === 'group_position');
		if (table && groupRows.length) event.draw = { places: groupOrder(groupRows, ent), knockout: firsts.length && !fromTables ? firstPlaces : null };
		else if (!table && firsts.length) event.draw = { places: firstPlaces };
		else event.draw = null;
		// The matches put in by hand beyond a round's own (tdc_add_fixture)
		const added = {};
		for (const [mk, f] of FIX) {
			const [rk, i] = mk.split('-');
			if (!/^k\d+$/.test(rk)) continue;
			const own = rk === 'k' + R ? firsts.length : 2 ** (Number(rk.slice(1)) - 1);
			if (Number(i) >= own) (added[rk] = added[rk] || []).push(Number(i));
		}
		if (event.draw) event.draw.added = added;
	}
	// A table format's order, laid so the parts' groups (poolPlaces, snake by
	// the order) hold who the database put in each group (its fixtures' pool)
	function groupOrder(rows, ent) {
		const pools = new Map();
		for (const f of rows) {
			const p = f.pool ?? 0;
			if (!pools.has(p)) pools.set(p, []);
			pools.get(p).push(f);
		}
		const lists = [...pools.keys()].sort((a, b) => a - b).map((p) => poolOrder(pools.get(p), ent));
		const n = lists.reduce((t, l) => t + l.length, 0);
		const spots = poolPlaces(n, Object.assign({}, formatOptions(), { groups: lists.length }));
		const order = new Array(n).fill(null);
		spots.forEach((pl, g) => pl.forEach((place, j) => { order[place] = (lists[g] || [])[j] || null; }));
		return order;
	}
	// A group's players in their places, read back from the circle that drew them
	// (private.tdc_round_robin_fixtures, as circleRounds): its first round pairs place i
	// with place m + 1 - i, an odd group's extra place (nobody) last, so its first place
	// rests. Read in the order they first played instead, the table's squares opened
	// other pairs' matches (UV, 19 Dec). Anybody the first round does not place (a
	// fixture changed by hand) follows, in the order they first played
	function poolOrder(rows, ent) {
		const met = [];
		for (const f of rows.slice().sort((a, b) => a.round - b.round || a.position - b.position)) {
			for (const id of [f.home_entrant_id, f.away_entrant_id]) {
				const k = ent(id);
				if (k && !met.includes(k)) met.push(k);
			}
		}
		const first = Math.min(...rows.map((f) => f.round));
		const odd = met.length % 2 === 1, m = met.length + (odd ? 1 : 0), list = new Array(m).fill(null);
		rows.filter((f) => f.round === first).sort((a, b) => a.position - b.position).forEach((f, j) => {
			const i = odd ? j + 1 : j;
			if (i < m / 2) { list[i] = ent(f.home_entrant_id); list[m - 1 - i] = ent(f.away_entrant_id); }
		});
		if (odd) list[0] = met.find((k) => !list.includes(k)) || null;
		const placed = list.slice(0, met.length).filter((k, n, all) => k && all.indexOf(k) === n);
		if (placed.length === met.length) return list.slice(0, met.length);
		return [...placed, ...met.filter((k) => !placed.includes(k))];
	}
	// The event's picture in its shield (parts/common.js); the banner's is drawn
	// with its words (TDCBanner.draw, from drawDetails)
	const picBox = TDCParts.picBox;
	const drawPic = () => drawDetails();
	// Officials as Who runs it ranks them; a role's words, Director for the
	// director (parts/common.js)
	const byRank = TDCParts.byRank, ROLE_NAME = TDCParts.ROLE_NAME, roleName = TDCParts.roleName;
	// What each role may do, for the Co-ordinators card (whoCard): a row a power,
	// a column a role; 2 always, 1 when Scores entered by lets them, 0 never.
	const ROLE_POWERS = [
		['Settings, entrants, draw and tables', 2, 0, 0],
		['Co-ordinators', 2, 0, 0],
		['Publish or set a result', 2, 0, 0],
		['Enter and correct scores', 2, 1, 1]
	];
	const DOT = ['<span class="visually-hidden">No</span>',
		'<span class="mg-dot is-some" role="img" aria-label="When Scores entered by lets them"></span>',
		'<span class="mg-dot" role="img" aria-label="Yes"></span>'];
	const ROLE_TABLE = '<table class="mg-roles"><thead><tr><td></td><th scope="col">Director</th><th scope="col">Referee</th><th scope="col">Scorer</th></tr></thead><tbody>' +
		ROLE_POWERS.map(([what, ...can]) => '<tr><th scope="row">' + what + '</th>' + can.map((c) => '<td>' + DOT[c] + '</td>').join('') + '</tr>').join('') +
		'</tbody></table><p class="hint mg-roles-key"><span class="mg-dot is-some" aria-hidden="true"></span> when Scores entered by lets them. Nobody changes a frame someone senior entered.</p>';
	// What each status lets happen, for the Status card (UV, 10 Dec: "Create a
	// table in the status pop-up to explain to user (like the roles/permissions
	// table)"): a row a thing, a column a status, a dot where it may. True to
	// the database: the format is fixed once the draw is filled, the draw once
	// the first round is started (private.tdc_draw_must_be_open), players score
	// only while Running (private.tdc_tournament_lets_score), players put
	// themselves down only while Open (tdc_enter_tournament), and Start is
	// offered from Ready on (runCard). The status in force is its column's
	// heading in green (Claude's). It is also how a status is chosen (UV, 10
	// Dec: "The table should be used to select a status rather than buttons
	// and the table"): a tap on a column's heading or any of its cells
	// (data-col), the chosen column a green line round it (statusCard).
	const STATUS_COLS = [['draft', 'Not open'], ['open', 'Open'], ['ready', 'Ready'], ['in_progress', 'Running'], ['complete', 'Finished']];
	const STATUS_POWERS = [
		['Players put themselves down', 0, 1, 0, 0, 0],
		['The draw takes in confirmed players', 1, 1, 1, 0, 0],
		['Format can change <sup>1</sup>', 1, 1, 0, 0, 0],
		['Shuffle, and move players in the draw <sup>2</sup>', 1, 1, 1, 0, 0],
		['You start matches', 0, 0, 1, 1, 0],
		['You enter and correct scores', 0, 0, 1, 1, 0],
		['Players, referees and scorers enter scores', 0, 0, 0, 1, 0]
	];
	const statusTable = (now) => '<table class="mg-roles mg-picker mg-status-table"><thead><tr><td></td>' +
		STATUS_COLS.map(([k, w]) => '<th scope="col" data-col="' + k + '" role="button" tabindex="0" aria-pressed="false"' + (k === now ? ' class="is-now"' : '') + '>' + w + '</th>').join('') + '</tr></thead><tbody>' +
		STATUS_POWERS.map(([what, ...can]) => '<tr><th scope="row">' + what + '</th>' + can.map((c, i) => '<td data-col="' + STATUS_COLS[i][0] + '">' + DOT[c ? 2 : 0] + '</td>').join('') + '</tr>').join('') +
		'</tbody></table>';
	const STATUS_NOTES = '<p class="hint mg-roles-key"><sup>1</sup> Until the draw is filled. <sup>2</sup> Until the first round is started; after that only Clear to start, on Run the draw, puts the draw back as it was.</p>' +
		'<p class="hint mg-roles-key">Automatic moves it on by itself: Ready to start once the draw is filled, Running once a round is started, Finished once the final is published. A status you tap stays until Automatic is on again.</p>';
	const face = TDCParts.face, under = TDCParts.under;   // a person's picture, else their initials, and the line under their name (parts/common.js)
	// The banner's labels, shown while a part is empty, and the titles of the parts'
	// cards (UV, 4 Dec: "The text we put on the labels on the sandbox page should
	// also be the pop-up card headings"; then: "Series" -> Season Name, "Venue" ->
	// Venues, "Directors"(pop-up) -> "Co-ordinators"). The picture and the QR have
	// no label, so their cards keep their own titles; the officials' card is
	// Co-ordinators, the banner's placeholder person still Name over Director.
	const LABEL = Object.assign({}, TDCBanner.LABEL, { officials: 'Co-ordinators', win: 'Win condition', discipline: 'Discipline', format: 'Format', team: TDCMatchDef.SETTINGS.find((x) => x.key === 'team_size').label, players: 'Players' });   // the banner's own from TDCBanner.LABEL; win, discipline, format: their cards, titled as their sections (Claude's); team: the setting's own label, Team size
	// The marks before a line of the banner, held in one piece with what follows (parts/common.js)
	const clockMark = TDCParts.clockMark, whole = TDCParts.whole, marked = TDCParts.marked;
	// A day as the date field holds it (YYYY-MM-DD), and back
	const keyOf = (d) => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
	const dateOf = (key) => { const [y, m, d] = key.split('-').map(Number); return new Date(y, m - 1, d); };
	// The tournament's QR: its short link (/T-<code>), as the follow page's;
	// the page's own address until it has one
	const codePrefix = () => (LEAGUE ? 'L-' : 'T-');   // a league's short link is its league's (L-), a tournament's its own
	const qrLink = () => TDCDemo.link(event.short_code ? location.origin + '/' + codePrefix() + event.short_code : location.href);
	// The banner's view (TDCBanner.draw): an empty part's label shown to
	// whoever runs it, so it can be tapped and filled, and left out for anyone
	// else (Q2, DECISIONS 4 Dec)
	function bannerView() {
		if (LEAGUE) return leagueBannerView();
		const status = statusShown();
		if (!STATUS_WORDS[status]) throw new Error('the tournament’s status "' + status + '" has no words to show it by.');
		return {
			picture: event.picture, name: event.name, series: event.season || (event.recurring ? 'Recurring' : ''),
			day: event.date ? dateOf(event.date) : null, time: event.time, venues: event.venues.map((v) => v.name),
			officials: event.officials, status, sanctioned: SANCTIONED, qr: qrLink(), code: event.short_code ? 'T-' + event.short_code : '', placeholders: RUNS
		};
	}
	function drawDetails() {
		TDCBanner.draw(bannerView());
		showNotes();
		if (event.name) document.title = event.name + ' — The Dive Club';
		else if (LEAGUE) document.title = 'New league — The Dive Club';   // the page's own title says Tournament
		const title = document.getElementById('cp-title');
		if (title) title.textContent = event.name || 'New ' + what();
		// Under way (or finished), the players become standings (UV, 4 Dec: "When
		// an \"event\" is marked as \"started\", we should convert the players
		// section to standings rather than hiding the section completely"); drawn
		// again here when that changes, and after every change of the draw
		// (redrawMatches) while they show
		if (standingsNow() !== shownStandings) { try { drawLists(); } catch (e) { TDC.error(AREA, 'the players could not be drawn.', e, statusEl); } }
	}

	/* ---------- Writing ----------
	   Every change goes to the live database's own function, as today's pages
	   call it; then the tournament is read whole again and every part drawn
	   from it (CLAUDE.md §5.6). A refusal is said where the change was asked
	   for (the card's own line), in the database's words, and the card stays
	   up. write() resolves to whether the change was kept. A change to a
	   result ({ result: true }: Publish, a walkover, Use the frames, Clear
	   result) then moves the draw on (followResult). */
	async function write(statusTo, run, { result = false } = {}) {
		if (viewing) { TDC.status(statusTo, 'This is an earlier ' + (LEAGUE ? 'season' : 'tournament') + ', shown as it was. Go back to the current one to change anything.', ''); return false; }
		if (!RUNS) { TDC.status(statusTo, 'Only the people running this ' + what() + ' can change it.', ''); return false; }
		try {
			await run();
			// Then the draw brought up to date, as the live draw page does after
			// every write (tdc_resolve_draw: moves people up, starts what is
			// ready, hands out tables; harmless with no draw, and idempotent)
			if (CID && !LEAGUE) await call('tdc_resolve_draw', { p_tournament_id: CID });   // a season's nights and their draw come with the night strip (P4)
			if (result && CID && !LEAGUE) await followResult(statusTo);
		} catch (e) {
			TDC.showSupabaseError(AREA, e, statusTo);
			await refresh(null, 'refused');   // whatever did go through is shown
			return false;
		}
		return refresh(statusTo);
	}
	// The tournament read again and drawn; false (said) if it could not be.
	// why says what the read is for (8 Dec: every failed read said "the change
	// was made, but…", the half-minute read's and a refused change's too):
	// nothing, after a change that was kept, the only one that may say so;
	// 'refused', after a change the database refused (the refusal is on the
	// card's own line already); 'live', in the background (Live, below). The
	// last two are said as a background miss, and only while someone is still
	// signed in (stillSignedIn, missed)
	async function refresh(statusTo, why) {
		const kept = why !== 'refused' && why !== 'live';
		// A change kept: the notices it wrote are pushed now, not at the next page
		// load anywhere (UV, 11 Dec: notifications instant). Never awaited, as in nav.js
		if (kept) TDC.flushPushes();
		try {
			if (!kept && !(await stillSignedIn())) return false;
			if (!(await load())) { TDC.status(statusTo || statusEl, 'TDC (Error): the ' + what() + ' is no longer there.', 'error'); return false; }
		} catch (e) {
			if (kept) TDC.error(AREA, 'the change was made, but the ' + what() + ' could not be read again, so the page may be out of date. Reload it.', e, statusTo || statusEl);
			else missed(e);
			return false;
		}
		caughtUp();
		drawAll();
		listen();
		checkDrift();
		fillRatings().catch((e) => TDC.error(AREA, 'the ratings could not be read.', e, statusEl));
		return true;
	}
	// A database call that throws its refusal, for write()
	async function call(fn, args) {
		const { data, error } = await rpc(fn, args);
		if (error) throw error;
		return data;
	}
	// The tournament's own settings: each field of changes to the function that
	// keeps it (tdc_update_tournament, tdc_set_format_options,
	// tdc_set_tournament_recurring, tdc_set_series_name, tdc_set_tournament_venues and _tables). A
	// field no write is built for is an error, never dropped (CLAUDE.md §1).
	// The match rules a change holds, laid over the rules as they are kept
	// (RULES3), whole, as the function that keeps them takes them; null when
	// the change holds none. A tournament's and a league's alike.
	const BREAK_KEYS = Object.assign({ track_breaks: 'track_breaks', break_finish: 'break_finish_enabled', reverse_bf: 'reverse_break_finish_enabled', golden_break: 'golden_break_enabled' },
		Object.fromEntries(SAME_RULES.map((k) => [k, k])));   // the match rules the cards' trees keep (SAME_RULES)
	function rulesWith(changes, take) {
		if (!['discipline', 'win_type', 'target', 'minutes'].concat(Object.keys(BREAK_KEYS), TEAM_RULE_KEYS, OWN_KEYS).some((k) => k in changes)) return null;
		if (!RULES3) throw new Error('TDC (Error): the ' + what() + '’s rules were not read, so they cannot be changed.');
		const rules = Object.assign({}, RULES3);
		if ('discipline' in changes) rules.discipline = take('discipline');
		if ('win_type' in changes) rules.win_condition_type = take('win_type');
		if ('target' in changes) rules.win_condition_target = take('target');
		for (const [k, key] of Object.entries(BREAK_KEYS)) if (k in changes) { const v = take(k); rules[key] = typeof DR[key] === 'boolean' ? !!v : v; }
		for (const k of TEAM_RULE_KEYS) if (k in changes) rules[k] = take(k);   // a league's team size and lineups (leagueTeamSizeCard)
		for (const k of OWN_KEYS) if (k in changes) { const v = take(k); if (ownOf(rules).includes(k)) rules[k] = v; }   // padel's Sets tree (Win condition) and Points tree (Discipline)
		if ('minutes' in changes) rules.max_match_minutes = take('minutes');
		else if (rules.win_condition_type !== 'timed' && 'win_type' in changes) rules.max_match_minutes = 0;
		return rules;
	}
	const FORMAT_OPTION_KEYS = ['meetings', 'groups', 'through', 'knockout_top', 'swiss_rounds', 'knockout_format', 'grand_final_reset', 'de_finish', 'mexicano'];
	function commit(changes, statusTo) {
		if (!CID) return createWith(changes, statusTo);
		if (LEAGUE) return leagueCommit(changes, statusTo);
		return write(statusTo, async () => {
			const up = {}, left = new Set(Object.keys(changes));
			const take = (k) => { left.delete(k); return changes[k]; };
			if ('name' in changes) up.p_name = take('name');
			if ('date' in changes || 'time' in changes) {
				const date = take('date') ?? event.date, time = take('time') ?? event.time;
				if (date) up.p_starts_at = instant(date, time); else up.p_clear_starts_at = true;
			}
			if ('status' in changes) { const s = take('status'); if (s === 'auto') up.p_auto_status = true; else up.p_status = s; }
			const rules = rulesWith(changes, take);
			if (rules) up.p_rules = rules;
			if ('format' in changes) up.p_format = take('format');
			if ('progression' in changes) up.p_progression = take('progression');
			if ('third_place' in changes) up.p_third_place = take('third_place');
			if ('max_entries' in changes) { const m = take('max_entries'); if (m == null) up.p_clear_max_entrants = true; else up.p_max_entrants = m; }
			if ('entry_mode' in changes) up.p_entry_mode = take('entry_mode');
			if ('listed' in changes) up.p_is_listed = take('listed');
			if ('paid_confirms' in changes) up.p_paid_confirms = take('paid_confirms');   // the entry settings' switch (11 Dec)
			let options = null;
			for (const k of FORMAT_OPTION_KEYS) if (k in changes) { options = options || {}; options[k] = take(k); }
			const autoOn = 'auto_start' in changes ? take('auto_start') : null;   // tbl_stages.auto_start (tdc_set_stage_auto_start)
			const fee = 'fee' in changes ? take('fee') : null, prize = 'prize' in changes ? take('prize') : undefined;   // tdc_set_entry_fee, tdc_set_prize
			const recurring = 'recurring' in changes ? take('recurring') : null;
			const season = 'season' in changes ? take('season') : undefined;   // the series' own name (tdc_set_series_name; empty: its first tournament's)
			const venues = 'venues' in changes ? take('venues') : null, tables = 'tables' in changes ? take('tables') : null;
			const sides = ['team_size', 'play', 'max_reserves'].some((k) => k in changes) ? [take('team_size'), take('play'), take('max_reserves')] : null;   // the Players card's, kept together (tdc_set_sides)
			if (left.size) throw new Error('TDC (Error): the page has no write for ' + [...left].join(', ') + ', so nothing was changed.');
			if (sides) await call('tdc_set_sides', { p_competition_id: CID, p_side_size: sides[0], p_play: sides[1], p_reserves: sides[2] });   // first: refused once the draw is filled, and then nothing else on the Players card is kept
			if (Object.keys(up).length) await call('tdc_update_tournament', Object.assign({ p_tournament_id: CID }, up));
			if (options) {
				const o = Object.assign({}, formatOptions(), options);
				await call('tdc_set_format_options', { p_tournament_id: CID, p_options: {
					meetings: o.meetings, groups: o.groups, through: o.through, knockout_top: o.knockout_top, swiss_rounds: o.swiss_rounds,
					knockout_format: o.knockout_format, grand_final_reset: o.grand_final_reset, de_finish: o.de_finish, mexicano: o.mexicano || null } });   // off: none kept (null drops it)
			}
			if (recurring != null && recurring !== event.recurring) await call('tdc_set_tournament_recurring', { p_tournament_id: CID, p_on: recurring });
			if (season !== undefined) await call('tdc_set_series_name', { p_competition_id: CID, p_name: season });
			if (autoOn != null) await call('tdc_set_stage_auto_start', { p_competition_id: CID, p_on: autoOn });
			if (venues) await call('tdc_set_tournament_venues', { p_tournament_id: CID, p_venue_ids: venues.map((v) => v.id) });
			if (tables) await call('tdc_set_tournament_tables', { p_tournament_id: CID, p_tables: tables });
			if (fee) await call('tdc_set_entry_fee', feeArgs(CID, fee));
			if (prize !== undefined) await call('tdc_set_prize', { p_competition_id: CID, p_prize: prize });
		});
	}
	const feeArgs = (id, fee) => ({ p_competition_id: id, p_in: fee.in, p_amount: fee.amount, p_currency: fee.currency });
	// A new tournament (no ?c=): the first Save that names it creates it, with
	// the page's settings so far, and the page moves to it (B40). Signed out,
	// the sign-in card first.
	async function createWith(changes, statusTo) {
		if (!SIGNED_IN) { TDC.requireSession(AREA); return false; }
		const want = Object.assign({}, event, changes);
		if (!want.name || want.name.trim().length < 2) { TDC.status(statusTo, 'Give the ' + what() + ' a name first: saving it creates it.', ''); return false; }
		if (LEAGUE) return createLeague(want, statusTo);
		try {
			const rules = Object.assign(TDCMatchDef.rulesFor(want.sport), { discipline: want.discipline, win_condition_type: want.win_type, win_condition_target: want.target,
				max_match_minutes: want.win_type === 'timed' ? want.minutes : 0 }, setRules(want));
			const id = await call('tdc_create_tournament', { p_name: want.name.trim(), p_rules: rules, p_format: want.format, p_venue_id: null,
				p_starts_at: want.date ? instant(want.date, want.time) : null, p_max_entrants: want.max_entries, p_entry_fee_credits: 0,
				p_entry_mode: want.entry_mode, p_paid_confirms: want.paid_confirms !== false, p_progression: want.progression, p_create_matches: 'manual',
				p_third_place: !!want.third_place, p_is_listed: !!want.listed });
			if (want.team_size > 1) await call('tdc_set_sides', { p_competition_id: id, p_side_size: want.team_size, p_play: want.play, p_reserves: want.max_reserves || 0 });
			if (want.fee && want.fee.amount) await call('tdc_set_entry_fee', feeArgs(id, want.fee));
			if (want.prize) await call('tdc_set_prize', { p_competition_id: id, p_prize: want.prize });
			if (want.format === 'americano' && want.mexicano) await call('tdc_set_format_options', { p_tournament_id: id, p_options: { mexicano: true } });   // the Format card's switch, before the tournament was made
			location.replace(location.pathname + '?c=' + encodeURIComponent(id));
			return true;
		} catch (e) { TDC.showSupabaseError(AREA, e, statusTo); return false; }
	}

	/* ---------- The pop-up cards (UV, 4 Dec) ----------
	   The shared card (parts/card.js, TDCCard; moved there 4 Dec): openCard,
	   turnCard and dropPage call it, and cardDlg and cardEls are its dialog and
	   its title, body, status, save and back, as every card here uses them. */
	let cardDlg = null, cardEls = null;
	TDCCard.area = AREA;
	// Anyone opens a card and sees what is set; its controls are locked for
	// whoever does not run it (UV, 8 Dec; DECISIONS 8 Dec, in place of 4 Dec's
	// "What someone who does not run a tournament gets on its page"). The lock
	// is the shared card's (parts/card.js): every control off, no Save, this
	// line under the title; the rows that only move to another screen stay
	// live (Entry settings, Scores and approval, a night's rows), with Open the
	// match page, History's rows, See it as a player and the standings' own
	// Knocked out, which is how this browser shows them and no setting of the
	// tournament's. An earlier tournament is locked for everybody (History).
	// write() still refuses, and the database after it. A card that is
	// everybody's says so itself (tdcFree: the QR, the details, a league
	// team's, which decides who may change it). A tournament Finished or
	// Cancelled is locked as it is for whoever runs it too (UV, 10 Dec:
	// "everything locked as is"), but for the status card, the way out
	const finished = () => !LEAGUE && (statusNow() === 'complete' || statusNow() === 'cancelled');
	const locked = () => !RUNS || viewing || finished();
	const lockLine = () => (viewing ? 'This is an earlier ' + (LEAGUE ? 'season' : 'tournament') + ', shown as it was.' : !RUNS ? 'Only the people running this ' + what() + ' can change it.'
		: finished() ? 'This tournament is ' + STATUS_WORDS[statusNow()] + ', so everything is locked as it is. Change its status, on its badge, to change anything.' : '');
	TDCCard.lock = { line: lockLine, live: '.mg-entry-settings, .mg-mc-open, .mg-as-player, .mg-series-box .mg-entry, .mg-sc-out' };
	// A card opens for whoever runs it, and for anybody once there is a
	// tournament to look at (nothing on a blank page while signed out)
	const mayOpen = () => RUNS || !!CID;
	function openCard(title, body, save) { TDCCard.open(title, body, save); cardDlg = TDCCard.dlg; cardEls = TDCCard.els; }
	const turnCard = (title, page, dir) => TDCCard.turn(title, page, dir);
	const dropPage = (old) => TDCCard.drop(old);
	const ensureCard = () => { cardDlg = TDCCard.dlg; cardEls = TDCCard.els; };
	// The picture (UV, 4 Dec: "click on event image to slide a pop-up card up with
	// all controls for picture"; "Let's just get the controls that we have in the
	// site currently applied to this new system"): Settings' (tournament-settings.js,
	// _includes/tournament/settings.html): the picture as it shows, Choose a
	// picture (Change the picture once there is one) and Remove, the picture
	// prepared the same way (square, 512px, re-encoded, its location data gone).
	// Remove asks nothing, as nothing changes until Save.
	// Kept on Save (UV, 4 Dec): the prepared picture uploaded to
	// tournament-pictures under a new random name, named on the tournament
	// (tdc_set_tournament_picture, which hands back the old one), the old file
	// then deleted; Remove clears it the same way. As Settings did it
	// (tournament-settings.js): an upload not named is deleted again.
	const PICTURE_BUCKET = 'tournament-pictures';
	// A league's picture is the league's own, in its own bucket and folder
	// (league-pictures/<league id>/, tdc_set_league_picture), for whoever may
	// manage the league (the database decides)
	const picBucket = () => (LEAGUE ? 'league-pictures' : PICTURE_BUCKET);
	const picOwner = () => (LEAGUE ? VIEW.series.series_id : CID);
	const setPicture = (path) => (LEAGUE ? call('tdc_set_league_picture', { p_league_id: picOwner(), p_path: path }) : call('tdc_set_tournament_picture', { p_tournament_id: CID, p_path: path }));
	// The picture screen's body and its Save, for the event's own picture and a
	// league team's. target: { now (the picture's address), bucket, owner (its
	// folder), set(path) (the function that names it and gives the old path),
	// box(address) (how it is drawn), write (who may: write, or a team's) }
	function pictureBody(target) {
		// The screen itself is the shared part's since 8 Dec (parts/card.js,
		// TDCCard.picture: moved there word for word for the profile, a venue
		// and a product); the page gives its own write and area
		return TDCCard.picture(Object.assign({ write, area: AREA }, target));
	}
	function pictureCard() {
		if (!CID) { TDC.status(statusEl, 'Give the tournament a name first: saving its name creates it, then it can have a picture.', ''); nameCard(); return; }
		const p = pictureBody({ now: event.picture, bucket: picBucket(), owner: picOwner(), set: setPicture, box: (url) => picBox(url, 'The ' + what() + '’s picture') });
		openCard('Picture', p.body, p.save);
	}
	const div = (html) => { const d = document.createElement('div'); d.innerHTML = html; return d; };
	// Save pressed while the card's list is still being read, or could not be
	function notReady(what) {
		TDC.status(cardEls.status, 'TDC (Error): ' + what + ' have not been read, so there is nothing to save yet.', 'error');
		return false;
	}
	// The name (UV, 4 Dec: "a card with just a text input and control buttons"):
	// Settings' Name, up to 120 characters, and its rule, two at least. Enter
	// saves. The shared name card (TDCCard.name), as a championship's banner opens
	function nameCard() {
		TDCCard.name(LEAGUE ? LEAGUE_LABEL.event : LABEL.event, { value: event.name, label: LEAGUE ? 'The league’s name' : 'The tournament’s name', what: what(),
			save: (name, status) => commit({ name }, status) });
		ensureCard();
	}
	// The season: its name, typed as the event's is, then the site's one control
	// for a series, Settings' Recurring, with its words (UV, 4 Dec: "Season name
	// should have a text input for name and then the recurring toggle"). The name
	// may stay empty. The banner shows the name, or Recurring when it is on and
	// there is none.
	function seriesCard() {
		if (LEAGUE) { seasonCard(); return; }
		const body = div('<div class="field"><input type="text" id="mg-season" maxlength="120" autocomplete="off" aria-label="The season’s name"></div>' +
			'<div class="field"><label for="mg-recurring">Recurring</label><input type="checkbox" id="mg-recurring">' +
			'<div class="hint">A tournament played again and again, such as every Friday. While it is on, Make the next one appears here: every setting carried over and nobody entered. History lists the others.</div></div>');
		const input = body.querySelector('#mg-season');
		const box = body.querySelector('#mg-recurring');
		input.value = event.season || '';
		input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); cardEls.save.click(); } });
		box.checked = !!event.recurring;
		const series = seriesBox();
		if (series) body.append(series);
		openCard(LABEL.series, body, () => {
			const changes = { recurring: box.checked }, season = input.value.trim();
			if (season !== (event.season || '')) changes.season = season;
			return commit(changes, cardEls.status);
		});
		input.focus();
	}
	/* ---------- The series, without leaving the page (UV, 4 Dec) ----------
	   On the Season name card, under Recurring: Make the next one, then History.
	   Make the next one (UV, 25 Nov, kept: DECISIONS; plan §8.0 b): offered any
	   time while Recurring, its name (this one's, to change) and its start typed,
	   blank each time; tdc_next_tournament carries every setting, each round's
	   own rules, the venues and everybody who runs it, nobody entered; the
	   picture copied as a new file in its own folder (as tournament-next.js did);
	   then the page is the new one. History: the series' other tournaments
	   (tdc_tournament_history), unfinished ones too, each its date, winner and
	   runner-up; a tap shows it here read only, a line at the top going back to
	   this one (B25, Claude's): ?c= is the earlier one, &back= this one. */
	const BACK = new URLSearchParams(location.search).get('back');
	const viewing = !!(BACK && UUID.test(BACK) && CID);   // an earlier tournament shown read only
	function drawAll() {
		shownStandings = null;
		try { drawRules(); } catch (e) { TDC.error(AREA, 'the win condition, discipline and format could not be drawn.', e, statusEl); }
		try { drawEntities(); } catch (e) { TDC.error(AREA, 'the players and teams could not be drawn.', e, statusEl); }
		try { drawNights(); } catch (e) { TDC.error(AREA, 'the season’s nights could not be drawn.', e, statusEl); }
		try { drawPic(); drawDetails(); } catch (e) { TDC.error(AREA, 'the banner could not be drawn.', e, statusEl); }
		drawViewing();
		drawLeagueBack();
		tellDrawn();
	}
	const dayWords = (date) => TDC.when.day(date) || 'No date set';
	const goTo = (id, back) => location.assign(location.pathname + '?c=' + encodeURIComponent(id) + (back ? '&back=' + encodeURIComponent(back) : ''));
	function seriesBox() {
		if (viewing || !CID) return null;
		const nextOk = RUNS && event.recurring;
		if (!nextOk && !HISTORY.length) return null;
		const box = node('div', 'mg-series-box');
		if (nextOk) {
			const form = div('<p class="mg-add-head">Make the next one</p>' +
				'<div class="field"><label for="mg-next-name">Name</label><input type="text" id="mg-next-name" maxlength="120" autocomplete="off"></div>' +
				'<div class="mg-when-row"><div class="field"><label for="mg-next-date">Date</label><input type="date" id="mg-next-date"></div>' +
				'<div class="field"><label for="mg-next-time">Time</label><input type="time" id="mg-next-time"></div></div>' +
				'<div class="hint">Every setting, each round’s own rules, the venues and everybody who runs it are carried over, except a single match’s own win condition. Nobody is entered.</div>');
			form.className = 'mg-add-box mg-next-box';
			const nameIn = form.querySelector('#mg-next-name'), dateIn = form.querySelector('#mg-next-date'), timeIn = form.querySelector('#mg-next-time');
			nameIn.value = event.name;
			const next = node('button', 'btn btn-secondary mg-next', 'Make the next one');
			next.type = 'button';
			next.addEventListener('click', () => TDC.busy(next, (async () => {
				const name = nameIn.value.trim();
				if (name.length < 2) { TDC.status(cardEls.status, 'Give the next tournament a name first.', ''); nameIn.focus(); return; }
				if (timeIn.value && !dateIn.value) { TDC.status(cardEls.status, 'Choose the day first.', ''); dateIn.focus(); return; }
				next.disabled = true;
				const { data: id, error } = await rpc('tdc_next_tournament', { p_from_id: CID, p_starts_at: dateIn.value ? instant(dateIn.value, timeIn.value) : null, p_name: name });
				if (error) { next.disabled = false; TDC.showSupabaseError(AREA, error, cardEls.status); return; }
				if (!id) { next.disabled = false; TDC.error(AREA, 'the next tournament was not made, and no reason was given.', null, cardEls.status); return; }
				// Its picture, a new file in its own folder; the tournament is made either way
				if (event.picture_path) {
					const path = id + '/' + crypto.randomUUID() + '.' + ((event.picture_path.split('.').pop() || 'webp').toLowerCase());
					const { error: cpErr } = await supabaseClient.storage.from(PICTURE_BUCKET).copy(event.picture_path, path);
					const set = cpErr ? null : await rpc('tdc_set_tournament_picture', { p_tournament_id: id, p_path: path });
					if (cpErr || (set && set.error)) {
						if (!cpErr) await supabaseClient.storage.from(PICTURE_BUCKET).remove([path]);
						console.error('[' + AREA + '] the picture was not carried to the next tournament.', cpErr || set.error);
						alert('The next tournament is made, without its picture: add it from its banner.');
					}
				}
				goTo(id);
			})(), cardEls.status));
			form.append(next);
			box.append(form);
		}
		if (HISTORY.length) {
			box.append(node('p', 'mg-entry-group-name', 'History'));
			for (const h of HISTORY) {
				const when = h.starts_at ? zoned(h.starts_at).date : '';
				const said = [h.winner_name ? 'Won by ' + h.winner_name : STATUS_WORDS[h.status] || '', h.runner_up_name ? 'runner-up ' + h.runner_up_name : ''].filter(Boolean).join(' · ');
				const row = personRow('button', face(h.winner_avatar, h.winner_name || h.name), (h.name !== event.name ? h.name + ' · ' : '') + dayWords(when), said);
				row.addEventListener('click', () => goTo(h.tournament_id, CID));
				box.append(row);
			}
		}
		return box;
	}
	// The line over the page while an earlier one shows
	function drawViewing() {
		let line = document.getElementById('mg-viewing');
		if (!line) {
			line = node('div', 'mg-viewing');
			line.id = 'mg-viewing';
			statusEl.after(line);
		}
		line.hidden = !viewing;
		if (!viewing) { line.replaceChildren(); return; }
		const back = node('button', 'btn btn-secondary btn-sm', 'Back to the current one');
		back.type = 'button';
		back.dataset.noDots = '';
		back.addEventListener('click', () => goTo(BACK));
		line.replaceChildren(node('span', 'mg-viewing-said', LEAGUE ? (event.season || 'Another season') + ' · another season of the league, read only' : dayWords(event.date) + ' · another tournament of the series, read only'), back);
	}
	// The date and time (UV, 4 Dec: "Add a text element to the banner for date and
	// time. Clicking should bring up a card with a calender, date selector and
	// time input"): a month of the site's calendar (league.css, .cal: a week from
	// Monday, today underlined), arrows either side of its name, no pill round them (sandbox.css),
	// for the month before and after, the day tapped chosen (lit as the fixtures
	// planner's chosen night); under it the day in the browser's own date field
	// (the site keeps dates native, tdc-controls.js) and the time, side by side.
	// The calendar and the date field follow each other. Any day may be chosen,
	// a past one too (an event entered afterwards). The time may stay empty; a
	// time with no day is not kept. Save keeps them.
	// The calendar, the date and the time are the shared part's since 7 Dec
	// (parts/rule-cards.js, TDCRuleCards.when), for the match page's date card too
	function whenCard() {
		if (LEAGUE) { datesCard(); return; }
		const c = TDCRuleCards.when(event);
		openCard(LABEL.when, c.body, () => {
			const kept = c.read();
			return kept ? commit(kept, cardEls.status) : false;
		});
	}
	// The venues: Settings' Venues (TDCVenuePicker), the search over the venues
	// you own or run, each a pill; the banner lists them as the poster does. Its
	// label is for screen readers only, as the card's title says it already.
	function venueCard() {
		ensureCard();
		// Whoever only looks: the venues as the pills show them, with no cross
		// and no search (the picker finds the venues its user owns or runs, and
		// needs a sign-in)
		if (locked()) {
			const body = div('<div class="player-pick venue-pick"><div class="venue-pills"></div></div>'), pills = body.querySelector('.venue-pills');
			const all = (VIEW && VIEW.competition && VIEW.competition.venues) || [];
			for (const v of event.venues) {
				const pill = node('span', 'venue-pill'), named = node('span', 'venue-pill-name');
				named.append(TDC.venueMark(all.find((x) => x.id === v.id) || null), document.createTextNode(v.name));
				pill.append(named);
				pills.append(pill);
			}
			if (!event.venues.length) body.replaceChildren(node('p', 'muted', 'No venue set yet.'));
			openCard(LABEL.venue, body, null);
			return;
		}
		// The tables in use are on the Tables card since 5 Dec (UV; tablesCard)
		const body = div('<div class="field"><label for="mg-venues-search" class="visually-hidden">' + LABEL.venue + '</label><div id="mg-venues"></div>' +
			'<div class="hint">Where it is played: as many as you like, or none, from the venues you own or run. Listing a venue gives its staff no say in the ' + what() + '.</div></div>');
		const root = body.querySelector('#mg-venues');
		const picker = TDCVenuePicker.create(root, AREA, cardEls.status);
		let ready = false;
		openCard(LABEL.venue, body, () => {
			if (!ready) return notReady('the venues');
			const venues = picker.chosen();
			if (!venues.length && tablesOf().length) { TDC.status(cardEls.status, 'Tables belong to a venue: clear them on the Tables card before taking the last venue off.', ''); return false; }
			return commit({ venues }, cardEls.status);
		});
		TDC.busy(root, picker.load().then((ok) => {
			if (!ok) return;
			picker.choose(event.venues.map((v) => v.id));
			ready = true;
		}).catch((e) => TDC.error(AREA, 'the venues could not be read.', e, cardEls.status)), cardEls.status);
	}
	// Co-ordinators (UV, 4 Dec: "click on director to bring up card to add
	// directors"): the Manage tab's parts (tournament-manage.js, Who runs it), the
	// role from tbl_competition_role_types and the search for someone with an
	// account (tdc_search_referees: an official needs one to sign in). Laid out as
	// UV asked (4 Dec): everyone on it now, in groups by role (the highest first),
	// a line between the groups, each with a red cross to take them off; then the
	// role and the search in one row, the role with no title of its own, Add
	// under them, the card's width as its buttons are (Claude's, for room), the
	// whole of adding inside a grey line, its title grey (UV, 4 Dec); and
	// no Save, as each Add and each cross is kept as it is pressed ("every add and
	// remove should be saved as its done"). A result in the search chooses the
	// person, shown in the search; Add puts them on in the role chosen. The role
	// starts on director while there is none, then referee, as Manage's does once
	// the director exists.
	function whoCard() {
		openCard(LABEL.officials, whoPage(), null);
	}
	function whoPage() {
		ensureCard();
		const body = div('<div class="mg-officials" hidden></div><div class="mg-add-box">' +
			'<div class="field mg-add"><label for="mg-official-search">Add an official</label>' +
			'<div class="mg-add-row"><select id="mg-official-role" aria-label="Role"></select>' +
			'<input type="search" id="mg-official-search" autocomplete="off" placeholder="Search by name"></div>' +
			'<div class="player-pick"><div class="pick-results"></div></div>' +   // under the search, over the table
			// What each role may do, in place of how to search (UV, 4 Dec: "something
			// about roles and permissions so user understands what each is allowed to
			// do"; then "Instead, show a table with neat dots"), as the database
			// decides it: the director runs the tournament
			// (private.tdc_can_run_tournament, rank 100); a referee (50) and a scorer
			// (30) score as far as Scores entered by lets their rank, appoint nobody
			// and override nothing, and none may change a frame someone senior last
			// touched (private.tdc_frame_rank_guard; docs/systems/tournaments.md, "Who
			// may enter scores"). A dot: always; a ring: when Scores entered by lets
			// them; nothing: never.
			ROLE_TABLE +
			'</div>' +
			'<button type="button" class="btn btn-primary mg-add-go" disabled>Add</button></div>');
		const list = body.querySelector('.mg-officials'), roleSel = body.querySelector('select');
		const search = body.querySelector('input'), results = body.querySelector('.pick-results');
		const add = body.querySelector('.mg-add-go');
		const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
		let roles = [], ready = false, chosen = null;   // chosen: the person picked from the search
		const pickRole = () => { roleSel.value = event.officials.some((o) => o.role === 'director') ? 'referee' : 'director'; };   // the drop-down follows (tdc-controls.js, onPropSet)
		const canAdd = () => { add.disabled = !(ready && chosen); };
		function drawList() {
			const groups = [];
			for (const o of byRank(event.officials)) {
				let g = groups.find((x) => x.role === o.role);
				if (!g) groups.push(g = { role: o.role, people: [] });
				g.people.push(o);
			}
			list.hidden = !groups.length;
			list.replaceChildren(...groups.map((g) => {
				const group = node('div', 'mg-official-group');
				group.append(...g.people.map((o) => {
					const row = node('div', 'mg-official');
					const who = TDCParts.person(face(o.avatar_path, o.display_name), o.display_name, under(o, roleName(o)));
					// Off at once (tdc_remove_competition_role); the database refuses the
					// only director of a tournament played nowhere, said here (B31)
					const remove = TDCParts.cross('Take ' + o.display_name + ' off as ' + (roleName(o) || '').toLowerCase(), () => TDC.busy(remove, (async () => {
						const roleId = ROLE_ID.get(o.player_id + ':' + o.role);
						const ok = await write(cardEls.status, async () => {
							if (!roleId) throw new Error('TDC (Error): ' + o.display_name + '’s role was not read, so they cannot be taken off. Reload the page.');
							await call(LEAGUE ? 'tdc_remove_league_role' : 'tdc_remove_competition_role', { p_role_id: roleId });
						});
						if (!ok) return;
						TDC.status(cardEls.status, '', '');
						drawList();
						pickRole();
					})(), cardEls.status));
					row.append(who);
					if (!locked()) row.append(remove);   // nobody is taken off by somebody who only looks
					return row;
				}));
				return group;
			}));
		}
		const box = TDCParts.search({
			input: search, results, none: 'Nobody by that name. An official needs an account.',
			find: async (typed) => (await TDCParts.findPeople(typed)).map((p) => {
				const held = event.officials.filter((o) => o.player_id === p.id).map(roleName);
				return { pic: face(p.avatar_path, p.display_name), name: p.display_name, sub: under(p, held.length && 'Already ' + held.join(', ').toLowerCase()), value: p };
			}),
			onPick: (p) => {
				chosen = p;
				search.value = p.display_name;
				box.clear();
				canAdd();
				add.focus();
			},
			onError: (e) => TDC.showSupabaseError(AREA, e, cardEls.status)
		});
		search.addEventListener('input', () => {
			chosen = null;   // typing again starts a new search
			canAdd();
		});
		add.addEventListener('click', () => {
			// A tournament not saved yet has no id to add anyone to (UV, 6 Dec), said
			// as the Picture card says it; the database refuses it too
			if (!CID) { TDC.status(cardEls.status, 'Give the tournament a name first: saving its name creates it, then it can have co-ordinators.', ''); return; }
			const r = roles.find((x) => x.key === roleSel.value);
			if (!ready) { notReady('the roles'); return; }
			if (!chosen) { TDC.status(cardEls.status, 'Search for someone and choose them first.', ''); return; }
			if (!r) { TDC.status(cardEls.status, 'TDC (Error): choose a role first.', 'error'); return; }
			if (event.officials.some((o) => o.player_id === chosen.id && o.role === r.key)) {
				TDC.status(cardEls.status, chosen.display_name + ' is already ' + r.name.toLowerCase() + '.', '');
				return;
			}
			const p = chosen;
			// On at once (tdc_add_competition_role); a walk-in is refused there too
			TDC.busy(add, (async () => {
			if (!(await write(cardEls.status, () => (LEAGUE ? call('tdc_add_league_role', { p_league_season_id: CID, p_player_id: p.id, p_role: r.key })
				: call('tdc_add_competition_role', { p_tournament_id: CID, p_player_id: p.id, p_role: r.key }))))) return;
			TDC.status(cardEls.status, '', '');
			chosen = null;
			search.value = '';
			canAdd();
			drawList();
			pickRole();
			search.focus();
			})(), cardEls.status);
		});
		drawList();
		// Whoever only looks: the people, and Scores and approval. No adding, so
		// no roles to read
		const looking = locked();
		if (looking) body.querySelector('.mg-add-box').remove();
		// Scores and approval (new-ui.md §3.8, §4; 7 Dec): who enters scores and
		// how a result is approved, on a screen of its own with its Save, as the
		// people above are kept at once (rule 5; the Entries card's Entry
		// settings the same). Here because the role table above already says who
		// may enter and correct scores (Claude's, new-ui.md §3.8)
		const open = node('button', 'mg-entry mg-entry-settings mg-approval-open');
		open.type = 'button';
		open.dataset.noDots = '';
		open.append(node('span', 'person-name', 'Scores and approval'), node('span', 'person-sub', approvalSummary()));
		open.addEventListener('click', () => turnCard('Scores and approval', approvalPage(), 1));
		body.append(open);
		if (looking) return body;
		// The roles read once the card holds this screen (the dots need it on the page)
		setTimeout(() => TDC.busy(body.querySelector('.mg-add-row'), (async () => {
			const { data, error } = await supabaseClient.from('tbl_competition_role_types').select('key, name, rank').order('rank', { ascending: false });
			if (error) { TDC.showSupabaseError(AREA, error, cardEls.status); return; }
			roles = (data || []).map((r) => Object.assign({}, r, { name: ROLE_NAME[r.key] || r.name }));
			roleSel.replaceChildren(...roles.map((r) => new Option(r.name, r.key)));
			pickRole();
			ready = true;
			canAdd();
		})().catch((e) => TDC.error(AREA, 'the roles could not be read.', e, cardEls.status)), cardEls.status), 0);
		return body;
	}
	// The approval tree's settings in a line, in the site's own words (TDCMatchDef)
	function approvalSummary() {
		const windowed = event.approval_mode === 'dispute_window' || event.approval_mode === 'both';
		// A team league has no Approval: a night settles on both captains' signatures whatever it says (a singles league follows it)
		return [event.referee_required ? 'Referee at every match' : '', TDCMatchDef.SCORE_ENTRY[event.score_entry_mode] || event.score_entry_mode,
			LEAGUE && teamLeague() ? '' : (TDCMatchDef.APPROVAL[event.approval_mode] || event.approval_mode) + (windowed ? ' (' + event.dispute_window_hours + 'h)' : '')].filter(Boolean).join(' · ');
	}
	// The approval tree (TDCRuleTree.approval): Referee at every match, Scores
	// entered by as the ladder, Approval as four drawn choices, the dispute
	// window as chips. Kept by its own Save in the tournament's rules, every
	// other key left as it was (commit), then back to the people
	function approvalPage() {
		const st = { referee_required: !!event.referee_required, score_entry_mode: event.score_entry_mode, approval_mode: event.approval_mode, dispute_window_hours: event.dispute_window_hours };
		const page = div('');
		page.className = 'mg-approval';
		const tree = TDCRuleTree.approval(st);
		// A team league hides Approval and its window (kept as they are): they do nothing there. The tree is
		// its head, Referee, Scores entered by, then the approval choices and the window: drop what follows Scores
		if (LEAGUE && teamLeague()) {
			const scores = tree.querySelector('[data-key="score_entry_mode"]');
			if (!scores) throw new Error('the approval tree has no Scores entered by card to keep a team league’s page to.');
			while (scores.nextElementSibling) scores.nextElementSibling.remove();
		}
		page.append(tree);
		const back = () => turnCard(LABEL.officials, whoPage(), -1);
		page.tdcBack = back;
		page.tdcSave = () => commit(st, cardEls.status).then((ok) => {
			if (!ok) return false;
			back();
			TDC.status(cardEls.status, 'Scores and approval saved.', 'success');
			return false;   // the card stays, back on its people
		});
		// Said once the screen is the card's (turnCard clears the card's line first)
		setTimeout(() => {
			const bad = saidUnknown(['score_entry_mode', 'approval_mode']);
			if (!bad && !(Number.isInteger(event.dispute_window_hours) && event.dispute_window_hours >= 0)) TDC.error(AREA, 'this tournament’s dispute window is "' + event.dispute_window_hours + '", not a whole number of hours.', null, cardEls.status);
		}, 0);
		return page;
	}
	// The QR (UV, 4 Dec: "QR code should just bring up the QR code so user can
	// show to someone else", "QR should pop-up on a card like the other
	// settings"): the banner's code, as large as the card, and nothing to save
	// The event's details (UV, 6 Dec: "The rules document and any tournament
	// details are specific to the event ... keep those attached to any empty
	// space in the banner (in a pop-up card). The full rules doc can be its own
	// pop-up card"), for everybody: a tap on the banner's empty space. What
	// the tournament is, in rows; at its foot Rules, sliding on to the whole
	// written document (TDCRulesSheet, the old Rules tab's words) and Back.
	function detailsCard() {
		ensureCard();
		const page = LEAGUE ? leagueDetailsPage() : detailsPage();
		page.tdcFree = true;   // everybody's: nothing on it is locked
		openCard('Details', page, null);
	}
	// The fee and the prize money as kept, as parts/prize.js takes them
	const feeNow = () => ({ in: event.entry_fee_in, amount: event.entry_fee_in === 'cash' ? event.entry_fee_cash : event.entry_fee, currency: event.entry_fee_currency });
	const prizeNow = () => ({ fee: feeNow(), credit_price: event.credit_price, max: event.max_entries, prize: event.prize, count: event.fee_count,
		team: event.team_size > 1 ? teamWord().toLowerCase() : 'player', format: Object.assign({ format: event.format }, formatOptions()) });
	function detailsPage() {
		const page = div(''), rows = node('dl', 'mg-facts');
		const day = event.date ? TDC.when.full(event.date) + (event.time ? ' · ' + event.time : '') : 'Not set yet';
		const win = ruleWords(ruleOfEvent());
		const prize = TDCPrize.line(prizeNow());
		[
			['When', day],
			['Where', event.venues.length ? event.venues.map((v) => v.name).join(', ') : 'Not set yet'],
			['Format', (TDCRulesSheet.FORMAT[event.format] || [event.format])[0]],
			['Win condition', win.main + (win.more ? ' · ' + win.more : '')],
			['Discipline', TDCMatchDef.DISCIPLINE[event.discipline] || event.discipline],
			['Team size', vs(event.team_size) + (event.team_size === 2 ? ' · ' + PLAY[event.play] : '')],
			['Entries', ENTRY_MODE[event.entry_mode] || event.entry_mode],
			['Entry fee', TDCPrize.feeWords(feeNow()) || 'Free'],
			['Places', event.max_entries ? String(event.max_entries) : 'No limit'],
			// The winnings and how they are split, what the club keeps not said here (UV, 15 Dec; the entry settings say it all)
			...(prize ? [['Prize money', prize]].concat(TDCPrize.winnings(prizeNow()).map((w) => [w.name, w.share + (w.each ? ' · ' + w.each : '')])) : [])
		].forEach(([k, v]) => rows.append(node('dt', '', k), node('dd', '', v)));
		page.append(rows);
		const open = node('button', 'mg-entry mg-entry-settings');
		open.type = 'button';
		open.dataset.noDots = '';
		open.append(node('span', 'person-name', 'Rules'), node('span', 'person-sub', 'The whole rules document'));
		open.addEventListener('click', () => turnCard('Rules', rulesPage(), 1));
		page.append(open, championshipRow());
		return page;
	}
	function rulesPage() {
		const page = div('<div class="mg-rules-doc"><div class="mg-rules-intro"></div><div class="mg-rules-body"></div><h3 class="mg-add-head">Who runs it</h3><div class="mg-rules-people"></div></div>');
		page.tdcBack = () => turnCard('Details', detailsPage(), -1);
		const intoKnockout = event.format === 'groups_knockout' || (event.format === 'round_robin' && !!event.knockout_top), fo = formatOptions();
		const doc = TDCRulesSheet.build({ name: event.name || 'this tournament', format: event.format, mexicano: fo.mexicano === true, third_place: !!event.third_place, progression: event.progression, auto_start: event.auto_start !== false,
			into_knockout: intoKnockout,
			plate: fo.de_finish === 'plate' && (event.format === 'double_elimination' || (intoKnockout && fo.knockout_format === 'double_elimination')),
			rules: RULES3 || Object.assign({}, DR, (VIEW && VIEW.competition && VIEW.competition.rules) || {}), rounds: [...ROUND_FULL].map(([k, rules]) => ({ bracket: k.split(':')[0], round: Number(k.split(':')[1]), rules })), lastRound: Math.max(0, ...[...FIX.values()].filter((f) => f.bracket === 'main').map((f) => f.round)) });
		page.querySelector('.mg-rules-intro').replaceChildren(...doc.intro);
		page.querySelector('.mg-rules-body').replaceChildren(...doc.body);
		const people = event.officials.filter((o) => o.role === 'director');
		TDCRulesDoc.contact(page.querySelector('.mg-rules-people'), people.length ? people : event.officials);
		return page;
	}
	// Add to Championship (UV, 20 Dec: "When an event is imported via cuescore,
	// we need a way to allow the director to attach it to a championship"): a
	// row at the foot of Details, a tournament's and a league's, greyed for
	// everybody but the site owner, for now (tdc_event_championship says who
	// may; private.tdc_can_run_championship is the one place). It opens a card
	// of its own: every championship as choice buttons, a tap turning to the
	// event and the season, each a new name typed or one the championship has
	// chosen, then Save (tdc_set_event_championship). A league's event is the
	// league itself, its name alone, none other offered (UV); the category is
	// left as it is (UV: none for now). Take it out, red and asked first, at
	// the second screen's foot (UV)
	function championshipRow() {
		let ec = null;
		const row = openRow('Add to Championship', 'The site owner adds an event, for now', () => { if (ec) championshipCard(ec); }, 'mg-champ-open');
		row.disabled = true;
		if (!SIGNED_IN || !CID || viewing || !RUNS) return row;
		Promise.resolve(rpc('tdc_event_championship', { p_competition_id: CID })).then(({ data, error }) => {
			if (error) { TDC.showSupabaseError(AREA, error, cardEls.status); return; }
			if (!data || !data.may) return;
			ec = data;
			const now = champOf(ec, ec.championship_id);
			row.querySelector('.person-sub').textContent = now ? 'In ' + now.name + ' · ' + [ec.event, ec.season].filter(Boolean).join(' · ') : 'Put it under a championship';
			row.disabled = false;
		});
		return row;
	}
	const champOf = (ec, id) => (ec.championships || []).find((c) => c.championship_id === id) || null;
	function championshipCard(ec) {
		ensureCard();
		openCard('Add to Championship', championshipsPage(ec), null);
	}
	function championshipsPage(ec) {
		const page = div(''), list = ec.championships || [];
		if (!list.length) { page.append(node('p', 'hint', 'There is no championship yet.')); return page; }
		const pick = TDCParts.choices(list.map((c) => [c.championship_id, c.name]), ec.championship_id,
			(id) => turnCard(champOf(ec, id).name, championshipEventPage(ec, champOf(ec, id)), 1), 'Championships');
		pick.el.classList.add('mg-names');
		page.append(TDCParts.heading('Championship'), pick.el);
		return page;
	}
	function championshipEventPage(ec, ch) {
		const league = ec.kind === 'league', page = div('');
		page.tdcBack = () => turnCard('Add to Championship', championshipsPage(ec), -1);
		// A new name typed, or one of the championship's chosen: the one or the
		// other, a tap emptying the box and typing letting the choice go. What
		// it is now is chosen where the championship has it, else in the box
		const pick = (said, label, names, now) => {
			const box = TDCParts.input('text', '', { maxlength: '120', autocomplete: 'off' });
			const has = names.includes(now);
			const list = names.length ? TDCParts.choices(names.map((n) => [n, n]), has ? now : null, () => { box.value = ''; }, label) : null;
			if (list) list.el.classList.add('mg-names');
			if (!has) box.value = now || '';
			box.addEventListener('input', () => { if (list && box.value.trim()) list.set(null); });
			page.append(TDCParts.heading(said), TDCParts.field(label, box));
			if (list) page.append(list.el);
			return () => box.value.trim() || (list && list.value) || '';
		};
		const eventNow = pick('Event', league ? 'The league’s name' : 'A new event', league ? [] : ch.events || [], ec.event);
		const seasonNow = pick('Season', 'A new season', ch.seasons || [], ec.season);
		if (ec.others) page.append(node('p', 'hint', league ? 'Its ' + ec.others + ' other season' + (ec.others === 1 ? '' : 's') + ' go with it.'
			: 'Its ' + ec.others + ' other night' + (ec.others === 1 ? '' : 's') + ' go with it, under this season’s name.'));
		page.tdcSave = () => {
			const ev = eventNow(), se = seasonNow();
			if (ev.length < 2) { TDC.status(cardEls.status, 'The event’s name is 2 to 120 characters: type it, or choose one.', ''); return false; }
			if (se.length < 2) { TDC.status(cardEls.status, 'The season’s name is 2 to 120 characters: type it, or choose one.', ''); return false; }
			return write(cardEls.status, () => call('tdc_set_event_championship', { p_competition_id: CID, p_championship_id: ch.championship_id, p_event: ev, p_season: se }));
		};
		const was = champOf(ec, ec.championship_id);
		if (was) {
			const out = node('button', 'btn btn-danger btn-sm mg-delete', 'Take it out of the championship');
			out.type = 'button';
			out.addEventListener('click', () => {
				if (!confirm('Take ' + ec.event + ' out of ' + was.name + '?\n\nIts names stay as they are.')) return;
				TDC.busy(out, write(cardEls.status, () => call('tdc_set_event_championship', { p_competition_id: CID, p_championship_id: null }))
					.then((ok) => { if (ok) TDCCard.close(); }), cardEls.status);
			});
			page.append(out);
		}
		return page;
	}
	// The short code under the QR (UV, 6 Dec: "Show the short code just below the
	// QR code. Director clicks to open pop-up with inputs to change"; "No input
	// for text and the save button is in the wrong place": the Settings tab's own
	// field and button gave way to the card's): T- fixed, the code typed, kept on
	// the card's Save once the database says it is free (tdc_short_code_status,
	// then tdc_set_short_code, the Settings tab's calls and words)
	const CODE_SAID = { too_short: 'Too short: at least 2 characters.', too_long: 'Too long: at most 8 characters.', invalid: 'Letters and numbers only.', blocked: 'That code is not allowed. Try another.', taken: 'Taken. Try another.' };
	function codeCard() {
		if (!RUNS || viewing || !CID) return;
		ensureCard();
		const body = div('<div class="field"><label for="mg-code-in">Short link</label><div class="mg-code-row"><span class="mg-code-prefix">' + codePrefix() + '</span><input type="text" id="mg-code-in" maxlength="8" autocomplete="off" spellcheck="false" autocapitalize="characters"></div>' +
			'<div class="hint mg-code-preview"></div><div class="hint">Changing it stops the old link and every match link straight away, and anybody can then take the old code.</div></div>');
		const input = body.querySelector('#mg-code-in'), preview = body.querySelector('.mg-code-preview');
		const show = () => { const code = codePrefix() + input.value; preview.textContent = 'thediveclub.org/' + code + '. Its matches take this code and a number: ' + code + '-1, ' + code + '-2.'; };
		input.addEventListener('input', () => {
			const clean = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
			if (clean !== input.value) input.value = clean;
			show();
		});
		input.value = event.short_code || '';
		show();
		openCard('Short code', body, async () => {
			const code = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '');   // as typed, or pasted
			if (code === (event.short_code || '')) return true;   // unchanged: nothing to keep
			if (code.length < 2) { TDC.status(cardEls.status, CODE_SAID.too_short, ''); return false; }
			const kind = LEAGUE ? 'season' : 'tournament';   // a season's code is its league's (tdc_short_code_status and tdc_set_short_code find it)
			const { data, error } = await supabaseClient.rpc('tdc_short_code_status', { p_kind: kind, p_id: CID, p_code: code });
			if (error) { TDC.showSupabaseError(AREA, error, cardEls.status); return false; }
			if (data !== 'available' && data !== 'yours') { TDC.status(cardEls.status, CODE_SAID[data] || 'That code cannot be used. Try another.', ''); return false; }
			return write(cardEls.status, () => call('tdc_set_short_code', { p_kind: kind, p_id: CID, p_code: code }));
		});
	}
	function qrCard() {
		const body = div(''), code = node('div', 'mg-card-qr');
		code.append(TDCCredits.qrSvg(qrLink()));
		body.append(code);
		// Share (8 Dec; new-ui.md §6: "Share on the QR card"). Since 10 Dec a
		// picture of the event with a message carrying its short link (UV: "the
		// share button on the QR code needs to output an image (styled with site
		// theme) and should include a message with the short link to the event";
		// parts/share-picture.js). Made as the card opens, the dots on Share
		// meanwhile, so a tap shares it at once: a phone shares only straight
		// after a tap. One that could not be made is tried again on the tap.
		let makeShare = null;
		if (CID) {
			const share = node('button', 'btn btn-secondary mg-card-qr-share', 'Share');
			share.type = 'button';
			let made = null, making = null;
			const start = () => {
				making = Promise.resolve().then(() => TDCSharePicture.make(shareWhat())).then((file) => { made = { file, text: shareMessage() }; });
				making.catch(() => { making = null; });
				return making;
			};
			const fail = (e) => TDC.error(AREA, 'the picture to share could not be made.', e, cardEls.status);
			makeShare = () => TDC.busy(share, start(), cardEls.status).catch(fail);
			share.addEventListener('click', async () => {
				if (!made) {
					try { await TDC.busy(share, making || start(), cardEls.status); }
					catch (e) { fail(e); return; }
				}
				await TDCSharePicture.give(made.file, made.text, { area: AREA, status: cardEls.status });
			});
			body.append(share);
		}
		// The tournament on a TV (UV, 7 Dec: "allow user to open from the QR code
		// pop-up"): the TV page's link under the code, for everybody who may see
		// the tournament, as the follow page was any signed-in account's
		// (docs/systems/competition.md, "The TV page"). A league season's too
		// since 8 Dec (new-ui.md §6: one follow page for both)
		if (CID) {
			const tv = node('a', 'btn btn-secondary mg-card-qr-tv', 'Open the TV page');
			tv.href = TV_PAGE + '?c=' + encodeURIComponent(CID);
			body.append(tv, node('p', 'hint mg-card-qr-said', 'For a screen at the venue: ' + (LEAGUE ? 'the night’s matches' : 'the draw') + ', and how players get to their match.'));
		}
		body.tdcFree = true;   // everybody's
		openCard('QR code', body, null);
		if (makeShare) makeShare();   // on the screen now, so the dots can show on Share
	}
	// What the picture to share shows (parts/share-picture.js): the banner's
	// view, the page's tiles, the QR's link, and the QR box's heading in the
	// TV page's words and colours (competition-tv.js, howFor), except that its
	// code always opens this page: "Scan to enter" (yellow) while players may put
	// themselves down, "Scan for the draw" (yellow) under way, "Scan for the
	// results" finished, else "Scan for the tournament" (Claude's: for a league
	// season, "Scan for the league")
	const SELF_ENTRY = { interested: true, self_confirm: true };
	function shareWhat() {
		const view = bannerView(), status = view.status;
		const how = LEAGUE ? ['Scan for the league', 'done']
			: status === 'in_progress' ? ['Scan for the draw', 'live']
				: status === 'complete' ? ['Scan for the results', 'finished']
					: status === 'open' && SELF_ENTRY[event.entry_mode] ? ['Scan to enter', 'open']
						: ['Scan for the tournament', 'done'];
		if (TDCDemo.on) return { view, tiles: document.getElementById('mg-rules'), link: qrLink(), demo: true, head: 'Scan for The Dive Club', tone: 'done', name: event.name || what(), area: AREA, status: cardEls.status };
		return { view, tiles: document.getElementById('mg-rules'), link: qrLink(), prize: LEAGUE ? '' : TDCPrize.line(prizeNow()), head: how[0], tone: how[1], name: event.name || what(), area: AREA, status: cardEls.status };
	}
	// The message sent with it, a line each, a missing one left out, as the
	// scoresheet's (UV, 19 Nov), its last line the short link:
	//   34K Size-To-Size Comp
	//   Saturday, 12 December 2026 · 11:00
	//   Basil's Billiards Pool Lounge
	//   https://thediveclub.org/T-BBPLS2S
	function shareMessage() {
		const when = LEAGUE ? seasonLine()
			: event.date ? TDC.when.full(event.date) + (event.time ? ' · ' + event.time : '') : '';
		const series = LEAGUE ? event.season : event.season || '';
		return [(TDCDemo.on ? 'Demo: ' : '') + (event.name || ''), series, when, event.venues.map((v) => v.name).join(', '), qrLink()].filter(Boolean).join('\n');
	}
	// The TV page (/competition/tv/; competition-tv.js) is this page laid out
	// for a TV, drawn by this script: after every drawing it is told what the
	// banner shows, so it draws its own side from the same view. Nobody
	// listens on the tournament page itself
	const TV_PAGE = '/competition/tv/';
	function tellDrawn() {
		if (!CID) return;
		let detail;
		// A league season too (8 Dec, new-ui.md §6: one follow page for both): its
		// banner's view, how many a side and the night whose matches are drawn
		try {
			if (LEAGUE) { const n = nightByKey(chosenNight); detail = { league: true, view: bannerView(), cid: CID, entryMode: event.entry_mode, teamSize: event.team_size, night: n ? nightWords(n) : '' }; }
			else detail = { view: bannerView(), cid: CID, entryMode: event.entry_mode, league: false };
		}
		catch (e) { TDC.error(AREA, 'the page could not say what it drew, so a TV page shows its side as it last was.', e, statusEl); return; }
		document.dispatchEvent(new CustomEvent('tdc-competition-drawn', { detail }));
	}

	/* ---------- The status (UV, 4 Dec) ----------
	   "Status badge should live in the event picture column in the banner
	   (below event pic). Clicking on status should open pop-up to set new
	   status": the site's badge (.badge, coloured as the tournaments' history
	   colours a status, tournament-history.js) under the picture, in the
	   poster's words (TDCPosterWords.STATUS). Its card: Automatic, then each
	   status (UV, 4 Dec, on the panel), as a tournament's Settings tab offers
	   them: Automatic is the database's (tdc_tournament_status;
	   docs/systems/tournaments.md, "Tournament status"), the card saying what
	   it would be now. Kept on Save (tdc_update_tournament: a status set by
	   hand, or Automatic again). */
	const STATUS_WORDS = TDCParts.STATUS_WORDS;   // the badge itself: TDCParts.statusBadge
	// What Automatic says now, and the status as it stands: the database's
	// (tdc_tournament_status, in the view), never worked out here
	const workedOut = () => event.would_be || 'draft';
	const statusNow = () => event.status_now || 'draft';
	// The status the badge shows (TDCBanner.draw)
	const statusShown = () => statusNow();
	// Visible to public, over the status on the Status card (UV, 15 Dec; it was an entry setting), a
	// tournament's and a league's alike: { box, changes() } kept with the status on its Save. It means
	// public (UV, 11 Dec): on everyone's list, signed out too
	function publicCard() {
		const pub = switchCard('listed', 'mg-set-listed', 'Visible to public', 'mg-set-listed'), box = TDCRuleTree.levels('', [{ top: pub }]);
		const on = pub.querySelector('#mg-set-listed'), paint = () => TDCRuleTree.paint(box, () => on.checked, () => RUNS && !viewing);
		box.classList.add('mg-entry-set', 'mg-status-public');
		pub.querySelector('.mg-set-listed-hint').textContent = 'On, it is on everyone’s list of leagues and tournaments, and anyone with the link can open it without signing in. Off, it is listed only for the people running it and its players, and people sign in first.';
		on.checked = !!event.listed;
		on.addEventListener('change', paint);
		paint();
		return { box, changes: () => (on.checked === !!event.listed ? {} : { listed: on.checked }) };
	}
	function statusCard() {
		if (LEAGUE) { leagueStatusCard(); return; }
		let picked = STATUS_WORDS[event.status] ? event.status : 'auto';
		// The table picks the status (UV, 10 Dec: "Table replaces buttons"): a
		// tap on a column sets it by hand. Automatic has no column, so it is the
		// site's switch above it (Claude's): a tap on a column turns it off, the
		// switch on leaves no column chosen. Kept on the card's Save, as before.
		// Cancelled is the button under it (cancelBox)
		const body = div('<div class="field field-beside mg-status-auto"><label for="mg-status-auto">Automatic</label><input type="checkbox" id="mg-status-auto"></div>' +
			'<p class="hint mg-status-now"></p>' + statusTable(statusNow()) + STATUS_NOTES);
		body.querySelector('.mg-status-now').textContent = 'Now: ' + STATUS_WORDS[workedOut()] + '. Or tap a status in the table to set it yourself.';
		const pub = publicCard();
		body.prepend(pub.box);
		const auto = body.querySelector('#mg-status-auto');
		const table = body.querySelector('.mg-status-table');
		if (RUNS && !viewing && CID) table.after(cancelBox());
		const mark = () => {
			auto.checked = picked === 'auto';
			table.querySelectorAll('[data-col]').forEach((c) => c.classList.toggle('is-picked', c.dataset.col === picked));
			table.querySelectorAll('thead [data-col]').forEach((h) => h.setAttribute('aria-pressed', h.dataset.col === picked ? 'true' : 'false'));
		};
		const pick = (key) => { picked = key; mark(); };
		table.addEventListener('click', (e) => { const c = e.target.closest('[data-col]'); if (c) pick(c.dataset.col); });
		table.addEventListener('keydown', (e) => { const c = e.target.closest('thead [data-col]'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(c.dataset.col); } });
		// Automatic off: the status in force now, held by hand
		auto.addEventListener('change', () => pick(auto.checked ? 'auto' : statusNow()));
		mark();
		// Finished locks every card but this one, the way out, for whoever runs
		// it (UV, 10 Dec: "everything locked as is. Director can change status
		// at any time manually")
		if (RUNS && !viewing) body.tdcFree = true;
		// Delete (UV, 29 Nov, kept: plan §8.0 b): the site owner only
		// (tdc_may_delete_tournament), the name typed to confirm, refused with
		// ranked matches as today (tdc_delete_tournament); then the page is the
		// blank tournament
		if (RUNS && !viewing && CID) {
			const del = node('button', 'btn btn-danger btn-sm mg-delete', 'Delete this tournament');
			del.type = 'button';
			del.hidden = true;
			// The dots where Delete will be, while the database says whether you may (UV, 9 Dec)
			const spot = node('span', 'tdc-wait-spot');
			const may = Promise.resolve(rpc('tdc_may_delete_tournament', { p_tournament_id: CID }));
			may.then(({ data, error }) => {
				spot.remove();
				if (error) { TDC.showSupabaseError(AREA, error, cardEls.status); return; }
				TDC.cardResize(cardDlg, () => { del.hidden = !data; });
			});
			requestAnimationFrame(() => { if (spot.isConnected) TDC.busy(spot, may, cardEls.status); });
			body.append(spot);
			del.addEventListener('click', () => TDC.busy(del, (async () => {
				const typed = prompt('Delete this tournament? Its settings, players, draw and scores go, and it cannot be brought back.\n\nType its name to confirm: ' + event.name);
				if (typed == null) return;
				if (typed.trim() !== event.name.trim()) { TDC.status(cardEls.status, 'The name did not match, so nothing was deleted.', ''); return; }
				const picture = event.picture_path;
				const { error } = await rpc('tdc_delete_tournament', { p_tournament_id: CID });
				if (error) { TDC.showSupabaseError(AREA, error, cardEls.status); return; }
				if (picture) {
					const { error: picErr } = await supabaseClient.storage.from(PICTURE_BUCKET).remove([picture]);
					if (picErr) console.error('[' + AREA + '] the deleted tournament’s picture could not be deleted; it only takes up room.', picErr);
				}
				location.replace(location.pathname + '?deleted=1');
			})(), cardEls.status));
			body.append(del);
		}
		if (CAN_RUN && !viewing && CID) body.append(asPlayerRow());   // the way back too, while it is seen as a player: the switch stays live on the locked card
		openCard('Status', body, () => commit(Object.assign({ status: picked }, pub.changes()), cardEls.status));
	}
	// Cancel, or Uncancel once cancelled (UV, 11 Dec, ui-list 340: "cancel should
	// be a button, with name confirmation rather than a toggle. Uncancel should be
	// shown when the event is cancelled"), under the Status table for whoever runs
	// it. Cancel asks for the name typed, as Delete does, then acts at once, no
	// Save (Claude's); Uncancel asks, then sets Automatic, so it reads from where
	// it stands. The database gives the payments back and tells everyone
	// (20261212074050; docs/systems/notifications.md). Payments made on the site
	// go back the moment it is cancelled (UV, 11 Dec): said over the button and in
	// the question while there are any
	function cancelBox() {
		const off = statusNow() === 'cancelled';
		const onSite = PAYMENTS ? (PAYMENTS.paid_on_site || []).length + (PAYMENTS.buy_ins_paid_on_site || []).length : 0;
		const back = !onSite ? '' : onSite === 1 ? ' 1 payment made on the site goes back as credits at once.' : ' ' + onSite + ' payments made on the site go back as credits at once.';
		const box = node('div', 'mg-status-cancel');
		const b = node('button', 'btn btn-sm ' + (off ? 'btn-secondary mg-uncancel' : 'btn-danger mg-cancel'), off ? 'Uncancel this tournament' : 'Cancel this tournament');
		b.type = 'button';
		b.addEventListener('click', () => TDC.busy(b, (async () => {
			if (off) {
				if (!confirm('Uncancel this tournament?\n\nIt goes back to Automatic, and everyone on its list is told it is back on.')) return;
			} else {
				const typed = prompt('Cancel this tournament? It locks as it is, as Finished.' + back + '\n\nType its name to confirm: ' + event.name);
				if (typed == null) return;
				if (typed.trim() !== event.name.trim()) { TDC.status(cardEls.status, 'The name did not match, so nothing was cancelled.', ''); return; }
			}
			if (await commit({ status: off ? 'auto' : 'cancelled' }, cardEls.status)) TDCCard.close();
		})(), cardEls.status));
		box.append(node('p', 'hint mg-status-cancel-said', off ? 'Cancelled, and locked as it is.' : 'Cancelling locks it as it is, as Finished.' + back), b);
		return box;
	}
	// See it as a player: the site's switch, acting at once (how the page is
	// looked at, kept in this browser as the views are, not a setting of the
	// tournament's, so no Save). The tournament is read again as whoever now
	// looks, every part drawn from it, and the card closed
	function asPlayerRow() {
		const row = div('<div class="field field-beside"><label for="mg-as-player">See it as a player</label><input type="checkbox" id="mg-as-player"></div>');
		row.className = 'mg-as-player';
		const input = row.querySelector('input');
		input.checked = asPlayer;
		input.addEventListener('change', () => TDC.busy(input, setAsPlayer(input.checked), cardEls.status));
		row.append(demoRow());
		return row;
	}
	// Demo mode, under it (UV, 13 Dec: "a toggle below the 'see it as a player'
	// toggle, where user can switch into demo mode and no further change is saved.
	// Reload to disable demo mode"; scripts/demo.js): for whoever runs the event.
	// Off reads the page again, as it really is
	function demoRow() {
		const row = div('<div class="field field-beside"><label for="mg-demo">Demo mode</label><input type="checkbox" id="mg-demo"></div><p class="hint">Nothing you do from here is saved, on its scorecards too, and nobody is told. Reload the page to go back.</p>');
		row.className = 'mg-demo';
		const input = row.querySelector('input');
		input.checked = TDCDemo.on;
		input.addEventListener('change', () => {
			if (!input.checked) { TDCDemo.end(); return; }
			TDC.busy(input, TDCDemo.start(CID).then(() => TDCCard.close(), (e) => { input.checked = false; TDC.showSupabaseError(AREA, e, cardEls.status); }), cardEls.status);
		});
		return row;
	}
	async function setAsPlayer(on) {
		asPlayer = !!on;
		try { if (asPlayer) localStorage.setItem(AS_PLAYER_STORE, '1'); else localStorage.removeItem(AS_PLAYER_STORE); }
		catch (e) { TDC.error(AREA, 'the choice could not be kept in this browser; it holds until the page is left.', e, statusEl); }
		const onCard = !!(cardDlg && cardDlg.open);
		const ok = await refresh(onCard ? cardEls.status : statusEl);
		showSeenAs();
		if (ok && onCard) TDCCard.close();
	}
	// The pill over the page while it is seen as a player (the message pill,
	// parts/common.js; new-ui.md §2: a notice is a message pill), with the way back
	function showSeenAs() {
		const pill = document.getElementById('mg-seen-as');
		if (!pill) return;
		const on = asPlayer && CAN_RUN && !!CID;
		if (on) {
			const back = node('button', 'btn btn-secondary btn-sm mg-seen-as-back', 'Run it again');
			back.type = 'button';
			back.addEventListener('click', () => TDC.busy(back, setAsPlayer(false), statusEl));
			TDCParts.message(pill, 'Seeing it as a player', { buttons: [back] });
		} else if (pill.classList.contains('mg-msg')) TDCParts.message(pill, '');
		pill.hidden = !on;
	}

	/* ---------- What can be tapped, shown once (new-ui.md §4, §7 item 5; 7 Dec) ----------
	   The page shows nothing for whoever runs it alone (in-place-editing.md rule
	   3), so nothing on it says what opens a card. For whoever runs it, each
	   part that opens one shows a green outline that pulses once as the page
	   opens (parts.css, .mg-tap-cue): the banner's parts, the tiles, the places,
	   the lists, the draw's round names and matches, the draw's own card (Run
	   the draw) and the tables'. A part drawn again while it runs joins it where
	   the others are, so nothing pulses twice. With less motion the outline
	   stands for the same time and goes. Nothing for anyone else, or while it
	   is seen as a player. The page's own box keeps how many were shown
	   (data-tap-cue), for the page check. */
	const TAP_PARTS = ['.mg-sport.is-banner .mg-status', '.mg-sport.is-banner .mg-pic', '.mg-sport.is-banner .mg-event', '.mg-sport.is-banner .mg-series', '.mg-sport.is-banner .mg-when',
		'.mg-sport.is-banner .mg-venue', '.mg-sport.is-banner .mg-directors', '.mg-sport.is-banner .mg-qr', '.mg-sport.is-banner .mg-code',
		'#mg-rules .mg-rule', '#mg-entities .mg-places', '#mg-entities .mg-entity-list', '#mg-matches', '#mg-matches .mg-round-head', '#mg-matches .mg-match:not(.is-bye)',
		'#mg-table-list'].join(', ');
	const CUE_MS = 1600;   // as the animation (parts.css, mg-tap-cue)
	let cueFrom = 0;
	function cueTaps() {
		if (!cueFrom) return;
		const gone = performance.now() - cueFrom;
		if (gone >= CUE_MS || !RUNS) {
			cueFrom = 0;
			document.querySelectorAll('.mg-tap-cue').forEach((el) => { el.classList.remove('mg-tap-cue', 'is-still'); el.style.animationDelay = ''; });
			return;
		}
		const still = lessMotion();
		for (const el of document.querySelectorAll(TAP_PARTS)) {
			if (el.classList.contains('mg-tap-cue') || !el.getClientRects().length) continue;
			el.style.animationDelay = '-' + Math.round(gone) + 'ms';   // in step with the parts already showing
			el.classList.add('mg-tap-cue');
			if (still) el.classList.add('is-still');
		}
	}
	// An arrow either side of the banner to the event before and after, where an import split one
	// CueScore event into several (a team round robin, then the round where each team played
	// itself; UV, 19 Dec: "Put arrows on either side of the event banners to allow user to switch
	// between events where we split events"). Only where there is one that way (Claude's). On this
	// page only: the TV has none
	async function splitArrows() {
		const step = document.getElementById('mg-sport-step');
		if (!step || !step.parentNode.classList.contains('mg-page')) return;
		step.querySelectorAll('.mg-split-arrow').forEach((a) => a.remove());
		if (!CID || !CUESCORE || LEAGUE) return;
		const { data, error } = await supabaseClient.rpc('tdc_split_events', { p_competition_id: CID });
		if (error) { TDC.showSupabaseError(AREA, error, statusEl); return; }
		const list = data || [], at = list.findIndex((x) => x.id === CID);
		if (list.length < 2 || at < 0) return;
		const arrow = (to, side) => {
			const a = node('a', 'mg-split-arrow is-' + side);
			a.href = '/competition/?c=' + encodeURIComponent(to.id);
			a.setAttribute('aria-label', (side === 'prev' ? 'Before it: ' : 'After it: ') + to.name);
			a.title = to.name;
			a.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="' + (side === 'prev' ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7') + '"/></svg>');
			return a;
		};
		if (at > 0) step.append(arrow(list[at - 1], 'prev'));
		if (at < list.length - 1) step.append(arrow(list[at + 1], 'next'));
	}
	function showTaps() {
		const root = document.querySelector('.mg-page');
		if (locked()) { if (root) delete root.dataset.tapCue; return; }
		cueFrom = performance.now();
		cueTaps();
		if (root) root.dataset.tapCue = String(document.querySelectorAll('.mg-tap-cue').length);
		setTimeout(cueTaps, CUE_MS + 40);
	}

	/* ---------- The win condition (UV, 4 Dec) ----------
	   First a row of the site's win conditions (TDCMatchDef.WIN_CONDITION, their
	   names and order), the chosen one with a grey line round it ("a grey outline
	   should be around selected format"); since 4 Dec in a pop-up card behind one
	   card on the page ("transfer the three sections ... to pop-up cards"). The
	   card as UV laid it out (4 Dec): "above the cards for each win type, add in a
	   table where you list each win type and each column will be: Frames | Min |
	   Max | Win | Time", given as Race To 5 | 5 | 9 | 5 | X, Best Of 5 | 3 | 5 | 3
	   | X, Fixed 5 | 5 | 5 | 3 | X, Timed 5 | X | 9 | 5 | 45m, Free Play
	   "Infinity on all"; "below the table, we will have the win types in a row
	   where you can click on a win type to select"; "below the type selectors, we
	   have the numeric input for "frames" with the label updated to match the
	   selected type"; "if timed is selected, then show the match time input above
	   the frames input". So one number, the frames (the match's
	   win_condition_target, TDCMatchDef.SETTINGS, 1 to 50), read by each win
	   condition its own way, the table showing every one for the number as it is
	   stepped: a race to n takes n to 2n - 1 frames and is won at n; best of n,
	   floor(n / 2) + 1 to n, won at floor(n / 2) + 1; n fixed frames, all n, won at
	   floor(n / 2) + 1 (fewer can draw: docs/systems/matches.md, "matchWinner()
	   and matchOver()"); timed a race to n against the clock, so no least, as the
	   clock can end it first; free play none of them. The match time is the
	   site's match clock (max_match_minutes, in minutes). The frames may be 0
	   (UV, 4 Dec: "Setting "frames" to zero should set: Race To & fixed frames:
	   *all - / Timed: inf, -, inf, inf, 45m"): nothing for a race, best of
	   (Claude's, as a race's) or fixed frames, and timed only its clock, its
	   frames unlimited. So from 0, not the match setting's 1. */
	// The table, its numbers' limits and the card's controls are the shared
	// part's since 7 Dec (parts/rule-cards.js, TDCRuleCards), so the match page
	// opens the same cards
	const { FRAMES_MIN, FRAMES_MAX, CLOCK_SETTING, CLOCK_MIN, CLOCK_MAX, CLOCK_START, winControls } = TDCRuleCards;
	const NUMBERLESS = TDCFields.NUMBERLESS;   // no frames to set
	const INFINITY = TDCFields.INFINITY;
	// What the page's card shows: the frames (the infinity sign for free play), and
	// under it the name, a timed match's minutes after it
	// (parts/fields.js)
	// A tournament whose teams play as individuals has one win condition, its team
	// size's: everybody on one team plays everybody on the other once, and the
	// most frames wins (*Claude's*, 13 Dec; private.tdc_rules_for_round says the
	// same). The race kept on the tournament is back once it plays otherwise
	const everyFrame = () => !LEAGUE && event.team_size > 1 && event.play === 'singles';
	const everyFrameSaid = () => { const n = event.team_size; return 'Every player plays everybody on the other team once: ' + vs(n) + ' is ' + n * n + ' frames, and the team with the most wins. It follows the team size.'; };
	const everyFramePage = () => { const page = div(''); page.append(node('p', 'hint mg-every-frame', everyFrameSaid())); return page; };
	const winRule = () => (everyFrame() ? { win_type: 'fixed_frames', target: event.team_size * event.team_size, minutes: event.minutes }
		: { win_type: event.win_type, target: event.target, minutes: event.minutes });
	const winPicture = () => TDCFields.winPicture(winRule());
	const winWords = () => TDCFields.winWords(winRule());
	// The pop-up card: the table to choose from, its numbers, then Draws and
	// Timing (TDCRuleCards.win, parts/rule-cards.js, where each is described).
	// Nothing is kept until Save, as on every card.
	function winCard() {
		if (everyFrame()) { openCard(LABEL.win, everyFramePage(), null); return; }
		const c = TDCRuleCards.win(event);
		openCard(LABEL.win, c.body, () => {
			const changes = c.read();
			if (!changes) return false;
			return commit(changes, cardEls.status);
		});
		saidUnknown(['on_time_expiry']);
	}

	/* ---------- The disciplines (UV, 4 Dec) ----------
	   "below the stage, create a "card" with no outline. On the card, an icon:
	   triangle with 15 dots for balls (half in solid green, half as dot outlines,
	   8-ball as grey dot. Below, a text for name. Then, create cards for each
	   discipline and let all discipline cards sit in a row. 9-ball and 10 ball
	   have different racks to 8-ball and black-ball": a card for each of the
	   site's disciplines (TDCMatchDef.DISCIPLINE: its names and its order), all in
	   one row under the banner, each its rack drawn over its name. A rack is its
	   balls in their frame, apex up, row by row: s a ball in solid green, o a ball
	   drawn as its outline, g the ball the game is won on, grey. 8-ball and
	   blackball share the fifteen-ball triangle, always as UV set it (4 Dec: "for
	   8-ball and black-ball, the rack should always be: A / AB / B8A / ABAB /
	   BAABA", then "B on first ball"), A solid and B an outline, seven of each,
	   the 8 (the black) grey; 9-ball is its
	   diamond, the 9 in the middle; 10-ball its four-row triangle, the 10 in the
	   middle of the third row. The 9 and the 10 grey as the 8 is (Claude's, from
	   UV's 8-ball), every other ball solid (UV, 4 Dec: "For 9 and 10 ball, show
	   all as filled dots excapt the current grey dot"). Since 4 Dec the row is in
	   its pop-up card (disciplineCard), the page showing only the chosen one
	   (drawRules). */
	const rackSvg = TDCFields.rackSvg, rackOf = TDCFields.rackOf;   // the racks are drawn by parts/fields.js
	// The pop-up card (UV, 4 Dec: "transfer the three sections ... to pop-up
	// cards"): the disciplines' cards in their row, as they were on the page. Each
	// a button: tapped, it is the one chosen, with a green line round it, and one
	// the pointer is over a grey one (UV, 4 Dec: "Add a green outline to the
	// selected discipline (8-ball by default) and use a grey outline for hover").
	// Kept on Save, as on every card. No dots: a tap waits on nothing.
	function disciplineCard() {
		// The racks in their row, then Breaks whole (TDCRuleCards.discipline, parts/rule-cards.js)
		const c = TDCRuleCards.discipline(event);
		openCard(LABEL.discipline, c.body, () => commit(c.read(), cardEls.status));
		saidUnknown(['break_determination']);
	}

	// The match rules (UV, 5 Dec): Breaks on the Discipline card, Draws and
	// Timing on the Win condition card, each drawn as the bracket is. The tree
	// and its three trees are a shared part since 7 Dec (parts/rule-tree.js,
	// docs/design/new-ui.md §3.8), drawn here as before; what each does is said
	// there. Kept with the discipline on Save, in the tournament's rules
	// (tbl_tournaments.rules).
	const { SHOT_KEYS, draws: levelRules, shotWrong } = TDCRuleTree;
	// A rule kept as a value its tree has no choice for is said on the card as
	// it opens, never put right quietly (CLAUDE.md §1): the tree then lights
	// nothing for it, and Save keeps what is chosen there
	const RULE_CHOICES = { break_determination: TDCMatchDef.BREAK_DETERMINATION, on_time_expiry: TDCMatchDef.TIME_EXPIRY, score_entry_mode: TDCMatchDef.SCORE_ENTRY, approval_mode: TDCMatchDef.APPROVAL };
	const RULE_LABEL = (k) => (TDCMatchDef.SETTINGS.find((x) => x.key === k) || { label: k }).label;
	function saidUnknown(keys) {
		const bad = keys.filter((k) => !Object.prototype.hasOwnProperty.call(RULE_CHOICES[k], event[k]));
		if (bad.length) TDC.error(AREA, 'this tournament’s ' + bad.map((k) => RULE_LABEL(k) + ' is "' + event[k] + '"').join(' and ') + ', which the card has no choice for. Saving the card keeps what is chosen on it.', null, cardEls.status);
		return bad.length;
	}

	/* ---------- The format (UV, 4 Dec) ----------
	   "below the discipline cards, create a full-width card which will be for the
	   format. top right in the card: a drop down to select format. In the main
	   part of the card, show, in simple grey, a bracket preview view of the format
	   (like the tournament bracket or the league round-robin style tables)": the
	   card the page's width with a grey line round it (as the Co-ordinators
	   card's adding; Claude's), the format at its top right in the site's
	   drop-down, and under it the format drawn small, grey lines only (formatSvg).
	   The formats are a tournament's, named as the new tournament page names them
	   (tournament-new.js, FORMAT; the site keeps no one list of them yet), single
	   elimination first, its club-night default. A choice is kept at once. */
	// The formats the Format card offers (TDCCompetitionDef, competition-settings.js): Swiss off the list for now (UV, 4 Dec)
	const FORMAT = TDCCompetitionDef.offered('format');
	const formatSvg = TDCFields.formatDrawing;   // each format drawn small in grey (parts/fields.js)
	// How winners move between rounds (UV, 4 Dec: "progression rule will be set
	// in the format pop-up"), worded as the old New Tournament page worded it
	// ("Moving between rounds"; the page forwards here since 5 Dec)
	const PROGRESSION = TDCCompetitionDef.PROGRESSION;
	// Whether a match starts by itself once both its players are known (UV,
	// 4 Dec: "The matches start on their own setting should also be in the
	// format card pop-up"): the live draw's rule of 2 Dec (tournaments.md, "A
	// match starts when a result gives it both players"), there always on with
	// winners advancing automatically, here a switch, on by default (Claude's),
	// and wider (arrivals).
	// Shown only with winners advancing automatically: under manual nothing
	// starts by itself on the live site.
	const autoStart = () => event.progression !== 'manual' && event.auto_start !== false;
	// Each format's own settings, as Settings › Format has them (tournament
	// settings.html, tournament-settings.js hints), on this card as every
	// setting is on the card of what it changes (UV, 4 Dec: "Include all formats
	// in the implementation"; design in-place-editing.md §1.4): third place for a
	// single knockout; how often each pair meets; the groups and how many come
	// through; a table's top players into a knockout; Swiss rounds; the
	// knockout's own format; the grand-final reset for a double knockout. Words
	// and limits the live page's. A blank number is the live page's default:
	// a group for every four players, no knockout, enough Swiss rounds.
	const KO_FORMAT = { single_elimination: 'Single elimination', double_elimination: 'Double elimination' };
	const MEETINGS = { 1: 'Once', 2: 'Twice (home and away)', 3: 'Three times', 4: 'Four times' };
	// How a double knockout ends (UV, 4 Dec: "user should specify: plate event or grand final which will dictate how the brackets are handled"; the Plate for the first round's losers, UV on the panel; with the first full round's after a Prelim, 17 Dec). Made by the database (private.tdc_build_plate).
	const FINISH = { grand_final: 'Double Life', plate: 'Plate' };   // UV, 4 Dec: "Grand final should be renamed to \"Double Life\""
	const LIMIT = { groups: [2, 32], through: [1, 16], knockout_top: [0, 64], swiss_rounds: [1, 20] };
	function formatOptions() {   // the kept ones, put right when kept by an earlier look of the page
		const int = (v, key) => (Number.isInteger(v) && v >= LIMIT[key][0] && v <= LIMIT[key][1] ? v : null);
		return {
			third_place: event.third_place === true,
			grand_final_reset: event.grand_final_reset === true,
			meetings: MEETINGS[event.meetings] ? Number(event.meetings) : 1,
			groups: int(event.groups, 'groups'),
			// 0: groups with no knockout after them, as an import makes them (UV, 19 Dec)
			through: event.through === 0 ? 0 : int(event.through, 'through') || 2,
			knockout_top: int(event.knockout_top, 'knockout_top') || null,
			swiss_rounds: int(event.swiss_rounds, 'swiss_rounds'),
			knockout_format: KO_FORMAT[event.knockout_format] ? event.knockout_format : 'single_elimination',
			de_finish: FINISH[event.de_finish] ? event.de_finish : 'grand_final',
			mexicano: event.mexicano === true,
			group_names: event.group_names || null
		};
	}
	// The pop-up card (UV, 9 Dec: "Instead of a drop down to select format, use
	// the format previews as buttons like the connector cards in settings pop-ups
	// and then convert the options that go with each format into connected
	// cards"; "Keep the labels under each icon like how we show the settings
	// cards on main page"): the formats as a row of the rule tree's cards, each
	// its grey drawing over its name, the chosen one green; under it, joined to
	// it by lines, the format's own cards (a knockout's after a table under its
	// Top into a knockout, or under the groups; Double Life's reset under Double
	// Life). Then Maximum entrants as preset chips over the squares (UV: "a bar
	// (entrants bar) with preset options above so player can click any option
	// and then can drag the bar to adjust"), the number box beside them past 64
	// (Claude's, as the squares picker has it); then Moving between rounds as two
	// cards, and Matches start on their own one card with no line (UV: "just be
	// a connector card but on off on the card with no connections"), faded while
	// winners are moved by hand (Claude's, UV's go of 9 Dec). UV, later on 9
	// Dec: "The entrants bar max should be set when user clicks the presets.
	// Then they can drag down as needed. So max preset should be 128 instead of
	// 64": a preset sets how many squares the bar has (8 to 128) and the
	// maximum with it, a drag lowers it; a number typed past the bar lengthens
	// it to the preset that holds it. "Moving between rounds and its options
	// should be connector style settings": Matches start on their own joined
	// under Winners advance automatically. The card's draft is st; kept on
	// Save, as on every card.
	const FORMAT_HINT = {
		groups_knockout: 'Groups left blank: one for every four players. Players are shared out by seed: 1 into group A, 2 into B, and back again, so the groups are even.',
		round_robin: 'Top into a knockout left blank: no knockout, the table decides it.',
		swiss: 'Rounds left blank: enough to find a winner (3 for 8 players, 4 for 16). Top into a knockout left blank: no knockout.',
		americano: 'Everybody enters alone. Each round you make puts the players in new pairs, four to a court; anybody past a four sits out, in turn. A player’s points are the games their side wins. Mexicano: from round 2 the table makes the pairs, four at a time down it, first and fourth against second and third.'
	};
	const FINISH_HINT = 'Double Life: the winner of the losers’ side plays the winner of the winners’ side; with Reset, if the player from the losers’ side wins it, they play again, so nobody is out with only one loss. Plate: the main event is a straight knockout, and the players beaten in its first round play a knockout of their own; after a Prelim, those beaten in the first full round join them.';
	// Maximum entrants, the same part on the Format card and on the Players card (UV, 15 Dec: "copied
	// over from the format section as is and should show in both places"): a preset sets the bar's
	// length and the maximum, the squares lower it. The bar at first the smallest preset that holds
	// the kept maximum (32 with no limit: Claude's).
	// { parts: its chips and its squares, value(), wrong() what is wrong or '' }; onChange(v)
	const MAX_CHIPS = [8, 16, 32, 64, 128];
	function maxPart(onChange) {
		let max = event.max_entries || null;
		const chips = TDCRuleTree.choices(MAX_CHIPS.map((n) => [n, String(n), n + ' entrants']).concat([['none', 'No limit']]), true);
		const say = (why) => TDC.status(cardEls.status, why || '', '');
		const scaleFor = (v) => MAX_CHIPS.find((n) => n >= v) || MAX_CHIPS[MAX_CHIPS.length - 1];
		let scale = max == null ? 32 : scaleFor(max);
		const changed = () => {
			chips.querySelectorAll('button[data-value]').forEach((b) => {
				const on = b.dataset.value === (max == null ? 'none' : String(scale));
				b.classList.toggle('is-on', on);
				b.setAttribute('aria-pressed', on ? 'true' : 'false');
			});
			if (onChange) onChange(max);
		};
		const squares = TDCSquares.picker({ label: 'Maximum entrants', min: MAX_MIN, max: MAX_MAX, most: () => scale, value: max, blank: 'No limit', id: 'mg-format-max', say,
			onChange: (v) => {
				max = v;
				if (v != null && v > scale) { scale = scaleFor(v); squares.redraw(); }
				changed();
			} });
		chips.addEventListener('click', (e) => {
			const b = e.target.closest('button[data-value]');
			if (!b || b.disabled) return;
			if (b.dataset.value === 'none') max = null;
			else max = scale = Number(b.dataset.value);
			squares.set(max);
			say('');
			changed();
		});
		changed();
		return {
			parts: [chips, squares.el],
			value: () => (max == null ? null : Number(max)),
			wrong: () => (max == null || (Number.isInteger(Number(max)) && max >= MAX_MIN && max <= MAX_MAX) ? '' : 'Maximum entrants is a whole number from ' + MAX_MIN + ' to ' + MAX_MAX + ', or No limit.')
		};
	}
	function formatCard() {
		const T = TDCRuleTree;
		const o = formatOptions();
		const st = {
			format: event.format, third_place: o.third_place, grand_final_reset: o.grand_final_reset, meetings: o.meetings,
			groups: o.groups == null ? '' : String(o.groups), through: String(o.through),
			knockout_top: o.knockout_top == null ? '' : String(o.knockout_top), swiss_rounds: o.swiss_rounds == null ? '' : String(o.swiss_rounds),
			knockout_format: o.knockout_format, de_finish: o.de_finish, mexicano: o.mexicano,
			progression: PROGRESSION[event.progression] ? event.progression : 'automatic',
			auto_start: event.auto_start !== false
		};
		// Each section its own card, a grey line round it (UV, 9 Dec: "Put each
		// section in the pop-ups in their own card (just an outline)"; parts.css,
		// .cc .mg-breaks), its hint inside it
		const card = div('<div class="mg-format-tree"></div>' +
			'<div class="mg-breaks mg-format-max"><p class="mg-add-head mg-breaks-head">Maximum entrants</p></div>' +
			'<div class="mg-format-moving"></div>');
		card.className = 'mg-format';
		const treeBox = card.querySelector('.mg-format-tree'), hint = node('p', 'hint mg-format-hint');

		// The format's tree: the formats, then its own cards. Every sport's,
		// then its sport's own (TDCMatchDef.SPORTS, formats: padel's Americano)
		const FORMATS = Object.assign({}, FORMAT, Object.fromEntries(((TDCMatchDef.SPORTS[event.sport] || {}).formats || []).map((k) => [k, TDCCompetitionDef.FORMAT[k]])));
		const keys = Object.keys(FORMATS);
		const table = () => st.format === 'round_robin' || st.format === 'groups_knockout' || st.format === 'swiss';
		const koOn = () => st.format === 'groups_knockout' || ((st.format === 'round_robin' || st.format === 'swiss') && Number(st.knockout_top) > 0);
		const koDouble = () => st.format === 'double_elimination' || (koOn() && st.knockout_format === 'double_elimination');
		const choice = (key, words, said) => T.button(key, words, said);
		// A number on its own card: its name over its box, kept in st as typed
		const numCard = (k, name, lo, hi, empty) => {
			const c = div('<label class="mg-break mg-break-num"><span class="mg-break-num-name"></span><input type="number" inputmode="numeric" step="1"></label>').firstElementChild;
			c.dataset.key = k;
			c.querySelector('.mg-break-num-name').textContent = name;
			const input = c.querySelector('input');
			input.min = String(lo);
			input.max = String(hi);
			if (empty) input.placeholder = empty;
			input.value = st[k];
			input.addEventListener('input', () => { st[k] = input.value; paint(); });
			return c;
		};
		// Each pair meets: the squares, 1 to 4, as on a league's Format card
		const meetCard = () => {
			const c = node('div', 'mg-break mg-break-num mg-format-meet');
			c.dataset.key = 'meetings';
			const p = TDCSquares.picker({ label: 'Each pair meets', min: 1, max: 4, value: st.meetings, box: false, onChange: (v) => { st.meetings = v; } });
			c.append(node('span', 'mg-break-num-name', 'Each pair meets'), p.el);
			return c;
		};
		// A knockout's own cards, from column at of the row over them
		const koTail = (at) => {
			if (!koDouble()) return [{ row: [choice('third_place', 'Third-place playoff')], from: at }];
			return [{ row: [T.under(choice('fin:grand_final', 'Double Life'), choice('grand_final_reset', 'Reset', 'Double Life reset')), choice('fin:plate', 'Plate')], from: at }];
		};
		let box = null;
		function drawTree() {
			const formats = keys.map((key) => {
				const b = T.button('fmt:' + key, '', FORMATS[key]);
				b.classList.add('mg-break-drawn', 'mg-format-choice');
				b.innerHTML = '<span class="mg-format-choice-pic" aria-hidden="true">' + formatSvg(key) + '</span>';
				b.append(node('span', 'mg-break-words', FORMATS[key]));
				return b;
			});
			const at = keys.includes(st.format) ? { i: keys.indexOf(st.format), n: keys.length } : null;
			const kinds = () => [choice('ko:single_elimination', 'Single', 'Knockout: single elimination'), choice('ko:double_elimination', 'Double', 'Knockout: double elimination')];
			const koFrom = { i: st.knockout_format === 'double_elimination' ? 1 : 0, n: 2 };
			let parts = [{ row: formats, bare: true }];
			if (st.format === 'single_elimination') parts.push({ row: [choice('third_place', 'Third-place playoff')], from: at });
			else if (st.format === 'double_elimination') parts = parts.concat(koTail(at));
			else if (st.format === 'round_robin') parts = parts.concat([{ row: [meetCard(), numCard('knockout_top', 'Top into a knockout', LIMIT.knockout_top[0], LIMIT.knockout_top[1], 'None')], from: at }, { row: kinds(), from: { i: 1, n: 2 } }], koTail(koFrom));
			else if (st.format === 'swiss') parts = parts.concat([{ row: [numCard('swiss_rounds', 'Rounds', LIMIT.swiss_rounds[0], LIMIT.swiss_rounds[1], 'Auto'), numCard('knockout_top', 'Top into a knockout', LIMIT.knockout_top[0], LIMIT.knockout_top[1], 'None')], from: at }, { row: kinds(), from: { i: 1, n: 2 } }], koTail(koFrom));
			else if (st.format === 'americano') parts.push({ row: [choice('mexicano', 'Mexicano', 'Mexicano: from round 2 the table makes the pairs')], from: at });
			else if (st.format === 'groups_knockout') parts = parts.concat([{ row: [numCard('groups', 'Groups', LIMIT.groups[0], LIMIT.groups[1], 'Auto'), numCard('through', 'Through from each', LIMIT.through[0], LIMIT.through[1]), meetCard()], from: at }, { row: kinds() }], koTail(koFrom));
			box = T.levels('Format', parts);
			box.append(hint);
			treeBox.replaceChildren(box);
			hint.textContent = koDouble() ? FINISH_HINT : FORMAT_HINT[st.format] || '';
			hint.hidden = !hint.textContent;
			paint();
		}
		const isOn = (k) => {
			if (k.startsWith('fmt:')) return st.format === k.slice(4);
			if (k.startsWith('ko:')) return koOn() && st.knockout_format === k.slice(3);
			if (k.startsWith('fin:')) return st.de_finish === k.slice(4);
			if (k === 'grand_final_reset') return st.de_finish === 'grand_final' && st.grand_final_reset;
			if (k === 'third_place') return (!table() || koOn()) && st.third_place;
			if (k === 'knockout_top') return koOn();
			if (k === 'mexicano') return st.mexicano;
			return true;   // a number's card: on while it is open
		};
		const open = (k) => {
			if (k.startsWith('ko:') || k.startsWith('fin:') || k === 'third_place') return !table() || koOn();
			if (k === 'grand_final_reset') return (!table() || koOn()) && st.de_finish === 'grand_final';
			return true;
		};
		function paint() { if (box) T.paint(box, isOn, open); }
		treeBox.addEventListener('click', (e) => {
			const b = e.target.closest('button.mg-break');
			if (!b || b.disabled) return;
			const k = b.dataset.key;
			if (k.startsWith('fmt:')) {
				if (st.format === k.slice(4)) return;
				st.format = k.slice(4);
				TDC.cardResize(cardDlg, drawTree);
			} else if (k.startsWith('ko:')) {
				if (st.knockout_format === k.slice(3)) return;
				st.knockout_format = k.slice(3);
				TDC.cardResize(cardDlg, drawTree);
			} else if (k.startsWith('fin:')) { st.de_finish = k.slice(4); paint(); }
			else { st[k] = !st[k]; paint(); }
		});
		try { drawTree(); }
		catch (e) { TDC.error(AREA, 'the formats could not be drawn.', e, cardEls && cardEls.status); }

		const most = maxPart();
		card.querySelector('.mg-format-max').append(...most.parts);

		// Moving between rounds, then Matches start on their own
		const startOwn = T.button('auto_start', 'Matches start on their own', 'Matches start on their own: once the first round is started from Run the draw, every match starts as soon as both its players are known');
		const moving = T.levels('Moving between rounds', [
			{ row: Object.entries(PROGRESSION).map(([key, words]) => (key === 'automatic' ? T.under(T.button('pr:' + key, words), startOwn) : T.button('pr:' + key, words))), bare: true }
		]);
		const paintMoving = () => T.paint(moving, (k) => (k === 'auto_start' ? st.progression !== 'manual' && st.auto_start : st.progression === k.slice(3)), (k) => k !== 'auto_start' || st.progression !== 'manual');
		moving.addEventListener('click', (e) => {
			const b = e.target.closest('button.mg-break');
			if (!b || b.disabled) return;
			if (b.dataset.key === 'auto_start') st.auto_start = !st.auto_start;
			else st.progression = b.dataset.key.slice(3);
			paintMoving();
		});
		moving.append(node('p', 'hint', 'You can always move anybody by hand, in either setting.'));
		card.querySelector('.mg-format-moving').append(moving);
		paintMoving();

		// A number from the card's draft: blank (null) where blank is allowed, else a whole number in its limits
		const numberOf = (raw, key, blankOk, name) => {
			const v = String(raw == null ? '' : raw).trim();
			if (!v && blankOk) return null;
			const n = Number(v), [lo, hi] = LIMIT[key];
			if (!Number.isInteger(n) || n < lo || n > hi) throw new Error(name + ' must be a whole number from ' + lo + ' to ' + hi + '.');
			return n;
		};
		openCard(LABEL.format, card, () => {
			if (!PROGRESSION[st.progression]) { TDC.status(cardEls.status, 'Choose how winners move between rounds.', ''); return false; }
			if (!FORMATS[st.format]) { TDC.status(cardEls.status, 'Choose a format.', ''); return false; }
			if (most.wrong()) { TDC.status(cardEls.status, most.wrong(), ''); return false; }
			let changes;
			try {
				changes = {
					format: st.format, progression: st.progression, auto_start: st.auto_start, max_entries: most.value(),
					third_place: st.third_place, grand_final_reset: st.grand_final_reset,
					meetings: MEETINGS[st.meetings] ? Number(st.meetings) : 1,
					groups: numberOf(st.groups, 'groups', true, 'Groups'),
					through: numberOf(st.through, 'through', false, 'Through from each group'),
					knockout_top: numberOf(st.knockout_top, 'knockout_top', true, 'Top players into a knockout') || null,
					swiss_rounds: numberOf(st.swiss_rounds, 'swiss_rounds', true, 'Rounds'),
					knockout_format: KO_FORMAT[st.knockout_format] ? st.knockout_format : 'single_elimination',
					de_finish: FINISH[st.de_finish] ? st.de_finish : 'grand_final',
					mexicano: !!st.mexicano
				};
			} catch (e) { TDC.status(cardEls.status, e.message, ''); return false; }
			if (changes.progression === 'manual') delete changes.auto_start;   // shown only with winners moving on automatically
			// Only what changed is sent
			const was = Object.assign({ format: event.format, progression: event.progression, auto_start: event.auto_start !== false, max_entries: event.max_entries || null }, formatOptions());
			for (const k of Object.keys(changes)) if ((changes[k] ?? null) === (was[k] ?? null)) delete changes[k];
			if (!Object.keys(changes).length) return true;
			// The format is fixed once the draw is filled (UV, 10 Dec; the
			// database refuses, tdc_update_tournament, tdc_set_format_options).
			// Once a round is started it stays fixed: Clear to start first. Before
			// that a change clears the draw, asked (UV, 4 Dec: "We should show a
			// warning when changing formats"), and the draw waits for Run the draw
			const SHAPE = ['format', 'meetings', 'groups', 'through', 'knockout_top', 'swiss_rounds', 'knockout_format', 'third_place', 'grand_final_reset', 'de_finish'];
			if (SHAPE.some((k) => k in changes) && FIX.size) {
				if (playStarted()) { TDC.status(cardEls.status, 'The first round has started, so the format is fixed. Clear to start, on Run the draw, then change it.', ''); return false; }
				if (!confirm('Change the format?\n\nThe draw is filled, so it is cleared: the whole draw goes, shuffle and all, and Run the draw makes a new one.')) return false;
				return write(cardEls.status, async () => {
					await call('tdc_clear_draw', { p_tournament_id: CID, p_detach_matches: false });
				}).then((ok) => ok && commit(changes, cardEls.status)).then(placesAsked);
			}
			return commit(changes, cardEls.status).then(placesAsked);
		});
	}

	/* ---------- The three on the page (UV, 4 Dec) ----------
	   "transfer the three sections we just made (win condition, discipline,
	   format) to pop-up cards and just keep one card per section visible.
	   clicking on the card should bring up the pop-up with the options like we
	   have them on the page now": under the banner a row of three cards, each
	   what is chosen and a tap opening its pop-up card: the win condition's
	   number over its name, the discipline's rack over its name, the format's
	   preview over its name (the look, a picture over its words, Claude's, after
	   the discipline cards'). A fourth, Players, as its card is called (UV, 15 Dec), its picture the
	   team size: two people for one a side, X:X for a team (UV, 4 Dec), "1 vs 1" in grey under
	   them as part of it (UV, 15 Dec; sizePicture, teamCard). */
	function drawRules() {
		// A stored value the page has no words for is said, never put right
		// quietly (CLAUDE.md §1; plan §8.0 b)
		if (!TDCMatchDef.WIN_CONDITION[event.win_type]) throw new Error('the win condition "' + event.win_type + '" has no words to show it by.');
		if (!TDCMatchDef.DISCIPLINE[event.discipline]) throw new Error('the discipline "' + event.discipline + '" has no words to show it by.');
		if (!LEAGUE && !TDCCompetitionDef.FORMAT[event.format]) throw new Error('the format "' + event.format + '" has no words to show it by.');
		if (LEAGUE && !SEASON_FORMAT[event.season_format]) throw new Error('the season format "' + event.season_format + '" has no words to show it by.');
		if (!(Number.isInteger(event.team_size) && event.team_size >= 1 && event.team_size <= TEAM_SIZE.max)) throw new Error('the team size "' + event.team_size + '" is not one the page can show.');
		// A league's format is its season's (new-ui.md §5.2), drawn as the table it adds up to
		// Groups and nobody through (an import's Round 1 alone): groups, drawn as the tables they are
		const groupsOnly = !LEAGUE && event.format === 'groups_knockout' && formatOptions().through === 0;
		const disc = TDCMatchDef.DISCIPLINE[event.discipline], fmt = LEAGUE ? SEASON_FORMAT[event.season_format].name : groupsOnly ? 'Groups' : TDCCompetitionDef.FORMAT[event.format];
		const can = (fn) => (mayOpen() ? fn : null);   // anybody's to open; locked for whoever does not run it (UV, 8 Dec)
		// The tiles (parts/fields.js): picture, the words under it, what a screen reader hears, the card a tap opens
		TDCFields.tiles(document.getElementById('mg-rules'), [
			{ key: 'win', picture: '<span class="mg-rule-number">' + winPicture() + '</span>', words: winWords(),
				said: LABEL.win + ': ' + winWords() + (NUMBERLESS[winRule().win_type] || !winRule().target ? '' : ', ' + winRule().target + ' ' + TDCMatchDef.unitOf({ sport: event.sport }, 2)), open: can(winCard) },
			{ key: 'discipline', picture: rackSvg(rackOf(event.discipline)), words: disc, said: LABEL.discipline + ': ' + disc, open: can(disciplineCard) },
			{ key: 'format', picture: formatSvg(LEAGUE ? SEASON_FORMAT[event.season_format].drawing : groupsOnly ? 'round_robin' : event.format), words: fmt, said: LABEL.format + ': ' + fmt, open: can(LEAGUE ? seasonFormatCard : formatCard) },
			// Its card is Players, the team size and the entry settings (teamCard); a
			// league's its own (leagueTeamSizeCard), the entry settings alone signed
			// out (UV, 15 Dec): the league's rules are read only by someone signed in
			{ key: 'team', picture: '<span class="mg-rule-sized">' + sizePicture(event.team_size) + '<span class="mg-rule-vs">' + vs(event.team_size) + '</span></span>', words: 'Players', said: 'Players: ' + vs(event.team_size), open: can(LEAGUE ? leagueTeamSizeCard : teamCard) }]);
		redrawMatches();
	}

	/* ---------- The players (UV, 4 Dec) ----------
	   "Below the win, discipline and format cards, in a new full width card, we
	   are going to have controls to set players and teams (entities). entities
	   will be shown in a scorecard style (table). One table for each side": the
	   card the page's width, a grey line round it (Claude's), the two tables side
	   by side as a scorecard with a grey line between them, no header rows. On a
	   tournament the two are its Confirmed players and its Interested ones (UV,
	   4 Dec, ui-list item 81; Home and Away come back for creating a match), each
	   headed with its name and how many, as the poster heads them (item A, 4 Dec).
	   A row for each player: "Name | Pic | Rating   Rating | Pic Name. Right
	   aligned for home and left aligned for away" (UV, 4 Dec), Confirmed as home
	   and Interested as away; the picture with the rating a badge on its rim (the
	   profile's, TDCStar.rating, two decimals), the display name and the player's
	   name under it. A withdrawn player is in neither (item 82).

	   The page stays as a player sees it (UV, 4 Dec, item 83: "LD edits in pop-ups
	   and see's what player will see at the end"): nothing on it is there for the
	   director alone, so no empty places and no Add rows, and an empty list reads
	   Nobody yet. A tap on a list opens its card (listCard): its players, a tap on
	   one sliding across to that player's own card (playerPage, Back returning),
	   and adding at its foot, an account searched for or walk-ins pasted, kept at once as on
	   the Co-ordinators card (item D, 4 Dec). Either list opens the one card,
	   Entries (UV, 15 Dec: everyEntry). A player's card: Paid (item 80), and
	   moving them to the other list, withdrawing or removing them (Replace
	   dropped, item E), each kept at once with no Save (UV, 4 Dec).

	   Pairs and teams (UV, 4 Dec: "add a drop down before the search so that we
	   can select between adding an \"entity\" or player. Then when you click on the
	   entity in the card, it should take you to a new page on the pop-up to
	   manage the team"): when the team size is above 1, the list card's adding
	   starts with a drop-down, Player or Team (Pair at a team size of 2); Team
	   makes a team for this tournament by its name (design §3.5: an entity made
	   for one competition; the site has no search of saved teams yet), and its
	   card slides on to it at once (Claude's). A player added then is waiting for
	   a team. A team is a row of its own: on the page its picture and name, its
	   players' names in grey under it; in the card its picture, name and how
	   many players, a tap sliding to its own screen (teamPage), where everything
	   is kept at once (UV, 4 Dec). */
	const TEAM_SIZE = TDCMatchDef.SETTINGS.find((s) => s.key === 'team_size');
	const LISTS = ['interested', 'confirmed'];   // as the page draws them, left to right (UV, 4 Dec: "swap interested and confirmed positions")
	const STATUS_NAME = { confirmed: 'Confirmed', interested: 'Interested', withdrawn: 'Withdrawn' };
	const ENTRIES = 'Entries';   // the one card both lists open (UV, 15 Dec: "Rename the card to entries since we are combining")
	const vs = TDCCompetitionDef.vs;   // a team size (UV, 4 Dec: "show: 1 vs 1, X vs X, etc.")
	const TEAM_NAME_MIN = 2, TEAM_NAME_MAX = 80;   // a team's name, as tbl_entities holds it (design §3.5)
	// The entries, in the order added. A player: { key, kind 'player',
	// player_id (null for a walk-in), walk_in, display_name, full_name,
	// avatar_path, rating (as read when added; null for a walk-in), status
	// (confirmed, interested or withdrawn), paid }; key: the player's id, or one
	// made here for a walk-in. A team: { key, kind 'team', name, picture (null:
	// the team's shield), members: [a person, as a player's fields without
	// status or paid], status, paid }.
	function entriesOf() {
		if ('sides' in event) delete event.sides;   // Home and Away from the earlier look, cleared (Claude's)
		if (!Array.isArray(event.entries)) event.entries = [];
		event.entries.forEach((e) => {
			if (e.kind !== 'team') e.kind = 'player';
			else if (!Array.isArray(e.members)) e.members = [];
		});
		return event.entries;
	}
	const isTeam = (e) => e.kind === 'team';
	const teamWord = () => (event.team_size === 2 ? 'Pair' : 'Team');   // UV, 4 Dec: "Team reads Pair at team size 2"
	const needsName = () => event.play === 'singles';   // a pair playing doubles reads as its two players; one whose players play as individuals has a name, as a team does (a team's scorecard is by name)
	// A team's name as shown: its own, or a pair's players joined (design §3.5: a
	// pair's may be empty and reads "Alice & Bob")
	const entryName = (e) => (!isTeam(e) ? e.display_name : e.name || (e.members.length ? e.members.map((m) => m.display_name).join(' & ') : teamWord()));
	const listOf = (status) => entriesOf().filter((e) => e.status === status);
	// Everybody on the Entries card, in the order they entered, whatever their
	// status is or becomes (UV, 15 Dec: "Clicking on interested or confirmed or
	// withdrawn should keep the player in the same list and the entire list
	// should be ordered by time of input"); those entered in one go, walk-ins
	// pasted together, share a time and go by name. A league's suspended are on
	// it; whoever has only played is not
	const ON_CARD = ['interested', 'confirmed', 'withdrawn', 'suspended'];
	const everyEntry = () => entriesOf().filter((e) => ON_CARD.includes(e.status)).sort((a, b) => {
		const x = a.entered_at || '', y = b.entered_at || '';   // both as the database writes them, so they compare as they stand
		return x < y ? -1 : x > y ? 1 : entryName(a).localeCompare(entryName(b), undefined, { numeric: true, sensitivity: 'base' });
	});
	function enteredRead(rows) {
		if (rows.some((e) => !e.entered_at)) TDC.error(AREA, 'when each person entered was not read, so Entries cannot be put in that order.', null, statusEl);
	}
	const entryByKey = (key) => entriesOf().find((e) => e.key === key) || (LEAGUE && LG.sides && LG.sides.get(key))   // a league fixture's side on no list: a team by its name (layLeague)
		|| (!LEAGUE && PLAYED_FOR && PLAYED_FOR.get(key)) || null;   // a tournament of teams' player, on its Individual table
	// A tournament of teams (or pairs): its players view is the Individual table, as a team league's (UV, 20 Dec)
	const teamTournament = () => !LEAGUE && event.team_size > 1;
	// Players waiting for a team: those entered alone while there are teams
	const waitingPlayers = () => entriesOf().filter((e) => !isTeam(e) && e.status !== 'withdrawn');
	const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
	// Where someone already is, in any status, alone or on a team: { entry,
	// person }, or null. An account by its player, a walk-in by its name (as
	// tdc_add_walk_in_entrants matches them).
	function whereIs(p) {
		const same = (m) => (p.player_id ? m.player_id === p.player_id : m.walk_in && sameName(m.display_name, p.display_name));
		for (const e of entriesOf()) {
			const person = isTeam(e) ? e.members.find(same) : (same(e) ? e : null);
			if (person) return { entry: e, person };
		}
		return null;
	}
	const alreadyIn = (at) => at.person.display_name + (isTeam(at.entry) ? ' is already on ' + entryName(at.entry) + '.' :
		at.entry.status === 'withdrawn' ? ' withdrew: tap Interested or Confirmed beside them on the Entries card to bring them back.' : ' is already ' + at.entry.status + '.');
	// The profile's star and rating, as the profile page works them out
	// (player.js: every finished singles match, TDCStar's defaults, the five
	// league spokes)
	const STAR_SET = TDCStar.defaults(), STAR_SPOKES = TDCStar.LEAGUE_SPOKES;
	const starCounts = (profile) => TDCStar.count(TDCStar.allFrames(profile), STAR_SET.walkovers);
	const ratingOf = (profile) => TDCStar.rating(starCounts(profile), STAR_SET, STAR_SPOKES);
	async function profileOf(id) {
		const { data, error } = await supabaseClient.rpc('tdc_player_profile', { p_player_id: id });
		if (error) throw error;
		if (!data || !data.player) throw new Error('the player\'s profile came back empty.');
		return data;
	}
	const ratingText = (r) => (typeof r === 'number' && isFinite(r) ? r.toFixed(2) : null);
	// Each account's rating read after the page is drawn, a few at a time, the
	// lists drawn again as they come (a rating is counted on read, never
	// stored: plan §8.0 b); signed in only, as the profile is (Q17). Kept
	// across reads (load), so a write does not read them all again.
	let rating = new Map();
	// While they come in, the dots at the players' section's top right (UV, 20
	// Dec): the loading screen has gone by then (TDCLoader.shown)
	async function fillRatings() {
		if (!SIGNED_IN) return;
		const want = entriesOf().filter((e) => e.player_id && !rating.has(e.player_id));
		if (!want.length) return;
		const step = document.getElementById('mg-entities-step');
		const work = readRatings(want);
		if (step && !step.hidden) TDC.busy(TDC.sectionDots(step), work, statusEl);
		return work;
	}
	async function readRatings(want) {
		let failed = 0;
		for (let i = 0; i < want.length; i += 6) {
			await Promise.all(want.slice(i, i + 6).map((e) => profileOf(e.player_id)
				.then((p) => rating.set(e.player_id, ratingOf(p)))
				.catch((err) => { failed++; rating.set(e.player_id, null); console.error('[' + AREA + '] the rating of ' + e.display_name + ' could not be read.', err); })));
			for (const e of entriesOf()) if (e.player_id && rating.has(e.player_id)) e.rating = rating.get(e.player_id);
			try { drawLists(); } catch (e) { TDC.error(AREA, 'the players could not be drawn.', e, statusEl); return; }
		}
		if (failed) TDC.error(AREA, failed + (failed === 1 ? ' player’s rating' : ' players’ ratings') + ' could not be read, so they show none (the console says whose).', null, statusEl);
	}
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
	// A team's picture in the site's team circle: its own, in the team's hexagon
	// as TDC.teamPic draws one (here a picture chosen in this browser, a data:
	// URL, not a path in team-pictures), or the shield
	function teamFace(e) {
		const box = node('span', 'team-pic');
		if (e.picture) {
			const img = node('img');
			img.src = e.picture;
			img.alt = '';
			box.append(TDC.shaped('hexagon', img));
		} else box.append(TDC.teamPic(null));
		return box;
	}
	// An entry's picture on the page: a player's, the rating a badge on its rim
	// (UV, 4 Dec: "let player rating sit like badge on pic instead (in table
	// rows)"); a team's picture
	// and, once paid, a tick in a badge at its top (UV, 4 Dec: "paid should just
	// add a badge with a tick to a player in the players section")
	function entityFace(p) {
		const picBox = node('span', 'mg-entity-face');
		if (p.paid) {
			const tick = node('span', 'mg-entity-paid');
			tick.setAttribute('role', 'img');
			tick.setAttribute('aria-label', 'Paid');
			tick.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
			picBox.append(tick);
		}
		if (isTeam(p) || p.team_side) picBox.append(teamFace(p));   // a league fixture's side that is a team (layTeams)
		else {
			picBox.append(face(p.avatar_path, p.display_name));
			if (ratingText(p.rating)) {
				const badge = node('span', 'mg-entity-badge', ratingText(p.rating));
				badge.setAttribute('aria-label', 'rating ' + ratingText(p.rating));
				picBox.append(badge);
			}
		}
		return picBox;
	}
	// One list on the page: its heading, then a row an entry, or Nobody yet; in
	// the compact view its pictures alone, as many across as fit. The left list
	// is aligned to the line between them and the right one away from it, as a
	// scorecard (side: left or right)
	function listColumn(status, i) {
		// A team league's Confirmed list is its teams, then whoever is on none (leagueTeamRows)
		const teams = teamLeague() && status === 'confirmed', people = teams ? leagueTeamRows() : listOf(status), side = i === 0 ? 'left' : 'right';
		const col = node('div', 'mg-entity-list');
		col.dataset.list = status;
		col.dataset.side = side;
		// The heading is the list's button, for the keyboard; a tap anywhere on the
		// list opens its card (UV, 4 Dec: "clicking on interested list should open a
		// pop-up to manage"), and on a name that card on the player's own screen
		// (UV, 15 Dec)
		// A league gives the names with a name down to whoever runs it alone; anyone
		// else sees how many there are (the view's count), and no row
		const unnamed = LEAGUE && !RUNS && status === 'interested' ? event.interested_count : 0, count = (teams ? listOf(status).length : people.length) || unnamed;
		const open = node('button', 'mg-entity-open', STATUS_NAME[status] + ' ');
		open.type = 'button';
		open.dataset.noDots = '';
		open.append(node('span', 'mg-entity-count', String(count)));   // the count plain, no pill (UV, 4 Dec)
		open.setAttribute('aria-label', STATUS_NAME[status] + ', ' + count + (count === 1 ? ' entry' : ' entries') + '. Manage the list');
		const head = node('h3', 'mg-entity-head');
		head.append(open);
		col.addEventListener('click', (ev) => {
			const row = teams && ev.target.closest('tr[data-team]');
			if (row && SIGNED_IN) { leagueTeamCard(row.dataset.team); return; }   // a team's own card, for anybody signed in
			const entry = ev.target.closest('tr[data-entry]');
			listCard(status, entry && entry.dataset.entry);
		});
		if (compact) {
			const grid = node('ul', 'mg-entity-grid');
			grid.setAttribute('aria-label', STATUS_NAME[status]);
			if (!people.length) grid.append(node('li', 'mg-entity-none', 'Nobody yet'));
			for (const p of people) {
				const cell = node('li', 'mg-entity-cell');
				cell.setAttribute('aria-label', entryName(p) + (!isTeam(p) && ratingText(p.rating) ? ', rating ' + ratingText(p.rating) : '') + (p.paid ? ', paid' : ''));
				cell.append(entityFace(p));
				grid.append(cell);
			}
			col.append(head, grid);
			return col;
		}
		const t = node('table', 'mg-entity-table');
		t.setAttribute('aria-label', STATUS_NAME[status]);
		const body = node('tbody');
		if (!people.length) {
			const tr = node('tr', 'mg-entity-none');
			const td = node('td', '', unnamed ? unnamed + (unnamed === 1 ? ' name down' : ' names down') : 'Nobody yet');
			td.colSpan = 2;
			tr.append(td);
			body.append(tr);
		}
		for (const p of people) {
			const tr = node('tr');
			if (teams && isTeam(p)) tr.dataset.team = p.team_id;
			else tr.dataset.entry = p.key;
			const name = node('td', 'mg-entity-name');
			// Under it, grey: a player's own name when it differs from their display
			// name (UV, 4 Dec: "Display Name / Name"); a team's players (UV, 4 Dec)
			const words = TDCParts.names(entryName(p), isTeam(p) ? p.members.map((m) => m.display_name).join(', ') : under(p, p.away && 'Away'));   // away: a league's player sitting out
			words.firstChild.classList.add('mg-entity-display');
			if (words.children[1]) words.children[1].classList.add('mg-entity-full');
			name.append(words);
			const pic = node('td', 'mg-entity-pic');
			pic.append(entityFace(p));
			const cells = [name, pic];   // the picture towards the line between the lists
			tr.append(...(side === 'right' ? cells.reverse() : cells));
			body.append(tr);
		}
		t.append(body);
		col.append(head, t);
		return col;
	}
	// The compact view (UV, 4 Dec: "at the top of the players section, add a
	// centered toggle for compact view. This should show player pics and ratings
	// only and should organize the pics in the space"; "No label on the toggle.
	// Just an icon"), for 64 players on a phone: the site's switch, centred, its
	// knob three lines for the rows and four squares for the pictures, its label
	// for screen readers alone. Anyone may switch it, as it changes how the lists
	// look and nothing in them; kept in this browser, apart from the tournament
	// (Claude's). Over the standings too, above their heading (UV, 5 Dec: "Add a
	// toggle above the standings heading to switch to compact view"; "compact
	// view should hide the standings table basically and show just player pics
	// and names in columns"): the same switch and choice (standingsView). Built
	// once and put back at each drawing, so a redraw never makes it again under
	// a finger.
	// The players' view (UV, 6 Dec: "add a third position: 1. Entries, 2.
	// Compressed Player List, 3. Standings. Keep the background of the toggle as
	// on always so always green. Show "Entries", "Players" and "Standings" where
	// you just show Standings now"; "a small grey dot inside the toggle ... for
	// each position"): a switch of three places, green throughout, a grey dot at
	// each, the knob on the one shown, its name under it. Entries: the two lists
	// in full; Players: the players in columns, a picture and name each, in the
	// standings' order (standingsView); Standings: the table. Until somebody
	// chooses, Entries before play and Standings once it is under way; a choice
	// is kept in this browser (Claude's). Built once and put back at each
	// drawing, so a redraw never makes it again under a finger.
	const VIEW_STORE = 'tdc.competition.view';
	const VIEWS = [['entries', 'Entries'], ['players', 'Players'], ['standings', 'Standings']];
	const compact = false;   // the lists' own compact grid, given way to Players (listColumn)
	const VIEW_ICON = { entries: 'list', players: 'grid', standings: 'podium' };   // the knob's (ring-status.js)
	let viewPick = null, viewRow = null, viewRing = null;
	try { const v = localStorage.getItem(VIEW_STORE); if (VIEWS.some(([k]) => k === v)) viewPick = v; }
	catch (e) { TDC.error(AREA, 'the view kept in this browser could not be read, so the page chooses.', e, statusEl); }
	const viewNow = () => viewPick || (standingsNow() ? 'standings' : 'entries');
	function viewSwitch() {
		if (!viewRow) {
			// The site's toggle (tdc-switch: its squared knob, set-in track and grey
			// line), three knobs long (UV, 6 Dec: "keep the square style toggle that
			// we had but just extend it"); the knob's icon the view's
			viewRow = node('div', 'mg-view3');
			const sw = node('span', 'tdc-switch has-icons mg-view3-switch');
			sw.setAttribute('role', 'radiogroup');
			sw.setAttribute('aria-label', 'Show');
			const face = node('span', 'tdc-ring'), knob = node('span', 'tdc-switch-knob');
			face.innerHTML = TDCRing.svg();
			knob.append(face);
			sw.append(node('span', 'tdc-switch-track'), knob);
			for (const [key, name] of VIEWS) {
				const stop = node('button', 'mg-view3-stop');
				stop.type = 'button';
				stop.dataset.view = key;
				stop.dataset.noDots = '';
				stop.setAttribute('role', 'radio');
				stop.setAttribute('aria-label', name);
				stop.addEventListener('click', () => {
					viewPick = key;
					try { localStorage.setItem(VIEW_STORE, key); }
					catch (e) { TDC.error(AREA, 'the view could not be kept in this browser; it holds until the page is left.', e, statusEl); }
					drawLists();
				});
				sw.append(stop);
			}
			viewRing = new TDCRing.RingStatus(face, { icons: Object.values(VIEW_ICON), labels: { loading: 'Saving' }, initial: VIEW_ICON[viewNow()] });
			// Its name a tap beside the standings, as the space round them (standingsView)
			const label = node('p', 'mg-view3-name');
			label.addEventListener('click', () => { if (viewNow() === 'entries') return; if (focusKey) focusOn(null); else if (viewNow() === 'standings' || teamLeague()) standingsCard(); });
			const line = node('div', 'mg-view3-line');
			line.append(sw, activePlayers());
			viewRow.append(line, label);
		}
		const at = VIEWS.findIndex(([k]) => k === viewNow());
		viewRow.dataset.at = String(at);
		viewRow.querySelector('.mg-view3-switch').style.setProperty('--p', String(at / 2));
		viewRing.setState(VIEW_ICON[viewNow()]);
		// A team league's stops are Entries, Individual and Team (viewName)
		viewRow.querySelector('.mg-view3-name').textContent = viewName(VIEWS[at][0]);
		viewRow.querySelectorAll('.mg-view3-stop').forEach((b, n) => { b.setAttribute('aria-label', viewName(VIEWS[n][0])); b.setAttribute('aria-checked', n === at ? 'true' : 'false'); });
		return viewRow;
	}
	// The entry button (UV, 4 Dec: "Create a full width button for I'm
	// interested, etc."), full width at the top of the players, as the
	// old poster offered it: none with "I add
	// everybody myself"; Confirm my entry leading where players may confirm
	// themselves, I'm interested under it (plain); once in, Withdraw, and
	// Confirm my entry while interested where that is allowed. Each says on a
	// second line the fee and the places left (UV: "The button will also hold
	// additional information"; a Pay button beside it once payment exists);
	// Confirm my entry not offered once every place is confirmed (confirmedFull). Under them, where
	// you stand. Signed out, a tap keeps what was pressed in this browser and
	// opens the sign-in card; signed in again (the card reloads the page) it
	// is done without a second tap (UV: "they should be marked as interested
	// once logged in rather than having to press the button again"). It acts
	// on the signed-in account's own player.
	const ENTER_STORE = 'tdc.competition.enter';
	// A payment landing while the page is open (the payment card, back from PayFast's own page)
	window.addEventListener('tdc:credits-changed', () => { if (CID && !LEAGUE && MY_PAY) refresh(null, 'live'); });
	const ENTERED = { interested: 'Your name is down. Whoever is running this will confirm entries.', confirmed: 'You are in.', withdrawn: 'You withdrew.' };
	let me = null;   // the signed-in account's player: { player_id, display_name, full_name, avatar_path }, or null
	// The places, as the database counts them (tdc_enter_tournament,
	// tdc_add_entrant): only the confirmed take one (UV, 8 Dec: "any number of
	// interested (only confirmed affects free)"), the same count the places
	// meter draws. I'm interested is never refused; Confirm my entry is, once
	// every place is confirmed
	const placesLeft = () => (event.max_entries ? Math.max(0, event.max_entries - event.confirmed_count) : null);
	const confirmedFull = () => !!event.max_entries && event.confirmed_count >= event.max_entries;
	function myEntry() {
		const at = me ? whereIs({ player_id: me.player_id }) : null;
		return at ? at : null;
	}
	function entryRow() {
		if (LEAGUE) return leagueEntryRow();
		const box = node('div', 'mg-enter-box');
		const mode = ENTRY_MODE[event.entry_mode] ? event.entry_mode : 'td_only';
		if (mode === 'td_only') { box.hidden = true; return box; }
		const at = myEntry(), onTeam = at && isTeam(at.entry), st = at ? at.entry.status : null;
		const inIt = st === 'interested' || st === 'confirmed', full = confirmedFull(), left = placesLeft();
		// Somebody already in is not told "Full"
		const info = [TDCPrize.feeWords(feeNow()),
			left === null ? '' : left ? left + (left === 1 ? ' place left' : ' places left') : inIt ? '' : 'Full'].filter(Boolean).join(' · ');
		const button = (words, to, primary, said, off) => {
			const b = node('button', 'btn ' + (primary ? 'btn-primary' : 'btn-secondary') + ' mg-enter');
			b.type = 'button';
			b.disabled = !!off;
			b.append(node('span', 'mg-enter-word', words));
			if (said) b.append(node('span', 'mg-enter-info', said));
			b.addEventListener('click', () => enterAs(to, b));
			return b;
		};
		const list = [];
		// Players put themselves down only while it is Open for entries (UV, 10
		// Dec; tdc_enter_tournament); withdrawing, until it is under way
		const open = statusNow() === 'open';
		if (!onTeam) {
			if (open && mode === 'self_confirm' && event.team_size === 1 && st !== 'confirmed' && !full) list.push(button('Confirm my entry', 'confirmed', true, info));
			// Any number may be interested (UV, 8 Dec): once every place is confirmed it says Full and stays on
			if (open && !inIt) list.push(button('I’m interested', 'interested', mode !== 'self_confirm' || event.team_size > 1, mode === 'self_confirm' && event.team_size === 1 && !full ? '' : info));
			if (inIt) list.push(button('Withdraw', 'withdrawn', false, ''));
		}
		const pay = inIt && (onTeam || event.team_size === 1) ? payParts() : { buttons: [], lines: [], site: false };
		box.append(...pay.buttons, ...list);
		const shut = open || inIt ? '' : statusNow() === 'draft' ? 'Entries are not open yet.' : 'Entries are closed. Whoever is running this can still add you.';
		const side = teamWord().toLowerCase();
		const line = onTeam ? 'You are on ' + entryName(at.entry) + '.' + (st === 'interested' ? ' Whoever is running this will confirm it.' : '') + (at.entry.paid && !pay.site ? ' Marked paid.' : '')
			: st === 'interested' && event.team_size > 1 ? 'Your name is down. Whoever is running this puts you on a ' + side + '.' : st ? ENTERED[st] + (at.entry.paid && !pay.site ? ' Marked paid.' : '') : shut;
		for (const l of [line, ...pay.lines]) if (l) box.append(node('p', 'hint mg-enter-line', l));
		return box;
	}
	// Pay (Payments Stage 2, pay in one step; docs/systems/payments.md, "Paying for a tournament"):
	// once on the list (Q5), where whoever runs it turned Pay on the site on. Short of credits where
	// the club takes payments online: Pay R… in yellow, what comes from the balance under it, the
	// top-up paying the entry as it lands (TDCPay.pay); covered: Pay N credits, asked first.
	// Interested with every place confirmed: Full (Q18). Paid on the site: "Paid · 100 credits ·
	// Today 19:04". An unpaid second buy-in: its own Pay, the same way. The fee raised since they paid
	// (PM9; DECISIONS 11 Dec): "Paid 20 of 30 credits" and Pay for the rest, still paid meanwhile.
	function payParts() {
		const p = MY_PAY, out = { buttons: [], lines: [], site: false };
		if (!p || !p.pay_online || !p.venue_id || !p.fee) return out;
		const rands = TDC.rand;
		const at = (iso) => TDC.when.near(iso);
		const one = (q, kind, what) => {
			if (q.paid && !q.owes) {
				if (q.paid_on_site) {
					if (kind === 'entry') out.site = true;
					out.lines.push((kind === 'entry' ? 'Paid' : what + ' paid') + ' · ' + q.paid_credits + ' credits · ' + at(q.paid_at));
				}
				return;
			}
			if (q.owes) {
				if (kind === 'entry') out.site = true;
				out.lines.push((kind === 'entry' ? 'Paid ' : what + ': paid ') + q.paid_credits + ' of ' + q.entry_fee + ' credits');
			}
			if (!q.may_pay) {
				if (kind === 'entry' && q.status === 'interested' && confirmedFull()) out.buttons.push(payButton('Full', '', null, true));
				else if (q.short > 0 && !p.online && q.why_not) out.lines.push((kind === 'entry' ? '' : what + ': ') + q.why_not);
				return;
			}
			const fromBalance = q.fee - q.short;
			// What the balance gives; R5 at least online on a live account, the rest left as credits (Q6)
			const info = (kind === 'entry' ? [] : [what]).concat(q.short > 0
				? [fromBalance > 0 ? fromBalance + ' credits from your balance' : q.fee + ' credits']
					.concat(q.top_up_credits > q.short ? [(q.top_up_credits - q.short) + ' left as credits'] : [])
				: [p.balance + ' credits on your balance']).join(' · ');
			out.buttons.push(q.short > 0
				? payButton('Pay ' + rands(q.top_up_cents), info, (b) => payOnline(kind, q, b), false)
				: payButton('Pay ' + q.fee + ' credits', info, (b) => payCredits(kind, q, what, b), false));
		};
		if (p.entry) one(p.entry, 'entry', 'Entry');
		for (const b of p.buy_ins || []) one(b, 'buy_in', ORDINAL(b.number) + ' buy-in');
		return out;
	}
	function payButton(words, info, press, off) {
		const b = node('button', 'btn mg-enter mg-pay');
		b.type = 'button';
		b.disabled = !!off;
		b.append(node('span', 'mg-enter-word', words));
		if (info) b.append(node('span', 'mg-enter-info', info));
		if (press) b.addEventListener('click', () => press(b));
		return b;
	}
	// Pay R…: the top-up for what is short (tdc_start_online_payment, a waiting one given back), paid
	// on the payment card; the page read again when it closes
	function payOnline(kind, q, b) {
		TDC.busy(b, (async () => {
			const { data, error } = await rpc('tdc_start_online_payment', { p_kind: kind, p_id: q.id });
			if (error) { TDC.showSupabaseError(AREA, error, statusEl); await refresh(null, 'refused'); return; }
			if (data.words) { if (await refresh(statusEl)) TDC.status(statusEl, data.words, 'success'); return; }   // a demo: paid at once, no money moves
			TDCPay.pay(data, { venueName: MY_PAY.venue_name, done: () => refresh(statusEl) });
		})(), statusEl);
	}
	// Pay N credits: the balance covers it; asked first
	function payCredits(kind, q, what, b) {
		const left = MY_PAY.balance - q.fee;
		if (!confirm('Pay ' + q.fee + ' credits for ' + (q.owes ? 'the rest of ' : '') + (kind === 'entry' ? 'your entry' : 'your ' + what) + '?\n\n' + left + ' credits left on your balance at ' + MY_PAY.venue_name + '.')) return;
		TDC.busy(b, (async () => {
			const { data, error } = await rpc('tdc_pay_with_credits', { p_kind: kind, p_id: q.id });
			if (error) { TDC.showSupabaseError(AREA, error, statusEl); await refresh(null, 'refused'); return; }
			if (await refresh(statusEl)) TDC.status(statusEl, data.words, 'success');
		})(), statusEl);
	}
	// The signed-in player put down as interested or confirmed, or withdrawn;
	// signed out, kept for after the sign-in
	function enterAs(to, onBox) {
		if (!me) {
			try { sessionStorage.setItem(ENTER_STORE, to); }
			catch (e) { TDC.error(AREA, 'what you pressed could not be kept in this browser, so press it again once signed in.', e, statusEl); }
			TDC.requireSession(AREA);
			return;
		}
		const at = myEntry(), said = { interested: 'You are down as interested.', confirmed: 'You are in.', withdrawn: 'You withdrew.' }[to];
		if (at && (isTeam(at.entry) || at.entry.status === to)) return;
		if (!at && to === 'withdrawn') return;
		// The player's own entry (tdc_enter_tournament, tdc_withdraw_from_tournament,
		// as the poster's buttons): the database decides what the mode and the
		// places allow, and says why not
		TDC.busy(onBox, (async () => {
			const { error } = to === 'withdrawn' ? await rpc('tdc_withdraw_from_tournament', { p_tournament_id: CID })
				: await rpc('tdc_enter_tournament', { p_tournament_id: CID, p_status: to });
			if (error) { TDC.showSupabaseError(AREA, error, statusEl); return; }
			if (await refresh(statusEl)) TDC.status(statusEl, said, 'success');
		})(), statusEl);
	}
	// Who is signed in (before the tournament is read: who is looking decides the reads)
	async function readMe() {
		const session = await TDC.getSession(AREA);
		SIGNED_IN = !!session;
		if (!session) return;
		const p = await TDC.getMyPlayer(AREA, session.user.id, statusEl);
		if (!p) return;
		me = { player_id: p.id, display_name: p.display_name, full_name: [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || null, surname: p.last_name, avatar_path: p.avatar_path || null };
	}
	// What they pressed before signing in, done now (the sign-in card reloads the page)
	function enterAsWanted() {
		let wanted = null;
		try { wanted = sessionStorage.getItem(ENTER_STORE); sessionStorage.removeItem(ENTER_STORE); }
		catch (e) { TDC.error(AREA, 'what you pressed before signing in could not be read, so press it again.', e, statusEl); }
		const mode = event.entry_mode;
		if (LEAGUE) { if (wanted && me && CID && mode !== 'td_only' && !VIEW.me.status) leagueJoin('join', document.querySelector('.mg-enter') || document.getElementById('mg-entities')); return; }
		if (!wanted || !me || !CID || mode === 'td_only' || !ENTRY_MODE[mode] || myEntry()) return;
		// What they pressed, as far as the mode and the places still allow
		const to = wanted === 'confirmed' && mode === 'self_confirm' && !confirmedFull() ? 'confirmed' : 'interested';
		enterAs(to, document.querySelector('.mg-enter') || document.getElementById('mg-entities'));
	}
	// Standings in place of the lists once the event is under way or finished
	// (UV, 4 Dec), for everybody: rank, the player, played, won, lost and frames
	// won less lost, a table format's drawn and points too (3 a win, 1 a draw,
	// as its tables count); those still in the draw first, then the knocked
	// out, grey; each group by points (a table format) or wins, then frames
	// (Claude's). Each name in its state's colour (UV, 5 Dec: "grey to show
	// player is out, green to show still alive, yellow is in play"): grey once
	// knocked out, yellow while a match of theirs is being played, green else.
	// In the compact view the table gives way to its players in its order, a
	// picture and name each, down one column and on to the next (viewSwitch). A
	// tap on a player puts them in focus (focusOn).
	// An Americano's table is the database's, under its rounds (americanoParts): its players' card stays its players
	const standingsNow = () => !(event.format === 'americano' && !LEAGUE) && (statusNow() === 'in_progress' || statusNow() === 'complete' || statusNow() === 'on_break');   // on_break: a league season's, between nights
	let shownStandings = null;
	// A tournament of teams' Individual table: each player who played, by
	// tdc_tournament_players, on the columns a league's Individual table starts
	// with (Frames Played, Frames Won, Win %), not changed here (Claude's: the
	// tournament's own columns are its teams'). Signed in, as the draw is
	const individualShown = () => teamTournament() && viewNow() === 'players';
	function individualView() {
		if (!PLAYED_FOR) { const wrap = node('div', 'mg-entity-sides mg-standings'); wrap.append(node('p', 'mg-entity-none', 'Sign in to see each player.')); return wrap; }
		const rows = [...PLAYED_FOR.values()].map((p) => ({ k: p.key, name: p.display_name, out: false, stats: p.stats }));
		return standingsDrawn(TDCStandings.rank(rows, INDIVIDUAL_COLS), INDIVIDUAL_COLS, () => ['is-in', ''], false);
	}
	function standingsView(asList) {
		if (LEAGUE) return leagueStandingsView(asList);
		if (asList && teamTournament()) return individualView();
		const keys = DRAWN ? [...new Set(DRAWN.filter(Boolean))] : confirmedSides().map((e) => e.key);
		const st = new Map(keys.map((k, i) => [k, { k, at: i, p: 0, w: 0, d: 0, l: 0, fw: 0, fl: 0, wo: 0 }]));
		const alive = new Set(), playing = new Set();
		for (const mk of SRC.keys()) if (playingMatch(mk)) sidesOf(mk).forEach((x) => { if (x.key) playing.add(x.key); });
		// A row's state: its class, and the words a screen reader hears for its colour
		const state = (r) => (r.out ? ['is-out', ', out'] : playing.has(r.k) ? ['is-playing', ', playing'] : ['is-in', '']);
		for (const mk of SRC.keys()) {
			const sd = sidesOf(mk), r = resultOf(mk, sd);
			// Still to play keeps its players in; a bye is not a match to play, so it keeps
			// nobody in (UV, 5 Dec: a pair who lost after a bye showed as still in)
			if (!settledResult(r)) { if (sd.every((x) => x.key || x.wait)) sd.forEach((x) => { if (x.key) alive.add(x.key); }); continue; }
			const h = st.get(sd[0].key), a = st.get(sd[1].key);
			if (!h || !a) continue;
			h.p++; a.p++;
			if (r.award) { (r.award === 'home' ? h : a).w++; (r.award === 'home' ? h : a).wo++; (r.award === 'home' ? a : h).l++; continue; }
			h.fw += r.home; h.fl += r.away; a.fw += r.away; a.fl += r.home;
			if (r.home === r.away) { h.d++; a.d++; } else { (r.home > r.away ? h : a).w++; (r.home > r.away ? a : h).l++; }
		}
		// The winner of a match that leads nowhere (a final) is still in, as the champion
		for (const mk of SRC.keys()) {
			const m = SRC.get(mk);
			if (m.rk.startsWith(tablePrefix()) || m.rk === 'tp' || m.rk.startsWith('p') || fedBy(mk).length) continue;
			const o = outcome(mk);
			if (o.done && o.winner.key) alive.add(o.winner.key);
		}
		// Ranked by the table's columns as the live tables are (TDCStandings.rank:
		// the rank order, ties shared); those still in first
		const o = standingsSet(), cols = o.columns;
		const out = (x) => !(alive.has(x.k) || !playStarted());   // nobody out before play (Players and Standings can show then, UV 6 Dec)
		const listed = [...st.values()].filter((x) => entryByKey(x.k) && (o.out !== 'hide' || !out(x)) && !(activePlayersOnly && out(x)))
			.map((x) => ({ k: x.k, name: entryName(entryByKey(x.k)), out: out(x), stats: standingStats(x) }));
		const ranked = TDCStandings.rank(listed, cols);
		const rows = ranked.filter((r) => !r.out).concat(ranked.filter((r) => r.out));
		return standingsDrawn(rows, cols, state, asList);
	}
	// The standings drawn: the table, or its players in its order (asList);
	// rows ranked (TDCStandings.rank), state(row) its class and what a screen
	// reader hears for its colour. A tournament's and a league's alike.
	function standingsDrawn(rows, cols, state, asList) {
		const wrap = node('div', 'mg-entity-sides mg-standings');
		// A player puts them in focus (focusOn); anywhere else, the standings' own
		// settings (UV, 4 Dec: "when user clicks on empty area around standings,
		// they should see pop-up with settings for standings (columns, etc.)"),
		// or, with a player in focus, the focus ended first
		wrap.addEventListener('click', (ev) => {
			const row = ev.target.closest('tbody tr[data-key], li[data-key]');
			if (row) { focusOn(row.dataset.key); return; }
			if (focusKey) { focusOn(null); return; }
			standingsCard();
		});
		if (asList) {
			const list = node('ol', 'mg-standings-list');
			list.setAttribute('aria-label', 'Standings');
			if (!rows.length) list.append(node('li', 'mg-entity-none', 'Nobody yet'));
			for (const r of rows) {
				const e = entryByKey(r.k), [cls, said] = state(r), li = node('li', cls);
				li.dataset.key = r.k;
				li.append(entityFace(e), node('span', 'mg-entity-display', entryName(e)));
				if (said) li.append(node('span', 'visually-hidden', said));
				list.append(li);
			}
			wrap.append(list);   // named by the switch over it (viewSwitch)
			return wrap;
		}
		const t = node('table', 'mg-standings-table');
		t.setAttribute('aria-label', 'Standings');
		const thead = node('thead'), hr = node('tr');
		[['#', ''], ['Player', 'mg-standings-who']].concat(cols.map((c) => [c.name, ''])).forEach(([h, cls]) => {
			const th = node('th', cls, h);
			th.scope = 'col';
			hr.append(th);
		});
		thead.append(hr);
		const body = node('tbody');
		if (!rows.length) { const tr = node('tr'), td = node('td', 'mg-entity-none', 'Nobody yet'); td.colSpan = cols.length + 2; tr.append(td); body.append(tr); }
		let place = 0;
		rows.forEach((r, n) => {
			const e = entryByKey(r.k);
			// Level rows share a place, as the live tables show them (1, 2, 2, 4)
			const prev = rows[n - 1];
			place = prev && prev.out === r.out && r.rank != null && prev.rank === r.rank ? place : n + 1;
			const [cls, said] = state(r), tr = node('tr', cls);
			tr.dataset.key = r.k;
			const who = node('td', 'mg-standings-who'), inner = node('span', 'mg-standings-person');
			inner.append(entityFace(e), node('span', 'mg-entity-display', entryName(e)));
			if (said) inner.append(node('span', 'visually-hidden', said));
			who.append(inner);
			tr.append(node('td', 'mg-standings-rank', String(place)), who,
				...cols.map((c) => node('td', c.rank_priority === 1 ? 'mg-standings-pts' : '', TDCStandings.shown(r.values[c.id], c.decimals))));
			body.append(tr);
		});
		t.append(thead, body);
		const scroll = node('div', 'mg-standings-scroll');
		scroll.append(t);
		wrap.append(scroll);   // named by the switch over it (viewSwitch)
		return wrap;
	}
	// A row's counts by the live values' keys (scope 'entrant',
	// private.tdc_standing_vars, 20261128233000_round_robin.sql): points 3 a
	// win and 1 a draw, as a tournament's table counts them
	const standingStats = (x) => ({ points: 3 * x.w + x.d, matches_played: x.p, matches_won: x.w, matches_drawn: x.d, matches_lost: x.l,
		frames_played: x.fw + x.fl, frames_won: x.fw, frames_lost: x.fl, walkovers_won: x.wo });
	// The values a column is built from, the live list's words (the
	// database's own list, tdc_standing_variables; copied here, as the
	// sandbox reads nothing for it)
	const STANDING_VARS = [['points', 'Points'], ['matches_played', 'Matches played'], ['matches_won', 'Matches won'], ['matches_drawn', 'Matches drawn'],
		['matches_lost', 'Matches lost'], ['frames_played', 'Frames played'], ['frames_won', 'Frames won'], ['frames_lost', 'Frames lost'], ['walkovers_won', 'Walkovers won']];
	const STANDING_WORDS = new Map(STANDING_VARS);
	// A tournament's default columns, as the live ones
	// (private.tdc_seed_tournament_standing_columns): ranked by Points, then +/-, then FW
	const V = (v) => ({ t: 'var', v });
	const STANDING_DEFAULT = [['Played', [V('matches_played')], 0], ['Won', [V('matches_won')], 0], ['Drawn', [V('matches_drawn')], 0], ['Lost', [V('matches_lost')], 0],
		['FW', [V('frames_won')], 3], ['FL', [V('frames_lost')], 0], ['+/-', [V('frames_won'), { t: 'op', v: '-' }, V('frames_lost')], 2], ['Points', [V('points')], 1]]
		.map(([name, equation, rank], i) => ({ id: 'c' + (i + 1), position: i + 1, name, equation, decimals: 0, rank_priority: rank, higher_first: true }));
	const STANDING_OUT = { grey: 'Grey, at the foot', hide: 'Hidden' };
	// A tournament of teams' Individual table (individualView): the columns a league's Individual table starts with
	const INDIVIDUAL_COLS = [['Frames Played', [V('frames_played')], 0], ['Frames Won', [V('frames_won')], 1],
		['Win %', [V('frames_won'), { t: 'op', v: '/' }, V('frames_played'), { t: 'op', v: '*' }, { t: 'num', v: 100 }], 2]]
		.map(([name, equation, rank], i) => ({ id: 'i' + (i + 1), position: i + 1, name, equation, decimals: 0, rank_priority: rank, higher_first: true }));
	// The columns are the tournament's own (tbl_league_standing_columns, scope
	// entrant, as its table's), else the defaults; how the knocked out show is
	// kept in this browser (Claude's: the database has no setting for it)
	const OUT_STORE = 'tdc.competition.standings-out';
	function standingsSet() {
		let out = 'grey';
		try { out = localStorage.getItem(OUT_STORE) || 'grey'; } catch (e) { /* private window: grey */ }
		const src = teamTableShown() ? (LG.teamCols.length ? LG.teamCols : null) : COLUMNS, columns = src ? src.slice().sort((a, b) => a.position - b.position) : LEAGUE ? [] : STANDING_DEFAULT;   // a league's are seeded with the season; none shows rank and name alone
		return { columns, out: STANDING_OUT[out] ? out : 'grey' };
	}
	// The standings' settings (UV, 4 Dec: "when user clicks on empty area
	// around standings, they should see pop-up with settings for standings";
	// "columns settings should be like live site for now"): the live Settings
	// tab's columns builder (league-standings-edit.js), every change kept at
	// once as there. The columns as a table of three rows: move left, remove,
	// move right; the name and its equation in words; its rank order (1
	// decides the order, 2 settles a tie, 0 not used). Put the default columns
	// back. Then a new column: its name, the equation from buttons only (the
	// values, the operators, brackets, a number typed and added), only the
	// buttons that make a good next part live (TDCStandings.what), decimal
	// places, Higher is better, Add the column. Under it the knocked out, grey
	// or hidden (Claude's).
	function standingsCard() {
		if (locked() && !SIGNED_IN) return;   // the columns are read by somebody signed in
		if (individualShown()) return;   // the Individual table's columns are fixed (individualView)
		const S = TDCStandings;
		// A league's columns are its players' (scope player), built from the
		// league's own values (tdc_standing_variables), and nobody is knocked out
		// (a team league's Team table: its teams', scope team)
		const scope = LEAGUE ? (teamTableShown() ? 'team' : 'player') : 'entrant', vars = LEAGUE ? (scope === 'team' ? LG.teamVars : LG.vars) : STANDING_VARS, words = new Map(vars);
		const body = div('<div class="mg-sc-cols"></div><div class="mg-card-row sc-reset-row"><button type="button" class="btn btn-secondary btn-sm mg-sc-reset">Put the default columns back</button></div>' +
			'<p class="mg-add-head">A new column</p><div class="field"><label for="mg-sc-name">Name</label><input type="text" id="mg-sc-name" maxlength="24" autocomplete="off" placeholder="Win %"></div>' +
			'<p class="mg-add-head">Values</p><div class="sc-keys mg-sc-vars"></div><p class="mg-add-head">Operators</p><div class="sc-keys mg-sc-ops"></div>' +
			'<div class="sc-num-row"><input type="text" id="mg-sc-num" inputmode="decimal" aria-label="A number" placeholder="100"><button type="button" class="btn btn-secondary btn-sm mg-sc-num-add">Add number</button></div>' +
			'<div class="sc-eq mg-sc-eq"></div><div class="mg-card-row sc-eq-tools"><button type="button" class="btn btn-secondary btn-sm mg-sc-undo">Undo</button><button type="button" class="btn btn-secondary btn-sm mg-sc-clear">Clear</button></div>' +
			'<div class="field"><label for="mg-sc-decimals">Decimal places</label><select id="mg-sc-decimals"><option>0</option><option>1</option><option>2</option><option>3</option></select></div>' +
			'<div class="field field-beside"><label for="mg-sc-higher">Higher is better</label><input type="checkbox" id="mg-sc-higher" checked></div>' +
			'<button type="button" class="btn btn-primary mg-sc-add" disabled>Add the column</button>' +
			'<div class="field mg-sc-out"><label for="mg-st-out">Knocked out</label><select id="mg-st-out"></select></div>');
		body.className = 'mg-sc';
		const q = (c) => body.querySelector(c);
		const colsBox = q('.mg-sc-cols'), varsBox = q('.mg-sc-vars'), opsBox = q('.mg-sc-ops'), num = q('#mg-sc-num'), numAdd = q('.mg-sc-num-add');
		const eq = q('.mg-sc-eq'), undo = q('.mg-sc-undo'), clear = q('.mg-sc-clear'), nameIn = q('#mg-sc-name'), decimals = q('#mg-sc-decimals'), higher = q('#mg-sc-higher'), add = q('.mg-sc-add');
		const outSel = q('#mg-st-out');
		q('.mg-sc-out').hidden = LEAGUE;
		outSel.append(...Object.entries(STANDING_OUT).map(([k, n]) => new Option(n, k, false, k === standingsSet().out)));
		let tokens = [];
		// Each change kept at once, as the live builder keeps it
		// (league-standings-edit.js): the column functions, then the standings
		// and the columns drawn again from what was read back
		const own = () => {
			if (!(scope === 'team' ? LG.teamCols.length : COLUMNS)) throw new Error('This ' + what() + ' has no columns of its own yet. Press "Put the default columns back" first.');
		};
		const keep = (run, said, on) => TDC.busy(on || colsBox, write(cardEls.status, run).then((ok) => {
			if (!ok) { drawCols(); return false; }
			TDC.cardResize(cardDlg, () => { drawLists(); drawCols(); });
			if (said) TDC.status(cardEls.status, said, 'success');
			return true;
		}), cardEls.status);
		function iconButton(icon, label, tone, act, i) {
			const b = node('button', 'fx-icon' + (tone ? ' fx-icon-' + tone : ''));
			b.type = 'button';
			b.title = label;
			b.setAttribute('aria-label', label);
			Object.assign(b.dataset, { icon, act, i: String(i) });
			const ring = node('span', 'tdc-ring');
			ring.innerHTML = TDCRing.svg();
			b.append(ring);
			return b;
		}
		function drawCols() {
			const cols = standingsSet().columns;
			if (!cols.length) { colsBox.replaceChildren(node('p', 'muted', 'No columns: the standings show only rank, picture and name. Add one below, or put the default columns back.')); return; }
			const table = node('table', 'tdc-table sc-cols'), tb = node('tbody');
			const tools = node('tr', 'sc-tools'), names = node('tr', 'sc-names'), ranks = node('tr', 'sc-ranks');
			tools.append(node('th', 'sc-row-label', 'Move'));
			names.append(node('th', 'sc-row-label', 'Column'));
			ranks.append(node('th', 'sc-row-label', 'Rank order'));
			cols.forEach((c, i) => {
				const td = node('td'), row = node('div', 'sc-tool-row');
				const left = iconButton('back', 'Move ' + c.name + ' left', null, 'left', i), del = iconButton('cross', 'Remove ' + c.name, 'danger', 'remove', i), right = iconButton('arrow', 'Move ' + c.name + ' right', null, 'right', i);
				left.disabled = i === 0;
				right.disabled = i === cols.length - 1;
				row.append(left, del, right);
				td.append(row);
				tools.append(td);
				const th = node('th', 'sc-name', c.name);
				th.append(node('span', 'sub', S.words(c.equation, words) + (c.decimals ? ' · ' + c.decimals + ' dp' : '') + (c.higher_first ? '' : ' · lowest first')));
				names.append(th);
				const rc = node('td'), input = node('input');
				Object.assign(input, { type: 'number', id: 'mg-sc-rank-' + c.id, min: '0', max: String(Math.min(cols.length, 20)), value: String(c.rank_priority || 0), inputMode: 'numeric' });
				input.dataset.control = 'stepper';
				input.dataset.stepper = 'across';
				input.dataset.i = String(i);
				input.setAttribute('aria-label', 'Rank order of ' + c.name);
				rc.append(input);
				ranks.append(rc);
			});
			tb.append(tools, names, ranks);
			table.append(tb);
			colsBox.replaceChildren(table);
			for (const b of colsBox.querySelectorAll('.fx-icon')) {
				try { b.tdcRing = new TDCRing.RingStatus(b.querySelector('.tdc-ring'), { icons: [b.dataset.icon], labels: { [b.dataset.icon]: b.getAttribute('aria-label'), empty: b.getAttribute('aria-label'), loading: 'Working' }, initial: b.dataset.icon }); }
				catch (e) { TDC.error(AREA, 'an icon could not be drawn: ' + b.dataset.icon, e, cardEls.status); }
			}
		}
		colsBox.addEventListener('click', (e) => {
			const b = e.target.closest('.fx-icon[data-act]');
			if (!b || b.disabled) return;
			const cols = standingsSet().columns, i = Number(b.dataset.i), c = cols[i];
			if (b.dataset.act === 'remove') {
				if (!confirm('Remove "' + c.name + '" from the standings?\n\nIts equation goes with it.')) return;
				keep(async () => { own(); await call('tdc_remove_standing_column', { p_column_id: c.id }); }, 'Removed "' + c.name + '".', b);
				return;
			}
			const j = i + (b.dataset.act === 'left' ? -1 : 1);
			keep(async () => { own(); await call('tdc_move_standing_column', { p_column_id: c.id, p_position: cols[j].position }); }, null, b);
		});
		colsBox.addEventListener('change', (e) => {
			const input = e.target.closest('input[data-i]');
			if (!input) return;
			const n = parseInt(input.value, 10), max = parseInt(input.max, 10);
			if (isNaN(n) || n < 0 || n > max) { TDC.status(cardEls.status, 'A rank order is a number from 0 (not used) to ' + max + '.', 'error'); return; }
			const c = standingsSet().columns[Number(input.dataset.i)];
			keep(async () => { own(); await call('tdc_set_standing_column_rank', { p_column_id: c.id, p_priority: n }); }, null, input);
		});
		q('.mg-sc-reset').addEventListener('click', () => {
			if (!confirm('Put the default columns back in the standings?\n\nEvery column it has now is replaced.')) return;
			keep(() => call('tdc_reset_standing_columns', { p_league_season_id: CID, p_scope: scope }), 'The standings have their default columns again.', q('.mg-sc-reset'));
		});
		const keyButton = (text, token, op) => {
			const b = node('button', 'btn btn-secondary btn-sm sc-key' + (op ? ' sc-op' : ''), text);
			b.type = 'button';
			b.dataset.noDots = '';
			b.dataset.token = JSON.stringify(token);
			return b;
		};
		varsBox.append(...vars.map(([k, w]) => keyButton(w, V(k))));
		opsBox.append(...Object.keys(S.OPS).map((op) => keyButton(S.sign(op), { t: 'op', v: op }, true)), keyButton('(', { t: 'paren', v: '(' }, true), keyButton(')', { t: 'paren', v: ')' }, true));
		function drawDraft() {
			const st = S.what(tokens), full = tokens.length >= 40;
			for (const b of varsBox.querySelectorAll('.sc-key')) b.disabled = full || !st.wantValue;
			for (const b of opsBox.querySelectorAll('.sc-key')) {
				const t = JSON.parse(b.dataset.token);
				b.disabled = t.t === 'op' ? full || st.wantValue : t.v === '(' ? full || !st.wantValue : st.wantValue || st.depth === 0;
			}
			num.disabled = numAdd.disabled = full || !st.wantValue;
			eq.replaceChildren(...(tokens.length ? tokens.map((t) => node('span', 'sc-part sc-part-' + t.t, t.t === 'var' ? words.get(t.v) || t.v : t.t === 'op' ? S.sign(t.v) : String(t.v))) : [node('span', 'muted', 'Press a value to start.')]));
			undo.disabled = clear.disabled = !tokens.length;
			add.disabled = !!st.problem || !nameIn.value.trim();
		}
		const push = (token) => { tokens.push(token); TDC.status(cardEls.status, '', ''); drawDraft(); };
		for (const box of [varsBox, opsBox]) box.addEventListener('click', (e) => { const b = e.target.closest('.sc-key'); if (b && !b.disabled) push(JSON.parse(b.dataset.token)); });
		function addNumber() {
			const text = num.value.trim().replace(',', '.'), n = Number(text);
			if (!text || !Number.isFinite(n) || !/^-?\d*\.?\d+$/.test(text)) { TDC.status(cardEls.status, 'Type a number first, like 100 or 0.5.', 'error'); num.focus(); return; }
			if (Math.abs(n) > 1000000) { TDC.status(cardEls.status, 'A number in an equation can be at most a million.', 'error'); return; }
			num.value = '';
			push({ t: 'num', v: n });
		}
		numAdd.addEventListener('click', addNumber);
		num.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addNumber(); } });
		undo.addEventListener('click', () => { tokens.pop(); drawDraft(); });
		clear.addEventListener('click', () => { tokens = []; drawDraft(); });
		nameIn.addEventListener('input', drawDraft);
		add.addEventListener('click', () => {
			const name = nameIn.value.trim(), st = S.what(tokens), cols = standingsSet().columns;
			if (!name) { TDC.status(cardEls.status, 'The column needs a name.', 'error'); nameIn.focus(); return; }
			if (st.problem) { TDC.status(cardEls.status, st.problem, 'error'); return; }
			const same = cols.find((c) => c.name.toLowerCase() === name.toLowerCase());
			if (same) { TDC.status(cardEls.status, 'There is already a column called "' + same.name + '" in the standings.', 'error'); nameIn.focus(); return; }
			const sameEq = cols.find((c) => JSON.stringify(c.equation) === JSON.stringify(tokens));
			if (sameEq) { TDC.status(cardEls.status, '"' + sameEq.name + '" already works that out.', 'error'); return; }
			const equation = tokens.slice();
			keep(() => call('tdc_add_standing_column', { p_league_season_id: CID, p_scope: scope, p_name: name, p_equation: equation,
				p_decimals: Number(decimals.value) || 0, p_higher_first: higher.checked }),
			'Added "' + name + '" to the standings. Give it a rank order above if it should decide the order.', add).then((ok) => {
				if (!ok) return;
				tokens = [];
				nameIn.value = '';
				drawDraft();
			});
		});
		outSel.addEventListener('change', () => {
			try { localStorage.setItem(OUT_STORE, outSel.value); }
			catch (e) { TDC.error(AREA, 'the choice could not be kept in this browser; it holds until the page is left.', e, cardEls.status); }
			drawLists();
		});
		drawCols();
		drawDraft();
		// Whoever only looks: the columns as they are, and Knocked out (theirs to
		// choose). Nothing to build a column with
		if (locked()) for (const el of [...body.children]) if (!el.matches('.mg-sc-cols, .mg-sc-out')) el.hidden = true;
		const podium = scope === 'player' ? podiumBlock() : null;   // points for finishing places, where nights are tournaments
		if (podium) body.prepend(podium);
		openCard('Standings', body, null);
	}
	// The places (new-ui.md §4 and §3.1; 7 Dec): a count drawn as squares, one a
	// place (parts/squares.js): the confirmed green, the interested a green
	// outline, the free places grey; with no maximum a dotted square after them;
	// past 64 one thin bar. Only the confirmed take a place, as the database
	// counts them (tdc_enter_tournament, tdc_add_entrant): free is the maximum
	// less the confirmed (UV, 8 Dec); the blocks stay the maximum, the
	// interested outlined in the free places, never making it full. Its words
	// under it. Above the players until play starts, and at the head of the
	// Entries card, where they stay in sight as the list goes under them (UV, 15
	// Dec; parts.css, .mg-places-head). onTap: the page's own, for whoever runs it
	// (the Entries card; the maximum itself is on the Format and the Players cards); none for anyone else.
	// For whoever runs it a square is an entry, in the order they entered, so
	// the bar is uneven as each is confirmed, with a yellow line round the paid
	// and a tap on it going to that player on the list (UV, 15 Dec: "The bar
	// should keep its order from the order of entries"; "it should scroll you to
	// that player on the list"). toEntry(entry): that tap. The order and who has
	// paid are theirs alone to see, so everyone else has the count as it was
	// bare: no words under it, where the summary over it says them (listPage)
	function placesMeter(onTap, toEntry, bare) {
		const c = event.confirmed_count, i = event.interested_count, max = event.max_entries || 0, free = Math.max(0, max - c);
		const words = i + ' interested · ' + c + (max ? '/' + max : '') + ' confirmed';   // interested, then confirmed against the maximum (UV, 10 Dec)
		const shown = max ? Math.min(i, free) : i;   // the blocks stay the maximum: an interested name sits in a free place
		const after = max ? { state: 'free', count: free - shown } : { state: 'open', count: 1 };
		let each = { groups: [{ state: 'in', count: c }, { state: 'waiting', count: shown }, after] };
		if (RUNS && toEntry) {
			let room = shown;   // past the maximum the first to enter are drawn, as many as there are free places
			const held = everyEntry().filter((e) => e.status === 'confirmed' || (e.status === 'interested' && room-- > 0));
			each = { squares: held.map((e) => (e.status === 'confirmed' ? 'in' : 'waiting')).concat(Array(Math.max(0, after.count)).fill(after.state)),
				marks: held.map((e) => !!e.paid), onSquare: (i) => (held[i] ? toEntry(held[i]) : false) };
		}
		const m = TDCSquares.meter(Object.assign({ words: bare ? '' : words, said: 'Places: ' + words + (onTap ? '. Manage the entries' : ''), onTap }, each));
		m.classList.add('mg-places');
		return m;
	}
	function drawLists() {
		const standing = standingsNow(), mode = viewNow();
		shownStandings = mode !== 'entries';
		let sides;
		if (mode !== 'entries') sides = standingsView(mode === 'players');
		else {
			sides = node('div', 'mg-entity-sides');
			// Active only, Confirmed alone (UV, 6 Dec: "the active inactive toggle should
			// switch between interested/confirmed and just confirmed for the entries tab")
			if (activePlayersOnly) { sides.classList.add('is-one'); sides.append(listColumn('confirmed', 1)); }
			else sides.append(...LISTS.map(listColumn));
		}
		const box = document.getElementById('mg-entities'), view = viewSwitch();
		box.classList.remove('is-compact');
		if (view.parentNode !== box) box.prepend(view);   // left where it is once there: taken out and put back, its knob stops short
		const enter = entryRow(), wasEnter = box.querySelector(':scope > .mg-enter-box');
		if (standing && !LEAGUE) enter.hidden = true;   // nobody enters once it is under way (the live rule is open: STATUS §5); a league takes names all season, as its functions do
		if (wasEnter) wasEnter.replaceWith(enter); else box.prepend(enter);
		// The places over them all, until play starts (nobody enters after)
		const wasPlaces = box.querySelector(':scope > .mg-places');
		if (wasPlaces) wasPlaces.remove();
		if (CID && !standing) box.prepend(placesMeter(mayOpen() ? () => listCard('confirmed') : null, (e) => { listCard('confirmed'); showEntry(e, true); }));
		cueTaps();
		const was = box.querySelector(':scope > .mg-entity-sides');
		if (was) was.replaceWith(sides); else box.append(sides);
		showFocus();
	}
	// A column held to the longest one's height lets a pair taller than its
	// share spill over its edges, into the empty places beside it; at the top and
	// foot of the draw that would cover the round names, so every column of the
	// lane gets that much room above and below, the same for each so they stay
	// in line. Measured after every redraw (nothing to measure while hidden)
	function fitBracket() {
		document.querySelectorAll('#mg-matches .mg-bracket:not(.is-packed)').forEach((grid) => {
			const rows = new Map();
			for (const r of grid.querySelectorAll(':scope > .mg-round:not(.mg-gf)')) {
				r.style.paddingTop = r.style.paddingBottom = '';
				const k = r.style.gridRow;
				if (!rows.has(k)) rows.set(k, []);
				rows.get(k).push(r);
			}
			for (const list of rows.values()) {
				let up = 0, down = 0;
				for (const r of list) {
					const box = r.getBoundingClientRect();
					if (!box.height) continue;
					for (const m of r.querySelectorAll('.mg-match')) {
						const b = m.getBoundingClientRect();
						up = Math.max(up, box.top - b.top);
						down = Math.max(down, b.bottom - box.bottom);
					}
				}
				if (up > 0.5 || down > 0.5) list.forEach((r) => { r.style.paddingTop = Math.ceil(up) + 'px'; r.style.paddingBottom = Math.ceil(down) + 'px'; });
			}
		});
	}
	// Every card, line and round name in its state's colour (UV, 5 Dec: "Bracket
	// View & Rounds: Use color rules (Grey, green, yellow) for cards, connectors
	// and round names. Grey will be not ready. Yellow will be active. Green will
	// be complete"): a match being played yellow, one finished green, the rest
	// grey; a round yellow while any of its matches is played, green once every
	// one is finished. The lines follow their matches (parts.css): the one into
	// a match its colour, the bracket out of two green once both are finished,
	// yellow while either is played (Claude's: one line for the two). A bye stays
	// grey. Drawn after every redraw, with the focus
	function paintStates() {
		const draw = document.getElementById('mg-matches');
		if (!draw) return;
		const state = (mk) => (finishedMatch(mk) ? 'done' : playingMatch(mk) ? 'live' : '');
		draw.querySelectorAll('.mg-match').forEach((m) => {
			const side = m.querySelector('.mg-side[data-mk]'), s = side && !m.classList.contains('is-bye') ? state(side.dataset.mk) : '';
			m.classList.toggle('is-done', s === 'done');
			m.classList.toggle('is-live', s === 'live');
		});
		draw.querySelectorAll('.mg-round-head[data-rk]').forEach((h) => {
			const keys = [...SRC.keys()].filter((mk) => mk.startsWith(h.dataset.rk + '-') && tableable(mk) && sidesOf(mk).every((x) => x.key || x.wait));
			const states = keys.map(state);
			h.classList.toggle('is-live', states.includes('live'));
			h.classList.toggle('is-done', !!states.length && states.every((x) => x === 'done'));
		});
	}
	// One player in focus (UV, 5 Dec: "clicking on a specific player should fade
	// the rest of the bracket and standings and just keep the selected player's
	// progression in focus"; "Clicking on a player in the standings should
	// highlight that players matches"): a tap on a player in the standings fades
	// every other row, every match they are not in and the lines between, their
	// name in their matches in bold (Claude's: bold, not a colour, so a match
	// they lost still reads as lost); a tap on them again ends it (UV, 5 Dec:
	// "clicking on focused player again should undo the focus"), as does a tap
	// anywhere else in the standings. Kept through every redraw, for this visit only
	// (Claude's); a player no longer entered ends it.
	let focusKey = null;
	function focusOn(key) {
		focusKey = key === focusKey ? null : key;
		showFocus();
		// The Player view follows the player in focus (UV, 18 Dec)
		const pv = playerView && document.querySelector('#mg-matches .mg-pv');
		if (pv) fillPlayer(pv);
	}
	function showFocus() {
		if (focusKey && !entryByKey(focusKey)) focusKey = null;
		const on = !!focusKey, st = document.querySelector('#mg-entities .mg-standings'), draw = document.getElementById('mg-matches');
		for (const box of [st, draw]) if (box) box.classList.toggle('is-focused', on);
		if (st) st.querySelectorAll('[data-key]').forEach((x) => x.classList.toggle('is-focus', on && x.dataset.key === focusKey));
		if (!draw) return;
		draw.querySelectorAll('.mg-match').forEach((m) => {
			const mine = on && !!m.querySelector('.mg-side[data-key="' + CSS.escape(focusKey) + '"]');
			m.classList.toggle('is-focus', mine);
			const slot = m.closest('.mg-slot');
			if (slot) slot.classList.toggle('is-focus', mine);
		});
		draw.querySelectorAll('.mg-side[data-key]').forEach((x) => x.classList.toggle('is-focus', on && x.dataset.key === focusKey));
	}
	function drawEntities() {
		drawLists();
		redrawMatches();
	}

	// A person row in a card
	function personRow(cls, pic, name, sub) {
		const row = node(cls === 'button' ? 'button' : 'div', cls === 'button' ? 'mg-entry' : cls);
		if (cls === 'button') { row.type = 'button'; row.dataset.noDots = ''; }
		row.append(TDCParts.person(pic, name, sub));
		return row;
	}
	const waits = (p) => !LEAGUE && event.team_size > 1 && !isTeam(p) && p.status && p.status !== 'withdrawn';   // entered alone where sides are pairs or teams
	// Under their name: the full name, and what the list says of them (before it: what must
	// be read where the line is cut short). Waiting comes first for the same reason
	function personSub(p, ...before) {
		const said = before.concat(waits(p) ? 'Waiting for a ' + teamWord().toLowerCase() : '', p.walk_in && waits(p) ? 'Walk-in' : '').filter(Boolean);
		const full = under(p, p.walk_in && !waits(p) ? 'Walk-in' : '');
		const out = document.createDocumentFragment();
		out.append(said.join(' · '), said.length && full ? ' · ' : '', full || '');
		return said.length || full ? out : null;
	}
	// A search for someone to add, the site's one search (TDCParts.search) over
	// people with an account, each saying where they already are; no
	// walk-in offered (UV, 4 Dec: "don't offer to add as walk in on the player
	// search"): walk-ins are pasted on a list's card. first(): entries listed
	// before them, also with nothing typed (a team's players waiting for a team,
	// UV, 4 Dec: "the team's search lists them first"), filtered by what is typed.
	// Each result a person row, its picture first (UV, 4 Dec: "make sure
	// pictures are shown with results"): an account's own or its initials. A
	// tap adds at once (UV, 4 Dec: "when I click on a
	// result, they should be added, input cleared and focus set back to the
	// search"): choose(c, button), c is { player_id, display_name, full_name,
	// avatar_path }, or one waiting { waiting: entry }; button the result tapped, for the dots while a rating
	// is read. on(): whether the box is a search at the moment (false: a team's
	// name is being typed in it instead). Returns the search: reset(), it emptied,
	// any search under way dropped and the results as with nothing typed, once
	// someone is added.
	function personSearch(search, results, choose, first, on) {
		// Those waiting, by what is typed; the near ones only when no account is found (asTyped)
		const waiting = (typed, asTyped) => TDCParts.matching(first ? first() : [], typed, (e) => [e.display_name, e.full_name], asTyped)
			.map((e) => ({ pic: face(e.avatar_path, e.display_name), name: e.display_name, sub: under(e, 'Waiting for a ' + teamWord().toLowerCase(), STATUS_NAME[e.status]), value: { waiting: e } }));
		return TDCParts.search({
			input: search, results, on, none: 'Nobody by that name with an account.',
			first: (typed) => waiting(typed, true),
			find: async (typed) => {
				const people = await TDCParts.findPeople(typed), here = waiting(typed, people.length > 0);
				const listed = new Set(here.map((r) => r.value.waiting.player_id).filter(Boolean));
				return here.concat(people.filter((p) => !listed.has(p.id)).map((p) => {
					const at = whereIs({ player_id: p.id });
					return { pic: face(p.avatar_path, p.display_name), name: p.display_name, sub: under(p, at && (isTeam(at.entry) ? 'On ' + entryName(at.entry) : STATUS_NAME[at.entry.status])),
						value: { player_id: p.id, display_name: p.display_name, full_name: p.full_name || null, surname: p.surname || null, avatar_path: p.avatar_path || null } };
				}));
			},
			onPick: choose,
			onError: (e) => TDC.showSupabaseError(AREA, e, cardEls.status)
		});
	}
	// The Entries card (UV, 15 Dec: "the initial pop-up should be a combined list
	// of interested and confirmed"; one card a list until then): everybody, in
	// the order they entered (everyEntry), a tap on a player sliding to their card and on
	// a team to its screen; the withdrawn grey in their own place;
	// then adding, inside a grey line as the Co-ordinators card's: with teams
	// (a team size above 1) a drop-down first, Player or Team, in one row with
	// the search, as the Co-ordinators card's role and search; a player by
	// personSearch, a tap on a result putting them on it at once, Interested as a
	// walk-in is (UV, 15 Dec, on the panel), with
	// no Add (UV, 4 Dec: "Add button can be removed there"); a team by its name
	// (a pair's may be left empty), offered as the one result under it, a tap
	// making it (Claude's: as a player is added, now there is no Add). Under
	// it, in a grey line of its own, walk-ins pasted (UV, 4 Dec: "below, add a
	// new \"card\" to paste walk-ins text and the add button"): a name a line,
	// a list's number or bullet in front taken off (Claude's: a list copied
	// from a chat reads "1. Sipho"), blank lines and a name given twice
	// dropped; Add enters each as a walk-in, Interested (UV,
	// 4 Dec: "When adding walk-ins, always add as interested"), all kept at once. Someone already in is left out and named; a
	// name over 100 characters is left in the box to shorten.
	// key: an entry tapped on the page, for whoever may change it: the card opens
	// on that player's (or team's) own screen, Back going to the list (UV, 15 Dec:
	// "take me straight into the player profile tab ... so user can click back
	// button to go back still"). Locked, the list alone, as its rows are
	// status: the list on the page it was opened from
	function listCard(status, key) {
		// Whoever does not run it: from Confirmed alone, the places and the Entry
		// settings (UV, 8 Dec); the players are on the page, and who is
		// interested, paid or withdrawn is whoever runs it's to see
		if (!RUNS && (status !== 'confirmed' || !CID)) return;
		const e = key && !locked() ? entryByKey(key) : null;
		if (e) {
			ensureCard();   // the screen is built before it opens, and says things on the card
			if (LEAGUE) openCard(STATUS_NAME[status], leaguePersonPage(key), null);
			else if (isTeam(e)) openCard(entryName(e), teamPage(key), null);
			else openCard(STATUS_NAME[status], playerPage(key), null);
			return;
		}
		openCard(ENTRIES, LEAGUE ? leagueListPage() : listPage(), null);
		cardDlg.scrollTop = 0;   // an iPhone keeps where the card was left, at whoever a square went to last
	}
	// An entry's row on the card: the person (b, a tap opening their own screen)
	// and the quick buttons beside them; withdrawn or suspended, the person grey
	function entryLine(e, b, after) {
		const line = node('div', 'mg-entry-line' + (e.status === 'withdrawn' || e.status === 'suspended' ? ' is-out' : ''));
		line.dataset.entry = e.key;
		line.append(b, quickButtons(e, after));
		return line;
	}
	// A square of the places tapped: their row brought to the middle of the
	// card, clear of the places at its head, with the page's green outline
	// pulsing once round it (.mg-tap-cue; Claude's: at either end of the list it
	// cannot come to the middle). A league player on a team has no row of their
	// own, so it is their team's. atOnce: the card is only now opening
	function showEntry(e, atOnce) {
		const row = [...cardDlg.querySelectorAll('.mg-entry-line[data-entry]')].find((l) => l.dataset.entry === e.key) ||
			[...cardDlg.querySelectorAll('.mg-entry-group [data-team]')].find((l) => e.team_id && l.dataset.team === e.team_id);
		if (!row) { TDC.error(AREA, entryName(e) + ' is not on the list.', null, cardEls.status); return; }
		const r = row.getBoundingClientRect(), d = cardDlg.getBoundingClientRect();   // measured against the card, which may still be sliding up
		cardDlg.scrollTo({ top: cardDlg.scrollTop + r.top - d.top - (cardDlg.clientHeight - r.height) / 2, behavior: atOnce || lessMotion() ? 'auto' : 'smooth' });
		cardDlg.querySelectorAll('.mg-tap-cue').forEach((x) => x.classList.remove('mg-tap-cue', 'is-still'));
		void row.offsetWidth;   // tapped again, it pulses again
		row.classList.add('mg-tap-cue');
		if (lessMotion()) row.classList.add('is-still');
		const now = showEntry.run = {};
		setTimeout(() => { if (showEntry.run === now) row.classList.remove('mg-tap-cue', 'is-still'); }, CUE_MS + 40);
	}
	// Over the bar (UV, 15 Dec): who is interested; the maximum, how many are confirmed and how many
	// of them have paid; and what has come in against what everybody confirmed comes to, so the gap
	// is what is still to collect. Who has paid and the amounts for whoever runs it alone.
	// A second buy-in is in the money and not in the count
	function entriesSummary() {
		const box = node('div', 'mg-entries-said'), max = event.max_entries, n = event.fee_count;
		const put = (name, parts, said) => {
			const one = node('span', 'mg-entries-one'), b = node('b');
			parts.forEach(([words, cls], i) => { if (i) b.append(parts.by); b.append(node('i', cls || '', words)); });
			one.append(node('small', '', name), b, ...(said ? [node('em', '', said)] : []));
			box.append(one);
		};
		const many = (list, by) => Object.assign(list, { by });
		put('Interested', many([[String(event.interested_count)]], ''));
		put('Confirmed', many([...(max ? [[String(max), 'is-max']] : []), [String(event.confirmed_count)], ...(RUNS && n ? [[String(n.confirmed_paid), 'is-paid']] : [])], ':'),
			[...(max ? ['max'] : []), 'confirmed', ...(RUNS && n ? ['paid'] : [])].join(' : '));
		const fee = feeNow();
		if (RUNS && n && fee.amount > 0) {
			const said = (x) => (fee.in === 'cash' ? TDCPrize.money(x, fee.currency) : TDCPrize.commas(x));
			put('Paid', many([[said(n.in), 'is-paid'], [said(n.total)]], '/'), fee.in === 'cash' ? 'paid / total' : 'paid / total credits');
		}
		return box;
	}
	function listPage() {
		const teams = event.team_size > 1;
		const page = div('<div class="mg-places-head"></div><div class="mg-entry-rows"></div><div class="mg-add-box">' +
			'<div class="field mg-add"><label for="mg-entry-search"></label>' +
			'<div class="mg-add-row' + (teams ? '' : ' is-alone') + '">' +
			(teams ? '<select id="mg-entry-kind" aria-label="What to add"><option value="player">Player</option><option value="team"></option></select>' : '') +
			'<input type="search" id="mg-entry-search" autocomplete="off" maxlength="100"></div>' +
			'<div class="player-pick"><div class="pick-results"></div></div></div></div>' +
			'<div class="mg-add-box mg-paste"><div class="field mg-add"><label for="mg-entry-paste">Paste walk-ins</label>' +
			'<textarea id="mg-entry-paste" rows="4" autocomplete="off" placeholder="One name a line"></textarea></div>' +
			'<button type="button" class="btn btn-primary mg-add-go" disabled>Add</button></div>');
		const rows = page.querySelector('.mg-entry-rows'), search = page.querySelector('#mg-entry-search');
		const results = page.querySelector('.pick-results');
		const kindSel = page.querySelector('#mg-entry-kind'), label = page.querySelector('.mg-add > label');
		const paste = page.querySelector('#mg-entry-paste'), pasteAdd = page.querySelector('.mg-add-go');
		if (kindSel) kindSel.options[1].textContent = teamWord();
		label.textContent = teams ? 'Add a player or ' + teamWord().toLowerCase() : 'Add a player';
		const kind = () => (kindSel ? kindSel.value : 'player');
		const row = (e) => {
			const b = isTeam(e)
				? personRow('button', teamFace(e), entryName(e), Math.min(e.members.length, event.team_size) + ' of ' + event.team_size + ' players' +
					(e.members.length > event.team_size ? ' · ' + (e.members.length - event.team_size) + (e.members.length - event.team_size === 1 ? ' reserve' : ' reserves') : ''))
				: personRow('button', face(e.avatar_path, e.display_name), e.display_name, personSub(e));
			b.addEventListener('click', () => (isTeam(e) ? turnCard(entryName(e), teamPage(e.key), 1) : turnCard(STATUS_NAME[e.status], playerPage(e.key), 1)));
			return entryLine(e, b, () => TDC.cardResize(cardDlg, drawRows));
		};
		function drawRows() {
			const people = everyEntry(), group = node('div', 'mg-entry-group');
			if (people.length) group.append(...people.map(row));
			else group.append(node('p', 'muted mg-entry-none', 'Nobody yet.'));
			rows.replaceChildren(group);
			page.querySelector('.mg-places-head').replaceChildren(entriesSummary(), placesMeter(null, (e) => showEntry(e), true));   // the places at the card's head, following every change
		}
		// An account entered at once, Interested (tdc_add_entrant), its rating read afterwards
		let adding = false;
		const { reset } = personSearch(search, results, (c, tapped) => {
			const at = whereIs(c);
			if (at) { TDC.status(cardEls.status, alreadyIn(at), ''); return; }
			if (adding) return;   // tapped twice while the first is kept
			adding = true;
			TDC.busy(TDC.tapped() || page.querySelector('.mg-add-row'), (async () => {   // on the result tapped (UV, 9 Dec)
				if (!(await write(cardEls.status, () => call('tdc_add_entrant', { p_tournament_id: CID, p_player_id: c.player_id, p_status: 'interested' })))) return;
				TDC.status(cardEls.status, '', '');
				reset();
				TDC.cardResize(cardDlg, drawRows);
				search.focus();
			})().finally(() => { adding = false; }), cardEls.status);
		}, null, () => kind() === 'player');
		function addTeam(name) {
			if (name && (name.length < TEAM_NAME_MIN || name.length > TEAM_NAME_MAX)) { TDC.status(cardEls.status, 'A ' + teamWord().toLowerCase() + '\'s name is ' + TEAM_NAME_MIN + ' to ' + TEAM_NAME_MAX + ' characters.', ''); return; }
			if (!name && needsName()) { TDC.status(cardEls.status, 'Type the ' + teamWord().toLowerCase() + '\'s name first.', ''); return; }
			if (name && entriesOf().some((e) => isTeam(e) && e.name && sameName(e.name, name))) { TDC.status(cardEls.status, 'There is already a ' + teamWord().toLowerCase() + ' called ' + name + '.', ''); return; }
			if (adding) return;
			adding = true;
			let id = null;
			TDC.busy(TDC.tapped() || page.querySelector('.mg-add-row'), write(cardEls.status, async () => { id = await call('tdc_add_side', { p_competition_id: CID, p_name: name || null, p_status: 'interested' }); }).then((ok) => {
				if (ok && entryByKey(id)) turnCard(entryName(entryByKey(id)), teamPage(id), 1);   // on to the new team, to fill it (Claude's)
			}).finally(() => { adding = false; }), cardEls.status);
		}
		// The team's name as typed, offered as the one result (a pair's with
		// nothing typed, as named by its players)
		function teamOffer() {
			const name = search.value.trim(), word = teamWord().toLowerCase();
			if (!name && needsName()) { results.replaceChildren(); return; }
			const b = node('button', 'pick-result');
			b.type = 'button';
			b.append(TDCParts.person(teamFace({ picture: null }), name ? 'Add the ' + word + ' “' + name + '”' : 'Add a pair', name ? '' : 'Named by its players'));
			b.addEventListener('click', () => addTeam(name));
			results.replaceChildren(b);
		}
		const showKind = () => {
			reset();
			const team = kind() === 'team';
			search.type = team ? 'text' : 'search';
			search.placeholder = team ? 'The ' + teamWord().toLowerCase() + '’s name' + (needsName() ? '' : ' (or none)') : 'Search by name';
			search.setAttribute('aria-label', team ? teamWord() + ' name' : 'Search for a player');
			if (team) teamOffer();
		};
		search.addEventListener('input', () => { if (kind() === 'team') teamOffer(); });
		if (kindSel) kindSel.addEventListener('change', showKind);
		// The walk-ins pasted
		paste.addEventListener('input', () => { pasteAdd.disabled = !paste.value.trim(); });
		pasteAdd.addEventListener('click', () => TDC.busy(pasteAdd, (async () => {
			const names = [];
			for (const line of paste.value.split(/\r?\n/)) {
				const name = line.replace(/^\s*(?:\d+\s*[.)]|[-*•–])\s*/, '').trim();
				if (name && !names.some((n) => sameName(n, name))) names.push(name);
			}
			if (!names.length) { TDC.status(cardEls.status, 'Paste the walk-ins\' names first, one a line.', ''); return; }
			const long = names.filter((n) => n.length > 100), already = [], adding = [];
			for (const name of names) {
				if (name.length > 100) continue;
				if (whereIs({ display_name: name })) { already.push(name); continue; }
				adding.push(name);
			}
			// Made as walk-ins and entered Interested (tdc_add_walk_in_entrants,
			// which matches a walk-in already in by name and says it skipped them;
			// UV, 4 Dec: "When adding walk-ins, always add as interested"), past
			// the maximum too: only the confirmed take a place (UV, 8 Dec)
			let made = 0;
			if (adding.length && !(await write(cardEls.status, async () => {
				const rows = await call('tdc_add_walk_in_entrants', { p_tournament_id: CID, p_names: adding, p_status: 'interested' }) || [];
				for (const r of rows) if (r.skipped) already.push(r.name);
				made = new Set(rows.filter((r) => !r.skipped && r.player_id).map((r) => r.player_id)).size;
			}))) return;
			const said = [];
			if (made) said.push('Added ' + made + (made === 1 ? ' walk-in' : ' walk-ins') + ', Interested.');
			if (already.length) said.push('Already in: ' + already.join(', ') + '.');
			if (long.length) said.push((long.length === 1 ? 'One name is' : long.length + ' names are') + ' over 100 characters: shorten ' + (long.length === 1 ? 'it' : 'them') + ' in the box.');
			TDC.status(cardEls.status, said.join(' '), already.length || long.length ? '' : 'success');
			paste.value = long.join('\n');
			pasteAdd.disabled = !paste.value.trim();
			if (!made) return;
			TDC.cardResize(cardDlg, drawRows);
			paste.focus();
		})(), cardEls.status));
		showKind();
		drawRows();
		if (!RUNS) { rows.remove(); page.querySelectorAll('.mg-add-box').forEach((b) => b.remove()); }   // no rows, nothing to add with (listCard)
		// The card ends with the entry settings, a row sliding on to them
		const open = node('button', 'mg-entry mg-entry-settings');
		open.type = 'button';
		open.dataset.noDots = '';
		open.append(node('span', 'person-name', 'Entry settings'), node('span', 'person-sub', entrySummary()));
		open.addEventListener('click', () => turnCard('Entry settings', entrySettingsPage(), 1));
		page.append(open);
		return page;
	}

	// The quick buttons beside an entry on the Entries card
	// (UV, 8 Dec: "next to each player, add selector buttons (like we use for
	// the connector cards settings) so that we can set interested, confirmed
	// and paid. Withrawn, interested and confirmed: only one can be on at any
	// time. Let paid be in yellow when on and it should be independant of the
	// other three. This will not replace the page we have for each player"):
	// the card's selector buttons (.mg-size), Withdrawn, Interested, Confirmed,
	// the entry's own one on; then Paid, yellow when on. Each kept at once
	// (tdc_set_entrant). Paid here moves nobody: it is sent with the entry's
	// own status, which the database takes over "paid confirms"; a move leaves
	// Paid as it is. A league's too (UV, 15 Dec, on the panel), through the
	// functions its player's screen uses, so there Paid confirms where the season
	// says it does, and somebody suspended has Paid alone: lifting a suspension
	// is asked for on their own screen (Claude's). after(): the card's rows drawn again
	const QUICK = ['withdrawn', 'interested', 'confirmed'];
	const keepStatus = (e, s) => (!LEAGUE ? call('tdc_set_entrant', { p_entrant_id: e.key, p_status: s })
		: s === 'withdrawn' ? call('tdc_set_league_entrant', { p_entrant_id: e.key, p_status: s })
		: call('tdc_set_league_entrants_status', { p_entrant_ids: [e.key], p_status: s === 'confirmed' ? 'active' : s }));
	const keepPaid = (e, on) => (LEAGUE ? call('tdc_set_league_entrant', { p_entrant_id: e.key, p_paid: on })
		: call('tdc_set_entrant', { p_entrant_id: e.key, p_paid: on, p_status: e.status }));
	const SITE_PAID = 'Paid on the site, so it stays paid. The venue\'s owner or admin can refund it to credits.';
	// A fee raised since it was paid on the site (PM9; DECISIONS 11 Dec): what was paid against the fee
	// now, "Paid 20 of 30 · on the site", and under it the rest marked paid by hand (UV, 11 Dec: cash at
	// the bar), kept at once (tdc_set_rest_paid); shown while it owes, or once marked
	const siteWords = (x) => 'Paid' + (x.sitePaid < (event.entry_fee || 0) ? ' ' + x.sitePaid + ' of ' + event.entry_fee : '') + ' · on the site';
	// (a buy-in's: a small column beside its Paid, as Paid is there)
	function restBox(kind, id, x, fieldId) {
		const owed = (event.entry_fee || 0) - x.sitePaid;
		if (owed <= 0 && !x.restPaid) return null;
		const small = kind === 'buy_in';
		const words = small ? (owed > 0 ? 'Other ' + owed + ' by hand' : 'Rest by hand') : (owed > 0 ? 'The other ' + owed + ' paid by hand' : 'The rest paid by hand');
		const box = div('<label for="' + fieldId + '">' + words + '</label><input type="checkbox" id="' + fieldId + '">');
		box.className = small ? 'mg-captain mg-rest-paid' : 'field mg-player-paid mg-rest-paid';
		const tick = box.querySelector('input');
		tick.checked = !!x.restPaid;
		tick.addEventListener('change', () => TDC.busy(tick, write(cardEls.status, () => call('tdc_set_rest_paid', { p_kind: kind, p_id: id, p_paid: tick.checked }))
			.then((ok) => { if (!ok) tick.checked = !tick.checked; }), cardEls.status));
		return box;
	}
	// Refund to credits (Payments Stage 2, step 4; tdc_refund_to_credits): what was paid on the site
	// back onto the balance of each who paid, what they paid (UV, 15 Dec), the entry or buy-in unpaid again. Asked first: refunding a
	// withdrawn player is the club's call (Q7)
	function refundButton(kind, id, what, after) {
		const b = node('button', 'btn btn-secondary btn-sm mg-refund', 'Refund to credits');
		b.type = 'button';
		b.addEventListener('click', () => {
			if (!confirm('Refund ' + what + ' to credits?\n\nWhat was paid on the site goes back onto the balance of whoever paid it, and it is unpaid again.')) return;
			let words = '';
			TDC.busy(b, write(cardEls.status, async () => { words = (await call('tdc_refund_to_credits', { p_kind: kind, p_id: id })).words; })
				.then((ok) => { if (!ok) return; if (after) after(); TDC.status(cardEls.status, words, 'success'); }), cardEls.status);
		});
		return b;
	}
	function quickButtons(e, after) {
		const name = entryName(e), box = node('div', 'mg-quick');
		const send = (b, run, said) => TDC.busy(b, (async () => {
			if (!(await write(cardEls.status, run))) { pick.set(e.status); return; }
			const now = entryByKey(e.key);
			TDC.status(cardEls.status, said(now && now.status !== e.status ? now.status : null), 'success');
			after();
		})(), cardEls.status);
		// One of the three: the site's choice buttons (TDCParts.choices), the entry's own on
		const pick = TDCParts.choices(QUICK.map((s) => [s, STATUS_NAME[s]]), e.status, (s) => {
			if (s === e.status) return;
			send(pick.el.querySelector('[data-choice="' + s + '"]'), () => keepStatus(e, s), () => name + (s === 'withdrawn' ? ' withdrew.' : ' moved to ' + STATUS_NAME[s] + '.'));
		}, name + ': which status');
		const paid = node('button', 'mg-size mg-quick-paid' + (e.paid ? ' is-on' : ''), 'Paid');
		paid.type = 'button';
		paid.dataset.noDots = '';
		paid.setAttribute('aria-pressed', e.paid ? 'true' : 'false');
		paid.setAttribute('aria-label', name + ': paid');
		// Paid on the site: locked (UV, 11 Dec, Q4); only Refund to credits undoes it. The button
		// keeps its one word (the name beside it needs the room); a tap says why
		if (e.site) {
			paid.setAttribute('aria-label', name + ': paid on the site');
			paid.addEventListener('click', () => TDC.status(cardEls.status, SITE_PAID, ''));
		} else paid.addEventListener('click', () => send(paid, () => keepPaid(e, !e.paid), (moved) => name + (e.paid ? ' not paid.' : ' paid' + (moved ? ', so moved to ' + STATUS_NAME[moved] : '') + '.')));
		if (e.status !== 'suspended') box.append(pick.el);
		box.append(paid);
		return box;
	}

	// The Entries card's entry settings (UV, 4 Dec: "Max entries should be a
	// setting on the confirmed pop-up card. Same for entree fee and entry mode
	// and listed publicly"; the maximum moved to the Format card on 8 Dec, UV:
	// "The max players in a tournament should be set on the format pop-up", and
	// is on both since 15 Dec, maxPart), on a screen of their own slid to from the card's
	// foot, with their own Save (UV, 4 Dec, on the panel; the screen, Claude's:
	// the list's adding is kept at once, so no Save sits beside it). Save keeps
	// them and goes back to the list; Back leaves them as they were.
	// Laid out as connected cards (UV, 11 Dec, ui-list 335: "update to the new UI
	// style where possible with connected cards and toggles where necessary";
	// TDCRuleTree.levels): the Entry fee on top; under it, joined by a line, How
	// players get in, a table that is the picker, as the Status card's (UV: "The
	// explanation should be with the button"; DECISIONS 11 Dec): a column a way
	// in, a row what it lets happen, the chosen column in a green card (ui-list
	// 336); then a card a switch, each with its own words: Pay on the site (Paid
	// at with several venues), the prize money's Summary and Paid confirms under it
	// (on by default as for every new tournament). A card on goes green with its
	// line. Visible to public is on the Status card (publicCard; UV, 15 Dec).
	const ENTRY_MODE = { td_only: 'I add everybody myself', interested: 'Anyone can mark themselves interested', self_confirm: 'Anyone can confirm their own entry' };
	// Only what differs between the ways in (UV, 11 Dec: "look for redundancies"):
	// players put themselves down only while Open, and in neither way but "I add
	// everybody" (entryRow, tdc_enter_tournament); Anyone can confirm their own
	// entry lets them confirm without paying (UV, 11 Dec: the table says so).
	// Paying is the Pay on the site card's, which says when the way chosen hides
	// it ("I add everybody" shows players no entry box, so no Pay: entryRow)
	const ENTRY_COLS = [['td_only', 'You add everybody'], ['interested', 'They mark interest'], ['self_confirm', 'They confirm']];
	const ENTRY_POWERS = [
		['Players put their own name down <sup>1</sup>', 0, 1, 1],
		['Players confirm themselves, without paying', 0, 0, 1]
	];
	const entryTable = () => '<table class="mg-roles mg-picker mg-entry-table"><thead><tr><td></td>' +
		ENTRY_COLS.map(([k, w]) => '<th scope="col" data-col="' + k + '" role="button" tabindex="0" aria-pressed="false">' + w + '</th>').join('') + '</tr></thead><tbody>' +
		ENTRY_POWERS.map(([what, ...can]) => '<tr><th scope="row">' + what + '</th>' + can.map((c, i) => '<td data-col="' + ENTRY_COLS[i][0] + '">' + DOT[c ? 2 : 0] + '</td>').join('') + '</tr>').join('') +
		'</tbody></table><p class="hint mg-roles-key"><sup>1</sup> While it is Open for entries.</p>';
	const MAX_MIN = 2, MAX_MAX = 1024;
	// The format or the maximum changed and the places that win no longer suit it: said on the page, and
	// asked for again where they are set (UV, 15 Dec; parts/prize.js, fits)
	const placesAsked = (ok) => {
		if (ok && event.prize && !TDCPrize.fits(event.prize, prizeNow().format, event.max_entries)) TDC.status(statusEl, 'The places that win no longer fit this format. Set them again in the Entry settings, on the Players card.', '');
		return ok;
	};
	const entrySummary = () => [TDCPrize.feeWords(feeNow()) || 'Free',
		ENTRY_MODE[event.entry_mode] || ENTRY_MODE.td_only].concat(PAYMENTS && PAYMENTS.pay_online && event.entry_fee_in === 'credits' ? ['Paid on the site'] : []).join(' · ');
	// Pay on the site (Payments Stage 2; UV, 11 Dec, Q14: on the entry settings): off for a new
	// tournament until turned on. Paid at the venue it is played at; with several, the one chosen
	// here (Q12). Its words say what players will be offered
	function payHint(on, venueId) {
		const vs = PAYMENTS.venues || [], v = vs.length === 1 ? vs[0] : vs.find((x) => x.id === venueId);
		if (!vs.length) return 'Add the venue it is played at first: players pay into its credits.';
		if (!v) return 'Choose the venue it is paid at.';
		if (!v.sells_credits) return v.name + ' doesn\'t sell credits on the site, so its players pay whoever runs it.';
		const how = 'Players on the list pay the entry fee from their credits at ' + v.name;
		return on ? how + (v.online ? ', topping up online what is short.' : '. It doesn\'t take payments online yet, so a player short of credits adds them at the club.')
			: 'Off: players pay whoever runs it, and you tick Paid. On: ' + how.charAt(0).toLowerCase() + how.slice(1) + '.';
	}
	// A connected card holding the site's switch and its words (a card of the rule tree)
	function switchCard(key, id, label, cls, extra) {
		const card = div('<div class="field field-beside"><label for="' + id + '">' + label + '</label><input type="checkbox" id="' + id + '"></div>' + (extra || '') +
			'<p class="hint mg-set-said' + (cls ? ' ' + cls + '-hint' : '') + '"></p>');
		card.className = 'mg-break mg-break-wide mg-set-switch' + (cls ? ' ' + cls + '-field' : '');
		card.dataset.key = key;
		return card;
	}
	// What Save does to money paid on the site when the fee changes (PM9; DECISIONS 11 Dec; UV, 11 Dec:
	// the director told before Save, under the fee, and after it, on the card's line). Lowered: what was
	// paid past the new fee goes back at once. Raised: those who paid on the site owe the rest and are
	// told (not a withdrawn player, nor one whose rest is marked paid by hand); paid by hand stays paid.
	// A fee moved to cash is no credits owed, so all of it goes back. fee: as TDCPrize takes it
	function feeEffect(fee) {
		if (!PAYMENTS || !Number.isInteger(fee.amount) || fee.amount < 0) return null;
		const was = feeNow(), from = event.entry_fee || 0, to = fee.in === 'credits' ? fee.amount : 0, site = PAYMENTS.site_paid || {};
		const status = new Map();
		for (const e of entriesOf()) { status.set(e.key, e.status); for (const b of e.buy_ins || []) status.set(b.id, e.status); }
		const all = (site.entries || []).concat(site.buy_ins || []);
		const payments = (n) => (n === 1 ? '1 payment' : n + ' payments') + ' made on the site';
		const hand = Number(PAYMENTS.paid_by_hand) || 0;
		const stay = (then) => (hand ? (hand === 1 ? '1 marked paid by hand stays' : hand + ' marked paid by hand stay') + ' paid' + then + '.' : '');
		// (a first cash fee asks nothing of those already ticked: Paid may have been ticked before it was written down)
		const byHand = fee.in !== was.in ? (was.amount > 0 ? stay('') : '') : fee.amount > was.amount && (was.amount > 0 || fee.in === 'credits') ? stay(': collect the difference yourself')
			: fee.amount < was.amount && fee.in === 'cash' ? stay(': give back the difference yourself') : '';
		let before = '', after = '';
		if (to < from) {
			const back = all.filter((x) => x.paid > to), credits = back.reduce((t, x) => t + x.paid - to, 0);
			if (back.length) {
				before = 'Saving gives back ' + credits + ' credits at once, on ' + payments(back.length) + ', and tells each player.';
				after = credits + ' credits went back on ' + payments(back.length) + '; each player was told.';
			}
		} else if (to > from) {
			const owe = all.filter((x) => x.paid < to && !x.rest_paid && status.get(x.id) !== 'withdrawn');
			const same = owe.length && owe.every((x) => x.paid === owe[0].paid) ? ', ' + (to - owe[0].paid) + ' credits each' : '';
			if (owe.length) {
				before = 'Saving asks for the rest on ' + payments(owe.length) + same + ', and tells each player.';
				after = payments(owe.length) + (owe.length === 1 ? ' now owes' : ' now owe') + ' the rest; each player was told.';
			}
		}
		return before || byHand ? { before: (before + ' ' + byHand).trim(), after: (after + ' ' + byHand).trim() } : null;
	}
	// A part (UV, 15 Dec: "Just copy it over"), shown on its own screen from the
	// Entries card (entrySettingsPage) and on the Players card under the team
	// size (teamCard), the same in both: { page, wrong() what is wrong or '',
	// changes() those that differ from what is kept, payChanged(),
	// keepPay() Pay on the site written, effect() what the fee does to money paid
	// (feeEffect), kept() its words drawn again after a save }
	function entryPart() {
		// Cash on the left and credits on the right (UV, 15 Dec), the currency beside a cash amount
		const fee = div('<span class="mg-break-num-name">Entry fee</span>' +
			'<div class="pz-tog"><span>Cash</span><input type="checkbox" id="mg-set-fee-in" aria-label="Entry fee in credits"><span>Credits</span></div>' +
			'<div class="mg-add-row pz-fee"><select id="mg-set-fee-currency" aria-label="Currency"></select><input type="number" id="mg-set-fee" inputmode="numeric" min="0" max="10000000" step="1" aria-label="Entry fee"></div>' +
			'<p class="hint mg-set-said">0 is free to enter.</p>');
		fee.className = 'mg-break mg-break-wide mg-set-fee-card';
		fee.dataset.key = 'fee';
		const open = !locked();
		const feeBox = fee.querySelector('#mg-set-fee'), inCredits = fee.querySelector('#mg-set-fee-in'), currency = fee.querySelector('#mg-set-fee-currency');
		const was = feeNow();
		feeBox.value = String(was.amount);
		inCredits.checked = was.in === 'credits';
		currency.append(new Option(was.currency, was.currency, true, true));
		// The currencies of the venues with us, one more to choose from each time a club abroad joins
		if (open) rpc('tdc_currencies').then((r) => must(r, 'the currencies')).then((list) => {
			for (const x of list || []) if (![...currency.options].some((o) => o.value === x.currency)) currency.append(new Option(x.currency, x.currency));
		}).catch((e) => TDC.error(AREA, 'the currencies could not be read.', e, cardEls.status));
		const typed = () => ({ in: inCredits.checked ? 'credits' : 'cash', amount: feeBox.value === '' ? 0 : Number(feeBox.value), currency: currency.value });
		let page = null;
		// Its prize money, subsidy and places that win, and at the very end the Summary (parts/prize.js)
		// What has come in is counted at the fee as kept, so at one being typed it is everybody paid at that
		const draft = () => {
			const to = typed(), n = event.fee_count;
			return Object.assign(prizeNow(), { fee: to, max: most.value() }, n && (to.in !== was.in || to.amount !== was.amount) ? { count: { paid: n.paid, in: n.paid * (to.amount || 0) } } : {});
		};
		// The Format card's maximum (maxPart), between the fee and the fund the two come to
		let prize = null;
		const most = maxPart(() => { if (prize) TDC.cardResize(cardDlg, prize.refresh); });
		const maxCard = node('div', 'mg-break mg-break-wide mg-format-max');
		maxCard.dataset.key = 'max';
		maxCard.append(node('span', 'mg-break-num-name', 'Maximum entrants'), ...most.parts);
		prize = TDCPrize.part(draft, { prize: event.prize, resize: (change) => TDC.cardResize(cardDlg, change), onChange: () => paint(), say: (why) => TDC.status(cardEls.status, why || '', '') });
		const ways = div('<span class="mg-break-num-name">How players get in</span>' + entryTable());
		ways.className = 'mg-break mg-break-wide mg-set-ways';
		ways.dataset.key = 'ways';
		// Pay on the site, once the tournament is made (PAYMENTS: whoever runs it)
		const pay = PAYMENTS ? switchCard('pay', 'mg-set-pay', 'Pay on the site', 'mg-set-pay',
			'<div class="field mg-set-pay-venue-field"><label for="mg-set-pay-venue">Paid at</label><select id="mg-set-pay-venue"></select></div>') : null;
		const confirms = switchCard('paid_confirms', 'mg-set-paid-confirms', 'Paid confirms', 'mg-set-paid-confirms');
		const [prizeCard, subsidyCard, placesCard, summaryCard] = prize.cards;
		page = TDCRuleTree.levels('', [{ top: fee }, { wide: maxCard }, { wide: prizeCard }, { wide: subsidyCard }, { wide: placesCard }, { wide: ways }].concat(pay ? [{ wide: pay }] : [], [{ wide: summaryCard }, { wide: confirms }]));
		page.classList.add('mg-entry-set');
		const q = (c) => page.querySelector(c);
		const feeIn = q('#mg-set-fee'), table = q('.mg-entry-table'), paidConfirms = q('#mg-set-paid-confirms');
		const payOn = q('#mg-set-pay'), payVenue = q('#mg-set-pay-venue'), payWords = q('.mg-set-pay-hint');
		let mode = ENTRY_MODE[event.entry_mode] ? event.entry_mode : 'td_only';
		let sayPay = () => {};
		paidConfirms.checked = event.paid_confirms !== false;
		q('.mg-set-paid-confirms-hint').textContent = 'A player who pays is confirmed, while a place is free.';
		function paint() {
			if (!page) return;
			const on = { fee: Number(feeBox.value) > 0, max: most.value() != null, ways: true, pay: !!(pay && inCredits.checked && pay.querySelector('#mg-set-pay').checked), paid_confirms: page.querySelector('#mg-set-paid-confirms').checked };
			TDCRuleTree.paint(page, (k) => (k in on ? on[k] : prize.isOn(k)), () => open);
			if (pay) [pay, pay.previousElementSibling].forEach((x) => x.toggleAttribute('hidden', !inCredits.checked));   // a cash fee is never paid on the site
		}
		if (pay) {
			q('.mg-set-pay-venue-field').hidden = (PAYMENTS.venues || []).length < 2;
			payOn.checked = !!PAYMENTS.pay_online;
			payVenue.append(new Option('Choose…', '', false, !PAYMENTS.chosen_venue_id),
				...(PAYMENTS.venues || []).map((v) => new Option(v.name, v.id, false, v.id === PAYMENTS.chosen_venue_id)));
			sayPay = () => { payWords.textContent = payHint(payOn.checked, payVenue.value || null) +
				(payOn.checked && mode === 'td_only' ? ' While you add everybody yourself, players see no Pay: choose a way in where they mark interest or confirm.' : ''); };
			payOn.addEventListener('change', () => { sayPay(); paint(); });
			payVenue.addEventListener('change', sayPay);
			sayPay();
		}
		// The table picks the way in (as the Status table: a tap on a column, its heading or any of its cells)
		const mark = () => {
			table.querySelectorAll('[data-col]').forEach((c) => c.classList.toggle('is-picked', c.dataset.col === mode));
			table.querySelectorAll('thead [data-col]').forEach((h) => h.setAttribute('aria-pressed', h.dataset.col === mode ? 'true' : 'false'));
		};
		const pick = (key) => { if (!open) return; mode = key; mark(); sayPay(); };
		table.addEventListener('click', (e) => { const c = e.target.closest('[data-col]'); if (c) pick(c.dataset.col); });
		table.addEventListener('keydown', (e) => { const c = e.target.closest('thead [data-col]'); if (c && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); pick(c.dataset.col); } });
		paidConfirms.addEventListener('change', paint);
		// The fee changed: what Save does to what was paid on the site, under it (feeEffect), and the sums below follow
		const feeSaid = q('.mg-set-fee-card .mg-set-said');
		const sayFee = () => { const fx = feeEffect(typed()); feeSaid.textContent = '0 is free to enter.' + (fx ? ' ' + fx.before : ''); };
		const feeShown = () => TDC.cardResize(cardDlg, () => {
			const credits = inCredits.checked;
			q('.pz-fee').classList.toggle('is-alone', credits);
			q('.pz-tog').classList.toggle('is-credits', credits);
			sayFee();
			prize.refresh();
		});
		feeIn.addEventListener('input', feeShown);
		currency.addEventListener('change', feeShown);
		// Credits only where the club takes payments on the site. With no venue yet, the venue first;
		// where it can't, how to set payments up, and the switch slides back to Cash once that is closed
		// (UV, 15 Dec). A fee already in credits stays where it was
		const VENUE_FIRST = 'Add the venue it is played at first: players pay into its credits.';
		const takesCredits = () => was.in === 'credits' || !!(PAYMENTS && (PAYMENTS.venues || []).some((v) => v.sells_credits));
		const toCash = () => { inCredits.checked = false; feeShown(); };
		inCredits.addEventListener('change', () => {
			feeShown();
			if (!inCredits.checked || takesCredits()) return;
			if (!event.venues.length) { setTimeout(() => { toCash(); feeSaid.textContent = VENUE_FIRST; }, 400); return; }   // said under the switch, the card's own line being far below it
			TDCContact.credits().then(toCash);
		});
		mark();
		feeShown();
		const wrong = () => {
			const f = typed();
			if (!(Number.isInteger(f.amount) && f.amount >= 0)) return 'The entry fee is a whole ' + (f.in === 'cash' ? 'amount' : 'number of credits') + ', 0 or more.';
			if (f.in === 'credits' && !takesCredits()) return VENUE_FIRST;
			return most.wrong() || prize.wrong() || (ENTRY_MODE[mode] ? '' : 'Choose how people get in.');
		};
		const changes = () => {
			const now = { entry_mode: event.entry_mode, paid_confirms: event.paid_confirms !== false }, to = typed(), kept = feeNow();
			return Object.assign(Object.fromEntries(Object.entries({ entry_mode: mode, paid_confirms: paidConfirms.checked }).filter(([k, v]) => v !== now[k])),
				to.in !== kept.in || to.amount !== kept.amount || (to.in === 'cash' && to.currency !== kept.currency) ? { fee: to } : {},
				most.value() !== (event.max_entries || null) ? { max_entries: most.value() } : {},
				prize.changed() ? { prize: prize.value() } : {});
		};
		// Pay on the site and its venue, when changed (tdc_set_competition_payments)
		const venueNow = () => payVenue.value || null, several = () => (PAYMENTS.venues || []).length > 1;
		const payChanged = () => !!(pay && PAYMENTS && inCredits.checked && (payOn.checked !== !!PAYMENTS.pay_online || (several() && venueNow() !== (PAYMENTS.chosen_venue_id || null))));
		const keepPay = async () => {
			if (!payChanged()) return true;
			const args = { p_competition_id: CID, p_pay_online: payOn.checked };
			if (several()) Object.assign(args, venueNow() ? { p_pay_venue_id: venueNow() } : { p_clear_venue: true });
			return write(cardEls.status, () => call('tdc_set_competition_payments', args));
		};
		return { page, wrong, changes, payChanged, keepPay, effect: () => feeEffect(typed()), kept: sayFee };
	}
	// The team size with the entry settings under it, one Save for both: on the Players card
	// (teamCard) and slid to from the Entries card's foot, the same in both (UV, 15 Dec).
	// save(): false when not kept, else { said } what the new fee did to money already paid
	function playersPart() {
		const size = sizePart(), entry = entryPart();
		const save = async () => {
			const why = size.wrong() || entry.wrong();
			if (why) { TDC.status(cardEls.status, why, ''); return false; }
			const changes = entry.changes(), fx = 'fee' in changes ? entry.effect() : null;   // counted before the save, from what was paid until now
			Object.assign(changes, size.changes());
			if (Object.keys(changes).length && !(await commit(changes, cardEls.status))) return false;
			if (!(await entry.keepPay())) return false;
			entry.kept();
			return { said: fx ? fx.after : '' };
		};
		return { page: playersPage([LABEL.team, size.page], ['Entry settings', entry.page]), save };
	}
	function entrySettingsPage() {
		const part = playersPart(), page = part.page;
		const back = () => turnCard(ENTRIES, listPage(), -1);
		page.tdcBack = back;
		page.tdcSave = () => part.save().then((kept) => {
			if (!kept) return false;
			back();
			TDC.status(cardEls.status, ('Entry settings saved. ' + kept.said).trim(), 'success');
			return false;   // the card stays, back on its list
		});
		return page;
	}

	// An entry's Paid and moves, each kept as it is done (UV, 4 Dec: "paid and
	// other controls should save automatically (so no save button)"): Paid, the
	// site's switch, which moves nobody; then Move to the other list (either, for a withdrawn
	// entry), Withdraw and Remove in a row. A move redraws the buttons, and a
	// player's screen takes the new list's name as its title; Remove goes back to
	// the list. The same for a player and a team.
	function entryControls(key) {
		const box = div('<div class="field mg-player-paid"><label for="mg-entry-paid">Paid</label><input type="checkbox" id="mg-entry-paid"></div>' +
			'<div class="mg-player-actions"></div>');
		box.className = 'mg-entry-controls';
		const paid = box.querySelector('input'), acts = box.querySelector('.mg-player-actions');
		paid.checked = !!entryByKey(key).paid;
		if (entryByKey(key).site) {
			paid.disabled = true;
			box.querySelector('label').textContent = siteWords(entryByKey(key));
			const rest = restBox('entry', key, entryByKey(key), 'mg-entry-rest');
			if (rest) box.querySelector('.mg-player-paid').after(rest);
			// Refund to credits: the venue's owner or an admin, or the site owner (UV, 11 Dec, Q4 with
			// Q7), asked first; anyone else is told who can
			if (PAYMENTS && PAYMENTS.may_refund) {
				// Refunded: the Paid switch as for any entry, unpaid
				const refund = refundButton('entry', key, entryName(entryByKey(key)) + '\'s entry', () => TDC.cardResize(cardDlg, () => {
					refund.remove();
					if (rest) rest.remove();
					paid.disabled = false;
					paid.checked = !!(entryByKey(key) || {}).paid;
					box.querySelector('label').textContent = 'Paid';
				}));
				(rest || box.querySelector('.mg-player-paid')).after(refund);
			}
			else box.querySelector('.mg-player-paid').append(node('div', 'hint', SITE_PAID));
		}
		// The entry's status and Paid together (tdc_set_entrant), kept at once
		const set = (fields) => write(cardEls.status, () => call('tdc_set_entrant', Object.assign({ p_entrant_id: key },
			'status' in fields ? { p_status: fields.status } : {}, 'paid' in fields ? { p_paid: fields.paid } : {})));
		// Paid moves nobody, as the list cards' quick buttons (quickButtons): UV,
		// 8 Dec, asked whether the two should agree, "Go with your recommendations
		// for now"; from 4 Dec until then ticking it moved the entry to Confirmed
		// ("Paid should always be confirmed"). It is sent with the entry's own
		// status, which tdc_set_entrant takes over the tournament's "paid confirms"
		paid.addEventListener('change', () => TDC.busy(paid, (async () => {
			const e = entryByKey(key);
			if (!(await set({ paid: paid.checked, status: e.status }))) paid.checked = !!(entryByKey(key) || {}).paid;
		})(), cardEls.status));
		function drawActs() {
			const e = entryByKey(key);
			const moves = Object.keys(STATUS_NAME).filter((s) => s !== e.status).map((s) => {
				const b = node('button', 'btn btn-secondary btn-sm', s === 'withdrawn' ? 'Withdraw' : 'Move to ' + STATUS_NAME[s]);
				b.type = 'button';
				b.addEventListener('click', () => TDC.busy(b, (async () => {
					// A move leaves Paid as it is, as the quick buttons' (8 Dec; leaving
					// Confirmed took it off until then)
					if (!(await set({ status: s }))) return;
					if (!isTeam(e)) cardEls.title.textContent = STATUS_NAME[s];
					TDC.status(cardEls.status, entryName(e) + (s === 'withdrawn' ? ' withdrew.' : ' moved to ' + STATUS_NAME[s] + '.'), 'success');
					drawActs();
				})(), cardEls.status));
				return b;
			});
			const remove = node('button', 'btn btn-danger btn-sm', 'Remove');
			remove.type = 'button';
			// Off the tournament (tdc_remove_entrant). UV, 4 Dec: "Delete outright";
			// the live database keeps anybody who has played, marked Withdrawn, and
			// says so (Q26)
			remove.addEventListener('click', () => TDC.busy(remove, (async () => {
				const name = entryName(entryByKey(key));
				let res = null;
				if (!(await write(cardEls.status, async () => { res = await call('tdc_remove_entrant', { p_entrant_id: key }); }))) return;
				turnCard(ENTRIES, listPage(), -1);
				if (res === 'withdrawn') TDC.status(cardEls.status, name + ' has played, so they are marked Withdrawn and kept in the draw’s history.', '');
			})(), cardEls.status));
			acts.replaceChildren(...moves, remove);
		}
		drawActs();
		return box;
	}


	// Connecting a walk-in to an account (UV, 4 Dec: "connect account to walk-in
	// should be done on the player pop-up"), as the live Entrants does it
	// (tournaments.md, "Walk-ins from Entrants, and connecting them"): the
	// director asks and the account's owner accepts. A search for accounts,
	// opening on the walk-in's own name with whom it finds (UV, 15 Dec), a
	// tap asking that person at once; then they stay under the search, picture
	// and name, until they accept, a cross taking the request back, and once
	// they have accepted the search goes, the player having an account (UV, 15
	// Dec, on the panel). Somebody else chosen meanwhile is asked in their place
	// (tdc_ask_to_connect, tdc_cancel_connect; the request as
	// tdc_tournament_connect_requests gives it, the entry's asked).
	const ASK_EVERY = 5000;   // ms between looks at whether they have answered, while the card is up
	function connectBox(key) {
		const box = div('<div class="field mg-add"><label for="mg-connect-search">Connect an account</label>' +
			'<input type="search" id="mg-connect-search" autocomplete="off" maxlength="100" placeholder="Search by name"></div>' +
			'<div class="player-pick"><div class="pick-results"></div></div><div class="mg-connect-waiting"></div>');
		box.className = 'mg-add-box mg-connect';
		const search = box.querySelector('input'), waiting = box.querySelector('.mg-connect-waiting');
		let timer = null, misses = 0;
		const { reset } = personSearch(search, box.querySelector('.pick-results'), (c) => {
			const at = whereIs(c);
			if (at) { TDC.status(cardEls.status, alreadyIn(at), ''); return; }
			TDC.busy(TDC.tapped() || search, (async () => {   // on the account tapped (UV, 9 Dec)
				if (!(await write(cardEls.status, () => call('tdc_ask_to_connect', { p_tournament_id: CID, p_walk_in_player_id: entryByKey(key).person_id, p_account_player_id: c.player_id })))) return;
				TDC.status(cardEls.status, 'Asked ' + c.display_name + ' to connect. They are told, and accept from their own account.', 'success');
				TDC.cardResize(cardDlg, draw);
			})(), cardEls.status);
		});
		// Their own name in the search, as if typed; the field is not focused, so
		// no keyboard comes up
		const suggest = () => { search.value = entryByKey(key).display_name; search.dispatchEvent(new Event('input')); };
		function draw() {
			const e = entryByKey(key);
			clearInterval(timer);
			if (!e) return;
			if (!e.asked) { waiting.replaceChildren(); suggest(); return; }
			reset();
			const who = e.asked.display_name, row = personRow('mg-official', face(e.asked.avatar_path, who), who, 'Asked to connect · waiting for them to accept');
			row.append(TDCParts.cross('Take back the request to ' + who, (b) => TDC.busy(b, (async () => {
				if (!(await write(cardEls.status, () => call('tdc_cancel_connect', { p_request_id: e.asked.id })))) return;
				TDC.status(cardEls.status, 'Request cancelled.', 'success');
				TDC.cardResize(cardDlg, draw);
			})(), cardEls.status)));
			waiting.replaceChildren(row);
			timer = setInterval(answered, ASK_EVERY);
		}
		// The page does not read itself again under an open card (onLive), so this
		// one looks whether its own request is still waiting. Gone: the tournament
		// is read again; accepted, the player's screen is drawn as an account's,
		// declined, the search is as it was
		let looking = false;
		async function answered() {
			if (!box.isConnected || !cardDlg.open) { clearInterval(timer); return; }
			const e = entryByKey(key);
			if (looking || document.visibilityState !== 'visible' || !e || !e.asked) return;
			looking = true;
			try {
				const still = await call('tdc_tournament_connect_requests', { p_tournament_id: CID });
				misses = 0;
				const here = entryByKey(key);
				// Still waiting, or cancelled or asked anew on this card meanwhile
				if (still.some((r) => r.id === e.asked.id) || !here || !here.asked || here.asked.id !== e.asked.id) return;
				const who = e.asked.display_name;
				if (!(await refresh(null, 'live')) || !box.isConnected) return;
				const now = entryByKey(key);
				if (now && now.walk_in) {
					TDC.cardResize(cardDlg, draw);
					if (!now.asked) TDC.status(cardEls.status, 'Not connected: ' + who + ' declined, or the request was taken back.', '');
					return;
				}
				clearInterval(timer);
				if (!now) return;
				TDCCard.swap(playerPage(key));
				TDC.status(cardEls.status, who + ' accepted.', 'success');
			} catch (err) {
				// One miss is a phone waking; the second in a row is said on the card
				misses += 1;
				if (misses === 2) TDC.error(AREA, 'whether they have accepted could not be read; trying again.', err, cardEls.status);
				else console.error('[' + AREA + '] whether a request was answered could not be read; trying again.', err);
			} finally { looking = false; }
		}
		draw();
		return box;
	}
	// Buying in again (UV, 4 Dec: "so should the second buy in. Second buy-in
	// should be on by default and no setting needed"), as the live Entrants'
	// (tournament-formats.md §8): Buy in again on a confirmed player once a
	// match is started, in a draw that knocks people out (nobody is knocked out
	// of a table alone); each buy-in its badge ("2nd buy-in"), its own Paid and
	// a cross; no limit, the director's call. It records only: the player is
	// put back on the draw by dragging them onto a place. Null where there is
	// nothing to show.
	const knocksOut = () => isKnockout() || isGroups();   // tdc_add_buy_in refuses every round robin, a knockout after it too
	function buyInBox(key) {
		const e0 = entryByKey(key);
		if (!e0 || !((e0.buy_ins || []).length || (e0.status === 'confirmed' && playStarted() && knocksOut()))) return null;
		const box = node('div', 'mg-buy-ins');
		function draw() {
			const e = entryByKey(key), list = e.buy_ins || [];
			box.replaceChildren(...list.map((b, i) => {
				const row = node('div', 'mg-buy-in');
				row.append(node('span', 'badge mg-buy-in-badge', ORDINAL(i + 2) + ' buy-in'));
				const pid = 'mg-buy-paid-' + i;
				const paidBox = div('<label for="' + pid + '">Paid</label><input type="checkbox" id="' + pid + '">');
				paidBox.className = 'mg-captain';
				const tick = paidBox.querySelector('input');
				tick.checked = !!b.paid;
				// Owing the rest of a raised fee, the short words, as the row is narrow (PM9)
				if (b.site) { tick.disabled = true; paidBox.querySelector('label').textContent = b.sitePaid < (event.entry_fee || 0) ? 'Paid ' + b.sitePaid + ' of ' + event.entry_fee : 'Paid · on the site'; }
				tick.addEventListener('change', () => TDC.busy(tick, write(cardEls.status, () => call('tdc_set_buy_in_paid', { p_buy_in_id: b.id, p_paid: tick.checked }))
					.then((ok) => { if (!ok) tick.checked = !tick.checked; }), cardEls.status));
				const cross = TDCParts.cross('Remove the ' + ORDINAL(i + 2) + ' buy-in', () => {
					if (!confirm('Remove the ' + ORDINAL(i + 2) + ' buy-in? The draw is not changed.')) return;
					TDC.busy(cross, write(cardEls.status, () => call('tdc_remove_buy_in', { p_buy_in_id: b.id })).then((ok) => { if (ok) TDC.cardResize(cardDlg, draw); }), cardEls.status);
				});
				cross.hidden = !!b.site;   // money on the site keeps its record (tdc_remove_buy_in refuses)
				row.append(paidBox, cross);
				const rest = b.site ? restBox('buy_in', b.id, b, 'mg-buy-rest-' + i) : null;
				if (rest) row.append(rest);
				if (b.site && PAYMENTS && PAYMENTS.may_refund) row.append(refundButton('buy_in', b.id, 'the ' + ORDINAL(i + 2) + ' buy-in', () => TDC.cardResize(cardDlg, draw)));
				return row;
			}));
			if (e.status === 'confirmed' && playStarted() && knocksOut()) {
				const again = node('button', 'btn btn-secondary btn-sm mg-buy-again', 'Buy in again');
				again.type = 'button';
				again.dataset.noDots = '';
				again.addEventListener('click', () => TDC.busy(again, (async () => {
					if (!(await write(cardEls.status, () => call('tdc_add_buy_in', { p_entrant_id: key, p_paid: false })))) return;
					TDC.status(cardEls.status, entryName(entryByKey(key)) + ' has bought in again. Put them back on the draw by dragging them onto a place.', 'success');
					TDC.cardResize(cardDlg, draw);
				})(), cardEls.status));
				box.append(again);
			}
		}
		draw();
		return box;
	}
	// A player's card, slid to from the Entries card, where Back
	// returns: the picture large with the rating badge (none for a walk-in), the
	// display name and the player's name, the star as the profile draws it
	// (cream, green if it is you; a walk-in has none), then Paid and the moves,
	// each kept at once (entryControls). Titled with the list they are on.
	function playerPage(key) {
		const p = entryByKey(key);
		const page = div('<div class="mg-player"><span class="mg-player-pic"></span>' +
			'<span class="mg-player-name"></span><span class="mg-player-full"></span></div>' +
			'<div class="mg-player-star"></div>');
		const q = (c) => page.querySelector(c);
		const badge = node('span', 'mg-player-badge');
		const setBadge = (r) => {
			badge.textContent = ratingText(r) || '–';
			badge.setAttribute('aria-label', ratingText(r) ? 'Rating ' + ratingText(r) + ' out of 10' : 'No rating');
		};
		setBadge(p.rating);
		q('.mg-player-pic').append(face(p.avatar_path, p.display_name));
		if (!p.walk_in) q('.mg-player-pic').append(badge);   // a walk-in has no rating, so no badge, as on its row
		q('.mg-player-name').textContent = p.display_name;
		q('.mg-player-full').append(personSub(p) || '');
		page.append(entryControls(key));
		if (p.walk_in) page.append(connectBox(key));
		const buyIns = buyInBox(key);
		if (buyIns) page.append(buyIns);
		// The star and a fresh rating from the profile, the dots on the star's place
		// meanwhile; a walk-in has no profile to read
		const starBox = q('.mg-player-star');
		if (p.walk_in) starBox.replaceChildren(node('p', 'muted mg-player-nostar', 'A walk-in has no account, so no star or rating.'));
		else {
			TDC.busy(starBox, (async () => {
				const profile = await profileOf(p.player_id);
				setBadge(ratingOf(profile));
				const { svg } = TDCStar.draw('Star for ' + p.display_name, [{ counts: starCounts(profile), adjusted: true, cls: profile.player.is_me ? '' : 'star-cream' }], STAR_SET, STAR_SPOKES, { stats: true });
				starBox.replaceChildren(svg);
			})().catch((e) => TDC.error(AREA, 'the player\'s star could not be read.', e, cardEls.status)), cardEls.status);
		}
		page.tdcBack = () => turnCard(ENTRIES, listPage(), -1);
		return page;
	}

	// A team's screen, slid to from a list's card (UV, 4 Dec: "when you click on
	// the entity in the card, it should take you to a new page on the pop-up to
	// manage the team"), everything kept at once (UV, 4 Dec): its picture (the
	// team's shield until pictures are set here), its name (kept when the field
	// is left or Enter pressed; a team's 2 to 80 characters, a pair's may be
	// empty), its players with a red cross each (off the team and the
	// tournament, Claude's), "n of N" over them; adding a player as the list card
	// adds one, the players waiting for a team listed first (UV, 4 Dec), one
	// chosen moving onto the team; a full team refuses; then Paid and the moves
	// (entryControls). Titled with its name.
	// The players in order (UV, 4 Dec: "Next to each player in the team page, add
	// a toggle for captain. Add a number next to each player in the team to show
	// the count. User can drag players up and down (first slots are filled
	// automatically according to team size) everyone else is assumed to be a
	// reserve"): each row its handle, its number, the player, a Captain switch
	// (several may be captains, UV, 4 Dec, on the panel) and the cross; the
	// first team-size rows the players, the rest reserves, a grey Reserve under
	// their names; full at the team size and the reserves the team size card
	// allows. A drag on the handle (or its arrow keys) moves a player, kept at
	// once as everything on the team is; a captain kept as it is switched.
	// A row dragged by its handle (the tournament's team screen and the league's):
	// the row follows the finger, the others make room where it would go, and
	// move(from, to) is told when it is let go; the arrow keys move it one place
	const DRAG_DOTS = TDCFields.DRAG_DOTS;   // the handle's six dots: the shared part's (parts/fields.js), for the match page's lineup too
	const dragRows = TDCFields.dragRows;   // the drag itself: the shared part's too (7 Dec)
	function teamPage(key) {
		const page = div('<div class="mg-team-top"><button type="button" class="mg-team-face" data-no-dots></button></div>' +
			'<div class="field mg-team-name"><label for="mg-team-name">Name</label><input type="text" id="mg-team-name" maxlength="' + TEAM_NAME_MAX + '" autocomplete="off"></div>' +
			'<p class="mg-entry-group-name mg-team-count"></p><div class="mg-team-members"></div>' +
			'<div class="mg-add-box"><div class="field mg-add"><label for="mg-member-search">Add a player</label>' +
			'<input type="search" id="mg-member-search" autocomplete="off" maxlength="100" placeholder="Search by name"></div>' +
			'<div class="player-pick"><div class="pick-results"></div></div></div>');
		const q = (c) => page.querySelector(c);
		const team = () => entryByKey(key);
		const nameIn = q('#mg-team-name'), count = q('.mg-team-count'), members = q('.mg-team-members');
		const search = q('#mg-member-search'), results = q('.pick-results');
		// A tap on the picture slides on to its own screen (UV, 4 Dec: "Let team pics
		// be updated by clicking on pic (and opening a new pop-up like we do for the
		// event pic)")
		const picBtn = q('.mg-team-face');
		picBtn.append(teamFace(team()));
		picBtn.setAttribute('aria-label', 'Change the picture of ' + entryName(team()));
		picBtn.addEventListener('click', () => turnCard('Picture', teamPicturePage(key), 1));
		nameIn.value = team().name || '';
		nameIn.placeholder = needsName() ? '' : 'The pair’s players';
		// A change kept at once by the database's own function, the dots on what was
		// touched, then the screen drawn from the tournament read again
		const keep = (on, fn, args, said) => TDC.busy(on, write(cardEls.status, () => call(fn, Object.assign({ p_entry_id: key }, args))).then((ok) => {
			if (!team()) { turnCard(ENTRIES, listPage(), -1); return false; }
			cardEls.title.textContent = entryName(team());
			picBtn.setAttribute('aria-label', 'Change the picture of ' + entryName(team()));
			if (document.activeElement !== nameIn) nameIn.value = team().name || '';
			TDC.cardResize(cardDlg, drawMembers);
			if (ok) TDC.status(cardEls.status, said || '', said ? 'success' : '');
			return ok;
		}), cardEls.status);
		function keepName() {
			const v = nameIn.value.trim(), word = teamWord().toLowerCase();
			if (v === (team().name || '')) return;
			const refuse = (why) => { TDC.status(cardEls.status, why, ''); nameIn.value = team().name || ''; };
			if (!v && needsName()) { refuse('A ' + word + ' needs a name.'); return; }
			if (v && (v.length < TEAM_NAME_MIN || v.length > TEAM_NAME_MAX)) { refuse('A ' + word + '\'s name is ' + TEAM_NAME_MIN + ' to ' + TEAM_NAME_MAX + ' characters.'); return; }
			if (v && entriesOf().some((e) => isTeam(e) && e.key !== key && e.name && sameName(e.name, v))) { refuse('There is already a ' + word + ' called ' + v + '.'); return; }
			keep(q('.mg-team-name'), 'tdc_name_side', { p_name: v || null }, '');
		}
		nameIn.addEventListener('change', keepName);
		nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nameIn.blur(); } });
		const reserves = () => (Number.isInteger(event.max_reserves) ? event.max_reserves : 0);
		const room = () => event.team_size + reserves();
		// A player moved from one place to another, and the rows drawn again
		function move(from, to) {
			if (to < 0 || to >= team().members.length || to === from) return;
			const ids = team().members.map((m) => m.person_id);
			ids.splice(to, 0, ids.splice(from, 1)[0]);
			keep(members.querySelectorAll('.mg-member')[to] || members, 'tdc_order_side', { p_player_ids: ids }, '').then(() => {
				const handle = members.querySelectorAll('.mg-drag')[to];
				if (handle) handle.focus();
			});
		}
		// Dragging a row by its handle: the row follows the finger, the others make
		// room where it would go, and it is put there when let go
		const dragFrom = (handle, row, from) => dragRows(members, move, handle, row, from);
		function drawMembers() {
			const t = team();
			count.textContent = 'Players · ' + Math.min(t.members.length, event.team_size) + ' of ' + event.team_size +
				(reserves() ? ' · Reserves ' + Math.max(0, t.members.length - event.team_size) + ' of ' + reserves() : '');
			members.replaceChildren(...t.members.map((m, i) => {
				const reserve = i >= event.team_size;
				const row = personRow('mg-official mg-member' + (reserve ? ' is-reserve' : ''), face(m.avatar_path, m.display_name), m.display_name,
					personSub(m, reserve ? 'Reserve' : ''));
				const handle = node('button', 'mg-drag');
				handle.type = 'button';
				handle.dataset.noDots = '';
				handle.setAttribute('aria-label', 'Move ' + m.display_name + ', number ' + (i + 1) + ' (arrow keys)');
				handle.innerHTML = DRAG_DOTS;
				dragFrom(handle, row, i);
				row.prepend(handle, node('span', 'mg-member-number', String(i + 1)));
				// The captain, the site's switch, kept as it is switched; the box's id
				// is the player's, so the dots stay on it through a redraw
				const capId = 'mg-cap-' + String(m.key).replace(/[^\w-]/g, '');
				const cap = div('<label for="' + capId + '">Captain</label><input type="checkbox" id="' + capId + '">');
				cap.className = 'mg-captain';
				const capBox = cap.querySelector('input');
				capBox.checked = !!m.captain;
				capBox.addEventListener('change', () => keep(cap, 'tdc_set_side_captain', { p_player_id: m.person_id, p_on: capBox.checked }, m.display_name + (capBox.checked ? ' is a captain.' : ' is no longer a captain.')));
				row.append(cap);
				const cross = TDCParts.cross('Take ' + m.display_name + ' off ' + entryName(t), () => keep(cross, 'tdc_take_off_side', { p_player_id: m.person_id }, m.display_name + ' is off ' + entryName(t) + '.').then(reset));
				row.append(cross);
				return row;
			}));
		}
		// A tap on a result puts them on the team at once (UV, 4 Dec: "when I
		// click on a result, they should be added, input cleared and focus set
		// back to the search"); the players still waiting listed again
		const full = () => {
			if (team().members.length < room()) return false;
			TDC.status(cardEls.status, entryName(team()) + ' is full (' + event.team_size + ' players' + (reserves() ? ' and ' + reserves() + (reserves() === 1 ? ' reserve' : ' reserves') : '') + ').', '');
			return true;
		};
		let joining = false;
		const join = (id, on) => {
			if (joining) return;   // tapped twice while the first is kept
			joining = true;
			keep(on, 'tdc_add_to_side', { p_player_id: id }, '').then((ok) => { if (ok) { reset(); search.focus(); } }).finally(() => { joining = false; });
		};
		const { reset } = personSearch(search, results, (c, tapped) => {
			if (full()) return;
			// One waiting for a team moves onto it: their own entry goes (tdc_add_to_side)
			if (c.waiting) { join(c.waiting.person_id, tapped); return; }
			const at = whereIs(c);
			if (at && isTeam(at.entry)) { TDC.status(cardEls.status, alreadyIn(at), ''); return; }
			join(c.player_id, tapped);
		}, waitingPlayers);
		drawMembers();
		page.append(entryControls(key));
		const buyIns = buyInBox(key);
		if (buyIns) page.append(buyIns);
		page.tdcBack = () => turnCard(ENTRIES, listPage(), -1);
		return page;
	}

	// A team's picture, slid to from its screen (UV, 4 Dec: "like we do for the
	// event pic"): the event picture card's controls (pictureCard): the picture as
	// it shows, Choose a picture (Change the picture once there is one) and
	// Remove, prepared the same way (square, 512px, re-encoded, its location data
	// gone), kept on its Save by tdc_set_team_picture, as a league team's
	// (leagueTeamPicturePage). Back returns to the team.
	function teamPicturePage(key) {
		const t = entryByKey(key);
		const p = pictureBody({ now: t.picture, bucket: 'team-pictures', owner: t.team_id, box: (url) => teamFace({ picture: url }),
			set: (path) => call('tdc_set_team_picture', { p_team_id: t.team_id, p_path: path }) });
		const back = () => turnCard(entryName(entryByKey(key)), teamPage(key), -1);
		p.body.tdcBack = back;
		p.body.tdcSave = () => Promise.resolve(p.save()).then((ok) => { if (ok) back(); return false; });   // the card stays, back on the team
		return p.body;
	}

	// The team size (UV, 4 Dec: "Convert team size to a card"): a card in the row
	// with the win condition, discipline and format (drawRules), showing two
	// people with a line between them for one a side, X:X for a team (UV, 4 Dec:
	// "instead of \"1 vs 1\", Use: playerIcon | playerIcon / then for teams, you
	// will show X:X"; sizePicture). Its pop-up card: "Team size options in pop-up
	// should be 1 vs 1 and then X vs X with a numeric input to define X": the two
	// as buttons, the chosen one a green line round it, one the pointer is over
	// grey, as the discipline cards; a tap on X vs X shows the site's stepper for
	// X (TDCMatchDef's team_size, 2 to its 10; 2 to start, Claude's), the button
	// still reading "X vs X" (UV, 4 Dec: "Option will remain \"X vs X\" in the
	// pop-up"), and the card on the page shows the number once saved. Kept on
	// Save. The page's card in the body face, large (UV, 4 Dec: "Use normal font
	// (but keep large) for text in cards on page"), a two-digit X:X smaller to
	// fit its card (Claude's).
	// How a side plays and its reserves (UV, 4 Dec: "Sides or how a team plays
	// together will be a setting in team-size pop-up. Here, we will show:
	// Singles, Doubles, Scotch Doubles"; "Reserve limit should be set in team
	// size pop-up"): under X, at 2 vs 2 only the three, as buttons as 1 vs 1 and
	// X vs X are; a bigger team plays singles frames (UV, 4 Dec, on the panel),
	// and one a side is singles. Doubles and scotch doubles are the design's
	// together (§1, both players in every frame), told apart here. Then the
	// reserves, 0 to RESERVES_MAX (the design's max_reserves), for a team only.
	// The card is Players (UV, 15 Dec: "Let the team size pop-up be: Players
	// instead but leave the card on the main page as is"), the team size with the
	// Entry settings under it as the Entries card has them (entryPart), one Save
	// for both. Where the new fee moves money already paid, the card stays up to
	// say so; else Save closes it.
	const playersPage = (...parts) => {
		const page = div('');
		page.className = 'mg-players-card';
		for (const [name, part] of parts) page.append(TDCParts.heading(name), part);
		return page;
	};
	const TEAM_MIN = 2;
	const PLAY = { singles: 'Singles', doubles: 'Doubles', scotch_doubles: 'Scotch Doubles' };
	const RESERVES_MAX = 10;
	const sizePicture = TDCFields.sizePicture;   // two people, or X:X (parts/fields.js)
	function sizePart() {
		let picked = event.team_size;
		let x = picked > 1 ? picked : TEAM_MIN;
		const body = div('<div class="mg-sizes">' +
			'<button type="button" class="mg-size" data-size="one" data-no-dots>' + vs(1) + '</button>' +
			'<button type="button" class="mg-size" data-size="team" data-no-dots>X vs X</button></div>' +
			'<div class="field mg-size-x" hidden><label for="mg-team-x">Players a side</label>' +
			'<input type="number" id="mg-team-x" min="' + TEAM_MIN + '" max="' + TEAM_SIZE.max + '" step="1" inputmode="numeric"></div>' +
			'<div class="mg-play" hidden><p class="mg-play-name">How a side plays</p><div class="mg-sizes mg-plays">' +
			Object.entries(PLAY).map(([key, name]) => '<button type="button" class="mg-size" data-play="' + key + '" data-no-dots>' + name + '</button>').join('') + '</div></div>' +
			'<div class="field mg-size-x mg-reserves" hidden><label for="mg-team-r">Reserves</label>' +
			'<input type="number" id="mg-team-r" min="0" max="' + RESERVES_MAX + '" step="1" inputmode="numeric"></div>');
		const one = body.querySelector('[data-size="one"]'), team = body.querySelector('[data-size="team"]');
		const xBox = body.querySelector('.mg-size-x'), input = body.querySelector('#mg-team-x');
		const playBox = body.querySelector('.mg-play'), rBox = body.querySelector('.mg-reserves'), rIn = body.querySelector('#mg-team-r');
		let play = PLAY[event.play] ? event.play : 'singles';
		input.value = String(x);
		rIn.value = String(Number.isInteger(event.max_reserves) && event.max_reserves >= 0 && event.max_reserves <= RESERVES_MAX ? event.max_reserves : 0);
		body.querySelectorAll('[data-play]').forEach((b) => b.addEventListener('click', () => { play = b.dataset.play; mark(); }));
		const mark = () => TDC.cardResize(cardDlg, () => {   // the card's height follows what shows
			[[one, picked === 1], [team, picked > 1]].forEach(([b, on]) => {
				b.classList.toggle('is-on', on);
				b.setAttribute('aria-pressed', on ? 'true' : 'false');
			});
			xBox.hidden = picked === 1;
			rBox.hidden = picked === 1;
			playBox.hidden = picked !== 2;
			body.querySelectorAll('[data-play]').forEach((b) => {
				const on = b.dataset.play === play;
				b.classList.toggle('is-on', on);
				b.setAttribute('aria-pressed', on ? 'true' : 'false');
			});
		});
		one.addEventListener('click', () => { picked = 1; mark(); });
		team.addEventListener('click', () => { picked = x; mark(); input.focus(); });
		input.addEventListener('input', () => {
			const n = Number(input.value);
			if (!Number.isInteger(n) || n < TEAM_MIN || n > TEAM_SIZE.max) return;
			x = n;
			if (picked > 1) picked = n;
			mark();
		});
		mark();
		return { page: body,
			wrong: () => { const r = picked > 1 ? Number(rIn.value) : 0; return Number.isInteger(r) && r >= 0 && r <= RESERVES_MAX ? '' : 'Reserves is a whole number from 0 to ' + RESERVES_MAX + '.'; },
			changes: () => {
				const r = picked > 1 ? Number(rIn.value) : 0;
				return picked !== event.team_size || (picked > 1 && (play !== event.play || r !== event.max_reserves)) ? { team_size: picked, play: picked === 2 ? play : 'singles', max_reserves: r } : {};
			} };
	}
	function teamCard() {
		const part = playersPart();
		openCard(LABEL.players, part.page, () => part.save().then((kept) => {
			if (!kept || !kept.said) return !!kept;
			TDC.status(cardEls.status, 'Saved. ' + kept.said, 'success');
			return false;   // the card stays, saying what went back or is owed
		}));
	}

	/* ---------- The match settings (UV, 4 Dec) ----------
	   "Below the players section, create a new full-width card for match
	   settings. Since the match settings may vary from round to round and may be
	   set per match, we will use the basic bracket view that we already set
	   before. For elimination style tournaments, we will show the bracket. In
	   each match card, we show win condition as set. For TD, they can click on a
	   card and change settings for a round or match by hand. pop-up should have
	   controls to reset to default and should only save via save button. Here,
	   we will show round headings as set by the default draw (based on number of
	   confirmed players). TD should also be able to click on a round heading to
	   set win condition, etc. for a whole round."

	   The card the page's width, a grey line round it, as the players card; on
	   the page as a player sees it. Single elimination: the default draw for the
	   confirmed sides (a team is one side; a player waiting for a team is none),
	   a draw of the next power of two and of two at least, so the Final alone
	   until a third side confirms (UV, 4 Dec), its byes on the top seeds as
	   private.tdc_bracket_order lays them (docs/systems/tournaments.md), drawn as
	   the format preview draws a knockout (grey boxes, rounded lines; Claude's
	   sizes), sideways scrolling when wider than the phone. Each round headed
	   with its name as the bracket names it (tournament-bracket.js, roundNames),
	   the first round's with "(Prelim)" after it when the draw has byes (UV,
	   4 Dec, ui-list item 90). A match box shows its win condition; a bye's says
	   Bye and opens nothing (Claude's: a bye has no match to play). Two byes
	   feeding the same match have no boxes and no lines (UV, 4 Dec: "only remove
	   byes when both previous matches are byes"), their places left empty so
	   the bracket stays in line. Round robin
	   and Swiss: a row for each of their rounds, no bracket (Claude's, put to
	   UV). Double elimination and groups then knockout too, and each format's
	   own settings on the Format card (UV, 4 Dec: "Include all formats in the
	   implementation"; knockoutOf, drawMatches).

	   A tap on a match or a round's heading opens its card: the win condition's
	   controls (winControls) and Reset to default, kept only on Save. A match's
	   setting is its own, else its round's, else the tournament's; Reset puts a
	   match back to its round's and a round back to the tournament's (UV, 4 Dec),
	   and a setting the same as the one it falls back to is not kept. A round's
	   own setting leaves alone the matches in it that have their own (Claude's).
	   What differs from the tournament's is green: a match's words, a round's
	   heading (UV, 4 Dec). Read into event.round_rules (by the database's
	   bracket and round, tdc_round_rules) and event.match_rules (a match's key:
	   its own rules, or its place's before it is made); kept with
	   tdc_set_round_rules and tdc_clear_round_rules (keepRule), a match's with
	   tdc_update_match_settings or tdc_set_fixture_rules (rulePage). Settings
	   for a single match are a level below design §5's rounds
	   (docs/design/competitions.md). */
	const ROUND_NAME = { 1: 'Final', 2: 'Semi-finals', 3: 'Quarter-finals' };   // by rounds to the final, the final counted (tournament-bracket.js, LADDER)
	const ROW_ROUNDS = {   // a format with rounds and no bracket: how many for c sides (Claude's: a round robin's c - 1, or c when odd; Swiss to one unbeaten)
		round_robin: (c) => Math.max(1, c % 2 ? c : c - 1),
		swiss: (c) => Math.max(1, Math.ceil(Math.log2(Math.max(2, c))))
	};
	const ruleOfEvent = winRule;
	const ruleOnly = (r) => ({ win_type: r.win_type, target: r.target, minutes: r.minutes });
	const sameRule = (a, b) => a.win_type === b.win_type && (!!NUMBERLESS[a.win_type] || a.target === b.target) && (a.win_type !== 'timed' || a.minutes === b.minutes);
	const okRule = (r) => !!r && !!TDCMatchDef.WIN_CONDITION[r.win_type] && Number.isInteger(r.target) && r.target >= FRAMES_MIN && r.target <= FRAMES_MAX &&
		Number.isInteger(r.minutes) && r.minutes >= CLOCK_MIN && r.minutes <= CLOCK_MAX;
	// A round's own rule, as the database keeps it (by bracket and round,
	// tdc_round_rules), else the tournament's; a match's own (its rules, where
	// they differ from its round's), else its round's
	const roundRule = (rk) => { if (everyFrame()) return ruleOfEvent(); const db = dbRound(rk), r = db && (event.round_rules || {})[db.bracket + ':' + db.round]; return okRule(r) ? ruleOnly(r) : ruleOfEvent(); };
	const matchRule = (rk, i) => { if (everyFrame()) return ruleOfEvent(); const r = (event.match_rules || {})[rk + '-' + i]; return okRule(r) ? ruleOnly(r) : roundRule(rk); };
	// A rule in a few words: its name and frames ("Race to 5"), a timed match's
	// minutes, and its race under them (more: a second line, or null)
	function ruleWords(r) {
		const name = TDCMatchDef.WIN_CONDITION[r.win_type];
		if (NUMBERLESS[r.win_type]) return { main: name, more: null };
		if (r.win_type === 'timed') return { main: name + ' · ' + r.minutes + 'm', more: r.target ? TDCMatchDef.WIN_CONDITION.race_to + ' ' + r.target : null };
		return { main: name + ' ' + (r.target || '–'), more: null };
	}
	const ruleSaid = (r) => { const w = ruleWords(r); return w.main + (w.more ? ', ' + w.more : ''); };
	// A win condition as the score's squares take it (TDCSquares.bounds). One
	// with frames to reach and none set (0: "–" on its tile) has nothing to
	// bound a score by, so its squares are free play's (Claude's; what playing
	// to 0 means is open: competition-page.md Q9)
	const scoreRule = (r) => (NUMBERLESS[r.win_type] || r.target ? { win_type: r.win_type, target: r.target } : { win_type: 'free_play', target: 0 });
	const confirmedSides =() => entriesOf().filter((e) => e.status === 'confirmed' && (isTeam(e) || event.team_size === 1));
	const sidesConfirmed = () => confirmedSides().length;
	// The standard draw sheet for a draw of size, seed by place, as
	// private.tdc_bracket_order makes it: at each doubling each seed beside the
	// one completing the new size (8: 1 8 4 5 2 7 3 6)
	function drawSheet(size) {
		let s = [1];
		while (s.length < size) { const n = 2 * s.length; s = s.flatMap((x) => [x, n + 1 - x]); }
		return s;
	}
	// Where every match in a round plays the same, its rule is said once, under
	// the round's name, and not in its boxes (UV, 4 Dec: "Where an entire round
	// is set to the same win condition, show the win condition under the round
	// heading instead"). shared: that rule, from sharedRule, or null.
	function roundHead(rk, name, shared) {
		const b = node('button', 'mg-round-head' + (sameRule(shared || roundRule(rk), ruleOfEvent()) ? '' : ' is-own'), name);
		b.dataset.rk = rk;   // its colour by its matches' (paintStates)
		if (shared) { const w = ruleWords(shared); b.append(node('span', 'mg-round-said', w.main + (w.more ? ' · ' + w.more : ''))); }
		b.type = 'button';
		b.dataset.noDots = '';   // a tap waits on nothing
		b.setAttribute('aria-label', name + ': ' + ruleSaid(roundRule(rk)) + (LEAGUE ? '. Open the night' : '. Set the whole round'));
		// A league night's heading opens the night's card: its own rules are there
		b.addEventListener('click', () => {
			if (LEAGUE) { nightCard(chosenNight); return; }
			ruleCard(name, roundRule(rk), ruleOfEvent(), (r) => keepRule('round_rules', rk, r, ruleOfEvent()), roundMatches(rk));
		});
		return b;
	}
	// A round's matches added by hand, in its card (UV, 4 Dec: "adding/managing
	// matches in a round can sit in the round pop-up"), as the live + Match
	// (tdc_add_fixture): a drawn knockout's round (winners' side or a Plate),
	// each added match with a cross, then Add a match, kept at once. An added
	// match starts empty: players are dragged onto it, and its place dragged
	// onto one in a later round sends its winner there (live: "the page prompts
	// for the arrow"). Null for any other round.
	function roundMatches(rk) {
		if (!DRAWN || !/^[kp]\d+$/.test(rk)) return null;
		const box = node('div', 'mg-round-matches');
		function draw() {
			const ids = drawAdded()[rk] || [];
			const rows = ids.map((id) => {
				const mk = rk + '-' + id, m = SRC.get(mk), sd = m ? sidesOf(mk) : [{ wait: 'Empty' }, { wait: 'Empty' }];
				const row = personRow('mg-official', node('span', 'mg-face', String(id + 1)), m ? m.title.split(' · ').pop() : 'Match ' + (id + 1), sd.map(sideSaid).join(' vs '));
				// Off the draw (tdc_remove_fixture, rehearsed: what it takes with it, asked)
				const cross = TDCParts.cross('Remove match ' + (id + 1), () => {
					const fx = FIX.get(mk);
					if (!fx) return;
					TDC.busy(cross, rehearsed('tdc_remove_fixture', { p_fixture_id: fx.fixture_id }, (d) => {
						const lines = ['Remove ' + (m ? m.title : 'match ' + (id + 1)) + '?'];
						if (d.match_detached || d.detached) lines.push('Its match stops belonging to the draw, keeping its frames.');
						if (d.unwound && d.unwound.slots_emptied > 0) lines.push('Whoever it put through comes out of later rounds.');
						return lines.join('\n\n');
					}, cardEls.status).then((ok) => { if (ok) TDC.cardResize(cardDlg, draw); }), cardEls.status);
				});
				row.append(cross);
				return row;
			});
			// A match added to the round, empty (tdc_add_fixture, the live + Match)
			const add = actButton('btn-secondary btn-sm', 'Add a match', async () => {
				const db = dbRound(rk);
				if (!(await write(cardEls.status, () => call('tdc_add_fixture', { p_tournament_id: CID, p_round: db.round, p_bracket: db.bracket, p_home_entrant_id: null, p_away_entrant_id: null, p_notes: null })))) return;
				TDC.status(cardEls.status, 'Match added. Drag players onto it, then drag it onto a place in a later round to send its winner there.', 'success');
				TDC.cardResize(cardDlg, draw);
			});
			box.replaceChildren(node('p', 'mg-add-head', 'Matches added to this round'), ...(rows.length ? rows : [node('p', 'muted mg-entry-none', 'None.')]), add);
		}
		draw();
		return box;
	}
	// The rule all of a round's matches (their places, idx) play, or null
	function sharedRule(rk, idx) {
		if (!idx.length) return null;
		const r = matchRule(rk, idx[0]);
		return idx.every((i) => sameRule(matchRule(rk, i), r)) ? r : null;
	}
	// quiet: its round's heading says the rule, so the box does not (Claude's: the box left blank, as tall)
	// mk: once drawn, the match's key (SRC): the box shows only its sides, each
	// its picture, name and score (UV, 4 Dec: "only player pic (at height of
	// name text), player name (display name only if available otherwise first
	// name) and score will be shown in the bracket cards"), its outline green
	// where it has its own win condition (UV, 4 Dec, on the panel), and a tap
	// opens the match's card; at: its first place, for a first-round match
	function matchBox(rk, i, roundName, from, quiet, mk, at) {
		const r = matchRule(rk, i), w = ruleWords(r), title = roundName + ' · Match ' + (i + 1);   // the number kept with its word
		const b = node('button', 'mg-match' + (sameRule(r, ruleOfEvent()) ? '' : ' is-own'));
		b.type = 'button';
		b.dataset.noDots = '';
		if (mk) {
			const sd = sidesOf(mk), res = resultOf(mk, sd), out = outcome(mk);
			b.classList.add('has-sides');
			b.append(sideView(sd[0], at, res, out, 'home', mk), sideView(sd[1], at == null ? null : at + 1, res, out, 'away', mk));
			const table = boxTable(mk);
			if (table) b.append(node('span', 'mg-match-table', table));
			b.setAttribute('aria-label', title + '. ' + sd.map((x) => sideSaid(x)).join(' vs ') + (res && res.started ? ', ' + res.home + ' to ' + res.away : '') + '. Open the match');
			b.addEventListener('click', () => matchCard(mk));
			return b;
		}
		if (!quiet) {
			b.append(node('span', 'mg-match-main', w.main));
			if (w.more) b.append(node('span', 'mg-match-more', w.more));
		}
		for (const fr of [].concat(from || [])) b.append(node('span', 'mg-match-from', fr));   // where a player drops in from (double elimination, a Plate)
		b.setAttribute('aria-label', title + ': ' + ruleSaid(r) + (from && from.length ? '. ' + [].concat(from).join(', ') : ''));
		b.addEventListener('click', () => ruleCard(title, matchRule(rk, i), roundRule(rk), (x) => keepRule('match_rules', rk + '-' + i, x, roundRule(rk))));
		return b;
	}
	// A lane of a bracket: a heading and a column of matches for each round
	// (cols: { rk, name, slots, join }). A slot is { kind: 'match' | 'bye' |
	// 'gone', unfed, from }: a match a tap opens, a bye's box, an empty place
	// (two byes feeding one match); unfed, no line into it; from, where a player
	// drops in from, in grey under its rule. join says how a round goes on into
	// the next: 'pair', two matches into one, their lines meeting halfway;
	// 'straight', one into one; 'none', the lane's end or a round on its own.
	function laneOf(cols, cls) {
		if (roundsView) return roundsOf(cols, cls);
		const grid = node('div', 'mg-bracket' + (cls ? ' ' + cls : ''));
		grid.style.setProperty('--mg-rounds', cols.length);
		placeLane(grid, cols, 1, 2);
		return grid;
	}
	// The lane's rounds into grid, their headings on headRow and matches on bodyRow
	function placeLane(grid, cols, headRow, bodyRow) {
		// The column with the most cards sets the lane's height, its cards as close
		// as they go; every other column shares that height out evenly (parts.css,
		// .is-longest; UV, 5 Dec: "only keep the cards in the longest column near
		// each other. The rest can sit as is")
		const shown = cols.map((c) => c.slots.filter((x) => !x.added && x.kind !== 'gone').length);
		const longest = shown.lastIndexOf(Math.max(...shown));   // a tie to the later column, which holds no empty places
		cols.forEach((c, n) => {
			const fed = n > 0 && cols[n - 1].join !== 'none';
			const shared = sharedRule(c.rk, c.slots.flatMap((x, i) => x.kind === 'match' ? [x.i != null ? x.i : i] : []));
			const head = roundHead(c.rk, c.name, shared), col = node('div', (fed ? 'mg-round is-fed' : 'mg-round') + (n === longest ? ' is-longest' : ''));
			const own = c.slots.filter((x) => !x.added), added = c.slots.filter((x) => x.added);
			head.style.gridColumn = col.style.gridColumn = String(n + 1);
			head.style.gridRow = String(headRow);
			col.style.gridRow = String(bodyRow);
			const per = c.join === 'pair' && own.length > 1 ? 2 : 1;
			const end = c.join === 'none' || (c.join === 'pair' && per === 1);
			for (let p = 0; p < own.length; p += per) {
				const group = own.slice(p, p + per), gone = group.every((x) => x.kind === 'gone');
				const pair = node('div', 'mg-pair' + (end ? ' is-final' : c.join === 'straight' ? ' is-straight' : '') + (gone ? ' is-gone' : ''));
				group.forEach((x, k) => {
					const box = node('div', 'mg-slot' + (x.kind === 'gone' ? ' is-gone' : '') + (x.unfed ? ' is-unfed' : ''));
					if (x.kind === 'bye') box.append(x.mk ? byeBox(x.mk, x.at) : byeWords(x.from));
					else if (x.kind === 'match') box.append(matchBox(c.rk, p + k, c.name, x.from, !!shared, x.mk, x.at));
					pair.append(box);
				});
				col.append(pair);
			}
			for (const x of added) {   // an added match, no line into it or out of it
				const pair = node('div', 'mg-pair is-final is-added'), box = node('div', 'mg-slot is-unfed');
				box.append(matchBox(c.rk, x.i, c.name, null, !!shared, x.mk, null));
				pair.append(box);
				col.append(pair);
			}
			grid.append(head, col);
		});
	}
	// A knockout for c sides, seeded as private.tdc_bracket_order lays the
	// draw (byes on the top seeds): single elimination, its rounds named by the
	// bracket (tournament-bracket.js), the first "(Prelim)" when there are byes
	// (ui-list 90), with a third-place match after the final when it is on; or
	// double elimination (docs/systems/tournaments.md, "Double elimination"),
	// never a draw under 4: the winners' side from Winners' final back, the
	// Grand final (and its reset) on its end, and the losers' side in its own
	// lane under it, Losers' R1 to Losers' final, each loser dropping in
	// crossed (reversed when j is odd, halves swapped when even) and said in its
	// match ("Loser of SF 2"), as the live draw says a drop rather than drawing
	// it. A losers' match only byes could feed is a bye, or no match at all.
	const SHORT = { 1: 'WF', 2: 'SF', 3: 'QF' };
	const KO_SHORT = { 1: 'Final', 2: 'SF', 3: 'QF' };   // a single knockout's
	const koSize = (c, double) => Math.max(double ? 4 : 2, 2 ** Math.ceil(Math.log2(Math.max(c, 1))));
	// plate: this knockout is a Plate, its rounds named and kept as the Plate's.
	// extra, once drawn: places (the draw, placesNow), or srcs (a Plate's first
	// places: whose loser comes into each); froms: a Plate's places in words, for
	// a draw not made yet. Drawn, each match is entered in SRC with where its two
	// sides come from, so the box can show who is in it and who goes on.
	function knockoutOf(c, double, o, plate, extra) {
		if (double && o.de_finish === 'plate') return plateOf(c, o, extra && extra.places, extra && extra.srcs);
		const places = extra && extra.places, srcs0 = extra && extra.srcs, froms = extra && extra.froms;
		const size = places ? places.length : srcs0 ? srcs0.length : koSize(c, double);
		const rounds = Math.log2(size), sheet = drawSheet(size), byes = c < size && rounds > 1;
		// A first-round place with somebody coming into it: by the draw sheet (byes
		// on the top seeds), or by who is in it once drawn
		const filled = (p) => (places ? !!places[p] : srcs0 ? !!srcs0[p] : sheet[p] <= c);
		const isBye = (i) => byes && !(filled(2 * i) && filled(2 * i + 1));
		const bothByes = (p) => isBye(2 * p) && isBye(2 * p + 1);   // the two feeding the second round's match p
		const drawn = !!(places || srcs0);
		const short = (r) => (plate ? 'Plate ' : '') + ((double ? SHORT : KO_SHORT)[rounds - r] || 'R' + (r + 1));   // a winners' round, short, as the live draw's slots say it
		const wk = (r) => (plate ? 'p' : 'k') + (rounds - r);   // a winners' round's key
		const label = (r, i, count) => short(r) + (count > 1 ? ' ' + (i + 1) : '');
		const cols = [];
		for (let r = 0; r < rounds; r++) {
			const f = rounds - r, count = size >> (r + 1);
			const plain = double && f === 1 ? 'Winners\u2019 final' : ROUND_NAME[f] || 'Last ' + 2 ** f;
			const name = (plate ? 'Plate ' + plain.toLowerCase() : plain) + (r === 0 && byes ? ' (Prelim)' : '');
			const slots = Array.from({ length: count }, (_, i) => {
				const x = r === 0
					? Object.assign({ kind: bothByes(i >> 1) || (drawn && !filled(2 * i) && !filled(2 * i + 1)) ? 'gone' : isBye(i) ? 'bye' : 'match' },
						froms && !drawn ? { from: [froms[2 * i], froms[2 * i + 1]].filter(Boolean) } : {})
					: { kind: 'match', unfed: r === 1 && bothByes(i) };
				if (drawn) {
					x.mk = wk(r) + '-' + i;
					x.at = r === 0 && places && places === DRAWN ? 2 * i : null;   // dragged on the draw's own places only
					reg(x.mk, r === 0
						? (places ? [{ place: 2 * i, from: places }, { place: 2 * i + 1, from: places }] : [srcs0[2 * i] || NONE, srcs0[2 * i + 1] || NONE])
						: [{ of: wk(r - 1) + '-' + 2 * i, win: true }, { of: wk(r - 1) + '-' + (2 * i + 1), win: true }],
						label(r, i, count), name + ' · Match ' + (i + 1), wk(r), i, name);
				}
				return x;
			});
			// The matches added to the round in its card, under its own, empty
			// till players are put in them
			if (drawn) for (const id of drawAdded()[wk(r)] || []) {
				const mk = wk(r) + '-' + id;
				reg(mk, [{ open: true }, { open: true }], short(r) + ' ' + (id + 1), name + ' · Match ' + (id + 1), wk(r), id, name);
				slots.push({ kind: 'match', mk, at: null, added: true, i: id });
			}
			cols.push({ rk: wk(r), name, slots, join: f > 1 ? 'pair' : double ? 'straight' : 'none' });
		}
		if (!double) {
			if (o.third_place && rounds > 1 && !plate) {
				const tp = { kind: 'match' };
				if (drawn) {
					tp.mk = 'tp-0';
					reg('tp-0', [{ of: 'k2-0', win: false }, { of: 'k2-1', win: false }], 'Third place', 'Third place · Match 1', 'tp', 0, 'Third place');
				}
				cols.push({ rk: 'tp', name: 'Third place', slots: [tp], join: 'none' });
			}
			return [laneOf(cols, plate ? 'is-plate' : '')];
		}
		// The losers' side: 2(k − 1) rounds for k winners' rounds
		const lr = 2 * (rounds - 1), lost = [];
		for (let n = 1; n <= lr; n++) {
			const j = n >> 1, count = n === 1 ? size >> 2 : n % 2 ? size >> (j + 2) : size >> (j + 1);
			const lname = n === lr ? 'Losers\u2019 final' : 'Losers\u2019 R' + n, lshort = n === lr ? 'LF' : 'LR' + n;
			lost.push(Array.from({ length: count }, (_, i) => {
				let x, srcs;
				if (n === 1) {   // the first round's losers in pairs: none from a bye
					const real = [2 * i, 2 * i + 1].filter((m) => !isBye(m)).length;
					x = { kind: real === 2 ? 'match' : real === 1 ? 'bye' : 'gone' };
					srcs = [{ of: wk(0) + '-' + 2 * i, win: false }, { of: wk(0) + '-' + (2 * i + 1), win: false }];
				} else if (n % 2 === 0) {   // a loser dropping in from winners' round j + 1, crossed
					const m = size >> (j + 1), at = m === 1 ? 0 : j % 2 ? m - 1 - i : (i + m / 2) % m;
					const none = n === 2 && lost[0][i].kind === 'gone';   // nobody comes up from the round before
					x = { kind: none ? 'bye' : 'match', unfed: none, from: 'Loser of ' + short(j) + (m > 1 ? ' ' + (at + 1) : '') };
					srcs = [{ of: 'l' + (n - 1) + '-' + i, win: true }, { of: wk(j) + '-' + at, win: false }];
				} else {
					x = { kind: 'match' };
					srcs = [{ of: 'l' + (n - 1) + '-' + 2 * i, win: true }, { of: 'l' + (n - 1) + '-' + (2 * i + 1), win: true }];
				}
				if (drawn) {
					x.mk = 'l' + n + '-' + i;
					x.at = null;
					reg(x.mk, srcs, lshort + (count > 1 ? ' ' + (i + 1) : ''), lname + ' · Match ' + (i + 1), 'l' + n, i, lname);
				}
				return x;
			}));
		}
		// Byes on the losers' side as on the winners' (UV, 4 Dec: "The rule for
		// showing/hiding byes in the bracket should also apply to the losers bracket
		// in double elimination"): two byes feeding the same match (a pair of an
		// even round, into the round after) have no boxes and no lines, their
		// places kept, and no line into the match they feed
		for (let n = 2; n < lr; n += 2) {
			const now = lost[n - 1], next = lost[n];
			for (let i = 0; 2 * i + 1 < now.length; i++) {
				if (now[2 * i].kind !== 'bye' || now[2 * i + 1].kind !== 'bye') continue;
				now[2 * i].kind = now[2 * i + 1].kind = 'gone';
				next[i].unfed = true;
			}
		}
		const lcols = lost.map((slots, k) => ({ rk: 'l' + (k + 1), name: k + 1 === lr ? 'Losers\u2019 final' : 'Losers\u2019 R' + (k + 1), slots, join: k + 1 < lr && (k + 1) % 2 === 0 ? 'pair' : 'straight' }));
		if (drawn) {
			reg('gf-0', [{ of: 'k1-0', win: true }, { of: 'l' + lr + '-0', win: true }], 'DL', 'Double Life · Match 1', 'gf', 0, 'Double Life');
			if (o.grand_final_reset) reg('gr-0', null, 'Reset', 'Double Life reset · Match 1', 'gr', 0, 'Double Life reset');
		}
		return [doubleOf(cols, lcols, o.grand_final_reset, drawn)];
	}
	// A double knockout ending with a Plate (UV, 4 Dec, on the panel: "First-
	// round losers"; 17 Dec): the main event a straight knockout to its Final,
	// no third place; under it, a grey line between, the Plate, laid as the
	// database lays it (private.tdc_build_plate), each round's key its round
	// there (p1, p2…). Its first round the main first round's losers in pairs
	// (a bye's loser is nobody, so a match with one is a bye, with none gone).
	// After a Prelim (UV, 17 Dec: "The Prelim's losers as well", "Option 1"),
	// and where round 2 is not the final, its second round the winners of the
	// first against the losers dropping from main round 2, reversed, as a drop
	// into the losers' side says it ("Loser of QF 2"). Then the winners in pairs
	// to the Plate final. No grand final and no line between: two events.
	// places: the draw's own; srcs: a knockout filled from the tables, each
	// place where its player comes from
	function plateOf(c, o, places, srcs0) {
		const laid = places || srcs0, drawn = !!laid;
		const main = knockoutOf(c, false, Object.assign({}, o, { third_place: false }), false, places ? { places } : srcs0 ? { srcs: srcs0 } : null);
		const size = laid ? laid.length : koSize(c, true), sheet = drawSheet(size), rounds = Math.log2(size);
		const filled = (p) => (laid ? !!laid[p] : sheet[p] <= c);   // a first-round place with somebody coming into it
		const bye = (j) => !(filled(2 * j) && filled(2 * j + 1));   // a main first-round match with no loser
		const m = size >> 2;
		if (!m) return main;
		// The drop after a Prelim: as the draw was made, once made (its Plate's
		// rounds say it); before, as it will be
		const made = drawn ? Math.max(0, ...[...FIX.keys()].filter((k) => /^p\d+-/.test(k)).map((k) => Number(k.slice(1).split('-')[0]))) : 0;
		const drop = drawn ? made === Math.log2(m) + 2 : rounds >= 3 && Array.from({ length: size >> 1 }, (_, j) => j).some(bye);
		const SHORTS = { 1: 'Final', 2: 'SF', 3: 'QF' }, mainShort = (r) => SHORTS[rounds - r] || 'R' + (r + 1);   // main round r (0 the first), as its slots say it
		const plateCols = [], name = (n, count) => (count === 1 ? 'Plate final' : 'Plate R' + n);
		const push = (n, slots) => {
			const count = slots.length;
			slots.forEach((x, i) => {
				if (!drawn) return;
				x.mk = 'p' + n + '-' + i;
				x.at = null;
				reg(x.mk, x.srcs, count === 1 ? 'Plate final' : 'P' + n + ' ' + (i + 1), name(n, count) + ' · Match ' + (i + 1), 'p' + n, i, name(n, count));
			});
			plateCols.push({ rk: 'p' + n, name: name(n, count), slots });
		};
		// Round 1: the first round's losers in pairs
		push(1, Array.from({ length: m }, (_, i) => {
			const real = [2 * i, 2 * i + 1].filter((j) => !bye(j)).length;
			return { kind: real === 2 ? 'match' : real === 1 ? 'bye' : 'gone',
				from: ['Loser of ' + mainShort(0) + ' ' + (2 * i + 1), 'Loser of ' + mainShort(0) + ' ' + (2 * i + 2)],
				srcs: [{ of: 'k' + rounds + '-' + 2 * i, win: false }, { of: 'k' + rounds + '-' + (2 * i + 1), win: false }] };
		}));
		let n = 1, count = m;
		if (drop) {   // Round 2: the drop from main round 2, reversed
			n = 2;
			push(2, Array.from({ length: m }, (_, i) => {
				const none = plateCols[0].slots[i].kind === 'gone';   // nobody comes up from round 1
				return { kind: none ? 'bye' : 'match', unfed: none, from: 'Loser of ' + mainShort(1) + (m > 1 ? ' ' + (m - i) : ''),
					srcs: [{ of: 'p1-' + i, win: true }, { of: 'k' + (rounds - 1) + '-' + (m - 1 - i), win: false }] };
			}));
		}
		while (count > 1) {   // then the winners in pairs
			count >>= 1;
			n++;
			const was = n - 1;
			push(n, Array.from({ length: count }, (_, i) => ({ kind: 'match',
				srcs: [{ of: 'p' + was + '-' + 2 * i, win: true }, { of: 'p' + was + '-' + (2 * i + 1), win: true }] })));
		}
		plateCols.forEach((col, k) => {
			const next = plateCols[k + 1];
			col.join = !next ? 'none' : next.slots.length === col.slots.length ? 'straight' : 'pair';
			col.slots.forEach((x) => { delete x.srcs; });
		});
		if (plateCols[0].slots.every((x) => x.kind === 'gone') && !drop) return [...main, node('p', 'mg-matches-none mg-plate-none', 'The Plate starts once the first round has two matches to lose.')];
		return [...main, laneOf(plateCols, 'is-plate')];
	}
	// Double elimination in one grid, so the two sides meet where they meet
	// (UV, 4 Dec: "where the losers bracket meets the winners again (grand
	// final), we should show that connection in the bracket view"): the
	// winners' side on rows 1 and 2, a grey line on row 3, the losers' side on
	// rows 4 and 5 (it is the longer, 2(k − 1) rounds to k). The winners' final
	// goes on straight, across any rounds the losers' side still has, into the
	// Grand final, level with it; the losers' final goes on into a line up the
	// gap before the Grand final, which joins the winners' line there. The
	// reset, when on, straight on from the Grand final.
	function doubleOf(cols, lcols, reset, drawn) {
		if (roundsView) {
			return roundsOf([...cols, ...lcols, { rk: 'gf', name: 'Double Life', slots: [{ kind: 'match', mk: drawn ? 'gf-0' : null }] }]
				.concat(reset ? [{ rk: 'gr', name: 'Double Life reset', slots: [{ kind: 'match', from: 'If needed', mk: drawn ? 'gr-0' : null }] }] : []));
		}
		const k = cols.length, L = lcols.length, grid = node('div', 'mg-bracket is-double');
		grid.style.setProperty('--mg-rounds', L + 1 + (reset ? 1 : 0));
		placeLane(grid, cols, 1, 2);
		for (let c = k + 1; c <= L; c++) {   // the winners' final's line across the losers' side's extra rounds
			const pass = node('div', 'mg-pass');
			pass.style.gridColumn = String(c);
			pass.style.gridRow = '2';
			grid.append(pass);
		}
		const line = node('div', 'mg-lane-line');
		line.style.gridColumn = '1 / ' + (L + 1);
		line.style.gridRow = '3';
		grid.append(line);
		placeLane(grid, lcols, 4, 5);
		const gfHead = roundHead('gf', 'Double Life', matchRule('gf', 0));
		gfHead.style.gridColumn = String(L + 1);
		gfHead.style.gridRow = '1';
		const gf = node('div', 'mg-round is-fed mg-gf');
		gf.style.gridColumn = String(L + 1);
		gf.style.gridRow = '2 / 6';
		const top = node('div', 'mg-gf-top'), pair = node('div', 'mg-pair' + (reset ? ' is-straight' : ' is-final')), slotBox = node('div', 'mg-slot');
		slotBox.append(matchBox('gf', 0, 'Double Life', null, true, drawn ? 'gf-0' : null));
		pair.append(slotBox);
		top.append(pair);
		gf.append(top, node('div', 'mg-gf-mid'), node('div', 'mg-gf-end'));
		grid.append(gfHead, gf);
		if (reset) {
			const head = roundHead('gr', 'Double Life reset', matchRule('gr', 0)), col = node('div', 'mg-round is-fed');
			const p = node('div', 'mg-pair is-final'), b = node('div', 'mg-slot');
			b.append(matchBox('gr', 0, 'Double Life reset', 'If needed', true, drawn ? 'gr-0' : null));
			p.append(b);
			col.append(p);
			head.style.gridColumn = col.style.gridColumn = String(L + 2);
			head.style.gridRow = '1';
			col.style.gridRow = '2';
			grid.append(head, col);
		}
		return grid;
	}
	/* ---------- Round robin (UV, 4 Dec) ----------
	   "round robin should show table in the bracket view. I should be able to
	   fill the round robin and shuffle like the elimination formats." As the
	   live round robin (tournaments.md, "Round robin"): the rounds paired by the
	   circle method from the draw's order (private.tdc_round_robin_fixtures:
	   the first held still, alternating home and away, the last moving to
	   second each round; an odd field rests one player a round; each further
	   meeting swaps home and away and follows on in rounds). Its bracket view
	   is the table (robinTable); its Rounds view the rounds, R1, R2…, a rest
	   shown as a bye. Match keys r<round>-<place>, so a round's and a match's
	   win condition are the ones the rounds always had. */
	function circleRounds(n, meetings) {
		let list = [...Array(n).keys()];
		if (n % 2) list.push(null);
		const m = list.length, base = [];
		for (let r = 0; r < m - 1; r++) {
			const pairs = [];
			let rest = null;
			for (let i = 0; i < m / 2; i++) {
				let a = list[i], b = list[m - 1 - i];
				if (i === 0 && r % 2 === 1) [a, b] = [b, a];
				if (a === null || b === null) { rest = a === null ? b : a; continue; }
				pairs.push([a, b]);
			}
			base.push({ pairs, rest });
			list = [list[0], list[m - 1], ...list.slice(1, m - 1)];
		}
		const out = [];
		for (let c = 0; c < Math.max(1, meetings); c++) for (const rd of base) out.push({ pairs: rd.pairs.map(([a, b]) => (c % 2 ? [b, a] : [a, b])), rest: rd.rest, meeting: c });
		return out;
	}
	// The groups (UV, 4 Dec: "you now know how to run the groups then knockout
	// as well. so Implement"), as the live groups (tournaments.md, "Groups then
	// knockout"): a group for every four players unless set, at least two;
	// the draw's order shared out snake-wise (1 into A, 2 into B, and back
	// again), as the live draw shares seeds; each group a round robin. A round
	// robin is one group. Each a list of the draw's places (or, before a draw,
	// of the confirmed in their order).
	const groupsOf = (c, o) => o.groups || Math.max(2, Math.floor(c / 4));
	function poolPlaces(n, o) {
		const g = isGroups() ? groupsOf(n, o) : 1, pools = Array.from({ length: g }, () => []);
		for (let p = 0; p < n; p++) {
			const lap = Math.floor(p / g), at = p % g;
			pools[lap % 2 ? g - 1 - at : at].push(p);
		}
		return pools;
	}
	const LETTER = (i) => String.fromCharCode(65 + i);
	// A group by its own name where it has one (an import's: a team's own players, UV 19 Dec), else its letter
	const groupSaid = (gi) => { const n = formatOptions().group_names; return (n && n[String(gi + 1)]) || 'Group ' + LETTER(gi); };
	const tablePrefix = () => (LEAGUE ? 'n' : isGroups() ? 'g' : 'r');   // a league's nights are keyed n<round>
	// A table format's matches: each group's rounds by the circle method, a
	// round's matches running on across the groups (as the live positions do),
	// keyed g<round>-<n> for groups and r<round>-<n> for a round robin, so a
	// round's and a match's win condition are the ones the rounds always had
	function robinOf(c, o) {
		const n = DRAWN ? DRAWN.length : c, prefix = tablePrefix(), pools = poolPlaces(n, o), groups = isGroups();
		const byPool = pools.map((pl) => (pl.length < 2 ? [] : circleRounds(pl.length, o.meetings).map((rd) => ({
			pairs: rd.pairs.map(([a, b]) => [pl[a], pl[b]]), rest: rd.rest == null ? null : pl[rd.rest], meeting: rd.meeting
		}))));
		const at = new Map(), cols = [];
		for (let r = 0; r < Math.max(0, ...byPool.map((x) => x.length)); r++) {
			const rk = prefix + (r + 1), name = 'R' + (r + 1), slots = [];
			// A rest has no fixture (tdc_round_robin_fixtures makes none), so its key comes after
			// the round's matches: each match's key is its fixture's place, the groups after the
			// first included
			const matches = byPool.reduce((t, rounds) => t + (rounds[r] ? rounds[r].pairs.length : 0), 0);
			let i = 0, rests = 0;
			byPool.forEach((rounds, gi) => {
				const rd = rounds[r], head = groups ? groupSaid(gi) + ' · ' : '';
				if (!rd) return;
				for (const [a, b] of rd.pairs) {
					const mk = rk + '-' + i;
					if (DRAWN) reg(mk, [{ place: a }, { place: b }], name + ' M' + (i + 1), head + name + ' · Match ' + (i + 1), rk, i, name);
					// The square: the fixture's own two where it has them, else the circle's
					const fx = DRAWN && FIX.get(mk), h = fx && fx.key_home ? DRAWN.indexOf(fx.key_home) : -1, w = fx && fx.key_away ? DRAWN.indexOf(fx.key_away) : -1;
					const [p, q] = h >= 0 && w >= 0 ? [h, w] : [a, b];
					at.set(rd.meeting + ':' + p + ':' + q, mk);
					at.set(rd.meeting + ':' + q + ':' + p, mk);
					slots.push({ kind: 'match', mk: DRAWN ? mk : null, i });
					i++;
				}
				if (DRAWN && rd.rest != null) {
					const mk = rk + '-' + (matches + rests);
					reg(mk, [{ place: rd.rest }, NONE], name + ' rest', head + name, rk, matches + rests, name);
					slots.push({ kind: 'bye', mk });
					rests++;
				}
			});
			cols.push({ rk, name, slots });
		}
		if (!roundsView) return robinTable(pools, at);
		const list = roundsOf(cols);
		// The first round's players slide when the draw is shuffled (flip)
		const first = list.querySelector('.mg-rounds-round');
		if (first) first.querySelectorAll('.mg-side[data-key]').forEach((x) => { x.dataset.flip = ''; });
		return list;
	}
	// The table (UV, 4 Dec: "The round robin table is supposed to show players
	// in first column and first row (repeated)"; "player's score will be in row
	// and opponent score in corresponding column"; "If players meet more than
	// once in the round robin, then it will go into a new repeat table"), as
	// the format card's preview draws it: the players down the left and across
	// the top in the draw's order (the confirmed in their order before it), a
	// player's own square shaded; each square the row player's score against
	// the column's, so the opponent's is in the square across the line (a
	// draft yellow, a published winner's green and loser's grey, W/O to the one
	// awarded it and 0 to the other); a tap on a square opens its match, as a box does. A table a
	// meeting, "Meeting 2" over the second (Claude's words); a table a group,
	// "Group A" over it, its meetings under it.
	function robinTable(pools, at) {
		const confirmed = confirmedSides().map((e) => e.key), keyAt = (p) => (DRAWN ? DRAWN[p] : confirmed[p]);
		if (!pools.some((pl) => pl.length)) return node('p', 'mg-matches-none mg-robin', 'The table fills as players are confirmed.');
		const meetings = Math.max(1, formatOptions().meetings), groups = pools.length > 1, stats = tableStats();
		// Best first, across the top as down the side, while the active switch is on where the table is all
		// the draw shows (tableAlone; UV, 20 Dec: "use the toggle to order by points for the matrix below")
		// A league's table has no points of its own (leagueCrossTable): its standings' order
		const order = (pl) => {
			if (!DRAWN || !activeOnly || !tableAlone()) return pl;
			if (LEAGUE) { const at = new Map(leagueRanked().map((k, i) => [k, i])), of = (p) => (at.has(keyAt(p)) ? at.get(keyAt(p)) : at.size); return pl.slice().sort((a, b) => of(a) - of(b)); }
			return pl.slice().sort((a, b) => {
				const x = stats.get(keyAt(a)), y = stats.get(keyAt(b));
				return !x || !y ? (!x) - (!y) : rankOrder(x, y);
			});
		};
		const who = (k) => {
			const e = entryByKey(k) || {}, team = isTeam(e) || !!e.team_side;   // a league's team as a tournament's (layTeams)
			const w = node(team ? 'button' : 'span', 'mg-cross-who'), pic = node('span', 'mg-cross-pic');
			pic.append(team ? teamFace(e) : face(e.avatar_path, e.display_name));   // as a box's side: the picture alone, no rating badge (too small to hold one)
			w.append(pic, node('span', 'mg-cross-name', shortName(e)));
			if (team) {   // a team's name opens how it played (teamCard)
				w.type = 'button';
				w.dataset.noDots = '';
				w.setAttribute('aria-label', 'How ' + entryName(e) + ' played');
				w.addEventListener('click', () => teamCard(e));
			}
			return w;
		};
		const wrap = node('div', 'mg-robin');
		pools.forEach((pl, gi) => {
			for (let m = 0; m < meetings; m++) {
				const said = [groups ? groupSaid(gi) : '', meetings > 1 ? 'Meeting ' + (m + 1) : ''].filter(Boolean).join(' · ');
				if (said) wrap.append(node('h3', 'mg-robin-meeting', said));
				const t = node('table', 'mg-cross'), thead = node('thead'), hr = node('tr'), body = node('tbody');
				const rows = order(pl);
				hr.append(node('th', 'mg-cross-corner'));
				for (const p of rows) { const th = node('th'); th.scope = 'col'; th.append(who(keyAt(p))); hr.append(th); }
				// Each row ends with the player's points (UV, 4 Dec: "at the end of
				// each row in round-robin you can show the total points for each
				// player"): every meeting's, on each meeting's table (Claude's)
				const ptsHead = node('th', 'mg-cross-pts', 'Pts');
				ptsHead.scope = 'col';
				hr.append(ptsHead);
				thead.append(hr);
				for (const a of rows) {
					const tr = node('tr'), th = node('th'), k = keyAt(a);
					th.scope = 'row';
					th.append(who(k));
					tr.append(th);
					tr.dataset.key = k;
					tr.dataset.flip = '';   // the rows slide when the draw is shuffled (flip)
					for (const b of rows) {
						const td = node('td', a === b ? 'is-self' : null), mk = DRAWN && a !== b ? at.get(m + ':' + a + ':' + b) : null;
						if (mk) td.append(crossCell(mk, k, keyAt(b)));
						tr.append(td);
					}
					const x = DRAWN && stats.get(k);
					tr.append(node('td', 'mg-cross-pts', x ? String(pointsOf(x)) : '0'));
					body.append(tr);
				}
				t.append(thead, body);
				const scroll = node('div', 'mg-cross-scroll');
				scroll.append(t);
				wrap.append(scroll);
			}
		});
		return wrap;
	}
	// Each player's counts from the settled table matches, every meeting: wins,
	// draws, frames won and lost (a walkover a win, no frames), as the live
	// tables count them; points 3 a win and 1 a draw
	function tableStats() {
		const stats = new Map((DRAWN || []).map((k, p) => [k, { k, at: p, w: 0, d: 0, fw: 0, fl: 0 }]));
		for (const [mk, m] of SRC) {
			if (!m.rk.startsWith(tablePrefix())) continue;
			const sd = sidesOf(mk), r = resultOf(mk, sd), h = stats.get(sd[0].key), a = stats.get(sd[1].key);
			if (!r || !(r.award || r.published) || !h || !a) continue;
			if (r.award) { (r.award === 'home' ? h : a).w++; continue; }
			h.fw += r.home; h.fl += r.away; a.fw += r.away; a.fl += r.home;
			if (r.home === r.away) { h.d++; a.d++; } else (r.home > r.away ? h : a).w++;
		}
		return stats;
	}
	const pointsOf = (x) => 3 * x.w + x.d;
	// A group's players best first: points, then frames won less lost, then
	// frames won, as the live tables rank by default; the draw's order between
	// those level
	const rankOrder = (x, y) => pointsOf(y) - pointsOf(x) || (y.fw - y.fl) - (x.fw - x.fl) || y.fw - x.fw || x.at - y.at;
	function ranked(pl) {
		const stats = tableStats();
		return pl.map((p) => stats.get(DRAWN[p])).filter(Boolean).sort(rankOrder).map((x) => x.k);
	}
	// The tables are all the draw shows (a round robin, or groups, with no
	// knockout after them, as a table): no match cards for the active switch to
	// leave out, so it orders the tables by points instead (robinTable)
	const tableAlone = () => !roundsView && (LEAGUE ? !onTv() : (isRoundRobin() && !formatOptions().knockout_top) || (isGroups() && !formatOptions().through));
	// The knockout after the tables (UV, 4 Dec), as tdc_fill_from_tables makes it
	// (its order private.tdc_knockout_seeds) and tdc_make_knockout lays it:
	// each group's top players as its table ranks them, the firsts by group,
	// then the seconds, laid on the draw as seeds, so the bracket crosses the
	// groups by itself (A1 v B2, B1 v A2); a round robin's top N in their
	// order. Filled by itself (UV, 4 Dec: "Once winners are known in a group
	// for knock-out the bracket matches should be filled automatically. This
	// will only happen once all matches in a group are completed"): each place
	// says where its player comes from ("A1", grey) until every match of that
	// group is settled, then holds the one its table puts there; a group
	// settled fills its places while another plays on. Make the knockout, on
	// Run the draw, stays (UV, 4 Dec: "Keep the make the knockout"): it lays
	// who goes through as the tables stand, kept as draw.knockout, its own
	// places, which then stand in place of the filling. Before the draw, the
	// empty bracket of n.
	function knockoutPlaces() {
		const kp = event.draw && event.draw.knockout;
		return DRAWN && Array.isArray(kp) && kp.length >= 2 && kp.every((k) => k === null || entryByKey(k)) ? kp : null;
	}
	const ORDINAL = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' })[n % 10] || 'th');
	// Each knockout place in seed order, as where its player comes from: { pool,
	// rank, said }, a group's letter and place ("A1"), a round robin's place
	// ("1st", Claude's words)
	function seedSources(o) {
		const pools = poolPlaces(DRAWN.length, o), out = [];
		if (isGroups()) {
			for (let place = 0; place < o.through; place++) pools.forEach((pl, gi) => { if (pl.length > place) out.push({ pool: gi, rank: place, said: LETTER(gi) + (place + 1) }); });
		} else for (let i = 0; i < Math.min(o.knockout_top || 0, pools[0].length); i++) out.push({ pool: 0, rank: i, said: ORDINAL(i + 1) });
		return out;
	}
	// The player a knockout place holds once every match in its group is
	// settled (a published score or a walkover); till then its words
	function poolSide(src) {
		const pl = poolPlaces(DRAWN.length, formatOptions())[src.pool];
		if (!pl) return NONE;
		const keys = new Set(pl.map((p) => DRAWN[p]).filter(Boolean));
		const done = tableKeys().every((mk) => {
			const sd = sidesOf(mk);
			if (!sd[0].key || !sd[1].key || !(keys.has(sd[0].key) || keys.has(sd[1].key))) return true;   // a rest, or another group's
			const r = resultOf(mk, sd);
			return !!(r && (r.award || r.published));
		});
		if (!done) return { wait: src.said };
		const k = ranked(pl)[src.rank];
		return k ? { key: k } : NONE;
	}
	function koFromTables(n, o) {
		const kp = knockoutPlaces(), double = o.knockout_format === 'double_elimination';
		if (kp) return knockoutOf(kp.filter(Boolean).length, double, o, false, { places: kp });
		if (!DRAWN) return knockoutOf(n, double, o);
		const seeds = seedSources(o);
		if (seeds.length < 2) return knockoutOf(n, double, o);
		return knockoutOf(seeds.length, double, o, false, { srcs: laidOut(seeds, koSize(seeds.length, double)) });
	}
	// Who goes through, in seed order, each with how the table placed them ("A1")
	function qualifiers() {
		const o = formatOptions(), pools = poolPlaces(DRAWN.length, o), out = [];
		if (isGroups()) {
			const lists = pools.map(ranked);
			for (let place = 0; place < o.through; place++) lists.forEach((list, gi) => { if (list[place]) out.push({ key: list[place], said: LETTER(gi) + (place + 1) }); });
		} else ranked(pools[0]).slice(0, o.knockout_top).forEach((k, i) => out.push({ key: k, said: String(i + 1) }));
		return out;
	}
	const tableKeys = () => [...SRC.keys()].filter((mk) => SRC.get(mk).rk.startsWith(tablePrefix()));
	const unsettled = () => tableKeys().filter((mk) => { const sd = sidesOf(mk); if (!sd[0].key || !sd[1].key) return false; const r = resultOf(mk, sd); return !(r && (r.award || r.published)); }).length;
	// A square of the table: the row player's (me) score against them, a tap opening the match
	function crossCell(mk, me, them) {
		const m = SRC.get(mk), sd = sidesOf(mk), r = resultOf(mk, sd), side = sd[0].key === me ? 'home' : 'away', other = side === 'home' ? 'away' : 'home';
		const b = node('button', 'mg-cross-cell');
		b.type = 'button';
		b.dataset.noDots = '';
		if (r && r.award) {
			b.textContent = r.award === side ? 'W/O' : '0';   // the other side 0 (UV, 4 Dec: "walk overs should be marked as 0 on player who \"lost\"")
			b.classList.add(r.award === side ? 'is-won' : 'is-lost');
		} else if (r && r.started) {
			b.textContent = String(r[side]);
			b.classList.add(!r.published ? 'is-draft' : r[side] > r[other] ? 'is-won' : r[side] < r[other] ? 'is-lost' : 'is-level');
		}
		b.setAttribute('aria-label', m.title + '. ' + shortName(entryByKey(me) || {}) + ' vs ' + shortName(entryByKey(them) || {}) + (r && r.started ? ', ' + r[side] + ' to ' + r[other] : '') + '. Open the match');
		b.addEventListener('click', () => matchCard(mk));
		return b;
	}
	// The Rounds view (UV, 4 Dec: "Rounds view should be almost exact same as
	// bracket view but players on left and right with score in the middle.
	// clicking on match should open the pop-up the same as the bracket view
	// does"): the bracket's rounds one under another, each its heading (the
	// rule under it where the round shares one) and a row for each match, the
	// bracket's own box laid across (sandbox.css): home at the left, the scores
	// meeting in the middle, away at the right. The same boxes and headings, so
	// every tap is the bracket's. A double knockout's winners' rounds, then the
	// losers', then the grand final and its reset; a Plate under its main
	// event, a line between. A place two byes leave empty is not listed.
	function roundsOf(cols, cls) {
		const list = node('div', 'mg-rounds' + (cls ? ' ' + cls : ''));
		for (const c of cols) {
			const shown = c.slots.map((x, i) => [x, i]).filter(([x]) => x.kind !== 'gone');
			if (!shown.length) continue;
			const shared = sharedRule(c.rk, c.slots.flatMap((x, i) => (x.kind === 'match' ? [i] : [])));
			const round = node('div', 'mg-rounds-round');
			round.append(roundHead(c.rk, c.name, shared));
			for (const [x, i] of shown) round.append(x.kind === 'bye' ? (x.mk ? byeBox(x.mk, x.at) : byeWords(x.from)) : matchBox(c.rk, x.i != null ? x.i : i, c.name, x.from, !!shared, x.mk, x.at));
			list.append(round);
		}
		return list;
	}
	// The switch between the bracket and the Rounds view (UV, 4 Dec: "there
	// should be a toggle at the top of bracket view to switch to rounds view
	// (again, no label)"): the site's switch centred over the draw, its knob
	// the bracket or the list, its label for screen readers alone, as the
	// players' compact view's. Kept in this browser (Claude's). Built once and
	// left in place at each drawing, so a redraw never makes it again under a
	// finger.
	const ROUNDS_STORE = 'tdc.competition.rounds';
	let roundsView = false, roundsRow = null;
	try { roundsView = localStorage.getItem(ROUNDS_STORE) === '1'; }
	catch (e) { TDC.error(AREA, 'the view kept in this browser could not be read, so the bracket shows.', e, statusEl); }
	// &mode=rounds opens on Rounds whatever this browser chose, not saved: the
	// follow page's QR for anyone signed out or not in the tournament (UV,
	// 2 Dec; tournament-my-match.js), as the old draw page did.
	if (new URLSearchParams(location.search).get('mode') === 'rounds') roundsView = true;
	// Active only (UV, 6 Dec: "Add a second toggle switch with only on/off, next
	// to the existing toggle for bracket/round view ... any active match or
	// players are kept in view and we hide everything else. This will be the way
	// for directors to focus in on the active tournament ... it should always be
	// there"): the site's switch, plain, beside the Rounds one and shown always,
	// kept in this browser (Claude's). On, every match not finished stays, being
	// played or still to come, nobody known yet included (UV, 6 Dec: "An upcoming
	// match should not be counted as inactive"); a finished one and a bye go (UV:
	// "Byes can be counted as inactive"); in the
	// bracket a column with nothing left goes and the rest close up, a card gone
	// from a column that stays keeping its place so the lines stay straight; in
	// Rounds a finished round goes (showActive)
	const ACTIVE_STORE = 'tdc.competition.active';
	let activeOnly = false, activeRow = null, barRow = null;
	try { activeOnly = localStorage.getItem(ACTIVE_STORE) === '1'; }
	catch (e) { TDC.error(AREA, 'the active view kept in this browser could not be read, so everything shows.', e, statusEl); }
	// A switch over the draw and one over the players (UV, 6 Dec: "Add the
	// active/ inactive toggle to the players section as well"), each its own
	// setting kept in this browser ("The toggles should behave separately. One
	// shouldn't turn off the other"): over the players it shows Confirmed alone in
	// Entries and leaves the knocked out out of Players and Standings
	const ACTIVE_PLAYERS_STORE = 'tdc.competition.active-players';
	let activePlayersOnly = false, activePlayersRow = null;
	try { activePlayersOnly = localStorage.getItem(ACTIVE_PLAYERS_STORE) === '1'; }
	catch (e) { TDC.error(AREA, 'the players\u2019 active view kept in this browser could not be read, so everybody shows.', e, statusEl); }
	function activeBox(id, words, on, keep) {
		const row = node('div', 'field mg-matches-view mg-active-view');
		row.innerHTML = '<label for="' + id + '" class="visually-hidden">' + words + '</label><input type="checkbox" id="' + id + '">';
		const box = row.querySelector('input');
		box.checked = on;
		box.addEventListener('change', () => keep(box.checked));
		return row;
	}
	const keepIn = (key, on) => {
		try { localStorage.setItem(key, on ? '1' : '0'); }
		catch (e) { TDC.error(AREA, 'the view could not be kept in this browser; it holds until the page is left.', e, statusEl); }
	};
	function activeSwitch() {
		if (!activeRow) activeRow = activeBox('mg-active-view', 'Active matches only', activeOnly, (on) => { activeOnly = on; keepIn(ACTIVE_STORE, on); redrawMatches(); });
		return activeRow;
	}
	function activePlayers() {
		if (!activePlayersRow) activePlayersRow = activeBox('mg-active-players', 'Players still in only', activePlayersOnly, (on) => { activePlayersOnly = on; keepIn(ACTIVE_PLAYERS_STORE, on); drawLists(); });
		return activePlayersRow;
	}
	function matchesBar() {
		if (!barRow) {
			barRow = node('div', 'mg-matches-bar');
			barRow.append(roundsSwitch(), activeSwitch());
		}
		return barRow;
	}
	// What the active switch leaves: each card marked quiet or not; a Rounds
	// round with nothing left, and a bracket column with nothing left, gone, the
	// columns after it moved up into its place and the longest column moved to
	// one still shown
	function showActive() {
		const draw = document.getElementById('mg-matches');
		if (!draw) return;
		draw.classList.toggle('is-active-only', activeOnly);
		const quiet = (m) => {
			if (m.classList.contains('is-bye')) return true;
			const side = m.querySelector('.mg-side[data-mk]');
			if (!side) return false;   // a match still to come stays, players known or not
			const mk = side.dataset.mk;
			// A bye drawn as a match (the live draw's: a place with nobody and nobody to come) goes too
			return finishedMatch(mk) || sidesOf(mk).some((x) => !x.key && !x.wait);
		};
		draw.querySelectorAll('.mg-match').forEach((m) => {
			const q = activeOnly && quiet(m);
			m.classList.toggle('is-quiet', q);
			const slot = m.closest('.mg-slot');
			if (slot) slot.classList.toggle('is-quiet', q);
		});
		draw.querySelectorAll('.mg-rounds-round').forEach((r) => r.classList.toggle('is-quiet', activeOnly && !r.querySelector('.mg-match:not(.is-quiet)')));
		draw.querySelectorAll('.mg-bracket').forEach((grid) => {
			const placed = [...grid.children].filter((el) => /^\d+$/.test(el.dataset.col || el.style.gridColumn));
			placed.forEach((el) => { if (!el.dataset.col) el.dataset.col = el.style.gridColumn; el.classList.remove('is-col-gone'); el.style.gridColumn = el.dataset.col; });
			grid.querySelectorAll(':scope > .mg-round.is-first-shown').forEach((r) => r.classList.remove('is-first-shown'));
			const total = Math.max(0, ...placed.map((el) => Number(el.dataset.col)));
			grid.style.setProperty('--mg-rounds', total);
			if (!activeOnly) return;
			const gone = new Set();
			for (let col = 1; col <= total; col++) {
				const rounds = placed.filter((el) => Number(el.dataset.col) === col && el.classList.contains('mg-round'));
				if (rounds.length && rounds.every((r) => !r.querySelector('.mg-match:not(.is-quiet)'))) gone.add(col);
			}
			if (!gone.size || gone.size === total) return;
			let n = 0;
			const to = new Map();
			for (let col = 1; col <= total; col++) if (!gone.has(col)) to.set(col, ++n);
			placed.forEach((el) => {
				const col = Number(el.dataset.col);
				if (gone.has(col)) el.classList.add('is-col-gone');
				else el.style.gridColumn = String(to.get(col));
				if (el.classList.contains('mg-round') && !gone.has(col) && gone.has(col - 1)) el.classList.add('is-first-shown');
			});
			grid.style.setProperty('--mg-rounds', n);
			// Each lane's longest column, if it went, given to its longest one still shown
			const lanes = new Map();
			for (const r of grid.querySelectorAll(':scope > .mg-round:not(.mg-gf)')) { const k = r.style.gridRow; if (!lanes.has(k)) lanes.set(k, []); lanes.get(k).push(r); }
			for (const list of lanes.values()) {
				const was = list.find((r) => r.classList.contains('is-longest'));
				if (!was || !was.classList.contains('is-col-gone')) continue;
				was.classList.remove('is-longest');
				const left = list.filter((r) => !r.classList.contains('is-col-gone'));
				if (!left.length) continue;
				const counts = left.map((r) => r.querySelectorAll('.mg-slot:not(.is-gone)').length);
				left[counts.lastIndexOf(Math.max(...counts))].classList.add('is-longest');
			}
		});
		if (activeOnly) draw.querySelectorAll('.mg-bracket').forEach(packBracket);
	}
	// Active only, packed (UV, 6 Dec: "The bracket should also resize to fit as
	// best as possible"; laid out again from the first round still in play, "no
	// line coming into it is fine"): a single bracket placed by hand, the first
	// column shown its matches one under the other, each later match level with
	// the middle of the matches feeding it that still show, or under the one
	// before it when none do, with no line in; then, right to left, a match's one
	// feeder still showing moved level with it as far as its neighbours allow
	// (UV, 6 Dec: "Where possible, try to keep feeder matches in line with the
	// match they are feeding"); the lines drawn over it, yellow
	// out of a match being played. Laid again when the page's width changes. A
	// double knockout keeps its columns as they are (Claude's: its lanes and its
	// Double Life column hold each other in place)
	// The gap between two cards is PACK_GAP px, and a card with its table under
	// it keeps that label's room as well. A page that draws the label on the
	// card's own edge (the TV page, UV, 7 Dec: "fix the spacing on the first
	// round in the active only bracket") says so on the bracket, so every gap
	// is the same: --mg-pack-gap (px, or em of the bracket's text) and
	// --mg-pack-table: 0 (the label takes no room).
	const PACK_GAP = 6, NS_SVG = 'http://www.w3.org/2000/svg';
	function packBracket(grid) {
		if (!activeOnly || grid.querySelector('.mg-gf, .mg-lane-line')) return;
		const rounds = [...grid.querySelectorAll(':scope > .mg-round:not(.is-col-gone)')].sort((a, b) => Number(a.style.gridColumn) - Number(b.style.gridColumn));
		if (!rounds.length) return;
		grid.classList.add('is-packed');
		const style = getComputedStyle(grid), asked = style.getPropertyValue('--mg-pack-gap').trim(), size = parseFloat(asked);
		const gap = isNaN(size) ? PACK_GAP : /em$/.test(asked) ? size * (parseFloat(style.fontSize) || 16) : size;
		const labelRoom = style.getPropertyValue('--mg-pack-table').trim() !== '0';
		// Each column's places in order, and which place in the next each feeds
		const cols = rounds.map((r) => {
			const slots = [];
			[...r.querySelectorAll(':scope > .mg-pair:not(.is-added)')].forEach((p, pi) => [...p.querySelectorAll(':scope > .mg-slot')].forEach((s) => {
				const n = slots.length, m = s.querySelector('.mg-match');
				slots.push({ el: s, m, show: !!m && !s.classList.contains('is-quiet') && !s.classList.contains('is-gone'),
					to: p.classList.contains('is-final') ? null : p.classList.contains('is-straight') ? n : pi });
			}));
			r.querySelectorAll(':scope > .mg-pair.is-added > .mg-slot').forEach((s) => {   // added matches: at the foot, fed by nothing
				const m = s.querySelector('.mg-match');
				slots.push({ el: s, m, show: !!m && !s.classList.contains('is-quiet'), to: null });
			});
			return slots;
		});
		let height = 0;
		cols.forEach((slots, ci) => {
			let below = 0;
			slots.forEach((x, j) => {
				x.el.style.display = x.show ? '' : 'none';
				if (!x.show) return;
				const h = x.m.offsetHeight, table = x.m.querySelector('.mg-match-table');
				x.h = h;
				x.extra = table && labelRoom ? table.offsetHeight : 0;
				x.from = ci ? cols[ci - 1].filter((f) => f.show && f.to === j) : [];
				const top = x.from.length ? Math.max(below, x.from.reduce((t, f) => t + f.mid, 0) / x.from.length - h / 2) : below;
				x.top = top;
				x.mid = top + h / 2;
				below = top + h + gap + x.extra;
			});
		});
		// Right to left: a lone feeder level with the match it feeds, between its neighbours
		for (let ci = cols.length - 2; ci >= 0; ci--) {
			const shown = cols[ci].filter((x) => x.show);
			// From the foot up, so a match moving down has made room for the one above it
			shown.slice().reverse().forEach((x, r) => {
				const k = shown.length - 1 - r;
				const t = x.to == null ? null : cols[ci + 1][x.to];
				if (!t || !t.show || t.from.length !== 1) return;
				const lo = k ? shown[k - 1].top + shown[k - 1].h + gap + shown[k - 1].extra : 0;
				const hi = k < shown.length - 1 ? shown[k + 1].top - gap - x.h - x.extra : Infinity;
				if (hi < lo) return;
				x.top = Math.min(Math.max(t.mid - x.h / 2, lo), hi);
				x.mid = x.top + x.h / 2;
			});
		}
		cols.forEach((slots) => slots.forEach((x) => {
			if (!x.show) return;
			x.el.style.top = x.top + 'px';
			height = Math.max(height, x.top + x.h + gap + x.extra);
		}));
		rounds.forEach((r) => { r.style.height = height + 'px'; });
		const old = grid.querySelector(':scope > .mg-pack-lines');
		if (old) old.remove();
		const box = grid.getBoundingClientRect(), svg = document.createElementNS(NS_SVG, 'svg');
		svg.setAttribute('class', 'mg-pack-lines');
		svg.setAttribute('aria-hidden', 'true');
		svg.setAttribute('width', String(box.width));
		svg.setAttribute('height', String(box.height));
		cols.forEach((slots) => slots.forEach((x) => (x.from || []).forEach((f) => {
			const a = f.m.getBoundingClientRect(), b = x.m.getBoundingClientRect();
			const x1 = a.right - box.left, y1 = a.top + a.height / 2 - box.top, x2 = b.left - box.left, y2 = b.top + b.height / 2 - box.top, xm = (x1 + x2) / 2;
			const p = document.createElementNS(NS_SVG, 'path');
			p.setAttribute('d', 'M' + x1 + ' ' + y1 + 'H' + xm + 'V' + y2 + 'H' + x2);
			const side = f.m.querySelector('.mg-side[data-mk]');
			if (side && playingMatch(side.dataset.mk)) p.setAttribute('class', 'is-live');
			svg.append(p);
		})));
		grid.append(svg);
	}
	let packFrame = 0;
	window.addEventListener('resize', () => {
		if (!activeOnly) return;
		cancelAnimationFrame(packFrame);
		packFrame = requestAnimationFrame(() => document.querySelectorAll('#mg-matches .mg-bracket.is-packed').forEach(packBracket));
	});
	// Three stops since 18 Dec (UV: "Add a toggle position to the bracket and
	// rounds view for: player performance"): the draw as drawn (a bracket, or a
	// table format's tables), Rounds, and Player (below). The first two are kept
	// in this browser; Player holds for this visit, as the player in focus does
	// (Claude's). TDCParts.stops, the site's switch of several stops.
	let playerView = false;
	function roundsSwitch() {
		if (roundsRow) return roundsRow;
		roundsRow = node('div', 'field mg-matches-view');
		roundsRow.id = 'mg-rounds-view';
		const sw = TDCParts.stops({
			stops: [{ key: 'draw', name: 'Draw', icon: 'bracket' }, { key: 'rounds', name: 'Rounds', icon: 'list' }, { key: 'player', name: 'Player', icon: 'user' }],
			value: roundsView ? 'rounds' : 'draw', label: 'Show the matches as',
			onChange: (key) => {
				playerView = key === 'player';
				if (!playerView) {
					roundsView = key === 'rounds';
					try { localStorage.setItem(ROUNDS_STORE, roundsView ? '1' : '0'); }
					catch (e) { TDC.error(AREA, 'the view could not be kept in this browser; it holds until the page is left.', e, statusEl); }
				}
				redrawMatches();
			}
		});
		roundsRow.append(sw.el);
		return roundsRow;
	}

	/* ---------- Player (UV, 18 Dec) ----------
	   "Just like we have for the player profiles, we need to see the stats for
	   the event for the player selected"; "It will obviously be less than on the
	   player profile so select relevant stats and visualizations only". In place
	   of the draw, for the player in focus (a tap in the standings): who they
	   are, four tiles (frames and matches won–lost, frames won on their own
	   break, break & finishes), their star from this event's frames alone (no
	   starting frames, as a league's star), and their matches in the order
	   played, each with its round, its frames as squares and the score. Counted
	   as the profile counts (players.md, "How it counts"): finished singles
	   matches of this event, read from tdc_player_profile, so nothing is
	   counted twice. Signed in only, as a profile is. *Claude's:* the choice of
	   tiles.
	   A team or pair in focus (UV, 20 Dec: "we should show the entire team's
	   stats here"; 1a 2a 3a): the same, for its players together (teamParts),
	   then a row for each of its players, a tap showing that player with the
	   team a row over them to go back (pvMember). The same in a pop-up from a
	   team's name on the tables (teamCard; UV, 20 Dec: "when I click on a team
	   name in the table, a pop-up with the same team stats ... Just reuse"). */
	const PLAYED = new Map();   // a person's profile for the Player view: { sig, read }, read again once a result changes
	const eventMatchIds = () => new Set([...FIX.values()].map((x) => x && x.match_id).concat(Object.values(results()).map((r) => r && r.match_id)).filter(Boolean));
	let pvMember = null;   // a team's player shown in place of the team: { team: the team's key, who: their person_id }; a new focus ends it
	// A team's players: a tournament's team or pair, or a league's team as a fixture's side (layTeams); null for a player
	const membersOf = (e) => (isTeam(e) ? e.members : e.team_side ? ((teamById(e.team_id) || {}).members || []) : null);
	function readPlayed(id, sig) {
		let got = PLAYED.get(id);
		if (!got || got.sig !== sig) { got = { sig, read: profileOf(id) }; PLAYED.set(id, got); }
		return got.read.catch((err) => { if (PLAYED.get(id) === got) PLAYED.delete(id); throw err; });
	}
	function playerPanel() {
		const box = node('div', 'mg-pv');
		fillPlayer(box);
		return box;
	}
	// The pop-up: a box of its own, the team its key; everybody's, so its rows stay live (TDCCard.lock)
	function teamCard(e) {
		const box = node('div', 'mg-pv');
		box.dataset.key = e.key;
		box.tdcFree = true;
		openCard(entryName(e), box, null);
		fillPlayer(box);
	}
	// While it reads: the dots on the draw's switch, or in the pop-up on what it shows first
	const pvDots = (box) => (box.dataset.key ? box.firstElementChild || box : roundsRow);
	async function fillPlayer(box) {
		const ask = box.tdcAsk = (box.tdcAsk || 0) + 1;   // the latest fill of this box, so an earlier read that ends later draws nothing
		const key = box.dataset.key || focusKey;
		const t = key ? entryByKey(key) : null;
		const say = (words) => box.replaceChildren(node('p', 'mg-matches-none', words));
		if (!t) return say('Tap a player in the standings to see how they played here.');
		const members = membersOf(t);
		const e = !members ? t : pvMember && pvMember.team === t.key ? members.find((m) => m.person_id === pvMember.who) || null : null;
		if (!e) { pvMember = null; return fillTeam(box, t, members, say, ask); }
		if (!SIGNED_IN) return say('Sign in to see how ' + e.display_name + ' played.');
		if (!e.person_id) { TDC.error(AREA, e.display_name + ' has no player record, so how they played cannot be read.', new Error('entry ' + e.key + ' has no person_id'), statusEl); return say('TDC (Error): ' + e.display_name + '\'s matches could not be read.'); }
		let profile;
		try { profile = await TDC.busy(pvDots(box), readPlayed(e.person_id, JSON.stringify(results())), statusEl); }
		catch (err) { TDC.error(AREA, 'how ' + e.display_name + ' played could not be read.', err, statusEl); return say('TDC (Error): ' + e.display_name + '\'s matches could not be read.'); }
		if (!box.isConnected || ask !== box.tdcAsk) return;   // another player tapped, or the draw drawn again, while it was read
		const back = members ? [TDCParts.resultRow({ pic: teamFace(t), name: entryName(t), onTap: () => { pvMember = null; fillPlayer(box); } })] : [];
		box.replaceChildren(...back, ...playerParts(e, profile));
	}
	// A team: every one of its players' profiles, six at a time, as the ratings are read
	async function fillTeam(box, t, members, say, ask) {
		const name = entryName(t);
		if (!SIGNED_IN) return say('Sign in to see how ' + name + ' played.');
		if (!members.length) return say(name + ' has no players yet.');
		const lost = members.find((m) => !m.person_id);
		if (lost) { TDC.error(AREA, lost.display_name + ' on ' + name + ' has no player record, so how the ' + teamWord().toLowerCase() + ' played cannot be read.', new Error('member ' + lost.key + ' has no person_id'), statusEl); return say('TDC (Error): ' + name + '\'s matches could not be read.'); }
		if (!box.firstElementChild) box.append(TDCParts.person(teamFace(t), name, null, { cls: 'mg-pv-who' }));   // the pop-up's, for its dots
		const sig = JSON.stringify(results()), read = new Map();
		const all = (async () => {
			for (let i = 0; i < members.length; i += 6)
				await Promise.all(members.slice(i, i + 6).map((m) => readPlayed(m.person_id, sig).then((p) => read.set(m.person_id, p))));
		})();
		try { await TDC.busy(pvDots(box), all, statusEl); }
		catch (err) { TDC.error(AREA, 'how ' + name + ' played could not be read.', err, statusEl); return say('TDC (Error): ' + name + '\'s matches could not be read.'); }
		if (!box.isConnected || ask !== box.tdcAsk) return;
		box.replaceChildren(...teamParts(t, members, read, box));
	}
	// Each match's round, as the draw names it
	function roundsOfEvent() {
		const roundOf = new Map();
		for (const [mk, r] of Object.entries(results())) if (r && r.match_id && SRC.has(mk)) roundOf.set(r.match_id, SRC.get(mk).round || SRC.get(mk).title);
		return roundOf;
	}
	const playedOrder = (a, b) => (a.played_at < b.played_at ? -1 : a.played_at > b.played_at ? 1 : 0);
	// A team's numbers, counted from its players' profiles: its matches here
	// (any of its players' copy of one, the score the team's), its frames each
	// once (a night's frame by its number), each player's own frames. Frames
	// and matches won–lost from the scores, as the standings count them; own
	// break, B&F and the star from the frames (singles frames only, as the
	// profile counts: a pair's doubles matches are listed and their scores
	// counted, with no star). Green when it is your team, as a player is.
	// *Claude's:* its players in order of frames won, its captain said.
	function teamParts(t, members, read, box) {
		const ids = eventMatchIds(), name = entryName(t);
		const tone = members.some((m) => read.get(m.person_id).player.is_me) ? 'me' : 'them';
		const byMatch = new Map(), byFrame = new Map(), own = new Map();
		for (const m of members) {
			const p = read.get(m.person_id);
			const here = p.matches.filter((x) => ids.has(x.match_id) && x.status === 'complete');
			for (const x of here) if (!byMatch.has(x.match_id)) byMatch.set(x.match_id, x);
			const kept = new Set(here.filter((x) => !x.doubles).map((x) => x.match_id));
			const fs = p.frames.filter((f) => kept.has(f.match_id));
			own.set(m.person_id, fs);
			for (const f of fs) byFrame.set(f.match_id + ':' + f.frame_no, f);
		}
		const matches = [...byMatch.values()].sort(playedOrder);
		const at = new Map(matches.map((m, i) => [m.match_id, i]));
		const inOrder = (fs) => fs.slice().sort((a, b) => at.get(a.match_id) - at.get(b.match_id) || a.frame_no - b.frame_no);
		const frames = inOrder([...byFrame.values()]);
		const head = TDCParts.person(teamFace(t), name, null, { cls: 'mg-pv-who' });
		if (!matches.length) return [head, node('p', 'mg-matches-none', name + ' has no finished match here yet.')];
		let fw = 0, fl = 0, mw = 0, ml = 0;
		for (const m of matches) {
			const a = Number(m.mine) || 0, b = Number(m.theirs) || 0;
			fw += a; fl += b;
			if (a > b) mw++; else if (a < b) ml++;
		}
		const c = TDCStar.count(frames, STAR_SET.walkovers);
		const tiles = node('div', 'mg-tiles');
		tiles.append(
			TDCParts.tile({ name: 'frames', vals: [{ text: fw + '–' + fl, tone }] }),
			TDCParts.tile({ name: 'matches', vals: [{ text: mw + '–' + ml, tone }] }),
			TDCParts.tile({ name: 'own break', vals: [{ text: c.b ? Math.round(100 * c.bw / c.b) + '%' : '–', tone }], label: c.b ? c.bw + ' of the ' + c.b + ' frames they broke won' : 'no frames broken' }),
			TDCParts.tile({ name: 'B&F', vals: [{ text: String(c.bf || 0), tone }], label: (c.bf || 0) + ' break and finish' }));
		const parts = [head, tiles];
		if (frames.length) {
			const star = node('div', 'mg-pv-star');
			star.append(TDCStar.draw('Star for ' + name + ' in ' + (event.name || 'this event'), [{ counts: c, cls: tone === 'me' ? '' : 'star-cream' }], STAR_SET, STAR_SPOKES, { stats: true }).svg);
			parts.push(star);
		}
		// Its players, each opening their own
		const people = node('div', 'mg-pv-matches');
		members.map((m) => { const fs = inOrder(own.get(m.person_id)); return { m, fs, w: fs.filter((f) => f.won).length }; })
			.sort((a, b) => b.w - a.w || a.fs.length - b.fs.length || a.m.display_name.localeCompare(b.m.display_name))
			.forEach(({ m, fs, w }) => people.append(TDCParts.resultRow({
				pic: face(m.avatar_path, m.display_name), name: m.display_name, tone,
				sub: [m.captain ? 'Captain' : '', fs.length ? '' : 'No frames here'].filter(Boolean).join(' · '),
				end: fs.length ? w + '–' + (fs.length - w) : '', frames: fs,
				onTap: () => { pvMember = { team: t.key, who: m.person_id }; fillPlayer(box); }
			})));
		parts.push(stage('Players'), people);
		const roundOf = roundsOfEvent();
		const list = node('div', 'mg-pv-matches');
		for (const m of matches) {
			const a = Number(m.mine) || 0, b = Number(m.theirs) || 0;
			list.append(TDCParts.resultRow({
				href: (m.team_match ? '/match/?m=' : '/match/?id=') + encodeURIComponent(m.match_id), mark: a > b ? 'won' : a < b ? 'lost' : 'level', tone,
				name: 'vs ' + m.opponent, sub: [roundOf.get(m.match_id), TDC.when.near(m.played_at)].filter(Boolean).join(' · '),
				end: TDCParts.scoreSaid(a, b), frames: frames.filter((f) => f.match_id === m.match_id)
			}));
		}
		parts.push(stage('Matches'), list);
		return parts;
	}
	function playerParts(e, profile) {
		const ids = eventMatchIds();
		const tone = profile.player.is_me ? 'me' : 'them';
		const matches = profile.matches.filter((m) => ids.has(m.match_id) && m.status === 'complete' && !m.doubles)
			.sort(playedOrder);
		const kept = new Set(matches.map((m) => m.match_id));
		const frames = profile.frames.filter((f) => kept.has(f.match_id));
		const c = TDCStar.count(frames, STAR_SET.walkovers);
		const head = TDCParts.person(face(e.avatar_path, e.display_name), e.display_name, under(e), { href: '/players/?p=' + encodeURIComponent(e.person_id), cls: 'mg-pv-who' });
		if (!matches.length) return [head, node('p', 'mg-matches-none', e.display_name + ' has no finished match here yet.')];
		const fw = frames.filter((f) => f.won).length;
		let mw = 0, ml = 0;
		for (const m of matches) { if ((Number(m.mine) || 0) > (Number(m.theirs) || 0)) mw++; else if ((Number(m.mine) || 0) < (Number(m.theirs) || 0)) ml++; }
		const tiles = node('div', 'mg-tiles');
		tiles.append(
			TDCParts.tile({ name: 'frames', vals: [{ text: fw + '–' + (frames.length - fw), tone }] }),
			TDCParts.tile({ name: 'matches', vals: [{ text: mw + '–' + ml, tone }] }),
			TDCParts.tile({ name: 'own break', vals: [{ text: c.b ? Math.round(100 * c.bw / c.b) + '%' : '–', tone }], label: c.b ? c.bw + ' of the ' + c.b + ' frames they broke won' : 'no frames broken' }),
			TDCParts.tile({ name: 'B&F', vals: [{ text: String(c.bf || 0), tone }], label: (c.bf || 0) + ' break and finish' }));
		const star = node('div', 'mg-pv-star');
		star.append(TDCStar.draw('Star for ' + e.display_name + ' in ' + (event.name || 'this event'), [{ counts: c, cls: tone === 'me' ? '' : 'star-cream' }], STAR_SET, STAR_SPOKES, { stats: true }).svg);
		const roundOf = roundsOfEvent();
		const framesOf = (id) => frames.filter((f) => f.match_id === id).sort((a, b) => a.frame_no - b.frame_no);
		const list = node('div', 'mg-pv-matches');
		for (const m of matches) {
			const a = Number(m.mine) || 0, b = Number(m.theirs) || 0;
			list.append(TDCParts.resultRow({
				href: (m.team_match ? '/match/?m=' : '/match/?id=') + encodeURIComponent(m.match_id), mark: a > b ? 'won' : a < b ? 'lost' : 'level', tone,
				name: 'vs ' + m.opponent, sub: [roundOf.get(m.match_id), TDC.when.near(m.played_at)].filter(Boolean).join(' · '),
				end: TDCParts.scoreSaid(a, b), frames: framesOf(m.match_id)
			}));
		}
		return [head, tiles, star, stage('Matches'), list];
	}
	// Round robin, a group stage or Swiss: a row for each round, its heading and its setting
	function roundRows(n, prefix) {
		const list = node('div', 'mg-round-rows');
		for (let k = 1; k <= n; k++) {
			const rk = prefix + k, row = node('div', 'mg-round-row'), w = ruleWords(roundRule(rk));
			row.append(roundHead(rk, 'R' + k), node('span', 'mg-round-rule' + (sameRule(roundRule(rk), ruleOfEvent()) ? '' : ' is-own'), w.main + (w.more ? ' · ' + w.more : '')));
			list.append(row);
		}
		return list;
	}
	const stage = (name) => node('h3', 'mg-stage', name);
	/* An Americano (docs/systems/tournaments.md, "Americano"): no draw to
	   make, its rounds made one at a time by whoever runs it (Run the draw's
	   card, runCard). Each round its courts, a pair against a pair, the score
	   once there is one, each opening its match page; then the players' table,
	   a player's points the games their side won. Mexicano says so over it.
	   Signed out there is nothing to show (tdc_americano is signed in only). */
	function americanoParts(c) {
		const a = AMERICANO;
		if (!a) return [node('p', 'mg-matches-none', SIGNED_IN ? 'TDC (Error): the rounds were not read.' : 'Sign in to see the rounds.')];
		const parts = [];
		const unit = (n) => TDCMatchDef.unitOf({ sport: event.sport }, n);
		const names = (side) => (side || []).map((p) => p.name).join(' & ');
		if (a.mexicano) parts.push(node('p', 'hint mg-am-note', 'Mexicano: from round 2 the table makes the pairs.'));
		if (!a.rounds.length) parts.push(node('p', 'mg-matches-none', c < 4 ? 'An Americano needs four confirmed players, and this has ' + c + '.'
			: RUNS ? 'No rounds yet. Make round 1 on Run the draw.' : 'No rounds yet.'));
		for (const r of a.rounds) {
			parts.push(stage('Round ' + r.round));
			const list = node('div', 'mg-am-round');
			for (const m of r.matches) {
				const scored = m.home_score != null && (m.home_score > 0 || m.away_score > 0 || m.published);
				const row = node('a', 'mg-am-match' + (m.published ? ' is-done' : m.status === 'in_progress' ? ' is-live' : ''));
				row.href = '/match/?id=' + encodeURIComponent(m.match_id);
				row.append(node('span', 'mg-am-side', names(m.home)),
					node('span', 'mg-am-score', scored ? m.home_score + ' – ' + m.away_score : 'v'),
					node('span', 'mg-am-side mg-am-away', names(m.away)));
				list.append(row);
			}
			parts.push(list);
		}
		if (a.table.length) {
			parts.push(stage('Table'));
			const tbl = node('table', 'mg-am-table');
			tbl.innerHTML = '<thead><tr><th scope="col">#</th><th scope="col">Player</th><th scope="col">P</th><th scope="col">W</th><th scope="col">D</th><th scope="col">L</th><th scope="col"></th></tr></thead><tbody></tbody>';
			tbl.querySelector('th:last-child').textContent = unit(2).replace(/^./, (x) => x.toUpperCase());
			const body = tbl.querySelector('tbody');
			a.table.forEach((p, i) => {
				const tr = document.createElement('tr');
				for (const v of [i + 1, p.display_name, p.played, p.won, p.drawn, p.lost, p.points]) tr.append(node('td', '', String(v)));
				body.append(tr);
			});
			parts.push(tbl);
		}
		return parts;
	}
	// Every format's matches (UV, 4 Dec: "Include all formats"), for c confirmed
	// sides, as the live draw makes them (docs/systems/tournaments.md): the two
	// knockouts; a round robin's rounds (c − 1, or c when odd, each pair meeting
	// as often as set); Swiss's rounds (as set, else enough to find a winner);
	// a table's top players on into a knockout of the format set; groups then
	// knockout, the groups' rounds (as the biggest group's round robin, snake
	// seeding: a group for every four players unless set, at least two, two
	// players a group at least), then a knockout of those through from each
	// group. Each stage headed when there are two, its rounds kept apart (g, r,
	// k, l: their own settings, as each stage takes its own rules).
	function drawMatches() {
		const box = document.getElementById('mg-matches'), c = sidesConfirmed(), f = event.format, o = formatOptions();
		SRC = new Map();
		MEMO = new Map();
		DRAWN = placesNow();
		const ko = (sides) => knockoutOf(sides, o.knockout_format === 'double_elimination', o);
		const parts = [];
		if (f === 'single_elimination' || f === 'double_elimination') parts.push(...knockoutOf(c, f === 'double_elimination', o, false, DRAWN ? { places: DRAWN } : null));
		else if (f === 'round_robin') {
			const rr = robinOf(c, o);
			if (o.knockout_top) parts.push(stage(roundsView ? 'Rounds' : 'Table'), rr, stage('Knockout'), ...koFromTables(Math.min(o.knockout_top, c), o));
			else parts.push(rr);
		} else if (f === 'swiss') {
			const rows = roundRows(o.swiss_rounds || ROW_ROUNDS.swiss(c), 'r');
			if (o.knockout_top) parts.push(stage('Rounds'), rows, stage('Knockout'), ...ko(Math.min(o.knockout_top, c)));
			else parts.push(rows);
		} else if (f === 'groups_knockout') {
			const g = o.groups || Math.max(2, Math.floor(c / 4));
			if (c < 2 * g) parts.push(node('p', 'mg-matches-none', g + ' groups need at least ' + 2 * g + ' confirmed players, and this has ' + c + '.'));
			else if (!o.through) parts.push(robinOf(c, o));   // groups alone
			else parts.push(stage('Groups'), robinOf(c, o), stage('Knockout'), ...koFromTables(Math.min(g * o.through, c), o));
		} else if (f === 'americano') parts.push(...americanoParts(c));
		else throw new Error('there are no match settings drawn for the format "' + f + '".');
		// The switch over the draw where there is a bracket to turn into rounds
		const view = roundsSwitch();
		view.hidden = !parts.some((x) => x.classList && ['mg-bracket', 'mg-rounds', 'mg-robin'].some((k) => x.classList.contains(k)));
		// Player: the draw kept, hidden, so everything that reads it still can; Active only has nothing to act on
		const playing = playerView && !view.hidden;
		if (playing) { for (const x of parts) x.hidden = true; parts.push(playerPanel()); }
		activeSwitch().hidden = playing;
		activeSwitch().querySelector('label').textContent = tableAlone() ? 'Order by points' : 'Active matches only';
		const bar = matchesBar();   // the Rounds switch and the active one, side by side
		for (const old of [...box.children]) if (old !== bar) old.remove();
		if (bar.parentNode !== box) box.prepend(bar);   // left where it is once there: taken out and put back, its knob stops short
		box.append(...parts);   // the tables in a card of their own under it (drawTables; UV, 5 Dec)
		box.classList.toggle('has-table-labels', !!box.querySelector('.mg-match-table'));   // room under the cards for their tables (parts.css)
	}
	/* ---------- The draw (UV, 4 Dec) ----------
	   "clicking in the empty space on the bracket should bring up the pop-up for
	   running the tournament"; "since draw is not made, they should see button
	   to shuffle and fill the draw"; "TD will drag and drop players between
	   matches as needed". The draw is the database's: draw.places is its first
	   round's places as load reads them (match i is places 2i and 2i + 1, home
	   first), each an entry's key or null (a bye), or a table format's order.
	   No draw makes itself (UV, 10 Dec): Shuffle and fill makes it, and until
	   a match is started the database follows the confirmed players in it
	   (tournaments.md, "The draw follows the confirmed players"). */
	const isKnockout = () => event.format === 'single_elimination' || event.format === 'double_elimination';
	const isRoundRobin = () => event.format === 'round_robin';
	const isGroups = () => event.format === 'groups_knockout';
	const isTable = () => isRoundRobin() || isGroups();   // a format whose draw is an order for its tables
	const doubleDraw = () => event.format === 'double_elimination' && formatOptions().de_finish !== 'plate';
	// keys in seed order laid onto a draw of size, the byes on the places the last seeds would take
	const laidOut = (order, size) => drawSheet(size).map((seed) => order[seed - 1] || null);
	// The draw as the database holds it (its first round's places, or a table
	// format's order, from load); null with none. The database follows the
	// confirmed players itself until a match is started, so nothing is worked
	// out here.
	function placesNow() {
		const d = event.draw;
		return d && Array.isArray(d.places) && d.places.some(Boolean) ? d.places : null;
	}

	/* ---------- Playing the draw (UV, 4 Dec) ----------
	   "clicking on a match should allow user to enter scores for the match, set
	   lag winner, etc.", as the live draw's ⋯ card (tournaments.md, "A match's
	   buttons behind a ⋯", tournament-bracket.js controls). The parts lay the
	   draw out (SRC: each drawn match, its label and title, where its two sides
	   come from, by format, as the live draw makes them), but who is in each
	   match, its score and who won are the server's: each match's fixture
	   (FIX, from tdc_tournament_draw) gives its two sides and its result
	   (event.results, built by load: { sides, started, home, away, lag,
	   published, award }). The server moves winners on, starts what is ready
	   and hands out tables (tdc_resolve_draw, called after every write, as the
	   live draw page calls it). Where there is no fixture (a knockout to come
	   from the tables, not made yet), the parts' own sources say who will
	   come ("A1"). */
	let SRC = new Map(), MEMO = new Map(), DRAWN = null;
	const NONE = { none: true };   // nobody comes: a bye
	const results = () => (event.results && typeof event.results === 'object' && !Array.isArray(event.results) ? event.results : (event.results = {}));
	const playStarted = () => Object.values(results()).some((r) => r && (r.started || r.award));
	function reg(mk, srcs, label, title, rk, i, round) { SRC.set(mk, { srcs, label, title, rk, i, round }); }
	// Where a side comes from, for a match the database has no fixture for yet
	function sideOf(src) {
		if (!src || src.none) return NONE;
		if ('place' in src) { const list = src.from || DRAWN, k = list && list[src.place]; return k ? { key: k } : NONE; }
		if ('pool' in src) return poolSide(src);   // a knockout place to be filled from a table
		if (src.open) return { wait: 'Empty' };
		if (!('of' in src)) return NONE;
		const o = outcome(src.of);
		return src.win ? o.winner : o.loser;
	}
	// One side of a fixture: its entrant, else who it waits for (the winner or
	// loser of the match feeding it), else nobody (a bye)
	function fixtureSide(f, side) {
		const key = f['key_' + side];
		if (key) return { key };
		// A knockout place its group has still to fill: "A1" (koFromTables)
		if (f[side + '_source'] === 'group_position') {
			const own = SRC.get(MK_OF_ID.get(f.fixture_id)), src = own && own.srcs && own.srcs[side === 'home' ? 0 : 1];
			return { wait: (src && src.said) || 'From the tables' };
		}
		const feeder = f[side + '_feeder_id'];
		if (!feeder || f.advance_reason === 'bye') return NONE;
		const from = MK_OF_ID.get(feeder), m = from && SRC.get(from);
		return { wait: (f[side + '_source'] === 'loser_of' ? 'Loser of ' : 'Winner of ') + (m ? m.label : 'the match before') };
	}
	// A match's two sides: { key } somebody, { wait } words for who will come, or NONE
	function sidesOf(mk) {
		if (MEMO.has(mk)) return MEMO.get(mk);
		const f = FIX.get(mk), m = SRC.get(mk);
		let out;
		if (f) out = [fixtureSide(f, 'home'), fixtureSide(f, 'away')];
		else if (!m || !m.srcs) out = [NONE, NONE];
		else out = m.srcs.map((s) => sideOf(s));
		MEMO.set(mk, out);
		return out;
	}
	// The matches added to a round by hand (tdc_add_fixture), by number (load)
	const drawAdded = () => (event.draw && event.draw.added && typeof event.draw.added === 'object' ? event.draw.added : {});
	// The matches a match's winner or loser goes on to: the fixtures it feeds
	function fedBy(mk) {
		const f = FIX.get(mk), out = [];
		if (f) { for (const [k, g] of FIX) if (g.home_feeder_id === f.fixture_id || g.away_feeder_id === f.fixture_id) out.push(k); return out; }
		for (const [k, m] of SRC) if (m.srcs && m.srcs.some((s) => s && s.of === mk)) out.push(k);
		return out;
	}
	// Every match a match leads on to, however far
	function downstream(mk) {
		const seen = new Set(), todo = [mk];
		while (todo.length) for (const n of fedBy(todo.pop())) if (!seen.has(n)) { seen.add(n); todo.push(n); }
		return seen;
	}
	const settledResult = (r) => !!(r && (r.award || r.published));
	// Whether Clear result has anything to do: a result on this match itself.
	// It clears the one match chosen (UV, 8 Dec: "This match only: SF1's 5-4
	// goes, its two players stay in it, QF scores kept, the winner leaves the
	// final"); from 2 Dec until then it stepped back, reopening the two matches
	// that fed it, so a match with nothing scored was clearable too
	function clearable(mk) {
		return !!(FIX.get(mk) && resultOf(mk, sidesOf(mk)));
	}
	/* Tables (UV, 4 Dec: "Build 1, 2, 3, 4, 5 and 6"), as the live draw's
	   (tournaments.md, "Tables", "Tables set in advance"): the tables in use,
	   event.tables, set on the Venues card (tables belong to a venue); a
	   match's table set by hand, draw.tables (a number, or 'none': no table,
	   held), else handed out, draw.auto. A match holds a table while both its
	   players are known and it is not finished; tables are handed out after
	   every change (redrawMatches), the first free one to each match waiting,
	   by round then place; a match being played keeps its table; one set in
	   advance takes its table back once its match is ready, from a match not
	   started, and waits for one being played. A finished match keeps its
	   number ("Played on table n"). */
	const tablesOf = () => (Array.isArray(event.tables) ? event.tables.filter((n) => Number.isInteger(n) && n >= 1 && n <= 999) : []);
	// "1-6, 9" into [1..6, 9]: { list } or { error }
	function parseTables(text) {
		const out = new Set();
		for (const part of String(text || '').split(',').map((x) => x.trim()).filter(Boolean)) {
			const m = /^(\d{1,3})(?:\s*[-–]\s*(\d{1,3}))?$/.exec(part);
			if (!m) return { error: '“' + part + '” is not a table number or a range such as 1-8.' };
			const a = Number(m[1]), b = m[2] ? Number(m[2]) : a;
			if (a < 1 || b > 999 || b < a) return { error: 'Tables are numbered 1 to 999, a range low to high (1-8).' };
			for (let n = a; n <= b; n++) out.add(n);
			if (out.size > 99) return { error: 'A tournament uses 99 tables at most.' };
		}
		return { list: [...out].sort((x, y) => x - y) };
	}
	// [1..6, 9] as "1-6, 9"
	function formatTables(list) {
		const runs = [];
		for (const n of list) { const last = runs[runs.length - 1]; if (last && n === last[1] + 1) last[1] = n; else runs.push([n, n]); }
		return runs.map(([a, b]) => (a === b ? String(a) : a + '-' + b)).join(', ');
	}
	// A match's table as the database holds it (tdc_tournament_draw's table_no,
	// table_manual): set by hand (a number, or 'none': held), else handed out
	// by tdc_resolve_draw; built once a read (layFixtures)
	let TABLE_SET = {}, TABLE_AUTO = {};
	const tableSet = () => TABLE_SET;
	const tableAuto = () => TABLE_AUTO;
	const readyMatch = (mk) => { const sd = sidesOf(mk); return !!(sd[0].key && sd[1].key); };
	const finishedMatch = (mk) => settledResult(resultOf(mk, sidesOf(mk)));
	const holdsTable = (mk) => readyMatch(mk) && !finishedMatch(mk);
	const playingMatch = (mk) => { const r = resultOf(mk, sidesOf(mk)); return !!(r && r.started && !settledResult(r)); };
	// The table a match is on or will be: set by hand, else handed out; null for none
	function tableOf(mk) {
		const s = TABLE_SET[mk];
		if (s === 'none') return null;
		if (Number.isInteger(s)) return s;
		const a = TABLE_AUTO[mk];
		return Number.isInteger(a) ? a : null;
	}
	// Every table a match has: a league fixture's all (a team match may have
	// more than one: UV, 9 Dec, "Show all table numbers assigned to a match"),
	// a tournament match's one
	function tablesOfMatch(mk) {
		const f = LEAGUE ? FIX.get(mk) : null;
		if (f && Array.isArray(f.table_numbers)) return f.table_numbers.filter(Number.isInteger);
		const t = tableOf(mk);
		return t != null ? [t] : [];
	}
	// Who has each table now: a match being played first, then one ready
	// The matches the tables are shared between: a tournament's draw; a league's chosen night
	const tableMatches = () => (LEAGUE ? nightMks(chosenNight) : [...SRC.keys()]);
	function tableUse() {
		const use = new Map(), keys = tableMatches().filter(holdsTable);
		for (const pass of [true, false]) for (const mk of keys) {
			if (playingMatch(mk) !== pass) continue;
			for (const t of tablesOfMatch(mk)) if (!use.has(t)) use.set(t, mk);
		}
		return use;
	}
	// A table in use is one a match is being played on (UV, 5 Dec: "tables will
	// still show occupied only when an active match is being played on the
	// table"): what the tables' card, the Tables card and a match card's choices
	// show. A match given a table keeps it, played or not ("Keeping table
	// numbers attached to matches means we can build more stats later"), and
	// the tables are handed out as before (tableUse)
	function tableBusy() {
		const busy = new Map();
		for (const mk of tableMatches()) {
			if (!playingMatch(mk)) continue;
			for (const t of tablesOfMatch(mk)) if (!busy.has(t)) busy.set(t, mk);
		}
		return busy;
	}
	// A match a table can be given: any with its two places, players or who
	// will come, played or not (UV, 5 Dec: "we can assign a table
	// retroactively"); not a bye
	const tableable = (mk) => sidesOf(mk).every((x) => x.key || x.wait);
	const pairSaid = (mk) => sidesOf(mk).map(sideSaid).join(' vs ');
	// On a match's box, for everybody: its table while it is being played, and
	// nothing else (UV, 5 Dec: "Do not show table numbers for non-active matches
	// in the bracket view"); the rest is on its card (cardTable)
	// A league's always, played or not: its tables are set in advance (UV, 9 Dec:
	// "show tables under each fixture card"); a tournament's while it is played
	function boxTable(mk) {
		const all = tablesOfMatch(mk);
		if (!all.length || !(LEAGUE || playingMatch(mk))) return null;
		return (all.length > 1 ? 'Tables ' : 'Table ') + all.join(', ');
	}
	// In its card, as the live Tables page says it
	function cardTable(mk) {
		const set = tableSet()[mk], t = tableOf(mk), list = tablesOf();
		if (finishedMatch(mk)) return t != null ? 'Played on table ' + t + '.' : 'Finished.';
		if (set === 'none') return 'No table: held.';
		if (t != null) {
			if (!readyMatch(mk)) return 'Table ' + t + ' · set in advance.';
			const holder = tableUse().get(t);
			if (holder && holder !== mk) return 'Table ' + t + ' · waiting for it: in use by ' + pairSaid(holder) + '.';
			return 'Table ' + t + (Number.isInteger(set) ? ' · set by you.' : '.');
		}
		return list.length ? 'Waiting for the first available table from tables: ' + formatTables(list) + '.' : 'No tables set yet. They are set on the Tables card, under the draw.';
	}
	// A match put on a table (n), or on Auto ('auto') or No table ('none'),
	// kept at once; a table another ready match has asks to swap the two
	function setTable(mk, n, statusTo) {
		const f = FIX.get(mk);
		if (!f) return Promise.resolve(false);
		if (LEAGUE) return leagueSetTable(mk, n, statusTo);
		if (n !== 'auto' && n !== 'none' && !(event.venues || []).length) {
			TDC.status(statusTo, 'Tables belong to a venue, and this tournament is not played at one yet. Set where it is played first.', '');
			return Promise.resolve(false);
		}
		// tdc_set_fixture_table: a table, Auto, or none (held). A table another
		// ready match has: asked first, as the sandbox asks, then the two
		// swapped; the database refuses with the same question (TDCTS) if the
		// page had it wrong, asked then
		const args = { p_fixture_id: f.fixture_id, p_table: Number.isInteger(n) ? n : null, p_auto: n === 'auto' };
		const other = Number.isInteger(n) ? tableUse().get(n) : null;
		if (other && other !== mk && holdsTable(mk)) {
			if (!confirm('Table ' + n + ' is in use: ' + pairSaid(other) + '. Swap the two matches’ tables?')) return Promise.resolve(false);
			args.p_swap = true;
		}
		return write(statusTo, async () => {
			const first = await rpc('tdc_set_fixture_table', args);
			if (!first.error) return;
			if (first.error.code !== 'TDCTS') throw first.error;
			if (!confirm(first.error.message)) return;
			await call('tdc_set_fixture_table', Object.assign({}, args, { p_swap: true }));
		});
	}
	// The tables' card (UV, 5 Dec: "Move the tables into its own card (like the
	// bracket section). Clicking on the card will open the pop-up to set tables
	// for the tournament and to make edits as needed"), under the draw's: each
	// table and what is on it (tablesRow); for whoever may set them a tap on a
	// table or anywhere else on the card opens the Tables card (tablesCard; UV,
	// 5 Dec: "User should be able to click on a specific table or in an empty
	// space to manage all tables"); for anyone else a table with a match opens
	// the match (Claude's: they cannot set tables). Shown once there are tables,
	// and before then to whoever may set them, saying so
	const mayTables = () => !!CID && !locked();
	function drawTables() {
		const step = document.getElementById('mg-tables-step'), box = document.getElementById('mg-table-list');
		if (!step || !box) return;
		const row = tablesRow();
		step.hidden = !row && !mayTables();
		box.classList.toggle('is-editable', mayTables());
		if (row) box.replaceChildren(row);
		else box.replaceChildren(node('h3', 'mg-entity-head mg-tables-head', 'Tables'), node('p', 'mg-matches-none', 'No tables yet. Tap to set the tables in use.'));
	}
	const tableList = document.getElementById('mg-table-list');   // none on a page without the tables' card
	if (tableList) tableList.addEventListener('click', (e) => {
		if (e.target.closest('a, input, select')) return;
		const one = e.target.closest('.mg-table-box');
		tablesCard(one ? Number(one.dataset.table) : null);   // nothing for whoever may not set them (a table's own tap opens its match)
	});
	// The Tables card (UV, 5 Dec: "Clicking on the card will open the pop-up to
	// set tables for the tournament and to make edits as needed"; "The Tables
	// card should also let me change each table's match"): a row a table, its
	// match chosen from those ready for a table, or Free (that match then held
	// with no table), each change kept at once as the match card's table row
	// (setTable, which asks before taking a table another match has); at its
	// foot, Tables in use on a screen of its own with its own Save (the live
	// Tables page's words, at the first venue listed, "1-8" or "1-6, 9"; moved
	// from the Venues card, UV, 5 Dec), so the card's at-once rows never sit
	// beside a Save, as the Entries card's Entry settings (Claude's).
	// A tap on one table (only) opens it alone, its row and nothing else (UV,
	// 5 Dec: "clicking on an individual table should show me options for that
	// table only. clicking in empty space can open as you have it now")
	function tablesCard(only) {
		// Whoever may not set them: the whole card from its empty space, locked,
		// once there are tables (a table's own tap opens its match, as before)
		if (!mayTables() && (only || !CID || !tablesOf().length)) return;
		ensureCard();
		openCard(only ? 'Table ' + only : 'Tables', tablesPage(only), null);
	}
	function tablesPage(only) {
		const page = div(''), list = only ? [only] : tablesOf(), use = tableBusy();
		const ready = tableMatches().filter(tableable);
		const state = (mk) => (playingMatch(mk) ? ' (playing)' : finishedMatch(mk) ? ' (played)' : '');
		if (!list.length) page.append(node('p', 'mg-run-line', 'No tables in use yet.'));
		for (const n of list) {
			const on = use.get(n) || '';
			const field = div('<div class="field mg-table-pick"><label for="mg-table-' + n + '">Table ' + n + '</label><select id="mg-table-' + n + '"></select></div>');
			const pick = field.querySelector('select');
			pick.append(new Option('Free', ''));
			for (const mk of ready) pick.append(new Option(pairSaid(mk) + ' · ' + (SRC.get(mk).title || '').split(' · ')[0] + state(mk), mk, false, mk === on));
			pick.value = on;
			pick.addEventListener('change', () => {
				const to = pick.value;
				const done = to ? setTable(to, n, cardEls.status) : setTable(on, 'none', cardEls.status);
				Promise.resolve(done).then((ok) => { if (TDCCard.dlg && TDCCard.dlg.open) TDCCard.swap(tablesPage(only)); if (ok) TDC.status(cardEls.status, to ? 'Table ' + n + ': ' + pairSaid(to) + '.' : 'Table ' + n + ' freed.', 'success'); });
			});
			page.append(field.firstElementChild);
		}
		if (only) return page;
		const open = node('button', 'mg-entry mg-entry-settings');
		open.type = 'button';
		open.dataset.noDots = '';
		open.append(node('span', 'person-name', 'Tables in use'), node('span', 'person-sub', list.length ? formatTables(list) : 'None yet'));
		open.addEventListener('click', () => turnCard('Tables in use', tablesInUsePage(), 1));
		page.append(open);
		return page;
	}
	function tablesInUsePage() {
		// A league's (7 Dec): the season's own, kept with its schedule settings,
		// with how many tables Make the schedule gives a match
		const page = div('<div class="field"><label for="mg-tables">Tables in use</label><input type="text" id="mg-tables" inputmode="numeric" autocomplete="off" placeholder="1-8">' +
			'<div class="hint">' + (LEAGUE ? 'At the season’s venue, as 1-8 or 1-6, 9. Make the schedule gives each match its tables from these; one match’s table is changed on its card.'
				: 'At the first venue listed, as 1-8 or 1-6, 9. Each match is given the first free table once both its players are known.') + '</div></div>' +
			(LEAGUE ? '<div class="field"><label for="mg-tables-per">Tables a match</label><input type="number" id="mg-tables-per" inputmode="numeric" min="0" max="20" step="1">' +
				'<div class="hint">How many tables Make the schedule gives each match: 0 for none.</div></div>' : ''));
		const tablesIn = page.querySelector('#mg-tables'), perIn = page.querySelector('#mg-tables-per');
		tablesIn.value = formatTables(tablesOf());
		if (perIn) perIn.value = String(event.tables_per_match || 0);
		const back = () => turnCard('Tables', tablesPage(), -1);
		page.tdcBack = back;
		page.tdcSave = () => {
			const t = parseTables(tablesIn.value);
			if (t.error) { TDC.status(cardEls.status, t.error, ''); return false; }
			if (t.list.length && !event.venues.length) { TDC.status(cardEls.status, 'Tables belong to a venue, and this ' + what() + ' is not played at one yet. Choose where it is played on the Venues card first.', ''); return false; }
			const changes = { tables: t.list };
			if (perIn) {
				const per = Number(perIn.value);
				if (perIn.value.trim() === '' || !Number.isInteger(per) || per < 0 || per > 20) { TDC.status(cardEls.status, 'Tables a match is a whole number from 0 to 20.', ''); return false; }
				changes.tables_per_match = per;
			}
			return commit(changes, cardEls.status).then((ok) => {
				if (!ok) return false;
				back();
				TDC.status(cardEls.status, 'Tables in use saved.', 'success');
				return false;   // the card stays, back on its tables
			});
		};
		return page;
	}
	// The tables, in their own card under the draw (drawTables; UV, 5 Dec: "add a section below the
	// bracket. Each table will be the table outline we use for hero animation.
	// Tables should be sized to fit in a row where possible and the table
	// outlines don't need to be big"; a strip of boxes above it until then): each
	// table the hero's outline, upright (UV, 5 Dec: "Rotate the tables so they are
	// vertical rather than horizontal"), small (TDCSportIcons.svg, tight), its
	// number on the bed and its two players under, a line each; a free one's
	// outline grey (UV, 5 Dec: "Where a table is free, show with grey outline
	// instead of green"); a tap as drawTables says; a match dragged onto one
	// put on it (setTable), as before; under them what is free and how many wait
	function tablesRow() {
		const list = tablesOf();
		if (!list.length) return null;
		const use = tableBusy(), held = tableUse(), box = node('div', 'mg-tables');
		const row = node('div', 'mg-tables-row');
		for (const n of list) {
			const mk = use.get(n), b = node('button', 'mg-table-box' + (mk ? (playingMatch(mk) ? ' is-playing' : ' is-ready') : ' is-free'));
			b.type = 'button';
			b.dataset.noDots = '';
			b.dataset.table = String(n);
			const felt = node('span', 'mg-table-felt');
			felt.innerHTML = TDCSportIcons.svg('cue_sports', { tight: true });
			felt.append(node('span', 'mg-table-no', String(n)));
			const on = node('span', 'mg-table-on');
			if (mk) for (const x of sidesOf(mk)) on.append(node('span', '', sideSaid(x)));
			else on.textContent = 'Free';
			b.append(felt, on);
			b.setAttribute('aria-label', 'Table ' + n + ': ' + (mk ? pairSaid(mk) + (playingMatch(mk) ? ', playing' : ', ready') : 'free') + (mayTables() ? '. Manage the tables' : mk ? '. Open the match' : ''));
			if (mk) b.addEventListener('click', () => { if (!mayTables()) matchCard(mk); });   // whoever may set them: the card's tap, the Tables card
			row.append(b);
		}
		const waiting = tableMatches().filter((mk) => holdsTable(mk) && tableSet()[mk] !== 'none' && (tableOf(mk) == null || held.get(tableOf(mk)) !== mk)).length;
		const free = list.filter((n) => !use.has(n));
		box.append(node('h3', 'mg-entity-head mg-tables-head', 'Tables'), row, node('p', 'hint mg-tables-line', 'Free now: ' + (free.length ? formatTables(free) : 'none') + ' · Waiting for a table: ' + waiting));
		return box;
	}
	// The result kept for a match, while the same two are in it
	function resultOf(mk, sd) {
		const r = results()[mk];
		return r && Array.isArray(r.sides) && sd[0].key && sd[1].key && r.sides[0] === sd[0].key && r.sides[1] === sd[1].key ? r : null;
	}
	// Who goes on from a match and who drops: a bye's player through unplayed
	// (and nobody beaten); a walkover's to the one awarded it, the other out
	// (Claude's: a no-show does not drop to the losers' side); a published
	// score's to the one ahead
	function outcome(mk) {
		const at = '=' + mk;
		if (MEMO.has(at)) return MEMO.get(at);
		const m = SRC.get(mk), [a, b] = sidesOf(mk), r = resultOf(mk, [a, b]), label = m ? m.label : mk, f = FIX.get(mk);
		// The winner the database names (a published result's, an award's, a
		// bye's player through), where there is a fixture
		const named = f && (f.key_advanced || (r && r.published && f.key_winner)) || null;
		let o;
		if (named) o = { done: true, winner: named === a.key ? a : named === b.key ? b : { key: named }, loser: a.key && b.key && !(r && r.award) ? (named === a.key ? b : a) : NONE };
		else if (a.none && b.none) o = { done: true, winner: NONE, loser: NONE };
		else if (a.none || b.none) o = { done: !!(a.key || b.key) && !f, winner: a.none ? b : a, loser: NONE };
		else if (r && r.award) o = { done: true, winner: r.award === 'home' ? a : b, loser: NONE };
		else if (r && r.published && r.home !== r.away && !f) o = { done: true, winner: r.home > r.away ? a : b, loser: r.home > r.away ? b : a };
		else o = { done: false, winner: { wait: 'Winner of ' + label }, loser: { wait: 'Loser of ' + label } };
		MEMO.set(at, o);
		return o;
	}
	// A side's name in a box: the display name, else the first name (UV, 4 Dec); a team's name
	const shortName = (e) => (isTeam(e) ? entryName(e) : e.display_name || String(e.full_name || '').trim().split(/\s+/)[0] || '?');
	const sideSaid = (x) => (x.key ? shortName(entryByKey(x.key) || {}) : x.wait || 'Bye');
	// One side in a drawn box: its picture at the name's height, the name, the
	// score (a draft yellow; published, the winner's green and the loser grey;
	// W/O to the one awarded it, 0 to the other); nobody yet: who will come, or Bye, in grey. A
	// first-round place (at) is one to drag a player from or to, until its match
	// is started.
	// mk: its match, so any place can be dragged (a player, or a place waiting
	// for one: it stands for whoever comes out of its match) and dropped on
	function sideView(x, at, r, o, side, mk) {
		const e = x.key ? entryByKey(x.key) : null;
		const row = node('span', 'mg-side' + (e ? '' : ' is-open'));
		if (at != null) row.dataset.place = String(at);
		if (mk) { row.dataset.mk = mk; row.dataset.slot = side === 'home' ? '0' : '1'; }
		if (mk && (e || x.wait)) row.dataset.drag = '';
		if (!e) { row.append(node('span', 'mg-side-name', x.wait || 'Bye')); return row; }
		row.dataset.key = x.key;
		const pic = node('span', 'mg-side-pic');
		pic.append(isTeam(e) ? teamFace(e) : face(e.avatar_path, e.display_name));
		row.append(pic, node('span', 'mg-side-name', shortName(e)));
		if (r && r.award) row.append(node('span', 'mg-side-score' + (r.award === side ? ' is-won' : ''), r.award === side ? 'W/O' : '0'));   // the other side 0 (UV, 4 Dec: "walk overs should be marked as 0 on player who \"lost\"")
		else if (r && r.started) {
			const won = r.published && r[side] > r[side === 'home' ? 'away' : 'home'];
			row.append(node('span', 'mg-side-score' + (!r.published ? ' is-draft' : won ? ' is-won' : ''), String(r[side])));
		}
		if (o.done && r && o.winner.key && o.winner.key !== x.key) row.classList.add('is-lost');
		return row;
	}
	// A drawn bye: its player and the empty place, which a player can be dragged into
	function byeBox(mk, at) {
		const b = node('div', 'mg-match is-bye has-sides'), sd = sidesOf(mk), o = outcome(mk);
		b.append(sideView(sd[0], at, null, o, 'home', mk), sideView(sd[1], at == null ? null : at + 1, null, o, 'away', mk));
		return b;
	}
	// An undrawn bye: Bye, under whose loser it is when that is known (a Plate's)
	function byeWords(from) {
		const b = node('div', 'mg-match is-bye');
		for (const fr of [].concat(from || [])) b.append(node('span', 'mg-match-from', fr));
		b.append(node('span', 'mg-match-main', 'Bye'));
		return b;
	}
	// The earliest round with matches ready to start (both in, not started): its name and their keys
	function readyRound() {
		const by = new Map();
		for (const [mk, m] of SRC) {
			if (!FIX.has(mk)) continue;   // a match the database has not made yet (a knockout to come from the tables)
			const sd = sidesOf(mk);
			if (!sd[0].key || !sd[1].key || resultOf(mk, sd)) continue;
			if (!by.has(m.rk)) by.set(m.rk, { name: m.round, keys: [] });
			by.get(m.rk).keys.push(mk);
		}
		return by.size ? by.values().next().value : null;
	}
	// The first round dealt again, each player sliding from where they were to
	// where they land (UV, 4 Dec: "should animate to show the randomizations"),
	// at once where motion is turned down. change(): the write, resolving to
	// whether it was kept (the page drawn again from the database by then)
	async function flip(change) {
		const rows = () => [...document.querySelectorAll('#mg-matches .mg-side[data-place][data-key], #mg-matches [data-flip][data-key]')];
		const before = new Map(rows().map((r) => [r.dataset.key, r.getBoundingClientRect()]));
		if (!(await change())) return false;
		if (lessMotion()) return true;
		for (const row of rows()) {
			const was = before.get(row.dataset.key);
			if (!was) continue;
			const now = row.getBoundingClientRect(), dx = was.left - now.left, dy = was.top - now.top;
			if (!dx && !dy) continue;
			row.animate([{ transform: 'translate(' + dx + 'px, ' + dy + 'px)' }, { transform: 'none' }], { duration: 600, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
		}
		return true;
	}
	// What the draw is, in a line ("6 confirmed: a draw of 8, 2 byes")
	function drawLine(c) {
		const o = formatOptions(), then = (n) => (n ? ', then the top ' + n + ' into a knockout.' : '.');
		if (isRoundRobin()) {
			const rounds = (c % 2 ? c : c - 1) * o.meetings, per = Math.floor(c / 2);
			return c + ' confirmed: ' + rounds + (rounds === 1 ? ' round of ' : ' rounds of ') + per + (per === 1 ? ' match' : ' matches') + (c % 2 ? ', one player resting each round' : '') + then(o.knockout_top && Math.min(o.knockout_top, c));
		}
		if (isGroups()) {
			const g = groupsOf(c, o);
			return c + ' confirmed: ' + g + ' groups of ' + (c % g ? Math.floor(c / g) + ' or ' + Math.ceil(c / g) : c / g) + (o.through ? ', ' + o.through + ' through from each' + then(Math.min(g * o.through, c)) : ', no knockout.');
		}
		const size = koSize(c, doubleDraw()), byes = size - c;
		return c + ' confirmed: a draw of ' + size + (byes ? ', ' + byes + (byes === 1 ? ' bye' : ' byes') : '') + '.';
	}
	// A button on a card that acts at once, its dots while the write runs; a
	// second press while it runs does nothing
	function actButton(cls, words, act) {
		const b = node('button', 'btn ' + cls, words);
		b.type = 'button';
		let busy = false;
		b.addEventListener('click', () => {
			if (busy) return;
			busy = true;
			TDC.busy(b, Promise.resolve().then(act)
				.catch((e) => TDC.error(AREA, 'the draw could not be changed.', e, cardEls.status))
				.finally(() => { busy = false; }), cardEls.status);
		});
		return b;
	}
	// A draw write the database rehearses first (p_apply false: what it would
	// do, nothing changed), asked in its words, then made (p_apply true), as the
	// live draw makes every such write. ask(data): the question, or '' to go on
	async function rehearsed(fn, args, ask, statusTo) {
		const { data, error } = await rpc(fn, Object.assign({}, args, { p_apply: false }));
		if (error) { TDC.showSupabaseError(AREA, error, statusTo); return false; }
		if (data && data.note) { TDC.status(statusTo, [data.note, data.not_scored].filter(Boolean).join(' '), ''); return false; }
		const q = ask ? ask(data || {}) : '';
		if (q && !confirm(q)) return false;
		return write(statusTo, () => call(fn, Object.assign({}, args, { p_apply: true })));
	}
	const shuffled = (list) => {
		const a = list.slice();
		for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
		return a;
	};
	// A table format dealt again: the confirmed in a random order as the seeds
	// (tdc_set_seeds), the draw made again from them (tdc_generate_draw); a
	// knockout's first round dealt again (tdc_shuffle_draw)
	const deal = () => (isTable()
		? call('tdc_set_seeds', { p_tournament_id: CID, p_order: shuffled(confirmedSides().map((e) => e.key)) })
			.then(() => call('tdc_generate_draw', { p_tournament_id: CID, p_confirmed_only: true, p_replace: true }))
		: call('tdc_shuffle_draw', { p_tournament_id: CID, p_apply: true }));
	// The card for running the draw, from the bracket's empty space (whoever
	// runs it), its buttons acting at once. Before a draw: Shuffle and fill
	// (tdc_generate_draw, then dealt at random), the card going so the draw
	// shows; Automatic then reads Ready to start (UV, 10 Dec, in place of 4
	// Dec's "set it under way?"). Once drawn, until the first round is
	// started: Shuffle the draw; Start the first round where the status lets
	// it (Ready to start or Running, UV, 10 Dec), else a line saying how;
	// Clear the draw (tdc_clear_draw), asked. Once a round is started the draw
	// is locked (UV, 10 Dec): Start the round with matches ready
	// (tdc_create_fixture_match each, the live Start round); Make the knockout
	// from the tables (tdc_make_knockout); Clear to start (tdc_reset_draw),
	// asked: the draw back as it was when play started. Held by hand at
	// anything but Running, a line says players score once it is Running.
	// Finished or Cancelled: no card (locked)
	function runCard() {
		if (locked()) return;
		if (LEAGUE) { leagueRunCard(); return; }
		if (event.format === 'americano') { americanoRunCard(); return; }
		const c = sidesConfirmed(), body = div(''), drawn = placesNow(), started = playStarted();
		const line = (t) => body.append(node('p', 'mg-run-line', t));
		const fill = async () => {
			const ok = await write(cardEls.status, async () => {
				await call('tdc_generate_draw', { p_tournament_id: CID, p_confirmed_only: true, p_replace: false });
				if (isKnockout()) await call('tdc_shuffle_draw', { p_tournament_id: CID, p_apply: true });
				else await deal();
			});
			if (ok) TDC.cardClose(cardDlg);
		};
		const said = STATUS_WORDS[statusNow()] || statusNow();
		if (!isKnockout() && !isTable()) line('The draw for ' + (TDCCompetitionDef.FORMAT[event.format] || event.format).toLowerCase() + ' is run on the old draw page for now.');
		else if (c < 2) line('The draw needs two confirmed players, and this has ' + c + '.');
		else if (isGroups() && c < 2 * groupsOf(c, formatOptions())) line(groupsOf(c, formatOptions()) + ' groups need at least ' + 2 * groupsOf(c, formatOptions()) + ' confirmed players, and this has ' + c + '.');
		else {
			line(drawLine(c));
			const row = node('div', 'mg-run-actions');
			if (!drawn) row.append(actButton('btn-primary', 'Shuffle and fill the draw', fill));
			else {
				const ready = readyRound();
				// The first round starts where the status lets it (UV, 10 Dec)
				const mayStart = started || statusNow() === 'ready' || statusNow() === 'in_progress';
				if (!started) row.append(actButton('btn-secondary', 'Shuffle the draw', () => flip(() => write(cardEls.status, deal))));
				if (ready && mayStart) {
					row.append(actButton('btn-primary', 'Start ' + ready.name + ' (' + ready.keys.length + (ready.keys.length === 1 ? ' match)' : ' matches)'), async () => {
						const ok = await write(cardEls.status, async () => {
							for (const mk of ready.keys) await call('tdc_create_fixture_match', { p_fixture_id: FIX.get(mk).fixture_id });
						});
						if (ok) TDC.cardClose(cardDlg);
					}));
				} else if (ready) line('The status is ' + said + ', set by hand, so the first round waits. Set it to ' + STATUS_WORDS.ready + ' or Automatic, on its badge, to start it.');
				if (started && statusNow() !== 'in_progress') line('The status is ' + said + ', set by hand: players, referees and scorers score, and are told their matches, once it is ' + STATUS_WORDS.in_progress + ' (Automatic, or set by hand, on its badge).');
				// Make the knockout from the tables (the live Make the knockout): it
				// asks with who goes through, in order, and how many table matches
				// are still to settle; again while no knockout match is started
				const o = formatOptions();
				if (isTable() && (isGroups() || o.knockout_top)) {
					const koStarted = [...FIX.keys()].some((mk) => !mk.startsWith(tablePrefix()) && resultOf(mk, sidesOf(mk)));
					const made = [...FIX.keys()].some((mk) => !mk.startsWith(tablePrefix()));
					if (!koStarted) {
						row.append(actButton('btn-secondary', made ? 'Make the knockout again' : 'Make the knockout', async () => {
							const through = qualifiers(), left = unsettled();
							if (through.length < 2) { TDC.status(cardEls.status, 'The knockout needs two players through.', ''); return; }
							if (!confirm('Make the knockout?\n\n' + through.map((x) => x.said + ' ' + shortName(entryByKey(x.key) || {})).join(', ') +
								(left ? '\n\n' + left + (left === 1 ? ' table match is' : ' table matches are') + ' still to settle.' : ''))) return;
							if (await write(cardEls.status, () => call('tdc_make_knockout', { p_tournament_id: CID, p_qualifiers: through.map((x) => x.key) }))) TDC.cardClose(cardDlg);
						}));
					}
				}
				if (!started) {
					row.append(actButton('btn-danger', 'Clear the draw', async () => {
						if (!confirm('Clear the draw?\n\nThe whole draw goes, shuffle and all, until Shuffle and fill makes a new one.')) return;
						if (await write(cardEls.status, () => call('tdc_clear_draw', { p_tournament_id: CID, p_detach_matches: false }))) TDC.cardClose(cardDlg);
					}));
				} else {
					// Clear to start (UV, 10 Dec: "only reset to start with draw as it was")
					row.append(actButton('btn-danger', 'Clear to start', async () => {
						const n = [...FIX.values()].filter((f) => f && f.match_id).length;
						if (!confirm('Clear the draw to its start?\n\nThe draw goes back as it was when the first round was started. ' +
							(n ? (n === 1 ? 'The match on it comes' : 'The ' + n + ' matches on it come') + ' off it: one with frames played is kept, off the draw, and one nothing was played in is deleted. ' : '') +
							'Every walkover goes, nobody has moved on, and nothing is started.\n\nThis cannot be undone from this page.')) return;
						if (await write(cardEls.status, () => call('tdc_reset_draw', { p_tournament_id: CID }))) TDC.cardClose(cardDlg);
					}));
				}
			}
			body.append(row);
		}
		const off = looseBox();
		if (off) body.append(off);
		openCard('Run the draw', body, null);
	}
	// An Americano's (UV, 17 Dec: steps 1 to 3): no draw, a round at a time.
	// Make the next once every match of the last is settled (the database
	// refuses before, tdc_next_americano_round); take the last back while
	// nothing in it is played (tdc_clear_americano_round). Who sits out and the
	// pairs are the database's.
	function americanoRunCard() {
		const c = sidesConfirmed(), body = div(''), rounds = (AMERICANO || {}).rounds || [];
		const last = rounds.length ? rounds[rounds.length - 1] : null;
		const line = (t) => body.append(node('p', 'mg-run-line', t));
		const run = (fn) => async () => { if (await write(cardEls.status, () => call(fn, { p_competition_id: CID }))) TDC.cardClose(cardDlg); };
		if (!AMERICANO) line('TDC (Error): the rounds were not read, so none can be made here. Reload the page.');
		else if (event.team_size !== 1) line('Everybody enters an Americano alone: set Players to 1 vs 1 first.');
		else if (c < 4) line('An Americano needs four confirmed players, and this has ' + c + '.');
		else {
			const courts = Math.floor(c / 4), out = c % 4;
			line(c + ' confirmed players: ' + courts + (courts === 1 ? ' match' : ' matches') + ' a round' +
				(out ? ', ' + out + ' sitting out in turn.' : '.'));
			const playing = last && last.matches.some((m) => !m.published && m.status !== 'abandoned');
			if (playing) line('Round ' + last.round + ' is being played. The next is made once every match in it has its score.');
			const row = node('div', 'mg-run-actions');
			if (!playing) row.append(actButton('btn-primary', 'Make round ' + ((last ? last.round : 0) + 1), run('tdc_next_americano_round')));
			if (last) row.append(actButton('btn-secondary', 'Take back round ' + last.round, () =>
				confirm('Take back round ' + last.round + '?\n\nIts matches are deleted. A round with a score in it stays.') && run('tdc_clear_americano_round')()));
			body.append(row);
		}
		openCard('Run the draw', body, null);
	}
	// Matches off the draw (the old draw page's, tdc_tournament_loose_matches):
	// those a cleared or changed draw kept, played or not. Each says who played
	// and its score; Put back onto a place it fits (no match there, nothing
	// awarded, each side empty or already its player; its own round first),
	// as the old page offers (tdc_put_back_tournament_match); Delete where
	// nothing was played in it (tdc_delete_loose_tournament_match). Claude's:
	// on Run the draw, as the sandbox has no place for them
	function looseBox() {
		if (!LOOSE.length) return null;
		const box = node('div', 'mg-add-box mg-loose');
		box.append(node('p', 'mg-add-head', 'Off the draw'));
		for (const m of LOOSE) {
			const homes = !m.home_entrant_id || !m.away_entrant_id ? [] : [...FIX.entries()]
				.filter(([, x]) => !x.match_id && !x.advanced_entrant_id && (!x.home_entrant_id || x.home_entrant_id === m.home_entrant_id) && (!x.away_entrant_id || x.away_entrant_id === m.away_entrant_id))
				.sort(([, a], [, b]) => { const own = (x) => (x.bracket === m.loose_bracket && x.round === m.loose_round ? 0 : 1); return own(a) - own(b) || a.round - b.round || a.position - b.position; });
			const row = personRow('mg-official', face(m.home_avatar, m.home_name), (m.home_name || '—') + ' vs ' + (m.away_name || '—'), TDCParts.scoreSaid(m.home_score ?? 0, m.away_score ?? 0) + (m.frames ? '' : ' · nothing played'));
			const tools = node('div', 'mg-card-row');
			if (homes.length) {
				const pick = node('select');
				pick.setAttribute('aria-label', 'The place to put it back on');
				pick.append(...homes.map(([mk]) => new Option(SRC.get(mk) ? SRC.get(mk).title : mk, FIX.get(mk).fixture_id)));
				tools.append(pick, actButton('btn-primary btn-sm', 'Put back', () =>
					write(cardEls.status, () => call('tdc_put_back_tournament_match', { p_match_id: m.match_id, p_fixture_id: pick.value })).then((ok) => { if (ok) TDC.cardClose(cardDlg); })));
			} else tools.append(node('span', 'muted', !m.home_entrant_id || !m.away_entrant_id ? 'A player is no longer entered.' : 'No place on the draw fits it.'));
			if (!m.frames && !m.overridden) tools.append(actButton('btn-danger btn-sm', 'Delete', () => {
				if (!confirm('Delete ' + (m.home_name || '—') + ' vs ' + (m.away_name || '—') + '? Nothing was played in it.')) return false;
				return write(cardEls.status, () => call('tdc_delete_loose_tournament_match', { p_match_id: m.match_id })).then((ok) => { if (ok) TDC.cardClose(cardDlg); });
			}));
			box.append(row, tools);
		}
		return box;
	}
	// A tap on the bracket's card that is on no part of it (a match, a heading)
	document.getElementById('mg-matches').addEventListener('click', (e) => {
		if (e.target.closest('button, .mg-match, a, input, select, .mg-matches-view, .mg-matches-bar')) return;
		runCard();
	});

	// A match's card (UV, 4 Dec), as the live ⋯ card: who plays; not started,
	// Start match and a walkover to either; started, each score a stepper kept
	// as a draft at every change, the lag (who broke first; gone once
	// published, as the live card's), then Publish (only with a winner), a
	// walkover while nothing is scored, and Clear result (Claude's: the match
	// back to not started; the live one also steps back the matches before
	// it). Send back and Use the frames are the live card's for a card players
	// keep and for frames; the sandbox has neither. At the foot, the match's win
	// condition, a screen of its own with its Save, as the Entries card's entry
	// settings. Its own rule outlines its box green.
	// A level score may be published in a round robin where its rule can end
	// level (Claude's, the create page having no Draws allowed: fixed frames,
	// timed or free play; never 0-0), as the live draw publishes a level score
	// in a group match where the rules allow draws
	const LEVEL = { fixed_frames: true, timed: true, free_play: true };
	// A level score is published only where Draws allowed is on (UV, 1 Jan 2027), in a table's round and a win condition that can end level
	const levelOk = (m) => !!event.draws_allowed && isTable() && m.rk.startsWith(tablePrefix()) && /^[rg]\d/.test(m.rk) && !!LEVEL[matchRule(m.rk, m.i).win_type];
	// The match card (UV, 9 Dec): one card for everybody, its parts in order.
	// "Let the scores and lag sit in a "card" (just a simple outline)"; "every
	// card (Directors and players) will be: Scores Card: Match History bars for
	// both players, Lag Toggle, Player Score rows (Players cannot edit,
	// Directors can)"; "Let Player name, score bar and score input sit in a
	// single row for each player. Show player pic before name"; "remove the
	// match summary from completed matches"; "Add the yellow outline on the
	// scores input where a player broke in the frame", on both the history bars
	// and the score squares (UV on the panel: "we know when a player broke and
	// won based on order of frames and the lag"). Under the scores card, joined
	// to it, the walkovers as connector cards (the one given on; tapped again,
	// undone); then Open the match page; then the card's buttons as connector
	// cards, always there, greyed while they cannot act ("let the other buttons
	// like publish be always visible as connector card settings buttons and
	// just change greyed out or not to show if it can be clicked"). Whoever
	// does not run it sees the scores card locked (openCard) and none of the
	// buttons that act.
	// The frames of a made match in the order played, for its history bars.
	// Frames are read by anybody signed in; signed out, no bars
	async function framesOf(matchId) {
		const { data, error } = await supabaseClient.from('tbl_frames').select('frame_no, winner_side, break_side, home_points, away_points').eq('match_id', matchId).order('frame_no');
		if (error) throw error;
		return (data || []).filter((x) => x.winner_side === 'home' || x.winner_side === 'away');
	}
	// How many frames the history bars hold: the most the match can have while
	// it is still on (race to n: 2n − 1; best of n and fixed n: n), the frames
	// played once it is won or where nothing bounds it (free play, timed with
	// no number) (UV, 9 Dec: "when we know how many frames are max, we should
	// show empty boxes")
	function frameSlots(rule, frames) {
		const b = TDCSquares.bounds(rule, [0, 0]), n = Number(rule.target) || 0;
		if (b.open || rule.win_type === 'sets') return frames.length;   // sets: a frame is a game, as many as the sets take
		const most = rule.win_type === 'fixed_frames' || rule.win_type === 'best_of' ? n : 2 * n - 1;
		const home = frames.filter((fr) => fr.winner_side === 'home').length, away = frames.length - home;
		const done = rule.win_type === 'fixed_frames' ? frames.length >= n : home >= b.win || away >= b.win;
		return done ? frames.length : Math.max(most, frames.length);
	}
	// Who broke each frame: as the frame keeps it, else as the break rule has it
	// from the lag and the frames before (match.js, breakSideAt); null where
	// nothing says (a lag on each frame, a schedule, no lag). Then, to slots,
	// who will break the frames still to come, where the rule says (UV, 9 Dec:
	// "where we know who will break, we should show the yellow outline"):
	// alternate, every one; the winner or the loser breaking, the next only
	function breakersOf(frames, lag, slots) {
		const rule = event.break_determination, other = (s) => (s === 'home' ? 'away' : 'home'), out = [];
		const ruled = rule !== 'lag_each_frame' && rule !== 'by_schedule', lagSide = lag === 'home' || lag === 'away' ? lag : null;
		frames.forEach((fr, i) => {
			let b = fr.break_side === 'home' || fr.break_side === 'away' ? fr.break_side : null;
			if (!b && ruled) {
				const prev = frames[i - 1], before = out[i - 1];
				if (i === 0) b = lagSide;
				else if (rule === 'winner_breaks') b = prev.winner_side;
				else if (rule === 'loser_breaks') b = other(prev.winner_side);
				else b = before ? other(before) : null;   // alternate
			}
			out.push(b);
		});
		const last = frames[frames.length - 1];
		for (let i = frames.length; i < (slots || 0); i++) {
			let b = null;
			if (ruled) {
				if (i === 0) b = lagSide;
				else if (rule === 'winner_breaks') b = i === frames.length ? last.winner_side : null;
				else if (rule === 'loser_breaks') b = i === frames.length ? other(last.winner_side) : null;
				else b = out[i - 1] ? other(out[i - 1]) : null;   // alternate
			}
			out.push(b);
		}
		return out;
	}
	// The history bars: a row a player, a square a frame in the order played,
	// won green, lost grey, then the frames still to come empty (slots); a
	// yellow line round each frame they broke, or will break
	// The history last drawn, a match: the card redrawn after a write shows it at
	// once, as it was, while the frames are read again; the outlines then fade
	// to the new breaks (UV, 9 Dec: "When I set the lag, the match history is
	// disappearing before re-appearing ... The outlines are supposed to fade in and out")
	const SHOWN_BARS = new Map();
	function historyBars(frames, who, names, slots) {
		// A snooker frame's totals under its squares (UV, 18 Dec), where any were typed
		const totals = frames.some((fr) => fr.home_points != null);
		const box = node('div', 'mg-mc-history' + (totals ? ' has-pts' : ''));
		const empty = Array(Math.max(0, slots - frames.length)).fill('free');
		['home', 'away'].forEach((side, k) => {
			const won = frames.filter((fr) => fr.winner_side === side).length;
			const pts = totals ? frames.map((fr) => (fr.home_points != null ? fr[side + '_points'] : null)) : [];
			const bar = TDCSquares.meter({ squares: frames.map((fr) => (fr.winner_side === side ? 'in' : 'off')).concat(empty), marks: who.map((b) => b === side),
				said: names[k] + ': ' + won + ' of ' + frames.length + (frames.length === 1 ? ' frame' : ' frames') + (empty.length ? ', ' + slots + ' at most' : '')
					+ (totals ? '; points ' + pts.map((p) => (p == null ? 'none' : p)).join(', ') : '') });
			bar.classList.add('is-start', 'is-fit');
			bar.style.setProperty('--n', String(Math.max(1, slots)));   // the squares to fit on its one line
			if (totals) {
				// A number under each square, the winner's green, as wide as the square
				const line = node('span', 'mg-mc-hpts');
				line.setAttribute('aria-hidden', 'true');
				line.append(...pts.map((p, i) => node('span', 'mg-mc-hpt' + (frames[i].winner_side === side ? ' is-won' : ''), p == null ? '' : String(p))),
					...empty.map(() => node('span', 'mg-mc-hpt')));
				bar.append(line);
			}
			// The name beside the row, not under it (UV, 9 Dec)
			const line = node('div', 'mg-mc-hrow');
			const name = node('span', 'mg-mc-hname', names[k]);
			name.setAttribute('aria-hidden', 'true');   // the meter says it
			line.append(name, bar);
			box.append(line);
		});
		return box;
	}
	// The scores card: the history bars once the frames are read, the lag, then
	// a row a player (picture, name, squares, number box). waiting: the match
	// not started, its rows shown at 0, their input disabled
	// frameBack: given for whoever runs it, the way back to the match's card from
	// a frame's; a tap on a frame's square then opens that frame's card (framePage)
	function scoresCard({ m, sd, r, names, lag, waiting, onChange, frameBack }) {
		const card = node('div', 'mg-mc-card' + (waiting ? ' is-waiting' : ''));
		let marks = [[], []];
		const faceOf = (x) => {
			const e = x.key ? entryByKey(x.key) : null;
			if (!e) return null;
			const span = node('span', 'mg-sq-face');
			span.append(isTeam(e) ? teamFace(e) : face(e.avatar_path, e.display_name));
			return span;
		};
		const rule = scoreRule(matchRule(m.rk, m.i));
		const squares = TDCSquares.scores({
			rule,
			sides: sd.map((x, k) => ({ name: names[k], value: r ? r[k ? 'away' : 'home'] : 0, face: faceOf(x) })),
			published: !!(r && r.published), award: r && r.award ? (r.award === 'home' ? 0 : 1) : null,
			marks: () => marks, ids: ['mg-mc-home', 'mg-mc-away'], say: (words) => TDC.status(cardEls.status, words || '', ''),
			onChange
		});
		// Not started: the scores shown as they are, not faded, their boxes and
		// arrows disabled; the card's line says why (UV, 9 Dec: "do not grey-out,
		// just disable input"). The lag between them stays open
		if (waiting) squares.el.querySelectorAll('.mg-sq-side :is(input, button)').forEach((x) => { x.disabled = true; });
		// The lag between the two columns, level with the number boxes (UV, 9 Dec)
		if (lag) squares.el.insertBefore(lag, squares.el.lastElementChild);
		card.append(squares.el);
		if (r && r.match_id && SIGNED_IN) {
			// A score's k-th square is the k-th frame that side won: yellow where they broke it
			const marksOf = (frames, who) => ['home', 'away'].map((side) => frames.map((fr, i) => [fr, i]).filter(([fr]) => fr.winner_side === side).map(([, i]) => who[i] === side));
			// Its own card over the scores card (UV, 9 Dec: "Let match history sit in it's own card above the score input section")
			const histCard = (h) => {
				const el = node('div', 'mg-mc-card mg-mc-hcard');
				el.append(historyBars(h.frames, h.who, names, h.slots));
				if (frameBack) openFrames(el, h.frames, { matchId: r.match_id, names, face: (side) => faceOf(sd[side === 'home' ? 0 : 1]) || node('span', 'mg-sq-face'), back: frameBack });
				return el;
			};
			let hist = null, last = SHOWN_BARS.get(r.match_id);
			if (last) {
				// Drawn as it was, handed over with the card itself (the fragment below), so the card's height is measured with it in
				hist = histCard(last);
				marks = marksOf(last.frames, last.who);
				squares.set({});
			}
			framesOf(r.match_id).then((frames) => {
				if (!card.isConnected) return;
				// Shown wherever there is a square to show, a typed score too, never greyed (UV, 9 Dec)
				const slots = frameSlots(rule, frames);
				const now = !slots ? null : { frames, slots, who: breakersOf(frames, r.lag, slots) };
				if (now) SHOWN_BARS.set(r.match_id, now); else SHOWN_BARS.delete(r.match_id);
				const same = now && last && hist && hist.isConnected && slots === last.slots && frames.length === last.frames.length
					&& frames.every((fr, i) => fr.winner_side === last.frames[i].winner_side
						&& fr.home_points === last.frames[i].home_points && fr.away_points === last.frames[i].away_points);
				if (same) {
					// The same squares: only the outlines change, on the boxes already shown, so they fade
					marks = marksOf(frames, now.who);
					requestAnimationFrame(() => {
						hist.querySelectorAll('.mg-sq-meter').forEach((bar, k) => {
							const side = k ? 'away' : 'home';
							[...bar.querySelectorAll('.mg-sq-box')].forEach((b, i) => b.classList.toggle('is-broke', now.who[i] === side));
						});
						squares.set({});
					});
					return;
				}
				marks = now ? marksOf(frames, now.who) : [[], []];
				const old = hist && hist.isConnected ? hist : null;
				hist = now ? histCard(now) : null;
				TDC.cardResize(cardDlg, () => {
					if (old && hist) old.replaceWith(hist); else if (old) old.remove(); else if (hist) card.before(hist);
					squares.set({});
				});
			}).catch((e) => TDC.error(AREA, 'the match’s frames could not be read.', e, cardEls.status));
			if (hist) { const both = document.createDocumentFragment(); both.append(hist, card); return { el: both, squares }; }
		}
		return { el: card, squares };
	}
	// A frame's card for whoever runs it (UV, 9 Dec: "for directors, clicking on
	// a frame in match history (on competition page should allow you to set the
	// properties of the frame (just like the pop-up in the match page)"): each
	// played frame's square in the history a button, a tap reading the frame and
	// turning the match's card to it (framePage), the dots on the square meanwhile
	function openFrames(el, frames, ctx) {
		el.querySelectorAll('.mg-sq-meter').forEach((bar) => {
			bar.setAttribute('role', 'group');   // its squares are buttons now, not one picture
			bar.querySelectorAll('.mg-sq-box').forEach((b, i) => {
				if (i >= frames.length) return;
				b.dataset.no = String(frames[i].frame_no);
				b.setAttribute('role', 'button');
				b.tabIndex = 0;
				b.setAttribute('aria-label', 'Frame ' + frames[i].frame_no);
			});
		});
		const open = (b) => {
			const no = Number(b.dataset.no);
			TDC.busy(b, frameRead(ctx.matchId, no)
				.then((x) => turnCard('Frame ' + no, framePage({ ...ctx, no }, x), 1))
				.catch((e) => TDC.error(AREA, 'frame ' + no + ' could not be read.', e, cardEls.status)), cardEls.status);
		};
		el.addEventListener('click', (e) => { const b = e.target.closest('.mg-sq-box[data-no]'); if (b) open(b); });
		el.addEventListener('keydown', (e) => {
			const b = e.target.closest('.mg-sq-box[data-no]');
			if (b && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(b); }
		});
	}
	// The match's rules and the frame as it stands
	async function frameRead(matchId, no) {
		const [m, fr] = await Promise.all([
			supabaseClient.from('tbl_matches').select('rules').eq('id', matchId).single(),
			supabaseClient.from('tbl_frames').select('*').eq('match_id', matchId).eq('frame_no', no).single()
		]);
		if (m.error) throw m.error;
		if (fr.error) throw fr.error;
		return { rules: m.data.rules || {}, row: fr.data };
	}
	// The frame's card: the match page's own (parts/frame-card.js), every tap
	// kept as the match page keeps a corrected frame (tdc_record_frame, the
	// server working out who broke the frames after it), then the frame read
	// again and the card drawn from it. Whoever runs the competition may
	// correct a settled or published card (the frames' lock lets them through),
	// so it is never locked here. A tap that would cost the frame its special
	// win is asked first, as on the match page (TDCFrameCard.lostBy). Two taps
	// in one (a golden break puts the break down as In) are one write. Back:
	// the match's card
	function framePage({ matchId, no, names, face, back }, read) {
		let { rules, row } = read, ask = null, next = null;
		const page = node('div', 'mg-mc-frame');
		page.tdcBack = back;
		const say = (words) => TDC.status(cardEls.status, words || '', '');
		const draw = () => page.replaceChildren(TDCFrameCard.body({
			f: { ...row, no }, rules, names: { home: names[0], away: names[1] }, face, canEdit: true, edit, ask,
			onLeave: () => { ask = null; draw(); }, say
		}));
		// A tap, as the match page's setCell takes it
		function apply(f, field, value) {
			if (field === 'break_side') {
				if (value === 'auto') f.break_side_manual = false;
				else { f.break_side = value; f.break_side_manual = true; }
			} else if (field === 'break_outcome') f.break_outcome = value === 'none' ? null : value;
			else if (field === 'points') { f.home_points = value ? value.home : null; f.away_points = value ? value.away : null; }   // a snooker frame's totals
			else if (field === 'result') {
				// A padel game's points are its winner's: another result leaves none
				if (value === 'abandoned' || value !== f.winner_side + ':' + (f.result_event || 'win')) f.points = null;
				// A snooker frame's totals: the winner has more, so another winner leaves none
				if (value === 'abandoned' || value.split(':')[0] !== f.winner_side) { f.home_points = null; f.away_points = null; }
				if (value === 'abandoned') { f.status = 'abandoned'; f.winner_side = null; f.result_event = null; }
				else { const [side, ev] = value.split(':'); f.status = 'complete'; f.winner_side = side; f.result_event = ev; }
			}
		}
		function edit(field, value, confirmed) {
			say('');
			const base = next || row;
			if (!confirmed) {
				const lost = TDCFrameCard.lostBy(base, field, value, rules);
				if (lost) { ask = { field, value, lost }; draw(); return; }
			}
			if (!next) {
				next = { ...row };
				const at = document.activeElement;
				queueMicrotask(() => save(at));
			}
			const lost = confirmed ? TDCFrameCard.lostBy(next, field, value, rules) : null;
			apply(next, field, value);
			if (lost) next.result_event = 'win';   // the question answered: a plain win
		}
		// What tdc_record_frame keeps, the rest of the frame sent back as it was
		// (its times, referee and clicks); who broke only where it was set by hand
		function payload(f) {
			const p = { break_outcome: f.break_outcome ?? null, winner_side: f.winner_side ?? null, result_event: f.result_event ?? null, status: f.status,
				paused_seconds: row.paused_seconds || 0 };
			for (const k of ['rack_started_at', 'started_at', 'ended_at', 'referee_player_id', 'clicker_log']) if (row[k] != null) p[k] = row[k];
			if (f.break_side_manual && f.break_side) p.break_side = f.break_side;
			if (row.break_player_id && f.break_side_manual === row.break_side_manual && f.break_side === row.break_side) p.break_player_id = row.break_player_id;
			if (f.status === 'abandoned' && row.abandon_reason) p.abandon_reason = row.abandon_reason;
			if (f.result_event === 'default') p.break_outcome = null;   // awarded, never broken
			// A padel game's points and a snooker frame's totals, sent with
			// every write of the frame, as a write without them leaves none
			if (f.points) p.points = f.points;
			if (f.home_points != null && f.away_points != null) { p.home_points = f.home_points; p.away_points = f.away_points; }
			return p;
		}
		function save(at) {
			const f = next;
			next = null;
			ask = null;
			const work = write(cardEls.status, () => call('tdc_record_frame', { p_match_id: matchId, p_frame_no: no, p_frame: payload(f), p_card_version: null }), { result: true })
				.then(() => frameRead(matchId, no))
				.then((x) => { ({ rules, row } = x); if (page.isConnected) draw(); })
				.catch((e) => TDC.error(AREA, 'frame ' + no + ' could not be read again.', e, cardEls.status));
			TDC.busy(at && page.contains(at) ? at : page, work, cardEls.status);
		}
		draw();
		return page;
	}
	// The lag in the scores card: the site's three-stop switch (lagPart), open
	// to whoever runs it while the match is made, unpublished and not a walkover
	function lagIn(r, sd, names, act, open) {
		const lag = lagPart(r || {}, sd, names, act, cardEls.status);
		if (!open) lag.querySelector('select').disabled = true;
		return lag;
	}
	// The walkovers under the scores card, a line from it to each
	function hangRow(cards) {
		const box = node('div', 'mg-mc-hang');
		box.innerHTML = TDCRuleTree.fan(cards);
		const row = node('div', 'mg-break-row');
		row.style.gridTemplateColumns = 'repeat(' + cards.length + ', 1fr)';
		row.append(...cards);
		box.append(row);
		return box;
	}
	// A card's button as a connector card: always there, greyed while it
	// cannot act. tone: go (the one to press, green) or danger (red)
	function actCard(key, words, act, tone) {
		const b = node('button', 'mg-break mg-mc-act' + (tone ? ' is-' + tone : ''), words);
		b.type = 'button';
		b.dataset.key = key;
		let busy = false;
		b.addEventListener('click', () => {
			if (busy || b.disabled) return;
			busy = true;
			TDC.busy(b, Promise.resolve().then(act)
				.catch((e) => TDC.error(AREA, 'the draw could not be changed.', e, cardEls.status))
				.finally(() => { busy = false; }), cardEls.status);
		});
		return b;
	}
	// Each card open or greyed (can: key → true while it can act); a walkover on with its line
	function paintActs(box, can, on) {
		box.querySelectorAll('button.mg-mc-act').forEach((b) => {
			b.disabled = !can(b.dataset.key);
			const lit = !!(on && on(b.dataset.key));
			b.classList.toggle('is-on', lit);
			if (b.dataset.key.startsWith('wo:')) b.setAttribute('aria-pressed', lit ? 'true' : 'false');
		});
		box.querySelectorAll('.mg-mc-hang path').forEach((p) => p.classList.toggle('is-on', !!(on && on(p.dataset.key))));
	}
	// Open the match page, in its match's state's colour (UV, 8 Dec)
	function openMatchButton(id, settled, live, words, href) {
		const go = node('button', 'btn btn-secondary mg-mc-open' + (settled ? ' is-done' : live ? ' is-live' : ''), words);
		go.type = 'button';
		go.dataset.noDots = '';
		go.addEventListener('click', () => { location.href = href + encodeURIComponent(id); });
		return go;
	}
	function matchCard(mk) {
		const m = SRC.get(mk);
		if (!m) return;
		ensureCard();   // the page is built before the card opens, and a started match's lag reads the card's line (8 Dec: the first card opened after a load threw, and nothing opened)
		openCard(m.title, matchPage(mk), null);
	}
	// The lag on a match's card (who broke first): the site's three-stop
	// switch between the two names, the cue ball in the lag's yellow (UV, 8 Dec:
	// "The lag should be a toggle like we had before but in the site style").
	// Written to the match's own settings (tdc_update_match_settings, its rules
	// sent back as they are); it can be changed to the other player, not
	// cleared, as live. A tournament's match and a league's (matchPage,
	// leagueMatchPage); act is the card's own write
	function lagPart(r, sd, names, act, statusTo) {
		// No names of its own: it sits between the players' names (UV, 9 Dec: "Remove the names from either side of the lag toggle and move the lag toggle down to between the player names")
		const lag = div('<div class="mg-mc-label mg-mc-lag-label">Lag</div><div class="mg-mc-lag">' +
			'<select id="mg-mc-lag" data-control="tri" data-icon="cue" data-tone="warning" aria-label="Who won the lag"></select></div>');
		lag.className = 'mg-mc-lag-box';
		const sel = lag.querySelector('select'), has = () => (r.lag === 'home' || r.lag === 'away' ? r.lag : '');
		sel.append(new Option(names[0] + ' won the lag', 'home'), new Option('Nobody', ''), new Option(names[1] + ' won the lag', 'away'));
		sel.value = has();
		// Heard on the part, not the select, so the switch's own listeners run first (tdc-controls.js)
		lag.addEventListener('change', (e) => {
			if (e.target !== sel) return;
			const side = sel.value;
			if (side === has()) return;
			// Back to the middle: nobody won the lag (UV, 9 Dec: "Lag should be able to be set back to none")
			if (!side) { act(() => call('tdc_clear_match_lag', { p_match_id: r.match_id })).then((ok) => { if (!ok) sel.value = has(); }); return; }
			act(async () => {
				const { data, error } = await supabaseClient.from('tbl_matches').select('rules').eq('id', r.match_id).single();
				if (error) throw error;
				await call('tdc_update_match_settings', { p_match_id: r.match_id, p_rules: data.rules, p_first_break_side: side });
			}).then((ok) => { if (!ok) sel.value = has(); });   // refused: back to what the match has
		});
		return lag;
	}
	// Where a score was last changed, for its dots (UV, 9 Dec: "For score input
	// specifically, let the dots show in the bar block that I just clicked on or
	// dragged to"; "When I change numeric input, the dots should show there, not
	// on the bar above"): the pointer's last place, and the box typed into if the
	// last change was typed. Heard first (capture), so a row of squares, which
	// saves from its own handler, finds it already set.
	const scoreTouch = { x: 0, y: 0, typed: null };
	document.addEventListener('pointerdown', (e) => { scoreTouch.x = e.clientX; scoreTouch.y = e.clientY; scoreTouch.typed = null; }, true);
	document.addEventListener('pointermove', (e) => { if (e.buttons) { scoreTouch.x = e.clientX; scoreTouch.y = e.clientY; } }, true);
	document.addEventListener('input', (e) => { scoreTouch.typed = e.target; }, true);
	// In one side's picker (.mg-sq-pick): the box typed into, else the square
	// (or the number box) under the pointer, else the row
	function scoreSpot(pick) {
		if (!pick) return null;
		if (scoreTouch.typed && pick.contains(scoreTouch.typed)) return scoreTouch.typed;
		const at = document.elementFromPoint(scoreTouch.x, scoreTouch.y);
		if (at && pick.contains(at)) {
			const num = at.closest('.mg-sq-num');
			if (num) return num.querySelector('input') || num;
			const box = at.closest('.mg-sq-box');
			if (box) return box;
		}
		return pick.querySelector('.mg-sq-row') || pick;
	}
	// One set of dots for a card's score, moved to wherever it was last changed
	// (a drag takes them square to square) and gone when the save is back
	function scoreDots(statusEl) {
		let el = null, on = null, end = null;
		return (target, p) => {
			if (!target || (target === el && p === on)) return;
			if (end) end();
			let done;
			const own = new Promise((res) => { done = res; });
			el = target; on = p; end = done;
			const stop = () => { done(); if (end === done) { el = null; on = null; end = null; } };
			p.then(stop, stop);
			TDC.busy(target, own, statusEl);
		};
	}

	function matchPage(mk) {
		if (LEAGUE) return leagueMatchPage(mk);   // a league fixture's: the same card, the league's own writes
		const m = SRC.get(mk), f = FIX.get(mk), sd = sidesOf(mk), page = div('');
		let r = resultOf(mk, sd);
		page.className = 'mg-mc';
		page.dataset.liveMk = mk;   // a match's card, drawn again by a live read (liveMatchCard)
		const names = sd.map(sideSaid), both = !!(sd[0].key && sd[1].key);
		const line = (t, cls) => page.append(node('p', 'mg-mc-line' + (cls ? ' ' + cls : ''), t));
		// The card drawn again from what was read back, in place
		const again = () => { if (SRC.get(mk)) TDCCard.swap(matchPage(mk)); else TDC.cardClose(cardDlg); };
		const act = (run, opts) => write(cardEls.status, run, opts).then((ok) => { if (ok) again(); return ok; });
		const RESULT = { result: true };   // a write that changes who won: the draw moved on after it (followResult)
		const mine = !locked();
		const settled = settledResult(r);
		const started = !!(r && r.started), award = r && r.award ? r.award : null;
		const openGo = () => { if (r && r.match_id) page.append(openMatchButton(r.match_id, settled, started, everyFrame() ? 'Open the scorecard' : 'Open the match page', everyFrame() ? '/match/?m=' : '/match/?id=')); };
		// A team match's lag is each session's, on its scorecard
		const lagOf = (open) => (everyFrame() ? null : lagIn(r, sd, names, act, open));
		if (!f) {
			if (!both) line('Waiting for ' + names.filter((n, k) => !sd[k].key).join(' and ') + '.', 'is-muted');
			else page.append(scoresCard({ m, sd, r, names, lag: lagOf(false), waiting: !started && !award }).el);
			openGo();
			return page;
		}
		if (!both) line(sd[0].key || sd[1].key ? names[sd[0].key ? 0 : 1] + ' waits for ' + names[sd[0].key ? 1 : 0] + '.' : 'Waiting for ' + names[0] + ' and ' + names[1] + '.', 'is-muted');
		let typing = false, sc = null;
		if (both) {
			// needs_approval is the match's setting; the card is the players' scorecard once submitted and not yet published
			if (mine && r && r.needs_approval && !r.published && (r.card_state === 'awaiting' || r.card_state === 'agreed')) line('The players have sent in their scorecard: publish it, or send it back.', 'is-muted');
			if (mine && r && r.objection) line('A player has objected to the score.', 'is-muted');
			// Each score kept as a draft a moment after it is typed (the live draw's
			// tdc_set_match_override, mode draft: nobody moves until Publish)
			// The dots on the square tapped or dragged to, or the number box typed
			// into, from the moment it is touched until its draft is back (UV, 9 Dec;
			// scoreSpot)
			let timer = null, waiting = null;
			const scoreAt = scoreDots(cardEls.status);
			const saveScore = (home, away, side) => {
				clearTimeout(timer);
				// Past what a score may be (free play's box has no most): said, not kept
				if (![home, away].every((v) => Number.isInteger(v) && v >= 0 && v <= FRAMES_MAX)) { TDC.status(cardEls.status, 'A score is a whole number from 0 to ' + FRAMES_MAX + '.', ''); if (waiting) { waiting.done(); waiting = null; } return; }
				if (!waiting) { let done; waiting = { p: new Promise((res) => { done = res; }), done: (v) => done(v) }; }
				const w = waiting;
				scoreAt(scoreSpot(sc.squares.el.querySelectorAll('.mg-sq-pick')[side]), w.p);
				timer = setTimeout(() => {
					waiting = null;
					typing = true;
					w.done(write(cardEls.status, () => call('tdc_set_match_override', { p_match_id: r.match_id, p_home_score: home, p_away_score: away,
						p_reason: 'Entered on the draw', p_mode: 'draft' })).then((ok) => {
						typing = false;
						if (!ok) return;
						r = resultOf(mk, sidesOf(mk)) || r;
						drawActions();
					}));
				}, 600);
			};
			// The two rows bounded by this match's own win condition (matchRule), a
			// number it cannot take said on the card's line and put back. A draft
			// yellow; published, the winner green and the loser grey; a published
			// score changed is a draft again
			let shownPublished = !!(r && r.published);
			sc = scoresCard({ m, sd, r, names, waiting: !started && !award,
				lag: lagOf(mine && !!(r && r.match_id) && !r.published && !award),
				frameBack: mine && !everyFrame() ? () => turnCard(m.title, matchPage(mk), -1) : null,
				onChange: (values, side) => {
					if (shownPublished) { shownPublished = false; sc.squares.set({ published: false }); }
					saveScore(values[0], values[1], side);
				} });
			page.append(sc.el);
			// The walkovers under it (tdc_set_fixture, an award to that side: the
			// live W/O); the one given, tapped again, undone (the live Undo, p_back false)
			if (mine) page.append(hangRow(sd.map((x, k) => actCard('wo:' + (k ? 'away' : 'home'), 'W/O to ' + names[k], () => {
				if (award === (k ? 'away' : 'home')) {
					if (!confirm('Undo the walkover in ' + m.title + '? Whoever it put through comes out of later rounds, and any match started there is deleted.')) return false;
					return act(() => call('tdc_clear_fixture_result', { p_fixture_id: f.fixture_id, p_back: false }), RESULT);
				}
				return act(() => call('tdc_set_fixture', { p_fixture_id: f.fixture_id, p_advanced_entrant_id: x.key, p_advance_reason: 'walkover' }), RESULT);
			}))));
		}
		openGo();
		// The card's buttons, always there, each greyed while it cannot act;
		// Clear result with the live draw's question
		const firstRound = f.round === 1 || f.bracket === 'group';
		const acts = node('div', 'mg-mc-acts');
		acts.append(
			actCard('start', 'Start match', () => act(() => call('tdc_create_fixture_match', { p_fixture_id: f.fixture_id })), 'go'),
			actCard('publish', 'Publish', () => act(() => call('tdc_approve_card', { p_match_id: r.match_id }), RESULT), 'go'),
			actCard('back', 'Send back', () => {
				const why = prompt('What is wrong with it? The players will see this.');
				if (why === null) return false;
				if (!why.trim()) { TDC.status(cardEls.status, 'Sending a card back needs a reason.', ''); return false; }
				return act(() => call('tdc_reject_card', { p_match_id: r.match_id, p_note: why.trim() }));
			}),
			actCard('frames', 'Use the frames', () => {
				if (!confirm('Take your score off ' + m.title + '? The match then counts its frames as they were played.')) return false;
				return act(() => call('tdc_clear_match_override', { p_match_id: r.match_id }), RESULT);
			}),
			actCard('clear', 'Clear result', () => {
				if (!confirm('Clear the result of ' + m.title + '? Its players stay in it' + (firstRound ? '' : ' and the matches before it keep their results') +
					'. Whoever it put through comes out of later rounds, and any match started there is deleted.')) return false;
				// This match alone (p_back false: the function's own result cleared in place, nothing before it reopened)
				return act(() => call('tdc_clear_fixture_result', { p_fixture_id: f.fixture_id, p_back: false }), RESULT);
			}, 'danger'));
		if (mine) page.append(acts);
		// What each can do now, again after every draft (a score typed closes the walkovers and opens Publish)
		function drawActions() {
			if (typing) return;
			const now = r && r.started, pub = !!(r && r.published), zero = !(r && (r.home || r.away));
			const can = (k) => {
				if (k === 'start') return both && !now && !award;
				if (k === 'publish') return !!now && !pub && !award && (r.home !== r.away || (levelOk(m) && !!r.home));
				if (k === 'back') return !!(r && r.needs_approval);
				if (k === 'frames') return !!(r && r.overridden);
				if (k === 'clear') return clearable(mk) && !award;
				if (k.startsWith('wo:')) return award ? award === k.slice(3) : both && (!now || (!pub && zero));
				return false;
			};
			paintActs(page, can, (k) => k.startsWith('wo:') && award === k.slice(3));
		}
		drawActions();
		// Its table (UV, 4 Dec), kept at once: where it stands in words, then
		// Auto, No table and each table in use (tdc_set_fixture_table)
		if (tablesOf().length || tableSet()[mk] !== undefined) {
			const set = tableSet()[mk], use = tableBusy(), list = tablesOf().slice();
			if (Number.isInteger(set) && !list.includes(set)) list.push(set);
			const tbl = div('<div class="mg-mc-label">Table</div><p class="hint mg-mc-table-line"></p><div class="mg-sizes mg-mc-tables"></div>');
			tbl.className = 'mg-mc-table';
			tbl.querySelector('.mg-mc-table-line').textContent = cardTable(mk);
			const choices = tbl.querySelector('.mg-mc-tables');
			const advance = (n) => [...SRC.keys()].find((k) => k !== mk && tableSet()[k] === n && !readyMatch(k));
			const choice = (value, words, on) => {
				const b = node('button', 'mg-size' + (on ? ' is-on' : ''), words);
				b.type = 'button';
				b.setAttribute('aria-pressed', on ? 'true' : 'false');
				b.addEventListener('click', () => TDC.busy(b, setTable(mk, value, cardEls.status).then((ok) => { if (ok) again(); }), cardEls.status));
				choices.append(b);
			};
			choice('auto', 'Auto', set === undefined);
			choice('none', 'No table', set === 'none');
			for (const n of list) {
				const other = use.get(n), early = advance(n);
				choice(n, String(n) + (other && other !== mk ? ' · in use' : early ? ' · set for ' + SRC.get(early).label : ''), set === n);
			}
			page.append(tbl);
		}
		// The match's win condition, a screen of its own, at the top of the card (UV, 9 Dec: "Move win condition to top of the match pop-up card")
		const rule = node('button', 'mg-entry mg-entry-settings is-top');
		rule.type = 'button';
		rule.dataset.noDots = '';
		rule.append(node('span', 'person-name', 'Win condition'), node('span', 'person-sub', ruleSaid(matchRule(m.rk, m.i))));
		rule.addEventListener('click', () => turnCard('Win condition', rulePage(mk), 1));
		if (mine || SIGNED_IN) page.prepend(rule);   // a match's own rule is read by somebody signed in
		return page;
	}
	// A match's win condition on its own screen: the controls, Reset to default
	// (its round's), its Save going back to the match. A match made: kept on
	// its own rules (tdc_update_match_settings); not made yet: on its place
	// (tdc_set_fixture_rules), laid over its round's when it is made (the
	// design's level below the round, 20261205003207)
	function rulePage(mk) {
		if (everyFrame()) { const page = everyFramePage(); page.tdcBack = () => turnCard(SRC.get(mk).title, matchPage(mk), -1); return page; }
		const m = SRC.get(mk), c = winControls(Object.assign({ sport: event.sport }, matchRule(m.rk, m.i))), fallback = roundRule(m.rk);
		const row = node('div', 'mg-card-row mg-rule-reset');
		const reset = node('button', 'btn btn-secondary btn-sm', 'Reset to default');
		reset.type = 'button';
		reset.dataset.noDots = '';
		reset.addEventListener('click', () => c.set(fallback));
		row.append(reset);
		if (!locked()) c.body.append(row);   // nothing that acts for whoever only looks
		const back = () => turnCard(m.title, matchPage(mk), -1);
		c.body.tdcBack = back;
		c.body.tdcSave = () => {
			const changes = c.read();
			if (!changes) return false;
			const r = resultOf(mk, sidesOf(mk)), f = FIX.get(mk);
			const rule = ruleOnly(Object.assign({}, matchRule(m.rk, m.i), changes));
			// A match not made yet: kept on its place (tdc_set_fixture_rules), laid
			// over its round's when it is made; the round's again, cleared
			if (!r || !r.match_id) {
				if (!f) { TDC.status(cardEls.status, 'This match is not on the draw yet: set the round’s win condition on its heading.', ''); return false; }
				const own = sameRule(rule, fallback) ? null : { win_condition_type: rule.win_type, win_condition_target: rule.target, max_match_minutes: rule.win_type === 'timed' ? rule.minutes : 0 };
				return write(cardEls.status, () => call('tdc_set_fixture_rules', { p_fixture_id: f.fixture_id, p_rules: own })).then((ok) => { if (ok) back(); return false; });
			}
			return write(cardEls.status, async () => {
				const { data, error } = await supabaseClient.from('tbl_matches').select('rules').eq('id', r.match_id).single();
				if (error) throw error;
				await call('tdc_update_match_settings', { p_match_id: r.match_id, p_first_break_side: null,
					p_rules: Object.assign({}, data.rules, { win_condition_type: rule.win_type, win_condition_target: rule.target, max_match_minutes: rule.win_type === 'timed' ? rule.minutes : 0 }) });
			}).then((ok) => { if (ok) back(); return false; });   // the card stays, back on the match
		};
		return c.body;
	}

	// A place dropped on another (UV, 4 Dec: "allow move anywhere in the draw
	// via drag and drop (rounds and bracket view)"), as the live draw's drops,
	// each rehearsed by the database and asked in its words first:
	// - a player onto a place in the same round (the first round's places
	//   too): the two change places, each put in the other's
	//   (tdc_swap_fixture_player; one alone where the other place waits for
	//   someone); once frames are played the database asks why, and so does
	//   the page;
	// - a place onto one in a later round: that place takes the winner (the
	//   loser, into the third-place match) of the match dragged from, and a
	//   player dragged goes through, that match scored to them at its win
	//   condition to 0, or is only rewired where it cannot be scored, said in
	//   the question (tdc_move_through). Never back into a match before it.
	// - a match onto a table: put on it (tdc_set_fixture_table).
	// A fixture by the database's bracket, round and place, named as the page names it
	function nameOf(bracket, round, position) {
		for (const [mk, f] of FIX) if (f.bracket === bracket && f.round === round && f.position === position) return SRC.get(mk) ? SRC.get(mk).title : mk;
		return 'Round ' + round + ' · Match ' + position;
	}
	// What a swap will do, in the live draw's words (tournament-bracket.js, swapWarning)
	function swapWords(r) {
		const lines = [r.was + ' out, ' + r.now + ' in: ' + nameOf(r.bracket, r.round, r.position) + '.'];
		const d = r.detached || {};
		if (d.match_id) lines.push('', d.frames
			? 'The match already has ' + d.frames + ' frame(s). It keeps them and stops belonging to the draw: nothing is deleted, but this place will show no score.'
			: 'The match on this place stops belonging to the draw.');
		if (r.award_cleared && r.award_cleared.reason) lines.push('', 'The ' + r.award_cleared.reason + ' awarded to ' + r.was + ' is undone.');
		const moves = (r.cascade && r.cascade.changes) || [];
		if (moves.length) lines.push('', 'Further up the draw:', ...moves.map((x) => '  ' + nameOf(x.bracket, x.round, x.position) + ': ' + x.was + ' → ' + x.now));
		const dets = (r.cascade && r.cascade.detached) || [];
		if (dets.length) lines.push('', dets.length + ' match(es) above also stop belonging to the draw, keeping their frames.');
		const also = (r.also_in || []).filter((x) => x.same_round);
		if (also.length) lines.push('', 'Careful: ' + r.now + ' is already in ' + also.map((x) => nameOf(x.bracket, x.round, x.position)).join(', ') + ', in this same round.');
		return lines.join('\n');
	}
	// The draw moved on (UV, 9 Dec, Q29 answered: "Victor should now be
	// through"). A place fed by a match that no longer holds that match's
	// winner (or loser) is put right by tdc_cascade_draw: the right player in,
	// and up the draw; a match already started on a place that changes keeps
	// its frames and stops belonging to the draw, and a walkover given to
	// whoever goes out is undone. Nothing under a tournament that moves people
	// by hand (the function says so and changes nothing). What it will do, in words
	function movedWords(rep) {
		const changes = rep.changes || [], lines = [];
		const at = (round, position) => { const c = changes.find((x) => x.round === round && x.position === position); return nameOf(c ? c.bracket : 'main', round, position); };
		for (const c of changes) {
			const who = c.now === 'nobody' ? c.was + ' out' : c.was === 'nobody' ? c.now + ' in' : c.now + ' in place of ' + c.was;
			lines.push(nameOf(c.bracket, c.round, c.position) + ': ' + who + '.');
		}
		for (const d of rep.detached || []) lines.push(at(d.round, d.position) + ' has already started' + (d.frames ? ' (' + d.frames + ' frame' + (d.frames === 1 ? '' : 's') + ')' : '') +
			(d.published ? ', its result published' : '') + ': it keeps its frames and stops belonging to the draw.');
		for (const a of rep.awards_cleared || []) lines.push('The ' + (a.reason || 'walkover') + ' in ' + at(a.round, a.position) + ' is undone.');
		return [...new Set(lines)].join('\n');   // one the database tried more than once, said once
	}
	// After a result changes (write's { result: true }), or asked for on the
	// pill: rehearsed, then kept at once where no match has started on a place
	// that changes; where one has, or always when ask, asked first, naming who
	// goes out and who comes in (UV, 9 Dec). Left as it is, the pill says so.
	async function followResult(statusTo, ask) {
		const rep = await call('tdc_cascade_draw', { p_tournament_id: CID, p_apply: false });
		if (!rep || !(rep.changes || []).length) return;
		const started = (rep.detached || []).length || (rep.awards_cleared || []).length;
		if ((ask || started) && !confirm('The draw has moved on:\n\n' + movedWords(rep) + '\n\nGo ahead?')) return;
		const done = await call('tdc_cascade_draw', { p_tournament_id: CID, p_apply: true });
		if (done && (done.changes || []).length) TDC.status(statusTo, 'The draw has moved on.\n' + movedWords(done), 'success');   // on the foot pill, the changes on its smaller line
	}
	// After every read, for whoever runs it: a draw that no longer follows its
	// results says so on a message pill under the banner, the changes named,
	// with Update the draw (UV, 9 Dec; the old Run the draw's "The draw has
	// moved on" card). Kept for a drop onto a place it would put right (dropOn)
	let DRIFT = null, driftAsk = 0;
	async function checkDrift() {
		const pill = document.getElementById('mg-drift');
		if (!pill) return;
		const off = () => { DRIFT = null; if (pill.classList.contains('mg-msg')) TDCParts.message(pill, ''); pill.hidden = true; };
		if (!CID || LEAGUE || locked() || !FIX.size) { off(); return; }
		const ask = ++driftAsk;
		const { data, error } = await rpc('tdc_cascade_draw', { p_tournament_id: CID, p_apply: false });
		if (ask !== driftAsk) return;   // a later read has asked again
		if (error) { off(); TDC.showSupabaseError(AREA, error, statusEl); return; }
		// A place that would only empty because the match feeding it is having
		// its score entered again (a published score changed is a draft until
		// Publish) is not said: Publish puts it right
		const entering = (c) => {
			if (c.now !== 'nobody') return false;
			for (const f of FIX.values()) {
				if (f.bracket !== c.bracket || f.round !== c.round || f.position !== c.position) continue;
				if (f[c.side + '_source'] === 'group_position') return true;   // its group's
				const from = FIX.get(MK_OF_ID.get(c.side === 'home' ? f.home_feeder_id : f.away_feeder_id));
				return !!(from && from.match_id && !from.published && !from.advanced_entrant_id);
			}
			return false;
		};
		const shown = ((data && data.changes) || []).filter((c) => !entering(c));
		if (!shown.length) { off(); return; }
		DRIFT = data;
		const go = node('button', 'btn btn-primary btn-sm', 'Update the draw');
		go.type = 'button';
		go.addEventListener('click', () => TDC.busy(go, write(drawSaid, () => followResult(drawSaid, !!((data.detached || []).length || (data.awards_cleared || []).length))), drawSaid));
		TDCParts.message(pill, 'The draw has moved on', { hint: movedWords(Object.assign({}, data, { changes: shown })), buttons: [go] });
		pill.hidden = false;
	}
	// A swap rehearsed, asking why when the database wants a reason: its args, or null
	async function swapChecked(args) {
		for (let tries = 0; tries < 2; tries++) {
			const { data, error } = await rpc('tdc_swap_fixture_player', Object.assign({}, args, { p_apply: false }));
			if (!error) {
				if (data && data.note) { TDC.status(drawSaid, data.note, ''); return null; }
				return { args, data: data || {} };
			}
			if (!/Say why the player is changing/.test(error.message || '') || args.p_reason) { TDC.showSupabaseError(AREA, error, drawSaid); return null; }
			const why = prompt(error.message);
			if (why === null) return null;
			args = Object.assign({}, args, { p_reason: why.trim() || null });
		}
		return null;
	}
	// The draw is locked once a round is started (UV, 10 Dec): a match still
	// goes onto a table, and a winner onto the place their match feeds (scored
	// through, or the draw brought up to date); moving players, never
	const DRAW_LOCKED = 'The first round has started, so the draw is locked. Clear to start, on Run the draw, puts it back as it was.';
	async function dropOn(from, to) {
		if (locked()) return;
		if (LEAGUE) { await leagueDropOn(from, to); return; }
		if (to.dataset.table) { TDC.busy(to, setTable(from.dataset.mk, Number(to.dataset.table), drawSaid), drawSaid); return; }   // a match put on a table (UV, 4 Dec), the dots on the table
		const A = from.dataset.mk, ja = Number(from.dataset.slot), B = to.dataset.mk, jb = Number(to.dataset.slot);
		const fa = FIX.get(A), fb = FIX.get(B), ma = SRC.get(A), mb = SRC.get(B);
		if (!fa || !fb || !ma || !mb) return;
		const sideA = ja ? 'away' : 'home', sideB = jb ? 'away' : 'home';
		const sa = sidesOf(A)[ja], sb = sidesOf(B)[jb];
		TDC.status(drawSaid, '', '');
		if (ma.rk === mb.rk) {
			if (playStarted()) { TDC.status(drawSaid, DRAW_LOCKED, ''); return; }
			if (!sa.key) { TDC.status(drawSaid, 'Drag a player, or drag a place onto one in a later round to send its winner there.', ''); return; }
			const first = await TDC.busy(to, swapChecked({ p_fixture_id: fb.fixture_id, p_side: sideB, p_entrant_id: sa.key, p_reason: null }), drawSaid);
			if (!first) return;
			let q = swapWords(first.data);
			if (sb.key) q = q.replace(/\n\nGo ahead\?$/, '') + '\n\nAnd ' + sideSaid(sb) + ' goes to ' + ma.title + ' in their place.';
			if (!confirm(q + '\n\nGo ahead?')) return;
			await TDC.busy(to, write(drawSaid, async () => {
				await call('tdc_swap_fixture_player', Object.assign({}, first.args, { p_apply: true }));
				if (sb.key) await call('tdc_swap_fixture_player', { p_fixture_id: fa.fixture_id, p_side: sideA, p_entrant_id: sb.key, p_reason: first.args.p_reason, p_apply: true });
			}), drawSaid);
			return;
		}
		if (downstream(B).has(A)) { TDC.status(drawSaid, mb.title + ' leads on to ' + ma.title + ', so its place cannot take ' + ma.title + '’s winner.', ''); return; }
		// A match's own winner dropped on the place that match feeds, which holds
		// someone else (a result changed since; UV, 9 Dec: "When I try to drag
		// victor to replace Gqilaza, nothing happens"): the draw moved on, asked
		// in its words first (followResult)
		const feeds = (sideB === 'home' ? fb.home_feeder_id : fb.away_feeder_id) === fa.fixture_id;
		if (feeds && sa.key && fa.key_winner === sa.key && sb.key !== sa.key && DRIFT) {
			await TDC.busy(to, write(drawSaid, () => followResult(drawSaid, true)), drawSaid);
			return;
		}
		// Once started, only a winner onto the place their match feeds (it scores them through, a result)
		if (playStarted() && !feeds) { TDC.status(drawSaid, DRAW_LOCKED, ''); return; }
		await TDC.busy(to, rehearsed('tdc_move_through', { p_fixture_id: fb.fixture_id, p_side: sideB, p_from_fixture_id: fa.fixture_id, p_from_side: sideA }, (d) => {
			const lines = [];
			if (d.rewired) {
				lines.push(mb.title + (sideB === 'home' ? ', top place: ' : ', bottom place: ') + d.from + ' → ' + d.to);
				if (d.displaces) lines.push('Turns ' + d.displaces + ' out of it.');
				if (d.award_cleared && d.award_cleared.entrant) lines.push('Clears the bye that sent ' + d.award_cleared.entrant + ' through.');
				if (d.match_removed) lines.push('Deletes the match on ' + mb.title + (d.unwound && d.unwound.slots_emptied > 0 ? ', and whoever it put through comes out of later rounds.' : '.'));
			}
			if (d.scored) {
				const s = d.scored;
				lines.push(nameOf(s.bracket, s.round, s.position) + ' scored ' + s.score + ' to ' + s.winner + ' over ' + s.loser + ', by the director ("Moved through on the draw").',
					s.winner + ' goes into ' + mb.title + '.');
			} else if (d.not_scored) lines.push('Rewired only: ' + d.not_scored);
			return lines.concat('', 'Go ahead?').join('\n');
		}, drawSaid), drawSaid);
	}
	// Dragging places on the draw (UV, 4 Dec), kept at once (dropOn). As the
	// live draw's drag (tournament-bracket.js; tournaments.md, "Dragging
	// players onto the draw"): a mouse moves 6px, a finger holds 350ms without wandering 10px (so
	// a swipe still scrolls); a ghost follows, the place it would land on
	// outlined green; near an edge the card or the page scrolls itself; Escape
	// cancels; the click that ends a drag opens nothing.
	(() => {
		const area = document.getElementById('mg-matches');
		const DRAG_MOVE = 6, HOLD_MS = 350, HOLD_SLOP = 10, EDGE = 48, EDGE_STEP = 14;
		let drag = null, press = null, hold = null, swallow = 0;
		const sourceAt = (t) => {
			const row = t && t.closest && t.closest('#mg-matches .mg-side[data-drag]');
			return row && DRAWN ? row : null;
		};
		// Any other place in any match; within the draw's first round, not the
		// only player out of their match (Claude's: a match left with nobody)
		function targetAt(x, y) {
			const hit = document.elementFromPoint(x, y);
			const table = hit && hit.closest('#mg-table-list .mg-table-box');   // a match onto a table
			if (table) return drag.row.dataset.mk ? table : null;
			const night = LEAGUE && hit && hit.closest('#mg-nights .mg-night');   // a league's match onto another night's square
			if (night) return night.dataset.night !== chosenNight ? night : null;
			const row = hit && hit.closest('#mg-matches .mg-side[data-mk]');
			if (!row || row === drag.row) return null;
			if (row.dataset.mk === drag.row.dataset.mk && (drag.row.dataset.place == null || row.dataset.place == null)) return null;
			if (drag.row.dataset.place != null && row.dataset.place != null) {
				const places = placesNow(), from = Number(drag.row.dataset.place), to = Number(row.dataset.place);
				if (!places || !places[from]) return null;
				if (!places[to] && !places[from ^ 1]) return null;
			}
			return row;
		}
		function begin(row, x, y, touch) {
			const ghost = node('span', 'mg-ghost');
			ghost.append(...[...row.childNodes].map((n) => n.cloneNode(true)));
			document.body.append(ghost);
			drag = { row, ghost, touch, x, y, target: null, frame: 0 };
			row.classList.add('is-dragged');
			const sel = window.getSelection && window.getSelection();
			if (sel) sel.removeAllRanges();
			move(x, y);
			drag.frame = requestAnimationFrame(edge);
		}
		function move(x, y) {
			drag.x = x;
			drag.y = y;
			const g = drag.ghost;
			g.style.transform = 'translate(' + (drag.touch ? x - g.offsetWidth / 2 : x + 12) + 'px, ' + (drag.touch ? y - g.offsetHeight - 28 : y + 12) + 'px)';
			const t = targetAt(x, y);
			if (t === drag.target) return;
			if (drag.target) drag.target.classList.remove('is-drop');
			drag.target = t;
			if (t) t.classList.add('is-drop');
		}
		function edge() {
			if (!drag) return;
			const { x, y } = drag, r = area.getBoundingClientRect();
			let moved = false;
			if (y >= r.top && y <= r.bottom) {
				if (x < r.left + EDGE && area.scrollLeft > 0) { area.scrollLeft -= EDGE_STEP; moved = true; }
				else if (x > r.right - EDGE && area.scrollLeft < area.scrollWidth - area.clientWidth) { area.scrollLeft += EDGE_STEP; moved = true; }
			}
			const maxY = document.documentElement.scrollHeight - innerHeight;
			if (y < EDGE && scrollY > 0) { window.scrollBy(0, -EDGE_STEP); moved = true; }
			else if (y > innerHeight - EDGE && scrollY < maxY) { window.scrollBy(0, EDGE_STEP); moved = true; }
			if (moved) move(x, y);
			drag.frame = requestAnimationFrame(edge);
		}
		function end(drop) {
			if (!drag) return;
			const d = drag;
			drag = null;
			cancelAnimationFrame(d.frame);
			d.ghost.remove();
			d.row.classList.remove('is-dragged');
			if (d.target) d.target.classList.remove('is-drop');
			swallow = Date.now();
			if (!drop || !d.target) return;
			try { dropOn(d.row, d.target); }
			catch (e) { TDC.error(AREA, 'the player could not be moved on the draw.', e, drawSaid); }
		}
		const cancelHold = () => { if (hold) { clearTimeout(hold.timer); hold = null; } };
		area.addEventListener('pointerdown', (e) => {
			if (e.pointerType === 'touch' || e.button !== 0) return;
			const row = sourceAt(e.target);
			press = row ? { row, x: e.clientX, y: e.clientY } : null;
		});
		document.addEventListener('pointermove', (e) => {
			if (e.pointerType === 'touch') return;
			if (drag) { move(e.clientX, e.clientY); return; }
			if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) > DRAG_MOVE) {
				const { row } = press;
				press = null;
				begin(row, e.clientX, e.clientY, false);
			}
		});
		document.addEventListener('pointerup', (e) => { if (e.pointerType !== 'touch') { press = null; end(true); } });
		document.addEventListener('pointercancel', (e) => { if (e.pointerType !== 'touch') { press = null; end(false); } });
		document.addEventListener('keydown', (e) => { if (e.key === 'Escape') end(false); });
		document.addEventListener('click', (e) => {
			if (Date.now() - swallow > 400) return;
			swallow = 0;
			e.preventDefault();
			e.stopPropagation();
		}, true);
		area.addEventListener('dragstart', (e) => { if (sourceAt(e.target)) e.preventDefault(); });
		area.addEventListener('touchstart', (e) => {
			cancelHold();
			if (e.touches.length !== 1) { end(false); return; }
			const row = sourceAt(e.target);
			if (!row) return;
			const t = e.touches[0];
			hold = { x: t.clientX, y: t.clientY };
			hold.timer = setTimeout(() => {
				const h = hold;
				hold = null;
				if (h) begin(row, h.x, h.y, true);
			}, HOLD_MS);
		}, { passive: true });
		area.addEventListener('touchmove', (e) => {
			const t = e.touches[0];
			if (drag) { e.preventDefault(); move(t.clientX, t.clientY); return; }
			if (hold && Math.hypot(t.clientX - hold.x, t.clientY - hold.y) > HOLD_SLOP) cancelHold();
		}, { passive: false });
		area.addEventListener('touchend', (e) => {
			cancelHold();
			if (!drag) return;
			e.preventDefault();
			end(true);
		}, { passive: false });
		area.addEventListener('touchcancel', () => { cancelHold(); end(false); });
		document.addEventListener('contextmenu', (e) => { if (drag || hold) e.preventDefault(); });
	})();

	// Redrawn whenever what it is drawn from changes: the win condition, the
	// format, the team size, the confirmed players
	function redrawMatches() {
		if (LEAGUE) { redrawLeague(); return; }
		try {
			drawMatches();
			if (standingsNow()) drawLists();   // the standings follow every result
			drawTables();
			showActive();
			fitBracket();
			paintStates();
			showFocus();
			cueTaps();
		}
		catch (e) { TDC.error(AREA, 'the match settings could not be drawn.', e, statusEl); }
	}
	// A round's or a match's card: its controls from start, Reset to default
	// putting them back to fallback, nothing kept until Save (keepIt(rule),
	// resolving to whether it was kept); more: anything else the card holds
	// under the rule (a round's matches). Whoever runs it only (Q1)
	function ruleCard(title, start, fallback, keepIt, more) {
		if (!mayOpen() || (locked() && !SIGNED_IN)) return;   // a round's own rule is read by somebody signed in
		if (everyFrame()) {
			const page = everyFramePage();
			if (more && !locked()) page.append(more);
			openCard(title, page, null);
			return;
		}
		const c = winControls(Object.assign({ sport: event.sport }, start));   // the sport, for its win conditions (sets: padel's)
		const row = node('div', 'mg-card-row mg-rule-reset');
		const reset = node('button', 'btn btn-secondary btn-sm', 'Reset to default');
		reset.type = 'button';
		reset.dataset.noDots = '';   // only the controls move; nothing is kept
		reset.addEventListener('click', () => c.set(fallback));
		row.append(reset);
		// Whoever only looks: the rule, with nothing that acts (Reset, a round's matches added by hand)
		if (!locked()) {
			c.body.append(row);
			if (more) c.body.append(more);
		}
		openCard(title, c.body, () => {
			const changes = c.read();
			if (!changes) return false;
			return keepIt(ruleOnly(Object.assign({}, start, changes)));
		});
	}
	// The database's bracket and round for a round's key: as the fixtures give
	// it once drawn (RULE_KEY), else as the draw will be made
	function dbRound(rk) {
		if (RULE_KEY.has(rk)) return RULE_KEY.get(rk);
		const n = Number(rk.replace(/^\D+/, ''));
		if (rk === 'tp') return { bracket: 'third_place', round: 1 };
		if (/^l\d+$/.test(rk)) return { bracket: 'losers', round: n };
		if (/^p\d+$/.test(rk)) return { bracket: 'plate', round: n };
		if (/^[rg]\d+$/.test(rk)) return { bracket: 'group', round: n };
		const size = DRAWN && isKnockout() ? DRAWN.length : koSize(Math.max(2, sidesConfirmed()), doubleDraw()), R = Math.round(Math.log2(size));
		if (/^k\d+$/.test(rk)) return { bracket: 'main', round: R - n + 1 };
		if (rk === 'gf') return { bracket: 'main', round: R + 1 };
		if (rk === 'gr') return { bracket: 'main', round: R + 2 };
		return null;
	}
	// A round's own win condition (tdc_set_round_rules, rehearsed and asked in
	// the live draw's words; cleared with tdc_clear_round_rules when it is the
	// tournament's again). A match's own before it is made is not on the live
	// site (rulePage)
	function keepRule(which, key, rule, fallback) {
		if (which !== 'round_rules') {
			TDC.status(cardEls.status, 'A match not made yet plays its round’s win condition: set it on the round’s heading, or start the match and set its own.', '');
			return Promise.resolve(false);
		}
		const db = dbRound(key);
		if (!db) { TDC.error(AREA, 'the round "' + key + '" has no place in the database to keep its rules.', null, cardEls.status); return Promise.resolve(false); }
		if (sameRule(rule, fallback)) {
			if (!event.round_rules[db.bracket + ':' + db.round]) return Promise.resolve(true);
			return write(cardEls.status, () => call('tdc_clear_round_rules', { p_tournament_id: CID, p_round: db.round, p_bracket: db.bracket, p_and_later: false }));
		}
		const base = ROUND_FULL.get(db.bracket + ':' + db.round) || RULES3;
		if (!base) { TDC.error(AREA, 'the tournament’s rules were not read, so a round’s cannot be set.', null, cardEls.status); return Promise.resolve(false); }
		const rules = Object.assign({}, base, { win_condition_type: rule.win_type, win_condition_target: rule.target, max_match_minutes: rule.win_type === 'timed' ? rule.minutes : 0 });
		return rehearsed('tdc_set_round_rules', { p_tournament_id: CID, p_round: db.round, p_rules: rules, p_bracket: db.bracket, p_and_later: false }, (r) => {
			const changed = r.changed || [], skipped = r.skipped || [], lines = [];
			if (!changed.length && !skipped.length) return '';   // nothing made yet: only what future matches use
			if (changed.length) lines.push(changed.length === 1 ? 'One match already exists and will be changed.' : changed.length + ' matches already exist and will be changed.');
			if (r.in_progress > 0) lines.push(r.in_progress === 1 ? 'One of them is being played. Its frames are kept, but the break order is worked out again under the new rules.'
				: r.in_progress + ' of them are being played. Their frames are kept, but the break order is worked out again under the new rules.');
			if (skipped.length) lines.push('Left alone:', ...skipped.map((x) => '  ' + nameOf(db.bracket, x.round, x.position) + ': ' + x.why));
			return lines.concat('', 'Go ahead?').join('\n');
		}, cardEls.status);
	}
	const lessMotion = () => typeof TDCPrefs !== 'undefined' ? TDCPrefs.lessMotion : matchMedia('(prefers-reduced-motion: reduce)').matches;

	/* ---------- Live (as the live draw page keeps itself) ----------
	   While a match on it is being played, every change to the tournament is
	   listened to, signed in or out (UV, 9 Dec): the database says
	   "changed" on the topic competition:<id> for any write to it (migration
	   20261209075739: the draw, an entry, a score, a table, a round's rule),
	   and the tournament is read again a moment after, so a score entered on a
	   player's phone or the draw changed by another director shows here. The
	   message carries nothing; the read decides what this visitor sees. With
	   no match being played, and as the fallback for a message missed (a
	   phone locked, the connection down), read again every half-minute and
	   whenever the tab is shown again. Paused while a card is open, so
	   nothing moves under a finger; read when it closes. Except a match's
	   card (UV, 9 Dec: "I'm still not getting updates on the match pop-up
	   cards"): read and drawn again in place, unless somebody is typing in it
	   or a change made on it is still on its way, when it waits for them.

	   A read in the background that fails (8 Dec; a phone or laptop waking
	   before its network is back is the likely one) goes to the console at
	   once and is tried once more RETRY_AFTER later (Claude's suggestion); only
	   if that fails too is it said on the page, in a line of its own with the
	   reason, and the next read that works takes that line away, and no other.
	   Before each such read, somebody the page opened as signed in is checked
	   to be signed in still: a browser that has lost its session is refused
	   every signed-in read from then on, so the page stops reading, says so
	   once on the site's signed-out line and waits for the sign-in card, which
	   opens the page again. The card is never opened from here. */
	let liveChannel = null, liveTimer = null, pollTimer = null, liveWaiting = false;
	let misses = 0, missSaid = '', signedOut = false;
	const LIVE_DELAY = 1500, POLL_EVERY = 30000, RETRY_AFTER = 5000;
	// after: how long to wait, when it is not LIVE_DELAY (the live channel
	// calls this with the change it heard, which is not a wait)
	function onLive(after) {
		if (signedOut) return;
		clearTimeout(liveTimer);
		liveTimer = setTimeout(async () => {
			const open = !!(TDCCard.dlg && TDCCard.dlg.open), mk = open ? liveMatchCard() : null;
			if (open && !mk) { liveWaiting = true; return; }
			liveWaiting = false;
			const read = await refresh(null, 'live');
			listen();
			// The match's card drawn again from what was read, if it is still up,
			// still free, and its match still on the draw
			if (read && mk && TDCCard.dlg.open && liveMatchCard() === mk && SRC.get(mk)) TDCCard.swap(matchPage(mk));
		}, typeof after === 'number' ? after : LIVE_DELAY);
	}
	// The open card's match, when it is a match's card nobody is busy on: not
	// typed in (a box or a list focused) and no change made on it still on its
	// way (the dots on it). Else null, and the read waits
	function liveMatchCard() {
		// The screen showing is the newest in the body: one turned away from
		// stays beside it, hidden, until its dots are done (card.js dropPage)
		const body = TDCCard.els && TDCCard.els.body, page = body && body.lastElementChild;
		const mk = page && !page.hidden && page.dataset.liveMk;
		if (!mk) return null;
		const at = document.activeElement;
		if (at && body.contains(at) && at.matches('input, select, textarea')) return null;
		if (body.querySelector('[data-dots]:not([data-dots=""])')) return null;
		return mk;
	}
	// A background read that failed: the first of a run to the console and
	// tried again; from the second, on the page's line
	function missed(e) {
		const reason = (e && e.message) || String(e);
		misses += 1;
		if (misses === 1) {
			console.error('[' + AREA + '] the page could not be brought up to date (' + reason + '). Trying once more in ' + RETRY_AFTER / 1000 + ' s before saying so on the page.', e);
			onLive(RETRY_AFTER);
			return;
		}
		TDC.error(AREA, 'the page could not be brought up to date (' + reason + '). It shows what it last read; trying again.', e, statusEl);
		missSaid = statusEl.textContent;
	}
	// A read that worked: the miss's line goes, if it is still what the page's
	// line says (another error written there since is left alone)
	function caughtUp() {
		misses = 0;
		if (missSaid && statusEl.textContent === missSaid) TDC.status(statusEl, '');
		missSaid = '';
	}
	// Whether whoever the page opened for is signed in still (true for a page
	// opened signed out: its reads need nobody). The library is asked itself,
	// not TDC.getSession, which answers "nobody" both when the session is gone
	// and when it could not be checked (a token that could not be renewed with
	// no network): the second is a miss, tried again, and only a session that
	// is gone with no error stops the page
	async function stillSignedIn() {
		if (!SIGNED_IN) return true;
		if (signedOut) return false;
		const { data, error } = await supabaseClient.auth.getSession();
		if (error) { error.message = 'whether you are still signed in could not be checked: ' + error.message; throw error; }
		if (data && data.session) return true;
		signedOut = true;
		clearTimeout(liveTimer);
		clearInterval(pollTimer);
		pollTimer = null;
		if (liveChannel) { supabaseClient.removeChannel(liveChannel); liveChannel = null; }
		console.error('[' + AREA + '] the sign-in this page was opened with is gone from this browser, so the page has stopped bringing itself up to date. It shows what it last read; signing in opens it again.');
		caughtUp();   // the reason is known now
		TDC.signedOutLine('This page has stopped updating. Log in to carry on.');
		return false;
	}
	function listen() {
		if (!CID || viewing || signedOut) return;
		if (!pollTimer) pollTimer = setInterval(onLive, POLL_EVERY);
		// Listened to while a match is being played, let go once none is
		const playing = [...FIX.keys()].some(playingMatch);
		if (playing === !!liveChannel) return;
		if (!playing) { supabaseClient.removeChannel(liveChannel); liveChannel = null; return; }
		liveChannel = supabaseClient.channel('competition:' + CID)
			.on('broadcast', { event: 'changed' }, () => onLive())
			.subscribe((state, err) => {
				if (err || state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') console.error('[' + AREA + '] live updates could not start (' + ((err && err.message) || state) + '); the page reads again every half-minute.', err || '');
			});
	}
	document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && CID) onLive(); });
	document.addEventListener('close', (e) => { if (e.target === TDCCard.dlg && liveWaiting) onLive(); }, true);
	// Typing in a match's card done: the read it held back
	document.addEventListener('focusout', (e) => { if (liveWaiting && TDCCard.dlg && TDCCard.dlg.open && TDCCard.dlg.contains(e.target)) onLive(); }, true);

	/* ---------- A league season (docs/design/new-ui.md §5.1, §5.3, §5.4; 7 Dec) ----------
	   The same page: /competition/?c=<season id>, a season keeping its id. The
	   banner, the pop-up card, the tiles and their trees, the places, the two
	   lists, the view switch, the tap cue and See it as a player are the
	   tournament's own, used as they are. What differs is here: what a season
	   is read from, and the league's own functions for every change, the ones
	   the league pages call today (docs/systems/competition.md lists them).

	   Read: tdc_competition_view (the banner, the tiles, the settings, who is
	   looking), then the league's own reads for its people, which keep test
	   069's rule for who sees what: tdc_league_season_entrants and
	   tdc_league_season_readiness for whoever runs it, tdc_league_season_rosters
	   signed in, and the standings from tdc_league_standings signed in and
	   tdc_public_league_standings signed out.

	   A league's words on the page: the league's name is the banner's name and
	   the season's the line under it; the two lists keep their names, Interested
	   holding the league's "name down" and Confirmed its "in the league" (a
	   player away stays there, marked Away; the suspended are a grey group at
	   the Entries card's foot); accounts only. The nights, their draw and the
	   tables come with the night strip (P4), teams with P5. */
	const LEAGUE_LABEL = { event: 'League name', series: 'Season name', when: 'Season dates' };
	const SEASON_STATUS = TDCCompetitionDef.SEASON_STATUS;   // the competition's status -> the league functions' own
	const SEASON_WORDS = Object.fromEntries(Object.entries(SEASON_STATUS).map(([k, old]) => [k, TDCMatchDef.LEAGUE_STATUS[old]]));
	const SEASON_FORMAT = TDCCompetitionDef.SEASON_FORMAT;
	const sched = (key) => TDCCompetitionDef.scheduleSetting(key);
	const LEAGUE_ENTRY = TDCCompetitionDef.LEAGUE_ENTRY_MODE, LEAGUE_ENTRY_HINT = TDCCompetitionDef.LEAGUE_ENTRY_HINT;
	const LEAGUE_MODE_KEY = { td_only: 'ld_only', interested: 'interested', self_confirm: 'self_confirm' };   // the page's key -> the league functions'
	// A league's own status -> the list it is on here
	const LIST_OF_LEAGUE = { active: 'confirmed', inactive: 'confirmed', interested: 'interested', withdrawn: 'withdrawn', suspended: 'suspended' };
	const SUSPENDED = 'Suspended';
	const WEEKDAY = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
	// What the league's own reads gave, beside event: whether it is ready to
	// begin, each player's counts for the standings (by the entry's key), the
	// values a standings column may use, the league's other seasons, its
	// document, and whether the one looking may manage the league itself
	let LG = { ready: null, stats: new Map(), vars: [], seasons: [], document_path: null, has_document: false, show_rules: true, may_manage: false };

	async function loadLeague(v) {
		const c = v.competition, s = c.settings || {}, r = c.rules || {}, sch = c.schedule || {};
		CAN_RUN = !!c.i_run_it;
		SANCTIONED = s.sanctioned === true;
		CUESCORE = s.cuescore_id || null;
		RUNS = CAN_RUN && !asPlayer;
		const id = { p_league_season_id: CID };
		const teamSeason = (s.side_size || 1) > 1;
		const [people, ready, table, cols, own, vars, draw, rosters, teamCols, draws] = await Promise.all([
			RUNS ? rpc('tdc_league_season_entrants', id) : SIGNED_IN ? rpc('tdc_league_season_rosters', id) : null,
			RUNS ? rpc('tdc_league_season_readiness', id) : null,
			// The standings, finished results only, as a tournament's (UV, 20 Dec:
			// Live is gone, a league counting as a tournament does); signed out, the public read
			SIGNED_IN ? rpc('tdc_league_standings', { p_league_season_id: CID, p_live: false }) : rpc('tdc_public_league_standings', id),
			SIGNED_IN ? supabaseClient.from('tbl_league_standing_columns').select('id, name, equation, decimals, rank_priority, higher_first, position')
				.eq('league_season_id', CID).eq('scope', 'player').order('position') : null,
			SIGNED_IN ? supabaseClient.from('tbl_leagues').select('rules').eq('id', v.series.series_id).maybeSingle() : null,   // the league's own rules, as tdc_update_league takes them
			RUNS ? rpc('tdc_standing_variables') : null,
			// The fixtures, each with its night: signed in only (a stranger is shown no pairings, test 069)
			SIGNED_IN ? rpc('tdc_league_draw', id) : null,
			// A team league's teams with their members in seat order, and the teams' own columns
			SIGNED_IN && teamSeason ? rpc('tdc_league_team_rosters', id) : null,
			SIGNED_IN && teamSeason ? supabaseClient.from('tbl_league_standing_columns').select('id, name, equation, decimals, rank_priority, higher_first, position')
				.eq('league_season_id', CID).eq('scope', 'team').order('position') : null,
			// Where nights are tournaments: each night's draw and who finished where
			sch.format === 'tournaments' ? rpc('tdc_league_night_draws', id) : null
		]);
		RULES3 = own ? (must(own, 'the league’s rules') || {}).rules || null : null;
		const standings = must(table, 'the standings') || {};
		const counted = Array.isArray(standings.players) ? standings.players : [];
		const colRows = cols ? must(cols, 'the standings’ columns') || [] : (standings.columns || []).filter((x) => x.scope === 'player');
		COLUMNS = colRows.length ? colRows : null;
		LG = {
			ready: ready ? (must(ready, 'whether it is ready to begin') || [])[0] || null : null,
			stats: new Map(),
			vars: (vars ? must(vars, 'the standings’ values') || [] : []).filter((x) => x.scope === 'player').sort((a, b) => a.ord - b.ord).map((x) => [x.key, x.label]),
			seasons: ((v.series && v.series.competitions) || []).filter((o) => o.competition_id !== CID),
			document_path: (v.series && v.series.document_path) || null,
			has_document: !!(v.series && v.series.has_document),
			show_rules: !v.series || v.series.show_generated_rules !== false,
			may_manage: !!(v.series && v.series.i_may_manage),
			// The teams' table (P5): its values, its columns, each team's numbers; the teams themselves by layTeams
			teamVars: (vars ? must(vars, 'the standings’ values') || [] : []).filter((x) => x.scope === 'team').sort((a, b) => a.ord - b.ord).map((x) => [x.key, x.label]),
			teamCols: teamCols ? must(teamCols, 'the teams’ columns') || [] : (standings.columns || []).filter((x) => x.scope === 'team'),
			teamStats: new Map((Array.isArray(standings.teams) ? standings.teams : []).map((x) => ['t:' + x.team_id, x.stats || {}])),
			teamList: [],
			draws: draws ? must(draws, 'the nights’ draws') || null : null,
			// The last fixtures, and the sides and teams laid with them, until layLeague lays the new ones:
			// a night drawn during the players' read below (readFullNames) finds them, not a bare LG
			rows: LG.rows || [], sides: LG.sides || new Map(), teams: LG.teams || new Map()
		};
		// The players. For whoever runs it every entrant, keyed by the entrant's
		// id (the writes take it), with their pictures; for anyone else signed
		// in, those on the league's rosters (in the league, or away); signed out,
		// whoever the public standings name. Then anybody the standings count who
		// is on no list (a player who left after playing), on no list here either
		const fullName = (p) => [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || null;
		const rated = (pid) => (pid && rating.has(pid) ? rating.get(pid) : null);
		const listOfStatus = (st) => {
			if (!LIST_OF_LEAGUE[st]) throw new Error('a player’s status in the league is "' + st + '", which the page has no list for.');
			return LIST_OF_LEAGUE[st];
		};
		let entries = [];
		const got = people ? must(people, 'its players') || [] : [];
		if (RUNS) {
			enteredRead(got);
			const faces = new Map();
			const ids = got.map((e) => e.player_id);
			if (ids.length) {
				for (const p of must(await supabaseClient.from('tbl_players').select('id, avatar_path').in('id', ids), 'the players’ pictures') || []) faces.set(p.id, p.avatar_path);
			}
			entries = got.map((e) => ({ key: e.entrant_id, kind: 'player', player_id: e.player_id, person_id: e.player_id, walk_in: false,
				display_name: e.display_name || 'Player', full_name: fullName(e), surname: e.last_name, avatar_path: faces.get(e.player_id) || null, rating: rated(e.player_id),
				status: listOfStatus(e.status), league_status: e.status, away: e.status === 'inactive', paid: !!e.paid_at, said_playing: !!e.confirmed_at,
				team_id: e.team_id || null, team_name: e.team_name || null, entered_at: e.entered_at }));
		} else if (SIGNED_IN) {
			entries = got.filter((e) => e.status === 'active' || e.status === 'inactive').map((e) => ({ key: 'p:' + e.player_id, kind: 'player', player_id: e.player_id, person_id: e.player_id,
				walk_in: false, display_name: e.display_name || 'Player', full_name: null, avatar_path: e.avatar_path || null, rating: rated(e.player_id),
				status: 'confirmed', league_status: e.status, away: e.status === 'inactive', paid: false, team_id: e.team_id || null }));
		}
		const byName = (a, b) => a.display_name.localeCompare(b.display_name, undefined, { numeric: true, sensitivity: 'base' });
		const keyOfPlayer = new Map(entries.map((e) => [e.player_id, e.key]));
		for (const p of counted) {
			// Signed out the public read names nobody by id: its own number is the key
			let key = SIGNED_IN ? keyOfPlayer.get(p.player_id) : null;
			if (!key) {
				key = SIGNED_IN ? 'p:' + p.player_id : 'n:' + p.key;
				entries.push({ key, kind: 'player', player_id: SIGNED_IN ? p.player_id : null, person_id: SIGNED_IN ? p.player_id : null, walk_in: false,
					display_name: p.display_name || 'Player', full_name: null, avatar_path: p.avatar_path || null, rating: SIGNED_IN ? rated(p.player_id) : null,
					// A stranger's Confirmed list is those still in the league (the public
					// read's in_league, 7 Dec); whoever played and left is on no list
					status: SIGNED_IN || p.in_league === false ? 'played' : 'confirmed', league_status: null, away: false, paid: false, team_id: p.team_id || null });
			}
			LG.stats.set(key, p.stats || {});
		}
		entries.sort(byName);
		await readFullNames([...entries, ...(v.officials || []), ...(rosters && !rosters.error ? rosters.data || [] : []).flatMap((t) => t.members || [])]);
		const fresh = Object.assign(copyOf(FRESH), {
			// The picture and the name are the league's own; the line under it is the season
			picture: v.series.picture_path ? TDC.pictureUrl('league-pictures', v.series.picture_path) : null, picture_path: v.series.picture_path || null,
			name: v.series.name || '', season: c.name || '', recurring: false,
			date: c.starts_on || '', ends: c.ends_on || '', time: sch.time || '',
			sport: r.sport || DR.sport, discipline: r.discipline || DR.discipline, win_type: r.win_condition_type || DR.win_condition_type,
			track_breaks: !!r.track_breaks, break_finish: !!r.break_finish_enabled, reverse_bf: !!r.reverse_break_finish_enabled, golden_break: !!r.golden_break_enabled,
			...Object.fromEntries(SAME_RULES.map((k) => [k, r[k] !== undefined ? r[k] : DR[k]])),
			set_games: r.set_games ?? SET_START.set_games, deciding_set: r.deciding_set || SET_START.deciding_set, deuce_rule: r.deuce_rule || SET_START.deuce_rule,
			target: Number.isInteger(r.win_condition_target) ? r.win_condition_target : DR.win_condition_target,
			minutes: r.max_match_minutes > 0 ? r.max_match_minutes : 45,
			team_size: s.side_size || 1, play: s.play || 'singles', max_reserves: s.max_reserves || 0,
			// The season's schedule settings (competition.schedule), each what it is while nothing is kept
			season_format: sch.format || sched('format').default, meets: sch.meets ?? sched('meets').default, per_night: sch.per_night ?? sched('per_night').default,
			weekday: sch.weekday ?? null, every: sch.every === 2 ? 2 : 1, skipped: Array.isArray(sch.skipped) ? sch.skipped.slice() : [],
			// The tables in use and how many a match takes: the season's own, kept with the schedule settings
			tables: (Array.isArray(sch.tables) ? sch.tables : []).map(Number).filter((n) => Number.isInteger(n)).sort((x, y) => x - y),
			tables_per_match: Number.isInteger(sch.tables_per_match) ? sch.tables_per_match : 0,
			format: SEASON_FORMAT[sch.format || sched('format').default] ? SEASON_FORMAT[sch.format || sched('format').default].drawing : 'round_robin',
			venues: (c.venues || []).map((x) => ({ id: x.id, name: x.name })),
			// Signed out the view gives a role's name and not its key: the director's word is the page's own for all
			officials: (v.officials || []).map((o) => Object.assign({}, o, !o.role && o.role_name === 'League director' ? { role_name: ROLE_NAME.director } : null)),
			max_entries: s.max_entries ?? null, ...moneyOf(s, c), entry_mode: ENTRY_MODE_DB[s.entry_mode] || 'td_only',
			listed: !!s.is_listed, paid_confirms: !!s.paid_confirms, shows_players: !!s.public_shows_players,
			status: c.status, status_now: c.status, would_be: null,
			short_code: (v.series && v.series.short_code) || null,
			notes: c.notes || '',
			// The places: whoever runs it counts the lists they see (a player away keeps
			// a place); anyone else has the view's counts, the names down unnamed
			confirmed_count: RUNS ? entries.filter((e) => e.status === 'confirmed').length : Number(c.confirmed_count) || 0,
			interested_count: RUNS ? entries.filter((e) => e.status === 'interested').length : Math.max(0, (Number(c.entries_count) || 0) - (Number(c.confirmed_count) || 0)),
			entries
		});
		ROLE_ID = new Map((v.officials || []).filter((o) => o.role_id).map((o) => [o.player_id + ':' + o.role, o.role_id]));
		LOOSE = [];
		HISTORY = [];
		ROUND_FULL = new Map();
		Object.keys(event).forEach((k) => delete event[k]);
		Object.assign(event, fresh);
		event.place_points = LG.draws ? LG.draws.place_points : null;   // what a finishing place earns, as the database counts it
		// The nights and their fixtures onto the page's draw (layLeague), then
		// each made match's own win condition where it differs from its night's
		layLeague(draw ? must(draw, 'its fixtures') || [] : [], v.stages || []);
		if (teamSeason) layTeams(rosters ? must(rosters, 'its teams') || [] : [], Array.isArray(standings.teams) ? standings.teams : []);
		const made = [...FIX.values()].map((x) => x.match_id).filter(Boolean);
		if (SIGNED_IN && made.length) {
			const byId = new Map((must(await supabaseClient.from('tbl_matches').select('id, rules').in('id', made), 'the matches’ rules') || []).map((x) => [x.id, x.rules || {}]));
			for (const [mk, x] of FIX) {
				const mr = x.match_id && byId.get(x.match_id);
				if (!mr || !mr.win_condition_type) continue;
				const mine = { win_type: mr.win_condition_type, target: mr.win_condition_target ?? 0, minutes: mr.max_match_minutes > 0 ? mr.max_match_minutes : event.minutes };
				if (okRule(mine) && !sameRule(mine, roundRule(mk.split('-')[0]))) event.match_rules[mk] = mine;
			}
		}
		return true;
	}

	// The banner: the league's name, the season under it, the season's nights
	// in a line ("Mondays · 2 Nov – 1 Feb · 19:30"), the status in the league's words
	const shortDay = (key) => TDC.when.date(key, { year: false });
	function seasonLine() {
		const parts = [];
		if (event.weekday != null && WEEKDAY[event.weekday]) parts.push(event.every === 2 ? 'Every 2nd ' + WEEKDAY[event.weekday] : WEEKDAY[event.weekday] + 's');
		if (event.date && event.ends) parts.push(shortDay(event.date) + ' – ' + shortDay(event.ends));
		else if (event.date) parts.push('From ' + shortDay(event.date));
		else if (event.ends) parts.push('To ' + shortDay(event.ends));
		if (event.time) parts.push(event.time);
		return parts.join(' · ');
	}
	function leagueBannerView() {
		const status = statusNow();
		if (!SEASON_WORDS[status]) throw new Error('the season’s status "' + status + '" has no words to show it by.');
		return {
			picture: event.picture, name: event.name, series: event.season, day: null, time: '', whenText: seasonLine(),
			venues: event.venues.map((v) => v.name), officials: event.officials, status, statusWords: SEASON_WORDS, sanctioned: SANCTIONED,
			qr: qrLink(), code: event.short_code ? codePrefix() + event.short_code : '', placeholders: RUNS, labels: LEAGUE_LABEL
		};
	}
	// Notes from whoever runs it, under the banner as the message pill
	// (new-ui.md §5.3, §3.10). With no note the pill closes up and keeps no
	// room (Claude's, answering P1's open question for a pill under a banner).
	// A league's only: nothing keeps a tournament's notes
	// A league's notes, and where an event came from (CueScore import, docs/design/cuescore.md:
	// "Imported from CueScore", its link)
	function showNotes() {
		const pill = document.getElementById('mg-notes');
		if (!pill) return;
		const text = LEAGUE ? (event.notes || '').trim() : '';
		let buttons = [];
		if (CUESCORE) {
			const a = document.createElement('a');
			a.className = 'btn btn-secondary btn-sm';
			a.textContent = 'On CueScore';
			a.href = 'https://cuescore.com/tournament/?id=' + encodeURIComponent(CUESCORE);
			a.target = '_blank';
			a.rel = 'noopener';
			buttons = [a];
		}
		if (text) TDCParts.message(pill, text, { hint: 'From whoever runs the league' + (CUESCORE ? ' · Imported from CueScore' : ''), buttons });
		else if (CUESCORE) TDCParts.message(pill, 'Imported from CueScore', { buttons });
		else if (pill.classList.contains('mg-msg')) TDCParts.message(pill, '');
		pill.hidden = !text && !CUESCORE;
	}

	// A league's changes, each field to the league function that keeps it
	// (docs/systems/competition.md, "A league season"): the league's own name
	// and rules (tdc_update_league), the season's name, dates and entry
	// settings (tdc_update_league_season, tdc_set_league_public_players), its
	// status, venues, notes and schedule settings. A field no write is built
	// for is an error, never dropped (CLAUDE.md §1).
	const SCHEDULE_FIELD = { season_format: 'format', meets: 'meets', per_night: 'per_night', weekday: 'weekday', every: 'every', time: 'time', skipped: 'skipped',
		tables: 'tables', tables_per_match: 'tables_per_match', place_points: 'place_points' };
	function leagueCommit(changes, statusTo) {
		return write(statusTo, async () => {
			const left = new Set(Object.keys(changes)), league = {}, season = {}, schedule = {};
			const take = (k) => { left.delete(k); return changes[k]; };
			const leagueId = VIEW.series.series_id;
			if ('name' in changes) league.p_name = take('name');
			const rules = rulesWith(changes, take);
			if (rules) league.p_rules = rules;
			if ('season' in changes) season.p_name = take('season');
			if ('date' in changes || 'ends' in changes) {
				// Both dates set exactly as given: a blank clears that one
				const from = 'date' in changes ? take('date') : event.date, to = 'ends' in changes ? take('ends') : event.ends;
				Object.assign(season, { p_starts_on: from || null, p_ends_on: to || null, p_clear_dates: true });
			}
			if ('entry_mode' in changes) season.p_entry_mode = LEAGUE_MODE_KEY[take('entry_mode')];
			if ('listed' in changes) season.p_is_listed = take('listed');
			if ('paid_confirms' in changes) season.p_paid_confirms = take('paid_confirms');
			if ('max_reserves' in changes) season.p_max_reserves = take('max_reserves');
			for (const [k, key] of Object.entries(SCHEDULE_FIELD)) if (k in changes) { const v = take(k); schedule[key] = v === '' || v === undefined ? null : v; }
			const status = 'status' in changes ? take('status') : null;
			const shows = 'shows_players' in changes ? take('shows_players') : null;
			const venues = 'venues' in changes ? take('venues') : null;
			const notes = 'notes' in changes ? take('notes') : undefined;
			if (left.size) throw new Error('TDC (Error): the page has no write for ' + [...left].join(', ') + ' on a league, so nothing was changed.');
			if (status != null && !SEASON_STATUS[status]) throw new Error('TDC (Error): a season cannot be "' + status + '".');
			if (Object.keys(league).length) await call('tdc_update_league', Object.assign({ p_league_id: leagueId }, league));
			if (Object.keys(season).length) await call('tdc_update_league_season', Object.assign({ p_league_season_id: CID }, season));
			if (Object.keys(schedule).length) await call('tdc_set_league_season_schedule', { p_league_season_id: CID, p_schedule: schedule });
			if (status != null) await call('tdc_set_league_season_status', { p_league_season_id: CID, p_status: SEASON_STATUS[status] });
			if (shows != null) await call('tdc_set_league_public_players', { p_league_season_id: CID, p_show: !!shows });
			if (venues) await call('tdc_set_league_season_venues', { p_league_season_id: CID, p_venue_ids: venues.map((x) => x.id) });
			if (notes !== undefined) await call('tdc_set_league_season_notes', { p_league_season_id: CID, p_notes: notes });
		});
	}

	// A row at a card's foot that opens another screen, or another card: what
	// it is, and under it what it holds now (as Entry settings' row)
	function openRow(name, sub, act, cls) {
		const b = node('button', 'mg-entry mg-entry-settings' + (cls ? ' ' + cls : ''));
		b.type = 'button';
		b.dataset.noDots = '';
		b.append(node('span', 'person-name', name), node('span', 'person-sub', sub || ''));
		b.addEventListener('click', act);
		return b;
	}

	// The season (new-ui.md §5.3, "Season line"): its name, kept on Save; then
	// New season, for whoever may manage the league (tdc_create_league_season:
	// the league's rules and the venues carried, whoever makes it its director;
	// the page then moves to it); then History, the league's other seasons, a
	// tap showing one in place, read only (?c= that season, &back= this one)
	function seasonCard() {
		const body = div('<div class="field"><input type="text" id="mg-season" maxlength="120" autocomplete="off" aria-label="The season’s name"></div>');
		const input = body.querySelector('#mg-season');
		input.value = event.season || '';
		input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); cardEls.save.click(); } });
		const box = node('div', 'mg-series-box');
		if (LG.may_manage && !locked()) {
			const form = div('<p class="mg-add-head">New season</p>' +
				'<div class="field"><label for="mg-next-name">Name</label><input type="text" id="mg-next-name" maxlength="120" autocomplete="off"></div>' +
				'<div class="hint">The league’s rules and its venues are carried over, and you run it. Nobody is entered: its players, dates and entry settings start empty.</div>');
			form.className = 'mg-add-box mg-next-box';
			const nameIn = form.querySelector('#mg-next-name');
			const next = node('button', 'btn btn-secondary mg-next', 'New season');
			next.type = 'button';
			next.addEventListener('click', () => TDC.busy(next, (async () => {
				const name = nameIn.value.trim();
				if (name.length < 2) { TDC.status(cardEls.status, 'Give the new season a name first.', ''); nameIn.focus(); return; }
				next.disabled = true;
				const { data: id, error } = await rpc('tdc_create_league_season', { p_league_id: VIEW.series.series_id, p_name: name });
				if (error) { next.disabled = false; TDC.showSupabaseError(AREA, error, cardEls.status); return; }
				if (!id) { next.disabled = false; TDC.error(AREA, 'the new season was not made, and no reason was given.', null, cardEls.status); return; }
				goTo(id);
			})(), cardEls.status));
			form.append(next);
			box.append(form);
		}
		if (LG.seasons.length && !viewing) {
			box.append(node('p', 'mg-entry-group-name', 'History'));
			for (const o of LG.seasons) {
				const dates = o.starts_on && o.ends_on ? shortDay(o.starts_on) + ' – ' + shortDay(o.ends_on) + ' ' + dateOf(o.ends_on).getFullYear() : o.starts_on ? 'From ' + shortDay(o.starts_on) + ' ' + dateOf(o.starts_on).getFullYear() : 'No dates set';
				const row = personRow('button', face(null, o.name), o.name, [dates, SEASON_WORDS[o.status] || o.status].join(' · '));
				row.addEventListener('click', () => goTo(o.competition_id, CID));
				box.append(row);
			}
		}
		if (box.childNodes.length) body.append(box);
		openCard(LEAGUE_LABEL.series, body, () => {
			const name = input.value.trim();
			if (name.length < 2) { TDC.status(cardEls.status, 'The season needs a name of two characters or more.', ''); input.focus(); return false; }
			if (name === event.season) return true;
			return commit({ season: name }, cardEls.status);
		});
		input.focus();
	}

	// The season's dates (new-ui.md §5.3, §3.6): the range calendar taking the
	// first and last night, the night of the week, every week or two, a tap on
	// a night skipping it; under it the time. Kept on Save: the two dates are
	// the season's own (tdc_update_league_season, sent only when changed: a
	// period shared with another league refuses a change), the rest its
	// schedule settings (tdc_set_league_season_schedule)
	function datesCard() {
		ensureCard();
		const cal = TDCTime.rangeCalendar({ first: event.date, last: event.ends, weekday: event.weekday, every: event.every, skipped: event.skipped,
			onChange: () => TDC.status(cardEls.status, '', '') });
		const body = div('<div class="mg-when-row mg-season-time-row"><div class="field"><label for="mg-season-time">Time</label><input type="time" id="mg-season-time"></div></div>');
		body.prepend(cal.el);
		const time = body.querySelector('#mg-season-time');
		time.value = event.time || '';
		const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
		openCard(LEAGUE_LABEL.when, body, () => {
			const v = cal.value;
			if (v.first && v.last && v.last < v.first) { TDC.status(cardEls.status, 'The season cannot end before it starts.', ''); return false; }
			const changes = {};
			if ((v.first || '') !== (event.date || '') || (v.last || '') !== (event.ends || '')) { changes.date = v.first || ''; changes.ends = v.last || ''; }
			if ((v.weekday ?? null) !== (event.weekday ?? null)) changes.weekday = v.weekday ?? '';
			if (v.every !== event.every) changes.every = v.every;
			if (!same(v.skipped, event.skipped)) changes.skipped = v.skipped;
			if ((time.value || '') !== (event.time || '')) changes.time = time.value || '';
			if (!Object.keys(changes).length) return true;
			return commit(changes, cardEls.status);
		});
	}

	// The status (new-ui.md §5.3): the season's four, set by hand as today
	// (tdc_set_league_season_status), kept on Save; then Ready to begin (the
	// Manage tab's Overview, tdc_league_season_readiness): those in the league
	// who have said they are playing as squares, then each thing in the way as
	// a line that opens the card that fixes it; then See it as a player
	function leagueStatusCard() {
		let picked = SEASON_WORDS[event.status] ? event.status : null;
		const body = div('<div class="mg-statuses"></div>');
		const box = body.firstChild, pub = publicCard();
		body.prepend(pub.box);
		const mark = () => box.querySelectorAll('button').forEach((b) => {
			const on = b.dataset.status === picked;
			b.classList.toggle('is-on', on);
			b.setAttribute('aria-pressed', on ? 'true' : 'false');
		});
		box.append(...Object.entries(SEASON_WORDS).map(([key, words]) => {
			const b = node('button', 'mg-size mg-status-pick', words);
			b.type = 'button';
			b.dataset.status = key;
			b.dataset.noDots = '';   // a choice waits on nothing
			b.addEventListener('click', () => { picked = key; mark(); });
			return b;
		}));
		mark();
		const ready = readyBox();
		if (ready) body.append(ready);
		if (CAN_RUN && !viewing && CID) body.append(asPlayerRow());   // live on the locked card too: the way back
		openCard('Status', body, () => {
			if (!picked) { TDC.status(cardEls.status, 'Choose a status first.', ''); return false; }
			const changes = Object.assign(picked === event.status ? {} : { status: picked }, pub.changes());
			return Object.keys(changes).length ? commit(changes, cardEls.status) : true;
		});
	}
	function readyBox() {
		const r = LG.ready;
		if (!r) return null;
		const box = node('div', 'mg-ready');
		box.append(node('p', 'mg-add-head', 'Ready to begin'));
		const said = Number(r.confirmed) || 0, waiting = Number(r.waiting) || 0, total = Number(r.active_players) || 0;
		const words = !total ? 'Nobody is in the league yet' : r.ready ? 'Ready: all ' + total + ' in the league have said they are playing' : said + ' of ' + total + ' in the league have said they are playing';
		const toList = () => openCard(ENTRIES, leagueListPage(), null);
		const meter = TDCSquares.meter({ groups: total ? [{ state: 'in', count: said }, { state: 'waiting', count: waiting }] : [{ state: 'open', count: 1 }], words, said: 'Ready to begin: ' + words });
		meter.classList.add('mg-ready-meter');
		box.append(meter);
		// What is in the way, each a line opening the card that fixes it
		const lines = [];
		if (!total) lines.push(openRow('Nobody is in the league yet', 'Add players on the Entries card', toList, 'mg-ready-line'));
		if (waiting) lines.push(openRow('Waiting for ' + waiting + (waiting === 1 ? ' player' : ' players') + ' to say they are playing', (r.waiting_names || []).join(', '), toList, 'mg-ready-line'));
		if (event.team_size > 1 && Number(r.unplaced) > 0) lines.push(openRow(r.unplaced === 1 ? '1 player is on no team' : r.unplaced + ' players are on no team', 'Place them from the Entries card', toList, 'mg-ready-line'));
		if ((r.teams_no_captain || []).length) lines.push(openRow('No captain for ' + r.teams_no_captain.join(', '), 'You can still run that team’s night yourself', toList, 'mg-ready-line'));
		if (!event.date) lines.push(openRow('No season dates yet', 'Set the first and last night', () => datesCard(), 'mg-ready-line'));
		if (!event.venues.length) lines.push(openRow('No venue yet', 'Choose where it is played', () => venueCard(), 'mg-ready-line'));
		box.append(...lines);
		return box;
	}

	// The season format's card (new-ui.md §5.2, §5.3): the season format (only
	// Fixtures set in advance until the other two are built), then Each pair
	// meets and Matches a night as squares, each with its number box (rule 6).
	// Kept on Save in the season's schedule settings; Make the schedule takes
	// them when the nights are built (P4)
	function seasonFormatCard() {
		ensureCard();
		let picked = event.season_format;
		const body = div('<div class="mg-statuses mg-season-formats"></div><div class="mg-format-body"></div><p class="hint mg-season-format-hint"></p>');
		body.className = 'mg-format mg-season-format';
		const row = body.querySelector('.mg-season-formats'), drawing = body.querySelector('.mg-format-body'), hint = body.querySelector('.mg-season-format-hint');
		const mark = () => {
			row.querySelectorAll('button').forEach((b) => { const on = b.dataset.format === picked; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
			drawing.innerHTML = formatSvg(SEASON_FORMAT[picked].drawing);
			hint.textContent = SEASON_FORMAT[picked].hint;
			// How often each pair meets and the rounds a night are the set-in-advance format's
			body.querySelectorAll('.mg-season-pick').forEach((x) => { x.hidden = picked !== 'fixed'; });
		};
		row.append(...Object.entries(SEASON_FORMAT).map(([key, f]) => {
			const b = node('button', 'mg-size mg-status-pick', f.name);
			b.type = 'button';
			b.dataset.format = key;
			b.dataset.noDots = '';
			b.addEventListener('click', () => {
				if (f.singles && event.team_size > 1) { TDC.status(cardEls.status, 'Nights as tournaments are for a singles league: a tournament’s draw has no teams yet.', ''); return; }
				picked = key;
				TDC.status(cardEls.status, '', '');
				TDC.cardResize(cardDlg, mark);
			});
			return b;
		}));
		mark();
		const say = (why) => TDC.status(cardEls.status, why || '', '');
		const pick = (key, id) => {
			const def = sched(key);
			const p = TDCSquares.picker({ label: def.label, min: def.min, max: def.max, value: event[key], id, say, onChange: () => say('') });
			const field = node('div', 'field mg-season-pick');
			const label = node('label', null, def.label);
			label.htmlFor = id;
			field.append(label, p.el);
			body.append(field);
			return p;
		};
		const meets = pick('meets', 'mg-season-meets'), perNight = pick('per_night', 'mg-season-per-night');
		mark();
		openCard(LABEL.format, body, () => {
			const changes = {};
			if (picked !== event.season_format) changes.season_format = picked;
			if (meets.value !== event.meets) changes.meets = meets.value;
			if (perNight.value !== event.per_night) changes.per_night = perNight.value;
			for (const [k, key] of [['meets', 'meets'], ['per_night', 'per_night']]) {
				const def = sched(key), n = k in changes ? changes[k] : event[k];
				if (!(Number.isInteger(n) && n >= def.min && n <= def.max)) { say(def.label + ' is a whole number from ' + def.min + ' to ' + def.max + '.'); return false; }
			}
			if (!Object.keys(changes).length) return true;
			return commit(changes, cardEls.status);
		});
	}

	// Details (new-ui.md §5.3, "Banner's empty space"), for everybody: what the
	// season is, in rows; the notes from whoever runs it, who writes them on a
	// screen of their own; Rules, the whole written document
	function leagueDetailsPage() {
		const page = div(''), rows = node('dl', 'mg-facts');
		const win = ruleWords(ruleOfEvent());
		[
			['League', event.name],
			['Season', event.season],
			['When', seasonLine() || 'Not set yet'],
			['Where', event.venues.length ? event.venues.map((v) => v.name).join(', ') : 'Not set yet'],
			['Format', SEASON_FORMAT[event.season_format].name + (event.season_format === 'fixed' ? ' · each pair meets ' + (event.meets === 1 ? 'once' : event.meets + ' times') : '')],
			['Win condition', win.main + (win.more ? ' · ' + win.more : '')],
			['Discipline', TDCMatchDef.DISCIPLINE[event.discipline] || event.discipline],
			['Team size', vs(event.team_size)],
			['Entries', LEAGUE_ENTRY[LEAGUE_MODE_KEY[event.entry_mode]] || event.entry_mode],
			['Status', SEASON_WORDS[statusNow()] || statusNow()]
		].forEach(([k, v]) => rows.append(node('dt', '', k), node('dd', '', v)));
		page.append(rows);
		if (event.notes) {
			page.append(node('p', 'mg-add-head', 'Notes from whoever runs it'));
			const notes = node('p', 'mg-notes-text', event.notes);
			page.append(notes);
		}
		if (RUNS && !viewing) page.append(openRow('Notes', event.notes ? 'Shown under the banner' : 'None yet. Shown under the banner once written', () => turnCard('Notes', notesPage(), 1), 'mg-notes-open'));
		page.append(openRow('Rules', 'The whole rules document', () => turnCard('Rules', leagueRulesPage(), 1), 'mg-rules-open'), championshipRow());
		return page;
	}
	// The notes, written by whoever runs it (tdc_set_league_season_notes): a
	// definition, so kept on Save, then back to Details
	const NOTES_MAX = 2000;
	function notesPage() {
		const page = div('<div class="field"><label for="mg-notes-in">Notes from whoever runs it</label>' +
			'<textarea id="mg-notes-in" rows="5" maxlength="' + NOTES_MAX + '" autocomplete="off"></textarea>' +
			'<div class="hint">Shown to everybody under the banner, and here. Leave it empty for no note.</div></div>');
		const input = page.querySelector('textarea');
		input.value = event.notes || '';
		const back = () => turnCard('Details', leagueDetailsPage(), -1);
		page.tdcBack = back;
		page.tdcSave = () => {
			const text = input.value.trim();
			if (text.length > NOTES_MAX) { TDC.status(cardEls.status, 'Notes can be ' + NOTES_MAX.toLocaleString('en') + ' characters at most.', ''); return false; }
			if (text === (event.notes || '')) { back(); return false; }
			return commit({ notes: text }, cardEls.status).then((ok) => {
				if (!ok) return false;
				back();
				TDC.status(cardEls.status, text ? 'Notes saved.' : 'Notes cleared.', 'success');
				return false;   // the card stays, back on Details
			});
		};
		return page;
	}
	// The Rules screen (new-ui.md §5.3; the live Rules tab and Settings › League):
	// the league's own document, a PDF opened in a new tab through a link made
	// on the tap (signed in; a stranger is asked to sign in), then the written
	// rules unless the league hides them, then who to ask. For whoever may
	// manage the league: Upload or Replace the PDF, Remove, and Show the
	// generated rules, each kept at once as on Settings (tdc_set_league_document,
	// tdc_set_league_show_rules; the file in league-documents/<league id>/)
	const DOC_BUCKET = 'league-documents', DOC_MAX_BYTES = 5 * 1024 * 1024;
	function leagueRulesPage() {
		const page = div('<div class="mg-rules-doc"><div class="mg-league-doc"></div><div class="mg-rules-intro"></div><div class="mg-rules-body"></div><h3 class="mg-add-head">Who runs it</h3><div class="mg-rules-people"></div></div>');
		page.tdcBack = () => turnCard('Details', leagueDetailsPage(), -1);
		const docBox = page.querySelector('.mg-league-doc'), intro = page.querySelector('.mg-rules-intro'), body = page.querySelector('.mg-rules-body');
		const leagueId = VIEW.series.series_id, mayEdit = LG.may_manage && !asPlayer && !viewing;
		const said = (text, kind) => TDC.status(cardEls.status, text, kind || '');
		function drawRules() {
			intro.replaceChildren();
			body.replaceChildren();
			if (!LG.show_rules && LG.has_document) return;   // hidden only while there is a document to read instead
			const doc = TDCLeagueRulesSheet.build({ league: event.name || 'this league', season: event.season || 'this season',
				rules: Object.assign({}, DR, (VIEW && VIEW.competition && VIEW.competition.rules) || {}), reserves: event.max_reserves });
			intro.replaceChildren(...doc.intro);
			body.replaceChildren(...doc.body);
		}
		async function openDocument() {
			// The tab is opened before the wait, or a phone blocks it as a pop-up
			const tab = window.open('', '_blank');
			if (tab) tab.opener = null;
			const { data, error } = await supabaseClient.storage.from(DOC_BUCKET).createSignedUrl(LG.document_path, 300);
			if (error) { if (tab) tab.close(); TDC.showSupabaseError(AREA, error, cardEls.status); return; }
			if (tab) tab.location.replace(data.signedUrl); else location.href = data.signedUrl;
		}
		const isPdf = async (file) => String.fromCharCode(...new Uint8Array(await file.slice(0, 5).arrayBuffer())) === '%PDF-';
		// Anything in the folder that is not the current document: left by an
		// upload that failed half way, and it would use up the folder's one spare place
		async function clearLeftovers() {
			const { data, error } = await supabaseClient.storage.from(DOC_BUCKET).list(leagueId);
			if (error) throw error;
			const extra = (data || []).map((f) => leagueId + '/' + f.name).filter((p) => p !== LG.document_path);
			if (extra.length) { const { error: delErr } = await supabaseClient.storage.from(DOC_BUCKET).remove(extra); if (delErr) throw delErr; }
		}
		function drawDocument() {
			const parts = [];
			if (LG.has_document) {
				const link = node('a', 'lr-document-link mg-league-doc-link', SIGNED_IN ? 'League document' : 'Sign in to read the league document');
				if (SIGNED_IN) {
					link.href = '#';
					link.addEventListener('click', (e) => { e.preventDefault(); TDC.busy(link, openDocument(), cardEls.status); });
					parts.push(link, node('p', 'hint', 'A PDF from whoever runs this league. It opens in a new tab.'));
				} else {
					link.href = '/accounts/?next=' + encodeURIComponent(location.pathname + location.search);
					parts.push(link);
				}
			}
			if (mayEdit) {
				const tools = div('<p class="mg-add-head">The league’s document</p><p class="hint mg-league-doc-state"></p>' +
					'<div class="mg-card-row"><button type="button" class="btn btn-secondary btn-sm mg-league-doc-choose"></button>' +
					'<button type="button" class="btn btn-danger btn-sm mg-league-doc-remove">Remove</button></div>' +
					'<input type="file" accept="application/pdf,.pdf" hidden>' +
					'<div class="field field-beside mg-league-doc-rules"><label for="mg-doc-show-rules">Show the generated rules</label><input type="checkbox" id="mg-doc-show-rules"></div>' +
					'<div class="hint">One PDF, 5 MB at most. With a document, the written rules below can be hidden; the document and who runs it stay.</div>');
				tools.className = 'mg-add-box mg-league-doc-tools';
				const choose = tools.querySelector('.mg-league-doc-choose'), remove = tools.querySelector('.mg-league-doc-remove'), file = tools.querySelector('input[type=file]');
				const showBox = tools.querySelector('#mg-doc-show-rules');
				tools.querySelector('.mg-league-doc-state').textContent = LG.document_path ? 'A document is uploaded.' : 'No document yet.';
				choose.textContent = LG.document_path ? 'Replace the PDF' : 'Upload a PDF';
				remove.hidden = !LG.document_path;
				tools.querySelector('.mg-league-doc-rules').hidden = !LG.document_path;
				showBox.checked = LG.show_rules;
				choose.addEventListener('click', () => file.click());
				// Each kept at once, straight to the league's own functions (not the
				// season's: write() is not used, so the page is read again here)
				const after = async (text) => { await refresh(cardEls.status); TDC.cardResize(cardDlg, () => { drawDocument(); drawRules(); }); said(text, 'success'); };
				file.addEventListener('change', () => {
					const f = file.files[0];
					file.value = '';
					if (!f) return;
					TDC.busy(choose, (async () => {
						said('');
						if (f.size > DOC_MAX_BYTES) { said('That file is over 5 MB.', 'error'); return; }
						if (!(await isPdf(f))) { said('That file is not a PDF.', 'error'); return; }
						try {
							await clearLeftovers();
							const path = leagueId + '/' + crypto.randomUUID() + '.pdf';
							const up = await supabaseClient.storage.from(DOC_BUCKET).upload(path, f, { contentType: 'application/pdf', upsert: false });
							if (up.error) { TDC.showSupabaseError(AREA, up.error, cardEls.status); return; }
							const { data: old, error } = await rpc('tdc_set_league_document', { p_league_id: leagueId, p_path: path });
							if (error) { await supabaseClient.storage.from(DOC_BUCKET).remove([path]); TDC.showSupabaseError(AREA, error, cardEls.status); return; }
							if (old) { const { error: delErr } = await supabaseClient.storage.from(DOC_BUCKET).remove([old]); if (delErr) console.error('[' + AREA + '] the old document could not be deleted; it only takes up room.', delErr); }
							await after('Document saved.');
						} catch (err) { TDC.error(AREA, 'the document could not be saved.', err, cardEls.status); }
					})(), cardEls.status);
				});
				remove.addEventListener('click', () => TDC.busy(remove, (async () => {
					if (!confirm('Remove the league document?\n\nPlayers can no longer open it, and the generated rules show again.')) return;
					said('');
					try {
						const { data: old, error } = await rpc('tdc_set_league_document', { p_league_id: leagueId, p_path: null });
						if (error) { TDC.showSupabaseError(AREA, error, cardEls.status); return; }
						if (old) { const { error: delErr } = await supabaseClient.storage.from(DOC_BUCKET).remove([old]); if (delErr) console.error('[' + AREA + '] the document’s file could not be deleted; it only takes up room.', delErr); }
						await after('Document removed.');
					} catch (err) { TDC.error(AREA, 'the document could not be removed.', err, cardEls.status); }
				})(), cardEls.status));
				showBox.addEventListener('change', () => TDC.busy(showBox, (async () => {
					const wanted = showBox.checked;
					const { error } = await rpc('tdc_set_league_show_rules', { p_league_id: leagueId, p_show: wanted });
					if (error) { showBox.checked = !wanted; TDC.showSupabaseError(AREA, error, cardEls.status); return; }
					await after(wanted ? 'The generated rules show.' : 'The generated rules are hidden.');
				})(), cardEls.status));
				parts.push(tools);
			}
			docBox.replaceChildren(...parts);
		}
		drawDocument();
		drawRules();
		const people = event.officials.filter((o) => roleName(o) === ROLE_NAME.director);
		TDCRulesDoc.contact(page.querySelector('.mg-rules-people'), people.length ? people : event.officials);
		return page;
	}

	// The player's own buttons (new-ui.md §5.4, "The entry button's states"),
	// as the Season tab offers them: Join this league where players may put
	// their own name down (tdc_league_show_interest decides whether that is a
	// name down or straight in), Withdraw while only a name is down
	// (tdc_withdraw_league_entry), once in the league Confirm you are playing
	// and I am not playing (tdc_confirm_league_entry, tdc_unconfirm_league_entry),
	// and on a team I am away for a while and I am back
	// (tdc_set_team_player_active; not in a singles league, where only whoever
	// runs it marks a player away). Under them, where you stand
	function leagueEntryRow() {
		const box = node('div', 'mg-enter-box');
		const mine = (VIEW && VIEW.me) || {}, st = mine.status || null, mode = event.entry_mode, teams = event.team_size > 1;
		if (viewing || (!st && mode === 'td_only')) { box.hidden = true; return box; }
		const button = (words, act, primary) => {
			const b = node('button', 'btn ' + (primary ? 'btn-primary' : 'btn-secondary') + ' mg-enter');
			b.type = 'button';
			b.dataset.act = act;
			b.append(node('span', 'mg-enter-word', words));
			b.addEventListener('click', () => leagueJoin(act, b));
			return b;
		};
		const list = [];
		let line = '';
		if (!st) list.push(button('Join this league', 'join', true));
		else if (st === 'withdrawn') {
			if (mode !== 'td_only') list.push(button('Join this league again', 'join', true));
			line = 'You withdrew from this league.' + (mode === 'td_only' ? ' Whoever runs it can add you back.' : '');
		} else if (st === 'interested') {
			list.push(button('Withdraw', 'withdraw', false));
			line = 'Your name is down. Whoever runs the league will let you in.';
		} else if (st === 'active') {
			if (!mine.confirmed_at) list.push(button('Confirm you are playing', 'confirm', true));
			else list.push(button('I am not playing', 'unconfirm', false));
			if (teams && mine.entity_id) list.push(button('I am away for a while', 'away', false));
			line = mine.confirmed_at ? 'You are in the league, and have said you are playing.' : 'You are in this league. Are you playing?';
		} else if (st === 'inactive') {
			if (teams && mine.entity_id) list.push(button('I am back', 'back', true));
			line = teams ? 'You are marked away.' : 'You are marked away. Whoever runs the league marks you back.';
		} else if (st === 'suspended') line = 'Your place in this league has been suspended. Speak to whoever runs it.';
		else throw new Error('your place in the league is "' + st + '", which the page has no words for.');
		box.append(...list);
		if (line) box.append(node('p', 'hint mg-enter-line', line));
		return box;
	}
	function leagueJoin(act, onBox) {
		if (!me) {
			try { sessionStorage.setItem(ENTER_STORE, act); }
			catch (e) { TDC.error(AREA, 'what you pressed could not be kept in this browser, so press it again once signed in.', e, statusEl); }
			TDC.requireSession(AREA);
			return;
		}
		const id = { p_league_season_id: CID }, mine = (VIEW && VIEW.me) || {};
		const team = () => ({ p_team_id: mine.entity_id, p_player_id: me.player_id });
		const RUN = {
			join: () => rpc('tdc_league_show_interest', id),
			withdraw: () => rpc('tdc_withdraw_league_entry', id),
			confirm: () => rpc('tdc_confirm_league_entry', id),
			unconfirm: () => rpc('tdc_unconfirm_league_entry', id),
			away: () => rpc('tdc_set_team_player_active', Object.assign(team(), { p_active: false })),
			back: () => rpc('tdc_set_team_player_active', Object.assign(team(), { p_active: true }))
		};
		if (!RUN[act]) { TDC.error(AREA, 'the page has nothing to do for "' + act + '".', null, statusEl); return; }
		TDC.busy(onBox, (async () => {
			const { data, error } = await RUN[act]();
			if (error) { TDC.showSupabaseError(AREA, error, statusEl); return; }
			const said = { join: data === 'active' ? 'You are in the league.' : 'Your name is down.', withdraw: 'You withdrew.', confirm: 'You have said you are playing.',
				unconfirm: 'You have said you are not playing.', away: 'You are marked away.', back: 'You are back.' }[act];
			if (!(await refresh(statusEl))) return;
			// tdc_league_show_interest returns 'active' for a player whose team filled meanwhile too: back in, on no team
			const now = (VIEW && VIEW.me) || {};
			if (act === 'join' && data === 'active' && event.team_size > 1 && now.status === 'active' && !now.entity_id) {
				const was = (LG.teamList || []).find((t) => t.team_id === mine.entity_id);
				TDC.status(statusEl, (was ? was.name : 'The team') + ' is full, so you are back in the league without a team. A captain can claim you.', 'success');
			} else TDC.status(statusEl, said, 'success');
		})(), statusEl);
	}

	// The standings (new-ui.md §5.3): individual rankings, each player's counts
	// from the league's own read, ranked by the season's own columns
	// (TDCStandings.rank, as the Standings tab). A player away is grey, at the
	// foot as a tournament's knocked out are, and gone with Active only
	function leagueStandingsView(asList) {
		// A team league's two tables: Individual (its players', a table) and Team
		if (teamLeague()) { if (!asList) return leagueTeamStandings(); asList = false; }
		const cols = standingsSet().columns;
		const listed = [...LG.stats].filter(([k]) => entryByKey(k)).map(([k, stats]) => ({ k, name: entryName(entryByKey(k)), out: !!entryByKey(k).away, stats }))
			.filter((x) => !(activePlayersOnly && x.out));
		const ranked = TDCStandings.rank(listed, cols);
		const rows = ranked.filter((r) => !r.out).concat(ranked.filter((r) => r.out));
		return standingsDrawn(rows, cols, (r) => (r.out ? ['is-out', ', away'] : ['is-in', '']), asList);
	}

	// The Entries card for a league (new-ui.md §5.3, "Players card"; one card for
	// both lists since 15 Dec, as a tournament's): the places at its head, then
	// everybody in the order they entered, a tap on one sliding to their screen,
	// the quick buttons beside them, the withdrawn and the suspended grey; a team
	// league's teams first, under them whoever is on none (leagueTeamGroups).
	// Then adding, accounts only (a league takes no walk-in):
	// tdc_search_league_players, a tap on a result putting them on it at once,
	// Interested (tdc_add_league_entrant). It ends with its Entry settings
	function leagueListPage() {
		const page = div('<div class="mg-places-head"></div><div class="mg-entry-rows"></div><div class="mg-add-box">' +
			'<div class="field mg-add"><label for="mg-entry-search">Add a player</label>' +
			'<div class="mg-add-row is-alone"><input type="search" id="mg-entry-search" autocomplete="off" maxlength="100" placeholder="Search by name"></div>' +
			'<div class="player-pick"><div class="pick-results"></div></div>' +
			'<div class="hint">Players with an account only: a league takes no walk-ins.</div></div></div>');
		const rows = page.querySelector('.mg-entry-rows'), search = page.querySelector('#mg-entry-search'), results = page.querySelector('.pick-results');
		const row = (e) => {
			const sub = personSub(e, e.status === 'suspended' ? SUSPENDED : '', e.away ? 'Away' : '', teamLeague() && e.status === 'confirmed' ? 'Waiting for a team' : '');
			const b = personRow('button', face(e.avatar_path, e.display_name), e.display_name, sub);
			b.addEventListener('click', () => turnCard(STATUS_NAME[e.status] || SUSPENDED, leaguePersonPage(e.key), 1));
			return entryLine(e, b, () => TDC.cardResize(cardDlg, drawRows));
		};
		function drawRows() {
			const people = everyEntry(), mine = node('div', 'mg-entry-group');
			if (people.length) mine.append(...people.map(row));
			else mine.append(node('p', 'muted mg-entry-none', 'Nobody yet.'));
			rows.replaceChildren(...(teamLeague() ? leagueTeamGroups(row, drawRows) : [mine]));
			page.querySelector('.mg-places-head').replaceChildren(placesMeter(null, (e) => showEntry(e)));
		}
		const WHERE = { active: 'In the league', inactive: 'In the league, away', interested: 'Name down', withdrawn: 'Withdrawn', suspended: 'Suspended' };
		let adding = false;
		const { reset } = TDCParts.search({
			input: search, results, none: 'Nobody by that name with an account.',
			find: async (typed) => ((await call('tdc_search_league_players', { p_league_season_id: CID, p_query: typed, p_limit: 20 })) || []).map((p) => ({
				pic: face(p.avatar_path, p.display_name), name: p.display_name,
				sub: under(p, WHERE[p.entrant_status]), value: p })),
			onPick: (p) => {
				if (p.entrant_status) { TDC.status(cardEls.status, p.display_name + ' is already here: ' + (WHERE[p.entrant_status] || p.entrant_status).toLowerCase() + '.', ''); return; }
				if (adding) return;   // tapped twice while the first is kept
				adding = true;
				TDC.busy(TDC.tapped() || page.querySelector('.mg-add-row'), (async () => {   // on the result tapped (UV, 9 Dec)
					if (!(await write(cardEls.status, () => call('tdc_add_league_entrant', { p_league_season_id: CID, p_player_id: p.id, p_status: 'interested' })))) return;
					TDC.status(cardEls.status, '', '');
					reset();
					TDC.cardResize(cardDlg, drawRows);
					search.focus();
				})().finally(() => { adding = false; }), cardEls.status);
			},
			onError: (e) => TDC.showSupabaseError(AREA, e, cardEls.status)
		});
		drawRows();
		if (!RUNS) { rows.remove(); page.querySelectorAll('.mg-add-box').forEach((b) => b.remove()); }   // no rows, nothing to add with (listCard)
		page.append(openRow('Entry settings', leagueEntrySummary(), () => turnCard('Entry settings', leagueEntrySettingsPage(), 1)));
		return page;
	}

	// A league's entry settings (new-ui.md §5.3; the Manage tab's "How players
	// get in"), on their own screen with their Save: how players get in,
	// Show players' names and faces, and Paid also confirms
	// (new-ui.md §7 item 1: the season's own switch, so it is undone by
	// turning it off). The maximum, the fee and who pays are not a league's
	// yet: today's league functions keep none (new-ui.md §9)
	const leagueEntrySummary = () => [LEAGUE_ENTRY[LEAGUE_MODE_KEY[event.entry_mode]] || event.entry_mode,
		event.paid_confirms ? 'Paid confirms' : ''].filter(Boolean).join(' · ');
	// A part, as a tournament's (entryPart): on its screen from the Entries card
	// and on the Players card (leagueTeamSizeCard)
	function leagueEntryPart() {
		const page = div('<div class="field"><label for="mg-set-mode">Entries</label><select id="mg-set-mode"></select><div class="hint mg-set-mode-hint"></div></div>' +
			'<div class="field"><label for="mg-set-faces">Show players’ names and faces</label><input type="checkbox" id="mg-set-faces">' +
			'<div class="hint">For people not signed in, while Visible to public is on (the Status card). Off, the standings show only display names and rank.</div></div>' +
			'<div class="field"><label for="mg-set-paid">Paid also confirms</label><input type="checkbox" id="mg-set-paid">' +
			'<div class="hint">Ticking somebody as paid puts them in the league. Leave this off if you confirm on something other than payment.</div></div>');
		page.className = 'mg-entry-set';
		const q = (c) => page.querySelector(c);
		const mode = q('#mg-set-mode'), hint = q('.mg-set-mode-hint'), faces = q('#mg-set-faces'), paid = q('#mg-set-paid');
		const now = LEAGUE_MODE_KEY[event.entry_mode] || 'ld_only';
		mode.append(...Object.entries(LEAGUE_ENTRY).map(([key, name]) => new Option(name, key, false, key === now)));
		// A public league is on everyone's list however players get in (UV, 11 Dec)
		const showHint = () => { hint.textContent = LEAGUE_ENTRY_HINT[mode.value] || ''; };
		mode.addEventListener('change', showHint);
		faces.checked = !!event.shows_players;
		paid.checked = !!event.paid_confirms;
		showHint();
		const wrong = () => (LEAGUE_ENTRY[mode.value] ? '' : 'Choose how players get in.');
		const changesOf = () => {
			const changes = {}, pageMode = Object.keys(LEAGUE_MODE_KEY).find((k) => LEAGUE_MODE_KEY[k] === mode.value);
			if (pageMode !== event.entry_mode) changes.entry_mode = pageMode;
			if (faces.checked !== !!event.shows_players) changes.shows_players = faces.checked;
			if (paid.checked !== !!event.paid_confirms) changes.paid_confirms = paid.checked;
			return changes;
		};
		return { page, wrong, changes: changesOf };
	}
	function leagueEntrySettingsPage() {
		const part = leagueEntryPart(), page = part.page;
		const back = () => turnCard(ENTRIES, leagueListPage(), -1);
		page.tdcBack = back;
		page.tdcSave = () => {
			const why = part.wrong(), changes = part.changes();
			if (why) { TDC.status(cardEls.status, why, ''); return false; }
			if (!Object.keys(changes).length) { back(); return false; }
			return commit(changes, cardEls.status).then((ok) => {
				if (!ok) return false;
				back();
				TDC.status(cardEls.status, 'Entry settings saved.', 'success');
				return false;   // the card stays, back on its list
			});
		};
		return page;
	}

	// A player's screen in a league (new-ui.md §5.3, §3.9; TDCPerson): the
	// picture with the rating, the names, the star, then the Director's
	// section, each control kept at once: Paid (tdc_set_league_entrant; with
	// the season's Paid also confirms on, the database puts a name down in the
	// league), the moves between the lists and Withdraw, Remove
	// (tdc_remove_league_entrant, asked first); and in a team league Away, a
	// switch (today's functions keep away with no date: new-ui.md §9), and
	// Suspend or Lift the suspension (tdc_set_league_entrants_status;
	// suspending asks first, as Manage does). Titled with the list they are on
	function leaguePersonPage(key, teamId) {
		const p = entryByKey(key);
		const page = div('');
		const starBox = node('div', 'mg-player-star'), controls = node('div', 'mg-entry-controls');
		const head = TDCPerson.head({ display_name: p.display_name, full_name: personSub(p), avatar_path: p.avatar_path, rating: ratingText(p.rating), walk_in: false });
		page.append(head, starBox, controls);   // as the tournament's player screen: the star, then the controls
		// Back to the list they were opened from, or to the team's screen (teamId)
		const back = () => (teamId && teamById(teamId) ? turnCard(teamById(teamId).name, leagueTeamPage(teamId, true), -1) : turnCard(ENTRIES, leagueListPage(), -1));
		page.tdcBack = back;
		const one = { p_entrant_ids: [key] };
		const ACT = {
			paid: (on) => call('tdc_set_league_entrant', { p_entrant_id: key, p_paid: !!on }),
			away: (on) => call('tdc_set_league_entrant', { p_entrant_id: key, p_status: on ? 'inactive' : 'active' }),
			confirmed: () => call('tdc_set_league_entrants_status', Object.assign({ p_status: 'active' }, one)),
			interested: () => call('tdc_set_league_entrants_status', Object.assign({ p_status: 'interested' }, one)),
			withdraw: () => call('tdc_set_league_entrant', { p_entrant_id: key, p_status: 'withdrawn' }),
			suspend: () => call('tdc_set_league_entrants_status', Object.assign({ p_status: 'suspended' }, one)),
			lift: () => call('tdc_set_league_entrants_status', Object.assign({ p_status: 'active' }, one)),
			remove: () => call('tdc_remove_league_entrant', { p_entrant_id: key }),
			captain: (on) => call('tdc_team_set_captain', { p_team_id: entryByKey(key).team_id, p_player_id: p.player_id, p_is_captain: !!on })
		};
		function draw() {
			const e = entryByKey(key);
			if (!e) return;
			const raw = e.league_status, inLeague = raw === 'active' || raw === 'inactive';
			const moves = [];
			if (raw === 'interested' || raw === 'withdrawn') moves.push({ key: 'confirmed', words: 'Move to ' + STATUS_NAME.confirmed });
			if (inLeague || raw === 'withdrawn') moves.push({ key: 'interested', words: 'Move to ' + STATUS_NAME.interested });
			if (raw !== 'withdrawn' && raw !== 'suspended') moves.push({ key: 'withdraw', words: 'Withdraw' });
			// Away and Suspend in a team league only: today's database keeps neither for
			// a singles league's player ("an entry is interested, in or withdrawn";
			// new-ui.md §9), and no new rule is built for it here
			const teams = event.team_size > 1;
			// In a team league: Move to a team (their team's name on the row), and the
			// Captain section, their seat on their team as squares and the Captain switch
			const myTeam = teams && e.team_id ? teamById(e.team_id) : null, seat = myTeam ? myTeam.members.findIndex((m) => m.player_id === e.player_id) + 1 : 0;
			const sections = TDCPerson.sections({ director: { paid: e.paid, moves, league: { away: teams && inLeague ? raw === 'inactive' : null, suspended: raw === 'suspended', suspend: teams,
				team: teams && inLeague ? (myTeam ? myTeam.name : '') : false } },
				captain: myTeam && seat ? { team: myTeam.name, seat, seats: event.team_size, reserves: Math.max(0, teamRoom(myTeam) - event.team_size), filled: myTeam.members.length, captain: !!myTeam.members[seat - 1].captain } : null },
				(role, action, value) => act(action, value));
			controls.replaceChildren(...sections);
			cardEls.title.textContent = STATUS_NAME[e.status] || SUSPENDED;
		}
		function act(action, value) {
			const e = entryByKey(key), name = e ? e.display_name : 'This player';
			if (action === 'team') { turnCard('Move to a team', leagueMoveTeamPage(key, teamId), 1); return; }
			if (action === 'seat') { if (e && e.team_id && teamById(e.team_id)) turnCard(teamById(e.team_id).name, leagueTeamPage(e.team_id, true), 1); return; }
			let run = action === 'suspend' && e && e.league_status === 'suspended' ? 'lift' : action;
			if (!ACT[run]) { TDC.error(AREA, 'the person screen has no control for "' + action + '" in a league.', null, cardEls.status); return; }
			if (run === 'suspend' && !confirm('Suspend ' + name + '?\n\nThey come off their team and lose their place until you put them back.')) return;
			if (run === 'remove' && !confirm('Take ' + name + ' out of this league?\n\nTo keep them on the list but out of the league, withdraw them instead.')) { return; }
			const wasList = e ? e.status : null;
			TDC.busy(TDC.tapped() || controls, (async () => {   // on the button pressed (UV, 9 Dec)
				const ok = await write(cardEls.status, () => ACT[run](value));
				if (!ok) { draw(); return; }   // the switches put back as the database has them
				if (run === 'remove') { back(); return; }
				const now = entryByKey(key);
				if (!now) { back(); return; }
				TDC.cardResize(cardDlg, draw);
				const moved = now.status !== wasList;
				const SAID = {
					paid: value ? name + ' is marked paid' + (moved ? ', so moved to ' + STATUS_NAME.confirmed + '.' : '.') : 'Paid taken off ' + name + '.',
					away: value ? name + ' is away.' : name + ' is back.', captain: name + (value ? ' is a captain.' : ' is no longer a captain.'),
					confirmed: name + ' moved to ' + STATUS_NAME.confirmed + '.', interested: name + ' moved to ' + STATUS_NAME.interested + '.',
					withdraw: name + ' withdrew.', suspend: name + ' is suspended.', lift: 'The suspension is lifted: ' + name + ' is in the league again.'
				};
				TDC.status(cardEls.status, SAID[run] || '', 'success');
			})(), cardEls.status);
		}
		// The screen's controls drawn once it is the card's (the title is the card's own)
		setTimeout(draw, 0);
		TDC.busy(starBox, (async () => {
			const profile = await profileOf(p.player_id);
			const badge = head.querySelector('.mg-player-badge'), r = ratingText(ratingOf(profile));
			if (badge) { badge.textContent = r || '–'; badge.setAttribute('aria-label', r ? 'Rating ' + r + ' out of 10' : 'No rating'); }
			const { svg } = TDCStar.draw('Star for ' + p.display_name, [{ counts: starCounts(profile), adjusted: true, cls: profile.player.is_me ? '' : 'star-cream' }], STAR_SET, STAR_SPOKES, { stats: true });
			starBox.replaceChildren(svg);
		})().catch((e) => TDC.error(AREA, 'the player\'s star could not be read.', e, cardEls.status)), cardEls.status);
		return page;
	}

	/* ---------- Team leagues, and the two other season formats (docs/design/new-ui.md §5.2, §5.8; 7 Dec) ----------
	   A team league (team size 2 or more) shows its teams where a singles
	   league shows its players: the Confirmed list is the teams, each with its
	   players' names under it, then whoever is in the league on no team yet;
	   a tap on a team opens its screen. The view switch's other two stops are
	   the two tables, Individual and Team (Claude's: three stops, the grid of
	   faces giving way to the second table).

	   The team screen is the tournament's own team screen (teamPage: the
	   picture, the name, ordered rows with the drag handle, the Captain switch,
	   the cross), on the league's functions and kept at once: the rows' order
	   is the seats (tdc_set_team_order; the first team-size seats play, the
	   rest are reserves, shown by the squares), a captain named or unnamed
	   (tdc_team_set_captain), a player put on or taken off (tdc_team_claim_player,
	   tdc_team_release_player), the name (tdc_update_team) and the picture
	   (tdc_set_team_picture). Its captain may do all of it and so may whoever
	   runs the league; the database decides (private.tdc_can_control_team).

	   Nights are tournaments: a night's draw is a tournament of its own, tied
	   to the night (tdc_open_league_night_draw), opened from Run the night and
	   from the line under the night strip; it is drawn and run on the
	   tournament page itself, which says the way back. Made on the night: Run
	   the night's Who's here and Pair them (tdc_pair_league_night). Who is here
	   is kept in this browser for the night, never in the database. */
	const teamLeague = () => LEAGUE && event.team_size > 1;
	const TEAM_RULE_KEYS = ['team_size', 'lineup_cutoff_hours', 'strict_frame_order', 'rotation'];   // the league's rules the Team size card keeps (rulesWith)
	const TEAM_VIEW_NAME = { entries: 'Entries', players: 'Individual', standings: 'Team' };
	const viewName = (key) => (teamLeague() ? TEAM_VIEW_NAME[key] : teamTournament() ? (key === 'standings' ? teamWord() : TEAM_VIEW_NAME[key]) : VIEWS.find(([k]) => k === key)[1]);
	const teamTableShown = () => teamLeague() && viewNow() === 'standings';
	const teamById = (id) => ((LEAGUE && LG.teamList) || []).find((t) => t.team_id === id) || null;
	// A team league's Confirmed list on the page: its teams, then whoever is in the league on no team yet
	const leagueTeamRows = () => (LG.teamList || []).concat(listOf('confirmed').filter((e) => !e.team_id));
	const teamRoom = (t) => (Number.isInteger(t.team_limit) ? t.team_limit : event.team_size + (event.max_reserves || 0));
	function seatsSaid(t) {
		const caps = t.members.filter((m) => m.captain).map((m) => m.display_name);
		return t.members.length + ' of ' + teamRoom(t) + (t.members.length ? ' · ' + (caps.length ? 'Captain ' + caps.join(', ') : 'No captain') : '');
	}
	// The teams as the page holds them (LG.teamList): signed in, each with its
	// members in seat order (tdc_league_team_rosters); signed out, the teams
	// the public standings name. A fixture's side takes its team's picture.
	function layTeams(rosters, standingTeams) {
		const byPlayer = new Map(event.entries.filter((e) => e.player_id).map((e) => [e.player_id, e]));
		const made = (id, name, path, more) => Object.assign({ key: 't:' + id, kind: 'team', team_id: id, name: name || 'Team', picture_path: path || null,
			picture: path ? TDC.pictureUrl('team-pictures', path) : null, status: 'confirmed', members: [], team_limit: null, may_control: false }, more);
		LG.teamList = rosters.length
			? rosters.map((t) => made(t.team_id, t.name, t.picture_path, { team_limit: t.team_limit, may_control: !!t.may_control,
				members: (t.members || []).map((m) => Object.assign({}, byPlayer.get(m.player_id) || { key: 'p:' + m.player_id, kind: 'player', player_id: m.player_id, person_id: m.player_id, walk_in: false, rating: null },
					{ display_name: m.display_name || 'Player', full_name: m.full_name || null, avatar_path: m.avatar_path || null, captain: !!m.is_captain, away: m.status === 'inactive' })) }))
			: standingTeams.map((t) => made(t.team_id, t.name, t.picture_path));
		for (const t of LG.teamList) {
			const side = LG.sides.get(t.key);
			if (side) Object.assign(side, { display_name: t.name, picture: t.picture, team_side: true });
			else LG.sides.set(t.key, { key: t.key, kind: 'player', player_id: null, person_id: null, walk_in: false, display_name: t.name, full_name: null,
				avatar_path: null, rating: null, status: 'side', team_id: t.team_id, picture: t.picture, team_side: true });
		}
	}
	// A write on a team by its captain, who does not run the league (write()
	// is whoever runs it's): the team's own functions decide who may, then the
	// page is read again as after every write
	async function teamWrite(statusTo, run) {
		if (RUNS) return write(statusTo, run);
		if (viewing) { TDC.status(statusTo, 'This is an earlier season, shown as it was. Go back to the current one to change anything.', ''); return false; }
		try { await run(); }
		catch (e) {
			TDC.showSupabaseError(AREA, e, statusTo);
			await refresh(null, 'refused');   // whatever did go through is shown
			return false;
		}
		return refresh(statusTo);
	}
	// The Entries card's rows in a team league: the teams, then everybody on
	// none, whatever their status, in the order they entered, then a new team by
	// its name (tdc_create_team: whoever runs it)
	function leagueTeamGroups(rowOf, redraw) {
		const groups = [], teams = node('div', 'mg-entry-group');
		teams.dataset.group = 'teams';
		for (const t of LG.teamList || []) {
			const b = personRow('button', teamFace(t), t.name, seatsSaid(t));
			b.dataset.team = t.team_id;
			b.addEventListener('click', () => turnCard(t.name, leagueTeamPage(t.team_id, true), 1));
			teams.append(b);
		}
		if (!(LG.teamList || []).length) teams.append(node('p', 'muted mg-entry-none', 'No teams yet.'));
		groups.push(teams);
		const loose = everyEntry().filter((e) => e.status !== 'confirmed' || !e.team_id);
		if (loose.length) {
			const g = node('div', 'mg-entry-group');
			g.dataset.group = 'waiting';
			g.append(node('p', 'mg-entry-group-name', 'On no team'), ...loose.map(rowOf));
			groups.push(g);
		}
		const add = div('<div class="field mg-add"><label for="mg-team-new">Add a team</label><div class="mg-add-row">' +
			'<input type="text" id="mg-team-new" maxlength="' + TEAM_NAME_MAX + '" autocomplete="off" placeholder="The team’s name">' +
			'<button type="button" class="btn btn-secondary btn-sm">Add</button></div></div>');
		add.className = 'mg-add-box mg-team-new';
		const input = add.querySelector('input'), go = add.querySelector('button');
		const make = () => {
			const name = input.value.trim();
			if (name.length < TEAM_NAME_MIN) { TDC.status(cardEls.status, 'A team’s name is ' + TEAM_NAME_MIN + ' to ' + TEAM_NAME_MAX + ' characters.', ''); return; }
			TDC.busy(go, write(cardEls.status, () => call('tdc_create_team', { p_league_season_id: CID, p_name: name })).then((ok) => {   // on Add (UV, 9 Dec)
				if (!ok) return;
				TDC.cardResize(cardDlg, redraw);
				TDC.status(cardEls.status, name + ' is a team. Tap it to add its players.', 'success');
			}), cardEls.status);
		};
		go.addEventListener('click', make);
		input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); make(); } });
		groups.push(add);
		return groups;
	}
	// A team's card, opened from its row on the page: for anybody signed in
	// (its players read it; its captain and whoever runs the league change it)
	function leagueTeamCard(teamId) {
		const t = teamById(teamId);
		if (!t || !SIGNED_IN) return;
		ensureCard();
		const page = leagueTeamPage(teamId, false);
		page.tdcFree = true;   // its own rule decides who may change it (may(): its captain, whoever runs the league)
		openCard(t.name, page, null);
	}
	// The team screen (new-ui.md §5.8). listed: opened from the
	// Entries card (Back goes there); not when it is a card of its own
	function leagueTeamPage(teamId, listed) {
		const page = div('<div class="mg-team-top"><button type="button" class="mg-team-face" data-no-dots></button></div>' +
			'<div class="field mg-team-name"><label for="mg-team-name">Name</label><input type="text" id="mg-team-name" maxlength="' + TEAM_NAME_MAX + '" autocomplete="off"></div>' +
			'<div class="mg-team-seats"></div><div class="mg-team-members"></div><div class="mg-team-foot"></div>');
		page.classList.add('mg-league-team');
		const q = (c) => page.querySelector(c);
		const team = () => teamById(teamId);
		if (!team()) { page.replaceChildren(node('p', 'mg-run-line', 'This team is no longer in the league.')); return page; }
		const mine = !!(VIEW.me && VIEW.me.entity_id === teamId);
		const may = () => { const t = team(); return !!t && t.may_control && !viewing && (RUNS || mine); };
		const backTo = listed ? () => turnCard(ENTRIES, leagueListPage(), -1) : null;
		if (backTo) page.tdcBack = backTo;
		const nameIn = q('#mg-team-name'), seats = q('.mg-team-seats'), members = q('.mg-team-members'), foot = q('.mg-team-foot'), picBtn = q('.mg-team-face');
		const again = () => {
			if (!team()) { if (backTo) backTo(); else TDC.cardClose(cardDlg); return; }
			TDC.cardResize(cardDlg, draw);
		};
		const keep = (on, run, said) => TDC.busy(on, teamWrite(cardEls.status, run).then((ok) => {
			again();
			if (ok && said) TDC.status(cardEls.status, said, 'success');
			return ok;
		}), cardEls.status);
		picBtn.addEventListener('click', () => { if (may()) turnCard('Picture', leagueTeamPicturePage(teamId, listed), 1); });
		nameIn.addEventListener('change', () => {
			const t = team(), v = nameIn.value.trim();
			if (!t || v === t.name) return;
			if (v.length < TEAM_NAME_MIN || v.length > TEAM_NAME_MAX) { TDC.status(cardEls.status, 'A team’s name is ' + TEAM_NAME_MIN + ' to ' + TEAM_NAME_MAX + ' characters.', ''); nameIn.value = t.name; return; }
			keep(q('.mg-team-name'), () => call('tdc_update_team', { p_team_id: teamId, p_name: v }), 'The team is now ' + v + '.');
		});
		nameIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); nameIn.blur(); } });
		// A row moved to another seat: the whole order kept (tdc_set_team_order)
		function move(at, to) {
			const t = team();
			if (!t || to < 0 || to >= t.members.length || to === at) return;
			const ids = t.members.map((m) => m.player_id);
			ids.splice(to, 0, ids.splice(at, 1)[0]);
			keep(members.querySelectorAll('.mg-member')[to] || members, () => call('tdc_set_team_order', { p_team_id: teamId, p_player_ids: ids })).then(() => {   // on the row moved (UV, 9 Dec)
				const handle = members.querySelectorAll('.mg-drag')[to];
				if (handle) handle.focus();
			});
		}
		function memberRow(t, m, i, edit) {
			const reserve = i >= event.team_size;
			const row = personRow('mg-official mg-member' + (reserve ? ' is-reserve' : ''), face(m.avatar_path, m.display_name), m.display_name,
				personSub(m, reserve ? 'Reserve' : '', m.away ? 'Away' : '', !edit && m.captain ? 'Captain' : ''));
			row.dataset.player = m.player_id;
			const number = node('span', 'mg-member-number', String(i + 1));
			if (!edit) { row.prepend(number); return row; }
			const handle = node('button', 'mg-drag');
			handle.type = 'button';
			handle.dataset.noDots = '';
			handle.setAttribute('aria-label', 'Move ' + m.display_name + ', seat ' + (i + 1) + ' (arrow keys)');
			handle.innerHTML = DRAG_DOTS;
			dragRows(members, move, handle, row, i);
			row.prepend(handle, number);
			// Whoever runs the league opens the player's own screen from their name
			if (RUNS && m.league_status) {
				const who = row.querySelector('.person');
				who.setAttribute('role', 'button');
				who.tabIndex = 0;
				who.classList.add('is-open');
				const open = () => turnCard(STATUS_NAME.confirmed, leaguePersonPage(m.key, teamId), 1);
				who.addEventListener('click', open);
				who.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
			}
			const capId = 'mg-cap-' + m.player_id;
			const cap = div('<label for="' + capId + '">Captain</label><input type="checkbox" id="' + capId + '">');
			cap.className = 'mg-captain';
			const capBox = cap.querySelector('input');
			capBox.checked = !!m.captain;
			capBox.addEventListener('change', () => keep(cap, () => call('tdc_team_set_captain', { p_team_id: teamId, p_player_id: m.player_id, p_is_captain: capBox.checked }),
				m.display_name + (capBox.checked ? ' is a captain.' : ' is no longer a captain.')));
			row.append(cap);
			const cross = TDCParts.cross('Take ' + m.display_name + ' off ' + t.name, () => keep(cross, () => call('tdc_team_release_player', { p_team_id: teamId, p_player_id: m.player_id }), m.display_name + ' is off ' + t.name + '.'));
			row.append(cross);
			return row;
		}
		// Under the rows. For whoever may change the team: those who asked to
		// join first (Add, or Decline), then those waiting for a team, a tap
		// putting them on it (new-ui.md §5.8). For a player in the league on no
		// team: Ask to join, or their request taken back. For whoever runs the
		// league: Delete the team.
		let footRun = 0;
		function drawFoot(t, edit) {
			const run = ++footRun;
			foot.replaceChildren();
			if (viewing) return;
			TDC.busy(foot, (async () => {
				const [asked, loose] = await Promise.all([rpc('tdc_team_join_requests', { p_league_season_id: CID }), edit ? rpc('tdc_league_unplaced', { p_league_season_id: CID }) : null]);
				if (run !== footRun) return;   // drawn again meanwhile
				const requests = must(asked, 'who has asked to join') || [], out = [];
				const pictureOf = (p) => p.avatar_path || (event.entries.find((x) => x.player_id === p.player_id) || {}).avatar_path || null;
				if (edit) {
					const here = requests.filter((r) => r.team_id === teamId), askedIds = new Set(here.map((r) => r.player_id));
					const waiting = (must(loose, 'who is waiting for a team') || []).filter((p) => !askedIds.has(p.player_id));
					const put = (on, p) => keep(on, () => call('tdc_team_claim_player', { p_team_id: teamId, p_player_id: p.player_id }), p.display_name + ' is on ' + t.name + '.');
					const box = div('<div class="field mg-add"><label for="mg-member-search">Add a player</label>' +
						'<input type="search" id="mg-member-search" autocomplete="off" maxlength="100" placeholder="Search by name"></div>' +
						'<div class="player-pick"><div class="pick-results"></div></div>');
					box.className = 'mg-add-box';
					const search = box.querySelector('input'), results = box.querySelector('.pick-results');
					const list = () => {
						const term = search.value.trim(), hits = new Set(TDCParts.matching([...here, ...waiting], term, (p) => [p.display_name, p.full_name])), hit = (p) => hits.has(p);
						const rows = [];
						const askedNow = here.filter(hit), waitingNow = waiting.filter(hit);
						if (askedNow.length) {
							rows.push(node('p', 'mg-entry-group-name', 'Asked to join'), ...askedNow.map((p) => {
								const row = personRow('mg-official mg-asked', face(pictureOf(p), p.display_name), p.display_name, under(p));
								row.dataset.player = p.player_id;
								row.append(actButton('btn-primary btn-sm', 'Add', () => put(row, p)),
									actButton('btn-secondary btn-sm', 'Decline', () => keep(row, () => call('tdc_decline_team_request', { p_team_id: teamId, p_player_id: p.player_id }), p.display_name + '’s request is declined.')));
								return row;
							}));
						}
						if (waitingNow.length) {
							rows.push(node('p', 'mg-entry-group-name', 'Waiting for a team'), ...waitingNow.map((p) => {
								const b = node('button', 'pick-result');
								b.type = 'button';
								b.dataset.noDots = '';
								b.dataset.player = p.player_id;
								b.append(TDCParts.person(face(pictureOf(p), p.display_name), p.display_name, under(p, 'In the league, on no team')));
								b.addEventListener('click', () => put(b, p));   // on the person tapped (UV, 9 Dec)
								return b;
							}));
						}
						results.replaceChildren(...(rows.length ? rows : [node('p', 'muted', term ? 'Nobody by that name is waiting for a team.' : 'Nobody is waiting for a team.')]));
					};
					search.addEventListener('input', () => TDC.cardResize(cardDlg, list));
					list();
					out.push(box);
				} else if (VIEW.me && VIEW.me.status === 'active' && !VIEW.me.entity_id && !CAN_RUN) {
					const asking = requests.some((r) => r.is_mine && r.team_id === teamId);
					const row = node('div', 'mg-run-actions');
					row.append(asking
						? actButton('btn-secondary', 'Take back my request', () => keep(row, () => call('tdc_cancel_team_request', { p_team_id: teamId }), 'Your request is taken back.'))
						: actButton('btn-primary', 'Ask to join', () => keep(row, () => call('tdc_request_team', { p_team_id: teamId }), 'You have asked to join ' + t.name + '. Its captain will see it here.')));
					out.push(row);
				}
				if (RUNS && !viewing) {
					// tdc_delete_team refuses a team with any player (away or withdrawn too) or any match: a team with players is not offered
					if (t.members.length) out.push(node('p', 'mg-run-line is-muted', 'Move its players to another team first, and the team can be deleted.'));
					else {
						const row = node('div', 'mg-run-actions');
						row.append(actButton('btn-danger btn-sm', 'Delete the team', async () => {
							if (!confirm('Delete ' + t.name + '?\n\nIt has no players.')) return;
							if (!(await write(cardEls.status, () => call('tdc_delete_team', { p_team_id: teamId })))) return;
							if (backTo) backTo(); else TDC.cardClose(cardDlg);
						}));
						out.push(row);
					}
				}
				TDC.cardResize(cardDlg, () => foot.replaceChildren(...out));
			})().catch((e) => TDC.error(AREA, 'who is waiting for a team could not be read.', e, cardEls.status)), cardEls.status);
		}
		function draw() {
			const t = team(), edit = may();
			if (!t) return;
			picBtn.replaceChildren(teamFace(t));
			picBtn.disabled = !edit;
			picBtn.setAttribute('aria-label', edit ? 'Change the picture of ' + t.name : 'The picture of ' + t.name);
			if (document.activeElement !== nameIn) nameIn.value = t.name;
			nameIn.readOnly = !edit;
			cardEls.title.textContent = t.name;
			// The seats as squares: those who play, then the reserves
			const size = event.team_size, spare = Math.max(0, teamRoom(t) - size), n = t.members.length;
			const squares = Array.from({ length: size + spare }, (_, i) => (i < n ? (i < size ? 'in' : 'waiting') : 'free'));
			const words = 'Players ' + Math.min(n, size) + ' of ' + size + (spare ? ' · Reserves ' + Math.max(0, Math.min(n - size, spare)) + ' of ' + spare : '');
			seats.replaceChildren(TDCSquares.meter({ squares, words, said: t.name + ': ' + words.toLowerCase() }));
			members.replaceChildren(...(n ? t.members.map((m, i) => memberRow(t, m, i, edit)) : [node('p', 'muted mg-entry-none', 'Nobody on this team yet.')]));
			drawFoot(t, edit);
		}
		// Drawn once it is the card's (the title is the card's own)
		setTimeout(draw, 0);
		return page;
	}
	// A team's picture, on its own screen: the event's picture screen
	// (pictureBody), kept in team-pictures/<team id>/ by tdc_set_team_picture
	function leagueTeamPicturePage(teamId, listed) {
		const t = teamById(teamId);
		const p = pictureBody({ now: t.picture, bucket: 'team-pictures', owner: teamId, box: (url) => teamFace({ picture: url }),
			write: teamWrite, set: (path) => call('tdc_set_team_picture', { p_team_id: teamId, p_path: path }) });
		const back = () => turnCard(t.name, leagueTeamPage(teamId, listed), -1);
		p.body.tdcBack = back;
		p.body.tdcSave = () => Promise.resolve(p.save()).then((ok) => { if (ok) back(); return false; });   // the card stays, back on the team
		return p.body;
	}
	// Move to a team (the person screen's Director row; new-ui.md §5.8): the
	// teams, a tap moving them at once (tdc_set_league_entrant, as the old
	// Manage tab's team drop-down: whoever runs the league is not held to the
	// team's limit), or onto no team
	function leagueMoveTeamPage(key, teamId) {
		const e = entryByKey(key), page = div(''), rows = node('div', 'mg-entry-group');
		const backNow = (to) => turnCard(STATUS_NAME[entryByKey(key).status] || SUSPENDED, leaguePersonPage(key, to), -1);
		page.tdcBack = () => backNow(teamId);
		const put = (args, said) => TDC.busy(TDC.tapped() || rows, write(cardEls.status, () => call('tdc_set_league_entrant', Object.assign({ p_entrant_id: key }, args))).then((ok) => {   // on the row tapped (UV, 9 Dec)
			if (!ok) return;
			backNow(null);
			TDC.status(cardEls.status, said, 'success');
		}), cardEls.status);
		for (const t of LG.teamList || []) {
			const b = personRow('button', teamFace(t), t.name, seatsSaid(t) + (t.team_id === e.team_id ? ' · their team now' : ''));
			b.dataset.team = t.team_id;
			b.addEventListener('click', () => { if (t.team_id === e.team_id) { backNow(teamId); return; } put({ p_team_id: t.team_id }, e.display_name + ' is on ' + t.name + '.'); });
			rows.append(b);
		}
		const none = personRow('button', teamFace({ picture: null }), 'No team', 'In the league, waiting for a team');
		none.dataset.team = '';
		none.addEventListener('click', () => { if (!e.team_id) { backNow(teamId); return; } put({ p_clear_team: true }, e.display_name + ' is on no team.'); });
		rows.append(none);
		page.append(rows);
		return page;
	}
	// The Team table: the teams ranked by their own columns (scope team)
	const teamRows = () => (LG.teamList || []).map((t) => ({ k: t.key, name: t.name, out: false, stats: LG.teamStats.get(t.key) || {} }));
	function leagueTeamStandings() {
		const cols = standingsSet().columns;
		return standingsDrawn(TDCStandings.rank(teamRows(), cols), cols, () => ['is-in', ''], false);
	}
	// The sides as the standings rank them, best first (the cross table's Order by points): a team
	// league's teams by the Team table's columns, else its players by theirs, whichever table shows
	function leagueRanked() {
		const sorted = (src) => (src && src.length ? src.slice().sort((a, b) => a.position - b.position) : []);
		const rows = teamLeague() ? teamRows() : [...LG.stats].filter(([k]) => entryByKey(k)).map(([k, stats]) => ({ k, name: entryName(entryByKey(k)), out: false, stats }));
		return TDCStandings.rank(rows, sorted(teamLeague() ? LG.teamCols : COLUMNS)).map((r) => r.k);
	}
	// The Team size card of a league (new-ui.md §5.8, §3.8): 1 vs 1 or X vs X;
	// at X vs X the players a side, the reserves as squares (the season's
	// max_reserves), and the lineups tree (TDCRuleTree.lineups: the lineup
	// cutoff as chips, Frames in strict order, and Who meets whom, on its own
	// screen: tap two cells to swap). A definition, so kept on Save: the
	// league's rules through tdc_update_league (which checks them and says
	// which matches took them), the reserves through tdc_update_league_season.
	// Titled Players, the season's entry settings under it (leagueEntryPart), on
	// the one Save (UV, 15 Dec); signed out, the entry settings alone (UV, 15 Dec).
	function leagueTeamSizeCard() {
		if (!CID) { TDC.status(statusEl, 'Give the league a name first: saving its name creates it, then set its team size.', ''); nameCard(); return; }
		if (!SIGNED_IN) { openCard(LABEL.players, playersPage(['Entry settings', leagueEntryPart().page]), null); return; }
		if (!RULES3) { TDC.error(AREA, 'the league’s rules were not read, so its team size cannot be changed.', null, statusEl); return; }
		ensureCard();
		const kept = { hours: Number(RULES3.lineup_cutoff_hours) || 0, strict: !!RULES3.strict_frame_order, rotation: Array.isArray(RULES3.rotation) ? RULES3.rotation : null };
		const st = { team_size: event.team_size, lineup_cutoff_hours: kept.hours, strict_frame_order: kept.strict, rotation: kept.rotation ? copyOf(kept.rotation) : null };
		const entry = leagueEntryPart();   // one for the card's life: Who meets whom and back keeps what is set on it
		const state = { x: st.team_size > 1 ? st.team_size : TEAM_MIN, reserves: event.max_reserves || 0, picker: null };
		const say = (why) => TDC.status(cardEls.status, why || '', '');
		const save = () => {
			const r = st.team_size > 1 ? state.picker.value : 0;
			if (!Number.isInteger(r) || r < 0 || r > RESERVES_MAX) { say('Reserves is a whole number from 0 to ' + RESERVES_MAX + '.'); return false; }
			const why = entry.wrong();
			if (why) { say(why); return false; }
			const changes = entry.changes();
			if (st.team_size !== event.team_size) changes.team_size = st.team_size;
			if (r !== (event.max_reserves || 0)) changes.max_reserves = r;
			if (st.team_size > 1) {
				if (Number(st.lineup_cutoff_hours) !== kept.hours) changes.lineup_cutoff_hours = Number(st.lineup_cutoff_hours);
				if (!!st.strict_frame_order !== kept.strict) changes.strict_frame_order = !!st.strict_frame_order;
				// A table for another team size no longer fits: the standard rotation
				const rot = Array.isArray(st.rotation) && st.rotation.length === st.team_size ? st.rotation : null;
				if (JSON.stringify(rot) !== JSON.stringify(kept.rotation)) changes.rotation = rot;
			}
			if (!Object.keys(changes).length) return true;
			return commit(changes, cardEls.status);
		};
		function rotationPage() {
			const page = TDCRuleTree.rotation(st, {});
			page.append(node('p', 'hint', 'Kept when you save Players.'));
			page.tdcBack = () => turnCard(LABEL.players, sizePage(), -1);
			return page;
		}
		function sizePage() {
			const body = div('<div class="mg-sizes">' +
				'<button type="button" class="mg-size" data-size="one" data-no-dots>' + vs(1) + '</button>' +
				'<button type="button" class="mg-size" data-size="team" data-no-dots>X vs X</button></div>' +
				'<div class="field mg-size-x mg-size-players"><label for="mg-team-x">Players a side</label>' +
				'<input type="number" id="mg-team-x" min="' + TEAM_MIN + '" max="' + TEAM_SIZE.max + '" step="1" inputmode="numeric"></div>' +
				'<div class="field mg-season-pick mg-reserves"><label for="mg-team-r">Reserves</label></div><div class="mg-lineups"></div>');
			body.classList.add('mg-league-size');
			const one = body.querySelector('[data-size="one"]'), team = body.querySelector('[data-size="team"]');
			const xBox = body.querySelector('.mg-size-players'), input = body.querySelector('#mg-team-x'), rBox = body.querySelector('.mg-reserves'), tree = body.querySelector('.mg-lineups');
			state.picker = TDCSquares.picker({ label: 'Reserves', min: 0, max: RESERVES_MAX, value: state.reserves, id: 'mg-team-r', say, onChange: () => say('') });
			rBox.append(state.picker.el);
			const lineups = TDCRuleTree.lineups(st, { onRotation: () => { state.reserves = state.picker.value; turnCard('Who meets whom', rotationPage(), 1); } });
			tree.append(lineups);
			input.value = String(state.x);
			const mark = () => {
				const teams = st.team_size > 1;
				[[one, !teams], [team, teams]].forEach(([b, on]) => { b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
				xBox.hidden = rBox.hidden = tree.hidden = !teams;
				lineups.tdcPaint();
			};
			one.addEventListener('click', () => { st.team_size = 1; TDC.cardResize(cardDlg, mark); });
			team.addEventListener('click', () => { st.team_size = state.x; TDC.cardResize(cardDlg, mark); input.focus(); });
			input.addEventListener('input', () => {
				const n = Number(input.value);
				if (!Number.isInteger(n) || n < TEAM_MIN || n > TEAM_SIZE.max) return;
				state.x = n;
				if (st.team_size > 1) st.team_size = n;
				mark();
			});
			mark();
			const page = playersPage([LABEL.team, body], ['Entry settings', entry.page]);
			page.tdcSave = save;
			return page;
		}
		openCard(LABEL.players, sizePage(), save);
	}

	// A tournament night's draw, as tdc_league_night_draws gives it: { round,
	// tournament_id, format, players, matches, places: [{ player_id,
	// display_name, place }] }, or null for a night with none
	const nightDraw = (n) => (LG.draws && n && n.round != null ? (LG.draws.nights || []).find((d) => d.round === n.round) || null : null);
	const drawLink = (id) => location.pathname + '?c=' + encodeURIComponent(id) + '&league=' + encodeURIComponent(CID);
	const PLACE_NAME = { 1: '1st', 2: '2nd', 3: '3rd', 4: '4th' };
	function nightDrawSaid(d) {
		const won = (d.places || []).filter((p) => p.place === 1).map((p) => p.display_name);
		return [TDCCompetitionDef.FORMAT[d.format] || d.format, d.players + (d.players === 1 ? ' player' : ' players'),
			won.length ? 'won by ' + won.join(' and ') : d.started ? 'under way' : 'not started'].join(' · ');
	}
	// Under the night strip, for everybody: the chosen night's draw, a link to
	// it, and once its winner is known who finished where
	function showNightDraw() {
		const box = document.getElementById('mg-nights');
		let line = document.getElementById('mg-night-draw');
		const n = LEAGUE ? nightByKey(chosenNight) : null, d = n ? nightDraw(n) : null;
		if (!box || !d) { if (line) line.remove(); return; }
		if (!line) {
			line = node('a', 'mg-night-draw');
			line.id = 'mg-night-draw';
			box.after(line);
		}
		line.href = drawLink(d.tournament_id);
		const top = Object.keys(PLACE_NAME).map((place) => {
			const who = (d.places || []).filter((p) => String(p.place) === place).map((p) => p.display_name);
			return who.length ? PLACE_NAME[place] + ' ' + who.join(', ') : '';
		}).filter(Boolean).join(' · ');
		// The strip's own line says the night, its format and its winner (nightWords): here, who finished where and the way in
		line.replaceChildren(...(top ? [node('span', 'mg-night-draw-places', top)] : []), node('span', 'mg-night-draw-go', 'Open the night’s draw'));
		line.setAttribute('aria-label', 'Open the night’s draw: ' + nightName(n) + ', ' + nightDrawSaid(d));
	}
	// On a night's own tournament page: the way back to its league (the link
	// that opened it says which season, &league=)
	const FROM_LEAGUE = new URLSearchParams(location.search).get('league');
	function drawLeagueBack() {
		if (LEAGUE || !CID || !FROM_LEAGUE || !UUID.test(FROM_LEAGUE) || document.getElementById('mg-league-back')) return;
		const line = node('div', 'mg-viewing mg-league-back');
		line.id = 'mg-league-back';
		const back = node('a', 'btn btn-secondary btn-sm', 'Back to the league');
		back.href = location.pathname + '?c=' + encodeURIComponent(FROM_LEAGUE);
		line.append(node('span', 'mg-viewing-said', 'A league night’s draw. Its places count in the league’s table.'), back);
		statusEl.after(line);
	}
	// Points for finishing places, at the head of a tournament-nights season's
	// Standings card (new-ui.md §3.7; TDCPodium): a definition, kept by its
	// own Save (the rest of the card keeps at once), in the season's schedule
	// settings (place_points) and counted on read into the table
	function podiumBlock() {
		if (!LEAGUE || event.season_format !== 'tournaments' || !event.place_points) return null;
		const def = sched('place_points');
		const box = node('div', 'mg-podium-box');
		const podium = TDCPodium.build({ points: event.place_points, min: def.min, max: def.max });
		const save = actButton('btn-primary btn-sm', 'Save the points', async () => {
			const wrong = podium.wrong();
			if (wrong) { TDC.status(cardEls.status, wrong, ''); return; }
			if (JSON.stringify(podium.points) === JSON.stringify(event.place_points)) { TDC.status(cardEls.status, 'The points are as they were.', ''); return; }
			if (await commit({ place_points: podium.points }, cardEls.status)) TDC.status(cardEls.status, 'The points for places are saved. The table counts them from the nights’ draws.', 'success');
		});
		const row = node('div', 'mg-card-row');
		row.append(save);
		box.append(node('p', 'mg-add-head', def.label), podium.el, row);
		return box;
	}
	// Run the night where the season's matches are not set in advance
	// (new-ui.md §5.2, §5.6): the night (the one chosen, or a new one), Who's
	// here as faces to tap (everybody here until tapped off; kept in this
	// browser for the night), then Pair them (made on the night) or the
	// night's draw (nights are tournaments)
	const HERE_STORE = 'tdc.league.away.';
	function leagueNightRunCard() {
		const tournaments = event.season_format === 'tournaments';
		const body = div('<div class="mg-sizes mg-run-nights" role="group" aria-label="The night"></div><div class="mg-run-here"></div>');
		body.classList.add('mg-run-night');
		const nightsRow = body.querySelector('.mg-run-nights'), rest = body.querySelector('.mg-run-here');
		const real = NIGHTS.filter((n) => n.round != null), last = Math.max(0, ...real.map((n) => n.round));
		const chosen = nightByKey(chosenNight), cur = chosen && chosen.round != null ? chosen : real[real.length - 1] || null;
		let round = cur ? cur.round : last + 1;
		// Singles: a player each (a tournament night takes players, a pairing their team of one); a team league: its teams
		const sides = tournaments || event.team_size === 1
			? event.entries.filter((e) => e.league_status === 'active' && (tournaments || e.team_id)).map((e) => ({ id: tournaments ? e.player_id : e.team_id, name: e.display_name, pic: () => face(e.avatar_path, e.display_name) }))
			: (LG.teamList || []).map((t) => ({ id: t.team_id, name: t.name, pic: () => teamFace(t) }));
		const awayOf = () => {
			try { return new Set(JSON.parse(sessionStorage.getItem(HERE_STORE + CID + '.' + round) || '[]')); }
			catch (e) { TDC.error(AREA, 'who was tapped off could not be read from this browser, so everybody shows as here.', e, cardEls.status); return new Set(); }
		};
		const keepAway = (away) => {
			try { sessionStorage.setItem(HERE_STORE + CID + '.' + round, JSON.stringify([...away])); }
			catch (e) { TDC.error(AREA, 'who is here could not be kept in this browser; it holds until the card is closed.', e, cardEls.status); }
		};
		const options = (cur ? [[cur.round, nightName(cur)]] : []).concat([[last + 1, cur ? 'A new night' : 'Tonight']]);
		nightsRow.append(...options.map(([r, words]) => {
			const b = node('button', 'mg-size', words);
			b.type = 'button';
			b.dataset.round = String(r);
			b.dataset.noDots = '';
			b.addEventListener('click', () => { round = r; TDC.cardResize(cardDlg, drawRest); });
			return b;
		}));
		function drawRest() {
			nightsRow.querySelectorAll('button').forEach((b) => { const on = Number(b.dataset.round) === round; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
			const night = real.find((n) => n.round === round) || null, d = night ? nightDraw(night) : null;
			const away = awayOf(), out = [];
			const here = () => sides.filter((s) => !away.has(s.id));
			const actions = node('div', 'mg-run-actions');
			if (d && d.started) {
				// Under way (as the database judges it): who plays is the draw's own now
				out.push(node('p', 'mg-run-line', nightDrawSaid(d) + '.'));
			} else {
				const count = node('p', 'mg-add-head mg-here-count');
				const said = () => { count.textContent = 'Who’s here · ' + here().length + ' of ' + sides.length; };
				const grid = node('div', 'mg-here');
				grid.setAttribute('role', 'group');
				grid.setAttribute('aria-label', 'Who’s here');
				grid.append(...sides.map((s) => {
					const b = node('button', 'mg-here-face');
					b.type = 'button';
					b.dataset.id = s.id;
					b.dataset.noDots = '';
					const pic = node('span', 'mg-here-pic');
					pic.append(s.pic());
					b.append(pic, node('span', 'mg-here-name', s.name));
					const paint = () => { const on = !away.has(s.id); b.classList.toggle('is-off', !on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.setAttribute('aria-label', s.name + (on ? ', here' : ', not here')); };
					b.addEventListener('click', () => { if (away.has(s.id)) away.delete(s.id); else away.add(s.id); keepAway(away); paint(); said(); });
					paint();
					return b;
				}));
				said();
				out.push(count, sides.length ? grid : node('p', 'mg-run-line is-muted', tournaments || event.team_size === 1 ? 'Nobody is in the league yet. Add players on the Entries card.' : 'No teams yet. Add them on the Entries card.'));
			}
			if (tournaments) {
				if (d) out.push(node('p', 'mg-run-line is-muted', d.started ? 'Its draw is run on its own page, which leads back here.' : 'The night has a draw, not started: ' + nightDrawSaid(d) + '.'));
				if (!d || !d.started) actions.append(actButton('btn-primary', d ? 'Set who’s here and open the draw' : 'Make the night’s draw', async () => {
					const ids = here().map((s) => s.id);
					if (ids.length < 2) { TDC.status(cardEls.status, 'A night’s draw needs at least two who are here.', ''); return; }
					let id;
					try { id = await call('tdc_open_league_night_draw', { p_league_season_id: CID, p_round: round, p_player_ids: ids }); }
					catch (e) { TDC.showSupabaseError(AREA, e, cardEls.status); return; }
					location.assign(drawLink(id));
				}));
				else {
					const open = node('a', 'btn btn-primary', 'Open the night’s draw');
					open.href = drawLink(d.tournament_id);
					actions.append(open);
				}
			} else {
				const todo = night ? night.mks.filter((mk) => !FIX.get(mk).is_bye && !FIX.get(mk).match_id).length : 0;
				if (night && night.count) out.push(node('p', 'mg-run-line is-muted', matchesSaid(night.count) + ' made so far' + (todo ? ', ' + todo + ' not started.' : '.')));
				actions.append(actButton('btn-primary', night && night.count ? 'Pair them again' : 'Pair them', async () => {
					const ids = here().map((s) => s.id);
					if (ids.length < 2) { TDC.status(cardEls.status, 'Pair them needs at least two who are here.', ''); return; }
					let made = null;
					chosenNight = 'r' + round;   // the page opens on the night just paired
					if (!(await write(cardEls.status, async () => { made = await call('tdc_pair_league_night', { p_league_season_id: CID, p_round: round, p_team_ids: ids }); }))) return;
					TDC.cardClose(cardDlg);
					const sat = made && made.sat_out ? sides.find((s) => s.id === made.sat_out) : null;
					TDC.status(statusEl, matchesSaid(made.made) + ' made' + (sat ? '; ' + sat.name + ' sits out' : '') +
						(made.repeats ? '; ' + made.repeats + (made.repeats === 1 ? ' pair has' : ' pairs have') + ' met before, as everybody has met everybody they could' : '') + '.', 'success');
				}));
				if (todo) actions.append(actButton('btn-secondary', 'Start all (' + matchesSaid(todo) + ')', async () => {
					if (await write(cardEls.status, () => call('tdc_start_league_night', nightStage(night)))) TDC.cardClose(cardDlg);
				}));
			}
			out.push(actions);
			rest.replaceChildren(...out);
		}
		drawRest();
		openCard('Run the night', body, null);
	}

	/* ---------- A league's nights and running them (docs/design/new-ui.md §3.3, §5.3, §5.6, §5.7; 7 Dec) ----------
	   A night is a stage (competitions.md §3.3: its place in the season is its
	   round, its fixtures round 1 of it). The season's nights are the squares
	   of the night strip under the tiles (TDCTime.nightStrip): every night
	   with fixtures, and every night the season's dates give that has none
	   yet (a skipped one dotted). A tap chooses the night whose matches the
	   draw shows; a second tap, for whoever runs it, opens the night's card.

	   The draw is the tournament's own, fed a league's fixtures (layLeague):
	   each fixture a match keyed n<round>-<place in the night>, in FIX, SRC
	   and event.results as a tournament's are, so the box, its sides, its
	   colours, the tables' card, Active only and the drag are the same parts.
	   The Rounds view is the chosen night's matches, with the session lines
	   (TDCLeagueSessions); the view switch turns it to the season's cross
	   table, who has played whom (robinTable). Signed out there are no
	   pairings to show (test 069), so only the nights.

	   Every write is the league's own function (docs/systems/competition.md,
	   "A league's nights"). A director's typed score is the same record as a
	   tournament's (tdc_set_match_override: a draft as it is typed, final on
	   Publish), and a walkover is one at the win condition to nothing with the
	   reason Walkover. */
	let NIGHTS = [], chosenNight = null, nightStripPart = null;
	const NIGHT_ENDS = 6;   // o'clock in the morning: until then it is still last night (layLeague)
	const WALKOVER = 'Walkover';   // the reason a walkover's score is kept with (tdc_league_standings counts its frames as walkovers)
	const nightByKey = (key) => NIGHTS.find((n) => n.key === key) || null;
	const nightMks = (key) => { const n = nightByKey(key); return n ? n.mks.slice() : []; };
	const nightOfMatch = (mk) => NIGHTS.find((n) => n.mks.includes(mk)) || null;
	const nightName = (n) => (n.date ? TDCTime.dayWords(n.date) : 'Round ' + n.round);
	const nightTime = (n) => (n.time && n.time !== '00:00' ? n.time : '');
	const matchesSaid = (c) => c + (c === 1 ? ' match' : ' matches');
	function nightWords(n) {
		const bits = [nightName(n) + (n.date ? '' : ' · no date yet')];
		if (nightTime(n)) bits.push(nightTime(n));
		const d = nightDraw(n);   // a tournament night says its draw
		bits.push(d ? nightDrawSaid(d) : n.count ? matchesSaid(n.count) : n.skipped ? 'skipped' : 'no matches yet');
		return bits.join(' · ');
	}
	// What a league not made yet starts from (?new=league): the season's
	// settings each what it is while nothing is kept
	function freshLeague() {
		Object.assign(event, { status: 'open', status_now: 'open', would_be: null, ends: '', notes: '', shows_players: false,
			season_format: sched('format').default, meets: sched('meets').default, per_night: sched('per_night').default,
			weekday: null, every: 1, skipped: [], tables_per_match: 0, format: SEASON_FORMAT[sched('format').default].drawing });
	}
	// A new league (no ?c=, ?new=league): the name's first Save makes the
	// league and its first season together, with the League preset
	// (tdc_create_league_with_season; competitions.md §4), and the page moves
	// to the season. Anybody signed in, three unfinished events at once (UV,
	// 14 Dec): the database refuses a fourth in words, as it does a tournament.
	// The rules are the page's so far.
	async function createLeague(want, statusTo) {
		try {
			const rules = Object.assign(TDCMatchDef.rulesFor(want.sport), { discipline: want.discipline, win_condition_type: want.win_type, win_condition_target: want.target,
				max_match_minutes: want.win_type === 'timed' ? want.minutes : 0, team_size: want.team_size || 1 }, setRules(want));
			const id = await call('tdc_create_league_with_season', { p_name: want.name.trim(), p_rules: rules, p_season_name: (want.season || '').trim() || null, p_is_listed: !!want.listed });
			location.replace(location.pathname + '?c=' + encodeURIComponent(id));
			return true;
		} catch (e) { TDC.showSupabaseError(AREA, e, statusTo); return false; }
	}

	// The fixtures onto the page's draw, and the season's nights (NIGHTS: {
	// key, round, stage_id, date, time, rules, mks, count, skipped }, in date
	// order; a night with no stage yet has no round). A side's key is its
	// team's one player in a singles league (their entry, so the standings'
	// focus and the lists know them), else the team by its name (LG.sides,
	// read by entryByKey; a team league's get their pictures from layTeams).
	function layLeague(rows, stages) {
		FIX = new Map();
		RULE_KEY.clear();
		MK_OF_ID.clear();
		TABLE_SET = {};
		TABLE_AUTO = {};
		LG.sides = new Map();
		LG.teams = new Map();
		LG.rows = rows;
		event.round_rules = {};
		event.match_rules = {};
		const inTeam = new Map();
		for (const e of event.entries) {
			if (!e.team_id) continue;
			if (e.status === 'confirmed') { if (!inTeam.has(e.team_id)) inTeam.set(e.team_id, []); inTeam.get(e.team_id).push(e); }
			if (e.league_status === 'active') LG.teams.set(e.team_id, event.team_size === 1 ? e.display_name : e.team_name || e.display_name);
		}
		const keyOfTeam = (id, name) => {
			if (!id) return null;
			const of = inTeam.get(id);
			if (event.team_size === 1 && of && of.length === 1) return of[0].key;
			if (name && !LG.teams.has(id)) LG.teams.set(id, name);
			const key = 't:' + id;
			if (!LG.sides.has(key)) LG.sides.set(key, { key, kind: 'player', player_id: null, person_id: null, walk_in: false, display_name: name || 'Team', full_name: null,
				avatar_path: null, rating: null, status: 'side', team_id: id });
			return key;
		};
		const nights = (stages || []).map((st) => {
			const at = st.starts_at ? zoned(st.starts_at) : null;
			return { key: 'r' + st.position, round: st.position, stage_id: st.stage_id, date: at ? at.date : null, time: at ? at.time : '', rules: st.rules || {},
				mks: [], count: Number(st.fixtures) || 0, skipped: false };
		});
		const byRound = new Map(nights.map((n) => [n.round, n]));
		const results = {}, pairs = new Map();
		let lost = 0;
		for (const f of rows.slice().sort((a, b) => a.night - b.night || a.position - b.position)) {
			const n = byRound.get(f.night);
			if (!n) { lost++; continue; }
			const mk = 'n' + n.round + '-' + n.mks.length;
			n.mks.push(mk);
			f.key_home = keyOfTeam(f.home_team_id, f.home_name);
			f.key_away = keyOfTeam(f.away_team_id, f.away_name);
			f.key_advanced = null;
			f.bracket = 'night';
			f.round = n.round;
			const home = f.home_frames || 0, away = f.away_frames || 0;
			f.key_winner = f.published && home !== away ? (home > away ? f.key_home : f.key_away) : null;
			FIX.set(mk, f);
			MK_OF_ID.set(f.fixture_id, mk);
			if (Array.isArray(f.table_numbers) && f.table_numbers.length) TABLE_SET[mk] = f.table_numbers[0];
			const sides = [f.key_home, f.key_away];
			if (f.key_home && f.key_away) { const p = [f.key_home, f.key_away].sort().join('|'); pairs.set(p, (pairs.get(p) || 0) + 1); }
			if (!f.match_id) continue;
			// A walkover: a director's published score kept with that reason, shown as a tournament's award is
			if (f.overridden && f.published && f.override_reason === WALKOVER && home !== away) results[mk] = { sides, started: false, home, away, lag: null, published: true,
				award: home > away ? 'home' : 'away', reason: 'walkover', match_id: f.match_id, overridden: true, status: f.match_status };
			else results[mk] = { sides, started: true, home, away, lag: f.first_break_side || null, published: !!f.published, award: null, status: f.match_status,
				match_id: f.match_id, overridden: !!f.overridden, card_state: null, needs_approval: false, objection: false, winner: f.key_winner };
		}
		if (lost) TDC.error(AREA, lost + (lost === 1 ? ' fixture is' : ' fixtures are') + ' on a night the season’s read did not give, so ' + (lost === 1 ? 'it is' : 'they are') + ' not shown.', null, statusEl);
		event.results = results;
		event.meetings = Math.min(4, Math.max(1, ...pairs.values()));   // the cross table: a table for each time a pair meets
		// A night's own win condition (its stage's rules), as a round's is kept
		for (const n of nights) {
			RULE_KEY.set('n' + n.round, { bracket: 'night', round: n.round });
			const r = n.rules;
			if (!r.win_condition_type && r.win_condition_target == null && !(r.max_match_minutes > 0)) continue;
			event.round_rules['night:' + n.round] = { win_type: r.win_condition_type || event.win_type, target: r.win_condition_target ?? event.target,
				minutes: r.max_match_minutes > 0 ? r.max_match_minutes : event.minutes };
		}
		// The nights the season's dates give that hold nothing yet
		const dated = new Map(nights.filter((n) => n.date).map((n) => [n.date, n]));
		for (const c of TDCTime.nightsOf({ first: event.date, last: event.ends, weekday: event.weekday, every: event.every, skipped: event.skipped })) {
			const n = dated.get(c.day);
			if (n) n.skipped = c.skipped && !n.count;
			else nights.push({ key: 'd' + c.day, round: null, stage_id: null, date: c.day, time: event.time || '', rules: {}, mks: [], count: 0, skipped: c.skipped });
		}
		nights.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999') || (a.round || 0) - (b.round || 0));
		NIGHTS = nights;
		// The chosen night kept; else tonight's, the next, or the last. A night
		// runs to 06:00 (the league's follow page, 30 Nov: a night that goes past
		// midnight is still last night's), so before then "tonight" is yesterday
		if (!nightByKey(chosenNight)) {
			const today = keyOf(new Date(Date.now() - NIGHT_ENDS * 3600000)), live = nights.filter((n) => !n.skipped || n.count);
			const next = live.find((n) => n.date && n.date >= today) || live.find((n) => !n.date);
			chosenNight = next ? next.key : live.length ? live[live.length - 1].key : nights.length ? nights[0].key : null;
		}
	}

	// The night strip, under the tiles: hidden on a tournament, a league not
	// made yet and a season with no nights
	function drawNights() {
		const step = document.getElementById('mg-nights-step'), box = document.getElementById('mg-nights');
		if (!step || !box) return;
		step.hidden = !LEAGUE || !CID || !NIGHTS.length;
		if (step.hidden) { box.replaceChildren(); nightStripPart = null; showNightDraw(); return; }
		const list = NIGHTS.map((n) => ({ key: n.key, date: n.date, skipped: n.skipped, label: n.date ? '' : 'Round ' + n.round + ', no date yet' }));
		if (!nightStripPart) {
			nightStripPart = TDCTime.nightStrip({ nights: list, chosen: chosenNight,
				onChoose: (key) => { chosenNight = key; redrawMatches(); showNightDraw(); },
				onOpen: (key) => nightCard(key),
				words: (x) => { const n = nightByKey(x.key); return n ? nightWords(n) : ''; } });
			box.replaceChildren(nightStripPart.el);
		} else {
			nightStripPart.set(list);
			nightStripPart.choose(chosenNight);
		}
		showNightDraw();
	}

	// The TV: a league always shows the night's matches (competition-tv-seed.js keeps a tournament on its bracket)
	const onTv = () => document.documentElement.classList.contains('tv-on');
	// The chosen night's matches, as the Rounds view lays a round: the night's
	// heading (a tap opens its card), then a row a match, a session line where
	// a side plays more than once that night
	function nightRounds(night) {
		const list = node('div', 'mg-rounds mg-night-rounds');
		if (!night || !night.mks.length) {
			list.append(node('p', 'mg-matches-none', !night ? 'Choose a night.' : night.skipped ? 'No play on this night.'
				: 'No matches on this night' + (RUNS && !viewing ? ' yet: drag one onto its square, or add one on the night’s card (tap the square again).' : ' yet.')));
			return list;
		}
		const rk = 'n' + night.round, name = nightName(night);
		const shared = sharedRule(rk, night.mks.flatMap((mk, i) => (FIX.get(mk).is_bye ? [] : [i])));
		const round = node('div', 'mg-rounds-round');
		round.append(roundHead(rk, name + (nightTime(night) ? ' · ' + nightTime(night) : ''), shared));
		const sessions = TDCLeagueSessions.of(LG.rows.map((f) => ({ fixture_id: f.fixture_id, round: f.night, scheduled_at: f.scheduled_at, home_team_id: f.home_team_id, away_team_id: f.away_team_id })));
		let last = null;
		night.mks.forEach((mk, i) => {
			const f = FIX.get(mk), s = sessions.get(f.fixture_id);
			if (s && s !== last) { round.append(TDCLeagueSessions.line(s)); last = s; }
			if (!f.is_bye) { round.append(matchBox(rk, i, name, null, !!shared, mk, null)); return; }
			// A bye: for whoever runs it a tap opens its card, where it comes off the schedule
			const bye = byeBox(mk, null);
			if (RUNS && !viewing) {
				bye.tabIndex = 0;
				bye.setAttribute('role', 'button');
				bye.setAttribute('aria-label', name + '. ' + sideSaid(sidesOf(mk)[0]) + ' has a bye. Open it');
				bye.addEventListener('click', () => matchCard(mk));
				bye.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); matchCard(mk); } });
			}
			round.append(bye);
		});
		list.append(round);
		return list;
	}
	// Who has played whom, the whole season: the round robin's table, a table
	// for each time a pair meets, its squares the season's fixtures
	function leagueCrossTable() {
		const at = new Map(), met = new Map();
		for (const n of NIGHTS) for (const mk of n.mks) {
			const f = FIX.get(mk);
			if (!f.key_home || !f.key_away) continue;
			const a = DRAWN.indexOf(f.key_home), b = DRAWN.indexOf(f.key_away), pair = Math.min(a, b) + ':' + Math.max(a, b), k = met.get(pair) || 0;
			met.set(pair, k + 1);
			at.set(k + ':' + a + ':' + b, mk);
			at.set(k + ':' + b + ':' + a, mk);
		}
		const wrap = robinTable([DRAWN.map((k, i) => i)], at);
		wrap.classList.add('is-league');   // no points column: a league's points are its standings' own
		return wrap;
	}
	function leagueDrawMatches() {
		const box = document.getElementById('mg-matches');
		SRC = new Map();
		MEMO = new Map();
		// Every fixture of the season is a match the page knows (the cross table and a card's tables read them)
		for (const n of NIGHTS) n.mks.forEach((mk, i) => {
			const name = nightName(n), f = FIX.get(mk);
			reg(mk, [NONE, NONE], name + ' M' + (i + 1), f.is_bye ? name : name + ' · Match ' + (i + 1), 'n' + n.round, i, name);
		});
		// Every side on the schedule, by name: the cross table's order (and what lets a place be dragged)
		const keys = new Set();
		for (const f of FIX.values()) for (const k of [f.key_home, f.key_away]) if (k) keys.add(k);
		DRAWN = [...keys].sort((a, b) => shortName(entryByKey(a) || {}).localeCompare(shortName(entryByKey(b) || {}), undefined, { numeric: true, sensitivity: 'base' }));
		const parts = [];
		// With no match to show: what the season's format makes of that (a season with no schedule ahead of time has none to wait for)
		const runs = RUNS && !viewing;
		const none = event.season_format === 'tournaments' ? 'Each night is a tournament with its own draw.' + (runs ? ' Tap here to run the night.' : '')
			: event.season_format === 'on_the_night' ? (runs ? 'No matches yet. Tap here to run the night.' : 'The matches are made on the night.')
			: runs ? 'No schedule yet. Tap here to make it.' : 'The schedule has not been made yet.';
		if (!SIGNED_IN) parts.push(node('p', 'mg-matches-none', NIGHTS.some((n) => n.count) ? 'Sign in to see who plays whom.' : runs ? 'The schedule has not been made yet.' : none));
		else if (!FIX.size) parts.push(node('p', 'mg-matches-none', none));
		else if (roundsView || onTv()) parts.push(nightRounds(nightByKey(chosenNight)));
		else parts.push(leagueCrossTable());
		// The tournament's switch over it (UV, 20 Dec: "Everything else should function in the same way as a
		// tournament"): Draw the season's cross table, Rounds the chosen night's matches, Player as drawMatches
		const bar = matchesBar();
		bar.hidden = !FIX.size;
		const playing = playerView && !bar.hidden && !onTv();
		if (playing) { for (const x of parts) x.hidden = true; parts.push(playerPanel()); }
		activeSwitch().hidden = playing;
		activeSwitch().querySelector('label').textContent = tableAlone() ? 'Order by points' : 'Active matches only';
		for (const old of [...box.children]) if (old !== bar) old.remove();
		if (bar.parentNode !== box) box.prepend(bar);
		box.append(...parts);
		box.classList.toggle('has-table-labels', !!box.querySelector('.mg-match-table'));
		box.classList.toggle('is-league', true);
	}
	function redrawLeague() {
		if (!CID) return;
		try {
			leagueDrawMatches();
			drawTables();
			showActive();
			paintStates();
			showFocus();
			cueTaps();
		}
		catch (e) { TDC.error(AREA, 'the night’s matches could not be drawn.', e, statusEl); }
	}

	// A league match's table: kept on its fixture (tdc_set_league_fixture),
	// set by hand always (a league hands none out as matches finish: new-ui.md
	// §9). A table another match of the same night has asks to swap the two.
	function leagueSetTable(mk, n, statusTo) {
		const f = FIX.get(mk), night = nightOfMatch(mk);
		if (!f || n === 'auto') return Promise.resolve(false);
		if (n !== 'none' && !(event.venues || []).length) {
			TDC.status(statusTo, 'Tables belong to a venue, and this league is not played at one yet. Set where it is played first.', '');
			return Promise.resolve(false);
		}
		const mine = tableOf(mk);
		const other = Number.isInteger(n) && night ? night.mks.find((k) => k !== mk && tableOf(k) === n && !finishedMatch(k) && !FIX.get(k).is_bye) : null;
		if (other && !confirm('Table ' + n + ' is set for ' + pairSaid(other) + '. Swap the two matches’ tables?')) return Promise.resolve(false);
		return write(statusTo, async () => {
			if (other) await call('tdc_set_league_fixture', { p_fixture_id: FIX.get(other).fixture_id, p_table_numbers: mine != null ? [mine] : [] });
			await call('tdc_set_league_fixture', { p_fixture_id: f.fixture_id, p_table_numbers: n === 'none' ? [] : [n] });
		});
	}
	// How a walkover is scored: the win condition to nothing
	function walkoverFrames(rule) {
		if (rule.win_type === 'best_of' || rule.win_type === 'sets') return Math.floor((rule.target || 1) / 2) + 1;   // sets: the sets a walkover gives (a director's score is in sets)
		return NUMBERLESS[rule.win_type] ? 1 : rule.target || 1;
	}

	// A league fixture's card, as a tournament match's (matchPage): the
	// summary once it is settled, the match page, and for whoever runs it
	// Start, the two walkovers, the score's squares beside the number boxes,
	// the lag, Publish, Use the frames, Clear result, its table and its own
	// win condition. A team night's score is its scorecard's (P5): the card
	// starts it, opens it and resets it.
	function leagueMatchPage(mk) {
		const m = SRC.get(mk), f = FIX.get(mk), sd = sidesOf(mk), page = div('');
		let r = resultOf(mk, sd);
		page.className = 'mg-mc';
		page.dataset.liveMk = mk;   // a match's card, drawn again by a live read (liveMatchCard)
		const names = sd.map(sideSaid), both = !!(sd[0].key && sd[1].key), singles = event.team_size === 1;
		const line = (t, cls) => page.append(node('p', 'mg-mc-line' + (cls ? ' ' + cls : ''), t));
		const again = () => { if (SRC.get(mk) && FIX.get(mk) && FIX.get(mk).fixture_id === f.fixture_id) TDCCard.swap(leagueMatchPage(mk)); else TDC.cardClose(cardDlg); };
		const act = (run) => write(cardEls.status, run).then((ok) => { if (ok) again(); return ok; });
		const settled = settledResult(r);
		const own = !locked();   // whoever runs it; anybody else sees the same card locked, without the buttons that act (matchPage)
		const started = !!(r && r.started), award = r && r.award ? r.award : null;
		const openGo = () => { if (f && f.match_id) page.append(openMatchButton(f.match_id, settled, started, singles ? 'Open the match page' : 'Open the scorecard', singles ? '/match/?id=' : '/match/?m=')); };
		if (!f) {
			if (!both) line(names[0] + ' has a bye.', 'is-muted');
			else if (!singles) line(names[0] + ' vs ' + names[1] + (started ? ': ' + r.home + '–' + r.away + (r.published ? '' : ', being played') : ''), 'is-muted');
			else page.append(scoresCard({ m, sd, r, names, lag: lagIn(r, sd, names, act, false), waiting: !started && !award }).el);
			openGo();
			return page;
		}
		// The score taken off and the match back to just started (tdc_reset_league_match keeps a record of what it cleared)
		const clear = async () => {
			if (f.overridden) await call('tdc_clear_match_override', { p_match_id: f.match_id });
			await call('tdc_reset_league_match', { p_fixture_id: f.fixture_id });
		};
		let typing = false, sc = null;
		if (!both) line(names[0] + ' has a bye.', 'is-muted');
		else if (!singles) line(names[0] + ' vs ' + names[1] + (started ? ': ' + r.home + '–' + r.away + '. A team night is scored on its scorecard.' : ''), started ? 'is-muted' : '');
		else {
			// Each score kept as a draft a moment after it is typed, as a tournament's
			// The dots on the square tapped or dragged to, or the number box typed
			// into, from the moment it is touched until its draft is back (UV, 9 Dec;
			// scoreSpot)
			let timer = null, waiting = null;
			const scoreAt = scoreDots(cardEls.status);
			const saveScore = (home, away, side) => {
				clearTimeout(timer);
				if (![home, away].every((v) => Number.isInteger(v) && v >= 0 && v <= FRAMES_MAX)) { TDC.status(cardEls.status, 'A score is a whole number from 0 to ' + FRAMES_MAX + '.', ''); if (waiting) { waiting.done(); waiting = null; } return; }
				if (!waiting) { let done; waiting = { p: new Promise((res) => { done = res; }), done: (v) => done(v) }; }
				const w = waiting;
				scoreAt(scoreSpot(sc.squares.el.querySelectorAll('.mg-sq-pick')[side]), w.p);
				timer = setTimeout(() => {
					waiting = null;
					typing = true;
					w.done(write(cardEls.status, () => call('tdc_set_match_override', { p_match_id: r.match_id, p_home_score: home, p_away_score: away,
						p_reason: 'Entered on the draw', p_mode: 'draft' })).then((ok) => {
						typing = false;
						if (!ok) return;
						r = resultOf(mk, sidesOf(mk)) || r;
						drawActions();
					}));
				}, 600);
			};
			let shownPublished = !!(r && r.published);
			// The lag, on the match's own settings, as a tournament's (lagPart)
			sc = scoresCard({ m, sd, r, names, waiting: !started && !award,
				lag: lagIn(r, sd, names, act, own && !!(r && r.match_id) && !r.published && !award),
				frameBack: own ? () => turnCard(m.title, matchPage(mk), -1) : null,
				onChange: (values, side) => {
					if (shownPublished) { shownPublished = false; sc.squares.set({ published: false }); }
					saveScore(values[0], values[1], side);
				} });
			page.append(sc.el);
			// A walkover: the match made if it is not, then a director's published
			// score at its win condition to nothing, kept as a walkover; the one
			// given, tapped again, undone (the match back to just started)
			if (own) page.append(hangRow(sd.map((x, k) => actCard('wo:' + (k ? 'away' : 'home'), 'W/O to ' + names[k], () => {
				if (award === (k ? 'away' : 'home')) {
					if (!confirm('Undo the walkover in ' + names[0] + ' vs ' + names[1] + '? The match goes back to just started.')) return false;
					return act(clear);
				}
				return act(async () => {
					const id = f.match_id || await call('tdc_create_league_match', { p_fixture_id: f.fixture_id });
					const n = walkoverFrames(matchRule(m.rk, m.i));
					await call('tdc_set_match_override', { p_match_id: id, p_home_score: k ? 0 : n, p_away_score: k ? n : 0, p_reason: WALKOVER, p_mode: 'final' });
				});
			}))));
		}
		openGo();
		// A level score publishes only where the league allows a draw (UV, 1 Jan 2027: Draws allowed decides)
		const levelOk = () => !!event.draws_allowed;
		// The card's buttons, always there, each greyed while it cannot act
		const acts = node('div', 'mg-mc-acts');
		acts.append(actCard('start', 'Start match', () => act(() => call('tdc_create_league_match', { p_fixture_id: f.fixture_id })), 'go'));
		if (singles) acts.append(
			// Publish: the score as it stands kept as final (the match finished with it)
			actCard('publish', 'Publish', () => act(() =>
				call('tdc_set_match_override', { p_match_id: r.match_id, p_home_score: r.home, p_away_score: r.away, p_reason: 'Entered on the draw', p_mode: 'final' })), 'go'),
			actCard('frames', 'Use the frames', () => {
				if (!confirm('Take your score off ' + names[0] + ' vs ' + names[1] + '? The match then counts its frames as they were played.')) return false;
				return act(() => call('tdc_clear_match_override', { p_match_id: r.match_id }));
			}),
			actCard('clear', 'Clear result', () => {
				if (!confirm('Clear ' + names[0] + ' vs ' + names[1] + '? Your score comes off, every frame played in it is deleted, and the match goes back to just started.')) return false;
				return act(clear);
			}, 'danger'));
		// A team night reset: every frame, both lineups and every signature
		// deleted, the match back at its lineups (the same match row, so the
		// captains' scorecard links keep working); a signed one too, asked more
		// firmly (DECISIONS 18 Nov, "Resetting a league night back to the schedule")
		else acts.append(actCard('reset', 'Reset the match', () => {
			const pair = names[0] + ' vs ' + names[1], score = r ? r.home + '–' + r.away : '0–0';
			const q = r && r.published
				? pair + ' was signed ' + score + '. Reset it anyway? Every frame, both lineups and the signatures are deleted, and the match goes back to its lineups.'
				: 'Reset ' + pair + ' (' + score + ')? Every frame and both lineups are deleted, and the match goes back to its lineups.';
			if (!confirm(q)) return false;
			return act(() => call('tdc_reset_league_match', { p_fixture_id: f.fixture_id }));
		}, 'danger'));
		// Off the schedule: a fixture with no match (tdc_remove_league_fixture)
		acts.append(actCard('remove', 'Remove from the schedule', () => {
			if (!confirm('Remove ' + (both ? names[0] + ' vs ' + names[1] : names[0] + '’s bye') + ' from the schedule?')) return false;
			return write(cardEls.status, () => call('tdc_remove_league_fixture', { p_fixture_id: f.fixture_id })).then((ok) => { if (ok) TDC.cardClose(cardDlg); });
		}, 'danger'));
		if (own) page.append(acts);
		// What each can do now, again after every draft
		function drawActions() {
			if (typing) return;
			const now = r && r.started, pub = !!(r && r.published), zero = !(r && (r.home || r.away));
			const can = (k) => {
				if (k === 'start') return both && !now && !award;
				if (k === 'publish') return !!now && !pub && !award && (r.home !== r.away || (levelOk() && !!r.home));
				if (k === 'frames') return !!now && !award && !!(r && r.overridden);
				if (k === 'clear') return !!now && !award;
				if (k === 'reset') return !!f.match_id;
				if (k === 'remove') return !both || (!now && !award);
				if (k.startsWith('wo:')) return award ? award === k.slice(3) : both && (!now || (!pub && zero));
				return false;
			};
			paintActs(page, can, (k) => k.startsWith('wo:') && award === k.slice(3));
		}
		drawActions();
		// Its table, kept at once: No table, or one of the tables in use
		const mine = Array.isArray(f.table_numbers) ? f.table_numbers : [];
		if (both && (tablesOf().length || mine.length)) {
			const list = tablesOf().slice(), night = nightOfMatch(mk);
			for (const n of mine) if (!list.includes(n)) list.push(n);
			const tbl = div('<div class="mg-mc-label">Table</div><p class="hint mg-mc-table-line"></p><div class="mg-sizes mg-mc-tables"></div>');
			tbl.className = 'mg-mc-table';
			const tablesSaid = (mine.length > 1 ? 'tables ' : 'table ') + mine.join(', ');
			tbl.querySelector('.mg-mc-table-line').textContent = finishedMatch(mk) ? (mine.length ? 'Played on ' + tablesSaid + '.' : 'Finished.')
				: mine.length ? 'T' + tablesSaid.slice(1) + '.' : 'No table yet.';
			const choices = tbl.querySelector('.mg-mc-tables');
			const choice = (value, words, on) => {
				const b = node('button', 'mg-size' + (on ? ' is-on' : ''), words);
				b.type = 'button';
				b.setAttribute('aria-pressed', on ? 'true' : 'false');
				b.addEventListener('click', () => TDC.busy(b, leagueSetTable(mk, value, cardEls.status).then((ok) => { if (ok) again(); }), cardEls.status));
				choices.append(b);
			};
			choice('none', 'No table', !mine.length);
			for (const n of list) {
				const other = night ? night.mks.find((k) => k !== mk && tablesOfMatch(k).includes(n) && !finishedMatch(k)) : null;
				choice(n, String(n) + (other ? ' · ' + pairSaid(other) : ''), mine.includes(n));
			}
			page.append(tbl);
		}
		// A made singles match's own win condition (a match not made yet plays its night's: the night's card)
		if (singles && f.match_id && !(r && r.award) && (own || SIGNED_IN)) {
			const rule = node('button', 'mg-entry mg-entry-settings is-top');
			rule.type = 'button';
			rule.dataset.noDots = '';
			rule.append(node('span', 'person-name', 'Win condition'), node('span', 'person-sub', ruleSaid(matchRule(m.rk, m.i))));
			rule.addEventListener('click', () => turnCard('Win condition', rulePage(mk), 1));
			page.prepend(rule);   // at the top, as a tournament match's (UV, 9 Dec)
		}
		return page;
	}

	// The night's card (new-ui.md §5.6), for whoever runs it, from a second
	// tap on the night's square or the night's heading over its matches: the
	// date and time (moves the whole night), the venue, the tables, the
	// night's own rules, Start all, Add a match, Remove night. Everything
	// kept at once but the screens with a Save of their own.
	function nightCard(key) {
		if (!mayOpen()) return;   // anybody's to open; locked, and without what acts, for whoever does not run it
		const n = nightByKey(key);
		if (!n) return;
		ensureCard();
		openCard(nightName(n), nightPage(key), null);
	}
	const nightStage = (n) => ({ p_stage_id: n.stage_id });
	function nightPage(key) {
		const n = nightByKey(key), page = div('');
		page.className = 'mg-night-card';
		if (!n) { page.append(node('p', 'mg-run-line', 'This night is no longer on the schedule.')); return page; }
		const again = (to) => { if (TDCCard.dlg && TDCCard.dlg.open) { if (nightByKey(to || key)) TDCCard.swap(nightPage(to || key)); else TDC.cardClose(cardDlg); } };
		const act = (run, said, to) => write(cardEls.status, run).then((ok) => { if (ok) { again(to); if (said) TDC.status(cardEls.status, said, 'success'); } return ok; });
		page.append(node('p', 'mg-run-line', nightWords(n) + '.'));
		const fixtures = n.mks.map((mk) => FIX.get(mk));
		if (n.stage_id) {
			page.append(openRow('Date and time', n.date ? nightName(n) + (nightTime(n) ? ' · ' + nightTime(n) : '') : 'No date yet', () => turnCard('Date and time', nightWhenPage(key), 1)));
			// The venue: the season's venues, the night's fixtures moved to the one chosen
			if (event.venues.length > 1) {
				const ids = [...new Set(fixtures.map((f) => f.venue_id || ''))];
				const field = div('<div class="field"><label for="mg-night-venue">Venue</label><select id="mg-night-venue"></select></div>');
				const pick = field.querySelector('select');
				if (ids.length !== 1 || !ids[0]) pick.append(new Option(ids.length > 1 ? 'More than one' : 'Not set', ''));
				for (const v of event.venues) pick.append(new Option(v.name, v.id));
				pick.value = ids.length === 1 ? ids[0] : '';
				pick.addEventListener('change', () => { if (pick.value) TDC.busy(pick, act(() => call('tdc_set_league_night', Object.assign(nightStage(n), { p_venue_id: pick.value })), 'The night’s venue is set.'), cardEls.status); });
				page.append(field.firstElementChild);
			}
			page.append(openRow('Tables', tablesOf().length ? formatTables(tablesOf()) : 'None yet', () => {
				const tables = tablesPage(null);
				tables.tdcBack = () => turnCard(nightName(nightByKey(key) || n), nightPage(key), -1);
				turnCard('Tables', tables, 1);
			}));
			const rk = 'n' + n.round;
			page.append(openRow('Win condition', ruleSaid(roundRule(rk)) + (sameRule(roundRule(rk), ruleOfEvent()) ? ' · the season’s' : ' · this night’s own'), () => turnCard('Win condition', nightRulePage(key), 1)));
			const disc = n.rules.discipline || event.discipline;
			page.append(openRow('Discipline', (TDCMatchDef.DISCIPLINE[disc] || disc) + (disc === event.discipline ? ' · the season’s' : ' · this night’s own'), () => turnCard('Discipline', nightDisciplinePage(key), 1)));
			const todo = fixtures.filter((f) => !f.is_bye && !f.match_id).length;
			const row = node('div', 'mg-run-actions');
			if (todo && !locked()) row.append(actButton('btn-primary', 'Start all (' + matchesSaid(todo) + ')', () => act(() => call('tdc_start_league_night', nightStage(n)), 'Started. Players score on the match page; tap a match to enter or correct a score.')));
			if (row.childNodes.length) page.append(row);
		} else {
			page.append(node('p', 'mg-run-line is-muted', n.skipped ? 'A skipped night: nothing is scheduled on it.' : 'Nothing is scheduled on this night yet.'));
		}
		if (locked()) return page;   // what is set, and nothing that acts (Add a match, Remove night)
		// Add a match, at once: to this night's round and time (a night with nothing yet becomes a new round)
		const teams = [...LG.teams.entries()].sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true, sensitivity: 'base' }));
		const add = div('<p class="mg-add-head">Add a match</p><div class="mg-when-row mg-night-add"><div class="field"><label for="mg-night-home">Home</label><select id="mg-night-home"></select></div>' +
			'<div class="field"><label for="mg-night-away">Away</label><select id="mg-night-away"></select></div></div>');
		const home = add.querySelector('#mg-night-home'), away = add.querySelector('#mg-night-away');
		home.append(new Option('Choose', ''));
		away.append(new Option('Nobody: a bye', ''));
		for (const [id, name] of teams) { home.append(new Option(name, id)); away.append(new Option(name, id)); }
		const addRow = node('div', 'mg-run-actions');
		addRow.append(actButton('btn-secondary', 'Add the match', () => {
			if (!home.value) { TDC.status(cardEls.status, 'Choose who is at home first.', ''); return false; }
			if (home.value === away.value) { TDC.status(cardEls.status, 'A side cannot play itself.', ''); return false; }
			const round = n.round ?? Math.max(0, ...NIGHTS.map((x) => x.round || 0)) + 1;
			const to = 'r' + round;
			if (!n.stage_id) chosenNight = to;   // the night it becomes
			return act(() => call('tdc_add_league_fixture', { p_league_season_id: CID, p_round: round, p_home_team_id: home.value, p_away_team_id: away.value || null,
				p_scheduled_at: n.date ? instant(n.date, n.time) : null, p_table_numbers: [] }), 'Match added.', to);
		}));
		page.append(...add.childNodes, addRow);
		if (n.stage_id) {
			const loose = fixtures.filter((f) => !f.match_id).length, kept = fixtures.length - loose;
			const foot = node('div', 'mg-run-actions mg-night-remove');
			foot.append(actButton('btn-danger', 'Remove night', () => {
				if (!loose) { TDC.status(cardEls.status, 'Every match on this night has been started. Clear a match’s result on its card first.', ''); return false; }
				if (!confirm('Remove ' + matchesSaid(loose) + ' on ' + nightName(n) + ' from the schedule?' + (kept ? '\n\n' + matchesSaid(kept) + ' already started ' + (kept === 1 ? 'stays' : 'stay') + '.' : ''))) return false;
				return act(() => call('tdc_remove_league_night', nightStage(n)), kept ? 'Removed. The started ' + (kept === 1 ? 'match stays' : 'matches stay') + '.' : '');
			}));
			page.append(foot);
		}
		return page;
	}
	// The night moved: a date and a time, every match of it not yet signed going with it (tdc_set_league_night)
	function nightWhenPage(key) {
		const n = nightByKey(key);
		const page = div('<div class="mg-when-row"><div class="field"><label for="mg-night-date">Date</label><input type="date" id="mg-night-date"></div>' +
			'<div class="field"><label for="mg-night-time">Time</label><input type="time" id="mg-night-time"></div></div>' +
			'<p class="hint">Moves the whole night: every match on it that has not been signed.</p>');
		const date = page.querySelector('#mg-night-date'), time = page.querySelector('#mg-night-time');
		date.value = n.date || '';
		time.value = nightTime(n) || event.time || '';
		const back = () => turnCard(nightName(nightByKey(key) || n), nightPage(key), -1);
		page.tdcBack = back;
		page.tdcSave = () => {
			if (!date.value) { TDC.status(cardEls.status, 'Choose the date the night moves to.', ''); return false; }
			return write(cardEls.status, () => call('tdc_set_league_night', Object.assign(nightStage(n), { p_starts_at: instant(date.value, time.value) }))).then((ok) => {
				if (ok) { back(); TDC.status(cardEls.status, 'The night is moved.', 'success'); }
				return false;   // the card stays, back on the night
			});
		};
		return page;
	}
	// A night's own rules, laid over the season's (tdc_set_league_night_rules):
	// the keys that differ and no others, so a later change to the season's
	// still reaches the night's other rules
	function keepNightRules(n, changed, back) {
		const own = Object.assign({}, n.rules, changed);
		for (const k of Object.keys(own)) if (own[k] === undefined) delete own[k];
		return write(cardEls.status, async () => {
			const done = await call('tdc_set_league_night_rules', { p_stage_id: n.stage_id, p_rules: own });
			keepNightRules.kept = done && done.matches_kept > 0 ? done.matches_kept : 0;
		}).then((ok) => {
			if (ok) {
				back();
				const kept = keepNightRules.kept;
				// Matches under way follow since 9 Dec (20261209121219); kept: handed in,
				// settled, or a team night's card under way
				TDC.status(cardEls.status, kept ? matchesSaid(kept) + ' ' + (kept === 1 ? 'keeps' : 'keep') + ' the rules ' + (kept === 1 ? 'it' : 'they') + ' had: handed in, settled, or a team night under way.' : 'The night’s rules are saved.', kept ? '' : 'success');
			}
			return false;
		});
	}
	function nightRulePage(key) {
		const n = nightByKey(key), rk = 'n' + n.round, c = winControls(Object.assign({ sport: event.sport }, roundRule(rk))), fallback = ruleOfEvent();
		const row = node('div', 'mg-card-row mg-rule-reset');
		const reset = node('button', 'btn btn-secondary btn-sm', 'Reset to the season’s');
		reset.type = 'button';
		reset.dataset.noDots = '';
		reset.addEventListener('click', () => c.set(fallback));
		row.append(reset);
		c.body.append(row);
		const back = () => turnCard(nightName(nightByKey(key) || n), nightPage(key), -1);
		c.body.tdcBack = back;
		c.body.tdcSave = () => {
			const changes = c.read();
			if (!changes) return false;
			const rule = ruleOnly(Object.assign({}, roundRule(rk), changes)), same = sameRule(rule, fallback);
			return keepNightRules(n, { win_condition_type: same ? undefined : rule.win_type, win_condition_target: same ? undefined : rule.target,
				max_match_minutes: same ? undefined : rule.win_type === 'timed' ? rule.minutes : 0 }, back);
		};
		return c.body;
	}
	function nightDisciplinePage(key) {
		const n = nightByKey(key);
		let picked = n.rules.discipline || event.discipline;
		const row = div('');
		row.className = 'mg-disciplines';
		const mark = () => row.querySelectorAll('.mg-discipline').forEach((b) => {
			const on = b.dataset.discipline === picked;
			b.classList.toggle('is-on', on);
			b.setAttribute('aria-pressed', on ? 'true' : 'false');
		});
		row.append(...Object.entries(TDCMatchDef.disciplinesOf(event)).map(([k, name]) => {
			const card = document.createElement('button');
			card.type = 'button';
			card.className = 'mg-discipline';
			card.dataset.discipline = k;
			card.dataset.noDots = '';
			card.innerHTML = rackSvg(rackOf(k)) + '<span class="mg-discipline-name"></span>';
			card.querySelector('.mg-discipline-name').textContent = name;
			card.addEventListener('click', () => { picked = k; mark(); });
			return card;
		}));
		mark();
		const page = div('');
		page.append(row, node('p', 'hint', 'The season plays ' + (TDCMatchDef.DISCIPLINE[event.discipline] || event.discipline) + '. Choose it again to put this night back to the season’s.'));
		const back = () => turnCard(nightName(nightByKey(key) || n), nightPage(key), -1);
		page.tdcBack = back;
		page.tdcSave = () => keepNightRules(n, { discipline: picked === event.discipline ? undefined : picked }, back);
		return page;
	}

	// Run the night (new-ui.md §5.3, §5.7), from the draw's empty space, for
	// whoever runs it: Make the schedule from the settings the season keeps
	// (tdc_make_league_schedule: the Format card's, the Season dates card's
	// and the Tables card's, through today's generator), Start all for the
	// chosen night, and Clear the schedule.
	function leagueRunCard() {
		if (event.season_format !== 'fixed') { leagueNightRunCard(); return; }   // nights that are tournaments, or made on the night
		const body = div(''), line = (t, cls) => body.append(node('p', 'mg-run-line' + (cls ? ' ' + cls : ''), t));
		const fixtures = [...FIX.values()], started = fixtures.filter((f) => f.match_id).length, nights = NIGHTS.filter((n) => n.count).length;
		const night = nightByKey(chosenNight);
		line(fixtures.length ? matchesSaid(fixtures.length) + ' over ' + nights + (nights === 1 ? ' night' : ' nights') + (started ? ', ' + started + ' started.' : '.') : 'No schedule yet.');
		// What Make the schedule will use, in a line, and where each is set
		const uses = ['each pair meets ' + (event.meets === 1 ? 'once' : event.meets === 2 ? 'twice' : event.meets + ' times'), event.per_night + (event.per_night === 1 ? ' round a night' : ' rounds a night')];
		if (event.date) uses.push((event.weekday != null && WEEKDAY[event.weekday] ? (event.every === 2 ? 'every 2nd ' : '') + WEEKDAY[event.weekday] + 's ' : (event.every === 2 ? 'every 2 weeks ' : 'weekly ')) + 'from ' + shortDay(event.date));
		if (event.time) uses.push(event.time);
		if (event.skipped.length) uses.push(event.skipped.length + (event.skipped.length === 1 ? ' night skipped' : ' nights skipped'));
		if (tablesOf().length && event.tables_per_match) uses.push('tables ' + formatTables(tablesOf()) + ', ' + event.tables_per_match + ' a match');
		line('Make the schedule uses: ' + uses.join(' · ') + '. Set on the Format, Season dates and Tables cards.', 'is-muted');
		if (!event.date) line('No first night is set, so the rounds will have no dates yet.', 'is-muted');
		const row = node('div', 'mg-run-actions');
		const make = (replace) => write(cardEls.status, () => call('tdc_make_league_schedule', { p_league_season_id: CID, p_replace: replace, p_detach_matches: replace }));
		row.append(actButton('btn-primary', fixtures.length ? 'Make the schedule again' : 'Make the schedule', async () => {
			if (fixtures.length && !confirm('Replace the whole schedule?' + (started ? '\n\n' + matchesSaid(started) + (started === 1 ? ' has' : ' have') + ' already been started. ' +
				(started === 1 ? 'It stays' : 'They stay') + ' in the records, but ' + (started === 1 ? 'it leaves' : 'they leave') + ' the schedule.' : ''))) return;
			chosenNight = null;   // a fresh schedule opens on its own next night
			if (await make(!!fixtures.length)) TDC.cardClose(cardDlg);
		}));
		const todo = night ? night.mks.filter((mk) => !FIX.get(mk).is_bye && !FIX.get(mk).match_id).length : 0;
		if (todo) row.append(actButton('btn-primary', 'Start all on ' + nightName(night) + ' (' + matchesSaid(todo) + ')', async () => {
			if (await write(cardEls.status, () => call('tdc_start_league_night', nightStage(night)))) TDC.cardClose(cardDlg);
		}));
		if (fixtures.length) row.append(actButton('btn-danger', 'Clear the schedule', async () => {
			if (!confirm('Clear the whole schedule?' + (started ? '\n\n' + matchesSaid(started) + (started === 1 ? ' has' : ' have') + ' already been started. ' +
				(started === 1 ? 'It is' : 'They are') + ' kept, but ' + (started === 1 ? 'it leaves' : 'they leave') + ' the schedule.' : ''))) return;
			chosenNight = null;
			if (await write(cardEls.status, () => call('tdc_clear_league_fixtures', { p_league_season_id: CID, p_detach_matches: true }))) TDC.cardClose(cardDlg);
		}));
		body.append(row);
		openCard('Run the night', body, null);
	}

	// A place dropped (new-ui.md §5.7: "A no-show: drag a player onto another
	// place to swap, or the match onto next week's square"), kept at once:
	// - onto another place of the night: the two change places (the 30 Nov
	//   swap, tdc_swap_league_fixture_sides), asked first only where a match
	//   is already started there;
	// - onto another night's square: the match moves to that night, to the end
	//   of it, at its time (tdc_set_league_fixture; a night with nothing yet
	//   becomes a new round);
	// - onto a table: put on it (leagueSetTable).
	async function leagueDropOn(from, to) {
		const A = from.dataset.mk, fa = FIX.get(A);
		if (!fa || !SRC.get(A)) return;
		TDC.status(statusEl, '', '');
		if (to.dataset.table) { TDC.busy(to, leagueSetTable(A, Number(to.dataset.table), statusEl), statusEl); return; }   // the dots on the table
		if (to.dataset.night) {
			const n = nightByKey(to.dataset.night), said = pairSaid(A);
			if (!n) return;
			if (fa.match_status === 'complete') { TDC.status(statusEl, 'A signed match stays on the night it was played.', ''); return; }
			const round = n.round ?? Math.max(0, ...NIGHTS.map((x) => x.round || 0)) + 1;
			const when = n.date ? { p_scheduled_at: instant(n.date, n.time) } : { p_clear_schedule: true };
			const ok = await TDC.busy(to, write(statusEl, () => call('tdc_set_league_fixture', Object.assign({ p_fixture_id: fa.fixture_id, p_round: round }, when))), statusEl);
			if (ok) TDC.status(statusEl, said + ' moved to ' + nightName(n) + '.', 'success');
			return;
		}
		const B = to.dataset.mk, fb = FIX.get(B);
		if (!fb) return;
		const ja = Number(from.dataset.slot), jb = Number(to.dataset.slot), sa = sidesOf(A)[ja], sb = sidesOf(B)[jb];
		if (!sa.key) { TDC.status(statusEl, 'Drag a player onto another place to swap the two.', ''); return; }
		const started = [fa, fb].filter((x) => x.match_id).length;
		if (started && !confirm('Swap ' + sideSaid(sa) + ' and ' + sideSaid(sb) + '?\n\nA match already started here is taken off if nothing has been played in it; one with frames played stops the swap.')) return;
		const said = sideSaid(sa) + ' and ' + sideSaid(sb) + ' swapped.';
		const ok = await TDC.busy(to, write(statusEl, () => call('tdc_swap_league_fixture_sides', { p_fixture_a: fa.fixture_id, p_side_a: ja ? 'away' : 'home', p_fixture_b: fb.fixture_id, p_side_b: jb ? 'away' : 'home' })), statusEl);
		if (ok) TDC.status(statusEl, said, 'success');
	}

	/* ---------- Start ---------- */
	TDCLoader.hold((async () => {
		// A link from an old league address says so (&k=league, the forwards'):
		// a league's words then, whatever else can be found out
		const SAID_LEAGUE = new URLSearchParams(location.search).get('k') === 'league';
		if (CID && !UUID.test(CID)) {
			const w = SAID_LEAGUE ? 'league' : 'tournament';
			TDC.status(statusEl, 'TDC (Error): that is not a ' + w + '’s link (?c= takes the ' + w + '’s id).', 'error');
			console.error('[' + AREA + '] ?c= is not an id: ' + CID);
			return;
		}
		try { await readMe(); }
		catch (e) { TDC.error(AREA, 'who is signed in could not be read, so the page shows as to someone signed out.', e, statusEl); }
		let found;
		try { found = await load(); }
		catch (e) { TDC.error(AREA, 'the ' + (SAID_LEAGUE ? 'league' : 'tournament') + ' could not be read.', e, statusEl); return; }
		if (!found) {
			// Not there, or not public and nobody signed in: the read says the same
			// for both, so a stranger learns nothing of an unlisted tournament.
			// Said in a league's words for a league season's id
			// (tdc_competition_kind: only which words to use) or an old league
			// address (7 Dec; new-ui.md §9, P3's note)
			let w = SAID_LEAGUE ? 'league' : 'tournament';
			if (!SAID_LEAGUE) {
				const kind = await rpc('tdc_competition_kind', { p_competition_id: CID });
				if (kind.error) console.error('[' + AREA + '] what this id is could not be read, so the page says tournament.', kind.error);
				else if (kind.data === 'league') w = 'league';
			}
			if (!SIGNED_IN) { TDC.status(statusEl, 'Sign in to see this ' + w + '.', ''); TDC.requireSession(AREA); return; }
			TDC.status(statusEl, 'TDC (Error): there is no such ' + w + ', or it has been deleted.', 'error');
			console.error('[' + AREA + '] tdc_competition_view answered nothing for ' + CID + '.');
			return;
		}
		// Whoever runs it: the draw brought up to date first, as the live draw
		// page does on load (tdc_resolve_draw moves people up, starts what is
		// ready, hands out tables), then read again
		if (RUNS && !viewing && FIX.size && !LEAGUE) {
			const { error } = await rpc('tdc_resolve_draw', { p_tournament_id: CID });
			if (error) TDC.showSupabaseError(AREA, error, statusEl);
			else {
				try { await load(); }
				catch (e) { TDC.error(AREA, 'the tournament could not be read again after bringing the draw up to date.', e, statusEl); return; }
			}
		}
		if (!CID) {
			if (new URLSearchParams(location.search).get('deleted')) TDC.status(statusEl, 'Deleted. This is a new tournament: name it to create it.', 'success');
			else if (!SIGNED_IN) TDC.status(statusEl, 'A new ' + what() + '. Sign in to create it.', '');
		}
		// Every script of the page is in before the first drawing: a demo's database, in the
		// phone, can answer sooner than the TV page's own script loads, which then never
		// heard of the drawing (tellDrawn) and left its side empty
		if (document.readyState === 'loading') await new Promise((done) => document.addEventListener('DOMContentLoaded', done, { once: true }));
		document.getElementById('mg-sport-step').hidden = false;
		document.getElementById('mg-rules-step').hidden = false;
		// A league's fixtures, and the Tables card under them, above the players
		// and teams (UV, 9 Dec). On this page only: the TV lays its own out
		const entities = document.getElementById('mg-entities-step');
		if (LEAGUE && entities && entities.parentNode.classList.contains('mg-page'))
			for (const id of ['mg-matches-step', 'mg-tables-step']) { const el = document.getElementById(id); if (el) entities.before(el); }
		for (const id of ['mg-entities-step', 'mg-matches-step']) { const el = document.getElementById(id); if (el) el.hidden = !CID; }
		drawAll();
		try {
			// The banner (parts/banner.js): the pool table opened at once, each part's
			// tap opening its card (onPart, below)
			const CARDS = { status: statusCard, picture: pictureCard, name: nameCard, series: seriesCard, when: whenCard, venues: venueCard, officials: whoCard, qr: qrCard, code: codeCard, sanctioned: () => TDCSanctioned.open(LEAGUE ? 'league' : 'tournament'), space: detailsCard };
			await TDCBanner.mount({ list, step: document.getElementById('mg-sport-step'), area: AREA, statusEl, shadows: SHADOWS,
				onPart: (part) => {
					// Everybody's: the QR, the trophy and the details. The rest for whoever runs it,
					// and locked for anybody else once there is a tournament (UV, 8
					// Dec), but for the picture and the short code, which hold nothing
					// more to see than the banner shows
					if (part === 'qr' || part === 'sanctioned' || part === 'space' || !locked()) CARDS[part]();
					else if (CID && part !== 'picture' && part !== 'code') CARDS[part]();
				} }, bannerView());
		} catch (e) {
			TDC.error(AREA, 'the pool table could not be drawn.', e, statusEl);
		}
		// The page has drawn: the loading screen goes, and what still loads (the
		// ratings) shows its own dots (UV, 20 Dec)
		TDCLoader.shown();
		showSeenAs();
		showTaps();
		splitArrows();
		enterAsWanted();
		listen();
		checkDrift();
		fillRatings();
		if (TDCDemo.on && typeof TDCGuide !== 'undefined') TDCGuide.demo(LEAGUE ? 'league' : 'tournament', CID);   // a demo made to show a part of it: its guide (the TV page has none)
	})(), AREA);
})();
