// Starting something new from a pop-up card (UV, 12 Dec; ui-list 353), for any
// page: the home page's four cards under each sport. TDCNewEvent.open(kind, sport),
// sport a key of TDCMatchDef.SPORTS (cue sports when left out), whose rules it
// starts from (TDCMatchDef.rulesFor):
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
// Each has Demo just before Create (UV, 12 Dec), a settings tree (UV, 13 Dec): Demo
// over the four states it can open at, Blank, Player Management, Running the Event
// and Completed Event. Create then makes it in demo mode, in this browser alone
// (demo.js; UV, 14 Dec): filled to that point (tdc_demo_make), whoever was not chosen
// made up, and its own page opens on it with a guide to that part (parts/guide.js).
// Anybody may, signed in or not (UV, 14 Dec): signed out, the pop-up opens with Demo
// on, and Create with it off asks for the sign-in.
//
// Needs: tdc.js, demo.js, match-settings.js, parts/common.js, parts/card.js,
// parts/rule-tree.js for the new match and event pop-ups; parts.css,
// and league.css for a person's row in the search.
const TDCNewEvent = (() => {
	'use strict';
	const AREA = 'New event';
	const TEAM = 7;   // the most a team match has a side
	const line = () => TDCCard.els.status;
	const node = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text) n.textContent = text; return n; };

	// A demo of it, made and opened. what: singles, doubles, scotch_doubles, team,
	// tournament or league; args: the rest tdc_demo_make takes; people: who was chosen
	let guest = false;   // nobody is signed in, as the pop-up opened
	async function openDemo(what, state, args, people = []) {
		const event = what === 'tournament' || what === 'league';
		const session = guest ? null : await TDC.getSession(AREA), mine = guest ? TDCDemo.GUEST : session && await TDC.getMyPlayer(AREA, session.user.id, line());
		if (!mine) { if (!session) guest = true; return session ? false : openDemo(what, state, args, people); }   // signed out meanwhile: as a guest; getMyPlayer has said why
		TDCDemo.ready(guest ? mine : Object.assign({ user_id: session.user.id }, mine), people.filter((p) => p.id !== mine.id));
		let id;
		try {
			id = await TDCCard.call('tdc_demo_make', Object.assign({ p_what: what, p_state: state }, args));
			if (!id) throw new Error('the demo was not made and no reason was given.');
		} catch (e) { TDCDemo.drop(); throw e; }
		TDCDemo.note = { what: event || what === 'team' ? what : 'match', state, id };
		TDCDemo.leave((event ? '/competition/?c=' : '/match/?m=') + encodeURIComponent(id));
		return true;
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
	// Demo over the states it can open at, one chosen once it is on, with what that
	// one is in a line under them. state: null while it is off; onChange() after a tap
	const STATES = {
		blank: ['Blank', 'Nothing filled in: set it up from the start.'],
		players: ['Player Management', 'Its players are in, some still to sort out.'],
		running: ['Running the Event', 'Part of the way through, with results to enter.'],
		completed: ['Completed Event', 'Everything played, ready to finish off.']
	};
	function demoTree(onChange) {
		const el = node('div', 'ne-demo'), said = node('p', 'ne-said');
		const tree = TDCRuleTree.tree('', TDCRuleTree.button('demo', 'Demo'), Object.entries(STATES).map(([key, [words]]) => TDCRuleTree.button(key, words)));
		tree.querySelector('.mg-breaks-head').remove();
		let state = guest ? 'blank' : null;
		if (state) TDCDemo.warm();
		const paint = () => {
			TDCRuleTree.paint(tree, (k) => (k === 'demo' ? !!state : k === state), (k) => k === 'demo' || !!state);
			said.textContent = 'Try it out: nothing is saved.' + (state ? ' ' + STATES[state][1] : '');
		};
		tree.addEventListener('click', (e) => {
			const b = e.target.closest('button.mg-break');
			if (!b || b.disabled) return;
			const k = b.dataset.key;
			state = k === 'demo' ? (state ? null : 'blank') : k;
			if (state) TDCDemo.warm();
			TDC.cardResize(TDCCard.dlg, () => { paint(); onChange(); });
		});
		el.append(tree, said);
		paint();
		return { el, get state() { return state; } };
	}
	// A search for somebody with an account, as New Match's; you too, once you are out
	const search = (label, taken, onPick) => TDCParts.addBox({
		id: 'ne-search', label, placeholder: 'Search by name',
		none: guest ? 'Sign in to find people on the site. Whoever you don’t add is made up.' : 'Nobody by that name. They need an account to be played against here.',
		find: async (term) => (guest ? [] : await TDCParts.findPeople(term)).filter((p) => !taken().has(p.id))
			.map((p) => ({ pic: TDCParts.face(p.avatar_path, p.display_name), name: p.display_name, sub: under(p), value: p })),
		onPick, onError: (e) => TDC.showSupabaseError(AREA, e, line())
	});
	const under = (p) => TDCParts.under(p);
	const me = async () => {
		if (guest) return TDCDemo.GUEST;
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
		let type = o.type || 'singles', state = null;   // state: a demo's, the preview filled to it
		if (type === 'team') return teamPlays(o);
		const both = sides(A_SIDE[type], SAID, o.home ? o : null), drawing = node('div', 'ne-preview');
		const choice = TDCFields.typeChoice(SHARED, type, (t) => { type = t; both.resize(A_SIDE[t]); });
		both.onPaint = () => { drawing.replaceChildren(TDCFields.matchDrawing({ type, target: o.target || TDCMatchDef.DEFAULT_RULES.win_condition_target, state, seats: both.seats })); };
		both.paint();
		return { parts: [choice, drawing, both.el, both.note, both.find.el], both, get type() { return type; }, set state(s) { state = s; both.onPaint(); },
			read() {
				if (both.full('home') && both.full('away')) return { p_home: ids(both.seats.home), p_away: ids(both.seats.away), p_type: type };
				TDC.status(line(), type !== 'singles' ? 'Fill every place first.' : both.yours() ? 'Add who you are playing first.' : 'Add both players first.', '');
				return null;
			} };
	}

	// A team match's: no type to choose, a name a team, any number from one to TEAM a
	// side; it can be scored once each has a player and one of them two. The teams need
	// not be level (UV, 14 Dec): a place nobody is in is a walkover
	function teamPlays(o) {
		let state = null;   // as whoPlays'
		const both = sides(TEAM, SAID, o.home ? o : null, o.names || {}), drawing = node('div', 'ne-preview'), count = node('p', 'ne-said');
		// Which side the search adds to, before it (the add box's drop-down)
		const to = node('select'), row = node('div', 'mg-add-row');
		to.setAttribute('aria-label', 'Which team');
		to.append(...SIDES.map((side) => { const x = node('option'); x.value = side; return x; }));
		to.addEventListener('change', () => { both.to = to.value; });
		both.find.input.replaceWith(row);
		row.append(to, both.find.input);
		const named = () => [...to.options].forEach((x) => { x.textContent = both.name(x.value); x.disabled = both.full(x.value); });
		const draw = (size) => drawing.replaceChildren(TDCFields.matchDrawing({ type: 'team', size, state, seats: both.seats, names: { home: both.name('home'), away: both.name('away') } }));
		both.el.addEventListener('input', () => both.onPaint());   // a team's name typed
		both.onPaint = () => {
			named();
			to.value = both.to;
			const n = { home: both.seats.home.length || (both.mine || o.home ? 0 : 1), away: both.seats.away.length }, most = Math.max(n.home, n.away), least = Math.min(n.home, n.away);
			if (state && state !== 'blank') {   // filled to as many as the bigger, three at least (tdc_demo_make)
				const size = Math.max(n.home, n.away, 3);
				draw(size);
				count.textContent = 'Everybody plays everybody on the other team once: ' + size * size + ' frames. Players you don’t add are made up.';
				return;
			}
			draw(Math.max(most, 2));
			count.textContent = least && most > 1 ? 'Everybody plays everybody on the other team once: ' + most * most + ' frames' + (most > least ? ', ' + most * (most - least) + ' of them walkovers.' : '.')
				: 'To start scoring, each team needs a player and one of them two or more. Add the rest now or later.';
		};
		both.paint();
		return { parts: [drawing, both.el, count, both.note, both.find.el], both, type: 'team', set state(s) { state = s; both.onPaint(); }, read() {
			for (const side of SIDES) if (both.typed(side).length === 1) { TDC.status(line(), 'A team’s name is at least two letters.', ''); return null; }
			if (!both.all().some((p) => o.home || !both.mine || p.id !== both.mine.id)) { TDC.status(line(), 'Add at least one player first.', ''); return null; }
			return { p_home: ids(both.seats.home), p_away: ids(both.seats.away), p_type: 'team', p_home_name: both.typed('home') || null, p_away_name: both.typed('away') || null };
		} };
	}

	// ─── The four ───
	// A match, of either kind: made as it stands, the others told, its scorecard opened
	function match(o, sport) {
		const page = node('div', 'ne-page'), who = whoPlays(o), { both } = who, demo = demoTree(() => { TDC.status(line(), '', ''); who.state = demo.state; });
		page.append(...who.parts, demo.el);
		page.tdcShown = both.fill;
		page.tdcSave = async () => {
			if (!(await both.fill())) return false;
			const rules = TDCMatchDef.rulesFor(sport);
			if (demo.state) return openDemo(who.type, demo.state, { p_rules: rules, p_home: ids(both.seats.home), p_away: ids(both.seats.away),
				p_home_name: (who.type === 'team' && both.typed('home')) || null, p_away_name: (who.type === 'team' && both.typed('away')) || null }, both.all());
			if (guest) { TDC.requireSession(AREA); return false; }
			const given = who.read();
			if (!given) return false;
			const id = await TDCCard.call('tdc_start_match', Object.assign(given, { p_rules: rules }));
			if (!id) throw new Error('the match was not created and no reason was given.');
			await tell(id, 'opponent_added');   // awaited: the page is about to leave
			location.href = '/match/?m=' + encodeURIComponent(id);
			return true;
		};
		return page;
	}

	// An event's name, and nothing else (UV: "No other details needed to start a new event")
	function named(what, rules, make) {
		const page = node('div', 'ne-page'), demo = demoTree(() => TDC.status(line(), '', ''));
		const name = TDCParts.input('text', '', { maxlength: '120', autocomplete: 'off' });
		name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); TDCCard.els.save.click(); } });
		page.append(TDCParts.field('Event name', name, 'You can change the name later.'), demo.el);
		// Three unfinished at once (UV, 14 Dec): said as it opens, not after a name is typed
		const full = guest ? Promise.resolve('') : TDC.eventLimit(AREA, line());
		const said = (words) => TDC.status(line(), words + ' Anybody can try a demo.', '');
		page.tdcShown = () => full.then((words) => { if (words && page.isConnected && !line().textContent) said(words); });
		page.tdcSave = async () => {
			const typed = name.value.trim();
			if (demo.state) return openDemo(what, demo.state, { p_rules: rules, p_name: typed || null });
			if (guest) { TDC.requireSession(AREA); return false; }
			if (typed.length < 2) { TDC.status(line(), 'Give the ' + what + ' a name first.', ''); name.focus(); return false; }
			const words = await full;
			if (words) { said(words); return false; }
			location.href = '/competition/?c=' + encodeURIComponent(await make(typed, rules));
			return true;
		};
		return page;
	}
	const eventRules = (sport) => Object.assign(TDCMatchDef.rulesFor(sport), { max_match_minutes: 0 });
	const KINDS = {
		singles: ['New 1 : 1 Match', (sport) => match({}, sport)],
		teams: ['New Team Match', (sport) => match({ type: 'team' }, sport)],
		tournaments: ['New Tournament', (sport) => named('tournament', eventRules(sport), (name, rules) => TDCCard.call('tdc_create_tournament', { p_name: name, p_rules: rules, p_format: 'single_elimination',
			p_entry_mode: 'td_only', p_paid_confirms: true, p_progression: 'automatic', p_create_matches: 'manual', p_third_place: false, p_is_listed: true }))],
		leagues: ['New League', (sport) => named('league', Object.assign(eventRules(sport), { team_size: 1 }), (name, rules) => TDCCard.call('tdc_create_league_with_season', { p_name: name, p_rules: rules, p_season_name: null, p_is_listed: true }))]
	};
	async function open(kind, sport = 'cue_sports') {
		guest = !(await TDC.getSession(AREA));
		const [title, make] = KINDS[kind];
		const page = make(sport), create = page.tdcSave;
		page.tdcSaveWords = 'Create';
		TDCCard.area = AREA;
		TDCCard.open(title, page, () => Promise.resolve(create()).catch((e) => { TDC.showSupabaseError(AREA, e, line()); return false; }));
		if (page.tdcShown) page.tdcShown();
	}
	return { open, tell, whoPlays };
})();
