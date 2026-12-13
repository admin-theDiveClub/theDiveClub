// Starting something new from a pop-up card (UV, 12 Dec; ui-list 353), for any
// page: the home page's four cards under New. TDCNewEvent.open(kind):
//
//   singles      New 1 : 1 Match: singles, doubles or scotch doubles (UV, 13 Dec),
//                the players by search. Create starts the match (tdc_start_match,
//                the quietest rules, as New Match with nothing changed), tells
//                them and opens the scorecard.
//   teams        New Team Match (UV, 13 Dec): two teams, a name each and up to
//                seven players, who play as individuals, everybody against
//                everybody once. Create starts it with at least one player; the
//                rest are added on its scorecard (parts/team-match.js).
//   Both show the two sides beside each other, a card each, their players in them
//   as the home page's Players card, you in the first place (UV, 13 Dec). A cross
//   takes anybody out, you too: you referee the match and keep everything (UV).
//   Over them the scorecard drawn small (TDCFields.matchDrawing; UV, 13 Dec),
//   following the type and who is in.
//   whoPlays(o) is the type, the preview, the two sides and the search on their own,
//   for a match that exists (match.js, parts/team-match.js): until the first frame.
//   tournaments  New Tournament, and leagues, New League: the name alone.
//                Create makes it as its own page's first Save would
//                (competition.js, createWith and createLeague: keep these in
//                step) and opens it.
//
// Each has Demo just before Create (UV, 12 Dec). A match's demo is a scorecard
// that keeps nothing: its sides are held in this tab and /match/?demo=1 plays
// them with no match in the database behind it (match.js). A tournament's and a
// league's are not wired yet (UV: "Add the toggles now. We will wire them
// later"): Create says so and makes nothing.
//
// What one page hands the next is kept for this tab (hand, handed):
//   demo  { home, away: [player…], rules, scheduled_at, referee }   /match/?demo=1
//
// Needs: tdc.js, match-settings.js, parts/common.js, parts/card.js; parts.css,
// and league.css for a person's row in the search.
const TDCNewEvent = (() => {
	'use strict';
	const AREA = 'New event';
	const TEAM = 7;   // the most a team match has a side
	const line = () => TDCCard.els.status;
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

	// ─── From one page to the next, in this tab ───
	const KEY = { demo: 'tdc.match.demo' };
	const hand = (what, value) => sessionStorage.setItem(KEY[what], JSON.stringify(value));
	const handed = (what) => JSON.parse(sessionStorage.getItem(KEY[what]) || 'null');
	function openDemo(match) {
		hand('demo', match);
		location.href = '/match/?demo=1';
	}

	// kind: what happened (opponent_added, time_set, deleted…). The page sends only which match and what happened. Who to tell and what to
	// say are decided by the function from the match itself, so this cannot be
	// used to push arbitrary text at anybody. A failure is logged and ignored, as
	// the match exists either way.
	async function tell(matchId, kind) {
		try {
			const { data, error } = await supabaseClient.functions.invoke('notify-card', {
				body: { match_id: matchId, kind }
			});
			if (error) {
				console.error('[' + AREA + '] could not tell the others about the match.', error);
				return;
			}
			if (data && data.sent === 0) console.log('[' + AREA + '] nobody notified: ' + (data.note || 'no devices'));
		} catch (err) {
			console.error('[' + AREA + '] could not tell the others about the match.', err);
		}
	}

	// ─── The parts ───
	// Demo, and what reads it
	function demoSwitch() {
		const field = node('div', 'field field-beside ne-demo'), label = node('label', null, 'Demo'), box = node('input');
		box.type = 'checkbox';
		box.id = 'ne-demo';
		label.htmlFor = box.id;
		field.append(label, box, node('div', 'hint', 'Try it out: nothing is saved.'));
		return { el: field, get on() { return box.checked; } };
	}
	// A search for somebody with an account, as New Match's; you too, once you are out
	const search = (label, taken, onPick) => TDCParts.addBox({
		id: 'ne-search', label, placeholder: 'Search by name',
		none: 'Nobody by that name. They need an account to be played against here.',
		find: async (term) => (await TDCCard.call('tdc_search_referees', { p_query: term, p_limit: 20 })).filter((p) => !taken().has(p.id))
			.map((p) => ({ pic: TDCParts.face(p.avatar_path, p.display_name), name: p.display_name, sub: under(p), value: p })),
		onPick, onError: (e) => TDC.showSupabaseError(AREA, e, line())
	});
	const under = (p) => (p.full_name && p.full_name !== p.display_name ? TDC.fullName(p.full_name, p.surname) : null);
	const me = async () => {
		const session = await TDC.requireSession(AREA);
		return session ? TDC.getMyPlayer(AREA, session.user.id, line()) : null;
	};

	// ─── The two sides of a match (UV, 13 Dec) ───
	// A card each, beside each other, `size` places in each: a player as the home page's
	// Players card (filled, the picture over the name) with a cross, or an empty place,
	// whose tap makes it the side the search adds to. You are in the first place of the
	// first from the start, read as the pop-up opens.
	const SIDES = ['home', 'away'];
	const other = (side) => (side === 'home' ? 'away' : 'home'), ELSE = { home: 'Home', away: 'Away' };
	// size: places a side; words(size): what your side and the other are called; given:
	// { home, away } and mine, for a match that exists (you are then not put in).
	// team: the two names, for a team match: a name to type over each side, and the
	// places one more than its players, up to size
	function sides(size, words, given, team) {
		const el = node('div', 'ne-sides'), note = node('p', 'ne-said');
		const seats = given ? { home: given.home.slice(), away: given.away.slice() } : { home: [], away: [] }, parts = {};
		let mine = given ? given.mine : null, to = 'away', reading = given ? Promise.resolve(true) : null;
		for (const side of SIDES) {
			const box = node('section', 'ne-side');
			parts[side] = { head: team ? TDCParts.input('text', team[side] || '', { maxlength: '80', autocomplete: 'off', placeholder: ELSE[side], 'aria-label': ELSE[side] + ' team’s name' }) : node('p', 'ne-side-head'), places: node('div', 'ne-places') };
			if (team) parts[side].head.classList.add('ne-side-name');
			box.append(parts[side].head, parts[side].places);
			el.append(box);
		}
		const all = () => [...seats.home, ...seats.away], held = (side) => (side === 'home' && !mine && !given ? 1 : 0);   // your place, until you are read
		const full = (side) => seats[side].length + held(side) >= size;
		const yours = () => (mine ? SIDES.find((s) => seats[s].some((p) => p.id === mine.id)) : given ? undefined : 'home');   // undefined once you are out
		const typed = (side) => parts[side].head.value.trim();
		const name = (side) => (team ? typed(side) || ELSE[side] : !yours() ? ELSE[side] : words(size)[side === yours() ? 0 : 1]);
		function seat(side, p) {
			const box = node('div', 'ne-seat');
			box.append(TDCParts.face(p.avatar_path, p.display_name), node('span', 'ne-seat-name', p.display_name),
				TDCParts.cross('Take ' + (mine && p.id === mine.id ? 'yourself' : p.display_name) + ' out', () => {
					seats[side] = seats[side].filter((x) => x !== p);
					to = side;
					draw();
					parts[side].places.querySelector('.is-empty').focus({ preventScroll: true });
				}));
			return box;
		}
		function empty(side) {
			const b = node('button', 'ne-seat is-empty');
			b.type = 'button';
			b.dataset.noDots = '';
			b.innerHTML = TDCParts.ring('plus');
			b.append(node('span', 'ne-seat-name', 'Add a player'));
			b.addEventListener('click', () => { to = side; paint(); find.input.focus(); });
			return b;
		}
		const find = search('Player', () => new Set(all().map((p) => p.id)), (p) => {
			seats[to].push(p);
			draw();
			if (!find.el.hidden) find.input.focus();
		});
		const self = { el, note, find, seats, onPaint: null, all, full, name, typed, yours, resize: (n) => { size = n; for (const side of SIDES) seats[side] = seats[side].slice(0, n); to = full('away') ? 'home' : 'away'; draw(); }, get size() { return size; }, get mine() { return mine; }, get to() { return to; }, set to(side) { to = side; },
			// You, put in the first place; the places wait on the dots until then
			// True once you are there; asked again by Create if it failed
			fill: () => {
				if (!reading) reading = TDC.busy(parts.home.places, me(), line()).then((p) => {
					if (p) { mine = p; seats.home.unshift(p); draw(); } else reading = null;   // getMyPlayer has said why
					return !!p;
				}, (e) => { reading = null; TDC.error(AREA, 'could not load your player profile.', e, line()); return false; });
				return reading;
			} };
		function paint() {
			if (full(to) && !full(other(to))) to = other(to);
			for (const side of SIDES) {
				if (!team) parts[side].head.textContent = name(side);
				parts[side].places.replaceChildren(...(held(side) ? [node('div', 'ne-seat is-empty')] : []), ...seats[side].map((p) => seat(side, p)),
					...Array.from({ length: team ? (full(side) ? 0 : 1) : size - seats[side].length - held(side) }, () => empty(side)));
			}
			note.textContent = yours() || (given && !given.maker) ? '' : 'You are not playing, so you will referee this match.';
			find.el.hidden = full('home') && full('away');
			if (self.onPaint) self.onPaint();
		}
		const draw = () => TDC.cardResize(TDCCard.dlg, () => { TDC.status(line(), '', ''); paint(); find.reset(); });
		self.paint = paint;
		return self;
	}

	// ─── The type, the preview, the sides and the search ───
	const SHARED = ['singles', 'doubles', 'scotch_doubles'], A_SIDE = { singles: 1, doubles: 2, scotch_doubles: 2, team: TEAM };   // players a side
	const SAID = (size) => (size === 1 ? ['You', 'Your opponent'] : ['Your side', 'Opponents']);
	const ids = (list) => list.map((p) => p.id);
	// o: { type, home, away, mine, maker (you made it), target, names } for a match that
	// exists, or nothing (or type 'team' alone) for a new one. → { parts (to append), both, type, read() }:
	// read() is the sides as the database takes them, or null once it has said what
	// is missing
	function whoPlays(o = {}) {
		let type = o.type || 'singles';
		if (type === 'team') return teamPlays(o);
		const both = sides(A_SIDE[type], SAID, o.home ? o : null), drawing = node('div', 'ne-preview');
		const choice = TDCFields.typeChoice(SHARED, type, (t) => { type = t; both.resize(A_SIDE[t]); });
		both.onPaint = () => { drawing.innerHTML = TDCFields.matchDrawing({ type, target: o.target || TDCMatchDef.DEFAULT_RULES.win_condition_target, seats: { home: both.seats.home.length || (both.mine || o.home ? 0 : 1), away: both.seats.away.length } }); };
		both.paint();
		return { parts: [choice, drawing, both.el, both.note, both.find.el], both, get type() { return type; },
			read() {
				if (both.full('home') && both.full('away')) return { p_home: ids(both.seats.home), p_away: ids(both.seats.away), p_type: type };
				TDC.status(line(), type !== 'singles' ? 'Fill every place first.' : both.yours() ? 'Add who you are playing first.' : 'Add both players first.', '');
				return null;
			} };
	}

	// A team match's: no type to choose, a name a team, any number from one to TEAM a
	// side; it can be scored once the two are level, two or more
	function teamPlays(o) {
		const both = sides(TEAM, SAID, o.home ? o : null, o.names || {}), drawing = node('div', 'ne-preview'), count = node('p', 'ne-said');
		// Which side the search adds to, before it (the add box's drop-down)
		const to = node('select'), row = node('div', 'mg-add-row');
		to.setAttribute('aria-label', 'Which team');
		to.append(...SIDES.map((side) => { const x = node('option'); x.value = side; return x; }));
		to.addEventListener('change', () => { both.to = to.value; });
		both.find.input.replaceWith(row);
		row.append(to, both.find.input);
		const named = () => [...to.options].forEach((x) => { x.textContent = both.name(x.value); x.disabled = both.full(x.value); });
		both.el.addEventListener('input', named);
		both.onPaint = () => {
			named();
			to.value = both.to;
			const n = { home: both.seats.home.length || (both.mine || o.home ? 0 : 1), away: both.seats.away.length }, level = n.home === n.away && n.home > 1;
			drawing.innerHTML = TDCFields.matchDrawing({ type: 'team', size: Math.max(n.home, n.away, 2), seats: n });
			count.textContent = level ? 'Everybody plays everybody on the other team once: ' + n.home * n.home + ' frames.'
				: 'Both teams need the same number of players, two or more, to start scoring. Add the rest now or later.';
		};
		both.paint();
		return { parts: [drawing, both.el, count, both.note, both.find.el], both, type: 'team', read() {
			for (const side of SIDES) if (both.typed(side).length === 1) { TDC.status(line(), 'A team’s name is at least two letters.', ''); return null; }
			if (!both.all().some((p) => o.home || !both.mine || p.id !== both.mine.id)) { TDC.status(line(), 'Add at least one player first.', ''); return null; }
			return { p_home: ids(both.seats.home), p_away: ids(both.seats.away), p_type: 'team', p_home_name: both.typed('home') || null, p_away_name: both.typed('away') || null };
		} };
	}

	// ─── The four ───
	// A match, of either kind: made as it stands, the others told, its scorecard opened
	function match(o) {
		const page = node('div', 'ne-page'), who = whoPlays(o), { both } = who, demo = demoSwitch();
		page.append(...who.parts, demo.el);
		page.tdcShown = both.fill;
		page.tdcSave = async () => {
			if (!(await both.fill())) return false;
			const given = who.read();
			if (!given) return false;
			const rules = Object.assign({}, TDCMatchDef.DEFAULT_RULES);
			if (demo.on) {
				if (who.type === 'team') { TDC.status(line(), 'A demo team match can’t be made yet. Switch Demo off to create a real one.', ''); return false; }
				openDemo({ home: both.seats.home, away: both.seats.away, type: who.type, rules, referee: both.yours() ? null : both.mine });
				return true;
			}
			const id = await TDCCard.call('tdc_start_match', Object.assign(given, { p_rules: rules }));
			if (!id) throw new Error('the match was not created and no reason was given.');
			await tell(id, 'opponent_added');   // awaited: the page is about to leave
			location.href = '/match/?m=' + encodeURIComponent(id);
			return true;
		};
		return page;
	}

	// An event's name, and nothing else (UV: "No other details needed to start a new event")
	function named(what, make) {
		const page = node('div', 'ne-page'), demo = demoSwitch();
		const name = TDCParts.input('text', '', { maxlength: '120', autocomplete: 'off' });
		name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); TDCCard.els.save.click(); } });
		page.append(TDCParts.field('Event name', name, 'You can change the name later.'), demo.el);
		// For a venue's owner only, for now (UV, 27 Nov): said as it opens, not after a name is typed
		const said = () => TDC.status(line(), 'Only a venue’s owner can create a ' + what + ' for now.', '');
		demo.el.addEventListener('change', () => TDC.status(line(), '', ''));
		const may = TDC.getSession(AREA).then((s) => !!s && TDC.canCreateCompetitions(AREA, s.user.id, line()));
		page.tdcShown = () => may.then((ok) => { if (!ok && page.isConnected && !line().textContent) said(); });
		page.tdcSave = async () => {
			if (demo.on) { TDC.status(line(), 'A demo ' + what + ' can’t be made yet. Switch Demo off to create a real one.', ''); return false; }
			const typed = name.value.trim();
			if (typed.length < 2) { TDC.status(line(), 'Give the ' + what + ' a name first.', ''); name.focus(); return false; }
			if (!(await may)) { said(); return false; }
			location.href = '/competition/?c=' + encodeURIComponent(await make(typed));
			return true;
		};
		return page;
	}
	const eventRules = () => Object.assign({}, TDCMatchDef.DEFAULT_RULES, { max_match_minutes: 0 });
	const KINDS = {
		singles: ['New 1 : 1 Match', () => match()],
		teams: ['New Team Match', () => match({ type: 'team' })],
		tournaments: ['New Tournament', () => named('tournament', (name) => TDCCard.call('tdc_create_tournament', { p_name: name, p_rules: eventRules(), p_format: 'single_elimination',
			p_entry_mode: 'td_only', p_paid_confirms: true, p_progression: 'automatic', p_create_matches: 'manual', p_third_place: false, p_is_listed: false }))],
		leagues: ['New League', () => named('league', (name) => TDCCard.call('tdc_create_league_with_season', { p_name: name, p_rules: Object.assign(eventRules(), { team_size: 1 }), p_season_name: null }))]
	};
	// Signed out, the sign-in card first
	async function open(kind) {
		if (!(await TDC.requireSession(AREA))) return;
		const [title, make] = KINDS[kind];
		const page = make(), create = page.tdcSave;
		page.tdcSaveWords = 'Create';
		TDCCard.area = AREA;
		TDCCard.open(title, page, () => Promise.resolve(create()).catch((e) => { TDC.showSupabaseError(AREA, e, line()); return false; }));
		if (page.tdcShown) page.tdcShown();
	}
	return { open, openDemo, handed, tell, whoPlays };
})();
